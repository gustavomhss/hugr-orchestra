"""Separate one-attempt retry packet boundary.

This module deliberately refuses admission until the raw child failure evidence and
retry observation compatibility have been qualified against the actual runtime.
"""
import json
import os
import stat
from pathlib import Path

import bridge_common_r15 as b
import bridge_guard_r15 as g
import bridge_contract_r15 as p
import bridge_retry_contract_r15 as retry

PACKET_SCHEMA = 'sol-native-review-retry-packet-r15'

def packet_preparation(packet, env, manifest):
    b.need(isinstance(packet, dict) and packet.get('schema') == PACKET_SCHEMA
           and packet.get('mode') in ('inspect', 'admit', 'observe'), 'Explicit retry packet required')
    required = {'schema', 'mode', 'campaign', 'preparation'}
    if packet['mode'] == 'admit':
        required.add('inspection')
    b.need(set(packet) == required, 'Unexpected retry packet fields')
    campaign_raw = b.unpack(packet['campaign'])
    env['campaign'] = p.campaign(campaign_raw, env)
    raw = b.unpack(packet['preparation'])
    prepared = retry.validate_retry_preparation(b.parsed(raw), manifest, env)
    b.need(prepared['campaign'] == b.asset(campaign_raw), 'Retry campaign differs')
    return raw, prepared

def first_failure(prepared, context, env):
    old = prepared['policyPreparation']
    original = g.ROUND / p.phase_dir(old)
    marker = g.regular(original / 'attempt.json', mode=0o600)
    b.need(marker == b.unpack(prepared['previousAttempt']), 'Original attempt marker changed')
    response_raw = g.regular(original / 'response.json', mode=0o600)
    b.need(response_raw == b.unpack(prepared['previousResponse']), 'Original response bytes changed')
    response = b.parsed(response_raw)
    attempt = b.parsed(marker)
    b.need(response.get('state') == 'admitted' and response.get('httpStatus') == 200
           and response.get('nativeInputSubmitted') is True
           and all(response.get(key) == attempt.get(key) for key in
                   ('preparationSHA256', 'requestSHA256', 'inputSHA256', 'executionHost', 'sourceManifestSHA256')),
           'Original request outcome is not definite and bound to the original attempt')
    observed = b.parsed(b.unpack(prepared['terminalObservation']))
    before = retry.prior_guard(prepared, env, env['retryTransportDirectory'],
                               expected=prepared['expectedSequence'], idle=True, admission=True)
    p.additive.stage_reviewer_files(p.validation_of(old), env, create=False)
    with g.database() as db:
        g.check_observation_records(db, observed)
        b.need(g.prefix(db, prepared['expectedSequence']) == observed['eventPrefix'], 'Original terminal prefix changed')
        b.need(not any(event['type'].startswith('maestro.review.received.')
                       for event in g.events_after(db, old['expectedSequence'])),
               'Original review has a receipt; retry is forbidden')
        call = observed['phaseBindings']['call']
        b.need(call['type'] == 'session.next.tool.called.1'
               and call['data']['tool'] == 'maestro_request_review' and call['data']['input'] == prepared['input'],
               'Exact original native review call required')
        failed_call = [event for event in observed['events']
            if event['type'] == 'session.next.tool.failed.1'
            and event['data'].get('callID') == call['data']['callID']]
        b.need(len(failed_call) == 1, 'Exact original failed tool call required')
        parent_error = failed_call[0]['data'].get('error', {}).get('message', '')
        b.need('HTTP 429' in parent_error and 'resource-exhausted' in parent_error
               and 'model is currently at capacity' in parent_error, 'Original tool did not report capacity')
        # This exact original failure identity was retained in the first live diagnostic.
        failed_child = 'ses_lucy_review_1beed28e3034c52115805c623852f04b1f3f33b6715268918d5463ca96b2b111'
        row = db.execute('SELECT parent_id FROM session WHERE id=?', (failed_child,)).fetchone()
        b.need(row is not None and row[0], 'Original failed child is missing')
        lead = row[0]
        b.need(db.execute('SELECT parent_id FROM session WHERE id=?', (lead,)).fetchone() == (b.SID,),
               'Original failed review lead is not the parent Session child')
        children = db.execute("WITH RECURSIVE family(id) AS (SELECT id FROM session WHERE id=? "
            "UNION ALL SELECT session.id FROM session JOIN family ON session.parent_id=family.id) "
            "SELECT id FROM family ORDER BY id", (lead,)).fetchall()
        b.need(len(children) == 9 and all(child[0].startswith('ses_lucy_review_') for child in children),
               'Exact original review descendant family required')
        failures = []
        child_heads = {}
        for (child,) in children:
            rows = db.execute('SELECT id,seq,type,data FROM event WHERE aggregate_id=? ORDER BY seq', (child,)).fetchall()
            b.need(rows, 'Child has no retained native history')
            child_heads[child] = rows[-1][1]
            for identity, seq, kind, raw in rows:
                if kind != 'session.next.step.failed.2':
                    continue
                data = json.loads(raw)
                error = data.get('error', {})
                message = error.get('message', '') if isinstance(error, dict) else ''
                b.need(isinstance(message, str), 'Native child failure message required')
                capacity = ('HTTP 429' in message and 'resource-exhausted' in message
                            and 'model is currently at capacity' in message)
                interrupted = message == 'Provider turn interrupted'
                b.need(capacity or interrupted, 'Unqualified native child failure')
                if child == failed_child and capacity:
                    b.need(message in parent_error and type(data.get('timestamp')) is int
                           and call['data']['timestamp'] <= data['timestamp'] <= failed_call[0]['data']['timestamp'],
                           'Original parent tool failure or child timing differs')
                failures.append({'sessionID': child, 'id': identity, 'seq': seq, 'type': kind,
                    'data': raw, 'classification': 'capacity' if capacity else 'interrupted'})
        b.need(any(item['sessionID'] == failed_child and item['classification'] == 'capacity' for item in failures),
               'Exact original native HTTP 429 child required')
    return {'guard': before, 'reviewLeadSessionID': lead, 'reviewCallID': call['data']['callID'],
            'family': [child[0] for child in children], 'childHeads': child_heads,
            'originalResponseSHA256': b.sha(response_raw),
            'originalMarkerSHA256': b.sha(marker), 'childFailures': failures,
            'terminalPrefix': observed['eventPrefix']}

def directory(prepared):
    root = Path(b.ROOT) / 'operator'
    target = Path(prepared['retryDirectory'])
    expected = root / 'native-review-retry-r15' / prepared['originalMarkerSHA256'] / 'attempt-1'
    b.need(target == expected and root.resolve(strict=True) == root, 'Exact retry namespace required')
    device = root.stat().st_dev
    mounts = {line.split()[4].replace('\\040', ' ').replace('\\011', '\t')
              .replace('\\012', '\n').replace('\\134', '\\')
              for line in Path('/proc/self/mountinfo').read_text().splitlines()}
    for current in (expected.parents[1], expected.parent, expected):
        if not os.path.lexists(current):
            current.mkdir(mode=0o700)
            fd = os.open(current.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
        info = current.lstat()
        b.need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid()
               and stat.S_IMODE(info.st_mode) == 0o700 and info.st_dev == device
               and current.resolve(strict=True) == current and str(current) not in mounts,
               'Private physical non-mounted retry directory required')
    return target

def exclusive(path, raw):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)

def observe(prepared_raw, prepared, context, env):
    folder = Path(prepared['retryDirectory'])
    b.need(folder.resolve(strict=True) == folder, 'Canonical retry directory required')
    marker_raw = g.regular(folder / 'attempt.json', mode=0o600)
    attempt = b.parsed(marker_raw)
    inspection_raw = g.regular(folder / 'inspection.json', mode=0o600)
    b.need(b.sha(inspection_raw) == attempt['inspectionSHA256']
           and g.regular(g.ROUND / p.phase_dir(prepared['policyPreparation']) / 'attempt.json', mode=0o600)
               == b.unpack(prepared['previousAttempt'])
           and g.regular(g.ROUND / p.phase_dir(prepared['policyPreparation']) / 'response.json', mode=0o600)
               == b.unpack(prepared['previousResponse']), 'Original or retry evidence changed')
    b.need(attempt['preparationSHA256'] == b.sha(prepared_raw)
           and attempt['requestSHA256'] == prepared['request']['sha256']
           and attempt['sourceManifestSHA256'] == prepared['sourceManifestSHA256']
           and attempt['originalMarkerSHA256'] == prepared['originalMarkerSHA256'],
           'Actual retry attempt differs')
    old = prepared['policyPreparation']
    guard = retry.prior_guard(prepared, env, env['retryTransportDirectory'])
    with g.database() as db:
        head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (b.SID,)).fetchone()[0]
        events = g.events_after(db, prepared['expectedSequence'], head)
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        prefix = g.prefix(db, head)
    active = env['nativeModules']['continuation_r11'].get_data('/api/session/active')
    provenance = dict(env['runtime'].provenance(old), sourceManifestSHA256=prepared['sourceManifestSHA256'])
    view = {'schema': 'sol-native-c2-round-observation-r14', 'observedAt': g.now(), 'phase': 'review',
        'executionHost': prepared['executionHost'], 'sourceManifestSHA256': prepared['sourceManifestSHA256'],
        'preparationSHA256': b.sha(prepared_raw), 'requestSHA256': prepared['request']['sha256'],
        'parentHead': head, 'events': events, 'active': active, 'pendingInputs': pending, 'eventPrefix': prefix,
        'attemptSHA256': b.sha(marker_raw), 'guard': guard, 'r15Provenance': provenance,
        'nativeInputSubmitted': False, 'executionAuthorityCreated': False}
    derived = dict(old, expectedSequence=prepared['expectedSequence'])
    compatibility = dict(view, sourceManifestSHA256=derived['sourceManifestSHA256'],
                         preparationSHA256=b.sha(b.encoded(derived)))
    env['contract'].observation_events(derived, compatibility, terminal=False)
    if events and active == {} and pending == 0 and b.native_terminal(events):
        env['contract'].bind_review(derived, compatibility)
    observed = {'schema': retry.OBSERVATION_SCHEMA, 'executionHost': prepared['executionHost'],
        'sourceManifestSHA256': prepared['sourceManifestSHA256'],
        'policySourceManifestSHA256': prepared['policySourceManifestSHA256'], 'retryOrdinal': 1,
        'preparationSHA256': b.sha(prepared_raw), 'policyObservation': view,
        'inspection': b.asset(inspection_raw), 'attempt': b.asset(marker_raw),
        **{key: view[key] for key in ('requestSHA256', 'attemptSHA256', 'parentHead', 'eventPrefix',
                                      'events', 'active', 'pendingInputs')}}
    if os.path.lexists(folder / 'response.json'):
        observed['response'] = b.asset(g.regular(folder / 'response.json', mode=0o600))
    retry.validate_retry_observation(prepared, observed, env, terminal=False)
    return observed

def execute(packet, context, env, manifest):
    prepared_raw, prepared = packet_preparation(packet, env, manifest)
    if packet['mode'] == 'observe':
        return observe(prepared_raw, prepared, context, env)
    failure = first_failure(prepared, context, env)
    inspection = {'schema': 'sol-native-review-retry-inspection-r15', 'state': 'inspected',
        'executionHost': prepared['executionHost'], 'sourceManifestSHA256': manifest,
        'policySourceManifestSHA256': prepared['policySourceManifestSHA256'], 'retryOrdinal': 1,
        'preparationSHA256': b.sha(prepared_raw), 'requestSHA256': prepared['request']['sha256'],
        'originalMarkerSHA256': prepared['originalMarkerSHA256'],
        'sourceUpgrade': b.asset(env['sourceUpgradeRaw']),
        'previousResponseSHA256': failure['originalResponseSHA256'], 'firstFailure': failure,
        'nativeInputSubmitted': False}
    if packet['mode'] == 'inspect':
        return inspection
    supplied_raw = b.unpack(packet['inspection'])
    supplied = b.parsed(supplied_raw)
    b.need(all(supplied.get(key) == inspection[key] for key in inspection if key != 'firstFailure'),
           'Exact retry inspection required')
    b.need(all(supplied['firstFailure'].get(key) == failure[key] for key in failure if key != 'guard')
           and supplied['firstFailure']['guard']['baselinePrefix'] == failure['guard']['baselinePrefix'],
           'First failure family, source or prefix changed since inspection')
    folder = directory(prepared)
    b.need(not any(os.path.lexists(folder / name) for name in ('attempt.json', 'response.json')),
           'Retry already attempted; observe only')
    for name, raw in (('prepared.json', prepared_raw), ('input.json', b.encoded(prepared['input'])),
                      ('request.json', b.unpack(prepared['request'])), ('inspection.json', supplied_raw)):
        if os.path.lexists(folder / name):
            b.need(g.regular(folder / name, mode=0o600) == raw, 'Retry staging changed')
        else:
            exclusive(folder / name, raw)
    for name, raw in [('source-manifest.json', env['manifestRaw']), *env['files'].items()]:
        b.need(g.regular(env['sourceDirectory'] / name, mode=0o400) == raw, 'Installed retry source changed')
    for key, (raw_manifest, _, files) in env['external'].items():
        for name, raw in [('source-manifest.json', raw_manifest), *files.items()]:
            b.need(g.regular(env['directories'][key] / name, mode=0o400) == raw, 'Installed dependency changed')
    for name, raw in [('source-manifest.json', env['priorPolicyManifestRaw']), *env['priorPolicyFiles'].items()]:
        b.need(g.regular(env['priorPolicyDirectory'] / name, mode=0o400) == raw, 'Installed prior policy changed')
    env['upgradeContract'].check_upgrade(env['sourceUpgradeRaw'], env, manifest, require_installed=True)
    latest = first_failure(prepared, context, env)
    b.need(all(latest[key] == failure[key] for key in latest if key != 'guard')
           and latest['guard']['baselinePrefix'] == failure['guard']['baselinePrefix'],
           'Actual first failure changed during staging')
    attempt = {'schema': 'sol-native-review-retry-attempt-r15', 'state': 'attempted',
        'executionHost': prepared['executionHost'], 'sourceManifestSHA256': manifest,
        'policySourceManifestSHA256': prepared['policySourceManifestSHA256'], 'retryOrdinal': 1,
        'preparationSHA256': b.sha(prepared_raw), 'requestSHA256': prepared['request']['sha256'],
        'inputSHA256': b.sha(b.encoded(prepared['input'])), 'inspectionSHA256': b.sha(supplied_raw),
        'originalMarkerSHA256': prepared['originalMarkerSHA256'],
        'sourceUpgradeSHA256': b.sha(env['sourceUpgradeRaw']), 'beforeSequence': prepared['expectedSequence'],
        'firstFailure': latest, 'attemptedAt': g.now(), 'automaticRetryAllowed': False}
    exclusive(folder / 'attempt.json', b.encoded(attempt))
    try:
        response = env['engine'].post(b.unpack(prepared['request']), env['io'])
        result = dict(attempt, state='admitted', nativeInputSubmitted=True, **response)
    except Exception as error:
        result = dict(attempt, state='response-uncertain', nativeInputSubmitted='unknown',
                      errorType=type(error).__name__)
    exclusive(folder / 'response.json', b.encoded(result))
    return result
