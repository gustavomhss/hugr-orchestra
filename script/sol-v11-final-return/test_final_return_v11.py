"""Synthetic Actions Linux tests; no private receipt, runtime, network or packer execution."""
import base64
import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import validate_final_return_v11 as V


def raw(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def event(identity, seq, kind, data, aggregate=None, raw_pin=False):
    value = {'id': identity, 'seq': seq, 'type': kind, 'data': data}
    if aggregate is not None:
        value.update(aggregateID=aggregate, seal={'version': 1, 'prev': 'a' * 64, 'hash': 'b' * 64})
    if raw_pin:
        value['rawDataSHA256'] = V.sha(raw(data))
    return value


class Fixture:
    """Internally consistent public synthetic facts, never actual native evidence."""
    def __init__(self, root):
        self.root = root; self.rows = []; self.values = {}
        self.contract = json.loads((Path(__file__).parent / 'original-contract.json').read_bytes())
        self.host = {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2,
                     'workflowSource': '646d10c2def2a1df74e8d4ca8f839abcd464b8e2', 'branch': 'sol-v10-transport'}
        self.host4 = {k: self.host[k] for k in ('runID', 'jobID', 'attempt')}; self.host4['runtimeRevision'] = V.RUNTIME
        self.prompt = 'SYNTHETIC PUBLIC V11 INTENT; never submit this fixture to a native service.'
        self.intent_sha = V.sha(self.prompt.encode()); self.intent_hash = V.sha(('backend\0' + self.prompt + '\0').encode())
        self.candidate, self.landed, self.tree = 'a' * 40, 'b' * 40, 'c' * 40
        self.plan_id = 'evt_maestro_plan_revision_' + 'a' * 64
        self.context_id = 'evt_maestro_context_' + 'b' * 64
        self.valid_id = 'evt_maestro_validation_' + 'c' * 64
        self.card_text = 'SYNTHETIC WORK CARD'; self.card_hash = V.sha(self.card_text.encode())
        self.user_id = 'synthetic-owner-message'; self.task_id = 'synthetic-logical-task'
        self.state = {'sessionID': V.SESSION, 'projectID': V.PROJECT, 'runtimeRevision': V.RUNTIME,
                      'workCardID': 'sol-native-scope-recovery-v11', 'workCardHash': self.card_hash,
                      'methodVersion': 'sol-recovery-20261202-v11', 'hostRun': self.host['runID'],
                      'hostJob': self.host['jobID'], 'hostAttempt': self.host['attempt'],
                      'planRevisionID': self.plan_id, 'contextRecordID': self.context_id,
                      'contextHash': 'd' * 64, 'intentSHA256': self.intent_sha}
        plan = event(self.plan_id, 7500, 'maestro.plan_revision.recorded.3', {'sessionID': V.SESSION})
        context = event(self.context_id, 7501, 'maestro.context.recorded.2', {'sessionID': V.SESSION})
        valid_data = {k: self.state[k] for k in ('planRevisionID', 'contextRecordID', 'contextHash', 'workCardID', 'workCardHash')}
        valid_data.update(sessionID=V.SESSION, outcome='VALID', workCard=self.card_text)
        validation = event(self.valid_id, 7502, 'maestro.validation.recorded.3', valid_data)
        plan_review = event('synthetic-plan-review', 7503, 'maestro.review.received.2',
                            {'stage': 'plan', 'verdict': 'APPROVE', 'validationRecordID': self.valid_id})
        pd = {'id': 'apr_' + 'e' * 64, 'assistantMessageID': 'synthetic-presenter',
              'methodVersion': 'owner-execution-sol-native-scope-v1', 'planRevisionID': self.plan_id,
              'validationRecordID': self.valid_id, 'revisionHash': '1' * 64, 'validationHash': '2' * 64,
              'contextHash': self.state['contextHash'], 'policyHash': '3' * 64, 'taskHash': '4' * 64}
        presentation = event('synthetic-presentation-event', 7504, 'maestro.approval.presented.1', pd)
        self.add('state', self.state)
        request = b'{"prompt":{"text":"aprovo"},"delivery":"queue","resume":true}'
        self.owner = {'schema': 'sol-delegated-owner-v11-prepared-v1', 'executionHost': self.host,
                      'ownerApprovalSHA256': V.OWNER_SHA, 'scriptSHA256': V.OWNER_REPLY_SOURCE_SHA,
                      'state': self.state, 'sourcePins': {'preparation-state.json': self.hash('state'),
                                                        'execution-intent.txt': self.intent_sha},
                      'input': {'intent': {'subagentType': 'backend', 'prompt': self.prompt}},
                      'requestB64': base64.b64encode(request).decode(), 'requestSHA256': V.sha(request),
                      'delegation': {'authorizedText': 'aprovo', 'userAuthorizedDelegatedSubmission': True,
                                     'physicalUserTyping': False, 'currentScopeAuthorizationSHA256': V.OWNER_SHA},
                      'validationRecordID': self.valid_id, 'expectedSequence': 7509,
                      'records': {'native-plan.json': plan, 'native-context.json': context,
                                  'native-validation.json': validation, 'native-review.json': plan_review,
                                  'native-presentation.json': presentation}}
        self.add('owner', self.owner)
        admitted = event('synthetic-owner-admission', 7510, 'session.next.prompt.admitted.1',
                         {'messageID': self.user_id, 'prompt': {'text': 'aprovo'}, 'delivery': 'queue'}, raw_pin=True)
        d = {k: pd[k] for k in ('planRevisionID', 'validationRecordID', 'revisionHash', 'validationHash',
                                'contextHash', 'policyHash', 'taskHash')}
        d.update(sessionID=V.SESSION, projectID=V.PROJECT, memberID='maestro', outcome='APPROVED',
                 presentationID=pd['id'], presentationMessageID=pd['assistantMessageID'],
                 approvalMessageID=self.user_id, methodVersion=pd['methodVersion'])
        decision_id = 'evt_maestro_approval_decision_' + V.sha('\0'.join((V.SESSION, self.user_id, pd['methodVersion'])).encode())
        decision = event(decision_id, 7512, 'maestro.approval.decided.1', d, raw_pin=True)
        self.grant_id = 'evt_maestro_authorization_' + V.sha('\0'.join((V.SESSION, self.valid_id, self.user_id)).encode())
        g = {'sessionID': V.SESSION, 'projectID': V.PROJECT, 'approvalMessageID': self.user_id,
             'validationRecordID': self.valid_id, 'workCardHash': self.card_hash, 'routedMemberID': 'backend',
             'reviewerID': 'lucy', 'taskIntentHash': self.intent_hash, 'methodVersion': 'authorization-v1'}
        grant = event(self.grant_id, 7513, 'maestro.authorization.granted.1', g, raw_pin=True)
        self.child = 'ses_maestro_dispatch_' + V.sha(self.grant_id.encode())
        self.original_task = {'description': 'Native wording deliberately differs from the arm label',
                              'prompt': self.prompt, 'subagent_type': 'backend', 'authorizationID': self.grant_id,
                              'workflow': {'documentID': '894f3fb3-d039-4286-95b0-bc612a133ea1',
                                           'planRevisionID': self.plan_id, 'parameters': V.TASK_PARAMETERS},
                              'writePaths': [V.UNIT, V.FROZEN_TEST]}
        first = event('synthetic-first-task', 7517, 'session.next.tool.called.1',
                      {'tool': 'task', 'input': self.original_task, 'sessionID': V.SESSION}, aggregate=V.SESSION)
        reserve_id = 'evt_maestro_dispatch_' + V.sha(self.grant_id.encode())
        reservation = event(reserve_id, 7518, 'maestro.dispatch.reserved.2',
                            {'authorizationID': self.grant_id, 'childSessionID': self.child,
                             'taskIntentHash': self.intent_hash}, aggregate=V.SESSION)
        pin_events = [admitted, decision, grant,
                      event('synthetic-arm-call', 7514, 'session.next.tool.called.1', {}),
                      event('synthetic-arm-fact', 7515, 'session.next.tool.progress.1', {}),
                      event('synthetic-arm-success', 7516, 'session.next.tool.success.1', {}), first, reservation]
        pins = [{k: e[k] for k in ('id', 'seq', 'type')} | {'rawDataSHA256': e.get('rawDataSHA256', V.sha(raw(e['data'])))}
                for e in pin_events]
        self.dispatch = {'schema': 'sol-v11-first-dispatch-observation', 'state': 'first-dispatch-observed',
                         'executionHost': self.host, 'sessionID': V.SESSION, 'snapshotStable': True,
                         'readOnly': True, 'postAttempted': False, 'operatorSourceSHA256': V.FIRST_TASK_SOURCE_SHA,
                         'preparationSHA256': self.hash('owner'), 'planRevisionID': self.plan_id,
                         'contextRecordID': self.context_id, 'validationRecordID': self.valid_id,
                         'workCardHash': self.card_hash, 'intentSHA256': self.intent_sha,
                         'taskIntentHash': self.intent_hash, 'token': V.TOKEN, 'parentHead': 7520,
                         'taskInput': self.original_task, 'taskInputSHA256': V.sha(V.canonical(self.original_task)),
                         'taskInputEncoding': 'canonical-json-sorted-keys-utf8', 'taskCallEventID': first['id'],
                         'reservationID': reserve_id, 'authorizationID': self.grant_id, 'executionSessionID': self.child,
                         'authority': {'ownerAdmission': admitted, 'decision': decision, 'authorization': grant,
                                       'approvalMessageID': self.user_id, 'approvalMessageSHA256': 'f' * 64,
                                       'ownerMessageSequence': 7511}, 'evidence': pins}
        self.add('dispatch', self.dispatch)
        held_grant = event(grant['id'], grant['seq'], grant['type'], g, aggregate=V.SESSION)
        hold = event('synthetic-review-hold', 20, 'maestro.task.workflow_review_held.3',
                     {'token': V.TOKEN, 'challenge': 'a' * 32,
                      'target': {'validationRecordID': self.valid_id, 'resultTree': self.tree}}, aggregate=self.child)
        code_review = event('synthetic-code-review', 7530, 'maestro.review.received.2',
                            {'stage': 'code', 'verdict': 'APPROVE', 'hostRound': {'executionTier': 'standard'}})
        held = {'plan': plan, 'context': context, 'validation': validation, 'planReview': plan_review,
                'authorization': held_grant, 'reservation': reservation, 'taskCall': first, 'hold': hold,
                'workflowBound': event('synthetic-workflow-bound', 3, 'maestro.task.workflow_bound.1',
                     {'token': V.TOKEN, 'binding': {'logicalTaskID': self.task_id}}, aggregate=self.child),
                'taskBound': event('synthetic-task-bound', 2, 'maestro.task.bound.1', {'taskId': self.task_id}, aggregate=self.child),
                'codeReview': code_review, 'originalReply': {'seq': 10, 'message': {'id': 'synthetic-worker-reply'}}}
        continuation = event('synthetic-continuation-call', 7540, 'session.next.tool.called.1',
                 {'sessionID': V.SESSION, 'assistantMessageID': 'synthetic-resume-message', 'callID': 'synthetic-resume-call',
                  'tool': 'task', 'input': dict(self.original_task, task_id=self.task_id)})
        success = event('synthetic-continuation-success', 7550, 'session.next.tool.success.1',
                 {'sessionID': V.SESSION, 'assistantMessageID': 'synthetic-resume-message', 'callID': 'synthetic-resume-call',
                  'structured': {'sessionID': self.child, 'sessionId': self.child, 'parentSessionId': V.SESSION}})
        checks = [{'item': item, 'verdict': 'pass'} for item in V.CONTROLS]
        self.observation = {'schema': 'sol-task-continuation-observation-v1', **self.host4, 'sessionID': V.SESSION,
                            'status': 'complete-observed', 'taskID': self.task_id, 'executionSessionID': self.child,
                            'immutableNativeRecords': held, 'completeObserved': True, 'snapshotStable': True,
                            'candidateUnchanged': True, 'originalReplyPreserved': True, 'ledgerPrefixPreserved': True,
                            'sameExecutionSessionReturned': True, 'active': {}, 'pendingInputs': 0, 'retryBudget': 0,
                            'newWorkerTurns': [], 'reboundEvents': [], 'taskCalls': [continuation], 'taskOutcomes': [success],
                            'current': {'token': V.TOKEN, 'view': {'state': 'complete'}},
                            'dispositions': [{'evaluation': {'outcome': 'complete', 'failing': []}}],
                            'packageVerificationRecords': [{'id': 'synthetic-package-verification'}],
                            'terminalControls': checks, 'judgeEvidence': [checks[2]], 'parentHead': 7559,
                            'admission': {'requestSHA256': 'a' * 64}, 'cEnvelopeFile': {'sha256': 'b' * 64},
                            'ledgerCryptographicVerification': 'not-performed-no-secret-key-read'}
        self.completion = V.projected_completion(self.observation)
        self.add('observation', self.observation); self.add('complete', self.completion)
        self.links = {'schema': 'sol-final-return-crosslinks-v11', 'returnAuthor': 'synthetic-author', 'audit': 'audit',
                      'completion': 'observation', 'completionRecord': 'complete',
                      'v11': {'ownerPreparation': 'owner', 'preparationState': 'state', 'firstDispatch': 'dispatch'}}
        self.transport(); self.qualifications(); self.candidate_merge(); self.atlas(); self.history()
        self.index = {key: None for key in self.contract['topLevelKeys']}
        self.index.update(schema_version='1.0.0', record_type='actual-execution-return', overall_status='COMPLETE_NATIVE_QUALIFICATION',
            allowed_final_statuses=self.contract['allowedFinalStatuses'], evidence_record_fields=self.contract['evidenceRecordFields'],
            failure_record_fields=self.contract['failureRecordFields'],
            source={'runtime_build_sha': V.RUNTIME, 'repository': 'gustavomhss/hugr-orchestra',
                    'candidate_sha': self.candidate, 'integration_sha': self.landed},
            environment={'github_actions_run_url': 'https://github.com/gustavomhss/hugr-orchestra/actions/runs/' + str(self.host['runID']),
                         'github_actions_job_id': self.host['jobID'], 'run_attempt': self.host['attempt']},
            sol={'source_access': 'NOT_ESTABLISHED'}, team={'named_people_verified': False, 'capacity_verified': False},
            capacity={'status': 'NOT_MEASURED'}, failures_and_holds=[],
            policy_binding={'rule': 'SYNTHETIC POLICY RULE', 'unbound_requirements': ['synthetic unmet requirement']})
        self.index['native_stages'] = [{'stage': s['stage'], 'requirement': s['requirement'], 'state': 'PASS', 'evidence_refs': []}
                                       for s in self.contract['stages']]
        self.add('links', self.links)
        for stage in self.index['native_stages']:
            stage['evidence_refs'] = [r['id'] for r in self.rows]
        self.audit()

    def add(self, identity, value):
        data = value if isinstance(value, bytes) else raw(value)
        path = self.root / (identity + '.json'); path.write_bytes(data)
        self.values[identity] = copy.deepcopy(value)
        record = {'id': identity, 'kind': 'synthetic-test-fixture', 'relative_path_or_durable_url': path.name,
                  'sha256': V.sha(data), 'observed_at': 'synthetic-time', 'source_revision': 'synthetic-source',
                  'scope': 'SYNTHETIC; not native evidence', 'redaction_note': 'No private facts or credentials'}
        self.rows[:] = [r for r in self.rows if r['id'] != identity]; self.rows.append(record)
        return identity

    def hash(self, identity):
        return next(r['sha256'] for r in self.rows if r['id'] == identity)

    def evidence(self):
        return V.Evidence(self.root, self.rows, self.contract['evidenceRecordFields'])

    def transport(self):
        binding = {'schema': 'sol-transport-recovery-binding-r11', 'boundary': {'synthetic': True}, 'nativeEvidence': {'synthetic': True}}
        self.add('binding', binding); self.binding_sha = self.hash('binding')
        shared = {'executionHost': self.host, 'sourceHost': V.SOURCE_HOST, 'runtime': {'commit': V.RUNTIME},
                  'case': {'head': V.BASE}, 'parentSessionID': V.SESSION, 'projectID': V.PROJECT,
                  'bindingSHA256': self.binding_sha, 'boundary': binding['boundary'], 'nativeEvidence': binding['nativeEvidence'],
                  'nativeInputsCreated': False, 'nativeVerdictCreated': False}
        self.add('bootstrap', dict(shared, schema='sol-current-state-restoration-r11'))
        self.add('helper', b'SYNTHETIC RESTORATION HELPER, never executable')
        mapping = dict(shared, schema='sol-transport-recovery-map-r11', bootstrapControllerReadbackSHA256=self.hash('bootstrap'), helperSHA256=self.hash('helper'))
        self.add('mapping', mapping)
        self.add('first-preparation', {'host': self.host, 'sources': {'mapping': {'sha256': self.hash('mapping')},
                                                                  'proof': {'sha256': self.hash('bootstrap')}}})
        self.links['transport'] = {'mapping': 'mapping', 'bootstrap': 'bootstrap', 'restorationBinding': 'binding',
                                   'firstPreparation': 'first-preparation', 'restorationHelper': 'helper'}

    def qualifications(self):
        self.links['sourceQualifications'] = {}
        for n, count, path, modules in (
            ('execution', 20, '.github/workflows/sol-v11-execution.yml',
             {'first_task_v11.py': V.FIRST_TASK_SOURCE_SHA, 'owner_reply_v11.py': V.OWNER_REPLY_SOURCE_SHA}),
            ('postHold', 22, '.github/workflows/sol-v11-post-hold.yml',
             {'task_continuation_v11.py': V.CONTINUATION_SOURCE_SHA, 'observe-task-continuation-v11.py': V.COMPLETION_OBSERVER_SHA})):
            members = [{'path': name, 'bytes': 1, 'sha256': digest} for name, digest in modules.items()]
            self.add(n + '-manifest', {'files': members})
            self.add(n + '-roster', {'files': members, 'manifestSHA256': self.hash(n + '-manifest'), 'commit': 'f' * 40, 'runID': 11, 'attempt': 1})
            self.add(n + '-outcomes', {'sourceRoster': 'success', 'guards': 'success', 'sourceCommit': 'f' * 40,
                                      'runID': 11, 'attempt': 1, 'branch': 'sol-v11-operators'})
            self.add(n + '-run', {'id': 11, 'run_attempt': 1, 'head_sha': 'f' * 40, 'head_branch': 'sol-v11-operators',
                                 'status': 'completed', 'conclusion': 'success', 'path': path,
                                 'repository': {'full_name': 'gustavomhss/hugr-orchestra'}})
            self.add(n + '-jobs', {'jobs': [{'id': 12, 'run_id': 11, 'run_attempt': 1, 'head_sha': 'f' * 40,
                                            'status': 'completed', 'conclusion': 'success', 'labels': ['ubuntu-24.04']}]})
            self.add(n + '-log', ('SYNTHETIC TEST LOG\nRan ' + str(count) + ' tests in 0.1s\n\nOK\n').encode())
            self.links['sourceQualifications'][n] = {k: n + '-' + k for k in ('manifest', 'roster', 'outcomes', 'run', 'jobs', 'log')}
            self.links['sourceQualifications'][n]['jobID'] = 12

    def candidate_merge(self):
        hold = self.completion['hold']
        identity = {'host': self.host4, 'sessionID': V.SESSION, 'projectID': V.PROJECT, 'holdEventID': hold['id'],
                    'holdChallenge': hold['data']['challenge'], 'validationRecordID': self.valid_id}
        self.blobs = {V.UNIT: 'e' * 40, V.HELPER: V.HELPER_BLOB, V.FROZEN_TEST: V.TEST_BLOB}
        files = [{'path': path, 'blob': self.blobs[path], 'sha256': V.TEST_SHA if path == V.FROZEN_TEST else 'a' * 64}
                 for path in V.FILES]
        att = {'schema': 'sol-candidate-diagnostic-attestation-v1', **identity, 'status': 'PASS',
               'diagnostic': {'returnCode': 0}, 'parent': V.BASE, 'baseSHA': V.BASE, 'tree': self.tree,
               'resultTree': self.tree, 'commit': self.candidate, 'files': files}
        self.add('attestation', att)
        self.add('publication', {'schema': 'sol-candidate-c-publication-v1', **identity, 'installed': True,
                                'attestation': att, 'envelopeSHA256': self.completion['cEnvelopeSHA256'],
                                'hostedGates': {'status': 'PASS'}, 'official': {'status': 'PASS', 'attestationCommit': self.candidate}})
        self.add('pr', {'state': 'closed', 'merged': True, 'base': {'ref': 'dev', 'repo': {'full_name': 'gustavomhss/hugr-orchestra'}},
                        'head': {'sha': 'd' * 40}, 'number': 1, 'merge_commit_sha': self.landed})
        self.add('merge', {'merged': True, 'sha': self.landed})
        self.add('landed-commit', {'sha': self.landed, 'tree': {'sha': 'd' * 40}})
        for name, tree_id in (('candidate-tree', self.tree), ('landed-tree', 'd' * 40)):
            self.add(name, {'sha': tree_id, 'truncated': False,
                            'tree': [{'path': path, 'type': 'blob', 'sha': blob} for path, blob in self.blobs.items()]})
        self.add('pr-files', [{'filename': p, 'status': 'modified'} for p in (V.UNIT, V.FROZEN_TEST)])
        self.links['candidate'] = {'attestation': 'attestation', 'publication': 'publication'}
        self.links['integration'] = {'pullRequest': 'pr', 'mergeResponse': 'merge', 'landedCommit': 'landed-commit',
                                    'candidateTree': 'candidate-tree', 'landedTree': 'landed-tree', 'pullRequestFiles': 'pr-files',
                                    'authorityEvidenceRefs': ['owner'], 'checksEvidenceRefs': ['publication']}

    def atlas(self):
        coverage = {'state': 'complete', 'scope': 'verified-own-unit', 'graphCoverage': 'COMPLETE', 'freshness': 'FRESH',
                    'currentBlobsChecked': True, 'truncated': False}
        receipt = {'projectID': V.PROJECT, 'unit': V.UNIT, 'sourceIdentity': 'a' * 64, 'receiptHash': 'b' * 64,
                   'contentHash': 'c' * 64, 'coverage': coverage}
        body = dict(receipt, sourceRevision=self.landed,
                    receipt={'sourceRevision': self.landed, 'unit': V.UNIT, 'graphCoverage': 'COMPLETE',
                             'contentHash': 'c' * 64, 'sourceBlobs': self.blobs})
        shared = {'sessionID': 'synthetic-atlas-consumer', 'assistantMessageID': 'synthetic-atlas-message', 'callID': 'synthetic-atlas-call'}
        called = event('synthetic-atlas-called', 1, 'session.next.tool.called.1', dict(shared, tool='atlas_context', input={'action': 'unit', 'unit': V.UNIT}))
        success = event('synthetic-atlas-success', 2, 'session.next.tool.success.1',
                        dict(shared, structured={'title': 'SYNTHETIC ATLAS RESULT', 'output': json.dumps(body), 'atlasContext': receipt}))
        terminal = event('synthetic-atlas-terminal', 3, 'session.next.step.ended.2', dict(shared, finish='stop'))
        self.add('atlas-events', [called, success, terminal]); self.add('atlas-wrapper', {'body': body, 'receipt': receipt})
        self.add('atlas-stdout', {'status': 'PASS', 'unit': V.UNIT, 'sourceIdentity': 'a' * 64, 'sourceRevision': self.landed,
                                  'sourceBlob': self.blobs[V.UNIT], 'helperBlob': self.blobs[V.HELPER], 'receiptHash': 'b' * 64})
        self.add('atlas-invocation', {'schema': 'sol-atlas-verifier-invocation-r12', 'kind': 'operator-observation',
            'executionHost': self.host, 'runtimeRevision': V.RUNTIME, 'producerRevision': V.PRODUCER,
            'consumerRevision': self.landed, 'consumerSessionID': shared['sessionID'],
            'argv': ['bun', '/synthetic-producer/verify-sol-atlas-landing.ts', V.PROJECT, self.candidate, self.landed, V.BASE_BLOB],
            'returnCode': 0, 'stdinSHA256': self.hash('atlas-wrapper'), 'stdoutSHA256': self.hash('atlas-stdout'),
            'scriptSHA256': V.VERIFIER_SHA, 'closureSHA256': V.CLOSURE_SHA, 'cwd': '/synthetic-atlas-consumer'})
        self.add('atlas-session', {'data': {'id': shared['sessionID'], 'projectID': V.PROJECT, 'agent': 'maestro',
                                           'location': {'directory': '/synthetic-atlas-consumer'}}})
        self.links['atlas'] = {'events': 'atlas-events', 'calledEventID': called['id'], 'successEventID': success['id'],
                              'terminalEventID': terminal['id'], 'wrapper': 'atlas-wrapper', 'invocation': 'atlas-invocation',
                              'sessionResponse': 'atlas-session', 'verifierStdout': 'atlas-stdout'}

    def history(self):
        old = {'schema_version': '1.0.0', 'record_type': 'actual-execution-return', 'native_stages': [], 'failures_and_holds': [],
               'policy_binding': {'rule': 'SYNTHETIC POLICY RULE', 'unbound_requirements': ['synthetic unmet requirement']},
               'sol': {'source_access': 'NOT_ESTABLISHED'}, 'team': {'named_people_verified': False, 'capacity_verified': False},
               'capacity': {'status': 'NOT_MEASURED'}}
        self.add('original', old); self.add('previous', old); self.add('v9-failure', {'syntheticStatus': 'FAIL'})
        self.add('v9-log', b'SYNTHETIC HISTORICAL FAILURE LOG'); self.add('transport-failure', {'syntheticTechnicalFailure': True})
        self.links['history'] = {'originalReturn': 'original', 'previousReturn': 'previous', 'v9DiagnosticFailure': 'v9-failure',
                                'v9DiagnosticLog': 'v9-log', 'transportFailureEvidenceRefs': ['transport-failure'], 'additionalEvidenceRefs': []}

    def audit(self):
        stage = next(s for s in self.index['native_stages'] if s['stage'] == 'independent_evidence_review')
        stage['evidence_refs'] = ['audit']
        self.index['evidence'] = self.rows
        projection = V.audit_projection(self.index, 'audit')
        fields = {'reviewer_identity': 'synthetic-independent-reviewer', 'independent_of_author': True,
                  'context_start': 'SYNTHETIC clean context', 'result': 'PASS', 'findings': [], 'resolved_findings': [], 'evidence_refs': ['audit']}
        row = {'id': 'audit', 'kind': 'synthetic-test-fixture', 'relative_path_or_durable_url': 'audit.json',
               'observed_at': 'synthetic-time', 'source_revision': 'synthetic-source',
               'scope': 'SYNTHETIC; not native evidence', 'redaction_note': 'No private facts or credentials'}
        audit = {'schema': 'sol-independent-return-audit-v11', **fields, 'projectionSHA256': projection,
                 'executionHost': self.host, 'runtimeRevision': V.RUNTIME, 'unresolved_blocking_findings': [],
                 'reviewedEvidenceRefs': [r['id'] for r in self.rows],
                 'reviewedHistoryRefs': ['original', 'previous', 'v9-failure', 'v9-log', 'transport-failure'],
                 'auditEvidenceRecord': row,
                 'stageAssessments': [{'stage': s['stage'], 'indexStage': copy.deepcopy(s), 'assessment': 'SYNTHETIC assessment'}
                                      for s in self.index['native_stages']],
                 'scopeReconciliation': [{'field': name, 'previousReturnEvidence': 'previous',
                     'previousValueSHA256': V.sha(V.canonical(self.values['previous'][name])),
                     'currentValueSHA256': V.sha(V.canonical(self.index[name])), 'assessment': 'SYNTHETIC preserved scope limit',
                     'evidence_refs': ['previous'], 'promotesUnestablishedClaims': False}
                    for name in ('policy_binding', 'sol', 'team', 'capacity', 'failures_and_holds')],
                 'unboundRequirementDispositions': []}
        self.add('audit', audit); self.index['evidence'] = self.rows; self.index['final_review'] = fields

    def oracles(self):
        return patch.multiple(V, ORIGINAL_SHA=self.hash('original'), BINDING_SHA=self.binding_sha,
                              V9_FAILURE_SHA=self.hash('v9-failure'), V9_LOG_SHA=self.hash('v9-log'),
                              INTENT_SHA=self.intent_sha, INTENT_BYTES=len(self.prompt.encode()), INTENT_HASH=self.intent_hash)

    def validate(self, projection=False):
        with self.oracles():
            return V.validate(self.root, raw(self.index), 'links', self.contract, self.host,
                self.hash('mapping'), self.hash('helper'), self.hash('previous'),
                self.hash('execution-manifest'), self.hash('postHold-manifest'), V.PACKER_SHA, projection)


class ReturnTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.fixture = Fixture(Path(self.temp.name))

    def test_complete_synthetic_chain_without_fabricating_native_authority(self):
        result = self.fixture.validate()
        self.assertEqual(result['validation'], 'PASS')
        self.assertEqual((result['topLevelKeys'], result['nativeStages']), (24, 20))
        self.assertFalse(result['nativeQualificationCreated'])
        self.assertFalse(result['independentAuditCreated'])
        self.assertFalse(result['zipCreated'])
        self.assertEqual(result['currentAuthority']['authorizationID'], self.fixture.grant_id)

    def test_contract_rejects_extra_preparation_key_or_missing_stage(self):
        for mutate in (lambda i: i.update(preparation={}), lambda i: i['native_stages'].pop()):
            index = copy.deepcopy(self.fixture.index); mutate(index)
            with self.assertRaises(V.InvalidReturn):
                V.contract_shape(index, self.fixture.contract)

    def test_separate_completion_matches_and_old_bridge_injection_is_rejected(self):
        f = self.fixture
        got = V.check_completion(f.observation, f.completion, f.host)
        self.assertNotIn('completionRecord', f.observation)
        self.assertEqual(got, f.completion)
        changed = copy.deepcopy(f.observation); changed['r11Transport'] = {'historical': True}
        with self.assertRaises(V.InvalidReturn):
            V.check_completion(changed, f.completion, f.host)

    def test_completion_does_not_accept_failed_control_or_new_worker_turn(self):
        for mutate in (lambda o: o['terminalControls'][2].update(verdict='fail'),
                       lambda o: o['newWorkerTurns'].append({'id': 'synthetic-new-turn'}),
                       lambda o: o.update(retryBudget=1)):
            changed = copy.deepcopy(self.fixture.observation); mutate(changed)
            complete = V.projected_completion(changed)
            with self.assertRaises(V.InvalidReturn):
                V.check_completion(changed, complete, self.fixture.host)

    def test_v11_core_events_need_no_data_id_or_h3_raw_data_hash(self):
        f = self.fixture
        self.assertNotIn('rawDataSHA256', f.observation['immutableNativeRecords']['authorization'])
        self.assertNotIn('id', f.observation['immutableNativeRecords']['authorization']['data'])
        with f.oracles():
            value = V.check_v11_authority(f.links, f.evidence(), f.observation, f.completion, f.host)
        self.assertEqual(value['taskID'], f.task_id)

    def test_continuation_only_adds_logical_task_id_and_preserves_native_description(self):
        f = self.fixture
        for mutate in (lambda t: t.update(task_id=f.child), lambda t: t.update(description='Rewritten label'),
                       lambda t: t.update(model='forbidden-override')):
            completion = copy.deepcopy(f.completion); mutate(completion['taskCall']['data']['input'])
            with f.oracles(), self.assertRaises(V.InvalidReturn):
                V.check_v11_authority(f.links, f.evidence(), f.observation, completion, f.host)

    def test_owner_preparation_cannot_point_to_another_state_or_grant(self):
        f = self.fixture
        owner = copy.deepcopy(f.owner); owner['state']['contextHash'] = '0' * 64
        f.add('owner', owner)
        with f.oracles(), self.assertRaises(V.InvalidReturn):
            V.check_v11_authority(f.links, f.evidence(), f.observation, f.completion, f.host)

    def test_first_dispatch_pin_drift_is_rejected(self):
        f = self.fixture; dispatch = copy.deepcopy(f.dispatch); dispatch['evidence'][0]['rawDataSHA256'] = '0' * 64
        f.add('dispatch', dispatch)
        with f.oracles(), self.assertRaises(V.InvalidReturn):
            V.check_v11_authority(f.links, f.evidence(), f.observation, f.completion, f.host)

    def test_current_qualification_rejects_old_commit_failure_and_wrong_test_count(self):
        f = self.fixture
        for identity, changed in (('execution-outcomes', dict(f.values['execution-outcomes'], sourceCommit='0' * 40)),
                                  ('execution-run', dict(f.values['execution-run'], conclusion='failure')),
                                  ('execution-log', b'SYNTHETIC\nRan 19 tests in 0.1s\n\nOK\n')):
            original = copy.deepcopy(f.values[identity]); f.add(identity, changed)
            with self.assertRaises(V.InvalidReturn):
                V.check_source_qualifications(f.links, f.evidence(), f.hash('execution-manifest'), f.hash('postHold-manifest'))
            f.add(identity, original)

    def test_candidate_is_attested_commit_and_landing_is_actual_merge_sha(self):
        f = self.fixture
        for key, wrong in (('candidate_sha', f.tree), ('integration_sha', 'f' * 40)):
            index = copy.deepcopy(f.index); index['source'][key] = wrong
            with self.assertRaises(V.InvalidReturn):
                V.check_candidate_and_merge(index, f.links, f.evidence(), f.completion, f.host)

    def test_landing_cannot_change_helper_or_frozen_test_blob(self):
        f = self.fixture; tree = copy.deepcopy(f.values['landed-tree']); tree['tree'][1]['sha'] = '0' * 40
        f.add('landed-tree', tree)
        with self.assertRaises(V.InvalidReturn):
            V.check_candidate_and_merge(f.index, f.links, f.evidence(), f.completion, f.host)

    def test_atlas_uses_structured_result_and_success_needs_no_call_name(self):
        f = self.fixture
        success = f.values['atlas-events'][1]
        self.assertNotIn('tool', success['data'])
        self.assertNotIn('input', success['data'])
        self.assertEqual(V.atlas_wrapper(success), f.values['atlas-wrapper'])
        V.check_atlas(f.links, f.evidence(), f.host, f.candidate, f.landed, f.blobs)
        changed = copy.deepcopy(success); changed['data']['result'] = changed['data'].pop('structured')
        with self.assertRaises(V.InvalidReturn):
            V.atlas_wrapper(changed)

    def test_atlas_receipt_stale_coverage_or_mismatched_call_is_rejected(self):
        f = self.fixture
        for mutate in (lambda e: e[1]['data'].update(callID='unrelated'),
                       lambda e: e[1]['data']['structured']['atlasContext']['coverage'].update(freshness='STALE')):
            events = copy.deepcopy(f.values['atlas-events']); mutate(events); f.add('atlas-events', events)
            with self.assertRaises(V.InvalidReturn):
                V.check_atlas(f.links, f.evidence(), f.host, f.candidate, f.landed, f.blobs)
            f.atlas()

    def test_atlas_fixture_output_does_not_invent_additional_native_fields(self):
        f = self.fixture; output = dict(f.values['atlas-stdout'], sessionID='invented')
        f.add('atlas-stdout', output)
        inv = dict(f.values['atlas-invocation'], stdoutSHA256=f.hash('atlas-stdout')); f.add('atlas-invocation', inv)
        with self.assertRaises(V.InvalidReturn):
            V.check_atlas(f.links, f.evidence(), f.host, f.candidate, f.landed, f.blobs)

    def test_audit_projection_has_no_finalization_cycle_and_detects_other_changes(self):
        f = self.fixture; completed = V.audit_projection(f.index, 'audit'); draft = copy.deepcopy(f.index)
        draft['overall_status'] = 'PARTIAL'; draft['final_review'] = None
        draft['evidence'] = [r for r in draft['evidence'] if r['id'] != 'audit']
        next(s for s in draft['native_stages'] if s['stage'] == 'independent_evidence_review').update(state='UNRUN', evidence_refs=[])
        self.assertEqual(V.audit_projection(draft, 'audit'), completed)
        draft['capacity']['status'] = 'ANOTHER CLAIM'
        self.assertNotEqual(V.audit_projection(draft, 'audit'), completed)

    def test_unbound_requirement_cannot_disappear_without_audited_disposition(self):
        f = self.fixture; index = copy.deepcopy(f.index); index['policy_binding']['unbound_requirements'] = []
        audit = copy.deepcopy(f.values['audit'])
        item = next(r for r in audit['scopeReconciliation'] if r['field'] == 'policy_binding')
        item['currentValueSHA256'] = V.sha(V.canonical(index['policy_binding']))
        with self.assertRaises(V.InvalidReturn):
            V.check_scope_reconciliation(index, f.links, f.evidence(), audit)
        audit['unboundRequirementDispositions'] = [{'requirement': 'synthetic unmet requirement',
                                                   'assessment': 'SYNTHETIC explicit applicable-evidence review',
                                                   'evidence_refs': ['observation']}]
        V.check_scope_reconciliation(index, f.links, f.evidence(), audit)

    def test_legitimate_scope_metadata_changes_need_assessment_not_byte_identity(self):
        f = self.fixture; index = copy.deepcopy(f.index); index['team']['note'] = 'Corrected documentary note; still unverified'
        audit = copy.deepcopy(f.values['audit']); item = next(r for r in audit['scopeReconciliation'] if r['field'] == 'team')
        item['currentValueSHA256'] = V.sha(V.canonical(index['team']))
        V.check_scope_reconciliation(index, f.links, f.evidence(), audit)

    def test_evidence_rejects_missing_url_snapshot_or_local_digest_drift(self):
        rows = copy.deepcopy(self.fixture.rows)
        rows[0]['relative_path_or_durable_url'] = 'https://example.invalid/synthetic-missing'
        rows[0]['sha256'] = '0' * 64
        with self.assertRaises(V.InvalidReturn):
            V.Evidence(self.fixture.root, rows, self.fixture.contract['evidenceRecordFields'])
        rows[0]['relative_path_or_durable_url'] = 'state.json'
        with self.assertRaises(V.InvalidReturn):
            V.Evidence(self.fixture.root, rows, self.fixture.contract['evidenceRecordFields'])

    def test_preserved_historical_failure_is_not_silently_replaced(self):
        f = self.fixture
        with f.oracles():
            f.add('v9-failure', {'syntheticStatus': 'PASS'})
            with self.assertRaises(V.InvalidReturn):
                V.check_history(f.links, f.evidence(), f.hash('previous'))

    def test_packer_pin_rejects_replacement_without_executing_packer(self):
        f = self.fixture
        with f.oracles(), self.assertRaises(V.InvalidReturn):
            V.validate(f.root, raw(f.index), 'links', f.contract, f.host, f.hash('mapping'), f.hash('helper'), f.hash('previous'),
                       f.hash('execution-manifest'), f.hash('postHold-manifest'), '0' * 64)


if __name__ == '__main__':
    unittest.main(verbosity=2)
