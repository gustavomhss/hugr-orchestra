"""Acceptance checks for explicit, owner-bound Mac Tail dispatch."""
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

import tail_adapter_r15 as adapter
import tail_r15 as tail


class MacTailTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name) / "profile"
        self.root.mkdir(mode=0o700)
        self.binding_path = self.root / "binding.json"
        binding = {"schema": "sol-mac-binding-r15-v1", "executionHost": {"profileRoot": str(self.root)}}
        self.raw = json.dumps(binding, sort_keys=True, separators=(",", ":")).encode()
        self.binding_path.write_bytes(self.raw)

    def tearDown(self):
        self.temp.cleanup()

    def request(self):
        return {tail.MAC_BINDING_ENV: str(self.binding_path),
                tail.MAC_BINDING_SHA_ENV: hashlib.sha256(self.raw).hexdigest()}

    def test_mac_binding_requires_paired_owner_digest_and_darwin(self):
        with patch.object(tail.sys, "platform", "darwin"):
            request = tail.mac_request(self.request())
            self.assertEqual(request["profileRoot"], self.root)
            with self.assertRaises(ValueError):
                tail.mac_request({tail.MAC_BINDING_ENV: str(self.binding_path)})
            bad = self.request()
            bad[tail.MAC_BINDING_SHA_ENV] = "0" * 64
            with self.assertRaises(ValueError):
                tail.mac_request(bad)
        with patch.object(tail.sys, "platform", "linux"), self.assertRaises(ValueError):
            tail.mac_request(self.request())

    def test_post_task_guard_dispatches_only_on_qualified_mac_binding(self):
        source = """def guard(context, modules, files, payload, env, manifest_sha256, *, post_task, phase, require_idle=False, require_terminal=False, expected_head=None, verify_staged=True, readback_only=False, accepted_case=None):
    mac = bool(os.environ.get('ORCHESTRA_SOL_MAC_BINDING'))
    need((sys.platform == 'darwin' and mac) or (sys.platform.startswith('linux') and not mac),
         'Actual qualified Mac host or Actions Linux required')
    need(phase in PHASES, 'Explicit Handoff operation phase required')
    require_valid = not readback_only and not post_task and phase in ('presentation-inspect', 'presentation-apply', 'owner-inspect',
                              'owner-apply', 'fallback-inspect', 'fallback-apply')
    return {'ok': True, 'require_valid': require_valid}
"""
        authority = types.SimpleNamespace(definition=lambda _source, _name: source, sys=sys, os=os,
            need=lambda ok, message: None if ok else (_ for _ in ()).throw(ValueError(message)),
            PHASES=("presentation-inspect", "presentation-apply", "owner-inspect", "owner-apply",
                    "fallback-inspect", "fallback-apply"))
        observations = iter((8201, 8202, 8202))
        seen_cases = []
        def observe(_binding, **kwargs):
            seen_cases.append(kwargs.get("accepted_case"))
            return {"executionHost": {"hostID": "a"}, "parentHead": next(observations),
                    "acceptedCase": kwargs.get("accepted_case")}
        host = types.SimpleNamespace(observe=observe)
        binding = {"executionHost": {"hostID": "a"}}
        handoff = {"guard": types.SimpleNamespace(keep=True), "env": {}, "manifestSHA256": "1" * 64}
        facade, proof = adapter.post_task_guard(handoff, authority, b"qualified-handoff", host_mode="mac-local",
                                                 mac_host=host, mac_binding=binding)
        self.assertEqual(proof["hostMode"], "mac-local")
        case = {"taskID": "task-1", "baseHead": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
                "resultTree": "a" * 40,
                "writePaths": ["packages/tui/src/util/error.ts", "packages/tui/test/util/error.test.ts"]}
        with patch.object(sys, "platform", "darwin"), patch.dict(os.environ, {tail.MAC_BINDING_ENV: "binding"}):
            result = facade.guard({}, {}, {}, {}, {"r15AcceptedCase": case}, post_task=True, phase="code-admit")
        self.assertEqual(result, {"ok": True, "require_valid": True})
        self.assertEqual(seen_cases, [case, case])
        with patch.object(sys, "platform", "linux"), self.assertRaises(ValueError):
            facade.guard({}, {}, {}, {}, {}, post_task=True, phase="code-admit")

    def test_post_task_guard_rejects_host_identity_change(self):
        source = """def guard(context, modules, files, payload, env, manifest_sha256, *, post_task, phase, require_idle=False, require_terminal=False, expected_head=None, verify_staged=True, readback_only=False, accepted_case=None):
    mac = bool(os.environ.get('ORCHESTRA_SOL_MAC_BINDING'))
    need((sys.platform == 'darwin' and mac) or (sys.platform.startswith('linux') and not mac),
         'Actual qualified Mac host or Actions Linux required')
    need(phase in PHASES, 'Explicit Handoff operation phase required')
    require_valid = not readback_only and not post_task and phase in ('presentation-inspect', 'presentation-apply', 'owner-inspect', 'owner-apply', 'fallback-inspect', 'fallback-apply')
    return {'ok': True, 'require_valid': require_valid}
"""
        authority = types.SimpleNamespace(definition=lambda _source, _name: source, sys=sys, os=os,
            need=lambda ok, message: None if ok else (_ for _ in ()).throw(ValueError(message)),
            PHASES=("presentation-inspect", "presentation-apply", "owner-inspect", "owner-apply",
                    "fallback-inspect", "fallback-apply"))
        observations = iter(({"executionHost": {"hostID": "a"}, "parentHead": 8201, "acceptedCase": None},
                             {"executionHost": {"hostID": "b"}, "parentHead": 8202, "acceptedCase": None}))
        host = types.SimpleNamespace(observe=lambda _binding, **_kwargs: next(observations))
        binding = {"executionHost": {"hostID": "a"}}
        handoff = {"guard": types.SimpleNamespace(keep=True), "env": {}, "manifestSHA256": "1" * 64}
        facade, _ = adapter.post_task_guard(handoff, authority, b"qualified-handoff", host_mode="mac-local",
                                             mac_host=host, mac_binding=binding)
        with patch.object(sys, "platform", "darwin"), self.assertRaises(ValueError):
            facade.guard({}, {}, {}, {}, {}, post_task=True, phase="code-admit")


if __name__ == "__main__":
    unittest.main()
