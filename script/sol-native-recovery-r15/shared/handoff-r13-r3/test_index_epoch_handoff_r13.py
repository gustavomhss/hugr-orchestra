"""HandoffR3 keeps the strict index epoch before authority and native Task/H3 authority afterward."""
import json
import types
import unittest
from unittest.mock import Mock, patch

import test_handoff_r13 as F

A, P, G, R = F.A, F.P, F.G, F.R

class HandoffIndexEpochTests(unittest.TestCase):
    def test_observer_dependency_is_separate_from_historical_admission(self):
        adapter = A.observation_adapter_provenance(F.FILES)
        self.assertEqual(adapter['sourceManifestSHA256'], A.NATIVE_OBSERVATION_ADAPTER_MANIFEST)
        self.assertEqual(adapter['indexEpochHelperSHA256'], F.I.sha(F.FILES['index_stat_epoch_r13.py']))
        self.assertEqual(adapter['nativeAdmissionSourceManifestSHA256'], A.NATIVE_RECOVERY_ADAPTER_MANIFEST)
        self.assertEqual(adapter['testCount'], 66)
        value = P.provenance(F.CONTEXT, F.MODULES, F.FILES, F.MANIFEST, F.OPERATOR)
        self.assertEqual(value['observationAdapter'], adapter)
        self.assertEqual(value['nativeRecoveryAdapter'], A.native_adapter_provenance(F.FILES))
        self.assertEqual(value['qualifiedDependencies'], {row['path']: row['sha256'] for row in F.ORACLE['files']})
        self.assertEqual(value['qualifiedManifests']['nativeRecovery'], A.RECOVERY_MANIFEST)
        self.assertNotIn('r13IndexEpoch', value)

    def test_changed_observer_manifest_or_shared_helper_is_refused(self):
        for name in ('native-observation-adapter-manifest.json', 'index_stat_epoch_r13.py'):
            changed = dict(F.FILES)
            changed[name] += b'\n'
            with self.subTest(name=name), self.assertRaises(ValueError):
                A.observation_adapter_provenance(changed)

    def epoch_fixture(self):
        context, rows = F.FilesystemGuardTests().context()
        original = '8' * 64; observed = '9' * 64
        index = str(G.CASE / '.git/index')
        next(row for row in rows if row['path'] == index)['sha256'] = original
        def actual(path):
            value = dict(next(row for row in rows if row['path'] == path))
            if path == index:
                value['sha256'] = observed
            return value
        context['helper'].hash_file = actual
        proof = {'receipt': {'synthetic': True}, 'readbackSHA256': 'a' * 64}
        epoch = types.SimpleNamespace(ORIGINAL_SHA256=original, OBSERVED_SHA256=observed, INDEX_BYTES=5,
                                      verify_epoch=Mock(return_value=proof))
        return context, rows, epoch

    def test_pre_task_reconciles_exactly_one_index_and_preserves_other_members(self):
        context, rows, epoch = self.epoch_fixture()
        value = G.preserved_epoch_files(context, epoch)
        self.assertEqual(value['epochVerifiedIndexMembers'], 1)
        self.assertEqual(value['checkedUnchangedMembers'], len(rows) - 1)
        self.assertFalse(value['canonicalIndexBytesUnchanged'])
        self.assertFalse(value['postTask'])
        self.assertEqual(value['historicalRosterSHA256'], F.I.sha(F.I.encoded(rows)))
        self.assertEqual(epoch.verify_epoch.call_count, 2)
        for call in epoch.verify_epoch.call_args_list:
            self.assertEqual(call.args, (context, A.NATIVE_OBSERVATION_ADAPTER_MANIFEST))

    def test_pre_task_refuses_unknown_index_and_any_other_file_change(self):
        for path in (str(G.CASE / '.git/index'), str(G.CASE / G.HELPER_PATH),
                     str(G.ROOT / 'operator/history-r13/empty')):
            context, rows, epoch = self.epoch_fixture()
            original_hash = context['helper'].hash_file
            def tampered(name):
                value = original_hash(name)
                if name == path:
                    value['sha256'] = 'f' * 64
                return value
            context['helper'].hash_file = tampered
            with self.subTest(path=path), self.assertRaises(ValueError):
                G.preserved_epoch_files(context, epoch)

    def runtime_fixture(self):
        live = {'receipt': {'synthetic': True}, 'verification': {'scope': 'current-captured-clean-case'}}
        retained = {'receipt': {'synthetic': True}}
        epoch = types.SimpleNamespace(verify_epoch=Mock(return_value=live), receipt_readback=Mock(return_value=retained))
        modules = dict(F.MODULES, index_stat_epoch_r13=epoch,
            historical_readonly_view_r13=types.SimpleNamespace(verify_view=Mock(return_value={'synthetic': True})))
        program = "import json\nprint(json.dumps({'schema':'synthetic-operation','report':{}}))\n"
        return modules, epoch, program, live, retained

    def test_owner_and_fallback_apply_switch_to_historical_after_authority_submission(self):
        for phase, live_count, history_count in (
                ('presentation-inspect', 2, 0), ('owner-inspect', 2, 0),
                ('owner-apply', 1, 1), ('fallback-apply', 1, 1)):
            modules, epoch, program, live, retained = self.runtime_fixture()
            with self.subTest(phase=phase), patch.object(R, 'build', return_value=(program, {}, {})):
                value = R.execute({'phase': phase}, F.CONTEXT, object(), modules, F.FILES, F.MANIFEST, F.OPERATOR)
            self.assertEqual(epoch.verify_epoch.call_count, live_count)
            self.assertEqual(epoch.receipt_readback.call_count, history_count)
            expected = retained if history_count else live
            self.assertEqual(value['r13IndexEpoch'], expected)
            self.assertEqual(value['report']['r13IndexEpoch'], expected)

    def test_dispatch_and_h3_use_retained_epoch_without_asserting_current_index(self):
        for phase in ('dispatch-observe', 'held-observe'):
            modules, epoch, program, live, retained = self.runtime_fixture()
            epoch.verify_epoch.side_effect = AssertionError('Post-Task canonical index belongs to Task/H3')
            with self.subTest(phase=phase), patch.object(R, 'build', return_value=(program, {'state': {}}, {})), \
                 patch.object(A, 'checked_held'):
                value = R.execute({'phase': phase}, F.CONTEXT, object(), modules, F.FILES, F.MANIFEST, F.OPERATOR)
            epoch.verify_epoch.assert_not_called()
            self.assertEqual(epoch.receipt_readback.call_count, 2)
            self.assertEqual(value['r13IndexEpoch'], retained)
            self.assertNotIn('verification', value['r13IndexEpoch'])

    def test_missing_epoch_blocks_before_pre_task_composition(self):
        modules, epoch, program, live, retained = self.runtime_fixture()
        epoch.verify_epoch.side_effect = ValueError('synthetic missing index epoch')
        with patch.object(R, 'build') as build, self.assertRaisesRegex(ValueError, 'synthetic missing index epoch'):
            R.execute({'phase': 'owner-inspect'}, F.CONTEXT, object(), modules, F.FILES, F.MANIFEST, F.OPERATOR)
        build.assert_not_called()

    def test_original_post_task_delegation_remains_only_two_writes_and_index(self):
        context, rows, epoch = self.epoch_fixture()
        epoch.verify_epoch.side_effect = AssertionError('Historical preservation has no current epoch assertion')
        value = G.preserved_files(context, True)
        self.assertEqual(set(value['delegatedToNativeTaskIndexAndH3']), G.POST_DELEGATED)
        self.assertEqual(value['checkedMembers'], len(rows) - 3)
        self.assertEqual(value['schema'], 'sol-r13-handoff-preserved-files')
        self.assertNotIn('r13IndexEpoch', value)
        epoch.verify_epoch.assert_not_called()

if __name__ == '__main__':
    unittest.main()
