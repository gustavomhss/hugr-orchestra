"""Run only on Linux GitHub Actions; helpers below are synthetic CLI fixtures."""

import importlib.util
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("sol-native-checkpoint-watch.py")
SPEC = importlib.util.spec_from_file_location("sol_native_checkpoint_watch", SCRIPT)
WATCH = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(WATCH)


@unittest.skipUnless(os.environ.get("GITHUB_ACTIONS") == "true" and sys.platform == "linux", "repository tests run on Linux GitHub Actions only")
class CheckpointWatchTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.helper = self.root / "ssh-helper"
        self.calls = self.root / "helper-calls.json"
        self.directory = self.root / "observer"

    def tearDown(self):
        self.temp.cleanup()

    def invoke(self, exit_code=2, extra=()):
        self.helper.write_text(
            "#!" + sys.executable + "\n"
            "import json,pathlib,sys\n"
            "pathlib.Path(" + repr(str(self.calls)) + ").write_text(json.dumps(sys.argv[1:]))\n"
            "print('PRIVATE_REMOTE_STDOUT_SENTINEL')\n"
            "print('PRIVATE_REMOTE_STDERR_SENTINEL',file=sys.stderr)\n"
            "raise SystemExit(" + str(exit_code) + ")\n"
        )
        self.helper.chmod(0o700)
        return subprocess.run([
            sys.executable, str(SCRIPT), "--ssh-helper", str(self.helper), "--run-id", "123",
            "--directory", str(self.directory), "--recipient", "age1" + "a" * 58,
            "--interval-seconds", "1", "--max-consecutive-failures", "1", *extra,
        ], capture_output=True, check=False, timeout=10)

    def test_remote_capture_and_transport_failures_have_distinct_safe_diagnostics(self):
        for code, status in ((2, "checkpoint_capture_retry"), (255, "ssh_transport_retry"), (1, "remote_operation_retry")):
            with self.subTest(exit_code=code):
                result = self.invoke(code)
                self.assertEqual(result.returncode, 2)
                self.assertEqual([json.loads(line)["status"] for line in result.stdout.splitlines()],
                                 ["started", status, "technical_stop_consecutive_failures"])
                self.assertNotIn(b"PRIVATE_REMOTE_", result.stdout + result.stderr)

    def test_default_and_explicit_checkpoint_operator_are_passed_to_the_remote_capture(self):
        for extra, expected in (((), "runtime/script/sol-native-checkpoint.py"),
                                (("--checkpoint-operator-relative", "operator/sol-native-checkpoint.py"),
                                 "operator/sol-native-checkpoint.py")):
            with self.subTest(operator=expected):
                result = self.invoke(extra=extra)
                self.assertEqual(result.returncode, 2)
                run, command = json.loads(self.calls.read_text())
                self.assertEqual(run, "123")
                remote = shlex.split(command)
                self.assertEqual(remote[:2], ["python3", "-c"])
                self.assertEqual(remote[2], WATCH.REMOTE_SAVE)
                self.assertEqual(remote[-1], expected)

    def test_noncanonical_or_escaping_operator_paths_are_refused_before_ssh(self):
        for relative in ("/tmp/operator.py", "../operator.py", ".", "", "operator//checkpoint.py",
                         "operator/./checkpoint.py", "operator/checkpoint.py/", "operator/line\nbreak.py"):
            with self.subTest(operator=relative):
                result = self.invoke(extra=("--checkpoint-operator-relative", relative))
                self.assertEqual(result.returncode, 2)
                self.assertEqual(json.loads(result.stdout), {"status": "invalid_checkpoint_operator"})
                self.assertFalse(self.calls.exists())
                self.assertFalse(self.directory.exists())

    def test_remote_capture_uses_selected_regular_operator_inside_recovery_root(self):
        remote = self.root / "remote"
        remote.mkdir(mode=0o700)
        operator = remote / "operator"
        operator.mkdir(mode=0o700)
        selected = operator / "selected.py"
        selected.write_text("import json,sys\nprint(json.dumps({'operator':'selected','arguments':sys.argv[1:]}))\n")
        result = subprocess.run([
            sys.executable, "-c", WATCH.REMOTE_SAVE, str(remote), "project", "session", "recipient", "running",
            "operator/selected.py",
        ], capture_output=True, check=False, timeout=10)
        self.assertEqual(result.returncode, 0)
        output = json.loads(result.stdout)
        self.assertEqual(output["operator"], "selected")
        self.assertEqual(output["arguments"][0], "save")
        self.assertEqual(output["arguments"][output["arguments"].index("--database") + 1], str(remote / "orchestra.sqlite"))

    def test_remote_capture_refuses_an_operator_escaping_through_an_ancestor_symlink(self):
        remote = self.root / "remote"
        remote.mkdir(mode=0o700)
        outside = self.root / "outside"
        outside.mkdir(mode=0o700)
        (outside / "operator.py").write_text("print('OUTSIDE_OPERATOR_MUST_NOT_RUN')\n")
        (remote / "operator").symlink_to(outside, target_is_directory=True)
        result = subprocess.run([
            sys.executable, "-c", WATCH.REMOTE_SAVE, str(remote), "project", "session", "recipient", "running",
            "operator/operator.py",
        ], capture_output=True, check=False, timeout=10)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stdout, b"")
        self.assertEqual(result.stderr, b"")
        self.assertFalse((remote / "checkpoint-out").exists())


if __name__ == "__main__":
    unittest.main()
