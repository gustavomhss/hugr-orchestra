"""Source-adapter and receipt-boundary tests for the coercion addendum."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import types
import unittest

import coercion_addendum_r15 as addendum


ROOT = Path(__file__).resolve().parents[2]
FROZEN_RUNNER = ROOT / "script/sol-c2-supplement-r14/c2_supplement_r14.py"
GETTER_ENTRY = ROOT / "script/sol-c2-typeerror-r15/typeerror_getter_r15.py"


def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def oracle_result(*, outcome="PASS", symbol_calls=1, to_string_calls=0, value_of_calls=0,
                  symbol_hints=None, message_exact=True, message_threw=False):
    symbol_hints = ["string"] * symbol_calls if symbol_hints is None else symbol_hints
    cases = []
    for name in addendum.CASES:
        passed = (message_exact and not message_threw and symbol_calls == 1
                  and symbol_hints == ["string"]
                  and to_string_calls == 0 and value_of_calls == 0)
        cases.append({
            "id": name,
            "formatExact": True,
            "formatThrew": False,
            "formatSymbolCalls": 0,
            "formatToStringCalls": 0,
            "formatValueOfCalls": 0,
            "inputUnchanged": True,
            "symbolCalls": symbol_calls,
            "symbolHints": list(symbol_hints),
            "toStringCalls": to_string_calls,
            "valueOfCalls": value_of_calls,
            "messageExact": message_exact,
            "messageThrew": message_threw,
            "outcome": "PASS" if passed else "FAIL",
        })
    return {
        "schema": "sol-c2-coercion-oracle-r15",
        "scope": "successful-String-once-with-competing-named-methods",
        "platform": "linux",
        "bunVersion": "1.3.14",
        "readonlyFilesystem": True,
        "suppliedSourcesUnchanged": True,
        "caseCount": 2,
        "cases": cases,
        "outcome": outcome,
        "historicalBNExecuted": False,
        "nativeCandidateCAttested": False,
        "nativeAuthorityCreated": False,
    }


class CoercionAddendumTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.frozen_raw = FROZEN_RUNNER.read_bytes()
        cls.getter_raw = GETTER_ENTRY.read_bytes()
        cls.support = types.SimpleNamespace(
            function_source=addendum.function_source,
            need=addendum.need,
            sha=addendum.sha,
        )
        cls.getter = load_module("typeerror_getter_for_coercion_test", GETTER_ENTRY)
        cls.support_module = load_module("frozen_c2_support_for_coercion_test", FROZEN_RUNNER)

    def read_observation(self, evidence):
        context = {
            "getter": self.getter,
            "getterContext": {"files": {"typeerror_getter_r15.py": self.getter_raw}},
            "support": self.support_module,
        }
        return addendum.read_observation(
            context, evidence, "a" * 64, 0, {"runID": 1, "attempt": 1}, "narrow"
        )

    def test_adapter_reverses_only_the_declared_frozen_runner_anchors(self):
        runner, adapter = addendum.adapted_runner(self.support, self.frozen_raw)
        original = addendum.function_source(self.frozen_raw, "run_oracle")
        adapted = original
        changes = (
            ('context["directory"] / "oracle.ts"', 'context["directory"] / "coercion_oracle.ts"', 1),
            ('context["records"]["oracle.ts"]', 'context["records"]["coercion_oracle.ts"]', 2),
            ("sol-c2-supplement-oracle-r14", "sol-c2-coercion-oracle-r15", 1),
            ('["top-message-getter", "nested-message-getter"]',
             '["competing-throws", "competing-returns"]', 1),
        )
        for before, after, count in changes:
            self.assertEqual(adapted.count(before), count)
            adapted = adapted.replace(before, after)

        self.assertEqual(adapter["originalRunnerSHA256"], addendum.sha(self.frozen_raw))
        self.assertEqual(adapter["originalFunctionSHA256"], addendum.sha(original.encode()))
        self.assertEqual(adapter["adapterSHA256"], addendum.sha(adapted.encode()))
        self.assertIs(adapter["sandboxBodyChanged"], False)
        self.assertIs(adapter["originalRunnerExecutedUnchanged"], False)
        self.assertEqual(runner.__name__, "run_oracle")
        self.assertEqual(addendum.sha(self.frozen_raw),
                         "33df33457cf226747a439923c6ae0670b0e02a8fc6d8cd6b048fbd066c1e95c7")

    def test_adapter_rejects_frozen_source_anchor_mutation(self):
        changed = self.frozen_raw.replace(b'context["directory"] / "oracle.ts"',
                                          b'context["directory"] / "oracle.changed.ts"', 1)

        with self.assertRaisesRegex(ValueError, "adapter anchor differs"):
            addendum.adapted_runner(self.support, changed)

    def test_source_pin_recheck_rejects_mutated_input_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "source.ts"
            path.write_bytes(b"qualified source\n")
            _, record = self.support_module.read_regular(path)
            path.write_bytes(b"mutated source\n")

            with self.assertRaisesRegex(ValueError, "SHA256 differs"):
                self.support_module.recheck({"source": record})

    def test_receipt_rejects_incomplete_asset_roster(self):
        with self.assertRaisesRegex(ValueError, "raw oracle receipt roster differs"):
            self.read_observation({"stdout": {}})

    def test_receipt_rejects_asset_length_or_digest_tampering(self):
        evidence = {
            name: self.getter.bound_assets(b"{}\n")
            for name in ("observation", "attempt", "stdout", "stderr")
        }
        evidence["stdout"]["bytes"] += 1

        with self.assertRaisesRegex(ValueError, "retained raw evidence differs"):
            self.read_observation(evidence)

    def test_receipt_rejects_noncanonical_json_duplicate_keys(self):
        evidence = {
            name: self.getter.bound_assets(b'{"duplicate":1,"duplicate":2}\n')
            for name in ("observation", "attempt", "stdout", "stderr")
        }

        with self.assertRaisesRegex(ValueError, "Duplicate JSON key"):
            self.read_observation(evidence)

    def test_qualification_rejects_semantic_failure_with_wrong_negative_counter(self):
        result = oracle_result(outcome="FAIL", symbol_calls=1, to_string_calls=0,
                               value_of_calls=0, message_exact=False)

        with self.assertRaisesRegex(ValueError, "negative control did not call toString"):
            addendum.qualified_case(result, 1, "to-string-first")

    def test_each_negative_control_requires_its_distinguishing_runtime_counter(self):
        fixtures = (
            ("to-string-first", {"symbol_calls": 1, "to_string_calls": 1}),
            ("value-of-first", {"symbol_calls": 1, "value_of_calls": 1}),
            ("double-string", {"symbol_calls": 2}),
        )
        for fixture, counters in fixtures:
            with self.subTest(fixture=fixture):
                result = oracle_result(outcome="FAIL", **counters)
                addendum.qualified_case(result, 1, fixture)

    def test_unknown_oracle_scope_and_unexpected_success_are_rejected(self):
        wrong_scope = oracle_result()
        wrong_scope["scope"] = "generic-error-formatting"
        with self.assertRaisesRegex(ValueError, "exact new oracle scope"):
            addendum.qualified_case(wrong_scope, 0, "narrow")

        wrong_hint = oracle_result(outcome="PASS", symbol_hints=["default"])
        with self.assertRaisesRegex(ValueError, "control failed for another reason"):
            addendum.qualified_case(wrong_hint, 0, "narrow")


if __name__ == "__main__":
    unittest.main()
