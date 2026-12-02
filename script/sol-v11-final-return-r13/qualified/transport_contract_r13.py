"""Read-only r13 boundary checks; no import-time I/O or native authority creation."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
CASE = '/home/runner/work/hugr-orchestra/hugr-orchestra'
SESSION = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
SOURCE_HOST = {'runID': 46870857460, 'jobID': 143434617692, 'attempt': 2}
RUNTIME = {'commit': '541ca9da4779a96a11eb6e0df36ec3c9aaf14127', 'tree': '5151455c82e888bcfdfd019fb46870326bf9de59'}
HISTORICAL_CHILDREN = {
    'ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f': 38,
    'ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744': 125,
    'ses_maestro_dispatch_14d96c8159328216204d35704bd7a4622ddecefe3bb16c0cbb80eff8fedc0e78': 20,
}
PERMISSION_EVENT = {'id': 'evt_23758bf2e001QJXF4dCHwRdXNS', 'seq': 7494,
                    'type': 'session.next.permission.changed.1',
                    'rawDataSHA256': '78aa4e2b638217575b5179efa2e39084177f26781430b3249bd06b5506f5dd09'}
RETIRED_RUNS = {46773168140, 46811122274, 46860061545, SOURCE_HOST['runID']}
HEX64 = re.compile(r'[a-f0-9]{64}\Z')
HEX40 = re.compile(r'[a-f0-9]{40}\Z')
TRANSPORT = ROOT / 'operator/transport-r13'
SOURCE_INVENTORY_SHA256 = '85bf47eecb22e7f1e20640c2f692f706e48cc47ff9a7dffda4b0407d7b25f2f9'
SESSION_FIELDS = {'id', 'head', 'headEventID', 'eventCount', 'rawEventsSHA256',
                  'encoding', 'sealHash', 'headRawDataSHA256'}

def need(ok, message):
    if not ok:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def digest(value):
    return isinstance(value, str) and HEX64.fullmatch(value) is not None

def validate_host(host):
    need(isinstance(host, dict) and set(host) == {'runID', 'jobID', 'attempt', 'workflowSource', 'branch'}, 'Exact actual executionHost required')
    need(all(type(host[k]) is int and host[k] > 0 for k in ('runID', 'jobID', 'attempt'))
         and host['runID'] not in RETIRED_RUNS and isinstance(host['workflowSource'], str)
         and HEX40.fullmatch(host['workflowSource']) and host['branch'] == 'sol-v10-transport',
         'A distinct actual new host is required; no successor or reset on the source host')

def session_boundary(boundary):
    sessions = boundary.get('sessions')
    need(isinstance(sessions, list) and len(sessions) >= 4, 'Full observed Session roster is required')
    by_id = {}
    for row in sessions:
        need(isinstance(row, dict) and SESSION_FIELDS <= set(row)
             and set(row) <= SESSION_FIELDS | {'headType'}, 'Observed Session fingerprint shape differs')
        need(isinstance(row['id'], str) and row['id'].startswith('ses_') and row['id'] not in by_id
             and type(row['head']) is int and row['head'] >= 0 and type(row['eventCount']) is int
             and row['eventCount'] == row['head'] + 1 and isinstance(row['headEventID'], str)
             and bool(row['headEventID']) and row['encoding'] == 'canonical-json-array-id-seq-type-raw-data-lf'
             and all(digest(row[k]) for k in ('rawEventsSHA256', 'sealHash', 'headRawDataSHA256')),
             'Incomplete or duplicated observed Session boundary')
        if 'headType' in row:
            need(isinstance(row['headType'], str) and bool(row['headType']), 'Observed head type is absent')
        by_id[row['id']] = row['head']
    need(SESSION in by_id and by_id[SESSION] > PERMISSION_EVENT['seq']
         and all(by_id.get(sid) == head for sid, head in HISTORICAL_CHILDREN.items()),
         'Preserved source parent and three historical children are required')
    need(type(boundary.get('nativeInputsPending')) is int and boundary['nativeInputsPending'] >= 0,
         'Preserve the actual pending-input count without inferring terminality')
    return by_id

def descriptor(value, base=None):
    need(isinstance(value, dict) and {'path', 'bytes', 'sha256', 'mode'} <= set(value), 'Exact file descriptor required')
    path = PurePosixPath(value['path'])
    need(path.is_absolute() and str(path) == value['path'] and '..' not in path.parts
         and type(value['bytes']) is int and value['bytes'] > 0 and digest(value['sha256'])
         and type(value['mode']) is int and 0 <= value['mode'] <= 0o777
         and value['mode'] & 0o400 and not value['mode'] & 0o022, 'Preserved file descriptor differs')
    if base is not None:
        need(path.is_relative_to(PurePosixPath(base)), 'Preserved descriptor is outside its known directory')

def hosted_shape(value):
    directory = str(ROOT / 'hosted-review-receipts')
    expected_env = {'ORCHESTRA_REVIEW_CI_REQUIRED': '1', 'ORCHESTRA_REVIEW_CI_WORKTREE': CASE,
                    'ORCHESTRA_REVIEW_CI_DIRECTORY': directory, 'ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE': '/dev/null',
                    'ORCHESTRA_REVIEW_CI_GUARD_BASE': 'd9785b747627c52e97b7647e94872973fb840c80'}
    need(isinstance(value, dict) and value.get('required') is True and value.get('worktree') == CASE
         and value.get('receiptDirectory') == directory and value.get('env') == expected_env,
         'Hosted review must stay required with its original worktree and policy')
    descriptor(value['publicKey'])
    need(value['publicKey']['path'] == str(ROOT / 'operator/hosted-review-public-key'), 'Hosted public-key placement differs')
    envelopes = value.get('envelopes')
    need(isinstance(envelopes, list) and envelopes and len({e['path'] for e in envelopes}) == len(envelopes),
         'Actual retained hosted envelope roster is required')
    for item in envelopes:
        descriptor(item, directory)

def validate_source(value):
    need(value.get('sourceHost') == SOURCE_HOST and value.get('parentSessionID') == SESSION
         and value.get('projectID') == PROJECT and value.get('runtime') == RUNTIME,
         'Preserve exact source host and native runtime attribution')
    session_boundary(value['boundary'])
    need(value.get('sourceDatabaseInventorySHA256') == SOURCE_INVENTORY_SHA256,
         'The actual complete source inventory must remain separately pinned')
    policy = value.get('currentPolicy', {})
    need(policy.get('event') == PERMISSION_EVENT and isinstance(policy.get('rules'), list)
         and len(policy['rules']) == 13, 'The observed existing thirteen-rule policy is required')
    facts = value.get('nativeEvidence')
    need(isinstance(facts, list) and facts and len({(p['sessionID'], p['id']) for p in facts}) == len(facts),
         'Actual retained native evidence roster is required')
    session_ids = {r['id'] for r in value['boundary']['sessions']}
    for pin in facts:
        need(set(pin) == {'sessionID', 'id', 'seq', 'type', 'rawDataSHA256'} and pin['sessionID'] in session_ids
             and isinstance(pin['id'], str) and bool(pin['id']) and type(pin['seq']) is int and pin['seq'] >= 0
             and isinstance(pin['type'], str) and bool(pin['type']) and digest(pin['rawDataSHA256']),
             'Native evidence must preserve its real aggregate and raw-data pin')
    hosted_shape(value['hostedReview'])

def validate_restoration(host, mapping, restored, binding, mapping_sha, binding_sha):
    validate_host(host)
    need(mapping.get('schema') == 'sol-transport-recovery-map-r13'
         and restored.get('schema') == 'sol-current-state-restoration-r13'
         and binding.get('schema') == 'sol-transport-recovery-binding-r13', 'Exact r13 proof schemas required')
    for value in (binding, mapping, restored):
        validate_source(value)
    need(mapping['executionHost'] == restored['executionHost'] == host
         and restored['transportMapSHA256'] == mapping_sha and digest(mapping_sha)
         and restored['bindingSHA256'] == mapping['bindingSHA256'] == binding_sha and digest(binding_sha),
         'Actual r13 restoration/map/host bytes differ')
    for name in ('sourceHost', 'boundary', 'currentPolicy', 'nativeEvidence', 'hostedReview', 'sourceDatabaseInventorySHA256', 'pairedCheckpoint'):
        need(mapping[name] == restored[name] == binding[name], 'Restoration changed preserved source facts: ' + name)
    need(restored.get('nativeInputsCreated') is False and restored.get('nativeVerdictCreated') is False
         and type(restored.get('nativeInputsPending')) is int
         and restored['nativeInputsPending'] == binding['boundary']['nativeInputsPending'],
         'Restoration changed the observed native-input boundary')
    need(mapping.get('nativeBinary') == restored.get('nativeBinary'), 'Observed new-host native binary differs')
    descriptor(mapping['nativeBinary'])

def validate_binding(binding):
    need(binding.get('schema') == 'sol-transport-recovery-binding-r13', 'Exact r13 binding schema required')
    validate_source(binding)
    checkpoint = binding['pairedCheckpoint']
    need(digest(checkpoint.get('receiptSHA256')) and digest(checkpoint.get('ciphertextSHA256'))
         and isinstance(checkpoint.get('artifactZIP'), dict), 'Actual final checkpoint receipt and artifact pins required')
    artifact = checkpoint['artifactZIP']
    need(type(artifact.get('artifactID')) is int and artifact['artifactID'] > 0
         and type(artifact.get('bytes')) is int and artifact['bytes'] > 0 and digest(artifact.get('sha256')),
         'Actual artifact ZIP descriptor required')
    pair = checkpoint.get('pairedFiles')
    need(isinstance(pair, dict) and set(pair) == {'orchestra.sqlite', 'authoring.sqlite3'}, 'Exact restored database pair required')
    for item in pair.values():
        need(type(item.get('bytes')) is int and item['bytes'] > 0 and digest(item.get('sha256')), 'Actual paired database pin required')
    return binding

def verify_native(db, binding):
    """Read-only native facts. Never edits a row or creates an event."""
    need(db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()
         == (binding['boundary']['nativeInputsPending'],), 'Native pending inputs changed')
    observed = []
    for expected in binding['boundary']['sessions']:
        rows = db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq', (expected['id'],)).fetchall()
        need(rows and [r[1] for r in rows] == list(range(expected['head'] + 1)), 'Native event prefix range changed')
        checksum = hashlib.sha256()
        for row in rows:
            checksum.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
        last = rows[-1]
        actual = {'id': expected['id'], 'head': last[1], 'headEventID': last[0], 'eventCount': len(rows),
                  'rawEventsSHA256': checksum.hexdigest(), 'encoding': 'canonical-json-array-id-seq-type-raw-data-lf',
                  'sealHash': last[4], 'headRawDataSHA256': sha(last[3].encode())}
        if 'headType' in expected:
            actual['headType'] = last[2]
        need(actual == expected and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (expected['id'],)).fetchone() == (last[1],),
             'Native Session fingerprint or sequence counter changed')
        observed.append(actual)
    for pin in binding['nativeEvidence']:
        row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?', (pin['sessionID'], pin['id'])).fetchone()
        need(row is not None and row[:2] == (pin['seq'], pin['type']) and sha(row[2].encode()) == pin['rawDataSHA256'],
             'Retained plan/context/VALID/review/intent event changed')
    policy = binding['currentPolicy']
    row = db.execute('SELECT permission FROM session WHERE id=?', (SESSION,)).fetchone()
    need(row is not None and json.loads(row[0]) == policy['rules'], 'Native thirteen-rule projection changed')
    event = db.execute("SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND type='session.next.permission.changed.1' ORDER BY seq DESC LIMIT 1", (SESSION,)).fetchone()
    pin = policy['event']
    need(event is not None and event[:3] == (pin['id'], pin['seq'], pin['type']) and sha(event[3].encode()) == pin['rawDataSHA256']
         and json.loads(event[3]).get('permission') == policy['rules'], 'Latest native permission event changed')
    return observed

def read_descriptor(item):
    descriptor(item)
    path = Path(item['path'])
    need(path.resolve(strict=True) == path, 'Hosted evidence path must remain physical')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and stat.S_IMODE(before.st_mode) == item['mode'] and before.st_size == item['bytes']
             and before.st_size <= 64 * 1024 * 1024, 'Hosted evidence metadata changed')
        raw = stream.read(); after = os.fstat(stream.fileno())
    need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns)
         == (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns)
         and len(raw) == item['bytes'] and sha(raw) == item['sha256'], 'Hosted evidence bytes changed')
    return raw

def hosted_files(binding):
    value = binding['hostedReview']; hosted_shape(value)
    public = read_descriptor(value['publicKey'])
    for envelope in value['envelopes']:
        read_descriptor(envelope)
    return public
