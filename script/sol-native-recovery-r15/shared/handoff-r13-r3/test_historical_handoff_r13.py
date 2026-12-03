"""Additional HandoffR2 synthetic guards for the separately qualified readonly view."""
import copy
import json
import types
import unittest
from unittest.mock import patch, Mock

import test_handoff_r13 as F

A = F.A
P = F.P
R = F.R

class HandoffReadonlyViewTests(unittest.TestCase):
    def test_exact_native_adapter_dependency_preserves_historical_provenance(self):
        value = A.native_adapter_provenance(F.FILES)
        self.assertEqual(value['sourceManifestSHA256'], A.NATIVE_RECOVERY_ADAPTER_MANIFEST)
        self.assertEqual(value['historicalSourceManifestSHA256'], A.RECOVERY_MANIFEST)
        self.assertEqual(value['contractSHA256'], F.I.sha(F.FILES['qualified/native_recovery_contract_r13.py']))
        self.assertEqual(value['viewHelperSHA256'], F.I.sha(F.FILES['historical_readonly_view_r13.py']))
        self.assertEqual(value['testCount'], 42)
        proof = P.provenance(F.CONTEXT, F.MODULES, F.FILES, F.MANIFEST, F.OPERATOR)
        self.assertEqual(proof['qualifiedManifests'], {
            'plan': A.PLAN_MANIFEST, 'execution': A.EXECUTION_MANIFEST, 'postHold': A.POST_MANIFEST,
            'cold': A.COLD_MANIFEST, 'nativeRecovery': A.RECOVERY_MANIFEST})
        self.assertEqual(proof['qualifiedDependencies'], {row['path']: row['sha256'] for row in F.ORACLE['files']})
        self.assertEqual(proof['nativeRecoveryAdapter'], value)
        self.assertNotIn('r13HistoricalReadonlyView', proof)

    def test_changed_adapter_manifest_or_helper_is_refused(self):
        for name in ('native-recovery-adapter-manifest.json', 'historical_readonly_view_r13.py'):
            changed = dict(F.FILES)
            changed[name] += b'\n'
            with self.subTest(name=name), self.assertRaises(ValueError):
                A.native_adapter_provenance(changed)

    def test_evidence_composition_redirects_only_the_historical_directory(self):
        view = F.MODULES['historical_readonly_view_r13']
        original = 'common\n' + view.ANCHOR + "need(mode == 0o400, 'original guard')\n"
        with patch.object(F.N, 'compose_evidence', return_value=original) as compose:
            got = A.evidence_program(F.MODULES, F.NEW, {}, True)
        self.assertEqual(got, view.adapt_composition(original))
        self.assertEqual(got.replace(view.REPLACEMENT, view.ANCHOR, 1), original)
        compose.assert_called_once()
        with patch.object(view, 'adapt_composition', side_effect=AssertionError('post-Task does not compose old evidence')):
            self.assertEqual(A.evidence_program(F.MODULES, F.NEW, {}, False),
                             F.MODULES['native_v11_common'].REMOTE_COMMON)

    def test_runtime_verifies_existing_view_before_and_after_and_attaches_proof(self):
        observed = {'receipt': {'synthetic': True}, 'readbackSHA256': 'a' * 64}
        verify = Mock(return_value=observed)
        modules = dict(F.MODULES, historical_readonly_view_r13=types.SimpleNamespace(verify_view=verify))
        program = "import json\nprint(json.dumps({'schema':'synthetic-operation','report':{}}))\n"
        with patch.object(R, 'build', return_value=(program, {}, {})), \
             patch.object(modules['index_stat_epoch_r13'], 'receipt_readback', return_value={'synthetic': True}):
            got = R.execute({'phase': 'dispatch-observe'}, F.CONTEXT, object(), modules, F.FILES,
                            F.MANIFEST, F.OPERATOR)
        self.assertEqual(verify.call_count, 2)
        for call in verify.call_args_list:
            self.assertEqual(call.args, (F.CONTEXT, A.NATIVE_RECOVERY_ADAPTER_MANIFEST))
            self.assertEqual(call.kwargs, {})
        self.assertEqual(got['r13HistoricalReadonlyView'], observed)
        self.assertEqual(got['report']['r13HistoricalReadonlyView'], observed)

    def test_missing_or_changed_view_blocks_operation_before_composition(self):
        verify = Mock(side_effect=ValueError('synthetic missing view'))
        modules = dict(F.MODULES, historical_readonly_view_r13=types.SimpleNamespace(verify_view=verify))
        with patch.object(R, 'build') as build:
            with self.assertRaisesRegex(ValueError, 'synthetic missing view'):
                R.execute({'phase': 'owner-apply'}, F.CONTEXT, object(), modules, F.FILES,
                          F.MANIFEST, F.OPERATOR)
        build.assert_not_called()
        verify.assert_called_once_with(F.CONTEXT, A.NATIVE_RECOVERY_ADAPTER_MANIFEST)

    def test_held_observation_keeps_view_proof_without_old_evidence_prelude(self):
        observed = {'receipt': {'synthetic': True}, 'readbackSHA256': 'b' * 64}
        modules = dict(F.MODULES, historical_readonly_view_r13=types.SimpleNamespace(
            verify_view=Mock(return_value=observed)))
        program = "import json\nprint(json.dumps({'schema':'synthetic-held'}))\n"
        with patch.object(R, 'build', return_value=(program, {'state': {}}, {})), \
             patch.object(A, 'checked_held') as checked, \
             patch.object(modules['index_stat_epoch_r13'], 'receipt_readback', return_value={'synthetic': True}):
            got = R.execute({'phase': 'held-observe'}, F.CONTEXT, object(), modules, F.FILES,
                            F.MANIFEST, F.OPERATOR)
        self.assertEqual(got['r13HistoricalReadonlyView'], observed)
        self.assertEqual(json.loads(checked.call_args.args[2])['r13HistoricalReadonlyView'], observed)
        self.assertEqual(modules['historical_readonly_view_r13'].verify_view.call_count, 2)

if __name__ == '__main__':
    unittest.main()
