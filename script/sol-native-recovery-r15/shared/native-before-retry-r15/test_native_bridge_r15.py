"""New R15 interfaces and single-attempt controls; all evidence and infrastructure are synthetic."""
import contextlib
import copy
import io
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import types
import unittest
from unittest import mock

import native_bridge_r15 as source_entry
from synthetic_bridge_r15 import bootstrap_for_tests, BridgeFixture

class NativeBridgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.env = bootstrap_for_tests()
        cls.f = BridgeFixture(cls.env)
        cls.b, cls.p, cls.c = cls.f.b, cls.f.p, cls.f.c
        cls.g, cls.r = cls.env['guard'], cls.env['runtime']

    @classmethod
    def tearDownClass(cls):
        cls.f.close()

    def tearDown(self):
        self.env['campaign'] = self.f.campaign

    def rejected(self, action):
        with self.assertRaises(Exception):
            action()

    def test_real_restore_cold_native_composition(self):
        layouts = (('nativeR6', 26, 'native_c2_round_r14.py', 'path'),
                   ('historicalHandoff', 47, 'handoff_r13.py', 'path'),
                   ('handoff', 46, 'handoff_r14.py', 'path'),
                   ('legacyRestorer', 42, 'driver_r13.py', 'file'))
        for name, count, entrypoint, spelling in layouts:
            raw, manifest, files = self.env['external'][name]
            pin_key = 'handoffR14' if name == 'handoff' else name
            pin = self.env['dependencyPins'][pin_key]
            with self.subTest(source=name):
                original = copy.deepcopy(manifest)
                self.assertEqual(source_entry.sha(raw), pin)
                self.assertEqual(source_entry.member_key(manifest, pin), spelling)
                self.assertEqual(manifest['expectedTestCount' if spelling == 'file' else 'testCount'], count)
                self.assertEqual(set(files), {row[spelling] for row in manifest['files']})
                self.assertIn(entrypoint, files)
                self.assertEqual(manifest, original)
        legacy_raw, legacy, files = self.env['external']['legacyRestorer']
        legacy_pin = self.env['dependencyPins']['legacyRestorer']
        for change in ('schema', 'revision', 'count', 'entry-alias', 'test-alias', 'path-alias'):
            value = copy.deepcopy(legacy)
            if change == 'schema': value['schema'] += '-unrecognized'
            elif change == 'revision': value['revision'] = True
            elif change == 'count': value['expectedTestCount'] = 41
            elif change == 'entry-alias': value['entrypoint'] = 'driver_r13.py'
            elif change == 'test-alias': value['testCount'] = 42
            else: value['files'][0]['path'] = value['files'][0].pop('file')
            with self.subTest(legacy_change=change):
                self.rejected(lambda: source_entry.member_key(value, legacy_pin))
        self.rejected(lambda: source_entry.member_key(legacy, '0' * 64))
        current = copy.deepcopy(self.env['manifest'])
        current['expectedTestCount'] = current.pop('testCount')
        self.rejected(lambda: source_entry.member_key(current, self.f.manifest))
        proof = self.env['restore'].validate_bundle(self.f.restoration_bundle)
        self.assertEqual(proof, self.f.restoration_proof)
        cold = self.env['credentials'].validate_bundle(self.f.cold_bundle, proof,
            source_manifest_sha=self.env['dependencyPins']['credentials'], qualifier=self.env['qualifier'])
        self.assertEqual(cold, self.f.cold_proof)
        self.assertEqual(self.p.check_authority(self.f.authority, self.f.manifest, self.env), self.f.authority)
        self.assertTrue(self.f.authority['readyForPresentation'])
        self.assertEqual(self.f.validation['state']['hostRun'], proof['executionHost']['runID'])
        self.assertNotEqual(proof['executionHost'], self.b.SOURCE_HOST)
        self.assertFalse(self.f.authority['historicalR14PlanC6ValidationReusedAsCurrent'])

    def test_restored_plan_preserves_complete_native_input_and_has_no_request(self):
        expected = self.b.parsed(self.f.actual_plan_raw)
        self.assertEqual(self.f.plan['input'], expected)
        self.assertEqual(self.f.plan['expectedSequence'], self.b.BASELINE)
        self.assertEqual(self.f.plan['planCurrentOrigin'], self.b.PLAN_SOURCE_HOST)
        self.assertEqual(self.f.plan_observation['executionHost'], self.b.PLAN_SOURCE_HOST)
        self.assertEqual(self.f.validation['state']['planCurrentOrigin'], self.b.PLAN_SOURCE_HOST)
        self.assertEqual(self.f.authority['planCurrentOrigin'], self.b.PLAN_SOURCE_HOST)
        self.assertEqual(self.f.authority['c6ValidationReviewHost'], self.f.plan['executionHost'])
        self.assertEqual(self.f.c6['executionHost'], self.f.plan['executionHost'])
        self.assertNotIn('request', self.f.plan)
        self.assertNotIn('plan', self.f.attempts)
        self.assertFalse(self.f.plan['executionAuthorityCreated'])

    def test_legacy_state_preserves_insertion_order_and_pinned_raw_bytes(self):
        raw = b'{\n  "z": 1,\n  "a": 2\n}\n'
        plan = {'sources': {'originalState': self.b.asset(raw)}}
        contract = self.env['contract']
        with mock.patch.dict(contract.FIXED_ASSETS, originalState=self.b.sha(raw)):
            self.assertEqual(list(self.p.historical_v11_state(plan, self.env)), ['z', 'a'])
            changed = {'sources': {'originalState': self.b.asset(self.b.encoded({'z': 1, 'a': 2}))}}
            self.rejected(lambda: self.p.historical_v11_state(changed, self.env))

    def test_prior_c6_qualification_refuses_another_result(self):
        self.rejected(lambda: self.p.c6_source_qualification(b'plan', b'archive', b'other C6',
                                                            b'qualification', self.env))

    def test_exact_automatic_compaction_preserves_native_stop(self):
        events = [
            {'seq': 50, 'type': 'session.next.step.ended.2', 'data': {'finish': 'stop', 'timestamp': 100}},
            {'seq': 51, 'type': 'session.next.compaction.started.1',
             'data': {'sessionID': self.b.SID, 'messageID': 'msg_example', 'reason': 'auto', 'timestamp': 101}},
            {'seq': 52, 'type': 'session.next.compaction.ended.1',
             'data': {'sessionID': self.b.SID, 'messageID': 'msg_example', 'reason': 'auto', 'timestamp': 102}},
        ]
        self.assertTrue(self.b.native_terminal(events))
        self.assertFalse(self.b.native_terminal(events[:2]))
        for key, value in (('messageID', 'msg_other'), ('reason', 'manual'), ('timestamp', 99)):
            with self.subTest(key=key):
                wrong = copy.deepcopy(events)
                wrong[-1]['data'][key] = value
                self.assertFalse(self.b.native_terminal(wrong))
        wrong = copy.deepcopy(events)
        wrong[-1]['seq'] = 53
        self.assertFalse(self.b.native_terminal(wrong))

    def test_prior_validation_qualification_refuses_another_observation(self):
        self.rejected(lambda: self.p.validation_source_qualification(
            b'prepared', b'other observation', b'qualification', self.env))

    def test_refused_expected_plan_is_not_current_input(self):
        assets = copy.deepcopy(self.f.archive_assets)
        diagnostic = self.b.parsed(self.b.unpack(assets['diagnostic']))
        event = next(event for event in diagnostic['events'] if event['seq'] == 7731)
        data = self.b.parsed(event['rawData'].encode())
        data['input'] = self.b.parsed(self.f.expected_plan_raw)
        event['rawData'] = self.b.encoded(data).decode()
        assets['diagnostic'] = self.b.asset(self.b.encoded(diagnostic))
        campaign = dict(self.f.campaign_bundle, archivedPlan=self.b.asset(self.b.encoded(assets)))
        self.rejected(lambda: self.p.prepare_plan(self.b.encoded(campaign), self.f.manifest, self.env))

    def test_archive_refusal_and_provenance_cannot_be_rehashed_into_new_evidence(self):
        for name in self.f.archive_assets:
            with self.subTest(asset=name):
                raw = self.b.unpack(self.f.archive_assets[name])
                assets = dict(self.f.archive_assets, **{name: self.b.asset(raw + b' ')})
                campaign = dict(self.f.campaign_bundle, archivedPlan=self.b.asset(self.b.encoded(assets)))
                with self.assertRaisesRegex(ValueError, 'Archived source bytes differ'):
                    self.p.campaign(self.b.encoded(campaign), self.env)

    def test_closed_executor_cannot_be_the_fresh_qualification_host(self):
        for closed in (self.b.SOURCE_HOST, self.b.HISTORICAL_EXECUTION_HOST, self.b.ARCHIVED_COPY_HOST):
            for changed in (closed, dict(closed, attempt=closed['attempt'] + 1)):
                forged = dict(self.f.restoration_proof, executionHost=changed)
                with self.subTest(executor=changed), self.assertRaisesRegex(ValueError, 'must remain distinct'):
                    self.b.exact_hosts(forged)
            forged_plan = dict(self.f.plan, executionHost=closed)
            self.rejected(lambda: self.c.bind_plan(forged_plan, self.f.plan_observation))

    def test_restart_keeps_the_active_ancestor_separate_from_the_archived_review(self):
        b, f = self.b, self.f
        restored = f.restoration_proof
        self.assertEqual(restored['activeSourceCheckpoint'], restored['checkpoint'])
        self.assertEqual(restored['sharedSealedAncestor'], f.plan_observation['eventPrefix'])
        self.assertEqual(restored['sharedSealedAncestor']['throughSequence'], 7756)
        historical = restored['historicalExecutionCheckpoint']
        self.assertEqual(historical['checkpointSourceHost'], b.HISTORICAL_EXECUTION_HOST)
        self.assertEqual(historical['terminalPrefix']['throughSequence'], 7911)
        self.assertEqual(f.c6['before']['parentHead'], b.BASELINE)
        for value in (f.plan, f.c6, f.validation, f.validation['state'], f.review, f.authority):
            self.assertEqual(b.checkpoint_lineage(value), b.checkpoint_lineage(restored))
            self.assertEqual(value.get('executionHost', f.plan['executionHost']), f.plan['executionHost'])
        self.assertLess(f.validation_observation['parentHead'], historical['terminalPrefix']['throughSequence'])
        self.g.verify_additive_history(f.validation, restored)
        changed = copy.deepcopy(f.validation)
        changed['state']['priorNativeRound']['recorderRefusalSHA256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'Exact archived sibling'):
            self.g.verify_additive_history(changed, restored)

    def test_qualified_restore_lineage_cannot_promote_the_archived_branch(self):
        f = self.f
        historical = f.restoration_proof['historicalExecutionCheckpoint']
        variants = (
            {'sharedSealedAncestor': historical['terminalPrefix']},
            {'historicalExecutionCheckpoint': dict(historical, checkpointSourceHost=self.b.SOURCE_HOST)},
            {'historicalAuthorityPortable': True},
        )
        checked = self.env['restore']

        def forged_projection(bundle):
            return dict(checked.validate_bundle(bundle), **changed)

        env = dict(self.env, restore=types.SimpleNamespace(validate_bundle=forged_projection))
        for changed in variants:
            with self.subTest(field=next(iter(changed))):
                with self.assertRaisesRegex(ValueError, 'shared sealed ancestor|only as exact archival'):
                    self.p.restoration(f.restoration_bundle, env)

    def test_history_current_host_relabel_is_rejected(self):
        value = copy.deepcopy(self.f.history_bundle)
        prepared = self.b.parsed(self.b.unpack(value['validationPreparation']))
        prepared['executionHost'] = self.f.plan['executionHost']
        value['validationPreparation'] = self.b.asset(self.b.encoded(prepared))
        self.rejected(lambda: self.p.historical(value, self.env))

    def test_campaign_digest_and_raw_assets_are_exact(self):
        for field, changed in (('bytes', True), ('sha256', '0' * 64), ('dataB64', '!!!!')):
            with self.subTest(field=field):
                asset = self.b.asset(b'synthetic'); asset[field] = changed
                self.rejected(lambda: self.b.unpack(asset))
        value = copy.deepcopy(self.f.plan); value['campaign']['sha256'] = 'f' * 64
        self.rejected(lambda: self.p.validate_preparation(self.f.campaign_raw, value, self.f.manifest, self.env))

    def test_preparation_current_source_host_and_flags_are_rebuilt(self):
        mutations = [
            lambda v: v['executionHost'].update(runID=v['executionHost']['runID'] + 1),
            lambda v: v.update(sourceManifestSHA256='0' * 64),
            lambda v: v['transportPins'].update(coldGateSHA256='0' * 64),
            lambda v: v.update(ownerConsentCreated=True),
            lambda v: v['input']['workflow']['writePaths'].append('outside-authorized-scope')]
        for mutate in mutations:
            value = copy.deepcopy(self.f.plan); mutate(value)
            self.rejected(lambda: self.p.validate_preparation(self.f.campaign_raw, value, self.f.manifest, self.env))

    def test_plan_catalog_and_grounded_current_are_real_bound_records(self):
        bound = self.c.bind_plan(self.f.plan, self.f.plan_observation)
        self.assertEqual(bound['catalogAfterSeq'], self.b.CATALOG_BASELINE)
        self.assertEqual(bound['observedPlanTurnHead'], self.b.PLAN_BASELINE)
        self.assertEqual(bound['nativePlanSequence'], 7734)
        self.assertEqual(bound['nativeContextSequence'], 7747)
        self.assertEqual(bound['hostRun'], self.f.plan['executionHost']['runID'])
        for seq, field, changed in ((7731, 'type', 'session.next.tool.failed.1'),
                                    (7705, 'id', 'evt_changed_catalog'),
                                    (7747, 'id', 'evt_changed_context')):
            observed = copy.deepcopy(self.f.plan_observation)
            row = next(row for row in observed['events'] if row['seq'] == seq)
            row[field] = changed
            with self.subTest(seq=seq):
                self.rejected(lambda: self.c.bind_plan(self.f.plan, observed))

    def test_validation_uses_actual_outer_identity_without_data_id(self):
        bound = self.c.bind_validation(self.f.validation, self.f.validation_observation,
                                       self.env['nativeModules']['generate_native_finish_v11'].CHECKS)
        self.assertEqual(bound['record']['id'], self.f.review['input']['validationRecordID'])
        self.assertEqual(len(bound['record']['data']), 18)
        self.assertNotIn('id', bound['record']['data'])
        for change in ('inner-id', 'old-id', 'tool-output'):
            observed = copy.deepcopy(self.f.validation_observation)
            if change == 'inner-id':
                observed['events'][1]['data']['id'] = observed['events'][1]['id']
            elif change == 'old-id':
                observed['events'][1]['id'] = self.b.VALIDATION_RECORD_ID
            else:
                observed['events'][2]['data']['content'][0]['text'] += ' changed'
            self.rejected(lambda: self.c.bind_validation(self.f.validation, observed,
                          self.env['nativeModules']['generate_native_finish_v11'].CHECKS))

    def test_review_disposition_is_not_synthesized(self):
        for verdict, state in (('FIX_FIRST', 'actual-fix_first'), ('REJECT', 'actual-reject')):
            observed = copy.deepcopy(self.f.review_observation)
            observed['events'][1]['data']['verdict'] = verdict
            authority = self.p.authority(self.f.campaign_raw, self.b.encoded(self.f.review),
                                        self.b.encoded(observed), self.f.manifest, self.env)
            self.assertEqual(authority['result']['state'], state)
            self.assertFalse(authority['readyForPresentation'])
        observed = copy.deepcopy(self.f.review_observation)
        observed['events'][1]['data']['workCardHash'] = self.b.WORK_CARD_SHA256
        self.rejected(lambda: self.c.bind_review(self.f.review, observed))

    def test_historical_c6_cannot_satisfy_current_host(self):
        report = copy.deepcopy(self.f.c6)
        report['executionHost'] = dict(self.b.SOURCE_HOST)
        self.rejected(lambda: self.p.check_c6(report, self.f.plan, self.f.plan_observation,
                                            self.env['nativeModules'], self.env))
        self.rejected(lambda: self.p.prepare_validation(self.f.campaign_raw, self.b.encoded(self.f.plan),
            self.b.encoded(self.f.plan_observation), self.f.historical.f.validation['sources']['c6']
            and self.b.unpack(self.f.historical.f.validation['sources']['c6']), self.f.manifest, self.env))

    def test_current_c6_launch_binds_both_process_observations(self):
        self.p.check_launch(self.f.c6, self.f.plan, self.env)
        for side in ('before', 'after'):
            report = copy.deepcopy(self.f.c6)
            report[side]['credentialCurrent']['process']['startTimeTicks'] += 1
            self.rejected(lambda: self.p.check_launch(report, self.f.plan, self.env))
        report = copy.deepcopy(self.f.c6)
        report['before']['credentialCurrent']['process']['startTimeTicks'] = '9002'
        self.rejected(lambda: self.p.check_launch(report, self.f.plan, self.env))

    def test_observation_requires_new_provenance_and_complete_prefix(self):
        for change in ('provenance', 'prefix', 'request', 'guard'):
            observed = copy.deepcopy(self.f.validation_observation)
            if change == 'provenance':
                observed['r15Provenance']['executionHost'] = dict(self.b.SOURCE_HOST)
            elif change == 'prefix':
                observed['eventPrefix']['eventCount'] -= 1
            elif change == 'request':
                observed['requestSHA256'] = '0' * 64
            else:
                observed['guard']['credentialCurrent']['gateSHA256'] = '0' * 64
            self.rejected(lambda: self.p.checked_observation(self.f.validation, observed, self.env))
        archived = copy.deepcopy(self.f.plan_observation)
        archived['executionHost'] = self.f.plan['executionHost']
        self.rejected(lambda: self.p.checked_observation(self.f.plan, archived, self.env))

    def test_no_execution_during_planning_or_validation(self):
        for source in (self.f.plan_observation, self.f.validation_observation):
            observed = copy.deepcopy(source)
            observed['events'][0]['data'].update(tool='Task')
            with self.assertRaisesRegex(ValueError, 'Unexpected presentation, owner, arm or Task call'):
                self.c.no_execution(observed['events'])

    def test_credential_current_uses_legacy_restorer_and_same_actual_proof(self):
        current = self.f.cold_fixture.current()
        context = {'restorationProof': self.f.restoration_proof}
        with mock.patch.object(self.env['credentialsEntry'], 'context_from_bundle', return_value=context) as loader, \
             mock.patch.object(self.env['credentialRuntime'], 'capture_current', return_value=current), \
             mock.patch.object(self.g.time, 'time', return_value=current['observedAtEpoch']):
            actual, proof = self.g.current_credential(self.f.campaign, self.env, require_valid=True)
        self.assertEqual(loader.call_args.args[-1], self.env['directories']['legacyRestorer'])
        self.assertEqual(actual, current)
        self.assertEqual(proof['executionHost'], self.f.plan['executionHost'])

    def test_credential_cannot_fall_back_to_cold_after_an_apply_marker(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory).resolve()
            (target / 'native-update-attempt.json').write_text('synthetic receipt pending')
            with mock.patch.object(self.g, 'RENEWAL_OUTPUT', target), \
                 mock.patch.object(self.env['credentialsEntry'], 'context_from_bundle') as loader, \
                 self.assertRaisesRegex(ValueError, 'renewal was attempted'):
                self.g.current_credential(self.f.campaign, self.env, require_valid=False)
            loader.assert_not_called()

    def test_renewal_loads_exact_installed_sources_receipt_and_qualification(self):
        b = self.b
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            source = root / 'source'; source.mkdir(mode=0o700)
            output = root / 'output'; output.mkdir(mode=0o700)
            (source / 'inputs').mkdir(mode=0o700)
            code = b'def verify_qualification(files, pin, qualification, qualifier, unpack):\n    assert qualification == {"synthetic": True}\n'
            manifest = b.encoded({'schema': 'sol-credential-renew-source-r15', 'entrypoint': 'credential_renew_r15.py',
                'files': [{'path': 'renewal_evidence.py', 'sha256': b.sha(code), 'bytes': len(code)}]})
            qualification = b.encoded({'synthetic': True})
            receipt = b.encoded({'sourceManifestSHA256': b.sha(manifest),
                'executionHost': self.f.restoration_proof['executionHost'],
                'originalColdGateSHA256': self.f.cold_proof['gateSHA256'],
                'qualificationSHA256': b.sha(qualification)})
            descriptor = dict(sourceManifestSHA256=b.sha(manifest), receiptSHA256=b.sha(receipt),
                              qualificationSHA256=b.sha(qualification))
            for path, raw, mode in ((source / 'source-manifest.json', manifest, 0o400),
                                    (source / 'renewal_evidence.py', code, 0o400),
                                    (source / 'inputs/qualification.json', qualification, 0o400),
                                    (output / 'refresh-readback.json', receipt, 0o600)):
                path.write_bytes(raw)
                path.chmod(mode)
            with mock.patch.multiple(self.g, RENEWAL_SOURCE=source, RENEWAL_OUTPUT=output), \
                 mock.patch.dict(self.env['manifest'], {'credentialRenewalManifestSHA256': b.sha(manifest)}):
                evidence, raw = self.g.renewal_evidence(self.f.campaign, self.env, descriptor)
                self.assertEqual(raw, receipt)
                self.assertEqual(Path(evidence.__file__).parent, source)
                cases = (('sourceManifestSHA256', 'qualified native bridge pin'),
                         ('receiptSHA256', 'receipt or qualification differs'),
                         ('qualificationSHA256', 'receipt or qualification differs'))
                for key, reason in cases:
                    with self.subTest(field=key), self.assertRaisesRegex(ValueError, reason):
                        self.g.renewal_evidence(self.f.campaign, self.env, dict(descriptor, **{key: '1' * 64}))
                (source / 'renewal_evidence.py').chmod(0o600)
                (source / 'renewal_evidence.py').write_bytes(b'print("unexpected execution")')
                (source / 'renewal_evidence.py').chmod(0o400)
                with self.assertRaisesRegex(ValueError, 'renewal source member differs'):
                    self.g.renewal_evidence(self.f.campaign, self.env, descriptor)

    def test_current_renewal_preserves_the_original_cold_and_live_evidence(self):
        descriptor = dict(sourceManifestSHA256='1' * 64, receiptSHA256='2' * 64, qualificationSHA256='3' * 64)
        receipt = b'private synthetic receipt'
        current = self.f.cold_fixture.current()
        context = {'restorationProof': self.f.restoration_proof}
        renewed = {'renewal': dict(descriptor, executionHost=self.f.restoration_proof['executionHost'],
                                  originalColdGateSHA256=self.f.cold_proof['gateSHA256'])}
        evidence = types.SimpleNamespace(verify_current=mock.Mock(return_value=renewed))
        with mock.patch.object(self.g, 'renewal_evidence', return_value=(evidence, receipt)), \
             mock.patch.object(self.env['credentialsEntry'], 'context_from_bundle', return_value=context) as loader, \
             mock.patch.object(self.env['credentialRuntime'], 'capture_current', return_value=current), \
             mock.patch.object(self.g.time, 'time', return_value=current['observedAtEpoch']):
            actual, proof = self.g.current_credential(self.f.campaign, self.env, require_valid=True, renewal=descriptor)
            self.assertEqual(proof, renewed)
            self.assertEqual(actual, current)
            self.assertEqual(loader.call_args.args[0], self.f.cold_bundle)
            evidence.verify_current.assert_called_once_with(
                self.env['credentials'], self.f.cold_bundle, self.f.restoration_proof, current, receipt,
                receipt_sha256=descriptor['receiptSHA256'], renewal_manifest_sha256=descriptor['sourceManifestSHA256'],
                cold_manifest_sha256=self.env['dependencyPins']['credentials'], qualifier=self.env['qualifier'],
                now=current['observedAtEpoch'], require_valid=True)
            evidence.verify_current.return_value = {'renewal': dict(renewed['renewal'], receiptSHA256='4' * 64)}
            with self.assertRaisesRegex(ValueError, 'exact prepared renewal'):
                self.g.current_credential(self.f.campaign, self.env, require_valid=True, renewal=descriptor)

    def test_cold_wrong_rows_or_expiry_blocks_admission(self):
        current = self.f.cold_fixture.current()
        changed = copy.deepcopy(current); changed['credentials'][0]['valueSHA256'] = '0' * 64
        self.rejected(lambda: self.env['credentials'].verify_current(self.f.cold_bundle, self.f.restoration_proof,
            changed, now=current['observedAtEpoch'], require_valid=True,
            source_manifest_sha=self.env['dependencyPins']['credentials'], qualifier=self.env['qualifier']))
        self.rejected(lambda: self.env['credentials'].verify_current(self.f.cold_bundle, self.f.restoration_proof,
            current, now=self.f.cold_fixture.receipt['candidateExpiresAtEpoch'], require_valid=True,
            source_manifest_sha=self.env['dependencyPins']['credentials'], qualifier=self.env['qualifier']))

    def packet(self, mode, prepared=None):
        if prepared is None:
            prepared = self.f.plan if mode in ('c6', 'c6-environment') else self.f.validation
        return {'schema': self.b.PACKET_SCHEMA, 'mode': mode, 'campaign': self.b.asset(self.f.campaign_raw),
                'preparation': self.b.asset(self.b.encoded(prepared))}

    @contextlib.contextmanager
    def engine_context(self):
        with tempfile.TemporaryDirectory() as directory, contextlib.ExitStack() as stack:
            target = Path(directory) / 'current-round'
            stack.enter_context(mock.patch.object(self.g, 'ROUND', target))
            stack.enter_context(mock.patch.object(self.g, 'database', return_value=contextlib.nullcontext(object())))
            stack.enter_context(mock.patch.object(self.g, 'events_after', return_value=[]))
            guard = stack.enter_context(mock.patch.object(self.g, 'guard',
                return_value=self.f.guard_value(self.f.validation)))
            stack.enter_context(mock.patch.object(self.env['engine'], 'c2_delivery',
                return_value=self.f.validation['state']['c2ReviewerDelivery']))
            stack.enter_context(mock.patch.object(self.p.additive, 'stage_reviewer_files'))
            post = stack.enter_context(mock.patch.object(self.env['engine'], 'post', return_value={'httpStatus': 202}))
            yield target, guard, post, stack

    def test_inspection_never_writes_or_posts(self):
        with self.engine_context() as (folder, guard, post, stack):
            result = self.r.execute(self.packet('inspect'), {}, self.env, self.f.manifest)
            self.assertEqual(result['state'], 'inspected')
            self.assertFalse(folder.exists()); post.assert_not_called()

    def test_archived_plan_cannot_inspect_admit_or_observe_on_the_successor(self):
        with self.engine_context() as (folder, guard, post, stack):
            for mode in ('inspect', 'admit', 'observe'):
                packet = self.packet(mode, self.f.plan)
                if mode == 'admit':
                    packet['inspection'] = self.b.asset(self.b.encoded({'state': 'inspected'}))
                with self.subTest(mode=mode), self.assertRaisesRegex(ValueError, 'only for fresh C6'):
                    self.r.execute(packet, {}, self.env, self.f.manifest)
            self.assertFalse(folder.exists())
            guard.assert_not_called()
            post.assert_not_called()

    def test_single_attempt_is_durable_before_one_post(self):
        with self.engine_context() as (folder, guard, post, stack):
            inspection = self.r.execute(self.packet('inspect'), {}, self.env, self.f.manifest)
            packet = self.packet('admit'); packet['inspection'] = self.b.asset(self.b.encoded(inspection))
            def response(raw, io):
                self.assertTrue((folder / self.p.phase_dir(self.f.validation) / 'attempt.json').is_file())
                marker = self.b.parsed((folder / self.p.phase_dir(self.f.validation) / 'attempt.json').read_bytes())
                self.assertEqual(marker['requestSHA256'], self.b.sha(raw))
                return {'httpStatus': 202}
            post.side_effect = response
            result = self.r.execute(packet, {}, self.env, self.f.manifest)
            self.assertEqual(result['state'], 'admitted'); self.assertEqual(post.call_count, 1)
            self.rejected(lambda: self.r.execute(packet, {}, self.env, self.f.manifest))
            self.assertEqual(post.call_count, 1)

    def test_uncertain_post_is_retained_without_retry(self):
        with self.engine_context() as (folder, guard, post, stack):
            inspection = self.r.execute(self.packet('inspect'), {}, self.env, self.f.manifest)
            packet = self.packet('admit'); packet['inspection'] = self.b.asset(self.b.encoded(inspection))
            post.side_effect = TimeoutError('synthetic transport uncertainty')
            result = self.r.execute(packet, {}, self.env, self.f.manifest)
            self.assertEqual(result['state'], 'response-uncertain')
            self.assertTrue((folder / self.p.phase_dir(self.f.validation) / 'response.json').is_file())
            self.rejected(lambda: self.r.execute(packet, {}, self.env, self.f.manifest))
            self.assertEqual(post.call_count, 1)

    def test_final_guard_failure_prevents_attempt_and_post(self):
        with self.engine_context() as (folder, guard, post, stack):
            inspection = self.r.execute(self.packet('inspect'), {}, self.env, self.f.manifest)
            packet = self.packet('admit'); packet['inspection'] = self.b.asset(self.b.encoded(inspection))
            guard.side_effect = [self.f.guard_value(self.f.validation), ValueError('synthetic changed current context')]
            self.rejected(lambda: self.r.execute(packet, {}, self.env, self.f.manifest))
            self.assertFalse((folder / self.p.phase_dir(self.f.validation) / 'attempt.json').exists()); post.assert_not_called()

    def test_c6_first_environment_check_precedes_outputs(self):
        packet = self.packet('c6')
        packet.update(observation=self.b.asset(self.b.encoded(self.f.plan_observation)),
                      launchEnvironment=self.f.c6['launchEnvironment'])
        space = self.env['engine'].namespace
        with mock.patch.object(self.g, 'guard', return_value=self.f.guard_value(self.f.plan)), \
             mock.patch.object(self.g, 'c6_environment', side_effect=ValueError('synthetic wrong launch')), \
             mock.patch.object(self.env['io'], 'regular', return_value=self.b.encoded(self.f.plan)), \
             mock.patch.dict(space, {'directory': mock.Mock(side_effect=AssertionError('premature output')),
                                    'exclusive': mock.Mock(side_effect=AssertionError('premature marker'))}), \
             mock.patch.object(space['subprocess'], 'run', side_effect=AssertionError('unexpected process')):
            self.rejected(lambda: self.env['engine'].run_c6(packet, self.b.encoded(self.f.plan),
                                                           self.f.plan, {}, self.env))
            space['directory'].assert_not_called(); space['exclusive'].assert_not_called()

    def test_c6_second_environment_check_precedes_marker(self):
        packet = self.packet('c6')
        packet.update(observation=self.b.asset(self.b.encoded(self.f.plan_observation)),
                      launchEnvironment=self.f.c6['launchEnvironment'])
        space = self.env['engine'].namespace
        launch = self.b.parsed(self.b.unpack(self.f.c6['launchEnvironment']))
        with tempfile.TemporaryDirectory() as directory, \
             mock.patch.object(self.g, 'ROUND', Path(directory) / 'new-round'), \
             mock.patch.object(self.g, 'guard', return_value=self.f.guard_value(self.f.plan)), \
             mock.patch.object(self.g, 'c6_environment', side_effect=[launch, ValueError('synthetic drift')]) as checked, \
             mock.patch.object(self.g, 'stage_restored_plan') as stage, \
             mock.patch.object(self.env['io'], 'regular', return_value=self.env['files']['run_c6_r15.sh']), \
             mock.patch.object(self.env['io'], 'output', return_value=None), \
             mock.patch.dict(space, {'directory': mock.Mock(), 'exclusive': mock.Mock()}), \
             mock.patch.object(space['subprocess'], 'run', side_effect=AssertionError('unexpected process')) as process:
            self.rejected(lambda: self.env['engine'].run_c6(packet, self.b.encoded(self.f.plan),
                                                           self.f.plan, {}, self.env))
            self.assertEqual(checked.call_count, 2)
            stage.assert_called_once_with(self.b.encoded(self.f.plan), self.b.encoded(self.f.plan_observation),
                                          self.f.plan, self.env)
            space['exclusive'].assert_not_called(); process.assert_not_called()

    def test_actual_process_projection_is_explicit_for_c6(self):
        packet = self.packet('c6')
        packet['launchEnvironment'] = self.f.c6['launchEnvironment']
        launch = self.b.parsed(self.b.unpack(packet['launchEnvironment']))
        with mock.patch.object(self.env['launch'], 'validate', return_value=launch['environment']) as validate:
            actual = self.g.c6_environment(packet, self.f.plan, self.f.guard_value(self.f.plan), self.env)
        self.assertEqual(actual, launch)
        self.assertIsInstance(validate.call_args.args[1]['startTimeTicks'], str)
        self.assertIsInstance(self.f.current_credential['process']['startTimeTicks'], int)

    def test_private_phase_outputs_are_exclusive_and_byte_exact(self):
        with self.engine_context() as (folder, guard, post, stack):
            self.env['engine'].directory(folder)
            self.r.output(self.env, folder, 'evidence.json', b'first')
            self.r.output(self.env, folder, 'evidence.json', b'first')
            self.rejected(lambda: self.r.output(self.env, folder, 'evidence.json', b'changed'))
            self.assertEqual((folder / 'evidence.json').read_bytes(), b'first')
            self.assertEqual((folder / 'evidence.json').stat().st_mode & 0o777, 0o600)

    def test_observer_composes_real_event_binding_without_post(self):
        prepared = self.f.validation; source = self.f.validation_observation
        class DB:
            def execute(inner, query, args=()):
                result = source['parentHead'] if 'max(seq)' in query else 0
                return types.SimpleNamespace(fetchone=lambda: (result,))
        attempt = self.b.unpack(self.f.attempts['validation'])
        q = self.env['nativeModules']['continuation_r11']
        with mock.patch.object(self.g, 'guard', return_value=self.f.guard_value(prepared)), \
             mock.patch.object(self.g, 'database', return_value=contextlib.nullcontext(DB())), \
             mock.patch.object(self.g, 'events_after', return_value=copy.deepcopy(source['events'])), \
             mock.patch.object(self.g, 'prefix', return_value=copy.deepcopy(source['eventPrefix'])), \
             mock.patch.object(self.env['io'], 'regular', return_value=attempt), \
             mock.patch.object(q, 'get_data', return_value={}), \
             mock.patch.object(self.env['engine'], 'post', side_effect=AssertionError('observer posted')) as post:
            result = self.r.observe(self.b.encoded(prepared), prepared, {}, self.env)
        self.p.checked_observation(prepared, result, self.env)
        self.assertEqual(result['phaseBindings'], self.c.bind_validation(prepared, source,
                         self.env['nativeModules']['generate_native_finish_v11'].CHECKS))
        post.assert_not_called()

    @contextlib.contextmanager
    def additive_payload(self):
        yield copy.deepcopy(self.f.additive_evidence)

    def prepare_additive(self, value, renewal=None):
        b, f = self.b, self.f
        return self.p.prepare_validation(f.campaign_raw, b.encoded(f.plan), b.encoded(f.plan_observation),
                    b.encoded(f.c6), f.manifest, self.env, additive_round_raw=b.encoded(value),
                    credential_renewal_raw=b.encoded(renewal) if renewal is not None else None)

    def test_fresh_additive_preparation_refuses_closed_executor_renewal(self):
        renewal = dict(sourceManifestSHA256='1' * 64, receiptSHA256='2' * 64, qualificationSHA256='3' * 64)
        with self.additive_payload() as additive, mock.patch.dict(
                self.env['manifest'], {'credentialRenewalManifestSHA256': renewal['sourceManifestSHA256']}):
            with self.assertRaisesRegex(ValueError, 'fresh COLD'):
                self.prepare_additive(additive, renewal)

    def test_current_observer_cross_checks_renewal_without_changing_legacy_evidence(self):
        b, f = self.b, self.f
        self.p.checked_observation(f.validation, f.validation_observation, self.env)
        renewal = dict(sourceManifestSHA256='1' * 64, receiptSHA256='2' * 64, qualificationSHA256='3' * 64)
        prepared = copy.deepcopy(f.validation)
        prepared['state']['credentialRenewal'] = renewal
        observed = copy.deepcopy(f.validation_observation)
        observed['preparationSHA256'] = b.sha(b.encoded(prepared))
        evidence = dict(renewal, executionHost=prepared['executionHost'],
                        originalColdGateSHA256=prepared['transportPins']['coldGateSHA256'])
        observed['guard']['credentialEvidence'] = {'renewal': evidence}
        self.p.checked_observation(prepared, observed, self.env)
        evidence['receiptSHA256'] = '4' * 64
        with self.assertRaisesRegex(ValueError, 'exact prepared renewal'):
            self.p.checked_observation(prepared, observed, self.env)

    def test_additive_requalification_keeps_original_native_bindings_and_scope(self):
        with self.additive_payload() as packet:
            value = self.prepare_additive(packet)
            self.assertEqual(self.p.validate_preparation(self.f.campaign_raw, value, self.f.manifest, self.env), value)
            self.assertEqual(value['expectedSequence'], self.b.BASELINE)
            self.assertEqual(value['state']['workCardID'], self.p.additive.SUCCESSOR_CARD)
            self.assertEqual(value['input']['checks'], self.f.validation['input']['checks'])
            for key in ('planRevisionID', 'contextRecordID', 'contextHash'):
                self.assertEqual(value['input'][key], self.f.validation['input'][key])
            for key in ('c6', 'planPreparation', 'planObservation'):
                self.assertEqual(value['sources'][key], self.f.validation['sources'][key])
            self.assertEqual(self.p.phase_dir(self.f.validation), 'validation-c2-additive')
            self.assertEqual(self.p.phase_dir(value), 'validation-c2-additive')
            self.assertEqual(self.p.phase_dir(dict(value, phase='review')), 'review-c2-additive')
            self.assertEqual(value['state']['priorNativeRound']['reviewOutcome'], 'terminal-without-review-receipt')
            self.assertEqual(value['state']['additiveC2']['qualification']['testsRun'], 6)

    def test_additive_requires_exact_closed_approval_lineage(self):
        with self.additive_payload() as packet:
            packet['previousAuthoritySHA256'] = '0' * 64
            with self.assertRaisesRegex(ValueError, 'Exact closed authority lineage'):
                self.prepare_additive(packet)
        validation = copy.deepcopy(self.f.validation)
        validation['state']['closedExecutorRound']['approvedReview']['id'] = 'evt_another_review'
        self.rejected(lambda: self.p.validate_preparation(
            self.f.campaign_raw, validation, self.f.manifest, self.env))

    def test_additive_c2_receipt_requires_qualification_result_bytes(self):
        with self.additive_payload() as packet:
            asset = packet['qualification']['reviewerReadback']
            packet['qualification']['reviewerReadback'] = self.b.asset(self.b.unpack(asset) + b' ')
            with self.assertRaisesRegex(ValueError, 'raw result from this qualification job'):
                self.prepare_additive(packet)

    def test_additive_attempt_keeps_original_marker_and_submits_at_most_once(self):
        with self.additive_payload() as raw:
            value = self.prepare_additive(raw)
            with self.engine_context() as (folder, guard, post, stack):
                original_folder = folder / 'validation'
                self.env['engine'].directory(folder)
                self.env['engine'].directory(original_folder)
                original = original_folder / 'attempt.json'
                prior = b'historical archive evidence must stay byte-exact'
                original.write_bytes(prior)
                guard.return_value = self.f.guard_value(value)
                stage = stack.enter_context(mock.patch.object(self.p.additive, 'stage_reviewer_files'))
                inspection = self.r.execute(self.packet('inspect', value), {}, self.env, self.f.manifest)
                packet = self.packet('admit', value)
                packet['inspection'] = self.b.asset(self.b.encoded(inspection))
                accepted = self.r.execute(packet, {}, self.env, self.f.manifest)
                self.assertEqual(accepted['state'], 'admitted')
                self.assertEqual(original.read_bytes(), prior)
                self.assertTrue((folder / 'validation-c2-additive/attempt.json').is_file())
                stage.assert_called_once_with(value, self.env, create=True)
                self.rejected(lambda: self.r.execute(packet, {}, self.env, self.f.manifest))
                post.assert_called_once()

    def test_compact_card_preserves_native_checks_scope_and_complete_document(self):
        b, f, p = self.b, self.f, self.p
        prepared = f.validation
        card = prepared['input']['workCard']
        self.assertEqual(card, f.review['input']['workCard'])
        self.assertLessEqual(len(card.encode()), 6000)
        self.assertTrue(card.endswith('\n'))
        self.assertNotIn('\r', card)
        headings = [line for line in card.splitlines() if line.startswith('## ')]
        self.assertEqual(headings, ['## Definition of Done', '## Invariants', '## Quality Standards',
                                   '## Completeness Criteria', '## Success Criteria'])
        self.assertEqual(prepared['input']['checks'], self.env['nativeModules']['generate_native_finish_v11'].CHECKS)
        for check in prepared['input']['checks']:
            self.assertEqual(card.splitlines().count(f"{check['id']}: {check['detail']}"), 1)
        for fragment in ('TypeError-only and Error-only', 'zero coercion attempts', 'C4 remains OPEN/P2',
                         'remains deferred', 'C5/P2 cleanup remains open', 'official Linux B/N', 'exact unchanged e599',
                         'native code review APPROVE', 'blocking product', 'actual Atlas-after consumption',
                         'Symbol.toPrimitive', '24-key, 20-stage ZIP',
                         'No deployment is authorized'):
            self.assertIn(fragment, card)
        first, second = f.plan['input']['workflow']['writePaths']
        self.assertLess(card.index(first), card.index(second))

        raw = b.unpack(prepared['sources']['fullCard'])
        self.assertGreater(len(raw), len(card.encode()))
        historical = b.unpack(f.campaign['history']['plan']['sources']['originalCard'])
        self.assertIn(historical, raw)
        materials = p.additive.full_card_materials(raw)
        self.assertEqual(materials[0][1], raw)
        expected = p.additive.full_card_delivery(materials, b.ROOT + '/data/orchestra/tool-output')
        self.assertEqual(prepared['state']['fullCardEvidence'], expected)
        self.assertIn(expected['sha256'], card)
        pages = [page for _, page in materials[1:]]
        for page in pages:
            self.assertLessEqual(len(page), 32 * 1024)
            self.assertLessEqual(max(map(len, page.decode().splitlines())), 1000)
        self.assertEqual(b''.join(pages).replace(b'\n', b''), raw.replace(b'\n', b''))

    def test_compact_card_and_documentary_evidence_reject_any_missing_or_changed_bytes(self):
        b, f = self.b, self.f
        for name in ('normative scope', 'full card bytes', 'page digest'):
            prepared = copy.deepcopy(f.validation)
            if name == 'normative scope':
                prepared['input']['workCard'] = prepared['input']['workCard'].replace('No deployment is authorized. ', '')
            elif name == 'full card bytes':
                raw = b.unpack(prepared['sources']['fullCard'])
                prepared['sources']['fullCard'] = b.asset(raw + b'\n')
            else:
                prepared['state']['fullCardEvidence']['reviewerPages'][0]['sha256'] = '0' * 64
            with self.subTest(evidence=name), self.assertRaisesRegex(ValueError, 'Prepared phase differs'):
                self.p.validate_preparation(f.campaign_raw, prepared, f.manifest, self.env)

    def test_archived_7851_document_is_required_and_has_no_current_authority(self):
        b, f, additive = self.b, self.f, self.p.additive
        asset = f.additive_evidence['archived7851']
        pin = self.env['manifest']['archived7851DocumentarySHA256']
        state, files = additive.archived_copy_refusal(asset, pin)
        self.assertEqual(state, f.validation['state']['archived7851'])
        self.assertEqual(tuple(files), additive.ARCHIVED_COPY_ASSETS)
        self.assertTrue(state['historicalOnly'])
        self.assertFalse(state['currentExecutionAuthority'])
        self.assertNotEqual(state['executionHost'], f.validation['executionHost'])
        self.assertIn('Closed executor 7851 copied the card incorrectly', f.validation['input']['workCard'])
        missing = dict(f.additive_evidence)
        del missing['archived7851']
        with self.assertRaisesRegex(ValueError, 'Exact closed authority lineage'):
            self.prepare_additive(missing)

        forged = json.loads(b.unpack(asset))
        summary = b.parsed(b.unpack(forged['assets']['mismatchSummary']))
        summary['expectedCardSHA256'] = '0' * 64
        forged['assets']['mismatchSummary'] = b.asset(b.encoded(summary))
        tampered = b.asset(additive.archived_copy_bytes(forged))
        with self.assertRaisesRegex(ValueError, 'Exact qualified 7851 documentary bytes'):
            additive.archived_copy_refusal(tampered, pin)
        with self.assertRaisesRegex(ValueError, 'exact card evidence differs'):
            additive.archived_copy_refusal(tampered, tampered['sha256'])

    def test_public_cli_prepares_fresh_valid_review_and_handoff_authority(self):
        b, f = self.b, self.f
        original = self.env.pop('campaign')
        self.addCleanup(self.env.update, campaign=original)
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            paths = {}
            inputs = {'campaign': f.campaign_raw, 'plan-preparation': b.encoded(f.plan),
                'plan-observation': b.encoded(f.plan_observation), 'c6': b.encoded(f.c6),
                'additive-round': b.encoded(f.additive_evidence),
                'validation-observation': b.encoded(f.validation_observation),
                'review-observation': b.encoded(f.review_observation)}
            for name, raw in inputs.items():
                path = root / (name + '.json')
                path.write_bytes(raw)
                paths[name] = (path, b.sha(raw))

            def invoke(command, label, names):
                output = root / (label + '.json')
                args = ['native_bridge_r15.py', '--source-manifest-sha256', f.manifest]
                for flag in ('restorer', 'credentials', 'native', 'historical-handoff', 'handoff', 'legacy'):
                    args.extend(['--' + flag + '-directory', str(root)])
                args.extend([command, '--out', str(output)])
                for name in names:
                    path, expected = paths[name]
                    args.extend(['--' + name, str(path), '--' + name + '-sha256', expected])
                with mock.patch.object(source_entry, 'bootstrap', return_value=self.env), \
                     mock.patch.object(sys, 'argv', args), contextlib.redirect_stdout(io.StringIO()) as stream:
                    source_entry.main()
                raw = output.read_bytes()
                receipt = json.loads(stream.getvalue())
                self.assertEqual(receipt['sha256'], b.sha(raw))
                self.assertFalse(receipt['nativeInputSubmitted'])
                paths[label] = output, receipt['sha256']
                return raw

            validation = invoke('prepare-validation', 'validation-preparation',
                ('campaign', 'plan-preparation', 'plan-observation', 'c6', 'additive-round'))
            self.assertEqual(b.parsed(validation), f.validation)
            review = invoke('prepare-review', 'review-preparation',
                ('campaign', 'validation-preparation', 'validation-observation'))
            self.assertEqual(b.parsed(review), f.review)
            authority = invoke('export', 'authority',
                ('campaign', 'review-preparation', 'review-observation'))
            self.assertEqual(b.parsed(authority), f.authority)
            self.assertLess(len(authority), b.PRIVATE_LIMIT)
            packet = b.encoded(self.packet('inspect', f.validation))
            self.assertLess(len(packet), b.PRIVATE_LIMIT)
            self.assertNotEqual(f.authority['result']['review']['id'], self.p.additive.CLOSED_APPROVE)

    def test_native_database_reader_is_query_only(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'synthetic.sqlite'
            with sqlite3.connect(path) as db:
                db.execute('CREATE TABLE event (id TEXT)')
            with mock.patch.object(self.g, 'DB', path), self.g.database() as db:
                self.assertEqual(db.execute('PRAGMA query_only').fetchone(), (1,))
                with self.assertRaises(sqlite3.OperationalError):
                    db.execute("INSERT INTO event VALUES ('forbidden')")

if __name__ == '__main__':
    unittest.main()
