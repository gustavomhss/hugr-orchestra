"""Synthetic tests for the native bridge's read-only sandbox control guard."""
import json
from pathlib import Path
import tempfile
import sys
import types
import unittest
from unittest import mock

import bridge_common_r15 as b
import bridge_guard_r15 as G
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

    def test_finite_host_policy_requires_exact_fresh_authorized_baseline_and_deadline_buffer(self):
        host = dict(G.FINITE_HOST)
        task_intent = "d" * 64
        deadline = 2000
        baseline_raw = (json.dumps({"binding": {"executionHost": host,
            "sourceManifestSHA256": G.FINITE_HOST_COLD_SOURCE_SHA256,
            "taskIntentSHA256": task_intent, "deadlineEpoch": deadline}}, sort_keys=True,
            separators=(",", ":"), ensure_ascii=True) + "\n").encode()
        baseline = {"path": "/private/baseline.json", "bytes": len(baseline_raw),
                    "sha256": b.sha(baseline_raw)}
        authorization = {"schema": "sol-finite-host-admission-authorization-r15", "executionHost": host,
            "coldGateSHA256": "c" * 64, "baseline": baseline, "bufferSeconds": 240,
            "ownerVerbatim": G.FINITE_HOST_OWNER_VERBATIM,
            "approvalSource": {"kind": "direct-user-reply", "questionItemId": "question-1",
                               "answer": G.FINITE_HOST_OWNER_VERBATIM}}
        with mock.patch.object(G, "FINITE_HOST_BASELINE", baseline):
            result = G._finite_host_admission_policy(b.encoded(authorization), baseline_raw,
                {"candidateExpiresAtEpoch": deadline + 240}, host, "c" * 64, 1000, task_intent)
            self.assertEqual(result["effectiveRequiredRemainingSeconds"], deadline + 240 - 1000)
            self.assertEqual(result["requiredThroughEpoch"], deadline + 240)
            for field, altered, message in (
                ("executionHost", {**host, "jobID": host["jobID"] + 1}, "Exact finite-host owner"),
                ("coldGateSHA256", "0" * 64, "Exact finite-host owner"),
                ("baseline", {**baseline, "sha256": "0" * 64}, "Exact finite-host owner"),
                ("bufferSeconds", 239, "Exact finite-host owner"),
            ):
                changed = dict(authorization, **{field: altered})
                with self.subTest(field=field), self.assertRaisesRegex(ValueError, message):
                    G._finite_host_admission_policy(b.encoded(changed), baseline_raw,
                        {"candidateExpiresAtEpoch": deadline + 240}, host, "c" * 64, 1000, task_intent)
            for changed_baseline, expiry, now_epoch, answer in (
                (baseline_raw + b" ", deadline + 240, 1000, G.FINITE_HOST_OWNER_VERBATIM),
                (baseline_raw, deadline + 239, 1000, G.FINITE_HOST_OWNER_VERBATIM),
                (baseline_raw, deadline + 240, deadline, G.FINITE_HOST_OWNER_VERBATIM),
                (baseline_raw, deadline + 300, 1000, "unauthorized"),
                (baseline_raw, 4600, 1000, G.FINITE_HOST_OWNER_VERBATIM),
            ):
                changed = dict(authorization)
                changed["approvalSource"] = dict(authorization["approvalSource"], answer=answer)
                with self.subTest(expiry=expiry, now=now_epoch), self.assertRaises(ValueError):
                    G._finite_host_admission_policy(b.encoded(changed), changed_baseline,
                        {"candidateExpiresAtEpoch": expiry}, host, "c" * 64, now_epoch, task_intent)
            with self.assertRaises(ValueError):
                G._finite_host_admission_policy(b"{}", baseline_raw,
                    {"candidateExpiresAtEpoch": deadline + 240}, host, "c" * 64, 1000, task_intent)

            with self.assertRaises(ValueError):
                G._finite_host_admission_policy(b"{}", baseline_raw,
                    {"candidateExpiresAtEpoch": deadline + 240}, host, "c" * 64, 1000, task_intent,
                    activate=False)
            for binding_change in ({"executionHost": {**host, "runID": host["runID"] + 1}},
                                   {"sourceManifestSHA256": "0" * 64}):
                changed_raw = (json.dumps({"binding": {"executionHost": host,
                    "sourceManifestSHA256": G.FINITE_HOST_COLD_SOURCE_SHA256,
                    "taskIntentSHA256": task_intent, "deadlineEpoch": deadline,
                    **binding_change}}, sort_keys=True, separators=(",", ":"), ensure_ascii=True) + "\n").encode()
                changed_descriptor = {"path": "/private/baseline.json", "bytes": len(changed_raw),
                                      "sha256": b.sha(changed_raw)}
                changed_authorization = dict(authorization, baseline=changed_descriptor)
                with mock.patch.object(G, "FINITE_HOST_BASELINE", changed_descriptor):
                    with self.assertRaisesRegex(ValueError, "Finite-host authorization"):
                        G._finite_host_admission_policy(b.encoded(changed_authorization), changed_raw,
                            {"candidateExpiresAtEpoch": deadline + 240}, host, "c" * 64, 1000, task_intent)

    def test_finite_host_authorization_uses_owner_only_regular_physical_file(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "authorization.json"
            raw = b"{}"
            path.write_bytes(raw)
            path.chmod(0o400)
            self.assertEqual(G.regular(path, mode=0o400), raw)
            path.chmod(0o600)
            with self.assertRaises(ValueError):
                G.regular(path, mode=0o400)
            path.chmod(0o400)
            link = Path(directory) / "authorization-link.json"
            link.symlink_to(path)
            with self.assertRaises(ValueError):
                G.regular(link, mode=0o400)


if __name__ == "__main__":
    unittest.main()
