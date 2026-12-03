"""R15 cold filesystem installation and read-only current guards.

All historical parser/ledger/runtime primitives are used through their verified
R2 module. No globals or frozen source bytes are changed. A new current index may
differ only in the first 24 bytes per v2 entry before current Task dispatch.
"""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import socket
import sqlite3
import stat
import sys
import zipfile

WRITE_PATHS = ('packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts')

def host_readback(h, binding):
    host = h.validate_host(binding['executionHost'])
    expected = {key: host[key] for key in ('runID', 'attempt', 'workflowSource', 'branch')}
    h.need(h.parse(h.regular(h.TRANSPORT / 'execution-source.json')[0]) == expected
           and h.regular(h.TRANSPORT / 'actions-job-id', 100)[0].decode().strip() == str(host['jobID']),
           'Actual current host markers differ')
    for key, value in (('GITHUB_RUN_ID', host['runID']), ('GITHUB_RUN_ATTEMPT', host['attempt']),
                       ('GITHUB_SHA', host['workflowSource']), ('GITHUB_REF_NAME', host['branch'])):
        h.need(os.environ.get(key) == str(value), 'Actual Actions environment differs')
    h.need(h.git(h.RUNTIME, 'rev-parse', 'HEAD').decode().strip() == binding['runtime']['commit']
           and h.git(h.RUNTIME, 'rev-parse', 'HEAD^{tree}').decode().strip() == binding['runtime']['tree']
           and h.git(h.RUNTIME, 'status', '--porcelain=v1', '--untracked-files=all') == b'',
           'Runtime identity or worktree differs')
    return host

def cold(h):
    h.need(sys.platform.startswith('linux') and h.ROOT.resolve(strict=True) == h.ROOT
           and h.CASE.resolve(strict=True) == h.CASE, 'Physical isolated Linux required')
    for path in (h.ROOT / 'orchestra.pid', h.ROOT / 'runtime-ready', h.ROOT / 'orchestra.sqlite',
                 h.ROOT / 'authoring.sqlite3', h.ROOT / 'operator/credential-cold-r15',
                 h.ROOT / 'operator/credential-rehydration-v10', h.ROOT / 'data/orchestra/credential.key'):
        h.need(not os.path.lexists(path), 'Cold installation boundary is occupied')
    with socket.socket() as sock:
        sock.settimeout(1)
        h.need(sock.connect_ex(('127.0.0.1', 1456)) != 0, 'Runtime already serves')

def overlay_payload(h, raw):
    h.need(len(raw) == 14565270
           and h.sha(raw) == 'b3c1662e45bf6b49fc90fa79151eea06f49f6bae5bb078030012694d8c5579f9',
           'Exact current overlay archive required')
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        infos = archive.infolist()
        h.need(len(infos) == 11 and len({row.filename for row in infos}) == 11
               and sum(row.file_size for row in infos) <= 32 * 1024 * 1024, 'Bounded complete overlay required')
        for row in infos:
            h.need(not row.is_dir() and not stat.S_ISLNK(row.external_attr >> 16)
                   and not row.flag_bits & 1 and row.compress_type == zipfile.ZIP_STORED,
                   'Unsupported overlay archive member')
        manifest_raw = archive.read('manifest.private.json')
        manifest = h.validate_overlay(manifest_raw)
        h.need({row.filename for row in infos} == {'manifest.private.json'} | {row['name'] for row in manifest['entries']},
               'Overlay archive roster differs')
        values = {}
        for row in manifest['entries']:
            data = archive.read(row['name'])
            h.need(len(data) == row['bytes'] and h.sha(data) == row['sha256'], 'Retained overlay member changed')
            values['overlay:' + row['name']] = data
    return manifest_raw, manifest, values

def compose(h, binding, base_raw, supplement_raw, overlay_raw):
    """Authenticate all source archives and resolve every destination before writes."""
    old = h._old['helper']
    overlay_manifest_raw, overlay, overlay_values = overlay_payload(h, overlay_raw)
    history_raw = overlay_values['overlay:payload/08-binding.json']
    h.need(h.sha(history_raw) == binding['historicalTransportBindingSHA256'], 'Actual historical transport differs')
    history = h.parse(history_raw); old.validate_binding(history)
    extra_raw, extra, extra_values = old.supplement_payload(supplement_raw, history)
    original_raw = extra_values['supplement:root-relative/operator/rehost-binding-r11.json']
    h.need(h.sha(original_raw) == old.LEGACY_BINDING_SHA, 'Historical reconstruction binding differs')
    legacy = old.load_legacy(h._old['directory'] / 'qualified')
    original = h.parse(original_raw); legacy.validate_binding(original)
    h.need(len(base_raw) == history['legacy']['archive']['bytes']
           and h.sha(base_raw) == history['legacy']['archive']['sha256'], 'Exact legacy archive required')
    payload = legacy.archive_payload(base_raw, original)
    rows = old.compose_entries(legacy, original, payload['baseEntries'], payload['extraEntries'], extra['entries'])
    rows += old.metadata_entries(payload['original'], payload['supplementRaw'], extra_raw)
    values = {'legacy:' + key: value for key, value in payload['values'].items()}
    values.update(extra_values); values.update(overlay_values)
    values.update({'metadata:legacy-cohort': payload['original'], 'metadata:legacy-supplement': payload['supplementRaw'],
                   'metadata:supplement': extra_raw, 'metadata:overlay': overlay_manifest_raw})
    redirected = []
    for row in rows:
        item = dict(row, origins=[dict(origin) for origin in row['origins']])
        if item['path'] == str(h.CASE / '.git/index'):
            h.need(item['sha256'] == old.INDEX_SHA and item['bytes'] == 2149336, 'Unique historical index differs')
            item['path'] = str(h.ROOT / 'operator/history-r15/source-46952562052/original-index-8172.raw')
            item['mode'] = 0o400; item['role'] = 'new-readonly-copy-of-historical-index'
        elif Path(item['path']).is_relative_to(old.TRANSPORT):
            item['path'] = str(h.ROOT / 'operator/history-r15/source-46870857460/transport-manifests'
                               / Path(item['path']).relative_to(old.TRANSPORT))
        redirected.append(item)
    for entry in overlay['entries']:
        redirected.append({key: entry[key] for key in ('path', 'bytes', 'sha256', 'mode', 'role')} |
                          {'origins': [{'archive': 'overlay', 'entry': entry['name'],
                            'originalTarget': entry['path'], 'rawSource': entry['source']}]})
    index = overlay['entries'][0]
    redirected.append({'path': str(h.TRANSPORT / 'source-case-index.raw'), 'bytes': index['bytes'],
        'sha256': index['sha256'], 'mode': 0o400, 'role': 'immutable-r15-current-index-baseline',
        'origins': [{'archive': 'overlay', 'entry': index['name'], 'originalTarget': index['path']}]})
    redirected.append({'path': str(h.TRANSPORT / 'overlay-manifest.private.json'), 'bytes': len(overlay_manifest_raw),
        'sha256': h.sha(overlay_manifest_raw), 'mode': 0o400, 'role': 'retained-overlay-manifest',
        'origins': [{'archive': 'metadata', 'entry': 'overlay', 'originalTarget': str(h.TRANSPORT / 'overlay-manifest.private.json')}]})
    config = next(row for row in redirected if row['path'] == str(h.ROOT / 'operator/orchestra.json'))
    redirected.append(dict(config, path=str(h.ROOT / 'config/orchestra/orchestra.json'), mode=0o600,
                           role='effective-configuration-copy', origins=[dict(row) for row in config['origins']]))
    merged = old.merge_entries(redirected)
    h.need(sum(row['path'] == str(h.CASE / '.git/index') for row in merged) == 1, 'Unique current index required')
    roster = {'schema': 'sol-restored-filesystem-roster-r15', 'checkpointSourceHost': binding['checkpointSourceHost'],
              'nativeProofHost': binding['nativeProofHost'], 'executionHost': binding['executionHost'],
              'overlayManifestSHA256': binding['overlay']['manifestSHA256'],
              'historicalTransportBindingSHA256': binding['historicalTransportBindingSHA256'],
              'membersCount': len(merged), 'members': merged, 'rosterSHA256': h.sha(h.encoded(merged))}
    return {'legacy': legacy, 'original': original, 'payload': payload, 'values': values, 'roster': roster}

def preflight_targets(h, composed):
    initial = None
    for row in composed['roster']['members']:
        path = Path(row['path'])
        h.need(path.is_absolute() and (path.is_relative_to(h.ROOT) or path.is_relative_to(h.CASE)),
               'Destination exceeds approved roots')
        h._old['helper'].payload_for(row, composed['values'])
        for ancestor in path.parents:
            if ancestor in (h.ROOT, h.CASE):
                break
            if os.path.lexists(ancestor):
                h.need(ancestor.is_dir() and not ancestor.is_symlink(), 'Target parent is not a physical directory')
        if path == h.CASE / '.git/index':
            h.need(initial is None and row['sha256'] == binding_index(h) and row['mode'] == 0o600,
                   'Captured current index descriptor differs')
            initial = h.hash_file(path)
        elif os.path.lexists(path):
            actual = h.hash_file(path)
            h.need(all(actual[key] == row[key] for key in ('bytes', 'sha256', 'mode')),
                   'Preexisting destination conflicts with retained bytes')
    h.need(initial is not None, 'Captured current index missing')
    return initial

def binding_index(h):
    return h._epoch.OBSERVED_SHA256

def install(h, binding, composed):
    h.validate_binding(binding); host_readback(h, binding); cold(h)
    h.need(h.git(h.CASE, 'rev-parse', 'HEAD').decode().strip() == binding['case']['head']
           and h.git(h.CASE, 'status', '--porcelain=v1', '--untracked-files=all') == b'',
           'Initial isolated case must be original and clean')
    h.need(not os.path.lexists(composed['original']['candidate']['path']), 'Diagnostic worktree already exists')
    before_index = preflight_targets(h, composed)
    h.write_new(h.TRANSPORT / 'filesystem-install-attempt.json', h.encoded({
        'schema': 'sol-filesystem-install-attempt-r15', 'executionHost': binding['executionHost'],
        'checkpointSourceHost': binding['checkpointSourceHost'], 'createdAt': h.now(),
        'bindingSHA256': h.sha(h.encoded(binding)), 'initialCheckoutIndex': before_index,
        'automaticRetryPermitted': False, 'nativeInputsCreated': False}))
    for row in composed['roster']['members']:
        path = Path(row['path'])
        if path == h.CASE / '.git/index' or path.exists():
            continue
        h.write_new(path, h._old['helper'].payload_for(row, composed['values']), row['mode'],
                    h.CASE if path.is_relative_to(h.CASE) else h.ROOT)
    h._old['helper'].restore_git(composed['legacy'], composed['original'], composed['payload'])
    index = h.CASE / '.git/index'
    row = next(item for item in composed['roster']['members'] if item['path'] == str(index))
    h.need(h.hash_file(index) == before_index, 'Fresh checkout index changed before cold captured-index install')
    temporary = h.CASE / '.git/index.r15-private-new'
    h.write_new(temporary, h._old['helper'].payload_for(row, composed['values']), 0o600, h.CASE)
    os.replace(temporary, index)
    fd = os.open(index.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    actual = h.hash_file(index)
    h.need(all(actual[key] == row[key] for key in ('bytes', 'sha256', 'mode')), 'Cold installed index differs')
    h.write_new(h.TRANSPORT / 'filesystem-manifest.private.json', h.encoded(composed['roster']))
    current = state(h, binding); cohort = verify_cohort_files(h, binding)
    h.need(current['currentCase'] == binding['currentCase'] and current['indexEpoch']['comparison']['changedEntries'] == 0,
           'Cold index must be byte-exact, not only semantically equivalent')
    result = {'schema': 'sol-filesystem-installation-r15', 'executionHost': binding['executionHost'],
        'checkpointSourceHost': binding['checkpointSourceHost'], 'nativeProofHost': binding['nativeProofHost'],
        'completedAt': h.now(), 'rosterSHA256': composed['roster']['rosterSHA256'], 'filesystem': current,
        'cohort': cohort, 'currentIndexRestoredLast': True, 'nativeDatabasesPrecreated': False,
        'runtimeStarted': False, 'nativeInputsCreated': False, 'automaticRetryPermitted': False}
    h.write_new(h.TRANSPORT / 'filesystem-installation.json', h.encoded(result))
    return result

def index_readback(h, binding):
    source, source_info = h._epoch.regular(h.TRANSPORT / 'source-case-index.raw', 0o400)
    actual, actual_info = h._epoch.regular(h.CASE / '.git/index', 0o600)
    h.need(source_info['sha256'] == binding['indexPolicy']['baselineSHA256']
           and source_info['bytes'] == binding['indexPolicy']['baselineBytes'], 'Immutable current-index baseline changed')
    comparison = h._epoch.compare_bytes(source, actual)
    return {'schema': 'sol-current-index-stat-readback-r15', 'executionHost': binding['executionHost'],
            'checkpointSourceHost': binding['checkpointSourceHost'], 'scope': 'before-first-current-Task',
            'source': source_info, 'current': actual_info, 'comparison': comparison,
            'comparatorSourceSHA256': binding['indexPolicy']['comparatorSourceSHA256'],
            'writer': 'unknown', 'canonicalIndexWritten': False}

def verify_case(h, binding):
    before = index_readback(h, binding)
    branch = h.git(h.CASE, 'rev-parse', '--abbrev-ref', 'HEAD').decode().strip()
    actual = {'head': h.git(h.CASE, 'rev-parse', 'HEAD').decode().strip(),
        'tree': h.git(h.CASE, 'rev-parse', 'HEAD^{tree}').decode().strip(),
        'branch': 'DETACHED' if branch == 'HEAD' else branch,
        'indexSHA256': before['current']['sha256'], 'refsSHA256': h.sha(h.git(h.CASE, 'show-ref', '--head')),
        'statusSHA256': h.sha(h.git(h.CASE, 'status', '--porcelain=v1', '--untracked-files=all')), 'overlays': []}
    expected = dict(binding['currentCase'], indexSHA256=actual['indexSHA256'])
    h.need(actual == expected and h.git(h.CASE, '-c', 'diff.autoRefreshIndex=false', 'diff', 'HEAD', '--') == b'',
           'Clean current case or immutable Git content differs')
    symbolic = []
    for line in h.git(h.CASE, 'for-each-ref', '--format=%(refname)\t%(symref)').decode().splitlines():
        name, _, target = line.partition('\t')
        if target:
            symbolic.append({'name': name, 'target': target})
    h.need(symbolic == binding['gitSymbolicRefs'], 'Preserved symbolic refs differ')
    h.need(index_readback(h, binding) == before, 'Read-only Git inspection changed current index')
    return actual, before

def hosted_files(h, binding):
    for path in (h.ROOT / 'operator/orchestra.json', h.ROOT / 'config/orchestra/orchestra.json'):
        h.read_exact(path, {'sha256': binding['configuration']['sha256']})
    for expected in [binding['hostedReview']['publicKey'], *binding['hostedReview']['envelopes'], binding['custodyRecipient']]:
        h.need(h.hash_file(expected['path']) == expected, 'Hosted review/custody source changed')
    return {'hostedReview': binding['hostedReview'], 'configurationSHA256': binding['configuration']['sha256'],
            'custodyRecipient': binding['custodyRecipient']}

def state(h, binding):
    legacy = h._old['helper'].load_legacy(h._old['directory'] / 'qualified')
    raw = h.read_exact(h.ROOT / 'operator/rehost-binding-r11.json', {'sha256': h._old['helper'].LEGACY_BINDING_SHA})
    original = h.parse(raw); legacy.validate_binding(original)
    current, epoch = verify_case(h, binding)
    hosted_files(h, binding)
    arms = legacy.verify_arms(original)
    v10 = h._old['helper'].verify_v10_ledger(legacy)
    candidate = Path(original['candidate']['path'])
    h.need(h.git(candidate, 'rev-parse', 'HEAD').decode().strip() == original['candidate']['commit']
           and h.git(candidate, 'rev-parse', 'HEAD^{tree}').decode().strip() == original['candidate']['tree']
           and h.git(candidate, 'status', '--porcelain=v1', '--untracked-files=all') == b'',
           'Preserved failed diagnostic differs')
    runtime = legacy.verify_runtime_objects(original)
    return {'currentCase': current, 'indexEpoch': epoch, 'configuration': binding['configuration'],
            'historicalArms': arms, 'retainedV10Arm': v10, 'runtimeObjectRecovery': runtime,
            'sourceDatabaseNotInspected': True, 'nativeTerminalClaimed': False}

def roster(h, binding):
    raw = h.regular(h.TRANSPORT / 'filesystem-manifest.private.json')[0]
    value = h.parse(raw)
    return h.validate_filesystem_manifest(value, binding)

def verify_cohort_files(h, binding, protected_only=False):
    value = roster(h, binding); excluded = []
    allowed = {str(h.CASE / '.git/index')} | {str(h.CASE / path) for path in WRITE_PATHS}
    for row in value['members']:
        if protected_only and row['path'] in allowed:
            excluded.append(row['path']); continue
        if row['path'] == str(h.CASE / '.git/index'):
            index_readback(h, binding); continue
        actual = h.hash_file(row['path'])
        h.need(all(actual[key] == row[key] for key in ('bytes', 'sha256', 'mode')), 'Protected filesystem member changed')
    if protected_only:
        h.need(set(excluded) == allowed, 'Protected-cohort Task exclusions differ')
    return {'schema': 'sol-filesystem-preservation-readback-r15', 'executionHost': binding['executionHost'],
            'checkpointSourceHost': binding['checkpointSourceHost'], 'sourceRosterSHA256': value['rosterSHA256'],
            'members': len(value['members']), 'exactByteMembers': len(value['members']) - len(excluded) - int(not protected_only),
            'currentIndexPolicy': None if protected_only else binding['indexPolicy'],
            'excludedCurrentTaskPaths': sorted(excluded), 'cleanCaseClaimed': False,
            'databaseRead': False, 'nativeTerminalClaimed': False}

def native_inputs(h, binding):
    facts = h.validate_facts(h.regular(h.TRANSPORT / 'native-boundary-facts.json')[0], binding)
    inventory = h.validate_inventory(h.regular(h.TRANSPORT / 'database-inventory.json')[0], facts)
    return inventory, facts

def verify_plan_prefix(h, rows, facts):
    parent = facts['parentBoundary']
    h.need(rows and [row[1] for row in rows] == list(range(parent['head'] + 1))
           and rows[-1][0] == parent['headEventID'] and rows[-1][2] == parent['headEventType']
           and rows[-1][4] == parent['sealHash'] and json.loads(rows[-1][3]).get('finish') == parent['finish'],
           'Original terminal plan boundary differs')
    digest = hashlib.sha256()
    for row in rows:
        digest.update(json.dumps(list(row), ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
    h.need(digest.hexdigest() == facts['sealedParentPrefixSHA256'],
           'Raw parent prefix with all seals differs')
    for pin in facts['preservedPlanAndCurrent']:
        row = rows[pin['seq']]
        h.need((row[0], row[2], row[4], h.sha(row[3].encode())) ==
               (pin['id'], pin['type'], pin['sealHash'], pin['rawDataSHA256']),
               'Original plan or CURRENT record differs')


def verify_native(h, db, binding, mode='prefix', idle=True, *, allow_current_task=False):
    h.need(mode in ('baseline', 'prefix') and type(idle) is bool and type(allow_current_task) is bool
           and (not allow_current_task or (mode == 'prefix' and idle is False)),
           'Explicit native verification mode and Task scope required')
    inventory, facts = native_inputs(h, binding)
    if mode == 'baseline':
        path = next(row[2] for row in db.execute('PRAGMA database_list') if row[1] == 'main')
        result = h._old['driver'].verify_native_baseline(h, Path(path), inventory, facts)
        projected = dict(result, schema='sol-complete-native-baseline-r15',
            algorithmSourceSHA256='0573956493444e4cc1a8fe1cce396d3043b2912be9d10ab64a02f5f6086bbdd4')
        h.need(projected == h.baseline_projection(inventory), 'Complete baseline projection differs')
        rows = db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq',
                          (h.SID, facts['parentBoundary']['head'])).fetchall()
        verify_plan_prefix(h, rows, facts)
        return projected
    current = []
    for expected in binding['boundary']['sessions']:
        rows = db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq',
                          (expected['id'], expected['head'])).fetchall()
        h.need(rows and [row[1] for row in rows] == list(range(expected['head'] + 1))
               and len(rows) == expected['eventCount'], 'Restored native event prefix range differs')
        digest = hashlib.sha256()
        for row in rows:
            digest.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
        last = rows[-1]
        h.need(last[0] == expected['headEventID'] and last[2] == expected['headType']
               and last[4] == expected['sealHash'] and h.sha(last[3].encode()) == expected['headRawDataSHA256']
               and digest.hexdigest() == expected['rawEventsSHA256'], 'Restored native event prefix changed')
        if expected['id'] == h.SID:
            verify_plan_prefix(h, rows, facts)
        tail = db.execute('SELECT id,seq,type,data FROM event WHERE aggregate_id=? ORDER BY seq DESC LIMIT 1',
                          (expected['id'],)).fetchone()
        sequence = db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (expected['id'],)).fetchone()
        h.need(tail and sequence == (tail[1],) and tail[1] >= expected['head'], 'Current aggregate frontier differs')
        current.append({'id': expected['id'], 'head': tail[1], 'headEventID': tail[0],
                        'headType': tail[2], 'headRawDataSHA256': h.sha(tail[3].encode())})
    for pin in binding['nativeEvidence']:
        row = db.execute('SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?', (pin['sessionID'], pin['id'])).fetchone()
        h.need(row and row[:2] == (pin['seq'], pin['type']) and h.sha(row[2].encode()) == pin['rawDataSHA256'],
               'Retained native record changed')
    permission = db.execute('SELECT permission FROM session WHERE id=?', (h.SID,)).fetchone()
    h.need(permission and json.loads(permission[0]) == binding['currentPolicy']['rules'], 'Existing permission projection changed')
    for (raw,) in db.execute("SELECT data FROM event WHERE aggregate_id=? AND seq>7704 AND type='session.next.tool.called.1'", (h.SID,)):
        h.need(allow_current_task or json.loads(raw).get('tool') not in ('Task', 'task'),
               'Pre-dispatch stat-cache guard ends at Task dispatch')
    pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
    enabled = db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone()[0]
    running = db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone()[0]
    h.need(enabled == running == 0 and (not idle or pending == 0), 'Pending/scheduled native boundary differs')
    parent = next(row for row in current if row['id'] == h.SID)
    h.need(not idle or parent['headType'] in ('session.next.step.ended.2', 'session.next.step.failed.2'),
           'Current parent is not terminal for an idle boundary')
    return {'schema': 'sol-current-native-prefix-readback-r15',
            'scope': 'post-dispatch-preserved-prefix-only' if allow_current_task else 'before-first-current-Task',
            'sourceBoundarySHA256': h.sha(h.encoded(binding['boundary'])),
            'sourceDatabaseInventorySHA256': binding['sourceDatabaseInventorySHA256'],
            'verifiedSourcePrefixes': len(current), 'sessions': current, 'nativeInputsPending': pending,
            'sealedParentPrefixSHA256': facts['sealedParentPrefixSHA256'],
            'enabledSchedules': enabled, 'runningSchedules': running, 'databaseOpenedReadOnly': True,
            'providerExecutionStarted': False, 'credentialRowsCompared': False, 'fullDatabaseBytesCompared': False}

def verify_authoring(h, path, inventory):
    with contextlib.closing(sqlite3.connect(Path(path).as_uri() + '?mode=ro&immutable=1', uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        h.need(db.execute('PRAGMA quick_check').fetchall() == [('ok',)], 'Source authoring database integrity differs')
        names = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        actual = {name: h._old['driver'].table_digest(db, name) for name in names}
        h.need(actual == inventory['authoringTables'], 'Complete source authoring tables differ')
    return {'tables': len(actual), 'databaseOpenedReadOnly': True}
