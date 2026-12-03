#!/usr/bin/env python3
"""Explicit, one-attempt renewal. The installed runtime and COLD evidence stay intact."""
import argparse
import base64
import contextlib
from datetime import datetime, timezone
import fcntl
import importlib
import json
import math
import os
from pathlib import Path
import shlex
import sqlite3
import stat
import subprocess
import sys
import time
import types

import renewal_evidence as evidence

ROOT = Path(evidence.ROOT)
SOURCE = Path(evidence.SOURCE)
OUT = Path(evidence.OUT)
DATABASE = ROOT / 'orchestra.sqlite'
AUTHORING = ROOT / 'data/orchestra/relay/6d2de99a197af9c167f4291bc31321b4dd341c0c/authoring.sqlite3'
COLD_SOURCE = ROOT / 'operator/credentials-source-r15'
RESTORE_SOURCE = ROOT / 'operator/transport-r15'
LEGACY_SOURCE = ROOT / 'operator/restore-primitives-r13'
SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
OWNER_SSH = Path('/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state/sol-ratified-ssh')
OWNER_SSH_SHA = '6afad101f34cbe593e6b15f5a447b6cbd59cdfa1f75404e1bcb6979d48eccad2'
LIMIT = 128 * 1024 * 1024
need = evidence.need


def regular(path, private=False, limit=LIMIT):
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Physical source path required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and stat.S_IMODE(before.st_mode) & (0o077 if private else 0o022) == 0
             and before.st_size <= limit, 'Owned bounded source required')
        raw = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
    metadata = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns')
    current = path.lstat()
    need(len(raw) == before.st_size and all(getattr(before, key) == getattr(after, key)
         == getattr(current, key) for key in metadata), 'Source changed during readback')
    return raw


def pinned(path, sha256, private=False):
    raw = regular(path, private)
    need(evidence.digest(sha256) and evidence.sha(raw) == sha256, 'Exact source digest required')
    return raw


def files_from(directory, sha256):
    raw = pinned(directory / 'source-manifest.json', sha256)
    files = {'source-manifest.json': raw}
    for row in json.loads(raw)['files']:
        name = row['path']
        evidence.safe_relative(name)
        need(name not in files, 'Duplicate source member')
        files[name] = pinned(directory / name, row['sha256'])
        need(len(files[name]) == row['bytes'], 'Source member size changed')
    return files


def packet_from(raw, manifest_sha):
    packet = evidence.canonical(raw)
    basic = {'schema', 'phase', 'sourceManifestSHA256', 'executionHost', 'qualificationSHA256'}
    need(packet['phase'] in ('inspect', 'apply')
         and set(packet) == basic | ({'inspectionSHA256'} if packet['phase'] == 'apply' else set())
         and packet['schema'] == evidence.SCHEMA and packet['sourceManifestSHA256'] == manifest_sha
         and evidence.digest(manifest_sha) and packet['executionHost'] == evidence.HOST
         and evidence.digest(packet['qualificationSHA256']), 'Exact authorized renewal packet required')
    if packet['phase'] == 'apply':
        need(evidence.digest(packet['inspectionSHA256']), 'Matching prior inspection digest required')
    return packet


def assets(packet):
    # These exact private files are staged separately before either operation.
    directory = SOURCE / 'inputs'
    proof = {name: json.loads(pinned(directory / (name + '.json'), digest, True))
             for name, digest in evidence.ARCHIVED_ASSETS.items()}
    authority, observation, refusal = (proof[name] for name in ('authority', 'observation', 'refusal'))
    need(authority['executionHost'] == observation['executionHost'] == refusal['host'] == evidence.HOST
         and authority['result']['state'] == 'terminal-without-review-receipt'
         and authority['result']['review'] is None and authority['readyForPresentation'] is False
         and authority['executionAuthorityCreated'] is False
         and authority['bindings']['validationRecordID'] == evidence.VALIDATION
         and authority['parentTerminalSequence'] == observation['parentHead'] == 7799
         and observation['eventPrefix'] == evidence.PREFIX and observation['active'] == {}
         and observation['pendingInputs'] == 0, 'Original no-receipt Standard review boundary differs')
    cold_bundle = json.loads(pinned(directory / 'cold.json', evidence.COLD_BUNDLE_SHA, True))
    restoration = json.loads(pinned(directory / 'restoration.json', evidence.RESTORATION_BUNDLE_SHA, True))
    qualification = json.loads(pinned(directory / 'qualification.json', packet['qualificationSHA256'], True))
    return cold_bundle, restoration, qualification, refusal


def exclusive(path, value):
    raw = evidence.encoded(value)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600), 'wb') as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
    return raw


def identity(path):
    info = path.lstat()
    need(path.resolve(strict=True) == path and stat.S_ISREG(info.st_mode)
         and info.st_uid == os.getuid() and info.st_nlink == 1, 'Physical owner database required')
    return {'device': info.st_dev, 'inode': info.st_ino, 'mode': stat.S_IMODE(info.st_mode),
            'uid': info.st_uid, 'gid': info.st_gid}


def session_projection(db, binding, refusal, q):
    """Bind the exact stopped review and full observed heads of the thirteen source Sessions."""
    rows = db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq', (SID,)).fetchall()
    raw = b''.join(json.dumps(list(row), ensure_ascii=False, separators=(',', ':')).encode() + b'\n' for row in rows)
    head = rows[-1]
    actual = {'throughSequence': head[1], 'eventCount': len(rows), 'lastEventID': head[0],
              'lastSealHash': head[4], 'rawEventsSHA256': evidence.sha(raw)}
    need(actual == evidence.PREFIX and [row[1] for row in rows] == list(range(7800))
         and head[2] == 'session.next.step.ended.2' and json.loads(head[3])['finish'] == 'stop'
         and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (SID,)).fetchone() == (7799,),
         'Actual terminal sealed parent prefix changed')
    need(not any(row[2].startswith('maestro.review.received.') and
                 json.loads(row[3]).get('validationRecordID') == evidence.VALIDATION for row in rows[7756:]),
         'A review receipt appeared and must be reconciled')
    for session, expected in ((SID, refusal['parent']), (refusal['reviewerSession'], refusal['reviewer'])):
        for identity, seq, kind, data in expected:
            row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?',
                             (session, identity)).fetchone()
            need(row is not None and row[:2] == (seq, kind) and json.loads(row[2]) == data,
                 'Original recorder refusal rows differ')
    source_sessions = []
    for original in binding['boundary']['sessions']:
        session = original['id']
        events = rows if session == SID else db.execute(
            'SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? ORDER BY seq', (session,)).fetchall()
        need(events and len(events) == events[-1][1] + 1, 'Current source Session history incomplete')
        digest = evidence.sha(b''.join(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode()
                                      + b'\n' for row in events))
        source_sessions.append({'id': session, 'head': events[-1][1], 'eventCount': len(events),
            'headEventID': events[-1][0], 'headType': events[-1][2], 'sealHash': events[-1][4],
            'headRawDataSHA256': evidence.sha(events[-1][3].encode()), 'rawEventsSHA256': digest,
            'encoding': 'canonical-json-array-id-seq-type-raw-data-lf'})
    need(len(source_sessions) == len({row['id'] for row in source_sessions}) == 13, 'Complete source roster required')
    # The noncredential table digest additionally covers full events for every
    # new review Session, including those outside the thirteen source Sessions.
    heads = list(db.execute('SELECT aggregate_id,seq FROM event_sequence ORDER BY aggregate_id'))
    return source_sessions, {'parentPrefix': actual, 'sourceSessions': source_sessions,
                             'allAggregateHeadsSHA256': evidence.sha(q.canonical(heads))}


def snapshot(context, refusal):
    q = context['q']
    before = identity(DATABASE)
    authoring = identity(AUTHORING)
    with contextlib.closing(sqlite3.connect(DATABASE.as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        sessions, semantic = session_projection(db, context['binding'], refusal, q)
    binding = {**context['binding'], 'boundary': {**context['binding']['boundary'], 'sessions': sessions}}
    database = q.snapshot(DATABASE, json.loads(context['files']['source-proof-v9.json']), binding)
    with contextlib.closing(sqlite3.connect(AUTHORING.as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        need(db.execute('PRAGMA quick_check').fetchall() == [('ok',)], 'Authoring database failed integrity')
        schema = list(db.execute('SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name'))
        tables = {name: q.table_digest(db, name) for (name,) in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")}
    need(database['journalMode'] == 'wal' and database['pendingInputs'] == 0
         and before == identity(DATABASE) and authoring == identity(AUTHORING), 'Store identity or idle state changed')
    for old_display_field in ('parentHead', 'currentChildHead', 'oldChildHead'):
        del database[old_display_field]
    semantic.update(databaseIdentity=before, authoringIdentity=authoring,
        authoringSchemaSHA256=evidence.sha(q.canonical(schema)), authoringTables=tables,
        nonCredentialDatabase={key: value for key, value in database.items() if key != 'credentials'})
    return semantic, database


def capture(cold_bundle, context, c, cold_proof, refusal, *, original):
    q = context['q']
    q.idle()
    actual = context['restorer'].verify_current(context, native_mode='prefix', idle=True)
    need(actual['proof'] == context['restorationProof'], 'Actual installed restoration differs')
    live = context['runtime'].capture_current(cold_bundle, actual['proof'], context)
    current = live if original else {**live, 'credentials': cold_proof['credentials']}
    c.verify_current(cold_bundle, actual['proof'], current, now=time.time(), require_valid=False,
        source_manifest_sha=evidence.COLD_MANIFEST, qualifier=context['qualifier'])
    semantic, database = snapshot(context, refusal)
    q.idle()
    need(live['credentials'] == database['credentials'] == context['runtime'].credential_rows()
         and live['cipherFile'] == context['runtime'].cipher_stat()
         and live['process'] == context['runtime'].process_readback(context, live['nativeBinary']),
         'Actual credential, cipher or Serve changed during operation readback')
    protected = {key: evidence.sha(evidence.encoded(actual[key]))
                 for key in ('currentState', 'filesystem', 'nativeBoundary')}
    return {'live': live, 'semantic': semantic, 'protected': protected}, database


def native(mode, source, context, boundary, *, key=None, inspection_sha=None):
    request = {'mode': mode, 'credentialID': evidence.CID, 'providerID': 'xai', 'label': evidence.LABEL,
               'keyMetadata': {'type': 'key'}, 'metadataSHA256': evidence.META_SHA,
               'beforeCiphertextSHA256': next(row['valueSHA256'] for row in boundary['live']['credentials']
                                              if row['id'] == evidence.CID)}
    if key is not None:
        request['key'] = key
    if inspection_sha is not None:
        request['inspectionSHA256'] = inspection_sha
    env = context['cold'].native_environment(context['binding'], evidence.HOST)
    result = subprocess.run([boundary['live']['nativeBinary']['path'], '--eval', source.decode()],
                            cwd=ROOT / 'runtime/packages/core', env=env, input=evidence.encoded(request),
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
    prefix = b'SOL_CREDENTIAL_REFRESH_R14='
    lines = [line[len(prefix):] for line in result.stdout.splitlines() if line.startswith(prefix)]
    need(result.returncode == 0 and len(lines) == 1 and len(lines[0]) < 16 * 1024,
         'Native renewal response uncertain; preserve the attempt')
    value = json.loads(lines[0])
    evidence.api_readback(value, mode)
    return value


def perform(packet, packet_raw, cold_bundle, context, c, files, cold_proof, refusal, frame):
    phase = packet['phase']
    before, before_db = capture(cold_bundle, context, c, cold_proof, refusal, original=True)
    common = {'schema': evidence.SCHEMA, 'executionHost': evidence.HOST,
        'sourceManifestSHA256': packet['sourceManifestSHA256'], 'nativeSourceSHA256': evidence.NATIVE_SHA,
        'originalColdGateSHA256': evidence.GATE_SHA, 'originalColdReceiptSHA256': evidence.COLD_RECEIPT_SHA,
        'priorReviewEvidenceSHA256': evidence.ARCHIVED_ASSETS, 'parentPrefix': evidence.PREFIX,
        'credentialID': evidence.CID, 'providerID': 'xai', 'label': evidence.LABEL, 'metadataSHA256': evidence.META_SHA,
        'nativeInputSubmitted': False, 'providerTurnSubmitted': False, 'runtimeRestarted': False,
        'coldReceiptRewritten': False, 'automaticRetryPermitted': False}
    attempt = exclusive(OUT / (phase + '-attempt.json'), {**common, 'phase': phase,
        'state': 'attempted', 'packetSHA256': evidence.sha(packet_raw)})
    source = files['native_refresh_r14.ts']
    q = context['q']
    if phase == 'inspect':
        api = native(phase, source, context, before)
        after, after_db = capture(cold_bundle, context, c, cold_proof, refusal, original=True)
        need(evidence.stable_snapshot(before) == evidence.stable_snapshot(after) and before_db == after_db,
             'Read-only inspection changed the installed state')
        name = 'inspection-readback.json'
        receipt = {**common, 'state': 'inspected-not-applied', 'snapshot': after,
                   'qualificationSHA256': packet['qualificationSHA256'],
                   'nativeInspectionReadback': api}
    else:
        inspection = evidence.canonical(pinned(OUT / 'inspection-readback.json', packet['inspectionSHA256'], True))
        need(all(inspection[key] == value for key, value in common.items())
             and inspection['state'] == 'inspected-not-applied'
             and inspection['qualificationSHA256'] == packet['qualificationSHA256']
             and evidence.stable_snapshot(inspection['snapshot']) == evidence.stable_snapshot(before)
             and inspection['snapshot']['live']['credentials'] == before['live']['credentials'],
             'Qualified unchanged inspection is required before apply')
        evidence.api_readback(inspection['nativeInspectionReadback'], 'inspect')
        expiry = frame['expiresAtEpoch']
        need(type(expiry) in (int, float) and math.isfinite(expiry)
             and expiry > cold_proof['candidateExpiresAtEpoch'], 'Renewal validity must advance')
        probe = q.probe(frame['key'], expiry)
        need(probe == evidence.PROBE, 'Original xAI provider and model probe required')
        prewrite, prewrite_db = capture(cold_bundle, context, c, cold_proof, refusal, original=True)
        need(evidence.stable_snapshot(prewrite) == evidence.stable_snapshot(before) and before_db == prewrite_db
             and expiry - time.time() >= evidence.MIN_VALIDITY, 'State or minimum validity changed before apply')
        changed = native(phase, source, context, prewrite, key=frame['key'], inspection_sha=packet['inspectionSHA256'])
        after_apply, after_apply_db = capture(cold_bundle, context, c, cold_proof, refusal, original=False)
        need(evidence.stable_snapshot(after_apply) == evidence.stable_snapshot(before),
             'Runtime or protected artifacts changed after apply')
        columns = q.same_id_delta(before_db, after_apply_db)
        verified = native('verify', source, context, after_apply, key=frame['key'])
        after, after_db = capture(cold_bundle, context, c, cold_proof, refusal, original=False)
        need(after_db == after_apply_db and evidence.stable_snapshot(after) == evidence.stable_snapshot(after_apply)
             and expiry - time.time() >= evidence.MIN_VALIDITY, 'Fresh native verification or validity differs')
        marker_raw = regular(OUT / 'native-update-attempt.json', True, 16 * 1024)
        marker = json.loads(marker_raw)
        need(marker['schema'] == 'sol-native-credential-refresh-attempt-r14'
             and marker['inspectionSHA256'] == packet['inspectionSHA256']
             and marker['credentialID'] == evidence.CID and marker['nativeUpdateCount'] == 1
             and marker['operation'] == 'Credential.Service.update(value)'
             and marker['beforeCiphertextSHA256'] == next(row['valueSHA256']
                 for row in before['live']['credentials'] if row['id'] == evidence.CID)
             and marker['metadataSHA256'] == evidence.META_SHA, 'Exclusive native attempt marker differs')
        name = 'refresh-readback.json'
        receipt = {**common, 'state': 'refreshed-existing-id', 'before': before, 'after': after,
                   'qualificationSHA256': packet['qualificationSHA256'],
                   'inspectionSHA256': packet['inspectionSHA256'], 'applyAttemptSHA256': evidence.sha(attempt),
                   'nativeUpdateAttemptSHA256': evidence.sha(marker_raw), 'changedCredentialColumns': columns,
                   'nativeInspectionReadback': inspection['nativeInspectionReadback'],
                   'nativeUpdateReadback': changed, 'freshProcessReadback': verified, 'providerProbe': probe,
                   'candidateExpiresAtEpoch': expiry, 'previousCandidateExpiresAtEpoch': cold_proof['candidateExpiresAtEpoch'],
                   'completedAt': datetime.now(timezone.utc).isoformat()}
        evidence.check_receipt(receipt, cold_proof, packet['sourceManifestSHA256'])
    raw = exclusive(OUT / name, receipt)
    return {'state': receipt['state'], 'bytes': len(raw), 'sha256': evidence.sha(raw),
            'executionHost': evidence.HOST, 'nativeInputSubmitted': False}


def run(manifest_sha, packet_sha):
    need(sys.platform.startswith('linux'), 'Actual hosted Linux required')
    files = files_from(SOURCE, manifest_sha)
    frame_raw = sys.stdin.buffer.read(256 * 1024 + 1)
    need(0 < len(frame_raw) <= 256 * 1024, 'Bounded private frame required')
    frame = json.loads(frame_raw)
    packet_raw = base64.b64decode(frame['packetB64'], validate=True)
    need(evidence.sha(packet_raw) == packet_sha, 'Exact packet digest required')
    packet = packet_from(packet_raw, manifest_sha)
    need(set(frame) == {'packetB64'} | ({'key', 'expiresAtEpoch'} if packet['phase'] == 'apply' else set()),
         'Credential candidate belongs to the private apply frame only')
    files_from(COLD_SOURCE, evidence.COLD_MANIFEST)
    sys.path.insert(0, str(COLD_SOURCE))
    entry = importlib.import_module('credential_cold_r15')
    c = importlib.import_module('credentials_r15')
    cold_bundle, restoration, qualification, refusal = assets(packet)
    context = entry.context_from_bundle(cold_bundle, restoration, COLD_SOURCE, evidence.COLD_MANIFEST,
        RESTORE_SOURCE, evidence.RESTORE_MANIFEST, LEGACY_SOURCE)
    evidence.verify_qualification(files, manifest_sha, qualification, context['qualifier'], c.unpack)
    cold_proof = c.validate_bundle(cold_bundle, context['restorationProof'],
        source_manifest_sha=evidence.COLD_MANIFEST, qualifier=context['qualifier'])
    need(cold_proof['executionHost'] == evidence.HOST and cold_proof['gateSHA256'] == evidence.GATE_SHA
         and cold_proof['receiptSHA256'] == evidence.COLD_RECEIPT_SHA, 'Original COLD origin differs')
    phase = packet['phase']
    if phase == 'inspect':
        OUT.mkdir(mode=0o700)
    info = OUT.lstat()
    need(OUT.resolve(strict=True) == OUT and stat.S_ISDIR(info.st_mode)
         and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700, 'Exclusive private operation directory required')
    lock = os.open(OUT / 'operation.lock', os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        need(not any(os.path.lexists(OUT / name) for name in (phase + '-attempt.json',
                 'native-update-attempt.json', 'refresh-readback.json')), 'Renewal already attempted; inspect private evidence')
        try:
            return perform(packet, packet_raw, cold_bundle, context, c, files, cold_proof, refusal, frame)
        except Exception:
            if os.path.lexists(OUT / (phase + '-attempt.json')):
                exclusive(OUT / (phase + '-failure.json'), {'schema': evidence.SCHEMA, 'executionHost': evidence.HOST,
                    'phase': phase, 'state': 'stopped-reconcile-without-retry',
                    'nativeUpdateMarkerExists': os.path.lexists(OUT / 'native-update-attempt.json')})
            raise
    finally:
        os.close(lock)


def owner(manifest_sha, packet_sha, packet_path, owner_source, qualification_path, operation_dir):
    own_files = files_from(Path(__file__).resolve().parent, manifest_sha)
    raw = pinned(packet_path, packet_sha, True)
    packet = packet_from(raw, manifest_sha)
    c_files = files_from(owner_source, evidence.COLD_MANIFEST)
    qualifier = types.ModuleType('qualified_renewal_qualifier')
    source = c_files['qualified_qualification_r13.py']
    need(evidence.sha(source) == evidence.QUALIFIER_SHA, 'Exact real Linux qualifier required')
    exec(compile(source, '<qualified-renewal-qualifier>', 'exec'), qualifier.__dict__)
    sys.path.insert(0, str(owner_source))
    c = importlib.import_module('credentials_r15')
    qualification = json.loads(pinned(qualification_path, packet['qualificationSHA256'], True))
    evidence.verify_qualification(own_files, manifest_sha, qualification, qualifier, c.unpack)
    pinned(OWNER_SSH, OWNER_SSH_SHA)
    need(os.access(OWNER_SSH, os.X_OK) and operation_dir.parent.resolve(strict=True) == operation_dir.parent,
         'Qualified owner attachment and new private output directory required')
    phase = packet['phase']
    frame = {'packetB64': base64.b64encode(raw).decode()}
    if phase == 'apply':
        primitive = types.ModuleType('qualified_renewal_owner')
        primitive.__file__ = str(owner_source / 'qualified_owner_r12.py')
        source = c_files['qualified_owner_r12.py']
        need(evidence.sha(source) == evidence.OWNER_SHA, 'Exact in-memory owner candidate reader required')
        exec(compile(source, primitive.__file__, 'exec'), primitive.__dict__)
        key, expiry = primitive.candidate()
        need(expiry > evidence.COLD_EXPIRY, 'Owner candidate expiry did not advance')
        frame.update(key=key, expiresAtEpoch=expiry)
    operation_dir.mkdir(mode=0o700)
    descriptor = {'schema': evidence.SCHEMA, 'phase': phase, 'executionHost': evidence.HOST,
                  'packetSHA256': packet_sha, 'automaticRetryPermitted': False}
    exclusive(operation_dir / 'attempt.json', descriptor)
    command = ['python3', str(SOURCE / 'credential_renew_r15.py'), 'run',
               '--manifest-sha256', manifest_sha, '--packet-sha256', packet_sha]
    try:
        result = subprocess.run([str(OWNER_SSH), str(evidence.HOST['runID']), shlex.join(command)],
                                input=evidence.encoded(frame), stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=1200)
        need(result.returncode == 0 and len(result.stdout) < 16384,
             'Remote phase uncertain; observe the original attempt')
        receipt = json.loads(result.stdout)
        need(set(receipt) == {'state', 'bytes', 'sha256', 'executionHost', 'nativeInputSubmitted'}
             and receipt['state'] == ('refreshed-existing-id' if phase == 'apply' else 'inspected-not-applied')
             and receipt['executionHost'] == evidence.HOST and receipt['nativeInputSubmitted'] is False
             and evidence.digest(receipt['sha256']) and type(receipt['bytes']) is int and receipt['bytes'] > 0,
             'Actual sanitized remote receipt descriptor required')
        exclusive(operation_dir / 'completion.json', {**descriptor, 'receipt': receipt})
        return receipt
    except Exception:
        exclusive(operation_dir / 'failure.json', {**descriptor, 'state': 'stopped-reconcile-without-retry'})
        raise


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('run', 'owner'))
    for name in ('manifest-sha256', 'packet-sha256'):
        parser.add_argument('--' + name, required=True)
    for name in ('packet', 'owner-source', 'qualification', 'operation-dir'):
        parser.add_argument('--' + name, type=Path)
    args = parser.parse_args()
    try:
        if args.mode == 'run':
            result = run(args.manifest_sha256, args.packet_sha256)
        else:
            result = owner(args.manifest_sha256, args.packet_sha256, args.packet, args.owner_source,
                           args.qualification, args.operation_dir)
        print(json.dumps(result))
    except Exception:
        print('Credential renewal stopped; reconcile private evidence before another action.', file=sys.stderr)
        raise SystemExit(2) from None


if __name__ == '__main__':
    main()
