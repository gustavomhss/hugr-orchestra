"""New R15 Handoff seams using the real restore/COLD/native authority chain.

All hosts, receipts, qualifiers and native events in these fixtures are visibly
synthetic. Frozen predicates are composed without executing a native/provider call.
"""
import ast
import contextlib
import copy
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import types
import unittest
from unittest import mock

import handoff_bridge_r15 as H
from synthetic_bridge_r15 import bootstrap_for_tests, BridgeFixture

def own_qualification(env):
    b = env['common']; manifest = env['manifest']; pin = env['manifestSHA256']; count = manifest['testCount']
    run = {'id': 99010001, 'run_attempt': 1, 'head_sha': 'c' * 40, 'status': 'completed',
           'conclusion': 'success', 'path': H.WORKFLOW,
           'head_branch': 'sol-control-adendo' if 'controlAddendumSourceManifestSHA256' in manifest else 'sol-v11-operators',
           'repository': {'full_name': 'gustavomhss/hugr-orchestra'}}
    job = {'id': 99010002, 'run_id': run['id'], 'run_attempt': 1, 'head_sha': run['head_sha'],
           'status': 'completed', 'conclusion': 'success', 'labels': ['ubuntu-24.04']}
    roster = {'schema': 'sol-r13-source-roster', 'sourceManifestSHA256': pin,
              'status': 'PASS', 'files': manifest['files']}
    metadata = {'schema': 'sol-github-qualification-context-r13', 'runID': run['id'], 'attempt': 1,
                'headSHA': run['head_sha'], 'workflow': H.WORKFLOW, 'jobID': job['id']}
    result = {'schema': 'sol-r13-unittest-results', 'expectedTests': count, 'discoveredTests': count,
              'testsRun': count, 'successful': True, **{key: [] for key in
              ('failures', 'errors', 'skipped', 'expectedFailures', 'unexpectedSuccesses')}}
    raw = {name: b.asset(b.encoded(value)) for name, value in
           (('run', run), ('jobs', {'jobs': [job]}), ('roster', roster), ('runMetadata', metadata), ('results', result))}
    raw['log'] = b.asset(('Ran ' + str(count) + ' tests in 0.001s\n\nOK\n').encode())
    return {'jobID': job['id'], 'evidence': raw}

class HandoffR15Tests(unittest.TestCase):
    def setUp(self):
        self.env = bootstrap_for_tests()
        self.f = BridgeFixture(self.env); self.addCleanup(self.f.close)
        self.stack = contextlib.ExitStack(); self.addCleanup(self.stack.close)
        self.b = self.env['common']; self.manifest = self.env['manifestSHA256']
        self.bridge = H.bootstrap_handoff(self.env, self.manifest)
        self.modules = self.bridge['modules']; self.files = self.bridge['files']; self.p = self.bridge['prep']
        # Only public synthetic byte oracles differ. No predicate is mocked.
        c = self.f.c
        for target in (self.modules['execution_support_v11'], self.modules['v11_post_support'], self.bridge['source']):
            for key, value in (('INTENT_SHA', c.INTENT_SHA), ('INTENT_BYTES', len(self.f.raws['originalIntent'])),
                               ('INTENT_HASH', c.TASK_INTENT), ('TASK_INTENT_HASH', c.TASK_INTENT),
                               ('OWNER_SHA', c.FIXED_ASSETS['ownerScope'])):
                if hasattr(target, key):
                    self.stack.enter_context(mock.patch.object(target, key, value))
        self.stack.enter_context(mock.patch.object(self.modules['native_recovery_contract_r13'],
                                                   'STATE_SHA', c.FIXED_ASSETS['originalState']))
        self.bundle = H.prepare_authority_bundle(self.b.encoded(self.f.authority),
            own_qualification(self.env),
            {name: self.b.unpack(raw) for name, raw in self.f.attempts.items()}, self.env, self.manifest)
        self.bound = H.reconstruct(self.bundle, self.env, self.manifest)
        self.context = self.bridge['context'](self.bundle)
        self.operator = self.bridge['operatorSHA256']
        self.presentation = self.p.presentation_from_bundle(self.bundle, self.context, self.modules,
            self.files, self.manifest, self.operator, self.f.authority['parentTerminalSequence'])
        self.owner_raws = self.make_owner_raws()
        self.owner = self.p.owner_from_raws(self.owner_raws, self.f.raws['ownerScope'], self.context,
            self.modules, self.files, self.manifest, self.operator, self.owner_head, self.bundle)
        self.owner_raw = self.b.encoded(self.owner)
        self.dispatch, self.held = self.make_task_records()

    @contextlib.contextmanager
    def staged_additive_readbacks(self, env):
        """Stage the actual synthetic raw assets through the qualified reviewer-file path."""
        primitive = env['nativeModules']['c6_evidence_v5']
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            directory = root / 'data/orchestra/tool-output'
            directory.mkdir(parents=True)
            rules = [{'action': action, 'resource': str(directory / '*'), 'effect': 'allow'}
                     for action in ('read', 'external_directory')]
            response = {'location': {'directory': str(primitive.CASE)},
                        'data': [{'id': 'lucy', 'permissions': rules}]}
            validation = copy.deepcopy(self.bound['validation'])
            state = validation['state']
            refs = list(state['additiveC2']['reviewerFiles'])
            full_card = state.get('fullCardEvidence')
            if full_card is not None:
                refs.extend((full_card, *full_card['reviewerPages']))
            if 'archived7851' in state:
                refs.extend(state['archived7851']['reviewerFiles'])
            for ref in refs:
                ref['path'] = str(directory / Path(ref['path']).name)
            with mock.patch.object(primitive, 'ROOT', root), mock.patch.object(primitive, 'get_api', return_value=response):
                env['prepare'].additive.stage_reviewer_files(validation, env, create=True)
                yield dict(self.bound, validation=validation)

    def make_owner_raws(self):
        b = self.b; state = self.f.authority['state']; value = self.presentation['input']
        seq = self.f.authority['parentTerminalSequence'] + 2; self.owner_head = seq + 4
        digest = b.sha('\0'.join((b.SID, state['planRevisionID'],
                      value['validationRecordID'], state['methodVersion'])).encode())
        present = {'id': 'evt_maestro_approval_presentation_' + digest, 'seq': seq,
            'type': 'maestro.approval.presented.1',
            'data': dict(value, id='apr_' + digest, sessionID=b.SID, projectID=b.PROJECT)}
        rendered = b'SYNTHETIC R15 PRESENTATION; NEVER AN OBSERVED NATIVE RESULT'
        report = {**{key: self.f.authority['executionHost'][key] for key in ('runID', 'jobID', 'attempt')},
            'sessionID': b.SID, 'runtimeRevision': b.RUNTIME, 'presentationEventID': present['id'],
            'presentationSequence': seq, 'terminalSequence': self.owner_head,
            'renderedSHA256': b.sha(rendered), 'renderedBytes': len(rendered),
            'completedToolVisible': True, 'verbatimFinalSameTurn': True,
            'ownerFirstReplyPending': True, 'noExecutionAuthority': True,
            'r15Provenance': dict(self.presentation['r15Provenance'], operationSourceSHA256='d' * 64)}
        return dict(self.bound['currentRaws'],
            **{'native-presentation.json': b.encoded(present),
               'presentation-input.json': b.encoded(value),
               'presentation-handoff-readback.json': b.encoded(report),
               'presentation-rendered.txt': rendered})

    def make_task_records(self):
        """Only qualified synthetic record generators are relabeled as synthetic R15 data."""
        raw = self.files['synthetic_handoff_r14.py'].decode()
        tree = ast.parse(raw)
        old_class = next(node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == 'HandoffFixture')
        offset = self.f.authority['parentTerminalSequence'] - 7707
        class Shift(ast.NodeTransformer):
            def visit_Constant(self, node):
                if type(node.value) is int and 7709 <= node.value <= 7728:
                    return ast.copy_location(ast.Constant(node.value + offset), node)
                if type(node.value) is str:
                    return ast.copy_location(ast.Constant(node.value.replace('r13Provenance', 'r15Provenance')
                        .replace('r14Authority', 'r15Authority')), node)
                return node
        def event(identity, seq, kind, data, aggregate=None):
            value = {'id': identity, 'seq': seq, 'type': kind, 'data': data}
            if aggregate is not None:
                value['aggregateID'] = aggregate
            return value
        space = {'copy': copy, 'event': event,
                 'A': types.SimpleNamespace(sha=H.sha, encoded=H.encoded, unpack=self.b.unpack)}
        for name in ('make_dispatch', 'make_held'):
            node = next(node for node in old_class.body if isinstance(node, ast.FunctionDef) and node.name == name)
            exec(compile(ast.fix_missing_locations(ast.Module(body=[Shift().visit(copy.deepcopy(node))], type_ignores=[])),
                         '<qualified-synthetic-task-records-only>', 'exec'), space)
        value = types.SimpleNamespace(authority=self.f.authority, modules=self.modules,
            f=types.SimpleNamespace(raws=self.f.raws), c=self.f.c, host=self.f.authority['executionHost'],
            operator=self.operator, owner=self.owner, owner_raw=self.owner_raw, bundle=self.bundle, bound=self.bound)
        dispatch = space['make_dispatch'](value)
        task_raw = json.dumps(dispatch['taskInput'], ensure_ascii=False, sort_keys=True,
                              allow_nan=False, separators=(',', ':')).encode()
        dispatch.update(taskInputSHA256=H.sha(task_raw), taskInputEncoding='canonical-json-sorted-keys-utf8')
        value.dispatch = dispatch; held = space['make_held'](value)
        held['taskCall']['data'].update(sessionID=self.b.SID,
            assistantMessageID='msg_synthetic_original_task', callID='call_synthetic_original_task')
        return dispatch, held

    def test_complete_real_restorer_cold_native_and_handoff_reconstruction(self):
        self.assertEqual(self.bound['authority'], self.f.authority)
        self.assertNotEqual(self.f.authority['executionHost'], self.b.SOURCE_HOST)
        self.assertEqual(self.f.authority['planCurrentOrigin'], self.b.PLAN_SOURCE_HOST)
        self.assertEqual(self.f.authority['c6ValidationReviewHost'], self.f.authority['executionHost'])
        self.assertEqual(self.bound['planObservation']['eventPrefix']['throughSequence'], self.b.PLAN_BASELINE)
        self.assertEqual(self.bound['baselinePrefix']['throughSequence'], self.b.BASELINE)
        current = self.bound['state']
        self.assertEqual(current['sharedSealedAncestor'], self.bound['baselinePrefix'])
        sibling = current['historicalExecutionCheckpoint']
        self.assertEqual(sibling['checkpointSourceHost'], self.b.HISTORICAL_EXECUTION_HOST)
        self.assertNotEqual(sibling['checkpoint'], current['activeSourceCheckpoint'])
        self.assertGreater(sibling['terminalPrefix']['throughSequence'], self.b.BASELINE)
        self.assertEqual(self.bound['state']['closedExecutorRound'], self.bound['campaign']['restoration']['closedExecutorRound'])
        self.assertTrue(self.bound['state']['closedExecutorRound']['historicalOnly'])
        self.assertEqual(set(self.bound['attempts']), {'validation', 'review'})
        self.assertFalse(self.f.authority['historicalR14PlanC6ValidationReusedAsCurrent'])
        self.assertEqual(self.bound['records']['native-validation.json']['id'],
                         self.f.review['input']['validationRecordID'])
        self.assertNotIn('id', self.bound['records']['native-validation.json']['data'])
        self.assertEqual(self.bound['qualification']['testsRun'], self.env['manifest']['testCount'])

    def test_old_handoff_bundle_cannot_authorize_new_host(self):
        with self.assertRaises(ValueError):
            H.reconstruct(self.f.historical.bundle, self.env, self.manifest)

    def test_original_refusal_cannot_be_replaced_with_an_asserted_approve(self):
        bad = copy.deepcopy(self.bundle)
        value = self.b.parsed(self.b.unpack(bad['authority']))
        changes = (
            {'result': dict(value['result'], review=dict(value['result']['review'],
                data=dict(value['result']['review']['data'], verdict='FIX_FIRST')))},
            {'archivedObserverStderrSHA256': '0' * 64},
            {'planCurrentOrigin': value['executionHost']},
            {'activeSourceCheckpoint': value['historicalExecutionCheckpoint']['checkpoint']},
        )
        for update in changes:
            bad['authority'] = self.b.asset(self.b.encoded(dict(value, **update)))
            with self.subTest(update=list(update)), self.assertRaises(ValueError):
                H.reconstruct(bad, self.env, self.manifest)

    def test_attempt_cannot_use_old_source_host_or_retry_authority(self):
        for field, wrong in (('executionHost', self.b.SOURCE_HOST), ('sourceManifestSHA256', self.b.NATIVE_MANIFEST),
                             ('automaticRetryAllowed', True), ('campaignSHA256', '0' * 64)):
            with self.subTest(field=field):
                bad = copy.deepcopy(self.bundle)
                attempt = self.b.parsed(self.b.unpack(bad['phaseAttempts']['validation']))
                attempt[field] = wrong
                bad['phaseAttempts']['validation'] = self.b.asset(self.b.encoded(attempt))
                with self.assertRaises(ValueError):
                    H.reconstruct(bad, self.env, self.manifest)
        bad = copy.deepcopy(self.bundle)
        bad['phaseAttempts']['plan'] = bad['phaseAttempts']['validation']
        with self.assertRaisesRegex(ValueError, 'Only current VALID and review attempts'):
            H.reconstruct(bad, self.env, self.manifest)

    def test_current_state_requires_new_source_card_and_method(self):
        for key, wrong in (('r15SourceManifestSHA256', self.b.VALIDATION_MANIFEST),
                           ('workCardID', 'sol-native-scope-recovery-r14-c2'),
                           ('methodVersion', 'sol-recovery-20261202-r14-c2'), ('catalogAfterSeq', 7596)):
            state = dict(self.f.authority['state'], **{key: wrong})
            with self.subTest(key=key), self.assertRaises(ValueError):
                H.checked_current_state(state, self.env, self.manifest)

    def test_additive_handoff_binds_native_refusal_and_uses_only_its_approved_review_pointer(self):
        b = self.b; additive = self.env['prepare'].additive
        original = self.bound['authority']
        source_pin = b.sha(b'SYNTHETIC additive qualification')
        prior = {'validationRecordID': additive.VALIDATION_ID, 'validationSequence': additive.VALIDATION_SEQUENCE,
                 'reviewTerminalSequence': additive.HEAD, 'reviewOutcome': 'terminal-without-review-receipt',
                 'recorderRefusalSHA256': additive.PINS['recorderRefusal']}
        state = dict(original['state'], workCardID=additive.CARD,
            nativeArtifactDirectory=H.ROUND_DIRECTORY + '/validation-c2-additive', priorNativeRound=prior,
            additiveC2={'qualification': {'sourceManifestSHA256': source_pin}})
        state.pop('closedExecutorRound', None)
        pointer = dict(original['activeReview'], workCardID=additive.CARD)
        approved = dict(original, state=state, activeReview=pointer)
        actual = H.ROUND_DIRECTORY + '/review-c2-additive/active-review.json'
        with mock.patch.object(additive, 'HOST', self.f.authority['executionHost']), \
             mock.patch.dict(self.env['manifest'], {'additiveC2ManifestSHA256': source_pin}):
            guarded = H.review_guard(state, b.encoded(pointer), approved, self.env, self.manifest)
            self.assertEqual(guarded['current']['path'], actual)
            self.assertEqual(self.bridge['guard'].active_review_path(state), actual)
            with self.assertRaisesRegex(ValueError, 'Actual R15 review pointer differs'):
                H.review_guard(state, b.encoded(original['activeReview']), approved, self.env, self.manifest)
            with self.assertRaisesRegex(ValueError, 'exact prior refusal'):
                H.checked_current_state(dict(state, priorNativeRound=dict(prior, recorderRefusalSHA256='0' * 64)),
                                        self.env, self.manifest)
            with self.assertRaisesRegex(ValueError, 'native validation directory'):
                H.checked_current_state(dict(state, nativeArtifactDirectory=H.ROUND_DIRECTORY + '/validation'),
                                        self.env, self.manifest)
            with self.assertRaisesRegex(ValueError, 'exact prior refusal'):
                H.checked_current_state(dict(state, r15SourceManifestSHA256=self.env['prepare'].PRIOR_VALIDATION_MANIFEST),
                                        self.env, self.manifest)

    def test_actual_source_qualification_requires_linux_and_exact_test_count(self):
        for name in ('jobs', 'results'):
            bad = copy.deepcopy(self.bundle)
            value = self.b.parsed(self.b.unpack(bad['qualification']['evidence'][name]))
            if name == 'jobs':
                value['jobs'][0]['labels'] = ['macos-14']
            else:
                value['testsRun'] -= 1
            bad['qualification']['evidence'][name] = self.b.asset(self.b.encoded(value))
            with self.subTest(name=name), self.assertRaises(ValueError):
                H.reconstruct(bad, self.env, self.manifest)

    def test_pure_reconstruction_never_touches_live_or_mutating_primitives(self):
        with mock.patch.object(Path, 'read_bytes', side_effect=AssertionError('filesystem')), \
             mock.patch.object(sqlite3, 'connect', side_effect=AssertionError('database')), \
             mock.patch.object(subprocess, 'run', side_effect=AssertionError('process')), \
             mock.patch.object(self.env['guard'], 'guard', side_effect=AssertionError('live guard')):
            result = H.validate(self.bundle, self.env, self.manifest)
        self.assertFalse(result['nativeInputsCreatedByConsumer'])
        self.assertFalse(result['ownerConsentCreatedByConsumer'])

    def test_restoration_assets_and_all_five_pins_feed_the_actual_context(self):
        raw = self.b.parsed(self.b.unpack(self.f.campaign_bundle['restoration']))
        self.assertEqual(self.context['binding'], self.b.parsed(self.b.unpack(raw['assets']['binding'])))
        self.assertEqual(self.context['restorationProof'], self.f.restoration_proof)
        self.assertEqual(len(self.context['restorationProof']['transportPins']), 5)
        self.assertEqual(len(self.context['hashes']), 3)

    def test_presentation_and_owner_keep_normal_reply_and_same_scope(self):
        self.assertEqual(self.presentation['input']['methodVersion'], self.b.METHOD)
        self.assertEqual(self.presentation['input']['intent']['prompt'], self.f.raws['originalIntent'].decode())
        self.assertEqual(self.p.unb64(self.owner['requestB64']),
                         b'{"prompt":{"text":"aprovo"},"delivery":"queue","resume":true}')
        self.assertTrue(self.owner['delegation']['userAuthorizedDelegatedSubmission'])
        self.assertFalse(self.owner['delegation']['physicalUserTyping'])
        self.assertEqual(self.owner['sourcePins']['frozen-test.ts'], self.f.c.FIXED_ASSETS['frozenN'])

    def test_owner_refuses_a_presentation_from_the_ended_host(self):
        bad = copy.deepcopy(self.owner_raws)
        value = self.b.parsed(bad['presentation-handoff-readback.json'])
        value['runID'] = self.b.SOURCE_HOST['runID']
        bad['presentation-handoff-readback.json'] = self.b.encoded(value)
        with self.assertRaises(ValueError):
            self.p.owner_from_raws(bad, self.f.raws['ownerScope'], self.context, self.modules, self.files,
                self.manifest, self.operator, self.owner_head, self.bundle)

    def test_factory_preserves_every_frozen_source_byte_and_global(self):
        before = {name: H.sha(raw) for name, raw in self.env['handoffFiles'].items()}
        old = self.f.historical.own['handoff_source_r13']
        old_card_source = old.adapted_checked_inputs(self.files['qualified/execution_support_v11.py'].decode())
        H.bootstrap_handoff(self.env, self.manifest)
        self.assertEqual(before, {name: H.sha(raw) for name, raw in self.env['handoffFiles'].items()})
        self.assertEqual(old.adapted_checked_inputs(self.files['qualified/execution_support_v11.py'].decode()),
                         old_card_source)
        self.assertIn('sol-native-scope-recovery-r14-c2', old_card_source)

    def test_seven_current_programs_compile_with_new_markers_and_authority(self):
        for phase in ('presentation-inspect', 'presentation-apply', 'presentation-verify',
                      'owner-inspect', 'owner-apply', 'dispatch-observe', 'held-observe'):
            value = self.presentation if phase.startswith('presentation-') else self.owner
            raw = self.b.encoded(value)
            inspection = None
            if phase.endswith('-apply'):
                inspection = {'state': 'inspected', 'nativeInputSubmitted': False,
                    'executionHost': self.f.authority['executionHost'], 'requestSHA256': value['requestSHA256'],
                    'r15Provenance': dict(value['r15Provenance'], operationSourceSHA256='a' * 64)}
                inspection['preparedSHA256' if phase.startswith('owner-') else 'preparationSHA256'] = H.sha(raw)
                inspection = self.b.encoded(inspection)
            expected = self.dispatch['parentHead'] if phase == 'held-observe' else self.owner_head
            packet = self.p.packet(phase, raw, expected, inspection,
                self.b.encoded(self.dispatch) if phase == 'held-observe' else None)
            code, payload, proof = self.bridge['runtime'].build(packet, self.context, self.modules,
                self.files, self.manifest, self.operator)
            with self.subTest(phase=phase):
                compile(code, '<current-R15-composition-only>', 'exec')
                self.assertEqual(payload['r15Authority'], self.bundle)
                self.assertEqual(proof['adapterManifestSHA256'], self.manifest)
                compact = H.compact_packet(phase, raw, expected, inspection,
                    self.b.encoded(self.dispatch) if phase == 'held-observe' else None)
                self.assertNotIn('base64', compact['preparation'])
                self.assertEqual(compact['preparation'], H.preparation_reference(raw))
                build = self.bridge['runtime'].build
                domain = (self.context, self.modules, self.files, self.manifest, self.operator)
                self.assertEqual(build(compact, *domain, preparation_raw=raw), (code, payload, proof))
                with self.assertRaisesRegex(ValueError, 'bytes, length or SHA256 differ'):
                    build(compact, *domain, preparation_raw=raw + b' ')
                self.assertNotIn("root / 'operator/active-review.json'", code)
                if phase.startswith('owner-') or phase == 'presentation-apply':
                    self.assertIn(H.NAMESPACE, code)
                    self.assertNotIn('tutubom-delegated-owner-v11-attempt.json', code)

    def test_fresh_cli_writes_presentation_directory_then_compact_packet_file(self):
        import native_bridge_r15 as entry

        with tempfile.TemporaryDirectory() as folder, mock.patch.dict(self.env):
            root = Path(folder).resolve()
            bundle_raw = H.encoded(self.bundle)
            bundle_path = root / 'authority.json'
            bundle_path.write_bytes(bundle_raw)
            output = root / 'presentation'
            output.mkdir()
            flags = ['handoff_bridge_r15.py', '--source-dir', str(Path(H.__file__).resolve().parent),
                     '--source-manifest-sha256', self.manifest]
            for flag, name in (('restorer', 'restorer'), ('credentials', 'credentials'), ('native', 'nativeR6'),
                               ('historical-handoff', 'historicalHandoff'), ('handoff', 'handoff'),
                               ('legacy', 'legacyRestorer')):
                flags.extend(('--' + flag + '-directory', str(self.env['directories'][name])))
            def invoke(*args):
                with mock.patch.object(sys, 'argv', flags + list(args)), \
                     mock.patch.object(entry, 'bootstrap', return_value=self.env), \
                     contextlib.redirect_stdout(io.StringIO()) as stdout:
                    mask = os.umask(0o077)
                    try:
                        H.main()
                    finally:
                        os.umask(mask)
                return json.loads(stdout.getvalue())
            self.env.pop('campaign', None)
            head = self.f.authority['parentTerminalSequence']
            prepared = output / 'presentation-prepared.json'
            result = invoke('prepare-presentation', '--authority-bundle', str(bundle_path),
                            '--authority-bundle-sha256', H.sha(bundle_raw),
                            '--expected-sequence', str(head), '--out', str(output))
            self.assertEqual(result['path'], str(prepared))
            self.assertEqual(self.env['campaign']['descriptor'], self.f.authority['campaign'])
            packet_file = root / 'packet.json'
            result = invoke('packet', '--phase', 'presentation-inspect', '--preparation', str(prepared),
                            '--preparation-sha256', result['sha256'], '--expected-sequence', str(head),
                            '--out', str(packet_file))
            self.assertEqual(result['path'], str(packet_file))
            packet = json.loads(packet_file.read_bytes())
            self.assertEqual(packet, H.compact_packet('presentation-inspect', prepared.read_bytes(), head))

    def test_live_preparation_reference_requires_the_physical_readonly_exact_file(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            packet = H.compact_packet('owner-inspect', self.owner_raw, self.owner_head)
            reference = packet['preparation']
            path = root / (reference['sha256'] + '.json')
            path.write_bytes(self.owner_raw)
            with mock.patch.object(H, 'PREPARATION_DIRECTORY', root):
                path.chmod(0o600)
                with self.assertRaises(ValueError):
                    H.installed_preparation(packet, self.env['guard'])
                path.chmod(0o400)
                raw = H.installed_preparation(packet, self.env['guard'])
                self.assertEqual(H.packet_preparation(packet, self.p, raw), (self.owner_raw, self.owner))
                path.chmod(0o600)
                path.write_bytes(self.owner_raw[1:] + self.owner_raw[:1])
                path.chmod(0o400)
                with self.assertRaisesRegex(ValueError, 'bytes, length or SHA256 differ'):
                    H.packet_preparation(packet, self.p, H.installed_preparation(packet, self.env['guard']))
                elsewhere = path.with_name('other.json')
                path.rename(elsewhere)
                path.symlink_to(elsewhere)
                with self.assertRaises(ValueError):
                    H.installed_preparation(packet, self.env['guard'])
                with self.assertRaisesRegex(ValueError, 'Exact bounded preparation reference'):
                    H.installed_preparation(dict(packet, preparation=dict(reference, path=str(elsewhere))),
                                            self.env['guard'])

    def test_original_six_field_task_dispatch_and_h3_predicates_remain_real(self):
        state = dict(self.bound['state'], validationRecordID=self.f.review['input']['validationRecordID'])
        source = self.bridge['source']; raw = self.b.encoded(self.dispatch)
        self.assertEqual(source.checked_dispatch(self.modules, self.files, raw, H.sha(raw), state,
                         self.f.authority['executionHost']), self.dispatch)
        self.assertEqual(set(self.dispatch['taskInput']),
            {'description', 'prompt', 'subagent_type', 'authorizationID', 'workflow', 'writePaths'})
        held = source.checked_held(self.modules, self.files, self.b.encoded(self.held), state,
                                    self.f.authority['executionHost'])
        self.assertEqual(held['index']['sha256'], held['indexPinned']['data']['indexSHA256'])

    def test_extra_task_field_or_third_write_cannot_cross_the_new_handoff(self):
        state = dict(self.bound['state'], validationRecordID=self.f.review['input']['validationRecordID'])
        for change in ('field', 'write', 'prompt'):
            bad = copy.deepcopy(self.held)
            task = bad['taskCall']['data']['input']
            if change == 'field':
                task['extra'] = True
            elif change == 'write':
                task['writePaths'].append('packages/tui/src/util/record.ts')
            else:
                task['prompt'] += ' changed'
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.bridge['source'].checked_held(self.modules, self.files, self.b.encoded(bad), state,
                                                   self.f.authority['executionHost'])

    def test_report_uses_new_c6_and_retains_old_host_only_as_history(self):
        observed = {'executionHost': self.f.authority['executionHost'],
                    'sourceStateSHA256': self.f.authority['stateSHA256']}
        report = H.report_readback(self.bound['state'], observed, self.bundle, self.env, self.manifest)
        self.assertEqual(report['currentC6']['sourceManifestSHA256'], self.manifest)
        self.assertEqual(report['currentC6']['readbackSHA256'], self.f.c6['readback']['sha256'])
        self.assertEqual(report['historyProof']['nativeProofHost'], self.b.HISTORICAL_VALIDATION_HOST)
        self.assertEqual(report['checkpointSourceHost'], self.b.SOURCE_HOST)
        self.assertEqual(report['executionHost'], self.f.authority['c6ValidationReviewHost'])
        self.assertFalse(report['c6Reexecuted'])

    def test_new_post_task_preservation_calls_real_prefix_and_protected_file_primitives(self):
        rt = self.f.restore_tests; fs = rt.fs
        with rt.native_prefix_fixture() as (helper, db, binding), tempfile.TemporaryDirectory() as temporary:
            rt.append_synthetic_task(db)
            with self.assertRaises(ValueError):
                fs.verify_native(helper, db, binding, 'prefix', False)
            retained = Path(temporary).resolve() / 'immutable'
            retained.write_bytes(b'preserved original source'); retained.chmod(0o400)
            old = rt.old_helper()
            rows = [{'path': path, 'bytes': 1, 'sha256': '0' * 64, 'mode': 0o600}
                    for path in H.POST_EXCLUSIONS] + [old.hash_file(retained)]
            roster = {'members': rows, 'rosterSHA256': H.sha(self.b.encoded(rows))}
            hfs = types.SimpleNamespace(CASE=Path(self.b.CASE), hash_file=old.hash_file, need=H.need)
            with mock.patch.object(fs, 'roster', return_value=roster):
                current = fs.verify_cohort_files(hfs, binding, protected_only=True)
                native = fs.verify_native(helper, db, binding, 'prefix', False, allow_current_task=True)
                self.assertEqual(current['excludedCurrentTaskPaths'], H.POST_EXCLUSIONS)
                self.assertEqual(native['verifiedSourcePrefixes'], 13)
                self.assertEqual(native['scope'], 'post-dispatch-preserved-prefix-only')
                self.assertFalse(current['cleanCaseClaimed'])
                retained.chmod(0o600); retained.write_bytes(b'changed')
                with self.assertRaises(ValueError):
                    fs.verify_cohort_files(hfs, binding, protected_only=True)
                db.execute("UPDATE event SET data='changed' WHERE aggregate_id=? AND seq=0", (self.b.SID,))
                with self.assertRaises(ValueError):
                    fs.verify_native(helper, db, binding, 'prefix', False, allow_current_task=True)

    def test_post_task_guard_selects_protected_readers_not_clean_case_or_native_no_task(self):
        source = H.definition(Path(H.__file__).read_text(), 'guard')
        # Execute the actual branch selection with the real guard function. Other
        # observed phase files are independently covered by full reconstruction.
        env = dict(self.bridge['env']); g = types.SimpleNamespace(**vars(env['guard'])); env['guard'] = g
        restore = types.SimpleNamespace(
            verify_current=mock.Mock(side_effect=AssertionError('pre-Task restore after Task')),
            state=mock.Mock(side_effect=AssertionError('clean case after Task')),
            verify_native=mock.Mock(side_effect=AssertionError('no-Task verifier after Task')),
            verify_protected_cohort=mock.Mock(return_value={'excludedCurrentTaskPaths': H.POST_EXCLUSIONS,
                                                           'cleanCaseClaimed': False}))
        env['restore'] = restore
        credential = self.env['credentials'].verify_current(self.f.cold_bundle, self.f.restoration_proof,
            self.f.current_credential, now=self.f.current_credential['observedAtEpoch'], require_valid=False,
            source_manifest_sha=self.env['dependencyPins']['credentials'], qualifier=self.env['qualifier'])
        g.current_credential = lambda *a, **k: (self.f.current_credential, credential)
        values = {H.active_review_path(self.bound['state'], self.env): self.bound['currentRaws']['active-review.json']}
        for name in ('preparation-state.json', 'work-card.txt'):
            values[self.bound['state']['nativeArtifactDirectory'] + '/' + name] = self.bound['currentRaws'][name]
        for name, value in dict(self.bound['currentRaws'], **{'r15-authority-bundle.json': self.b.encoded(self.bundle)}).items():
            values[H.CURRENT_SOURCE_DIRECTORY + '/' + name] = value
        g.regular = lambda path, **k: values[str(path)]
        db = mock.MagicMock()
        head = self.f.authority['parentTerminalSequence'] + 20
        def query(sql, params=()):
            return types.SimpleNamespace(fetchone=lambda: (head,) if 'max(seq)' in sql else (0,))
        db.execute.side_effect = query
        @contextlib.contextmanager
        def database():
            yield db
        g.database = database
        legacy = types.SimpleNamespace(**vars(env['handoffGuardLegacy']))
        legacy.held_git = lambda *args: None
        legacy.post_case = lambda *args: {'indexAuthority': 'actual native Task.IndexPinned and qualified H3'}
        env['handoffGuardLegacy'] = legacy
        q = self.modules['continuation_r11']
        def api(path):
            if path.endswith('/permission-rules'):
                return self.f.restoration_proof['currentPolicy']['rules']
            if path.endswith('/active'):
                return {}
            return {'id': self.b.SID, 'projectID': self.b.PROJECT, 'parentID': None,
                    'agent': 'maestro', 'location': {'directory': self.b.CASE}}
        payload = {'r15Authority': self.bundle, 'state': self.bound['state'],
                   'r15OperationPhase': 'dispatch-observe'}
        with self.staged_additive_readbacks(env) as bound, \
             mock.patch.object(H, 'reconstruct', return_value=bound), \
             mock.patch.object(H, 'native_preservation', return_value={'syntheticIndependentPhaseReadback': True}), \
             mock.patch.object(H, 'verify_c6_files', return_value={'members': 9}), \
             mock.patch.object(q, 'get_data', side_effect=api):
            value = H.guard(self.context, self.modules, self.files, payload, env, self.manifest,
                            post_task=True, readback_only=True)
        self.assertTrue(value['postTask'])
        restore.verify_protected_cohort.assert_called_once_with(self.context['binding'])
        restore.verify_current.assert_not_called(); restore.state.assert_not_called(); restore.verify_native.assert_not_called()
        self.assertIn("verify_protected_cohort", source)

    def test_held_current_source_contains_real_native_reader_and_new_pointer(self):
        remote = self.bridge['source'].adapted_held_remote(self.files['qualified/held_candidate_v11.py'].decode())
        self.assertEqual(remote.count("_r15_active_review_path(state)"), 2)
        constants = self.bridge['source'].held_remote_constants(self.modules)
        self.assertIn("_HC_CARD = payload['state']['workCardID']", constants)
        self.assertIn('_r13_guard.active_review_path(state)', H.PRELUDE)
        self.assertIn("subprocess.run([_r14_native_bun(), '--eval', _HC_NATIVE_READER]", remote)
        self.assertIn('executableSHA256', H.PRELUDE)

    def test_new_credentials_are_read_without_replaying_old_cold_or_reading_a_key(self):
        proof = self.env['credentials'].verify_current(self.f.cold_bundle, self.f.restoration_proof,
            self.f.current_credential, now=self.f.current_credential['observedAtEpoch'], require_valid=False,
            source_manifest_sha=self.env['dependencyPins']['credentials'], qualifier=self.env['qualifier'])
        self.assertFalse(proof['historicalColdReplayed'])
        self.assertFalse(proof['current']['credentialKeyContentsRead'])
        self.assertFalse(proof['current']['providerProbePerformed'])
        self.assertFalse(proof['fullNativeDatabaseEqualityRequired'])

    def test_ended_host_and_historical_inode_guards_are_not_in_new_runtime(self):
        self.assertNotIn('historical_readonly_view_r13', self.bridge['runtime'].__dict__)
        self.assertFalse(hasattr(self.bridge['runtime'], 'index_epoch_readback'))
        self.assertNotIn('qualifiedHistoricalAndCurrentFileReadback', self.bridge['runtime'].PRELUDE)
        self.assertEqual(self.bridge['activeReviewPath'], H.ACTIVE_REVIEW_PATH)
        self.assertNotIn('/native-c2-round-r14/', self.bridge['activeReviewPath'])

if __name__ == '__main__':
    unittest.main()
