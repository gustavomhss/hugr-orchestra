"""Synthetic IDs and evidence only. No host, API, credential, process or product mutation."""
import copy
import json
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

import round_contract_r14 as c
import round_prepare_r14 as p

HOST = {'runID': 99001, 'jobID': 99002, 'attempt': 1, 'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}
MANIFEST = '7' * 64
PINS = dict(bindingSHA256='1' * 64, transportMapSHA256='2' * 64,
            restorationReadbackSHA256='3' * 64, coldGateSHA256='4' * 64)

def event(seq, kind, data, identity=None):
    return {'id': identity or 'evt_fixture_' + str(seq), 'seq': seq, 'type': kind, 'data': data}

def observation(prepared, events):
    return {'schema': 'sol-native-c2-round-observation-r14', 'phase': prepared['phase'],
            'executionHost': HOST, 'sourceManifestSHA256': MANIFEST,
            'preparationSHA256': c.sha(c.encoded(prepared)), 'parentHead': events[-1]['seq'],
            'events': events, 'active': {}, 'pendingInputs': 0}

class Fixture:
    def __init__(self, modules, qualifier):
        self.modules = dict(modules); self.qualifier = qualifier
        self.raws = {
            'originalCard': b'## Definition of Done\nSynthetic retained card.\n## Success Criteria\nSix unchanged historical checks.\n',
            'originalIntent': b'Synthetic same worker intent.\n', 'frozenN': b'Synthetic frozen N.\n',
            'ownerScope': b'{"fixtureOwnerScope":true}\n'}
        old = {'sessionID': c.SID, 'projectID': c.PROJECT, 'runtimeRevision': c.RUNTIME,
               'hostRun': 46870857460, 'hostJob': 143434617692, 'hostAttempt': 2,
               'planRevisionID': c.HISTORICAL_PLAN, 'contextRecordID': c.HISTORICAL_CONTEXT,
               'intentSHA256': c.sha(self.raws['originalIntent']),
               'workCardHash': c.sha(self.raws['originalCard']), 'frozenTestSHA256': c.sha(self.raws['frozenN']),
               'c6ReadbackSHA256': 'd' * 64, 'sourceWorkCardHash': 'e' * 64,
               'goal': {'value': 'Synthetic unchanged goal', 'source': 'upstream'}, 'assumptions': [],
               'admissionMessageID': 'msg_fixture'}
        self.raws['originalState'] = c.encoded(old)
        plan = {'admissionMessageID': 'msg_fixture', 'methodVersion': 'sol-recovery-20261202-v11',
                'goal': old['goal'], 'acceptance': [{'value': 'Same requirement', 'source': 'upstream'}],
                'scope': [{'value': 'TUI error reporting', 'source': 'orientation'}],
                'units': ['fixture-unit-' + str(i) for i in range(14)],
                'constraints': [{'value': 'Preserved constraint ' + str(i), 'source': 'maestro'} for i in range(14)],
                'reviewRequirement': {'value': 'Independent review', 'source': 'stakeholder'}, 'assumptions': [], 'risks': [],
                'upstream': {'parentMessageID': 'msg_upstream', 'parentCallID': 'call_upstream',
                             'authorSessionID': 'ses_upstream', 'authorMessageID': 'msg_author', 'logicalTaskID': 'tsk_upstream'},
                'workflow': {'documentID': '894f3fb3-d039-4286-95b0-bc612a133ea1',
                             'parameters': {'parameter' + str(i): 'value' + str(i) for i in range(6)},
                             'writePaths': ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts']}}
        self.raws['originalPlan'] = c.encoded(plan)
        self.raws['fixFirst'] = c.encoded(event(7587, 'maestro.review.received.2', {
            'verdict': 'FIX_FIRST', 'validationRecordID': c.HISTORICAL_VALID, 'workCardHash': old['workCardHash'],
            'sessionID': c.SID, 'findings': [{'id': 'C2', 'severity': 'P1'}, {'id': 'C4', 'severity': 'P2'}]}, c.FIX_FIRST_ID))
        self.c2 = {'sourceManifestSHA256': 'b' * 64, 'sourceCommit': 'c' * 40, 'runID': 88001,
                   'jobID': 88002, 'attempt': 1, 'testsRun': 12, 'kind': 'source-qualification-only',
                   'entrypoint': 'candidate_gate_r14.py', 'workflow': c.C2_WORKFLOW,
                   'qualificationDescriptorSHA256': 'd' * 64, 'qualifiedDescriptor': {'fixture': True},
                   'rawEvidence': {'log': 'e' * 64}}
        self.c2_bundle = {'files': {}, 'evidence': {}, 'jobID': 88002,
                          'qualificationDescriptor': c.asset(b'{"fixture":true}\n')}
        native = SimpleNamespace(
            check_source_state=lambda *raw: copy.deepcopy(old),
            check_three_provenances=lambda host, state: {'fixture': True})
        self.modules['native_recovery_contract_r13'] = native
        self.patches = [
            mock.patch.object(c, 'FIXED_ASSETS', {name: c.sha(raw) for name, raw in self.raws.items()}),
            mock.patch.object(c, 'INTENT_SHA', c.sha(self.raws['originalIntent'])),
            mock.patch.object(c, 'C2_MANIFEST', self.c2['sourceManifestSHA256']),
            mock.patch.object(c, 'TASK_INTENT', c.sha(b'backend\0' + self.raws['originalIntent'] + b'\0')),
            mock.patch.object(c, 'qualification', return_value=copy.deepcopy(self.c2))]
        for patch in self.patches:
            patch.start()
        self.plan = c.prepare_plan(self.raws, self.c2_bundle, HOST, PINS, MANIFEST, native, qualifier)
        self.plan_observation = self.make_plan_observation()
        self.c6 = self.make_c6()
        self.validation = p.prepare_validation(c.encoded(self.plan), c.encoded(self.plan_observation),
                                               c.encoded(self.c6), MANIFEST, self.modules, qualifier)
        self.validation_observation = self.make_validation_observation()
        self.review = p.prepare_review(c.encoded(self.validation), c.encoded(self.validation_observation),
                                      MANIFEST, self.modules, qualifier)
        self.review_observation = self.make_review_observation()

    def close(self):
        for patch in reversed(self.patches):
            patch.stop()

    def make_plan_observation(self):
        value = self.plan['input']; pid = 'evt_maestro_plan_revision_' + '1' * 64; cid = 'evt_maestro_context_' + '2' * 64
        data = {key: copy.deepcopy(value[key]) for key in (
            'admissionMessageID', 'methodVersion', 'goal', 'acceptance', 'scope', 'constraints',
            'reviewRequirement', 'assumptions', 'risks')}
        data.update(id=pid, sessionID=c.SID, revisionHash='1' * 64, grounding={'units': value['units']},
                    upstreamAttribution=dict(value['upstream'], schema='maestro-upstream-attribution-v1',
                        projectID=c.PROJECT, memberID='archie', profile='upstream', parentSessionID=c.SID),
                    workflowBinding={'publication': {'projectID': c.PROJECT,
                        'documentID': value['workflow']['documentID'], 'activeVersionID': 'ccb17349-52dd-41a1-ab0b-a87e673b80c4'},
                        'parameters': value['workflow']['parameters'], 'writePaths': value['workflow']['writePaths']})
        return observation(self.plan, [
            event(7597, 'session.next.tool.called.1', {'tool': 'maestro_workflows', 'callID': 'call_catalog',
                  'input': {'workflow': value['workflow']['documentID']}}),
            event(7598, 'session.next.tool.success.1', {'callID': 'call_catalog'}),
            event(7599, 'session.next.tool.called.1', {'tool': 'maestro_record_plan_revision', 'callID': 'call_plan', 'input': value}),
            event(7600, 'maestro.plan_revision.recorded.3', data, pid),
            event(7601, 'maestro.context.recorded.2', {'id': cid, 'sessionID': c.SID, 'projectID': c.PROJECT,
                  'planRevisionID': pid, 'planRevisionHash': '1' * 64, 'status': 'CURRENT', 'mode': 'GROUNDED',
                  'headSHA': c.HEAD, 'directory': c.CASE, 'contextHash': '2' * 64}, cid),
            event(7602, 'session.next.step.ended.2', {'finish': 'stop'})])

    def make_c6(self):
        m = self.modules['c6_evidence_v5']; r = self.modules['c6_readable_v11']
        b = c.bind_plan(self.plan, self.plan_observation)
        identity = {key: b[key] for key in ('planRevisionID', 'sessionID', 'projectID')}
        catalog = dict(identity, result='PASS', planID=b['planRevisionID'], caseHead=c.HEAD, caseTree=c.TREE,
                       afterSeq=c.BASELINE, callEventID=b['catalogCallEventID'],
                       call={'seq': 7597}, success={'seq': 7598}, plan={'seq': 7600})
        controls = {'planID': b['planRevisionID'], 'sessionID': c.SID, 'caseHead': c.HEAD, 'caseTree': c.TREE,
                    'changedCallEvent': {'afterSeq': c.BASELINE, 'callEventID': 'evt_different',
                                         'result': 'REJECTED_AT_PINNED_CATALOG_WINDOW'},
                    'changedAfterSeq': {'afterSeq': 7597, 'callEventID': b['catalogCallEventID'],
                                        'result': 'REJECTED_AT_PINNED_CATALOG_WINDOW'},
                    'restored': {'result': 'PASS', 'afterSeq': c.BASELINE, 'callEventID': b['catalogCallEventID']}}
        raw = c.encoded({'result': 'PASS', 'nativePlanCompared': b['planRevisionID'], 'nativeSessionCompared': c.SID,
                         'manifestControl': {'runtimeHead': c.RUNTIME, 'current': {'head': c.HEAD, 'tree': c.TREE},
                           'actions': {'run': HOST['runID'], 'job': HOST['jobID'], 'attempt': HOST['attempt']},
                           **{field: digest for field, digest in m.SOURCE_PINS.values()}},
                         'nativeCatalogDiscovery': catalog, 'nativeCatalogPinControls': controls,
                         'negativeControls': m.NEGATIVES})
        attempt_raw = c.encoded({'schema': 'sol-native-c2-round-c6-attempt-r14', 'sourceManifestSHA256': MANIFEST,
                                'wrapperSHA256': c.C6_WRAPPER_SHA256, 'state': 'passed', 'returnCode': 0, **{k: HOST[k] for k in ('runID', 'jobID', 'attempt')},
                                'planRevisionID': b['planRevisionID'], 'catalogAfterSeq': c.BASELINE,
                                'catalogCallEventID': b['catalogCallEventID']})
        dest = c.ROOT + '/data/orchestra/tool-output'; prefix = 'sol-fixture-current-c6'
        def row(name, raw=None, digest=None):
            return {'file': name, 'path': dest + '/' + name, 'sha256': digest or c.sha(raw),
                    'bytes': len(raw) if raw is not None else 123, 'mode': '0400', 'regular': True}
        files = [row(prefix + '.readback.json', raw), row(prefix + '.attempt.json', attempt_raw)]
        files.extend(row(prefix + '.' + name, digest=digest) for name, (_, digest) in m.SOURCE_PINS.items())
        manifest = {'schema': 'sol-c6-evidence-stage-v1', 'kind': 'operator-documentary-copy',
            **{key: b[key] for key in ('runtimeRevision', 'hostRun', 'hostJob', 'hostAttempt', 'sessionID', 'projectID',
                                     'planRevisionID', 'contextRecordID', 'catalogAfterSeq', 'catalogCallEventID')},
            'caseHead': c.HEAD, 'caseTree': c.TREE, 'readbackSHA256': c.sha(raw), 'readbackPath': files[0]['path'],
            'parentHeadBeforeValidation': 7602, 'reviewerReadableOutputDirectory': dest, 'files': files,
            'requiredControlEvidence': m.control_map(json.loads(raw)), 'restoredCatalogPair': controls['restored'],
            'profileAccess': {'allFilesReadAllowed': True, 'allFilesExternalDirectoryAllowed': True},
            'nativeEventsCreated': False, 'permissionChanges': False}
        stage = {'manifest': manifest, 'manifestFile': row(prefix + '.manifest.json', m.encoded(manifest))}
        derivative_files = [dict(row(prefix + suffix, data), kind=kind, nlink=1)
                            for suffix, data, kind in zip(('.readable.json', '.fields.txt'), r.derive(raw),
                                                         ('json-structure', 'field-transcript'))]
        readable = {'schema': 'sol-current-c6-readable-stage-v1', 'installed': True,
                    **{key: b[key] for key in r.IDENTITY}, 'sourceSHA256': c.sha(raw), 'sourcePath': files[0]['path'],
                    'files': derivative_files, 'nativeEventsCreated': False, 'testsExecuted': False, 'originalsModified': False}
        readable_raw = r.encoded(readable)
        b.update(c6ReadbackSHA256=c.sha(raw), c6ReviewerReadbackPath=files[0]['path'],
                 c6StageManifestPath=stage['manifestFile']['path'], c6StageManifestSHA256=stage['manifestFile']['sha256'],
                 c6ReadableStageReadbackSHA256=c.sha(readable_raw), c6ReadableJSONPath=derivative_files[0]['path'],
                 c6ReadableFieldsPath=derivative_files[1]['path'])
        return {'schema': 'sol-native-c2-round-c6-r14', 'executionHost': HOST, 'sourceManifestSHA256': MANIFEST,
            'planPreparationSHA256': c.sha(c.encoded(self.plan)), 'planObservationSHA256': c.sha(c.encoded(self.plan_observation)),
            'parentHead': 7602, 'bindings': b, 'readback': c.asset(raw), 'attempt': c.asset(attempt_raw),
            'stage': c.asset(m.encoded(stage)), 'readable': c.asset(readable_raw), 'nativeInputSubmitted': False,
            'c2Delivery': {'schema': 'sol-c2-reviewer-delivery-r14', 'sourceManifestSHA256': self.c2['sourceManifestSHA256'],
                          'qualification': self.c2, 'originalFixFirstSHA256': c.FIXED_ASSETS['fixFirst'],
                          'files': [dict(row(name, raw), nlink=1, ownerUID=1001) for name, raw in c.c2_materials(self.plan).items()],
                          'permissionChanges': False, 'nativeEventsCreated': False}}

    def make_validation_observation(self):
        state = self.validation['state']; vid = 'evt_maestro_validation_' + '4' * 64
        data = {key: state[key] for key in ('planRevisionID', 'contextRecordID', 'contextHash', 'workCardID', 'workCardHash')}
        data.update(id=vid, outcome='VALID', sessionID=c.SID, workCard=self.validation['input']['workCard'],
                    checks=self.validation['input']['checks'], reviewBaseSHA=c.BASE, reviewPolicyHash='5' * 64)
        bindings = {'validationRecordID': vid, 'validationHash': '6' * 64, 'policyHash': '5' * 64,
                    'workCardHash': state['workCardHash'], 'reviewBaseSHA': c.BASE}
        text = 'VALID: ' + vid + '\n\nBindings: ' + json.dumps(bindings, separators=(',', ':'))
        return observation(self.validation, [
            event(7603, 'session.next.tool.called.1', {'tool': 'maestro_record_validation',
                  'callID': 'call_valid', 'input': self.validation['input']}),
            event(7604, 'maestro.validation.recorded.3', data, vid),
            event(7605, 'session.next.tool.success.1', {'callID': 'call_valid', 'structured': {'value': text},
                  'content': [{'type': 'text', 'text': text}]}),
            event(7606, 'session.next.step.ended.2', {'finish': 'stop'})])

    def make_review_observation(self):
        state = self.review['state']; rid = 'evt_maestro_review_' + '8' * 64
        return observation(self.review, [
            event(7607, 'session.next.tool.called.1', {'tool': 'maestro_request_review',
                  'callID': 'call_review', 'input': self.review['input']}),
            event(7608, 'maestro.review.received.2', {'sessionID': c.SID, 'validationRecordID': self.review['input']['validationRecordID'],
                  'stage': 'plan', 'verdict': 'APPROVE', 'reviewMethodVersion': 'review-v2/plan/standard',
                  'workCardHash': state['workCardHash'], 'hostedChecksDigest': c.HOSTED_DIGEST,
                  'artifact': {'workCardHash': state['workCardHash'], 'headSHA': c.HEAD, 'baseSHA': c.BASE}}, rid),
            event(7609, 'session.next.step.ended.2', {'finish': 'stop'})])
