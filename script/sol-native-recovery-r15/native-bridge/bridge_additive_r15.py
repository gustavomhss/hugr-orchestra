"""Retain the exact failed round and validate additive C2 on the same executor."""
import json
import os
from pathlib import Path

import bridge_common_r15 as b

SCHEMA = 'sol-native-r15-additive-validation-evidence-v1'
CARD = 'sol-native-scope-recovery-r15-c2-additive'
SUCCESSOR_CARD = 'sol-native-scope-recovery-r15-c2-7756-restart'
SUCCESSOR_SCHEMA = 'sol-native-r15-rehost-additive-evidence-v1'
CLOSED_AUTHORITY = {'bytes': 72497654, 'sha256': '6d2f82f246e91e502ff5432d10a8e07152b5c794180f947ea3ae54afaaa5de02'}
CLOSED_VALIDATION = 'evt_maestro_validation_e73b8ca80fd5845de0f95a5e365dd7365bc6bf2f4e787532922373960e5752d8'
CLOSED_APPROVE = 'evt_maestro_review_d41f0f8199ef30fd4e6dbe864158cd12cb4d690bbfbe4a90616fcf684d7b124b'
ORIGINAL_REFUSAL_DATA_SHA256 = 'bc9582a03680502d11caaebfceb845d37d9bc5ee2ca62973929a946429590006'
HEAD = 7799
VALIDATION_SEQUENCE = 7768
VALIDATION_ID = 'evt_maestro_validation_3148b3cee3518b88f4600ef8ab1cddae75b5e4845068fa74e7418dfa2586cf1c'
HOST = b.HISTORICAL_EXECUTION_HOST
WORKFLOW = '.github/workflows/sol-c2-typeerror-r15.yml'
ENTRYPOINT = 'typeerror_getter_r15.py'
PINS = {
    'validationPreparation': '87f27fbab56ae7cc90063dd4e347a03ecab7f39c22ded0beaed963906b408f25',
    'validationObservation': 'ff69d99cbba3ab4e9fd0062df57aca644f205d4a9d2ec0c3f970be42a8e41cc5',
    'validationAttempt': 'ecaad5e2048bca5decea96611baac181d0819b9d030d23e1818b8550952d8414',
    'reviewPreparation': 'f901225b5795f9bee513cb10a49c51ab39dd44088c7c494942f2fb5e0d8958b2',
    'reviewObservation': '6c7e06bc7a02cf15174decbdeb880eab9816ffd8e2e618666516b3c04e406493',
    'reviewAttempt': '5e47f755f38531bf7d2bb28a56e9394a23448ab7acc815e4c53e315912fec3bc',
    'recorderRefusal': 'a7c091bb58a9c3d0ca97b1625076620380453d29bc08258d49a2d261aa7e7575',
}
CONTROLS = {
    'typeerror-baseline': ('typeerror', 0), 'typeerror-narrow': ('typeerror', 0),
    'typeerror-catch-typeerror': ('typeerror', 1), 'typeerror-catch-error': ('typeerror', 1),
    'original-catch-typeerror': ('original', 0), 'original-catch-error': ('original', 0),
}


def prior_round(value):
    b.need(isinstance(value, dict) and value.get('schema') == SCHEMA
           and set(value) == {'schema', 'prior', 'qualification'}
           and set(value['prior']) == set(PINS), 'Complete frozen failed-round evidence required')
    raw = {name: b.unpack(asset) for name, asset in value['prior'].items()}
    b.need(all(b.sha(data) == PINS[name] for name, data in raw.items()),
           'Original VALID, Standard review or recorder refusal bytes differ')
    return raw


def check_refusal(refusal_raw, review, observed, host):
    refusal = json.loads(refusal_raw)
    b.need(refusal['host'] == host, 'Recorder refusal is from another execution host')
    current_records = {row['id']: row for row in observed['events']}
    for identity, sequence, kind, data in refusal['parent']:
        b.need(current_records.get(identity) == {'id': identity, 'seq': sequence, 'type': kind, 'data': data},
               'Recorder parent refusal record differs')
    calls = [row for row in refusal['reviewer'] if row[2] == 'session.next.tool.called.1'
             and row[3].get('tool') == 'maestro_record_review']
    b.need(len(calls) == 1, 'Exact failed native recorder call required')
    call = calls[0][3]
    errors = [row for row in refusal['reviewer'] if row[2] == 'session.next.tool.failed.1'
              and row[3]['callID'] == call['callID']]
    findings = call['input']['findings']
    c1 = [row for row in findings if row['id'] == 'C1' and row['severity'] == 'P1']
    b.need(len(errors) == len(c1) == 1 and call['input']['validationRecordID'] == review['input']['validationRecordID']
           and call['sessionID'] == errors[0][3]['sessionID'] == refusal['reviewerSession']
           and errors[0][3]['error']['message'] == 'MaestroReviewRejected: malformed-finding'
           and c1[0]['path'].startswith(b.ROOT + '/data/orchestra/tool-output/')
           and c1[0]['path'].endswith('.source.oracle.ts') and c1[0]['line'] == 60,
           'Expected C1/P1 external-path recorder refusal required')
    return {'recorderRefusalSHA256': b.sha(refusal_raw),
            'reviewerSessionID': refusal['reviewerSession'], 'recorderRefusalEventID': errors[0][0],
            'recorderRefusalSequence': errors[0][1],
            'findings': [{key: row[key] for key in ('id', 'severity', 'path', 'line')} for row in findings]}


def check_attempt(raw, preparation_raw, prepared, observation):
    marker = b.parsed(raw)
    b.need(marker.get('schema') == 'sol-native-recovery-attempt-r15' and marker['state'] == 'attempted'
           and marker['phase'] == prepared['phase']
           and marker['sourceManifestSHA256'] == prepared['sourceManifestSHA256']
           and marker['executionHost'] == HOST and marker['campaignSHA256'] == prepared['campaign']['sha256']
           and marker['beforeSequence'] == prepared['expectedSequence']
           and marker['preparationSHA256'] == observation['preparationSHA256'] == b.sha(preparation_raw)
           and marker['requestSHA256'] == prepared['request']['sha256'] == observation['requestSHA256']
           and observation['attemptSHA256'] == b.sha(raw) and marker['automaticRetryAllowed'] is False
           and marker['baselinePrefix'] == marker['before']['baselinePrefix'] == observation['guard']['baselinePrefix'],
           'Exact preserved one-attempt marker differs')


def phase_directory(prepared):
    phase = prepared['phase']
    if phase == 'plan':
        return phase
    card = prepared['state']['workCardID']
    b.need(card in (b.CARD, CARD, SUCCESSOR_CARD), 'Known original or additive work card required')
    return phase + '-c2-additive' if card in (CARD, SUCCESSOR_CARD) else phase


def check_qualification(value, env, qualified_source):
    b.need(isinstance(value, dict) and set(value) == {'manifest', 'source', 'qualification', 'reviewerReadback'},
           'Exact additive C2 source, qualification and reviewer readback required')
    manifest_raw = b.unpack(value['manifest'])
    manifest = json.loads(manifest_raw)
    pin = env['manifest'].get('additiveC2ManifestSHA256')
    b.need(b.digest(pin) and b.sha(manifest_raw) == pin
           and manifest.get('qualificationWorkflow') == WORKFLOW and manifest.get('entrypoint') == ENTRYPOINT
           and manifest.get('testCount') == len(CONTROLS), 'Exact qualified additive C2 manifest required')
    source = b.unpack(value['source'])
    b.need(sum(row['path'] == ENTRYPOINT and row['sha256'] == b.sha(source) and row['bytes'] == len(source)
               for row in manifest['files']) == 1, 'Exact additive C2 entrypoint bytes required')
    qualification = value['qualification']
    metadata = json.loads(b.unpack(qualification['evidence']['runMetadata']))
    readback = b.unpack(value['reviewerReadback'])
    b.need(metadata.get('qualificationResultsSHA256') == b.sha(readback),
           'Reviewer readback is not the raw result from this qualification job')
    identity = {'runID': metadata['runID'], 'jobID': qualification['jobID'], 'attempt': metadata['attempt'],
                'sourceCommit': metadata['headSHA'], 'testsRun': len(CONTROLS)}
    b.need(all(type(identity[key]) is int and identity[key] > 0 for key in ('runID', 'jobID', 'attempt'))
           and identity['runID'] != HOST['runID'], 'Independent hosted additive C2 qualification required')
    proof = qualified_source(qualification, env, manifest_raw, pin, identity, WORKFLOW,
                             {ENTRYPOINT: b.sha(source)}, 'additiveC2TypeError')
    outcome = b.parsed(readback)
    context = outcome['executionContext']
    b.need(outcome['schema'] == 'sol-c2-typeerror-qualification-results-r15'
           and outcome['sourceManifestSHA256'] == pin
           and outcome['frozenSourceManifestSHA256'] == manifest['frozenSourceManifestSHA256']
           and outcome['outcome'] == 'PASS' and outcome['historicalBNExecuted'] is False
           and outcome['liveCandidateClaimed'] is False
           and context['runID'] == identity['runID'] and context['attempt'] == identity['attempt']
           and context['headSHA'] == identity['sourceCommit']
           and set(outcome['controls']) == set(CONTROLS), 'Exact additive hosted control result required')
    for name, control in outcome['controls'].items():
        b.need((control['oracle'], control['expectedReturnCode']) == CONTROLS[name]
               and b.digest(control['subjectSHA256'])
               and set(control['evidence']) == {'observation', 'attempt', 'stdout', 'stderr'},
               'Additive control bound to another subject or result: ' + name)
        for asset in control['evidence'].values():
            b.unpack(asset)
    output = b.ROOT + '/data/orchestra/tool-output/sol-c2-typeerror-r15-' + pin[:16] + '-'
    return {'qualification': proof,
            'reviewerFiles': [dict(path=output + name, bytes=len(data), sha256=b.sha(data)) for name, data in
                              ((ENTRYPOINT, source), ('qualification-results.json', readback))]}


def successor_round(raw, closed, env, qualified_source):
    evidence = b.parsed(raw)
    b.need(evidence.get('schema') == SUCCESSOR_SCHEMA
           and set(evidence) == {'schema', 'previousAuthoritySHA256', 'qualification'}
           and evidence['previousAuthoritySHA256'] == CLOSED_AUTHORITY['sha256'],
           'Exact closed authority lineage and fresh portable additive C2 evidence required')
    proof = check_qualification(evidence['qualification'], env, qualified_source)
    b.need(proof == closed['additiveC2'], 'The fresh card must keep the exact qualified additive C2 proof')
    return {'closedExecutorRound': closed, 'priorNativeRound': closed['priorNativeRound'], 'additiveC2': proof}


def stage_reviewer_files(validation, env, *, create):
    if 'additiveRound' not in validation['sources']:
        return
    qualification = b.parsed(b.unpack(validation['sources']['additiveRound']))['qualification']
    primitive = env['nativeModules']['c6_evidence_v5']
    directory, rules = primitive.registered_permissions()
    fd = primitive.destination_fd(directory)
    try:
        refs = validation['state']['additiveC2']['reviewerFiles']
        for ref, kind in zip(refs, ('source', 'reviewerReadback'), strict=True):
            path = Path(ref['path'])
            raw = b.unpack(qualification[kind])
            b.need(path.parent == directory and ref['sha256'] == b.sha(raw) and ref['bytes'] == len(raw)
                   and all(primitive.effect(rules, action, str(path)) == 'allow'
                           for action in ('read', 'external_directory')),
                   'Additive evidence differs or is outside the existing reviewer read permissions')
            if create:
                primitive.install(fd, path.name, raw)
            observed = primitive.observe(fd, path.name, ref['sha256'])
            b.need(observed is not None and observed['bytes'] == len(raw), 'Actual additive C2 evidence is missing')
        if create:
            os.fsync(fd)
    finally:
        os.close(fd)
