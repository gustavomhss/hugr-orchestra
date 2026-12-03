"""Public synthetic evidence only. No native input, credential, host or candidate is created."""
import base64
import builtins
import contextlib
import copy
import json
from pathlib import Path
import types
from unittest import mock

import handoff_authority_r14 as A
import handoff_prepare_r13 as P
import handoff_source_r13 as S


def event(identity, sequence, kind, data, aggregate=None):
    value = {'id': identity, 'seq': sequence, 'type': kind, 'data': data}
    if aggregate is not None:
        value['aggregateID'] = aggregate
    return value


class HandoffFixture:
    """Rebuild the actual pure R14 chain using visibly synthetic historical inputs and CI."""
    def __init__(self, files, modules, manifest_sha, operator_sha, own=None):
        self.files = files; self.modules = dict(modules); self.manifest = manifest_sha; self.operator = operator_sha
        self.own = own; self.stack = contextlib.ExitStack()
        self.round = A.load_round(files)
        c = self.round['round_contract_r14']; p = self.round['round_prepare_r14']; q = self.round['qualified_qualification_r13']
        self.c = c; self.p = p; self.qualifier = q
        self.reconciliation = self.round['plan_reconciliation_r14']
        self.envelope = self.round['validation_envelope_r14']
        selected, _ = A.round_files(files)
        fixture_module = types.ModuleType('synthetic_current_round_only')
        fixture_module.__file__ = '<synthetic-qualified-round-fixture>'
        original_import = builtins.__import__
        def importing(name, globals=None, locals=None, fromlist=(), level=0):
            if level == 0 and name in self.round:
                return self.round[name]
            return original_import(name, globals, locals, fromlist, level)
        fixture_module.__dict__['__builtins__'] = dict(vars(builtins), __import__=importing)
        fixture_source = selected['historical-r4/synthetic_round_fixture.py'].decode()
        begin = fixture_source.index('        self.plan = c.prepare_plan(')
        end = fixture_source.index('\n    def close(self):', begin)
        fixture_source = fixture_source[:begin] + fixture_source[end:]
        fixture_source = fixture_source.replace("'call': {'seq': 7597}, success={'seq': 7598}, plan={'seq': 7600}",
            "'call': {'seq': 7605}, success={'seq': 7606}, plan={'seq': 7620}")
        fixture_source = fixture_source.replace("call={'seq': 7597}, success={'seq': 7598}, plan={'seq': 7600}",
            "call={'seq': 7605}, success={'seq': 7606}, plan={'seq': 7620}")
        fixture_source = fixture_source.replace("'changedAfterSeq': {'afterSeq': 7597", "'changedAfterSeq': {'afterSeq': 7605")
        fixture_source = fixture_source.replace("'parentHeadBeforeValidation': 7602", "'parentHeadBeforeValidation': 7642")
        fixture_source = fixture_source.replace("'parentHead': 7602", "'parentHead': 7642")
        exec(compile(fixture_source, fixture_module.__file__, 'exec'), fixture_module.__dict__)
        fixture_module.MANIFEST = A.VALIDATION_MANIFEST
        self.f = fixture_module.Fixture(self.modules, q)
        self.stack.callback(self.f.close)
        self.host = dict(fixture_module.HOST)
        self.context = {'mapping': {'executionHost': self.host},
            'hashes': {key: fixture_module.PINS[key] for key in
                       ('bindingSHA256', 'transportMapSHA256', 'restorationReadbackSHA256')},
            'coldGateSHA256': fixture_module.PINS['coldGateSHA256']}
        self.modules = self.f.modules
        native = self.modules['native_recovery_contract_r13']
        for name, value in vars(modules['native_recovery_contract_r13']).items():
            if not hasattr(native, name):
                setattr(native, name, value)
        original = json.loads(self.f.raws['originalState'])
        original.update(caseHead=c.HEAD, caseTree=c.TREE,
                        v11Guard={'sourceSHA256': '1' * 64, 'preparationSHA256': '2' * 64})
        self.f.raws['originalState'] = c.encoded(original)
        old_plan = json.loads(self.f.raws['originalPlan'])
        old_plan['workflow']['parameters'] = dict(modules['execution_support_v11'].PARAMETERS)
        old_plan['constraints'][10] = {'source': 'stakeholder',
            'value': 'x' * 5001 + ' --- |' + 'y' * (7224 - 5007)}
        self.f.raws['originalPlan'] = c.encoded(old_plan)
        self.stack.enter_context(mock.patch.object(c, 'FIXED_ASSETS',
                                 {name: c.sha(value) for name, value in self.f.raws.items()}))
        self.stack.enter_context(mock.patch.object(native, 'check_source_state',
                                 side_effect=lambda *raw: copy.deepcopy(original)))
        native.STATE_SHA = c.FIXED_ASSETS['originalState']
        native.CARD_SHA = c.FIXED_ASSETS['originalCard']
        native.INTENT_SHA = c.INTENT_SHA
        native.FROZEN_TEST_SHA = c.FIXED_ASSETS['frozenN']
        self.stack.enter_context(mock.patch.object(A, 'load_round', side_effect=self.load_round))
        prompt = self.f.raws['originalIntent']
        for target in (modules['execution_support_v11'], modules['v11_post_support'], S):
            for name, value in (('INTENT_SHA', c.sha(prompt)), ('INTENT_BYTES', len(prompt)),
                                ('INTENT_HASH', c.TASK_INTENT), ('TASK_INTENT_HASH', c.TASK_INTENT),
                                ('OWNER_SHA', c.FIXED_ASSETS['ownerScope'])):
                if hasattr(target, name):
                    self.stack.enter_context(mock.patch.object(target, name, value))
        self.modules['r14OriginalManifest'] = selected['historical-r4/source-manifest.json']
        self.modules['r14Qualifier'] = q
        self.modules['r14ValidationManifest'] = selected['historical-r5/source-manifest.json']
        r = self.reconciliation
        self.f.plan = c.prepare_plan(self.f.raws, self.f.c2_bundle, self.host, fixture_module.PINS,
                                    r.PLAN_SOURCE_MANIFEST, native, q)
        preliminary = self.f.make_plan_observation()
        actual = copy.deepcopy(self.f.plan['input'])
        original_value = actual['constraints'][10]['value']
        actual['constraints'][10]['value'] = original_value[:5001] + original_value[5007:]
        actual_events = copy.deepcopy(preliminary['events'])
        sequence_map = (7605, 7606, 7617, 7620, 7633, 7642)
        for item, sequence in zip(actual_events, sequence_map):
            item['seq'] = sequence
        actual_events[2]['data']['input'] = actual
        actual_events[3]['id'] = r.PLAN_ID
        actual_events[3]['data'].update(id=r.PLAN_ID, revisionHash=r.PLAN_ID.removeprefix('evt_maestro_plan_revision_'),
                                       constraints=copy.deepcopy(actual['constraints']))
        actual_events[4]['id'] = r.CONTEXT_ID
        actual_events[4]['data'].update(id=r.CONTEXT_ID, planRevisionID=r.PLAN_ID,
            planRevisionHash=r.PLAN_ID.removeprefix('evt_maestro_plan_revision_'))
        by_sequence = {item['seq']: item for item in actual_events}
        all_events = [by_sequence.get(i, event('evt_synthetic_padding_' + str(i), i, 'synthetic.retained.event', {}))
                      for i in range(7597, 7643)]
        self.f.plan_observation = dict(preliminary, sourceManifestSHA256=r.PLAN_SOURCE_MANIFEST,
                                      parentHead=7642, events=all_events, nativeInputSubmitted=False,
                                      executionAuthorityCreated=False)
        self.attempts = {}
        self.add_attempt('plan', self.f.plan, self.f.plan_observation)
        failed_raw = b'SYNTHETIC ONLY: Complete native plan input differs\n'
        for name, raw in (
            ('PLAN_PREPARATION_SHA256', c.encoded(self.f.plan)),
            ('PLAN_OBSERVATION_SHA256', c.encoded(self.f.plan_observation)),
            ('PLAN_MARKER_SHA256', A.unpack(self.attempts['plan'])),
            ('PLAN_REQUEST_SHA256', c.unpack(self.f.plan['request'])),
            ('EXPECTED_INPUT_SHA256', c.encoded(self.f.plan['input'])),
            ('ACTUAL_INPUT_SHA256', c.encoded(actual)),
            ('EXPECTED_CONSTRAINT_SHA256', original_value.encode()),
            ('ACTUAL_CONSTRAINT_SHA256', actual['constraints'][10]['value'].encode()),
            ('FAILED_OBSERVER_SHA256', failed_raw)):
            self.stack.enter_context(mock.patch.object(r, name, c.sha(raw)))
        self.reconciliation_bundle = {'schema': 'sol-native-plan-reconciliation-bundle-r14',
            'preparation': c.asset(c.encoded(self.f.plan)),
            'observation': c.asset(c.encoded(self.f.plan_observation)),
            'attempt': self.attempts['plan'], 'expectedInput': c.asset(c.encoded(self.f.plan['input'])),
            'actualInput': c.asset(c.encoded(actual)), 'failedObserver': c.asset(failed_raw),
            'qualification': self.qualification(original=True)}
        reconciliation_proof = r.validate_bundle(self.reconciliation_bundle, self.modules, q, p,
                                                   self.modules['r14OriginalManifest'])
        launch_raw = c.encoded({'schema': 'sol-c6-launch-environment-r14', 'executionHost': self.host})
        self.stack.enter_context(mock.patch.object(r, 'ENVIRONMENT_SHA256', c.sha(launch_raw)))
        self.f.c6 = self.f.make_c6()
        self.f.c6.update(originalPlanSourceManifestSHA256=r.PLAN_SOURCE_MANIFEST,
            reconciliation=c.asset(c.encoded(self.reconciliation_bundle)),
            planReconciliation=dict(reconciliation_proof, operationSourceManifestSHA256=A.VALIDATION_MANIFEST),
            launchEnvironment=c.asset(launch_raw))
        attempt = json.loads(c.unpack(self.f.c6['attempt']))
        attempt.update(originalPlanSourceManifestSHA256=r.PLAN_SOURCE_MANIFEST,
                       reconciliationBundleSHA256=self.f.c6['reconciliation']['sha256'],
                       launchEnvironmentSHA256=c.sha(launch_raw))
        self.f.c6['attempt'] = c.asset(c.encoded(attempt))
        stage = json.loads(c.unpack(self.f.c6['stage']))
        stage_attempt = next(row for row in stage['manifest']['files'] if row['file'].endswith('.attempt.json'))
        stage_attempt.update(sha256=self.f.c6['attempt']['sha256'], bytes=self.f.c6['attempt']['bytes'])
        manifest_raw = self.modules['c6_evidence_v5'].encoded(stage['manifest'])
        stage['manifestFile'].update(sha256=c.sha(manifest_raw), bytes=len(manifest_raw))
        self.f.c6['stage'] = c.asset(self.modules['c6_evidence_v5'].encoded(stage))
        self.f.c6['bindings']['c6StageManifestSHA256'] = stage['manifestFile']['sha256']
        self.f.validation = p.prepare_validation(c.encoded(self.f.plan), c.encoded(self.f.plan_observation),
            c.encoded(self.f.c6), A.VALIDATION_MANIFEST, self.modules, q)
        original_validation = self.f.make_validation_observation()
        validation_events = original_validation['events']
        for item, sequence in zip(validation_events, (7652, 7655, 7657, 7704)):
            item['seq'] = sequence
        record = validation_events[1]
        record['data'].pop('id')
        record['data'].update(projectID=c.PROJECT, actor={'synthetic': True}, grantHash='a' * 64,
            rosterHash='b' * 64, routedMemberID='backend', validatorID='maestro', validatorVersion=c.METHOD)
        by_sequence = {item['seq']: item for item in validation_events}
        original_validation.update(parentHead=7704,
            events=[by_sequence.get(i, event('evt_synthetic_validation_padding_' + str(i), i,
                     'synthetic.retained.event', {})) for i in range(7643, 7705)],
            nativeInputSubmitted=False, executionAuthorityCreated=False)
        self.add_attempt('validation', self.f.validation, original_validation)
        original_validation['guard']['operationSourceManifestSHA256'] = A.VALIDATION_MANIFEST
        validation_failure_raw = b"SYNTHETIC ONLY: retained original R5 observer refusal\nKeyError: 'id'\n"
        ve = self.envelope
        for name, raw in (
            ('PREPARATION_SHA256', c.encoded(self.f.validation)),
            ('OBSERVATION_SHA256', c.encoded(original_validation)),
            ('ATTEMPT_SHA256', A.unpack(self.attempts['validation'])),
            ('FAILED_OBSERVER_SHA256', validation_failure_raw),
            ('REQUEST_SHA256', c.unpack(self.f.validation['request'])),
            ('INPUT_SHA256', c.encoded(self.f.validation['input'])),
            ('WORK_CARD_SHA256', self.f.validation['input']['workCard'].encode())):
            self.stack.enter_context(mock.patch.object(ve, name, c.sha(raw)))
        self.stack.enter_context(mock.patch.object(ve, 'VALIDATION_ID', record['id']))
        self.validation_envelope_bundle = {'schema': ve.SCHEMA,
            'preparation': {'bytes': len(c.encoded(self.f.validation)), 'sha256': c.sha(c.encoded(self.f.validation))},
            'observation': c.asset(c.encoded(original_validation)), 'attempt': self.attempts['validation'],
            'failedObserver': c.asset(validation_failure_raw), 'qualification': self.qualification(validation=True)}
        self.f.validation_observation = copy.deepcopy(original_validation)
        self.f.validation_observation['guard']['operationSourceManifestSHA256'] = A.ROUND_MANIFEST
        self.f.validation_observation['phaseBindings'] = c.bind_validation(self.f.validation,
            self.f.validation_observation, self.modules['generate_native_finish_v11'].CHECKS)
        self.f.validation_observation['r14ValidationEnvelope'] = ve.observer_wrapper(self.f.validation,
            self.f.validation_observation, self.validation_envelope_bundle, self.modules, q, p,
            self.modules['r14ValidationManifest'], A.ROUND_MANIFEST)
        self.f.review = p.prepare_review(c.encoded(self.f.validation), c.encoded(self.f.validation_observation),
                                         A.ROUND_MANIFEST, self.modules, q)
        self.f.review_observation = self.f.make_review_observation()
        for item, sequence in zip(self.f.review_observation['events'], (7705, 7706, 7707)):
            item['seq'] = sequence
        self.f.review_observation.update(parentHead=7707, sourceManifestSHA256=A.ROUND_MANIFEST,
            nativeInputSubmitted=False, executionAuthorityCreated=False)
        self.f.review_observation['events'][1]['data']['projectID'] = c.PROJECT
        self.add_attempt('review', self.f.review, self.f.review_observation)
        self.authority = p.authority(c.encoded(self.f.review), c.encoded(self.f.review_observation),
                                     A.ROUND_MANIFEST, self.modules, q)
        self.bundle = {'schema': A.BUNDLE_SCHEMA, 'authority': A.asset(A.encoded(self.authority)),
                       'qualification': self.qualification(), 'phaseAttempts': self.attempts}
        self.bound = A.reconstruct(self.bundle, files, self.modules)
        self.presentation = P.presentation_from_bundle(self.bundle, self.context, self.modules,
            files, manifest_sha, operator_sha, self.authority['parentTerminalSequence'])
        self.raws = self.owner_raws()
        self.owner = P.owner_from_raws(self.raws, self.f.raws['ownerScope'], self.context, self.modules,
                                       files, manifest_sha, operator_sha, 7713, self.bundle)
        self.owner_raw = A.encoded(self.owner)
        self.dispatch = self.make_dispatch()
        self.dispatch_raw = A.encoded(self.dispatch)
        self.held = self.make_held()
        self.held_raw = A.encoded(self.held)

    def load_round(self, files, *, live=False):
        A.round_files(files)
        if not live:
            return self.round
        if 'round_guard_r14' not in self.round:
            module = types.ModuleType('synthetic_loaded_round_guard')
            module.__file__ = '<qualified-round-guard>'
            original_import = builtins.__import__
            def importing(name, globals=None, locals=None, fromlist=(), level=0):
                if level == 0 and name in self.round:
                    return self.round[name]
                return original_import(name, globals, locals, fromlist, level)
            module.__dict__['__builtins__'] = dict(vars(builtins), __import__=importing)
            exec(compile(files[A.ROUND_PREFIX + 'round_guard_r14.py'], module.__file__, 'exec'), module.__dict__)
            self.round['round_guard_r14'] = module
        return self.round

    def close(self):
        self.stack.close()

    @staticmethod
    def shift_later_observation(value):
        for item in value['events']:
            item['seq'] += 40
        value['parentHead'] += 40

    def add_attempt(self, phase, prepared, observed):
        prefix = {'throughSequence': 7596, 'eventCount': 7597, 'lastEventID': 'evt_synthetic_old_stop',
                  'lastSealHash': 'a' * 64, 'rawEventsSHA256': 'b' * 64}
        attempt = {'schema': 'sol-native-c2-round-attempt-r14', 'phase': phase, 'state': 'attempted',
            'sourceManifestSHA256': prepared['sourceManifestSHA256'], 'executionHost': self.host,
            'beforeSequence': prepared['expectedSequence'], 'preparationSHA256': A.sha(A.encoded(prepared)),
            'requestSHA256': prepared['request']['sha256'], 'inputSHA256': A.sha(A.encoded(prepared['input'])),
            'automaticRetryAllowed': False, 'executionAuthorityCreated': False,
            'inspectionSHA256': 'c' * 64, 'baselinePrefix': prefix, 'before': {'baselinePrefix': prefix}}
        raw = A.encoded(attempt)
        self.attempts[phase] = A.asset(raw)
        observed.update(requestSHA256=attempt['requestSHA256'], attemptSHA256=A.sha(raw),
                        guard={'baselinePrefix': prefix})

    def qualification(self, original=False, validation=False):
        selected, manifest = A.round_files(self.files)
        source_sha, count, workflow = A.ROUND_MANIFEST, A.ROUND_TESTS, A.ROUND_WORKFLOW
        if original:
            manifest = json.loads(selected['historical-r4/source-manifest.json'])
            source_sha, count, workflow = self.reconciliation.PLAN_SOURCE_MANIFEST, 75, '.github/workflows/sol-native-c2-round-r14-r4.yml'
        elif validation:
            manifest = json.loads(selected['historical-r5/source-manifest.json'])
            source_sha, count, workflow = A.VALIDATION_MANIFEST, 22, '.github/workflows/sol-native-c2-round-r14-r5.yml'
        run_id, job_id, commit = 991001, 991002, 'a' * 40
        run = {'id': run_id, 'run_attempt': 1, 'head_sha': commit, 'status': 'completed',
               'conclusion': 'success', 'path': workflow, 'head_branch': 'sol-v11-operators',
               'repository': {'full_name': 'gustavomhss/hugr-orchestra'}}
        jobs = {'jobs': [{'id': job_id, 'run_id': run_id, 'run_attempt': 1, 'head_sha': commit,
                         'status': 'completed', 'conclusion': 'success', 'labels': ['ubuntu-24.04']}]}
        roster = {'schema': 'sol-r13-source-roster', 'sourceManifestSHA256': source_sha,
                  'status': 'PASS', 'files': manifest['files']}
        metadata = {'schema': 'sol-github-qualification-context-r13', 'runID': run_id, 'attempt': 1,
                    'headSHA': commit, 'workflow': workflow, 'jobID': job_id}
        results = {'schema': 'sol-r13-unittest-results', 'expectedTests': count,
            'discoveredTests': count, 'testsRun': count, 'successful': True,
            **{key: [] for key in ('failures','errors','skipped','expectedFailures','unexpectedSuccesses')}}
        values = {'run': run, 'jobs': jobs, 'roster': roster, 'runMetadata': metadata, 'results': results}
        raw = {name: A.encoded(value) for name, value in values.items()}
        raw['log'] = ('Ran ' + str(count) + ' tests in 0.01s\n\nOK\n').encode()
        return {'jobID': job_id, 'evidence': {name: A.asset(value) for name, value in raw.items()}}

    def owner_raws(self):
        raw = dict(self.bound['currentRaws'])
        value = dict(self.presentation['input'], sessionID=self.c.SID, projectID=self.c.PROJECT)
        present = event('evt_synthetic_current_presentation', 7709, 'maestro.approval.presented.1', value)
        rendered = b'SYNTHETIC COMPLETE CURRENT R14 PRESENTATION; NEVER A NATIVE RESULT'
        proof = dict(self.presentation['r13Provenance'], operationSourceSHA256='d' * 64)
        handoff = {'runID': self.host['runID'], 'jobID': self.host['jobID'], 'attempt': self.host['attempt'],
            'sessionID': self.c.SID, 'runtimeRevision': self.c.RUNTIME,
            'presentationEventID': present['id'], 'presentationSequence': 7709, 'terminalSequence': 7713,
            'renderedSHA256': A.sha(rendered), 'renderedBytes': len(rendered),
            'completedToolVisible': True, 'verbatimFinalSameTurn': True,
            'ownerFirstReplyPending': True, 'noExecutionAuthority': True, 'r13Provenance': proof,
            'r14AuthoritySHA256': A.sha(A.unpack(self.bundle['authority'])),
            'r14AuthorityBundleSHA256': A.sha(A.encoded(self.bundle))}
        raw.update({'native-presentation.json': A.encoded(present),
                    'presentation-input.json': P.unb64(self.presentation['files']['presentation-input.json']),
                    'presentation-handoff-readback.json': A.encoded(handoff),
                    'presentation-rendered.txt': rendered})
        return raw

    def make_dispatch(self):
        state = self.authority['state']; valid = self.authority['bindings']['validationRecordID']
        grant = 'evt_maestro_authorization_' + 'e' * 64; digest = A.sha(grant.encode())
        task = self.modules['execution_support_v11'].task_input(self.f.raws['originalIntent'], grant, state['planRevisionID'])
        evidence = [{'id': identity, 'seq': 7714 + i, 'type': 'synthetic.native.event',
                     'rawDataSHA256': str(i) * 64} for i, identity in enumerate(
            ('evt_reply', 'evt_decision', grant, 'evt_arm_call', 'evt_arm_fact',
             'evt_arm_success', 'evt_task_call', 'evt_maestro_dispatch_' + digest))]
        return {'schema': 'sol-v11-first-dispatch-observation', 'executionHost': self.host,
            'sessionID': self.c.SID, 'planRevisionID': state['planRevisionID'],
            'contextRecordID': state['contextRecordID'], 'validationRecordID': valid,
            'workCardHash': state['workCardHash'], 'intentSHA256': self.c.INTENT_SHA,
            'taskIntentHash': self.c.TASK_INTENT, 'token': self.c.TOKEN, 'parentHead': 7728,
            'authorizationID': grant, 'executionSessionID': 'ses_maestro_dispatch_' + digest,
            'taskCallEventID': 'evt_task_call', 'reservationID': 'evt_maestro_dispatch_' + digest,
            'operatorSourceSHA256': self.operator, 'preparationSHA256': A.sha(self.owner_raw),
            'taskInput': task, 'taskInputSHA256': A.sha(A.encoded(task)),
            'evidence': evidence, 'armCalls': [{'id': 'evt_arm_call'}], 'armFacts': [{'id': 'evt_arm_fact'}],
            'r13Provenance': dict(self.owner['r13Provenance'], operationSourceSHA256='e' * 64),
            'r14AuthoritySHA256': A.sha(A.unpack(self.bundle['authority'])),
            'r14AuthorityBundleSHA256': A.sha(A.encoded(self.bundle))}

    def make_held(self):
        d = self.dispatch; state = self.authority['state']; c = self.c
        held_module = self.modules['held_candidate_v11']; support = self.modules['execution_support_v11']
        valid = self.authority['bindings']['validationRecordID']; child = d['executionSessionID']
        task = support.task_input(self.f.raws['originalIntent'], d['authorizationID'], state['planRevisionID'])
        bindings = {'authoritySessionID': c.SID, 'planRevisionID': state['planRevisionID'],
                    'logicalTaskID': 'tsk_synthetic_original', 'executionSessionID': child,
                    'definition': self.bound['records']['native-plan.json']['data']['workflowBinding']}
        wrappers = {}
        for key, name in (('plan','native-plan.json'), ('context','native-context.json'),
                          ('validation','native-validation.json'), ('planReview','native-review.json')):
            wrappers[key] = dict(copy.deepcopy(self.bound['records'][name]), aggregateID=c.SID)
        authority_fields = {'sessionID': c.SID, 'projectID': c.PROJECT, 'workCardHash': state['workCardHash'],
                            'validationRecordID': valid, 'taskIntentHash': c.TASK_INTENT}
        wrappers['authorization'] = event(d['authorizationID'], 7716, 'maestro.authorization.granted.1',
                                          authority_fields, c.SID)
        wrappers['reservation'] = event(d['reservationID'], 7722, 'maestro.dispatch.reserved.2',
            {'authorizationID': d['authorizationID'], 'taskIntentHash': c.TASK_INTENT}, c.SID)
        wrappers['taskCall'] = event(d['taskCallEventID'], 7721, 'session.next.tool.called.1', {'input': task}, c.SID)
        wrappers['taskOutcome'] = event('evt_synthetic_task_result', 7727, 'session.next.tool.success.1', {}, c.SID)
        expected = {'position': 1, 'attempt': 1, 'ledgerSeq': 3}; tree = 'd' * 40
        wrappers['hold'] = event('evt_synthetic_hold', 30, 'maestro.task.workflow_review_held.3',
            {'target': {'hostedProofRequired': True, 'validationRecordID': valid, 'resultTree': tree},
             'challenge': 'a' * 32, 'token': c.TOKEN, 'assistantMessageID': 'msg_synthetic_original_reply',
             'expected': expected}, child)
        wrappers['workflowBound'] = event('evt_synthetic_workflow', 1, 'maestro.task.workflow_bound.1',
                                          {'binding': bindings, 'token': c.TOKEN}, child)
        wrappers['taskBound'] = event('evt_synthetic_task_bound', 2, 'maestro.task.bound.1', {}, child)
        wrappers['indexPinned'] = event('evt_synthetic_index', 3, 'maestro.task.workflow_index_pinned.1',
                                        {'indexSHA256': 'f' * 64}, child)
        return {'schema': 'sol-held-candidate-observation-v1', 'host': dict(self.host, runtimeRevision=c.RUNTIME),
            **{key: state[key] for key in ('sessionID','projectID','workCardID','workCardHash',
                                           'planRevisionID','contextRecordID','contextHash')},
            'validationRecordID': valid, 'caseHead': c.HEAD, 'caseTree': c.TREE,
            'operatorSourceSHA256': self.operator, 'executionHost': self.host,
            'executionSessionID': child, 'taskID': bindings['logicalTaskID'], **wrappers,
            'firstHoldVerified': True, 'noPriorCodeReview': True, 'noPriorHostedC': True,
            'artifact': {'headSHA': tree, 'tree': tree, 'resultTree': tree, 'baseSHA': c.HEAD,
                         'worktree': c.CASE, 'changedPaths': held_module.PATHS,
                         'sha256': 'e' * 64, 'diffSHA256': 'e' * 64},
            'index': {'sha256': 'f' * 64},
            'files': [{'path': held_module.PATHS[0], 'blob': 'e' * 40},
                      {'path': held_module.PATHS[1], 'blob': held_module.FROZEN_N}],
            'current': {'token': c.TOKEN, 'binding': bindings,
                'view': dict(expected, state='active', wp='acceptance.verify', index=2),
                'source': {'kind': 'installed-native-pure-reader', 'function': 'RelayWorkflowCurrentStep.read',
                    'runtimeRevision': c.RUNTIME, 'readerSHA256': A.sha(held_module.NATIVE_READER.encode()),
                    'ledgerKeyRead': False}},
            'arm': {'prepareChecks': [{'synthetic': True}], 'prepareAdvance': [{'synthetic': True}]},
            'originalReply': {'message': {'id': 'msg_synthetic_original_reply', 'type': 'assistant',
                                         'time': {'completed': 1}}},
            'observation': {'readOnly': True, 'nativeAdmissionStillRequired': True,
                            'parentHead': 7728, 'childHead': 30},
            'r13Provenance': dict(self.owner['r13Provenance'], operationSourceSHA256='f' * 64),
            'r14AuthoritySHA256': A.sha(A.unpack(self.bundle['authority'])),
            'r14AuthorityBundleSHA256': A.sha(A.encoded(self.bundle))}

    def bridge(self, entry, directory):
        if self.own is None:
            raise ValueError('Actual loaded own module mapping required')
        with mock.patch.object(entry, 'bootstrap', return_value=(self.files, self.own)), \
             mock.patch.object(S, 'load_qualified', return_value=self.modules):
            return entry.tail_bridge(directory, self.manifest, self.bundle, self.context)
