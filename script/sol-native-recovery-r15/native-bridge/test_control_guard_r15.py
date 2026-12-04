"""Synthetic tests for the native bridge's read-only sandbox control guard."""
import json
from pathlib import Path
import sys
import types
import unittest
from unittest import mock

import bridge_common_r15 as b
import native_bridge_r15 as entry
from synthetic_bridge_r15 import bootstrap_for_tests


HERE = Path(__file__).resolve().parent
SCRIPT = HERE.parents[1]
SOURCE = SCRIPT / "sol-control-addendum-r15"
FROZEN = SCRIPT / "sol-c2-supplement-r14"
GETTER = SCRIPT / "sol-c2-typeerror-r15"
HOST = {"runID": 9001, "jobID": 9002, "attempt": 1,
        "workflowSource": "c" * 40, "branch": "synthetic-control-guard"}


@unittest.skipUnless(sys.platform.startswith("linux"), "The qualified guard runs in hosted Linux only")
class SandboxControlGuardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.env = bootstrap_for_tests()
        cls.context = entry.configure_control(cls.env, SOURCE, FROZEN, GETTER)
        # The fixture marks the already-qualified source as installed while mocking only OS boundaries.
        cls.env["controlInstalled"] = True
        cls.env["campaign"] = {"restoration": {"executionHost": HOST}}

    def setUp(self):
        self.events = []
        self.baseline = b.encoded({"binding": {"caseIdentity": {
            "path": b.CASE, "device": 101, "inode": 202}}})
        self.env = self.env_copy()
        self.env["guard"] = types.SimpleNamespace(regular=mock.Mock(
            side_effect=lambda path, mode: self.events.append(("baseline", str(path), mode)) or self.baseline))
        support = self.context["support"]
        original = support.recheck
        support.recheck = mock.Mock(side_effect=lambda records: self.events.append(("recheck", records)))
        self.addCleanup(setattr, support, "recheck", original)
        self.run = mock.Mock(side_effect=lambda *args, **kwargs: self.events.append(("run", args, kwargs)) or
                             types.SimpleNamespace(returncode=0, stdout=b.encoded(self.receipt()), stderr=b""))
        self.run_patch = mock.patch.object(entry.subprocess, "run", self.run)
        self.run_patch.start()
        self.addCleanup(self.run_patch.stop)
        self.args = types.SimpleNamespace(
            source_directory=self.env["controlAddendum"].CONTROL_SOURCE_DIRECTORY,
            source_manifest_sha256=self.context["manifestSHA256"],
            baseline=self.env["controlAddendum"].BASELINE_PATH,
            baseline_sha256=b.sha(self.baseline), baseline_bytes=len(self.baseline),
            watch_state=self.env["controlAddendum"].WATCH_PATH, phase="wp0", worktree=b.CASE)

    def env_copy(self):
        # The configured guard closure intentionally reads the configured environment itself.
        self.__class__.env["controlInstalled"] = True
        self.__class__.env["campaign"] = {"restoration": {"executionHost": HOST}}
        return self.__class__.env

    def receipt(self):
        pin = b.sha(self.baseline)
        source_pin = self.context["manifestSHA256"]
        return {
            "before": {"dirty": False, "baselineSHA256": pin, "sourceManifestSHA256": source_pin,
                       "sequence": 5, "drainedMonotonicNS": 600},
            "after": {"dirty": False, "baselineSHA256": pin, "sourceManifestSHA256": source_pin,
                      "sequence": 6, "drainedMonotonicNS": 800},
            "snapshotCompletedMonotonicNS": 700,
        }

    def test_runs_exact_readonly_bootstrap_and_rechecks_source_around_snapshot(self):
        result = self.env["controlGuard"].verify(self.args)
        self.assertEqual(result, self.receipt())
        self.assertEqual([event[0] for event in self.events], ["recheck", "baseline", "run", "recheck"])
        argv = self.run.call_args.args[0]
        expected_json = json.dumps({
            "executionHost": HOST,
            "taskIntentSHA256": self.env["controlFactory"].TASK_INTENT,
            "caseCommit": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
            "caseIdentity": {"path": b.CASE, "device": 101, "inode": 202},
            "sourceManifestSHA256": self.context["manifestSHA256"],
        }, sort_keys=True, separators=(",", ":"))
        self.assertEqual(argv, [
            "/usr/bin/bwrap", "--unshare-all", "--unshare-user", "--disable-userns", "--die-with-parent",
            "--new-session", "--cap-drop", "ALL", "--ro-bind", "/", "/", "--dev", "/dev",
            "--proc", "/proc", "--perms", "1777", "--tmpfs", "/dev/shm", "--clearenv",
            "--setenv", "PATH", "/usr/bin:/bin", "--setenv", "TMPDIR", "/dev/shm",
            "--chdir", "/dev/shm", "--", "/usr/bin/python3", "-I", "-c",
            self.env["controlFactory"].BOOTSTRAP, self.args.source_directory,
            self.args.source_manifest_sha256, self.args.baseline, self.args.baseline_sha256,
            str(self.args.baseline_bytes), expected_json,
            self.args.source_directory + "/ignored_guard_r15.py", "verify", "--source-directory",
            self.args.source_directory, "--source-manifest-sha256", self.args.source_manifest_sha256,
            "--baseline", self.args.baseline, "--baseline-sha256", self.args.baseline_sha256,
            "--baseline-bytes", str(self.args.baseline_bytes), "--watch-state", self.args.watch_state,
            "--phase", "wp0", "--worktree", b.CASE,
        ])
        self.assertEqual(self.run.call_args.kwargs,
                         {"stdout": entry.subprocess.PIPE, "stderr": entry.subprocess.PIPE,
                          "timeout": 180, "check": False})

    def test_rejects_baseline_bytes_that_do_not_match_pinned_descriptor(self):
        source_directory = self.args.source_directory
        self.args.source_directory = Path(self.args.source_directory)
        with self.assertRaisesRegex(ValueError, "Exact installed control guard inputs required"):
            self.env["controlGuard"].verify(self.args)
        self.run.assert_not_called()
        self.assertEqual(self.events, [])

        self.args.source_directory = source_directory
        self.args.baseline_sha256 = "0" * 64
        with self.assertRaisesRegex(ValueError, "Control baseline changed"):
            self.env["controlGuard"].verify(self.args)
        self.run.assert_not_called()
        self.assertEqual([event[0] for event in self.events], ["recheck", "baseline"])

    def test_rejects_failed_sandbox_without_claiming_after_recheck(self):
        self.run.side_effect = lambda *args, **kwargs: self.events.append(("run", args, kwargs)) or \
            types.SimpleNamespace(returncode=1, stdout=b"", stderr=b"readonly mount failed")
        with self.assertRaisesRegex(ValueError, "Qualified readonly control guard failed"):
            self.env["controlGuard"].verify(self.args)
        self.assertEqual([event[0] for event in self.events], ["recheck", "baseline", "run"])

    def test_rejects_malformed_or_unpinned_watcher_progress_receipt(self):
        receipt = self.receipt()
        receipt["after"]["sequence"] = receipt["before"]["sequence"]
        self.run.side_effect = lambda *args, **kwargs: self.events.append(("run", args, kwargs)) or \
            types.SimpleNamespace(returncode=0, stdout=b.encoded(receipt), stderr=b"")
        with self.assertRaisesRegex(ValueError, "Actual watcher progress receipt required"):
            self.env["controlGuard"].verify(self.args)
        self.assertEqual([event[0] for event in self.events], ["recheck", "baseline", "run"])

        self.events.clear()
        receipt = self.receipt()
        receipt["after"]["baselineSHA256"] = "0" * 64
        self.run.side_effect = lambda *args, **kwargs: self.events.append(("run", args, kwargs)) or \
            types.SimpleNamespace(returncode=0, stdout=b.encoded(receipt), stderr=b"")
        with self.assertRaisesRegex(ValueError, "Actual watcher progress receipt required"):
            self.env["controlGuard"].verify(self.args)

        self.events.clear()
        receipt = self.receipt()
        receipt["sourceExtra"] = True
        self.run.side_effect = lambda *args, **kwargs: self.events.append(("run", args, kwargs)) or \
            types.SimpleNamespace(returncode=0, stdout=b.encoded(receipt), stderr=b"")
        with self.assertRaisesRegex(ValueError, "Actual watcher progress receipt required"):
            self.env["controlGuard"].verify(self.args)


if __name__ == "__main__":
    unittest.main()
