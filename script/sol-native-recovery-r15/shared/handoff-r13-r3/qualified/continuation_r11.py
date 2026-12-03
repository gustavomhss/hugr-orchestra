#!/usr/bin/env python3
"""Bounded r11 operator. Import/prepare never contacts a native service.

Remote phases are deliberately separate from transport. The root operator must
use its qualified transport; this module contains no SSH or retry mechanism.
"""
import argparse
import base64
import contextlib
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import sqlite3
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
CASE = Path('/home/runner/work/hugr-orchestra/hugr-orchestra')
SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
RUNTIME = '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
RUNTIME_TREE = '5151455c82e888bcfdfd019fb46870326bf9de59'
CASE_HEAD = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
CASE_TREE = 'e31ac27d009ee9112a62ebce499f7f0b12225614'
SOURCE_HOST = {'runID': 46811122274, 'jobID': 143221740085, 'attempt': 1}
PLAN = 'evt_maestro_plan_revision_a1faf4f63f5fd5d5c1078ee440770361966820e6a504ac92182a2c9828bcc701'
CONTEXT = 'evt_maestro_context_780a5fd5905c6a6ac869252abac972a62f5849463070aa5b31dd8b75cd928587'
VALIDATION = 'evt_maestro_validation_1073f598c7957260d0bfcde861f923b9188ba883e451468bdf7cd5de81f0ffc0'
GRANT = 'evt_maestro_authorization_55512d65b98297afb0f21fd33c31345a5bf750f14504a167768eec40a4a57e88'
TOKEN = 'arm-9c59528e87ffa04cd249a27ec150be3d'
LABEL = 'SOL native TUI C7 correction v10 541ca9da'
INTENT_SHA = '29aca99641d3f1e0829f29b2db3ccb33e84129dd252769a4b401e5abeabdc932'
INTENT_HASH = '57a28729e8dc4125e68ffd98fd85b34a39ccff93ef4f025d2a32cc5925cc0adc'
PERMISSION_REQUEST_SHA = '1e8b70c25d38be0d291599978f15802130533e28077e0a64e51667c4809cee73'
CONFIG_SHA = 'a06c7f0f010baf6609b475724ae1e9e2840e0d02e2309a8cef7dcb53293a3ede'
INVENTORY_ROSTER_SHA = '22c0c86274231051e158d0550c293b3092ed3cf5a3878625f46e3b127df45524'
CASE_INDEX_SHA = '5a2de6ab3569b885513bfabdf3d3b27549c155b4dc000979861b5af51c15e98c'
CASE_REFS_SHA = 'd7449c15a1a0656f252ce2f57627279023e4ae608defef42b23236b522af6b66'
COMPLETION = ROOT / 'data/orchestra/maestro-arsenal/a848c24c22da392198b9cb537cd54580281ff97a4b7eb54ff50edecf52f81558' / PROJECT / 'completion'
OLD_TOKENS = ('arm-e83a7339a5cc27d800e9ea1ab1349f47', 'arm-af0518570b1bd29c3575c7bd948fd2a9')
WRITE_PATHS = ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts']
PARAMETERS = {
    'SOL_PLAN_HEAD': CASE_HEAD, 'SOL_PLAN_TREE': CASE_TREE,
    'SOL_BASE_SOURCE_BLOB': 'e1efeec56ffc06ecfadfd902911f1a42d6de13fd',
    'SOL_BASE_TEST_BLOB': '58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17',
    'SOL_GUARD_BASE': 'd9785b747627c52e97b7647e94872973fb840c80',
    'SOL_WORKTREE': str(CASE),
}
PREFIXES = (
    (SID, 7447, '1ad06d8f0ba382a09a096ff49539eb5e65269c6c6fce24ffa829b3721a4bcd20', '76f95a1a08417c0a1be781e724e25118ca4dfbb79e7e737960f277f2ea96271a'),
    ('ses_maestro_dispatch_f66b49765674129ba3f2e23d368b3a0b6717c9b735f11ef6d95972420d465a5f', 38, '962a6d041f74d5687946996c42c2f37aa846bba3dea93c85ca7786ad05c9d29b', '271de50e141312bb60c11d804eaa66409318c538e2f0bb4f322548cd93b12f31'),
    ('ses_maestro_dispatch_ea8350e12bc52d92e82e1292aedc3efb308571a7a00189059c321149e5046744', 125, '1f40d25f1d3e4af368a712f519984a438448128bb83eead5c56b656fa7434411', '27884e329376c018d7c02692dd2c1c9d917bc0538c78f96d59f72a1180ef929b'),
)
RECORDS = (
    (PLAN, 7284, 'maestro.plan_revision.recorded.3', '9d32167d6b238c7fe154533bc55f3c68656a367bb41ec04c7000c16ff60706e5'),
    (CONTEXT, 7297, 'maestro.context.recorded.2', '31729894de1060097541859405ad92462353a0a55edb574416e676615e5eacb1'),
    (VALIDATION, 7318, 'maestro.validation.recorded.3', 'ca372e0959e4ac399bd124bb7e128b1108b14132d2aadf5ff17d7fbccc3f084a'),
    ('evt_maestro_review_4e336eec7b55bae0857aeaebd100c05153c0168ee6ecaaaea9305fad75f01bc7', 7339, 'maestro.review.received.2', '25977ad43aea7453221178f40dc3579be018809b4f410fbbdeb4eb8254c1320c'),
    ('evt_maestro_approval_presentation_1561eec23051af59921a3452535c6d284de43f011f6b365e8dbacebbfa83a3ce', 7374, 'maestro.approval.presented.1', '8423601518cc3e605ff005d8aeeffe78d7cfbf56dc2caf4399e6a17f9e6024ae'),
    ('evt_235c8146f001VxHd0ls3ofnmT5', 7383, 'session.next.step.ended.2', '219d68b29b38a4e49929f7bdb24c5dc8eb5162c42f4e63c466e5a01b2cf38fcb'),
    ('evt_235cf5693001k482UjxwTQsfbP', 7384, 'session.next.prompt.admitted.1', '8471037fc65ed95c9f9f9d824742e77fe99262dfb21195c83b8073585a2e3350'),
    ('evt_maestro_approval_decision_4b5223ec294a896dffe9ba1815372a88576f4cac5ce8814e5ce7a53a62680ef5', 7395, 'maestro.approval.decided.1', '597c03c49b6026447292aae69e4f6f5f3f956fb6a273236fcda41baee82c02d2'),
    (GRANT, 7406, 'maestro.authorization.granted.1', '4de73e5b038d91baf8791810cee742bd0ced35fa635ce71e6c0d64d97295418e'),
    ('evt_235cfe815001V36jmjtDHr06QH', 7437, 'session.next.tool.called.1', 'e8f32580e486e934c7284631907d9197401b74a22ca062d593e904be14efa966'),
    ('evt_235cfe8510018tIQ0UEWPGSlhV', 7440, 'session.next.tool.failed.1', 'e4dd5986baae3cbd08d30dbe0705ebd88b6459f86676ead8258d4b82bc46e204'),
    ('evt_235d015870018PHKe6O45yDsCe', 7447, 'session.next.step.ended.2', '17b85540a0156f757a06bd99d184e86553825fd53fea1131b40c7a7e5bd608aa'),
)
OP = ROOT / 'operator/continuation-r11'
LIMIT = 16 * 1024 * 1024


class Hold(RuntimeError):
    pass


def need(ok, reason):
    if not ok:
        raise Hold(reason)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


NEW_CHILD = 'ses_maestro_dispatch_' + sha(GRANT.encode())


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False, separators=(',', ':')).encode()


def encode(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + '\n').encode()


def parse(raw):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            need(key not in result, 'Duplicate JSON key')
            result[key] = value
        return result
    def reject_constant(value):
        raise Hold('Nonfinite JSON number')
    return json.loads(raw, object_pairs_hook=unique, parse_constant=reject_constant)


def valid_hash(value):
    return isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) is not None


def regular(path, limit=LIMIT):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, 'Canonical physical file required')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as source:
        before = os.fstat(source.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1,
             'Expected owner single-link regular file')
        need(0 <= before.st_size <= limit, 'File exceeds bounded limit')
        raw = source.read(limit + 1)
        after = os.fstat(source.fileno())
    need((before.st_ino, before.st_size, before.st_mtime_ns) ==
         (after.st_ino, after.st_size, after.st_mtime_ns) and len(raw) == before.st_size,
         'File changed while reading')
    return raw, stat.S_IMODE(before.st_mode)


def descriptor(path, raw, mode=None):
    return {'path': str(path), 'bytes': len(raw), 'sha256': sha(raw), **({'mode': mode} if mode is not None else {})}


def verify_file(item):
    need(isinstance(item, dict) and valid_hash(item.get('sha256')) and type(item.get('bytes')) is int,
         'Malformed file descriptor')
    need(0 <= item['bytes'] <= 32 * 1024 * 1024, 'Bound file exceeds immutable read limit')
    raw, mode = regular(item['path'], max(LIMIT, item['bytes']))
    need(len(raw) == item['bytes'] and sha(raw) == item['sha256'], 'Bound file bytes changed')
    if 'mode' in item:
        need(mode == item['mode'], 'Bound file mode changed')
    return raw


def expected_permissions(include_new):
    rules = [{'permission': 'edit', 'pattern': str(COMPLETION), 'action': 'allow'}]
    for token in OLD_TOKENS + ((TOKEN,) if include_new else ()):
        for name in (token + '.json', token + '.json.lock', '.' + token + '-*.tmp'):
            rules.append({'permission': 'edit', 'pattern': str(COMPLETION / name), 'action': 'allow'})
    return rules


def arm_input():
    return {'name': 'relay-arm', 'arguments': {'action': 'arm', 'contract': {
        'sessionID': SID, 'label': LABEL, 'retryBudget': 3}}}


def task_input(intent):
    need(isinstance(intent, bytes) and len(intent) == 5681 and sha(intent) == INTENT_SHA, 'Frozen intent bytes changed')
    text = intent.decode('utf-8', errors='strict')
    need(sha(('backend\0' + text + '\0').encode()) == INTENT_HASH, 'Approved intent hash differs')
    return {'description': LABEL, 'prompt': text, 'subagent_type': 'backend', 'authorizationID': GRANT,
            'workflow': {'documentID': '894f3fb3-d039-4286-95b0-bc612a133ea1',
                         'planRevisionID': PLAN, 'parameters': dict(PARAMETERS)},
            'writePaths': list(WRITE_PATHS)}


def prompt_request(task):
    need(set(task) == {'description', 'prompt', 'subagent_type', 'authorizationID', 'workflow', 'writePaths'},
         'Task must contain exactly the six approved fields')
    prompt = (
        'Continue the already authorized V10 first dispatch in this same Session. '
        'The existing authorization is ' + GRANT + '. Reuse it; do not present a plan, record an approval, '
        'grant authorization again, or create a new intent. Historical V9 children and arms remain untouched.\n\n'
        '1. Describe relay-arm through maestro_arsenal_describe in this current Session and current Maestro agent.\n'
        '2. Execute maestro_arsenal_execute exactly once with this input (no chain or extra contract fields):\n' +
        json.dumps(arm_input(), ensure_ascii=False, indent=2) + '\n\n'
        '3. Require a successful native result whose actual returned token is exactly ' + TOKEN +
        '. If the describe, arm, token, or any native guard fails, stop and report HOLD. '
        'Do not substitute a token, change permissions, retry the arm, or dispatch any Task after failure.\n'
        '4. After that successful result, call the native task tool exactly once with the following six fields. '
        'Preserve prompt bytes, omit model/task_id/governed/armToken/directory/worktree, and keep writePaths order:\n' +
        json.dumps(task, ensure_ascii=False, indent=2) + '\n\n'
        '5. Let the native workflow guards and worker return determine the result. Report the actual return or HOLD '
        'without extra dispatches, reviews, test commands, approval/grant operations, or self-awarded qualification. '
        'The expected child is ' + NEW_CHILD + '. Never resume either historical V9 child.\n')
    return {'prompt': {'text': prompt}, 'delivery': 'queue', 'resume': True}


def validate_host(host):
    need(set(host) == {'runID', 'jobID', 'attempt', 'workflowSource', 'branch'}, 'Actual host tuple is incomplete')
    need(all(type(host[k]) is int and host[k] > 0 for k in ('runID', 'jobID', 'attempt')), 'Use positive actual host coordinates')
    need(host['runID'] != SOURCE_HOST['runID'], 'The ended source host cannot execute this continuation')
    need(isinstance(host['workflowSource'], str) and re.fullmatch('[a-f0-9]{40}', host['workflowSource']), 'Missing workflow source commit')
    need(host['branch'] == 'sol-v10-transport', 'Use the verified r11 workflow branch')


def validate_sources(mapping, proof, binding, host, mapping_sha, proof_sha, binding_sha, helper_sha):
    validate_host(host)
    need(mapping.get('schema') == 'sol-transport-recovery-map-r11', 'Wrong current mapping schema')
    need(proof.get('schema') == 'sol-current-state-restoration-r11', 'Wrong bootstrap proof schema')
    need(binding.get('schema') == 'sol-transport-recovery-binding-r11', 'Wrong restoration binding schema')
    need(valid_hash(mapping_sha) and valid_hash(proof_sha) and valid_hash(binding_sha) and valid_hash(helper_sha), 'Missing proof hashes')
    for value in (mapping, proof):
        need(value.get('executionHost') == host and value.get('sourceHost') == SOURCE_HOST, 'Host mapping differs')
        need(value.get('runtime') == {'commit': RUNTIME, 'tree': RUNTIME_TREE}, 'Runtime proof differs')
        need(value.get('case') == {'head': CASE_HEAD, 'tree': CASE_TREE}, 'Case proof differs')
        need(value.get('parentSessionID') == SID and value.get('projectID') == PROJECT, 'Session/project proof differs')
        need(value.get('bindingSHA256') == binding_sha, 'Binding proof hash differs')
        need(value.get('nativeInputsCreated') is False and value.get('nativeVerdictCreated') is False,
             'Bootstrap crossed the native input boundary')
    need(mapping.get('hostRoot') == str(ROOT) and mapping.get('caseDirectory') == str(CASE), 'Mapping placement differs')
    need(mapping.get('bootstrapControllerReadbackSHA256') == proof_sha and mapping.get('helperSHA256') == helper_sha,
         'Current mapping does not bind the bootstrap/helper bytes')
    need(binding.get('sourceHost') == SOURCE_HOST and binding.get('parentSessionID') == SID and binding.get('projectID') == PROJECT,
         'Restoration source binding differs')
    for value in (mapping, proof, binding):
        rows = value.get('boundary', {}).get('sessions')
        need(isinstance(rows, list) and len(rows) == 3 and len({x['id'] for x in rows}) == 3, 'Preserved Session roster differs')
        for sid, head, digest, seal in PREFIXES:
            row = next((x for x in rows if x['id'] == sid), {})
            need(row.get('head') == head and row.get('eventCount') == head + 1 and row.get('rawEventsSHA256') == digest
                 and row.get('sealHash') == seal and row.get('encoding') == 'canonical-json-array-id-seq-type-raw-data-lf',
                 'Frozen event prefix proof differs')
        rows = value.get('nativeEvidence')
        need(isinstance(rows, list) and len(rows) == len(RECORDS), 'Native evidence roster differs')
        for identity, seq, kind, digest in RECORDS:
            matches = [r for r in rows if r.get('id') == identity]
            need(len(matches) == 1 and all(matches[0].get(k) == v for k, v in
                 {'seq': seq, 'type': kind, 'rawDataSHA256': digest}.items()), 'Native authority raw hash differs')
    preservation = proof.get('preservation')
    required = {'nativeEventsUnchanged', 'nativeV10AuthorityUnchanged', 'historicalCohortManifestUnchanged',
                'recoveredIndexBytesUnchanged', 'refsUnchanged', 'approvedCleanCaseRestored',
                'historicalHeldOverlayBytesPreserved', 'parkedArmPreserved', 'failedV9ArmPreserved', 'absentV10ArmPreserved'}
    need(isinstance(preservation, dict) and required <= preservation.keys()
         and all(value is True for value in preservation.values()), 'Bootstrap preservation was not verified')
    need(proof.get('fullSourceFilesystemCaptureClaimed') is False
         and proof.get('finalHostIndexByteIdentityClaimed') is False, 'Unsupported full filesystem/index capture claim')
    need(proof.get('nativeInputsPending') == 0, 'Bootstrap has pending input')
    current_case = {'head': CASE_HEAD, 'tree': CASE_TREE, 'branch': 'DETACHED', 'indexSHA256': CASE_INDEX_SHA,
                    'refsSHA256': CASE_REFS_SHA, 'statusSHA256': sha(b''), 'overlays': []}
    need(all(value.get('currentCase') == current_case for value in (mapping, proof, binding)), 'Approved current case proof differs')
    need(mapping.get('configuration', {}).get('sha256') == CONFIG_SHA, 'Approved configuration changed')
    need(mapping.get('cohort') == proof.get('cohort') == binding.get('cohort')
         and mapping.get('cohort', {}).get('manifestSHA256') == '9c52a321c0835e1dfec1a71f321b7bb7ba468a524c98ce94a10b60f2b9677690',
         'Historical cohort provenance differs')
    need(mapping.get('supplement') == proof.get('supplement') == binding.get('supplement')
         and valid_hash(binding.get('supplement', {}).get('manifestSHA256')), 'Supplement provenance differs')


def validate_inventory(inventory, mapping_sha, proof_sha):
    need(inventory.get('schema') == 'sol-continuation-immutable-inventory-r11', 'Wrong immutable inventory schema')
    need(inventory.get('mappingSHA256') == mapping_sha and inventory.get('bootstrapProofSHA256') == proof_sha,
         'Inventory belongs to another mapping/proof')
    roster = {k: v for k, v in inventory.items() if k not in ('mappingSHA256', 'bootstrapProofSHA256')}
    need(sha(canonical(roster)) == INVENTORY_ROSTER_SHA, 'Exact preserved source roster changed')
    files = inventory.get('files')
    need(isinstance(files, list) and len(files) > 0 and len({x['path'] for x in files}) == len(files), 'Missing/duplicate immutable files')
    for item in files:
        path = Path(item['path'])
        need(path.is_absolute() and ROOT in path.parents and path.as_posix() == item['path']
             and '..' not in path.parts and valid_hash(item.get('sha256')) and type(item.get('bytes')) is int
             and item['bytes'] >= 0 and ('mode' not in item or
                  (type(item['mode']) is int and item['mode'] in (0o400, 0o600, 0o644))),
             'Malformed immutable file descriptor')
    indexed = {x['path']: x for x in files}
    for path in (ROOT / 'operator/orchestra.json', ROOT / 'config/orchestra/orchestra.json'):
        need(indexed.get(str(path), {}).get('sha256') == CONFIG_SHA, 'Both exact configuration files must be bound')
    arms = inventory.get('oldArms')
    need(isinstance(arms, list) and len(arms) == 2 and {x['token'] for x in arms} == set(OLD_TOKENS), 'Old arm roster differs')
    for arm in arms:
        need(type(arm.get('stateFileAbsent')) is bool and isinstance(arm.get('files'), list) and arm['files'], 'Old arm inventory incomplete')
        names = [x['file'] for x in arm['files']]
        need(len(set(names)) == len(names), 'Duplicate old arm file')
        for item in arm['files']:
            rel = PurePosixPath(item['file'])
            need(not rel.is_absolute() and '..' not in rel.parts and str(rel) == item['file'] and '\\' not in item['file']
                 and valid_hash(item.get('sha256')) and type(item.get('bytes')) is int and item['bytes'] >= 0
                 and type(item.get('mode')) is int, 'Malformed old arm descriptor')
        need(('state' not in names) == arm['stateFileAbsent'], 'Old arm absent-state claim differs')


def build_bundle(sources, host, intent, old_permissions_raw, permissions_raw, inventory_raw, operation_sha):
    # sources are exact raw bytes plus their explicit installed destination, never guessed from the old mapping.
    need(set(sources) == {'mapping', 'proof', 'binding', 'helper'}, 'Explicit current source roster required')
    values = {k: parse(v['raw']) for k, v in sources.items() if k != 'helper'}
    hashes = {k: sha(v['raw']) for k, v in sources.items()}
    validate_sources(values['mapping'], values['proof'], values['binding'], host,
                     hashes['mapping'], hashes['proof'], hashes['binding'], hashes['helper'])
    need(parse(old_permissions_raw) == {'permission': expected_permissions(False)}, 'Original seven ordered rules differ')
    need(sha(permissions_raw) == PERMISSION_REQUEST_SHA and parse(permissions_raw) == {'permission': expected_permissions(True)},
         'Only the exact authorized ten-rule request is permitted')
    inventory = parse(inventory_raw)
    validate_inventory(inventory, hashes['mapping'], hashes['proof'])
    task = task_input(intent)
    request_raw = json.dumps(prompt_request(task), ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode()
    need(valid_hash(operation_sha), 'Operator source digest missing')
    return {'schema': 'sol-first-dispatch-preparation-r11', 'host': host,
            'sessionID': SID, 'projectID': PROJECT, 'authorizationID': GRANT, 'expectedArm': TOKEN,
            'expectedChild': NEW_CHILD, 'operationSourceSHA256': operation_sha,
            'sources': {k: {**descriptor(v['path'], v['raw']), 'base64': base64.b64encode(v['raw']).decode()}
                        for k, v in sources.items()},
            'inventory': inventory, 'inventorySHA256': sha(inventory_raw),
            'inventoryBase64': base64.b64encode(inventory_raw).decode(),
            'task': task, 'requestBase64': base64.b64encode(request_raw).decode(), 'requestSHA256': sha(request_raw),
            'permissionRequestBase64': base64.b64encode(permissions_raw).decode(),
            'permissionRequestSHA256': PERMISSION_REQUEST_SHA, 'automaticRetryPermitted': False,
            'nativeInputSubmitted': False, 'qualificationReceipt': False}


def validate_bundle(bundle):
    need(bundle.get('schema') == 'sol-first-dispatch-preparation-r11', 'Wrong preparation schema')
    sources = {}
    for name, item in bundle['sources'].items():
        raw = base64.b64decode(item['base64'], validate=True)
        need(sha(raw) == item['sha256'] and len(raw) == item['bytes'], 'Prepared source bytes differ')
        sources[name] = {'path': item['path'], 'raw': raw}
    inventory = base64.b64decode(bundle['inventoryBase64'], validate=True)
    permissions = base64.b64decode(bundle['permissionRequestBase64'], validate=True)
    rebuilt = build_bundle(sources, bundle['host'], bundle['task']['prompt'].encode(),
                           canonical({'permission': expected_permissions(False)}), permissions, inventory,
                           bundle['operationSourceSHA256'])
    need(rebuilt == bundle, 'Preparation contains altered, missing or extra fields')
    paths = {k: Path(v['path']) for k, v in sources.items()}
    need(paths['proof'] == ROOT / 'operator/current-state-restoration-bootstrap-r11.json'
         and paths['binding'] == ROOT / 'operator/rehost-binding-r11.json'
         and paths['helper'] == ROOT / 'operator/sol-native-transport-recovery-r11.py', 'Installed proof/helper paths differ')
    need(paths['mapping'].is_absolute() and (ROOT / 'operator') in paths['mapping'].parents
         and '..' not in paths['mapping'].parts, 'Mapping must be explicitly placed under operator')
    return bundle


def utc_now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def write_once(path, raw):
    path = Path(path)
    need(path.parent.is_dir() and path.parent.resolve(strict=True) == path.parent, 'Output parent is not canonical')
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as target:
        target.write(raw)
        target.flush()
        os.fsync(target.fileno())
    directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise Hold('Native API redirect refused')


def api(path, raw=None):
    need(path.startswith('/api/session/'), 'Unexpected native API path')
    password, _ = regular(ROOT / 'server-password', 8192)
    auth = base64.b64encode(b'orchestra:' + password.strip()).decode()
    request = urllib.request.Request('http://127.0.0.1:1456' + path, data=raw,
        headers={'Authorization': 'Basic ' + auth, 'Content-Type': 'application/json'},
        method='POST' if raw is not None else 'GET')
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    with opener.open(request, timeout=30) as response:
        body = response.read(LIMIT + 1)
        need(len(body) <= LIMIT, 'Native response exceeds bound')
        return response.status, body, parse(body)


def get_data(path):
    status, raw, value = api(path)
    need(status == 200 and isinstance(value, dict) and 'data' in value, 'Unexpected GET response envelope')
    return value['data']


@contextlib.contextmanager
def database():
    connection = sqlite3.connect((ROOT / 'orchestra.sqlite').as_uri() + '?mode=ro', uri=True)
    connection.execute('PRAGMA query_only=ON')
    connection.execute('BEGIN')
    try:
        yield connection
    finally:
        connection.close()


def git(directory, *args):
    result = subprocess.run(['git', '--no-optional-locks', '--no-replace-objects', '-c', 'core.autocrlf=false',
        '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', '-C', str(directory), *args],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=20, check=False)
    need(result.returncode == 0 and len(result.stdout) <= LIMIT, 'Read-only Git observation failed')
    return result.stdout


def custody(now=None):
    ack = parse(regular(ROOT / 'checkpoint-ack.json', 1048576)[0])
    baseline = parse(regular(ROOT / 'baseline-accepted.json', 1048576)[0])
    return custody_values(ack, baseline, time.time() if now is None else now)


def custody_values(ack, baseline, now):
    need(ack.get('operatorFilesDurable') is True and isinstance(ack.get('checkpointID'), str)
         and re.fullmatch('[a-f0-9]{32}', ack['checkpointID']) and valid_hash(ack.get('ciphertextSHA256'))
         and type(ack.get('ciphertextBytes')) is int and ack['ciphertextBytes'] > 0, 'Incomplete durable checkpoint ACK')
    received = ack.get('receivedAt')
    need(type(received) in (int, float) and 0 <= now - received <= 900, 'Checkpoint ACK is stale or future-dated')
    need(isinstance(baseline.get('artifactID'), str) and re.fullmatch('[1-9][0-9]*', baseline['artifactID'])
         and valid_hash(baseline.get('artifactDigest')), 'Accepted baseline identity missing')
    return {k: ack[k] for k in ('checkpointID', 'ciphertextSHA256', 'ciphertextBytes', 'receivedAt', 'operatorFilesDurable')}


def check_host(bundle):
    need(sys.platform == 'linux', 'Remote operator phases require the real Linux host')
    need(sha(regular(Path(__file__).resolve())[0]) == bundle['operationSourceSHA256'], 'Installed operator source differs')
    for item in bundle['sources'].values():
        verify_file(item)
    host = bundle['host']
    execution = parse(regular(ROOT / 'operator/execution-source.json')[0])
    need(execution == {k: host[k] for k in ('runID', 'attempt', 'workflowSource', 'branch')}, 'Actual workflow/run identity differs')
    need(regular(ROOT / 'operator/actions-job-id', 1024)[0].decode().strip() == str(host['jobID']), 'Actual job marker differs')
    for key, expected in (('GITHUB_RUN_ID', host['runID']), ('GITHUB_RUN_ATTEMPT', host['attempt'])):
        if key in os.environ:
            need(os.environ[key] == str(expected), 'Inherited Actions identity conflicts')
    need((ROOT / 'runtime-ready').is_file() and not (ROOT / 'runtime-ready').is_symlink(), 'Runtime not ready')
    need(git(ROOT / 'runtime', 'rev-parse', 'HEAD').decode().strip() == RUNTIME
         and git(ROOT / 'runtime', 'rev-parse', 'HEAD^{tree}').decode().strip() == RUNTIME_TREE, 'Installed runtime pin differs')
    need(git(ROOT / 'runtime', 'status', '--porcelain=v1', '--untracked-files=all') == b'', 'Runtime checkout changed')


def check_immutable(bundle):
    for item in bundle['inventory']['files']:
        verify_file(item)
    verify_file(bundle['inventory']['currentCaseIndex'])
    binding = parse(base64.b64decode(bundle['sources']['binding']['base64'], validate=True))
    for name, digest in (('cohort-manifest.private.json', binding['cohort']['manifestSHA256']),
                         ('supplement-manifest.private.json', binding['supplement']['manifestSHA256'])):
        need(sha(regular(ROOT / 'operator/recovery-r11' / name)[0]) == digest, 'Installed source manifest changed')
    need(sha(git(CASE, 'show-ref', '--head')) == CASE_REFS_SHA, 'Approved case refs changed')
    for arm in bundle['inventory']['oldArms']:
        directory = ROOT / 'data/orchestra/relay' / PROJECT / 'arms' / arm['token']
        need(directory.resolve(strict=True) == directory, 'Historical arm directory changed')
        actual = sorted(p.relative_to(directory).as_posix() for p in directory.rglob('*') if p.is_file() or p.is_symlink())
        need(actual == sorted(x['file'] for x in arm['files']), 'Historical arm inventory changed')
        for item in arm['files']:
            verify_file({**item, 'path': str(directory / item['file'])})


def check_records(db):
    for sid, head, digest, seal in PREFIXES:
        checksum, count, last = hashlib.sha256(), 0, None
        for row in db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq', (sid, head)):
            checksum.update(json.dumps(list(row[:4]), ensure_ascii=False, separators=(',', ':')).encode() + b'\n')
            count += 1
            last = row
        need(count == head + 1 and last is not None and last[1] == head and last[4] == seal and checksum.hexdigest() == digest,
             'Preserved native history changed')
        if sid != SID:
            need(db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (sid,)).fetchone() == (head,), 'Historical child advanced')
    for identity, seq, kind, digest in RECORDS:
        row = db.execute('SELECT aggregate_id,seq,type,data FROM event WHERE id=?', (identity,)).fetchone()
        need(row is not None and row[:3] == (SID, seq, kind) and sha(row[3].encode()) == digest, 'Preserved authority event changed')
    need(db.execute('SELECT project_id,workspace_id,parent_id,directory,agent FROM session WHERE id=?', (SID,)).fetchone()
         == (PROJECT, None, None, str(CASE), 'maestro'), 'Parent Session placement/agent differs')
    need(db.execute("SELECT id FROM event WHERE aggregate_id=? AND type LIKE 'maestro.plan_revision.recorded.%' ORDER BY seq DESC LIMIT 1",
                    (SID,)).fetchone() == (PLAN,), 'A newer plan supersedes the grant binding')


def unused(db):
    need(db.execute('SELECT count(*) FROM session WHERE id=?', (NEW_CHILD,)).fetchone() == (0,), 'V10 child already exists')
    need(db.execute('SELECT count(*) FROM event WHERE aggregate_id=?', (NEW_CHILD,)).fetchone() == (0,), 'V10 child events already exist')
    need(db.execute("SELECT count(*) FROM event WHERE type LIKE 'maestro.dispatch.reserved.%' AND json_extract(data,'$.authorizationID')=?",
                    (GRANT,)).fetchone() == (0,), 'V10 grant is already reserved')
    for row in db.execute('SELECT type,data FROM event WHERE aggregate_id=? AND seq>7447', (SID,)):
        value = parse(row[1])
        need(row[0] == 'session.next.permission.changed.1', 'Unexpected native event since the retained boundary')
        need(value.get('permission') == expected_permissions(True), 'Unexpected permission event')
    for path in (COMPLETION / (TOKEN + '.json'), COMPLETION / (TOKEN + '.json.lock'),
                 ROOT / 'data/orchestra/relay' / PROJECT / 'arms' / TOKEN):
        need(not path.exists() and not path.is_symlink(), 'New arm already exists; reconcile without dispatch')
    need(not list(COMPLETION.glob('.' + TOKEN + '-*.tmp')), 'New arm temporary exists; reconcile')


def permission_state(db, wanted):
    row = db.execute('SELECT permission FROM session WHERE id=?', (SID,)).fetchone()
    need(row is not None and parse(row[0]) == wanted, 'Stored ordered permissions differ')
    event = db.execute("SELECT id,seq,data FROM event WHERE aggregate_id=? AND type='session.next.permission.changed.1' ORDER BY seq DESC LIMIT 1", (SID,)).fetchone()
    need(event is not None and parse(event[2]).get('permission') == wanted, 'Permission event/projection differs')
    return {'id': event[0], 'seq': event[1], 'rawDataSHA256': sha(event[2].encode())}


def preflight(bundle, expected_head, include_new):
    need(type(expected_head) is int and expected_head >= 7447, 'Supply the exact observed head')
    check_host(bundle)
    check_immutable(bundle)
    need(CASE.resolve(strict=True) == CASE and git(CASE, 'rev-parse', 'HEAD').decode().strip() == CASE_HEAD
         and git(CASE, 'rev-parse', 'HEAD^{tree}').decode().strip() == CASE_TREE, 'Case placement/pin differs')
    need(git(CASE, 'rev-parse', '--abbrev-ref', 'HEAD') == b'HEAD\n', 'Case must remain detached')
    need(git(CASE, 'status', '--porcelain=v1', '--untracked-files=all') == b'', 'Approved context is dirty')
    index = descriptor(CASE / '.git/index', regular(CASE / '.git/index', 32 * 1024 * 1024)[0])
    need(get_data('/api/session/active') == {}, 'Native runtime is active')
    session = get_data('/api/session/' + SID)
    need(isinstance(session, dict) and session.get('id') == SID and session.get('projectID') == PROJECT,
         'GET Session identity differs')
    need(session.get('agent') == 'maestro' and session.get('parentID') is None, 'GET Session agent/parent differs')
    wanted = expected_permissions(include_new)
    need(get_data('/api/session/' + SID + '/permission-rules') == wanted, 'GET ordered permissions differ')
    with database() as db:
        head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (SID,)).fetchone()[0]
        need(head == expected_head and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?', (SID,)).fetchone() == (head,), 'Session head advanced/projection differs')
        need(db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone() == (0,), 'Native input pending')
        need(db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone() == (0,)
             and db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,), 'Scheduler is active')
        check_records(db)
        unused(db)
        permission = permission_state(db, wanted)
    need(get_data('/api/session/active') == {}, 'Runtime became active during preflight')
    need(get_data('/api/session/' + SID + '/permission-rules') == wanted, 'Permissions changed during preflight')
    return {'head': head, 'permission': permission, 'caseIndex': index, 'custody': custody(),
            'immutableFilesVerified': len(bundle['inventory']['files']), 'oldArmsPreserved': True}


def identity_meta(bundle, bundle_sha):
    return {'schema': 'sol-first-dispatch-operator-r11', 'executionHost': bundle['host'], 'sessionID': SID,
            'bundleSHA256': bundle_sha, 'mappingSHA256': bundle['sources']['mapping']['sha256'],
            'bootstrapProofSHA256': bundle['sources']['proof']['sha256'], 'authorizationID': GRANT,
            'automaticRetryPermitted': False, 'qualificationReceipt': False}


def matching_permission_event(db, before_head):
    rows = list(db.execute('SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq>? ORDER BY seq', (SID, before_head)))
    need(len(rows) == 1 and rows[0][1] == before_head + 1 and rows[0][2] == 'session.next.permission.changed.1'
         and parse(rows[0][3]).get('permission') == expected_permissions(True), 'Permission outcome requires reconciliation')
    return {'id': rows[0][0], 'seq': rows[0][1], 'rawDataSHA256': sha(rows[0][3].encode())}


def permission_phase(bundle, bundle_sha, expected_head):
    attempt, result_path = OP / 'permissions-attempt.json', OP / 'permissions-result.json'
    need(not attempt.exists() and not attempt.is_symlink(), 'Permission attempt exists; observe without resubmitting')
    before = preflight(bundle, expected_head, False)
    need(expected_head == 7447, 'Unexpected events before first permission addition')
    raw = base64.b64decode(bundle['permissionRequestBase64'], validate=True)
    meta = {**identity_meta(bundle, bundle_sha), 'phase': 'permissions', 'before': before,
            'requestSHA256': PERMISSION_REQUEST_SHA, 'attemptedAt': utc_now(), 'postMayHaveBeenSent': True}
    write_once(attempt, encode(meta))
    result = {**meta, 'state': 'response-uncertain', 'postAttempted': False}
    try:
        preflight(bundle, expected_head, False)
        custody()  # immediately before the only POST
        result['postAttempted'] = True
        status, response, value = api('/api/session/' + SID + '/permission-rules', raw)
        write_once(OP / 'permissions-response.private.json', response)
        need(status == 200 and value == {'data': expected_permissions(True)}, 'Permission response differs')
        need(get_data('/api/session/' + SID + '/permission-rules') == expected_permissions(True), 'Permission readback differs')
        with database() as db:
            event = matching_permission_event(db, expected_head)
        after = preflight(bundle, event['seq'], True)
        result.update(state='permissions-confirmed', after=after, permissionEvent=event, responseSHA256=sha(response))
    except Exception as error:
        result['errorType'] = type(error).__name__
    write_once(result_path, encode(result))
    return result


def reconcile_permissions(bundle, bundle_sha, expected_head):
    attempt = parse(regular(OP / 'permissions-attempt.json')[0])
    need(all(attempt.get(k) == v for k, v in identity_meta(bundle, bundle_sha).items()), 'Permission marker belongs to another preparation')
    need(attempt.get('requestSHA256') == PERMISSION_REQUEST_SHA and attempt.get('before', {}).get('head') == 7447,
         'Permission attempt boundary differs')
    with database() as db:
        event = matching_permission_event(db, attempt['before']['head'])
    need(expected_head == event['seq'], 'Dispatch expected head must be the observed post-permission head')
    return event


def dispatch_phase(bundle, bundle_sha, expected_head):
    attempt, result_path = OP / 'dispatch-attempt.json', OP / 'dispatch-result.json'
    need(not attempt.exists() and not attempt.is_symlink(), 'Dispatch attempt exists; observe without resubmitting')
    permission_event = reconcile_permissions(bundle, bundle_sha, expected_head)
    before = preflight(bundle, expected_head, True)
    raw = base64.b64decode(bundle['requestBase64'], validate=True)
    meta = {**identity_meta(bundle, bundle_sha), 'phase': 'apply-first-dispatch', 'before': before,
            'permissionEvent': permission_event, 'permissionReconciledByActualReadback': True,
            'requestSHA256': sha(raw), 'attemptedAt': utc_now(), 'postMayHaveBeenSent': True}
    write_once(attempt, encode(meta))
    result = {**meta, 'state': 'response-uncertain', 'postAttempted': False, 'nativeInputSubmitted': False}
    try:
        preflight(bundle, expected_head, True)
        custody()
        result['postAttempted'] = True
        result['nativeInputSubmitted'] = None  # Transport uncertainty cannot establish non-admission.
        status, response, value = api('/api/session/' + SID + '/prompt', raw)
        write_once(OP / 'dispatch-response.private.json', response)
        data = value.get('data') if isinstance(value, dict) else None
        request = parse(raw)
        need(status in (200, 202) and isinstance(data, dict) and data.get('sessionID') == SID
             and isinstance(data.get('id'), str) and data['id'] and data.get('prompt') == request['prompt']
             and data.get('delivery') == 'queue' and type(data.get('admittedSeq')) is int and data['admittedSeq'] > expected_head,
             'Native prompt response requires reconciliation')
        result.update(state='native-input-admitted', nativeInputSubmitted=True, inputID=data['id'],
                      admittedSequence=data['admittedSeq'], responseSHA256=sha(response))
    except Exception as error:
        result['errorType'] = type(error).__name__
    write_once(result_path, encode(result))
    return result


def observe(bundle, bundle_sha):
    check_host(bundle)
    check_immutable(bundle)
    active = get_data('/api/session/active')
    wanted = expected_permissions(True)
    rules = get_data('/api/session/' + SID + '/permission-rules')
    request = parse(base64.b64decode(bundle['requestBase64'], validate=True))
    with database() as db:
        check_records(db)
        head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (SID,)).fetchone()[0]
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        rows = list(db.execute('SELECT id,seq,type,data FROM event WHERE aggregate_id=? AND seq>7447 ORDER BY seq', (SID,)))
        prompts, arms, tasks, failures = [], [], [], []
        for identity, seq, kind, raw in rows:
            data = parse(raw)
            brief = {'id': identity, 'seq': seq, 'type': kind}
            if kind == 'session.next.prompt.admitted.1' and data.get('prompt') == request['prompt']:
                prompts.append(brief)
            fact = data.get('structured', {}).get('nativeArsenal', {}) if isinstance(data.get('structured'), dict) else {}
            if kind == 'session.next.tool.progress.1' and fact.get('kind') == 'completion-arm' and fact.get('token') == TOKEN \
                    and fact.get('source') == 'native-host' and fact.get('projectID') == PROJECT and fact.get('directory') == str(CASE):
                arms.append(brief)
            if kind == 'session.next.tool.called.1' and data.get('tool') == 'task' and data.get('input', {}).get('authorizationID') == GRANT:
                tasks.append({**brief, 'exactApprovedInput': data['input'] == bundle['task']})
            if kind in ('session.next.tool.failed.1', 'session.next.step.failed.2'):
                failures.append(brief)
        reserved = db.execute("SELECT count(*) FROM event WHERE type LIKE 'maestro.dispatch.reserved.%' AND json_extract(data,'$.authorizationID')=?", (GRANT,)).fetchone()[0]
        child_head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (NEW_CHILD,)).fetchone()[0]
    permission_attempt = OP / 'permissions-attempt.json'
    permission_observation = 'not-attempted'
    if permission_attempt.exists():
        saved = parse(regular(permission_attempt)[0])
        need(saved.get('bundleSHA256') == bundle_sha, 'Permission marker belongs to another bundle')
        matching = [r for r in rows if r[1] == saved['before']['head'] + 1 and r[2] == 'session.next.permission.changed.1'
                    and parse(r[3]).get('permission') == wanted]
        permission_observation = 'matching-permission-event-and-current-rules' if len(matching) == 1 and rules == wanted else 'requires-reconciliation'
    with database() as db:
        stable = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (SID,)).fetchone() == (head,)
    ambiguous = (not stable or len(prompts) > 1 or len(arms) > 1 or len(tasks) > 1 or reserved > 1
                 or any(not x['exactApprovedInput'] for x in tasks) or permission_observation == 'requires-reconciliation')
    state = 'requires-reconciliation' if ambiguous else 'running' if active or pending else 'idle-observed'
    return {**identity_meta(bundle, bundle_sha), 'phase': 'observe', 'state': state, 'observedAt': utc_now(),
            'head': head, 'pendingInputs': pending, 'active': active, 'snapshotStable': stable,
            'permissionObservation': permission_observation, 'matchingPromptAdmissions': prompts,
            'successfulArmFacts': arms, 'taskCalls': tasks, 'reservationCount': reserved,
            'childSessionID': NEW_CHILD, 'childHead': child_head, 'nativeFailures': failures,
            'oldArmsPreserved': True, 'authorityRecordsUnchanged': True,
            'nativeSettlementAuthority': 'Only actual native workflow execution establishes a result; this observation creates no verdict.'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='phase', required=True)
    prepare = commands.add_parser('prepare', help='Offline request construction only; requires actual current host proofs')
    for name in ('mapping', 'proof', 'binding', 'helper', 'inventory'):
        prepare.add_argument('--' + name, required=True)
        prepare.add_argument('--' + name + '-sha256', required=True)
    prepare.add_argument('--mapping-host-path', required=True)
    for name in ('run', 'job', 'attempt'):
        prepare.add_argument('--' + name, type=int, required=True)
    for name in ('workflow-source', 'branch', 'intent', 'permissions-before', 'permissions-request', 'out'):
        prepare.add_argument('--' + name, required=True)
    for phase in ('permissions', 'apply-first-dispatch', 'observe'):
        command = commands.add_parser(phase)
        command.add_argument('--bundle', required=True)
        command.add_argument('--bundle-sha256', required=True)
        if phase != 'observe':
            command.add_argument('--expected-head', required=True, type=int)
        command.add_argument('--out', help='Optional new private result file; never overwritten')
    args = parser.parse_args()
    os.umask(0o077)
    if args.phase == 'prepare':
        sources = {}
        paths = {'mapping': args.mapping_host_path, 'proof': str(ROOT / 'operator/current-state-restoration-bootstrap-r11.json'),
                 'binding': str(ROOT / 'operator/rehost-binding-r11.json'), 'helper': str(ROOT / 'operator/sol-native-transport-recovery-r11.py')}
        for name in ('mapping', 'proof', 'binding', 'helper', 'inventory'):
            raw = regular(Path(getattr(args, name)))[0]
            need(sha(raw) == getattr(args, name + '_sha256'), 'Explicit source digest differs: ' + name)
            if name == 'inventory':
                inventory = raw
            else:
                sources[name] = {'path': paths[name], 'raw': raw}
        host = {'runID': args.run, 'jobID': args.job, 'attempt': args.attempt, 'workflowSource': args.workflow_source, 'branch': args.branch}
        bundle = build_bundle(sources, host, regular(Path(args.intent))[0], regular(Path(args.permissions_before))[0],
                              regular(Path(args.permissions_request))[0], inventory, sha(regular(Path(__file__).resolve())[0]))
        validate_bundle(bundle)
        raw = encode(bundle)
        write_once(Path(args.out), raw)
        print(json.dumps({'state': 'prepared-offline', 'path': args.out, 'bytes': len(raw), 'sha256': sha(raw),
                          'host': host, 'requestSHA256': bundle['requestSHA256'], 'nativeInputSubmitted': False}))
        return
    raw = regular(Path(args.bundle))[0]
    need(valid_hash(args.bundle_sha256) and sha(raw) == args.bundle_sha256, 'Preparation file digest differs')
    bundle = validate_bundle(parse(raw))
    if args.phase == 'observe':
        result = observe(bundle, args.bundle_sha256)
    else:
        need(sys.platform == 'linux', 'Mutation phases only run on the real Linux host')
        need(OP.parent.resolve(strict=True) == OP.parent, 'Operator parent is not canonical')
        if not OP.exists():
            OP.mkdir(mode=0o700)
        need(OP.is_dir() and OP.resolve(strict=True) == OP and not OP.stat().st_mode & 0o022, 'Unsafe operator directory')
        lock = os.open(OP / 'exclusive.lock', os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            function = permission_phase if args.phase == 'permissions' else dispatch_phase
            result = function(bundle, args.bundle_sha256, args.expected_head)
        finally:
            os.close(lock)
    if args.out:
        write_once(Path(args.out), encode(result))
    print(json.dumps(result, ensure_ascii=False, separators=(',', ':')))


if __name__ == '__main__':
    try:
        main()
    except (Hold, OSError, ValueError, sqlite3.Error, subprocess.SubprocessError) as error:
        # No HTTP body, password, environment value, or credential row is printed on failure.
        print(json.dumps({'state': 'HOLD', 'errorType': type(error).__name__,
                          'reason': str(error) if isinstance(error, Hold) else 'Operation failed; reconcile private state before any retry',
                          'automaticRetryPermitted': False}), file=sys.stderr)
        raise SystemExit(2)
