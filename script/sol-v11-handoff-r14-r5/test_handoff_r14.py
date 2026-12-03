"""Synthetic Linux qualification of current authority, preserved controls and isolated handoff."""
import ast
import base64
import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

import handoff_r14 as E

HERE = Path(__file__).resolve().parent
MANIFEST = E.sha((HERE / 'source-manifest.json').read_bytes())
FILES, OWN = E.bootstrap(HERE, MANIFEST)
A = OWN['handoff_authority_r14']
S = OWN['handoff_source_r13']
P = OWN['handoff_prepare_r13']
R = OWN['handoff_runtime_r13']
G = OWN['handoff_guard_r13']
I = OWN['handoff_io_r13']
MODULES = S.load_qualified(FILES, HERE)
OPERATOR = E.sha(FILES['handoff_r14.py'])
from synthetic_handoff_r14 import HandoffFixture


class SourceContractTests(unittest.TestCase):
    def test_all_historical_qualified_oracles_remain_exact(self):
        oracle = json.loads(FILES['qualified-oracles.json'])
        for row in oracle['files']:
            self.assertEqual(len(FILES[row['path']]), row['bytes'])
            self.assertEqual(A.sha(FILES[row['path']]), row['sha256'])
        self.assertEqual({r['path'] for r in oracle['files']},
                         {name for name in FILES if name.startswith('qualified/')})

    def test_native_round_source_is_full_r5_with_separate_r4_history(self):
        selected, manifest = A.round_files(FILES)
        self.assertEqual(manifest['testCount'], A.ROUND_TESTS)
        old = json.loads(selected['historical-r4/source-manifest.json'])
        self.assertEqual(old['testCount'], 75)
        self.assertEqual(len(old['files']), 20)
        self.assertEqual(A.sha(selected['historical-r4/source-manifest.json']),
                         '0cff74ae4b890bfe81d6316c960fe02c762f339497eb0966e7b92cfab1fc17e1')
        self.assertEqual(A.sha(selected['source-manifest.json']), A.ROUND_MANIFEST)
        self.assertIn(b"'projectID': c.PROJECT", selected['round_guard_r14.py'])
        validation = json.loads(selected['historical-r5/source-manifest.json'])
        self.assertEqual(validation['testCount'], 22)
        self.assertEqual(len(validation['files']), 36)
        self.assertEqual(A.sha(selected['historical-r5/source-manifest.json']), A.VALIDATION_MANIFEST)
        self.assertEqual(manifest['schema'], 'sol-native-c2-round-validation-envelope-source-r14-r6')

    def test_changed_vendored_native_round_source_is_rejected(self):
        files = dict(FILES)
        files[A.ROUND_PREFIX + 'round_prepare_r14.py'] += b'\n'
        with self.assertRaises(ValueError):
            A.round_files(files)

    def test_changed_historical_qualified_source_is_rejected(self):
        files = dict(FILES); files['qualified/execution_remote_v11.py'] += b'\n'
        with self.assertRaises(ValueError):
            S.load_qualified(files, HERE)

    def test_owner_composition_has_only_fresh_attempt_and_result_paths(self):
        code = S.adapted_owner_remote(FILES['qualified/owner_reply_v11.py'].decode())
        compile(code, '<new-owner-composition>', 'exec')
        self.assertIn(A.NAMESPACE, code)
        self.assertIn("marker = operator/'owner-attempt.json'", code)
        self.assertIn("result_path = operator/'owner-result.json'", code)
        self.assertNotIn('tutubom-delegated-owner-v11-', code)
        self.assertNotIn("operator = root/'operator'", code)
        history = S.definition(code, 'check_history')
        self.assertEqual(history, 'def check_history(db):\n    return r13_native_preservation(db)\n')

    def test_presentation_composition_keeps_one_post_and_separate_durable_result(self):
        code = S.adapted_presentation_remote(FILES)
        compile(code, '<new-presentation-composition>', 'exec')
        self.assertIn("phase == 'presentation'", code)
        self.assertIn("marker = operator/'presentation-attempt.json'", code)
        self.assertIn("_r14_save_result(operator/'presentation-result.json', meta)", code)
        self.assertNotIn('marker.write_text', code)
        self.assertNotIn('recovery-v11-presentation-admission', code)
        self.assertLess(code.index("with marker.open('x')"), code.index("method='POST'"))
        self.assertEqual(code.count("method='POST'"), 1)

    def test_dispatch_composition_reads_and_writes_new_namespaces(self):
        code = S.dispatch_definitions(FILES)
        compile(code, '<new-dispatch-composition>', 'exec')
        self.assertIn(A.NAMESPACE, code)
        self.assertIn('first-task-attempt.json', code)
        self.assertIn('first-task-response.private.json', code)
        self.assertNotIn('tutubom-first-task-v11-', code)
        self.assertNotIn('tutubom-delegated-owner-v11-', code)

    def test_h3_composition_uses_current_card_and_exact_new_pointer_twice(self):
        constants = S.held_remote_constants(MODULES)
        remote = S.adapted_held_remote(FILES['qualified/held_candidate_v11.py'].decode())
        compile(constants + remote, '<new-held-composition>', 'exec')
        self.assertIn("_HC_CARD = 'sol-native-scope-recovery-r14-c2'", constants)
        self.assertEqual(remote.count(A.ACTIVE_REVIEW_PATH), 2)
        self.assertNotIn("root / 'operator/active-review.json'", remote)

    def test_h3_reader_uses_verified_actual_bun_without_ambient_path_lookup(self):
        code = S.adapted_held_remote(FILES['qualified/held_candidate_v11.py'].decode())
        self.assertIn("subprocess.run([_r14_native_bun(), '--eval', _HC_NATIVE_READER]", code)
        self.assertNotIn("subprocess.run(['bun', '--eval', _HC_NATIVE_READER]", code)
        cold = mock.MagicMock()
        binary = Path('/synthetic/qualified/bin/bun')
        cold.q.process_boundary.return_value = ({}, binary, {})
        cold.hash_file.return_value = {'path': str(binary), 'sha256': 'a' * 64}
        namespace = {'_r13_cold': cold, 'HOST': {'synthetic': True}, 'need': S.need,
                     '_r13_context': {'mapping': {'nativeBinary': cold.hash_file.return_value}}}
        exec(S.definition(R.PRELUDE, '_r14_native_bun'), namespace)
        self.assertEqual(namespace['_r14_native_bun'](), str(binary))
        cold.q.process_boundary.assert_called_once_with(namespace['HOST'])

    def test_h3_reader_rejects_changed_qualified_binary(self):
        cold = mock.MagicMock()
        cold.q.process_boundary.return_value = ({}, Path('/synthetic/foreign/bun'), {})
        cold.hash_file.return_value = {'sha256': 'b' * 64}
        namespace = {'_r13_cold': cold, 'HOST': {'synthetic': True}, 'need': S.need,
                     '_r13_context': {'mapping': {'nativeBinary': {'sha256': 'a' * 64}}}}
        exec(S.definition(R.PRELUDE, '_r14_native_bun'), namespace)
        with self.assertRaises(ValueError):
            namespace['_r14_native_bun']()

    def test_source_anchor_drift_refuses_instead_of_silently_skipping_guard(self):
        changed = FILES['qualified/owner_reply_v11.py'].decode().replace('Pinned current host differs', 'changed')
        with self.assertRaises(ValueError):
            S.adapted_owner_remote(changed)

    def test_post_task_common_program_never_calls_historical_composition(self):
        with mock.patch.object(MODULES['native_recovery_contract_r13'], 'compose_evidence',
                               side_effect=AssertionError('historical preTask composition forbidden')):
            value = S.evidence_program(MODULES, {}, {}, include_historical=False)
        self.assertEqual(value, MODULES['native_v11_common'].REMOTE_COMMON)

    def test_index_epoch_is_live_before_task_and_retained_after_owner(self):
        epoch = mock.MagicMock()
        modules = dict(MODULES, index_stat_epoch_r13=epoch)
        R.index_epoch_readback({}, modules, 'presentation-inspect')
        epoch.verify_epoch.assert_called_once()
        R.index_epoch_readback({}, modules, 'owner-apply', after=True)
        epoch.receipt_readback.assert_called_once()
        epoch.reset_mock()
        R.index_epoch_readback({}, modules, 'held-observe')
        epoch.receipt_readback.assert_called_once()
        epoch.verify_epoch.assert_not_called()

    def test_pre_and_post_guard_preserve_original_scope_sets(self):
        self.assertEqual(G.WRITE_PATHS, ('packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts'))
        self.assertEqual(G.HELPER_BLOB, '495927463b2855662ee516ca7c9a63c341d2ad25')
        self.assertEqual(G.POST_DELEGATED, {str(G.CASE / '.git/index'), *(str(G.CASE / p) for p in G.WRITE_PATHS)})


class AuthorityTests(unittest.TestCase):
    def setUp(self):
        self.f = HandoffFixture(FILES, MODULES, MANIFEST, OPERATOR, OWN)
        self.addCleanup(self.f.close)

    def assert_rejected(self, value):
        with self.assertRaises(ValueError):
            A.reconstruct(value, FILES, self.f.modules)

    def test_complete_actual_shape_reconstructs_offline_without_native_primitives(self):
        with mock.patch('builtins.open', side_effect=AssertionError('no file reads')), \
             mock.patch('sqlite3.connect', side_effect=AssertionError('no native DB')), \
             mock.patch('subprocess.run', side_effect=AssertionError('no subprocess')), \
             mock.patch('urllib.request.urlopen', side_effect=AssertionError('no network')):
            proof = A.validate(self.f.bundle, FILES, self.f.modules)
        self.assertEqual(proof['sourceManifestSHA256'], A.ROUND_MANIFEST)
        self.assertEqual(proof['qualification']['testsRun'], A.ROUND_TESTS)
        self.assertEqual(proof['bundleSHA256'], A.sha(A.encoded(self.f.bundle)))
        self.assertFalse(proof['ownerConsentCreatedByConsumer'])

    def test_historical_state_and_fix_first_stay_distinct_from_current(self):
        bound = A.reconstruct(self.f.bundle, FILES, self.f.modules)
        self.assertNotEqual(bound['state']['planRevisionID'], self.f.c.HISTORICAL_PLAN)
        self.assertNotEqual(bound['state']['workCardHash'], self.f.c.FIXED_ASSETS['originalCard'])
        historical = json.loads(A.unpack(bound['plan']['sources']['fixFirst']))
        self.assertEqual(historical['data']['verdict'], 'FIX_FIRST')
        self.assertEqual(bound['authority']['result']['review']['data']['verdict'], 'APPROVE')
        self.assertFalse(bound['authority']['ownerConsentCreated'])

    def test_old_or_fabricated_approve_outer_export_is_rejected(self):
        value = copy.deepcopy(self.f.bundle); exported = json.loads(A.unpack(value['authority']))
        exported['result']['review']['id'] = self.f.c.FIX_FIRST_ID
        value['authority'] = A.asset(A.encoded(exported))
        self.assert_rejected(value)

    def test_current_state_relabel_is_rejected(self):
        value = copy.deepcopy(self.f.bundle); exported = json.loads(A.unpack(value['authority']))
        exported['state']['hostRun'] += 1
        value['authority'] = A.asset(A.encoded(exported))
        self.assert_rejected(value)

    def test_missing_actual_phase_attempt_is_rejected(self):
        value = copy.deepcopy(self.f.bundle); del value['phaseAttempts']['validation']
        self.assert_rejected(value)

    def test_foreign_phase_request_is_rejected(self):
        value = copy.deepcopy(self.f.bundle); attempt = json.loads(A.unpack(value['phaseAttempts']['review']))
        attempt['requestSHA256'] = '0' * 64
        value['phaseAttempts']['review'] = A.asset(A.encoded(attempt))
        self.assert_rejected(value)

    def test_changed_original_seal_prefix_is_rejected(self):
        value = copy.deepcopy(self.f.bundle); attempt = json.loads(A.unpack(value['phaseAttempts']['plan']))
        attempt['baselinePrefix']['lastSealHash'] = 'f' * 64
        value['phaseAttempts']['plan'] = A.asset(A.encoded(attempt))
        self.assert_rejected(value)

    def test_nonlinux_qualification_is_rejected(self):
        value = copy.deepcopy(self.f.bundle); jobs = json.loads(A.unpack(value['qualification']['evidence']['jobs']))
        jobs['jobs'][0]['labels'] = ['macos']
        value['qualification']['evidence']['jobs'] = A.asset(A.encoded(jobs))
        self.assert_rejected(value)

    def test_failed_qualification_is_rejected(self):
        value = copy.deepcopy(self.f.bundle); run = json.loads(A.unpack(value['qualification']['evidence']['run']))
        run['conclusion'] = 'failure'
        value['qualification']['evidence']['run'] = A.asset(A.encoded(run))
        self.assert_rejected(value)

    def test_prior_round_workflow_is_rejected(self):
        value = copy.deepcopy(self.f.bundle); run = json.loads(A.unpack(value['qualification']['evidence']['run']))
        run['path'] = '.github/workflows/sol-native-c2-round-r14-r3.yml'
        value['qualification']['evidence']['run'] = A.asset(A.encoded(run))
        self.assert_rejected(value)

    def test_reencoded_authority_is_not_mistaken_for_exact_export(self):
        value = copy.deepcopy(self.f.bundle)
        value['authority'] = A.asset(A.unpack(value['authority']) + b' ')
        self.assert_rejected(value)

    def test_corrupt_asset_digest_is_rejected(self):
        value = copy.deepcopy(self.f.bundle); value['authority']['sha256'] = '0' * 64
        self.assert_rejected(value)

    def test_data_only_builder_requires_all_markers_and_actual_ci(self):
        qualification_raw = {name: A.unpack(value) for name, value in self.f.bundle['qualification']['evidence'].items()}
        attempts_raw = {name: A.unpack(value) for name, value in self.f.bundle['phaseAttempts'].items()}
        got = E.prepare_authority_bundle(A.unpack(self.f.bundle['authority']), qualification_raw,
            self.f.bundle['qualification']['jobID'], attempts_raw, A, FILES, self.f.modules)
        self.assertEqual(got, self.f.bundle)


    def test_original_validation_and_current_observer_have_separate_qualified_origins(self):
        bound = A.reconstruct(self.f.bundle, FILES, self.f.modules)
        proof = A.validate(self.f.bundle, FILES, self.f.modules)
        self.assertEqual(bound['state']['r14SourceManifestSHA256'], A.VALIDATION_MANIFEST)
        self.assertEqual(bound['attempts']['plan']['sourceManifestSHA256'],
                         self.f.reconciliation.PLAN_SOURCE_MANIFEST)
        self.assertEqual(bound['attempts']['validation']['sourceManifestSHA256'], A.VALIDATION_MANIFEST)
        self.assertEqual(bound['attempts']['review']['sourceManifestSHA256'], A.ROUND_MANIFEST)
        self.assertEqual(proof['validationAdmissionSourceManifestSHA256'], A.VALIDATION_MANIFEST)
        self.assertEqual(proof['validationObservationSourceManifestSHA256'], A.ROUND_MANIFEST)
        self.assertEqual(proof['validationEnvelope']['originalValidationQualification']['testsRun'], 22)
        self.assertEqual(proof['qualification']['testsRun'], 26)
        self.assertEqual(proof['planReconciliation']['operationSourceManifestSHA256'], A.VALIDATION_MANIFEST)

    def test_retained_validation_envelope_preserves_raw_failure_and_unmodified_event(self):
        bound = A.reconstruct(self.f.bundle, FILES, self.f.modules)
        retained = bound['validationEnvelope']
        self.assertEqual(A.encoded(retained['bundle']), retained['raw'])
        self.assertEqual(retained['bundle']['attempt'], self.f.bundle['phaseAttempts']['validation'])
        original = json.loads(A.unpack(retained['bundle']['observation']))
        current = bound['observations']['validation']
        self.assertEqual(original['events'], current['events'])
        self.assertEqual(original['parentHead'], 7704)
        self.assertEqual(bound['records']['native-validation.json']['seq'], 7655)
        self.assertNotIn('id', bound['records']['native-validation.json']['data'])
        self.assertIn(b"KeyError: 'id'", A.unpack(retained['bundle']['failedObserver']))
        self.assertEqual(retained['summary']['originalR5ObserverOutcome'], 'refused-KeyError-data-id')
        self.assertFalse(retained['summary']['eventPayloadModified'])
        self.assertFalse(retained['summary']['validationResubmitted'])

    def test_validation_attempt_cannot_be_relabelled_as_the_new_observer(self):
        value = copy.deepcopy(self.f.bundle)
        attempt = json.loads(A.unpack(value['phaseAttempts']['validation']))
        attempt['sourceManifestSHA256'] = A.ROUND_MANIFEST
        value['phaseAttempts']['validation'] = A.asset(A.encoded(attempt))
        self.assert_rejected(value)

    def test_original_validation_state_cannot_claim_the_current_review_source(self):
        state = copy.deepcopy(self.f.authority['state'])
        state['r14SourceManifestSHA256'] = A.ROUND_MANIFEST
        with self.assertRaisesRegex(ValueError, 'r14SourceManifestSHA256'):
            A.checked_current_state(state)

    def test_export_requires_retained_validation_envelope_as_a_separate_raw_source(self):
        value = copy.deepcopy(self.f.bundle)
        exported = json.loads(A.unpack(value['authority']))
        del exported['sources']['validationEnvelope']
        value['authority'] = A.asset(A.encoded(exported))
        self.assert_rejected(value)



class CurrentHandoffTests(unittest.TestCase):
    def setUp(self):
        self.f = HandoffFixture(FILES, MODULES, MANIFEST, OPERATOR, OWN)
        self.addCleanup(self.f.close)

    def test_current_presentation_derives_all_inputs_from_reconstructed_authority(self):
        prepared = P.validate_presentation(self.f.presentation, self.f.context, self.f.modules, FILES, MANIFEST, OPERATOR)
        self.assertEqual(prepared['input']['methodVersion'], 'sol-recovery-20261202-r14-c2')
        self.assertEqual(prepared['input']['validationRecordID'], self.f.authority['bindings']['validationRecordID'])
        self.assertEqual(prepared['input']['intent']['prompt'].encode(), self.f.f.raws['originalIntent'])
        self.assertIn('maestro_arsenal_execute', P.unb64(prepared['requestB64']).decode())

    def test_presentation_cannot_start_from_another_terminal_head(self):
        with self.assertRaises(ValueError):
            P.presentation_from_bundle(self.f.bundle, self.f.context, self.f.modules, FILES, MANIFEST, OPERATOR, 7650)

    def test_current_owner_reconstructs_same_actual_first_reply_contract(self):
        owner = P.validate_owner(self.f.owner, self.f.context, self.f.modules, FILES, MANIFEST, OPERATOR)
        self.assertEqual(owner['schema'], 'sol-delegated-owner-r14-prepared-v1')
        self.assertEqual(json.loads(P.unb64(owner['requestB64']))['prompt']['text'], 'aprovo')
        self.assertFalse(owner['delegation']['physicalUserTyping'])
        self.assertEqual(owner['activeReviewGuard']['current']['path'], A.ACTIVE_REVIEW_PATH)

    def test_owner_cannot_change_delegation_or_request(self):
        for field in ('delegation', 'requestB64'):
            value = copy.deepcopy(self.f.owner)
            if field == 'delegation':
                value[field]['physicalUserTyping'] = True
            else:
                value[field] = base64.b64encode(b'{"prompt":{"text":"other"}}').decode()
            with self.subTest(field=field), self.assertRaises(ValueError):
                P.validate_owner(value, self.f.context, self.f.modules, FILES, MANIFEST, OPERATOR)

    def test_owner_requires_exact_rendered_native_presentation(self):
        value = copy.deepcopy(self.f.owner)
        value['sourceFilesB64']['presentation-rendered.txt'] = P.b64(b'changed')
        with self.assertRaises(ValueError):
            P.validate_owner(value, self.f.context, self.f.modules, FILES, MANIFEST, OPERATOR)

    def test_owner_cannot_use_the_historical_review_pointer(self):
        value = copy.deepcopy(self.f.owner)
        pointer = dict(self.f.authority['activeReview'], workCardID='sol-native-scope-recovery-v11')
        value['sourceFilesB64']['active-review.json'] = P.b64(A.encoded(pointer))
        with self.assertRaises(ValueError):
            P.validate_owner(value, self.f.context, self.f.modules, FILES, MANIFEST, OPERATOR)

    def test_first_dispatch_and_held_prove_the_current_card_and_unchanged_six_fields(self):
        state = dict(self.f.authority['state'], validationRecordID=self.f.owner['validationRecordID'])
        S.checked_dispatch(self.f.modules, FILES, self.f.dispatch_raw, A.sha(self.f.dispatch_raw), state, self.f.host)
        S.checked_held(self.f.modules, FILES, self.f.held_raw, state, self.f.host)
        S.checked_held_dispatch(self.f.held, state, self.f.dispatch)
        self.assertEqual(len(self.f.held['taskCall']['data']['input']), 6)

    def test_historical_card_cannot_authorize_current_held(self):
        value = copy.deepcopy(self.f.held); value['workCardID'] = 'sol-native-scope-recovery-v11'
        with self.assertRaises(ValueError):
            S.checked_held_dispatch(value, self.f.authority['state'], self.f.dispatch)

    def test_task_cannot_add_model_or_change_ordered_writes(self):
        state = dict(self.f.authority['state'], validationRecordID=self.f.owner['validationRecordID'])
        for kind in ('model', 'writes'):
            value = copy.deepcopy(self.f.held)
            if kind == 'model':
                value['taskCall']['data']['input']['model'] = 'another'
            else:
                value['taskCall']['data']['input']['writePaths'].reverse()
            with self.subTest(kind=kind), self.assertRaises(ValueError):
                S.checked_held_dispatch(value, state, self.f.dispatch)

    def test_tail_factory_binds_five_argument_provenance_facade(self):
        bridge = self.f.bridge(E, HERE)
        got = bridge['prep'].provenance(self.f.context, self.f.modules, FILES, MANIFEST, OPERATOR)
        self.assertEqual(got, self.f.owner['r13Provenance'])
        self.assertEqual(bridge['activeReviewPath'], A.ACTIVE_REVIEW_PATH)
        self.assertEqual(bridge['source'].evidence_program(self.f.modules, self.f.host, {}, False),
                         self.f.modules['native_v11_common'].REMOTE_COMMON)

    def test_tail_report_separates_retained_current_c6_and_historical_v11(self):
        observed = {'executionHost': self.f.host, 'sourceStateSHA256': self.f.authority['stateSHA256']}
        report = A.report_readback(self.f.authority['state'], observed, self.f.bundle, FILES, self.f.modules)
        self.assertFalse(report['c6Reexecuted'])
        self.assertEqual(report['currentC6']['sourceManifestSHA256'], A.VALIDATION_MANIFEST)
        self.assertEqual(report['validationAdmissionSourceManifestSHA256'], A.VALIDATION_MANIFEST)
        self.assertEqual(report['validationObservationSourceManifestSHA256'], A.ROUND_MANIFEST)
        self.assertEqual(report['currentC6']['bindings']['planRevisionID'], self.f.authority['state']['planRevisionID'])
        self.assertNotEqual(report['currentC6']['readbackSHA256'], report['historicalV11C6ReadbackSHA256'])

    def test_foreign_live_state_cannot_reuse_current_c6_report(self):
        with self.assertRaises(ValueError):
            A.report_readback(self.f.authority['state'], {'executionHost': self.f.host, 'sourceStateSHA256': '0' * 64},
                             self.f.bundle, FILES, self.f.modules)

    def test_post_task_build_uses_current_authority_without_pre_task_composition(self):
        packet = P.packet('held-observe', self.f.owner_raw, expected_head=self.f.dispatch['parentHead'], dispatch_raw=self.f.dispatch_raw)
        with mock.patch.object(self.f.modules['native_recovery_contract_r13'], 'compose_evidence',
                               side_effect=AssertionError('preTask evidence after Task')):
            program, payload, proof = R.build(packet, self.f.context, self.f.modules, FILES, MANIFEST, OPERATOR)
        compile(program, '<current-held-operation>', 'exec')
        self.assertEqual(payload['r14Authority'], self.f.bundle)
        self.assertEqual(payload['state']['workCardID'], 'sol-native-scope-recovery-r14-c2')
        self.assertEqual(proof, self.f.owner['r13Provenance'])

    def test_readonly_staging_is_exclusive_and_refuses_changed_bytes(self):
        with tempfile.TemporaryDirectory() as temp:
            namespace = Path(temp) / 'current-handoff'; directory = namespace / 'native-inputs'
            with mock.patch.object(A, 'NAMESPACE', str(namespace)), \
                 mock.patch.object(A, 'CURRENT_SOURCE_DIRECTORY', str(directory)):
                payload = dict(self.f.presentation)
                result = R.stage_current_sources(self.f.bound, payload, self.f.modules, allow_create=True)
                self.assertEqual(R.stage_current_sources(self.f.bound, payload, self.f.modules,
                                                        allow_create=False), result)
                for row in result['files']:
                    self.assertEqual(Path(row['path']).stat().st_mode & 0o777, 0o400)
                wrong = copy.deepcopy(payload)
                wrong['files']['execution-intent.txt'] = P.b64(b'changed')
                with self.assertRaises(ValueError):
                    R.stage_current_sources(self.f.bound, wrong, self.f.modules, allow_create=True)
