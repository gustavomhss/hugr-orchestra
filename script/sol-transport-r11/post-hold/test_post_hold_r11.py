"""Pure transport-boundary tests; run only on an actual Linux Actions guard job."""
import ast
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
import unittest

HERE = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location('r11_later_transport', HERE / 'r11_later_transport.py')
B = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(B)


def string_constant(name, symbol):
    tree = ast.parse((HERE / 'qualified-source' / name).read_text())
    node = next(n for n in tree.body if isinstance(n, ast.Assign)
                and any(isinstance(v, ast.Name) and v.id == symbol for v in n.targets))
    return ast.literal_eval(node.value)


class TransportTests(unittest.TestCase):
    def test_all_qualified_sources_and_both_historical_maps_remain_byte_exact(self):
        for name, expected in B.PINS.items():
            with self.subTest(file=name):
                self.assertEqual(hashlib.sha256((HERE / name).read_bytes()).hexdigest(), expected)

    def test_delta_adaptation_keeps_historical_checks_and_changes_only_current_transport(self):
        original = string_constant('runtime_delta_v10.py', '_READBACK')
        adapted = B.adapt_delta(original)
        ast.parse(adapted)
        before, after = ast.parse(original), ast.parse(adapted)
        protected = ['_delta_directory', '_delta_read', '_delta_git', '_delta_effect', '_delta_permissions', '_delta_historical']
        for name in protected:
            first = next(n for n in before.body if isinstance(n, ast.FunctionDef) and n.name == name)
            second = next(n for n in after.body if isinstance(n, ast.FunctionDef) and n.name == name)
            self.assertEqual(ast.dump(first, include_attributes=False), ast.dump(second, include_attributes=False))
        self.assertIn('checked_host_api(host_api, expected_identity)', adapted)
        self.assertIn("str(stage['bindings'][bound]) == str(_r11_source_host[key])", adapted)
        self.assertIn("str(payload.get(key)) == str(_r11_execution_host[key])", adapted)
        self.assertIn("cohort['boundary']['sessions'] == V10_TRANSPORT['sessions']", adapted)
        self.assertIn("checked_native_prefix_rows(rows, expected", adapted)

    def test_changed_or_duplicate_transport_anchor_refuses_source_construction(self):
        original = string_constant('runtime_delta_v10.py', '_READBACK')
        for changed in (original.replace("'actual Actions job marker differs'", "'changed'"), original + original):
            with self.assertRaises(ValueError):
                B.adapt_delta(changed)

    def test_private_index_reader_and_all_nonhost_held_checks_are_preserved(self):
        original = string_constant('held_candidate_v10.py', 'REMOTE')
        adapted = B.adapt_held(original)
        before, after = ast.parse(original), ast.parse(adapted)
        for first in before.body:
            if not isinstance(first, ast.FunctionDef) or first.name == '_hc_acquire':
                continue
            second = next(n for n in after.body if isinstance(n, ast.FunctionDef) and n.name == first.name)
            self.assertEqual(ast.dump(first, include_attributes=False), ast.dump(second, include_attributes=False))
        old = "        _hc_need(str(state[state_key]) == str(payload[payload_key]), 'host binding differs: ' + state_key)"
        replacement = """        _hc_need(str(state[state_key]) == str(_r11_source_host[payload_key]), 'historical state host was relabeled: ' + state_key)
        _hc_need(str(payload[payload_key]) == str(_r11_execution_host[payload_key]), 'current r11 host differs: ' + payload_key)"""
        self.assertEqual(adapted.replace(replacement, old, 1), original)
        with self.assertRaises(ValueError):
            B.adapt_held(adapted)

    def test_transport_payload_does_not_relabel_or_mutate_historical_state(self):
        old_state = {'hostRun': 46811122274, 'hostJob': 143221740085, 'hostAttempt': 1,
                     'c6EvidenceDelivery': {'manifest': {'hostRun': 46811122274}}}
        before = copy.deepcopy(old_state)
        common = SimpleNamespace(SID='synthetic-session', PROJECT='synthetic-project', RUNTIME='5' * 40,
                                 CARD_ID='synthetic-card', REPORT_NAME='report', REPORT_SHA='a' * 64)
        context = SimpleNamespace(common=common, first=SimpleNamespace(CASE=Path('/synthetic/case')),
                                  host={'runID': 90000012345, 'jobID': 90000012346, 'attempt': 2}, state=old_state)
        payload = B.transport_payload(context)
        self.assertEqual(payload['runID'], 90000012345)
        self.assertEqual(payload['state'], before)
        payload['state']['c6EvidenceDelivery']['manifest']['hostRun'] = 1
        self.assertEqual(context.state, before)

    def test_saved_held_validator_changes_only_its_host_comparison(self):
        source = (HERE / 'qualified-source/held_candidate_v10.py').read_text()
        tree = ast.parse(source)
        function = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == 'checked_held')
        original = ast.get_source_segment(source, function)
        changed = B.replace_once(original, 'str(host[left]) == str(state[right])',
                                 'str(host[left]) == str(_r11_current_host[left])', 'saved held current host')
        self.assertEqual(changed.replace('str(_r11_current_host[left])', 'str(state[right])', 1), original)
        self.assertIn("held['planReview']['data']['verdict'] == 'APPROVE'", changed)
        self.assertIn("held['index']['sha256'] == held['indexPinned']['data']['indexSHA256']", changed)

    def test_remote_guard_checks_actual_history_sources_and_never_submits_input(self):
        tree = ast.parse(B.REMOTE_GUARD)
        self.assertIn("_r11_first.check_host(_r11_bundle)", B.REMOTE_GUARD)
        self.assertIn("check_historical_inventory(_r11_first, _r11_bundle)", B.REMOTE_GUARD)
        self.assertIn("_r11_first.check_records(_r11_db)", B.REMOTE_GUARD)
        self.assertIn("_r11_first.custody()", B.REMOTE_GUARD)
        self.assertIn("payload['state'] == {**_r11_original_state", B.REMOTE_GUARD)
        calls = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)]
        self.assertFalse(any(n.func.attr in ('permission_phase', 'dispatch_phase', 'preflight') for n in calls))
        self.assertNotIn('/prompt', B.REMOTE_GUARD)

    def test_posthold_guard_leaves_live_index_to_actual_task_index_pinned(self):
        source = B._function_source('check_historical_inventory')
        self.assertNotIn('currentCaseIndex', source)
        self.assertNotIn('CASE_INDEX_SHA', source)
        self.assertIn("bundle['inventory']['files']", source)
        self.assertIn("bundle['inventory']['oldArms']", source)
        native_reader = string_constant('held_candidate_v10.py', 'REMOTE')
        self.assertIn("index_pinned['data']['indexSHA256']", native_reader)
        self.assertIn("index_after == index", native_reader)

    def test_source_package_manifest_matches_its_delivery(self):
        raw = (HERE / 'source-manifest.json').read_bytes()
        B.validate_package(HERE, hashlib.sha256(raw).hexdigest())
        with self.assertRaises(ValueError):
            B.validate_package(HERE, '0' * 64)


if __name__ == '__main__':
    unittest.main()
