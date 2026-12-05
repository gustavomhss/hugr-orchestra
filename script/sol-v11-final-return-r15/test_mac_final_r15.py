"""Negative tests for tagged Mac host attribution in Final R15."""
import hashlib
import json
import unittest

import r15_test_fixtures as F
import r15_transport_evidence as T


class MacFinalHostTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.package = F.load()
        cls.V = cls.package.historical.support.base

    def host(self):
        value = {"kind": "mac-local", "bootID": "09f7a984-26a5-4a5e-bebc-95a3aa02b348",
            "hostname": "owner-mac", "operatorUID": 501, "runtimePID": 12345,
            "runtimeStartedAt": "Thu Dec  5 12:00:00 2026", "runtimeRoot": "/source",
            "profileRoot": "/profile", "caseWorktree": "/case", "runtimeCommit": "a" * 40,
            "runtimeTree": "b" * 40}
        canonical = json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
        return dict(value, hostID=hashlib.sha256(canonical).hexdigest())

    def source(self, host):
        return {"runtime_build_sha": host["runtimeCommit"], "base_runtime_build_sha": self.V.RUNTIME,
                "repository": "gustavomhss/hugr-orchestra"}

    def environment(self, host):
        return {"execution_host": host, "platform": "darwin"}

    def test_rejects_tampered_mac_host_identity(self):
        host = self.host()
        host["hostID"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "Mac execution host/runtime identity"):
            T.validate_mac_index(self.V, self.source(host), self.environment(host), host, self.V.RUNTIME)

    def test_rejects_stale_runtime_commit(self):
        host = self.host()
        source = dict(self.source(host), runtime_build_sha="c" * 40)
        with self.assertRaisesRegex(ValueError, "Mac Final index runtime"):
            T.validate_mac_index(self.V, source, self.environment(host), host, self.V.RUNTIME)

    def test_rejects_actions_identity_labels_on_mac_index(self):
        host = self.host()
        environment = dict(self.environment(host), github_actions_job_id="123")
        with self.assertRaisesRegex(ValueError, "Mac Final index runtime"):
            T.validate_mac_index(self.V, self.source(host), environment, host, self.V.RUNTIME)

    def test_rejects_fabricated_actions_tuple_on_mac_host(self):
        host = self.host()
        host["runID"] = 123
        canonical = json.dumps({key: value for key, value in host.items() if key != "hostID"},
            sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
        host["hostID"] = hashlib.sha256(canonical).hexdigest()
        with self.assertRaisesRegex(ValueError, "Tagged Mac execution host/runtime identity"):
            T.validate_mac_index(self.V, self.source(host), self.environment(host), host, self.V.RUNTIME)

    def test_rejects_runtime_baseline_mislabeled_as_mac_runtime(self):
        host = self.host()
        source = dict(self.source(host), base_runtime_build_sha="d" * 40)
        with self.assertRaisesRegex(ValueError, "Mac Final index runtime"):
            T.validate_mac_index(self.V, source, self.environment(host), host, self.V.RUNTIME)
