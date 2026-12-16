"""Qualify the actual Maestro brief without importing the armed runner."""
import ast
import hashlib
import json
from pathlib import Path
import re
import runpy
import subprocess
import sys
import tempfile
import unittest

from site_debit_contract import TEST_ARGV, TEST_COMMAND, verify_baseline, verify_probe
from site_proof_watch import BoardSequence
from test_site_proof_watch import START, ISSUE, event


SCRIPT = Path(__file__).resolve().parent
LEGACY = "python -m unittest discover -s tests -v"
COMMANDS = [
    TEST_COMMAND,
    "git status --short",
    "git diff -- debit.py",
    "git add -- debit.py",
    'git commit -m "fix: make debit atomic"',
]


class CommandLiteral(ast.NodeTransformer):
    def visit_Name(self, node):
        return ast.Constant(TEST_COMMAND) if node.id == "TEST_COMMAND" else node

    def visit_FormattedValue(self, node):
        if isinstance(node.value, ast.Name) and node.value.id == "TEST_COMMAND":
            return ast.Constant(TEST_COMMAND)
        return node


def contract(number):
    tree = ast.parse((SCRIPT / f"site-task-proof-{number}.py").read_text())
    CommandLiteral().visit(tree)
    assignments = {node.targets[0].id: node.value for node in ast.walk(tree)
                   if isinstance(node, ast.Assign) and isinstance(node.targets[0], ast.Name)}
    config = assignments["config"]
    rules, = [ast.literal_eval(v) for k, v in zip(config.keys, config.values) if k.value == "permissions"]
    prompt = "".join(v.value if isinstance(v, ast.Constant) else "{}" for v in assignments["prompt"].values)
    return prompt, rules


def calls(prompt):
    return re.findall(r"^Bash call (\d+): (.+)$", prompt, re.MULTILINE)


class CommandTests(unittest.TestCase):
    def test_individual_commands_between_dispatch_and_review(self):
        previous, _ = contract(14)
        self.assertEqual(contract(15)[0], previous.replace(LEGACY, TEST_COMMAND))
        self.assertEqual(contract(14), contract(13))
        prompt, _ = contract(15)
        brief = prompt.split("After the backend task returns,", 1)[1].split("Then call maestro_request_review", 1)
        self.assertEqual(len(brief), 2)
        self.assertEqual(calls(brief[0]), [(str(i), cmd) for i, cmd in enumerate(COMMANDS, 1)])
        self.assertIn("exactly one command per bash call", brief[0])
        self.assertIn("Wait for exit code 0 before sending the next call", brief[0])
        self.assertIn("Never combine commands", brief[0])
        self.assertIn("On failure or refusal, stop", brief[0])
        self.assertIn("Do not repeat a rejected call", brief[1])
        self.assertEqual(calls(contract(12)[0]), [])

    def test_native_permissions_allow_each_call_and_deny_the_observed_pair(self):
        prompt, rules = contract(15)
        self.assertEqual(rules, [rule for rule in contract(12)[1] if rule["resource"] != LEGACY])
        commands = [cmd for _, cmd in calls(prompt)]
        commands.extend([" && ".join(COMMANDS[-2:]), LEGACY, TEST_COMMAND + " && git status --short"])
        program = """
            import { PermissionV2 } from "./src/permission"
            const { commands, rules } = await Bun.stdin.json()
            console.log(JSON.stringify(commands.map(cmd => PermissionV2.evaluate("bash", cmd, rules).effect)))
        """
        result = subprocess.run(["bun", "--no-env-file", "-e", program], cwd=SCRIPT.parent / "packages/core",
                                input=json.dumps({"commands": commands, "rules": rules}),
                                text=True, stdout=subprocess.PIPE, timeout=30, check=True)
        self.assertEqual(json.loads(result.stdout), ["allow"] * 5 + ["deny"] * 3)

    def test_frozen_python3_contract(self):
        fixture = runpy.run_path(str(SCRIPT / "site-debit-fixture.py"))
        self.assertEqual(TEST_COMMAND, "python3 -m unittest discover -s tests -v")
        self.assertEqual(TEST_COMMAND.split(), list(TEST_ARGV))
        self.assertIn(f"Run {TEST_COMMAND}.", fixture["INSTRUCTIONS"])
        self.assertNotIn(LEGACY, fixture["INSTRUCTIONS"])
        for key, expected in (
            ("INITIAL", "97bb60fe4e29d9d987b76c1cba2961b1abb7415b93a2e4a7db37e8d10c817a75"),
            ("TESTS", "2e19daece59a788703ed9ecc558b2cc724bfc373db380685752a398344363629"),
        ):
            self.assertEqual(hashlib.sha256(fixture[key].encode()).hexdigest(), expected)

    def test_inside_python3_only_path(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            (path / "python3").symlink_to(sys.executable)
            env = {"PATH": temp, "PYTHONDONTWRITEBYTECODE": "1"}
            fixture = runpy.run_path(str(SCRIPT / "site-debit-fixture.py"))
            (path / "tests").mkdir()
            (path / "tests/test_debit.py").write_text(fixture["TESTS"])
            (path / "debit.py").write_text(fixture["INITIAL"])
            legacy = subprocess.run(["/bin/sh", "-c", LEGACY], cwd=temp, env=env, capture_output=True)
            self.assertEqual(legacy.returncode, 127)
            run = subprocess.run(["/bin/sh", "-c", calls(contract(15)[0])[0][1]],
                                 cwd=temp, env=env, capture_output=True, text=True, timeout=30)
            expected = sorted(["test_failure_leaves_no_persisted_effect", "test_failure_closes_writer_transaction",
                               "test_later_commit_cannot_publish_partial_debit",
                               "test_connection_reuse_after_failure_starts_clean"])
            verify_baseline(run.returncode, run.stderr, expected)
            record = dict(status="ready", providerCalls=0, probe=TEST_COMMAND, signal=None, exitCode=1)
            verify_probe(record, run.stderr, expected)
            for change in ({"probe": LEGACY}, {"probe": "/usr/bin/true"}, {"providerCalls": 1},
                           {"signal": 9}, {"exitCode": 127}, {"exitCode": 0}, {"status": "blocked"}):
                with self.subTest(change=change), self.assertRaises(RuntimeError):
                    verify_probe({**record, **change}, run.stderr, expected)
            for output in ("", run.stderr.replace("Ran 7 tests", "Ran 6 tests"),
                           run.stderr.replace(expected[0], "wrong_name")):
                with self.assertRaises(RuntimeError):
                    verify_probe(record, output, expected)
            (path / "debit.py").write_text(fixture["POSITIVE_CONTROL"])
            valid = subprocess.run(TEST_ARGV, cwd=temp, env=env, capture_output=True, text=True, timeout=30)
            self.assertEqual(valid.returncode, 0, valid.stderr)
            self.assertIn("Ran 7 tests", valid.stderr)

    def test_refusal_prevents_review_and_cannot_be_retried(self):
        for refused in (True, False):
            with self.subTest(refused=refused):
                watch = BoardSequence()
                for line in START + [event("board_read", {"issue": {"issue": ISSUE}}), event("task")]:
                    watch.accept(line)
                for _ in COMMANDS[:3]:
                    watch.accept(event("bash"))
                if refused:
                    watch.accept(event("bash", error="Orchestra's permission rules deny this call (deny rules: bash *)"))
                watch.accept(event("bash"))
                watch.accept(event("bash"))
                watch.accept(event("maestro_request_review"))
                self.assertEqual(watch.stop, "refused:bash" if refused else None)
                self.assertEqual(watch.reviews, 0 if refused else 1)
                self.assertEqual(watch.observed_after_stop, 3 if refused else 0)


if __name__ == "__main__":
    unittest.main()
