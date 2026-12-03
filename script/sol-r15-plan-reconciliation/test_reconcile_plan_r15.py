"""Linux-only qualification of the six-byte validator with synthetic inputs."""
import copy
from pathlib import Path
import sys
import unittest

import reconcile_plan_r15 as r


class ExactInsertion(unittest.TestCase):
    def setUp(self):
        constraint = "a" * 5000 + "|" + "b" * 2217
        rows = [{"source": "stakeholder", "value": str(i)} for i in range(16)]
        rows[10]["value"] = constraint
        self.expected = {"constraints": rows, "writePaths": ["synthetic"]}
        self.actual = copy.deepcopy(self.expected)
        self.actual["constraints"][10]["value"] = constraint[:5001] + " --- |" + constraint[5001:]
        self.input_pins = self.hashes(self.expected, self.actual)
        self.constraint_pins = self.pins(self.expected, self.actual)

    @staticmethod
    def hashes(left, right):
        return tuple(r.sha(r.encoded(x)) for x in (left, right))

    @staticmethod
    def pins(left, right):
        return tuple(r.sha(x["constraints"][10]["value"].encode()) for x in (left, right))

    def test_exact_pair_preserves_both_inputs(self):
        saved = r.encoded(self.actual)
        r.verify_delta(self.expected, self.actual, self.input_pins, self.constraint_pins)
        self.assertEqual(r.encoded(self.actual), saved)
        self.assertNotEqual(self.expected, self.actual)

    def test_wrong_full_pin_refused(self):
        with self.assertRaisesRegex(ValueError, "input pins"):
            r.verify_delta(self.expected, self.actual, ("0" * 64, self.input_pins[1]), self.constraint_pins)

    def test_wrong_constraint_pin_refused(self):
        with self.assertRaisesRegex(ValueError, "constraint pins"):
            r.verify_delta(self.expected, self.actual, self.input_pins, ("0" * 64, self.constraint_pins[1]))

    def test_even_repinned_scope_change_refused(self):
        self.actual["writePaths"].append("another")
        with self.assertRaisesRegex(ValueError, "Another native input"):
            r.verify_delta(self.expected, self.actual, self.hashes(self.expected, self.actual), self.constraint_pins)

    def test_even_repinned_second_constraint_change_refused(self):
        self.actual["constraints"][9]["value"] += "change"
        with self.assertRaisesRegex(ValueError, "Another native input"):
            r.verify_delta(self.expected, self.actual, self.hashes(self.expected, self.actual), self.constraint_pins)

    def test_even_repinned_moved_divider_refused(self):
        value = self.expected["constraints"][10]["value"]
        self.actual["constraints"][10]["value"] = value[:5002] + " --- |" + value[5002:]
        with self.assertRaisesRegex(ValueError, "six pinned divider bytes"):
            r.verify_delta(self.expected, self.actual, self.hashes(self.expected, self.actual),
                           self.pins(self.expected, self.actual))

    def test_even_repinned_metadata_change_refused(self):
        self.actual["constraints"][10]["source"] = "other"
        with self.assertRaisesRegex(ValueError, "stakeholder"):
            r.verify_delta(self.expected, self.actual, self.hashes(self.expected, self.actual), self.constraint_pins)

    def test_qualified_bridge_and_native_binder_are_available(self):
        self.assertTrue(sys.platform.startswith("linux"))
        env = r.source_environment(Path(__file__).resolve().parents[2])
        source = env["nativeFiles"]["historical-r4/round_contract_r14.py"]
        self.assertEqual(r.sha(source), r.BINDER)
        from bridge_composition_r15 import definition
        binder = definition(source, "bind_plan")
        self.assertEqual(binder.count("need(call['data'].get('input') == wanted, 'Complete native plan input differs')"), 1)
        self.assertEqual(binder.count("need(p[key] == wanted[key], 'Fresh native plan field differs: ' + key)"), 1)
