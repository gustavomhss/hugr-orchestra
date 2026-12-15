"""Qualify the actual Maestro brief without importing the armed runner."""
import ast
import json
from pathlib import Path
import re
import subprocess
import unittest

from site_proof_watch import BoardSequence
from test_site_proof_watch import START, ISSUE, event


SCRIPT = Path(__file__).resolve().parent
COMMANDS = [
    "python -m unittest discover -s tests -v",
    "git status --short",
    "git diff -- debit.py",
    "git add -- debit.py",
    'git commit -m "fix: make debit atomic"',
]


def contract(number):
    tree = ast.parse((SCRIPT / f"site-task-proof-{number}.py").read_text())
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
        self.assertEqual(contract(15), contract(14))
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
        self.assertEqual(rules, contract(12)[1])
        commands = [cmd for _, cmd in calls(prompt)]
        commands.append(" && ".join(COMMANDS[-2:]))
        program = """
            import { PermissionV2 } from "./src/permission"
            const { commands, rules } = await Bun.stdin.json()
            console.log(JSON.stringify(commands.map(cmd => PermissionV2.evaluate("bash", cmd, rules).effect)))
        """
        result = subprocess.run(["bun", "--no-env-file", "-e", program], cwd=SCRIPT.parent / "packages/core",
                                input=json.dumps({"commands": commands, "rules": rules}),
                                text=True, stdout=subprocess.PIPE, timeout=30, check=True)
        self.assertEqual(json.loads(result.stdout), ["allow"] * 5 + ["deny"])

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
