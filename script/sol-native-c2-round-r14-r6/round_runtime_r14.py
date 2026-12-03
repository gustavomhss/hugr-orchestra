"""Explicit Linux phase engine: one durable admission per phase; observation never retries."""
import base64
import datetime
import json
import os
from pathlib import Path
import stat
import subprocess
import urllib.request

import round_contract_r14 as c
import round_prepare_r14 as prep
import round_guard_r14 as g
import plan_reconciliation_r14 as reconciliation
import validation_envelope_r14 as validation_envelope
import c6_launch_env_r14 as launch

def directory(path):
    path = Path(path)
    c.need(path.is_absolute() and (path == g.ROUND or path.parent == g.ROUND), 'R14 namespace required')
    if not path.exists():
        path.mkdir(mode=0o700)
        fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    info = path.lstat()
    c.need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid()
           and path.resolve(strict=True) == path and stat.S_IMODE(info.st_mode) == 0o700,
           'Canonical owner-only R14 namespace required')
    return path

def exclusive(path, raw):
    path = Path(path)
    c.need(path.parent.is_relative_to(g.ROUND) and path.parent.resolve(strict=True) == path.parent,
           'Only an R14 evidence file may be created')
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def post(raw, io):
    password = io.regular(g.ROOT / 'server-password').decode().strip()
    auth = base64.b64encode(('orchestra:' + password).encode()).decode()
    req = urllib.request.Request('http://127.0.0.1:1456/api/session/' + c.SID + '/prompt', data=raw,
          headers={'Authorization': 'Basic ' + auth, 'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(req, timeout=60) as response:
        result = response.read(4 * 1024 * 1024 + 1)
        c.need(len(result) <= 4 * 1024 * 1024, 'Bounded native prompt response required')
        return {'httpStatus': response.status, 'response': json.loads(result) if result else None}

def c2_delivery(plan, modules, *, create):
    original = modules['c6_evidence_v5']; readable = modules['c6_readable_v11']
    destination, rules = original.registered_permissions()
    c.need(str(destination) == c.ROOT + '/data/orchestra/tool-output', 'Existing C2 readable directory required')
    files = c.c2_materials(plan)
    rows = []
    fd = original.destination_fd(destination)
    try:
        for name, raw in files.items():
            path = destination / name
            c.need(original.effect(rules, 'read', str(path)) == 'allow'
                   and original.effect(rules, 'external_directory', str(path)) == 'allow',
                   'Existing reviewer permission does not cover C2 evidence')
            if create:
                original.install(fd, name, raw)
            observed, record = readable._read(path, {'sha256': c.sha(raw), 'bytes': len(raw)})
            c.need(observed == raw, 'Actual C2 delivered bytes differ')
            rows.append(record)
        if create:
            os.fsync(fd)
    finally:
        os.close(fd)
    return {'schema': 'sol-c2-reviewer-delivery-r14', 'sourceManifestSHA256': c.C2_MANIFEST,
            'qualification': plan['c2Qualification'], 'files': rows,
            'originalFixFirstSHA256': c.FIXED_ASSETS['fixFirst'],
            'permissionChanges': False, 'nativeEventsCreated': False}

def packet_preparation(packet, env, manifest):
    c.need(packet.get('schema') == 'sol-native-c2-round-operation-r14-r6'
           and packet.get('mode') in ('inspect', 'admit', 'observe'),
           'Explicit R14 operation packet required')
    raw = c.unpack(packet['preparation']); value = json.loads(raw)
    c.need(raw == c.encoded(value), 'Canonical prepared bytes required')
    prep.validate_preparation(value, manifest, env['modules'], env['qualifier'])
    c.need(value['phase'] == 'review' or (value['phase'] == 'validation' and packet['mode'] == 'observe'),
           'R6 only observes the existing validation or operates its new review; no C6/validation submission')
    bundled = prep.reconciliation_asset(value)
    reconciliation_raw = c.unpack(bundled)
    proof = reconciliation.validate_bundle(json.loads(reconciliation_raw), env['modules'], env['qualifier'], prep,
                                            env['ownFiles']['historical-r4/source-manifest.json'])
    c.need(reconciliation_raw == c.encoded(json.loads(reconciliation_raw)), 'Canonical reconciliation bundle required')
    env['reconciliationRaw'] = reconciliation_raw
    env['reconciliationEvidence'] = proof
    env['operationManifestSHA256'] = manifest
    if value['phase'] == 'validation':
        c.need(set(packet) == {'schema', 'mode', 'preparation', 'validationEnvelope'},
               'Exact readonly validation observer packet required')
        envelope_raw = c.unpack(packet['validationEnvelope'])
        envelope = json.loads(envelope_raw)
        c.need(envelope_raw == c.encoded(envelope), 'Canonical validation envelope required')
        env['validationEnvelope'] = envelope
        env['validationEnvelopeProof'] = validation_envelope.validate_bundle(envelope, env['modules'],
            env['qualifier'], prep, env['modules']['r14ValidationManifest'], prepared=value)
    return raw, value

def phase_observe(prepared_raw, prepared, context, env):
    guard = g.guard(prepared, context, env)
    path = g.ROUND / prepared['phase']
    attempt_raw = env['io'].regular(path / 'attempt.json'); attempt = json.loads(attempt_raw)
    c.need(attempt['preparationSHA256'] == c.sha(prepared_raw)
           and attempt['requestSHA256'] == prepared['request']['sha256']
           and attempt['executionHost'] == prepared['executionHost']
           and attempt['sourceManifestSHA256'] == prepared['sourceManifestSHA256'],
           'Actual phase attempt marker differs')
    with g.database() as db:
        current = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (c.SID,)).fetchone()[0]
        events = g.events_after(db, prepared['expectedSequence'], current)
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
    active = env['modules']['continuation_r11'].get_data('/api/session/active')
    value = {'schema': 'sol-native-c2-round-observation-r14', 'observedAt': g.now(), 'phase': prepared['phase'],
        'executionHost': prepared['executionHost'], 'sourceManifestSHA256': prepared['sourceManifestSHA256'],
        'preparationSHA256': c.sha(prepared_raw), 'requestSHA256': prepared['request']['sha256'],
        'parentHead': current, 'events': events, 'active': active, 'pendingInputs': pending,
        'attemptSHA256': c.sha(attempt_raw), 'guard': guard, 'nativeInputSubmitted': False,
        'executionAuthorityCreated': False}
    c.observation_events(prepared, value, terminal=False)
    if events and active == {} and pending == 0 and events[-1]['type'] == 'session.next.step.ended.2' and events[-1]['data'].get('finish') == 'stop':
        if prepared['phase'] == 'plan':
            value['phaseBindings'] = c.bind_plan(prepared, value)
        elif prepared['phase'] == 'validation':
            value['phaseBindings'] = c.bind_validation(prepared, value, env['modules']['generate_native_finish_v11'].CHECKS)
            value['r14ValidationEnvelope'] = validation_envelope.observer_wrapper(prepared, value,
                env['validationEnvelope'], env['modules'], env['qualifier'], prep,
                env['modules']['r14ValidationManifest'], env['operationManifestSHA256'])
        else:
            value['phaseBindings'] = c.bind_review(prepared, value)
    return value

def execute(packet, context, env, manifest):
    prepared_raw, prepared = packet_preparation(packet, env, manifest)
    mode = packet['mode']
    if mode == 'observe':
        return phase_observe(prepared_raw, prepared, context, env)
    c.need(prepared['phase'] == 'review', 'R6 cannot submit any prior phase')
    c.need(set(packet) == {'schema', 'mode', 'preparation'} | ({'inspection'} if mode == 'admit' else set()),
           'Unexpected native admission packet fields')
    before = g.guard(prepared, context, env, expected=prepared['expectedSequence'], idle=True, admission=True)
    evidence = g.historical_evidence(prepared, env, current=prepared['phase'] != 'plan')
    path = g.ROUND / prepared['phase']
    c.need(not os.path.lexists(path / 'attempt.json'), 'Phase already attempted; observe without another POST')
    with g.database() as db:
        calls = [event for event in g.events_after(db, prepared['expectedSequence'])
                 if event['type'] == 'session.next.tool.called.1'
                 and event['data'].get('tool') == c.TOOLS[prepared['phase']]]
        c.need(not calls, 'Native phase already called; reconcile without another POST')
    value = {'schema': 'sol-native-c2-round-inspection-r14', 'state': 'inspected', 'phase': prepared['phase'],
             'executionHost': prepared['executionHost'], 'sourceManifestSHA256': manifest,
             'preparationSHA256': c.sha(prepared_raw), 'requestSHA256': prepared['request']['sha256'],
             'beforeSequence': prepared['expectedSequence'], 'before': before, 'evidence': evidence,
             'nativeInputSubmitted': False, 'executionAuthorityCreated': False}
    if mode == 'inspect':
        if prepared['phase'] != 'plan':
            actual = c2_delivery(prep.plan_of(prepared), env['modules'], create=False)
            c.need(actual == prepared['state']['c2ReviewerDelivery'], 'Actual reviewer C2 delivery changed')
        return value
    inspection_raw = c.unpack(packet['inspection']); inspection = json.loads(inspection_raw)
    for name in ('schema', 'state', 'phase', 'executionHost', 'sourceManifestSHA256',
                 'preparationSHA256', 'requestSHA256', 'beforeSequence', 'nativeInputSubmitted'):
        c.need(inspection.get(name) == value[name], 'Matching exact readonly phase inspection required')
    c.need(inspection['before']['baselinePrefix'] == before['baselinePrefix'], 'Native history changed since inspection')
    directory(g.ROUND); directory(path)
    env['io'].output(path, 'prepared.json', prepared_raw)
    env['io'].output(path, 'input.json', c.encoded(prepared['input']))
    request_raw = c.unpack(prepared['request'])
    env['io'].output(path, 'request.json', request_raw)
    if prepared['phase'] != 'plan':
        env['io'].output(path, 'preparation-state.json', c.encoded(prepared['state']))
        env['io'].output(path, 'work-card.txt', prepared['input']['workCard'].encode())
    if prepared['phase'] == 'review':
        env['io'].output(path, 'active-review.json', c.encoded(prepared['activeReview']))
    delivery = c2_delivery(prep.plan_of(prepared), env['modules'], create=True)
    if prepared['phase'] != 'plan':
        c.need(delivery == prepared['state']['c2ReviewerDelivery'], 'C2 delivery does not match validated card')
    # Re-read credential/custody/CASE/native boundary after all staging, immediately before the sole attempt.
    before = g.guard(prepared, context, env, expected=prepared['expectedSequence'], idle=True, admission=True)
    attempt = {'schema': 'sol-native-c2-round-attempt-r14', 'phase': prepared['phase'], 'state': 'attempted',
        'executionHost': prepared['executionHost'], 'sourceManifestSHA256': manifest,
        'beforeSequence': prepared['expectedSequence'], 'preparationSHA256': c.sha(prepared_raw),
        'requestSHA256': c.sha(request_raw), 'inputSHA256': c.sha(c.encoded(prepared['input'])),
        'inspectionSHA256': c.sha(inspection_raw), 'attemptedAt': g.now(),
        'baselinePrefix': before['baselinePrefix'], 'before': before,
        'automaticRetryAllowed': False, 'executionAuthorityCreated': False}
    exclusive(path / 'attempt.json', c.encoded(attempt))
    try:
        response = post(request_raw, env['io'])
        result = dict(attempt, state='admitted', nativeInputSubmitted=True, **response)
    except Exception as error:
        result = dict(attempt, state='response-uncertain', nativeInputSubmitted='unknown',
                      errorType=type(error).__name__)
    result.update(evidence=evidence, c2Delivery=delivery)
    exclusive(path / 'response.json', c.encoded(result))
    return result

def run_c6(packet, prepared_raw, prepared, context, env):
    c.need(set(packet) == {'schema', 'mode', 'preparation', 'observation', 'reconciliation', 'c6Environment'}
           and prepared['phase'] == 'plan',
           'C6 only follows the actual new plan/CURRENT turn')
    observed_raw = c.unpack(packet['observation']); observed = json.loads(observed_raw)
    c.need(observed_raw == c.encoded(observed), 'Canonical actual plan observation required')
    bindings = c.bind_plan(prepared, observed)
    before = g.guard(prepared, context, env, expected=observed['parentHead'], idle=True,
                     plan_observation=observed)
    c.need(env['io'].regular(g.ROUND / 'plan/prepared.json') == prepared_raw, 'Original plan preparation differs')
    launch_raw = c.unpack(packet['c6Environment'])
    launch_value = reconciliation.environment(launch_raw, prepared['executionHost'])
    launch_env = launch.validate(launch_value, before['runtime']['process'], prepared['executionHost'])
    c.need(c.sha(env['ownFiles']['c6_launch_env_r14.py']) == reconciliation.ENVIRONMENT_HELPER_SHA256,
           'Qualified public C6 environment validator differs')
    proof_path = Path(reconciliation.RECONCILIATION_DIRECTORY)
    directory(g.ROUND); directory(proof_path)
    env['io'].output(proof_path, 'bundle.json', env['reconciliationRaw'])
    env['io'].output(proof_path, 'environment.json', launch_raw)
    path = g.ROUND / 'c6'; directory(path)
    c.need(not os.path.lexists(path / 'attempt.json'), 'C6 already attempted; reconcile retained result without rerunning')
    wrapper = env['sourceDirectory'] / 'run_c6_r14.sh'
    c.need(env['io'].regular(wrapper) == env['ownFiles']['run_c6_r14.sh'], 'Qualified C6 wrapper changed')
    env['io'].output(path, 'manifest.json', env['ownFiles']['historical-c6-manifest-v11.json'])
    attempt = {'schema': 'sol-native-c2-round-c6-attempt-r14', 'state': 'attempted', 'startedAt': g.now(),
        **{key: prepared['executionHost'][key] for key in ('runID', 'jobID', 'attempt')},
        'sourceManifestSHA256': env['operationManifestSHA256'],
        'originalPlanSourceManifestSHA256': prepared['sourceManifestSHA256'],
        'reconciliationBundleSHA256': c.sha(env['reconciliationRaw']),
        'launchEnvironmentSHA256': c.sha(launch_raw),
        'wrapperSHA256': c.sha(env['ownFiles']['run_c6_r14.sh']),
        'planRevisionID': bindings['planRevisionID'], 'catalogAfterSeq': c.BASELINE,
        'catalogCallEventID': bindings['catalogCallEventID'], 'automaticRetryAllowed': False}
    fresh = g.guard(prepared, context, env, expected=observed['parentHead'], idle=True, plan_observation=observed)
    launch_env = launch.validate(launch_value, fresh['runtime']['process'], prepared['executionHost'])
    exclusive(path / 'attempt.json', c.encoded(attempt))
    process = subprocess.run(['bash', str(wrapper), c.ROOT, bindings['planRevisionID'], str(c.BASELINE),
                              bindings['catalogCallEventID']], stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             timeout=900, env=launch_env)
    exclusive(path / 'stdout.private.json', process.stdout)
    exclusive(path / 'stderr.private.log', process.stderr)
    finished = dict(attempt, state='passed' if process.returncode == 0 else 'failed',
                    returnCode=process.returncode, endedAt=g.now())
    finished_raw = c.encoded(finished)
    exclusive(path / 'finished.json', finished_raw)
    c.need(process.returncode == 0, 'Actual new C6 failed; preserve the attempt and do not rerun automatically')
    wrapper_result = json.loads(process.stdout)
    raw = env['io'].regular(Path(wrapper_result['readback']))
    c.need(c.sha(raw) == wrapper_result['readbackSHA256'], 'Actual C6 wrapper output changed')
    bindings['c6ReadbackSHA256'] = c.sha(raw)
    original = env['modules']['c6_evidence_v5']; readable = env['modules']['c6_readable_v11']
    original.validate_readback(raw, bindings, c.HEAD, c.TREE)
    g.guard(prepared, context, env, expected=observed['parentHead'], idle=True, plan_observation=observed)
    stage = original.stage({'bindings': bindings, 'caseHead': c.HEAD, 'caseTree': c.TREE,
                            'readbackPath': wrapper_result['readback'], 'attemptPath': str(path / 'finished.json'),
                            'expectedHead': observed['parentHead']})
    def access(paths):
        dest, rules = original.registered_permissions()
        c.need(str(dest) == readable.DIRECTORY, 'Existing C6 output directory differs')
        for item in paths:
            c.need(original.effect(rules, 'read', item) == 'allow'
                   and original.effect(rules, 'external_directory', item) == 'allow',
                   'Actual existing C6 read permission differs')
        return True
    def install(target, data):
        fd = original.destination_fd(Path(readable.DIRECTORY))
        try:
            original.install(fd, Path(target).name, data); os.fsync(fd)
        finally:
            os.close(fd)
    readable._c6_access = access; readable._c6_install = install
    derivatives = readable.remote_stage({'bindings': bindings, 'originalStage': stage})
    derivative_raw = readable.encoded(derivatives)
    bindings.update(c6ReviewerReadbackPath=stage['manifest']['readbackPath'],
                    c6StageManifestPath=stage['manifestFile']['path'],
                    c6StageManifestSHA256=stage['manifestFile']['sha256'],
                    c6ReadableStageReadbackSHA256=c.sha(derivative_raw),
                    c6ReadableJSONPath=derivatives['files'][0]['path'],
                    c6ReadableFieldsPath=derivatives['files'][1]['path'])
    result = {'schema': 'sol-native-c2-round-c6-r14', 'executionHost': prepared['executionHost'],
        'sourceManifestSHA256': env['operationManifestSHA256'],
        'originalPlanSourceManifestSHA256': prepared['sourceManifestSHA256'],
        'planReconciliation': dict(env['reconciliationEvidence'], operationSourceManifestSHA256=env['operationManifestSHA256']),
        'reconciliation': c.asset(env['reconciliationRaw']), 'launchEnvironment': c.asset(launch_raw),
        'planPreparationSHA256': c.sha(prepared_raw),
        'planObservationSHA256': c.sha(observed_raw), 'parentHead': observed['parentHead'], 'bindings': bindings,
        'readback': c.asset(raw), 'attempt': c.asset(finished_raw), 'stage': c.asset(original.encoded(stage)),
        'readable': c.asset(derivative_raw), 'c2Delivery': c2_delivery(prepared, env['modules'], create=False),
        'before': before, 'after': g.guard(prepared, context, env, expected=observed['parentHead'], idle=True,
                                         plan_observation=observed),
        'nativeInputSubmitted': False, 'canonicalIndexWritten': False}
    prep.check_c6(result, prepared, observed, env['modules'], env['operationManifestSHA256'])
    exclusive(path / 'response.json', c.encoded(result))
    return result
