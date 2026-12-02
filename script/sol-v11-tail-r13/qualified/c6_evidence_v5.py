#!/usr/bin/env python3
"""C6 documentary delivery. Import is pure; CLI stages only on the bound Linux host.

This creates no native event, grants no permission and executes no C6/test/probe.
The input readback must already be produced by the qualified driver on this host.
"""
import base64
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import secrets
import sqlite3
import stat
import subprocess
import sys
import time
import urllib.parse
import urllib.request

ROOT = Path('/home/runner/work/_temp/sol-native-recovery')
CASE = Path('/home/runner/work/hugr-orchestra/hugr-orchestra')
SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
NEGATIVES = ['judge-lost-blocking', 'judge-lost-diff', 'judge-context-changed', 'terminal-command-swapped']
SOURCE_PINS = {
    'verify-sol-materialization-case.sh': ('driverSHA256', 'b77d34c80b4bbb77d56860ee8e7be9e0c253a86847908f00593c7b1abef44cca'),
    'verify-sol-materialization.ts': ('verifierSHA256', 'b0e728628af58761ca6b4ac00f650384e1a1695bc8ebefe8265c94f271f27557'),
    'verify-sol-workflow-catalog.ts': ('catalogSHA256', 'f00f47a5ee17eedebe074769c2d72841342f9cdf817efedb3fcbe47ba46d63bb'),
    'verify-sol-materialization-artifact.py': ('handoffVerifierSHA256', 'd8faae79aa2dc650de66dd09b2cc21cd27b70136f075e7c7c8c5410a70096883'),
}

class Refused(ValueError):
    pass

def need(ok, message):
    if not ok:
        raise Refused(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode()

def regular(path):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        need(stat.S_ISREG(info.st_mode), 'Nonregular evidence source')
        return stream.read()

def validate_readback(raw, bindings, case_head, case_tree):
    b = bindings
    need(b.get('sessionID') == SID and b.get('projectID') == PROJECT, 'Original Session/project differs')
    need(sha(raw) == b.get('c6ReadbackSHA256'), 'C6 hash differs')
    c6 = json.loads(raw)
    need((c6.get('result'), c6.get('nativePlanCompared'), c6.get('nativeSessionCompared')) ==
         ('PASS', b['planRevisionID'], SID), 'No matching actual native C6 PASS')
    control = c6['manifestControl']
    need(control['runtimeHead'] == b['runtimeRevision'] and control['current'] == {'head': case_head, 'tree': case_tree},
         'C6 runtime/case differs')
    need(tuple(str(control['actions'][k]) for k in ('run', 'job', 'attempt')) ==
         tuple(str(b[k]) for k in ('hostRun', 'hostJob', 'hostAttempt')), 'C6 host differs')
    for field, expected in SOURCE_PINS.values():
        need(control.get(field) == expected, 'C6 source pin differs')
    catalog = c6['nativeCatalogDiscovery']
    need(catalog['result'] == 'PASS' and catalog['planID'] == b['planRevisionID'] and
         catalog['sessionID'] == SID and catalog['projectID'] == PROJECT and
         catalog['caseHead'] == case_head and catalog['caseTree'] == case_tree and
         catalog['afterSeq'] == b['catalogAfterSeq'] and catalog['callEventID'] == b['catalogCallEventID'],
         'C6 catalog bindings differ')
    need(catalog['afterSeq'] < catalog['call']['seq'] < catalog['success']['seq'] < catalog['plan']['seq'],
         'Catalog does not precede plan')
    pins = c6['nativeCatalogPinControls']
    need((pins['planID'], pins['sessionID'], pins['caseHead'], pins['caseTree']) ==
         (b['planRevisionID'], SID, case_head, case_tree), 'Catalog-control scope differs')
    call, sequence, restored = (pins[k] for k in ('changedCallEvent', 'changedAfterSeq', 'restored'))
    need(call['afterSeq'] == b['catalogAfterSeq'] and call['callEventID'] != b['catalogCallEventID'] and
         call['result'] == 'REJECTED_AT_PINNED_CATALOG_WINDOW', 'Missing isolated call-only refusal')
    need(sequence['callEventID'] == b['catalogCallEventID'] and sequence['afterSeq'] == catalog['call']['seq'] and
         sequence['afterSeq'] != b['catalogAfterSeq'] and sequence['result'] == 'REJECTED_AT_PINNED_CATALOG_WINDOW',
         'Missing isolated sequence-only refusal')
    need(restored == {'result': 'PASS', 'afterSeq': b['catalogAfterSeq'], 'callEventID': b['catalogCallEventID']},
         'Original catalog pair was not restored')
    need(c6.get('negativeControls') == NEGATIVES, 'Four exact Sprint substitution refusals are missing')
    return c6

def control_map(c6):
    result = [
        {'name': 'call-only', 'pointer': '/nativeCatalogPinControls/changedCallEvent',
         'observed': c6['nativeCatalogPinControls']['changedCallEvent']},
        {'name': 'sequence-only', 'pointer': '/nativeCatalogPinControls/changedAfterSeq',
         'observed': c6['nativeCatalogPinControls']['changedAfterSeq']},
    ]
    result.extend({'name': name, 'pointer': '/negativeControls/' + str(index), 'observed': name}
                  for index, name in enumerate(NEGATIVES))
    return result

def get_api(path):
    password = regular(ROOT / 'server-password').decode().strip()
    authorization = base64.b64encode(('orchestra:' + password).encode()).decode()
    request = urllib.request.Request('http://127.0.0.1:1456' + path, headers={'Authorization': 'Basic ' + authorization})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.load(response)

def glob_match(value, pattern):
    def units(text):
        raw = text.encode('utf-16-le', errors='surrogatepass')
        return ''.join(chr(raw[i] + 256 * raw[i+1]) for i in range(0, len(raw), 2))
    value, pattern = (units(text.replace('\\', '/')) for text in (value, pattern))
    def match(candidate):
        expression = ''.join('.*' if c == '*' else '.' if c == '?' else re.escape(c) for c in candidate)
        return re.fullmatch(expression, value, flags=re.DOTALL) is not None
    return match(pattern) or (pattern.endswith(' *') and match(pattern[:-2]))

def effect(rules, action, resource):
    for rule in reversed(rules):
        if glob_match(action, rule['action']) and glob_match(resource, rule['resource']):
            return rule['effect']
    return 'ask'

def registered_permissions():
    response = get_api('/api/agent?' + urllib.parse.urlencode({'location[directory]': str(CASE)}))
    need(Path(response['location']['directory']).resolve() == CASE, 'Registered agent location differs')
    lucy = [item for item in response['data'] if item.get('id') == 'lucy']
    need(len(lucy) == 1 and isinstance(lucy[0].get('permissions'), list), 'Missing unique Lucy permissions')
    rules = lucy[0]['permissions']
    need(all(all(isinstance(rule.get(k), str) for k in ('action', 'resource', 'effect')) for rule in rules),
         'Invalid permission rule shape')
    directories = {rule['resource'][:-2] for rule in rules if rule['action'] == 'external_directory' and
                   rule['effect'] == 'allow' and rule['resource'].endswith('/tool-output/*')}
    need(directories == {str(ROOT / 'data/orchestra/tool-output')}, 'Native saved-output directory differs')
    return Path(next(iter(directories))), rules

def destination_fd(directory):
    need(directory.is_absolute() and '..' not in directory.parts, 'Noncanonical destination')
    fd = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in directory.parts[1:]:
            child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = child
        need(directory.resolve(strict=True) == directory and os.fstat(fd).st_uid == os.getuid(), 'Destination owner/path differs')
        return fd
    except Exception:
        os.close(fd)
        raise

def observe(fd, name, expected):
    try:
        source_fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
    except FileNotFoundError:
        return None
    with os.fdopen(source_fd, 'rb') as stream:
        info = os.fstat(stream.fileno())
        need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.getuid(), 'Unsafe staged file')
        raw = stream.read()
        need(sha(raw) == expected and stat.S_IMODE(info.st_mode) == 0o400, 'Staged content or mode differs')
        return {'file': name, 'bytes': len(raw), 'sha256': expected, 'mode': '0400', 'regular': True}

def install(fd, name, raw):
    observed = observe(fd, name, sha(raw))
    if observed is not None:
        return observed
    temporary = '.c6-stage-' + secrets.token_hex(16) + '.tmp'
    target_fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=fd)
    try:
        with os.fdopen(target_fd, 'wb') as target:
            target.write(raw)
            target.flush()
            os.fchmod(target.fileno(), 0o400)
            os.fsync(target.fileno())
        try:
            os.link(temporary, name, src_dir_fd=fd, dst_dir_fd=fd, follow_symlinks=False)
        except FileExistsError:
            pass
    finally:
        os.unlink(temporary, dir_fd=fd)
    return observe(fd, name, sha(raw))

def stage(payload):
    need(sys.platform.startswith('linux'), 'C6 delivery runs only on the actual Linux host')
    b = payload['bindings']
    for field in ('runtimeRevision', 'caseHead', 'caseTree'):
        need(re.fullmatch('[a-f0-9]{40}', str(payload.get(field, b.get(field, '')))), 'Missing actual Git pin')
    case_head, case_tree = payload['caseHead'], payload['caseTree']
    need(regular(ROOT / 'restore-verified') and regular(ROOT / 'runtime-ready'), 'Runtime is not ready')
    need(regular(ROOT / 'operator/actions-job-id').decode().strip() == str(b['hostJob']), 'Installed Actions job differs')
    ack = json.loads(regular(ROOT / 'checkpoint-ack.json'))
    need(ack.get('operatorFilesDurable') is True and 0 <= time.time() - ack['receivedAt'] <= 900, 'No fresh durable checkpoint ACK')
    baseline = json.loads(regular(ROOT / 'baseline-accepted.json'))
    need(re.fullmatch('[1-9][0-9]*', str(baseline.get('artifactID', ''))) and
         re.fullmatch('[a-f0-9]{64}', baseline.get('artifactDigest', '')), 'Baseline custody not accepted')
    for directory, revision, expected in ((ROOT / 'runtime', 'HEAD', b['runtimeRevision']),
                                           (CASE, 'HEAD', case_head), (CASE, 'HEAD^{tree}', case_tree)):
        actual = subprocess.check_output(['git', '-C', str(directory), 'rev-parse', revision], text=True).strip()
        need(actual == expected, 'Installed Git pin differs')
    readback_path, attempt_path = (Path(payload[key]) for key in ('readbackPath', 'attemptPath'))
    for path in (readback_path, attempt_path):
        need(path.is_absolute() and path.is_relative_to(ROOT / 'operator') and path.resolve(strict=True) == path,
             'C6 source is outside the canonical operator area')
    raw = regular(readback_path)
    c6 = validate_readback(raw, b, case_head, case_tree)
    attempt_raw = regular(attempt_path)
    attempt = json.loads(attempt_raw)
    need(attempt.get('state') == 'passed' and attempt.get('returnCode') == 0 and
         tuple(str(attempt[k]) for k in ('runID', 'jobID', 'attempt')) ==
         tuple(str(b[k]) for k in ('hostRun', 'hostJob', 'hostAttempt')) and
         attempt['planRevisionID'] == b['planRevisionID'] and attempt['catalogAfterSeq'] == b['catalogAfterSeq'] and
         attempt['catalogCallEventID'] == b['catalogCallEventID'], 'C6 attempt metadata differs')
    need(datetime.datetime.fromisoformat(attempt['endedAt']).tzinfo is not None, 'Missing C6 end timestamp')
    with sqlite3.connect((ROOT / 'orchestra.sqlite').as_uri() + '?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?', (SID,)).fetchone()[0]
        need(type(payload['expectedHead']) is int and head == payload['expectedHead'], 'Parent head changed before C6 delivery')
        need(db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0] == 0, 'Input is pending')
        plan = db.execute('SELECT seq FROM event WHERE aggregate_id=? AND id=?', (SID, b['planRevisionID'])).fetchone()
        context = db.execute('SELECT seq FROM event WHERE aggregate_id=? AND id=?', (SID, b['contextRecordID'])).fetchone()
        need(plan is not None and context is not None and plan[0] < context[0] <= head, 'Current native plan/context absent')
        need(db.execute("SELECT count(*) FROM event WHERE aggregate_id=? AND seq>? AND id LIKE 'evt_maestro_validation_%'",
                        (SID, plan[0])).fetchone()[0] == 0, 'C6 delivery must precede validation for this plan')
    active = get_api('/api/session/active')
    # Match the existing native observer response shape; never create or resume a turn.
    need(isinstance(active, dict) and active.get('data', active) == {}, 'Native sessions are not idle')
    destination, rules = registered_permissions()
    prefix = 'sol-c6-' + '-'.join(str(b[k]) for k in ('hostRun', 'hostJob', 'hostAttempt')) + '-' + sha(raw)[:16]
    files = {prefix + '.readback.json': raw, prefix + '.attempt.json': attempt_raw}
    fixture = ROOT / 'runtime/modules/maestro/coordination/test/fixture'
    for source, (_, expected) in SOURCE_PINS.items():
        source_raw = regular(fixture / source)
        need(sha(source_raw) == expected, 'Installed qualified C6 source changed')
        files[prefix + '.' + source] = source_raw
    manifest_name = prefix + '.manifest.json'
    for name in [*files, manifest_name]:
        need(effect(rules, 'read', str(destination / name)) == 'allow' and
             effect(rules, 'external_directory', str(destination / name)) == 'allow', 'Native Lucy profile cannot read staged C6')
    with (ROOT / 'operator/c6-evidence-stage.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        fd = destination_fd(destination)
        try:
            for name, content in files.items():
                observe(fd, name, sha(content))
            observed = [{**install(fd, name, content), 'path': str(destination / name)} for name, content in files.items()]
            manifest = {'schema': 'sol-c6-evidence-stage-v1', 'kind': 'operator-documentary-copy',
                        'observedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                        'runtimeRevision': b['runtimeRevision'], 'hostRun': b['hostRun'], 'hostJob': b['hostJob'],
                        'hostAttempt': b['hostAttempt'], 'sessionID': SID, 'projectID': PROJECT,
                        'planRevisionID': b['planRevisionID'], 'contextRecordID': b['contextRecordID'],
                        'caseHead': case_head, 'caseTree': case_tree, 'parentHeadBeforeValidation': head,
                        'catalogAfterSeq': b['catalogAfterSeq'], 'catalogCallEventID': b['catalogCallEventID'],
                        'readbackPath': str(destination / (prefix + '.readback.json')), 'readbackSHA256': sha(raw),
                        'reviewerReadableOutputDirectory': str(destination), 'files': observed,
                        'requiredControlEvidence': control_map(c6), 'restoredCatalogPair': c6['nativeCatalogPinControls']['restored'],
                        'profileAccess': {'source': 'GET /api/agent for the actual case; effective registered Lucy profile',
                                          'allFilesReadAllowed': True, 'allFilesExternalDirectoryAllowed': True},
                        'nativeEventsCreated': False, 'permissionChanges': False,
                        'claim': 'Exact existing driver output and source copies; not a new native review or qualification receipt.'}
            existing_manifest = destination / manifest_name
            if existing_manifest.exists():
                # Reconcile a completed earlier delivery after a transport interruption.
                # Preserve only its timestamp; every other field must still match exactly.
                prior = json.loads(regular(existing_manifest))
                stamp = datetime.datetime.fromisoformat(prior['observedAt'])
                need(stamp.tzinfo is not None and stamp <= datetime.datetime.now(datetime.timezone.utc),
                     'Existing stage timestamp is invalid')
                manifest['observedAt'] = prior['observedAt']
            manifest_raw = encoded(manifest)
            # Every evidence file is installed without overwrite. The manifest is published LAST.
            # Consumers must require this final marker; an interrupted partial copy is not admissible evidence.
            manifest_file = {**install(fd, manifest_name, manifest_raw), 'path': str(destination / manifest_name)}
            os.fsync(fd)
            for item in [*observed, manifest_file]:
                need(observe(fd, item['file'], item['sha256']) is not None, 'Staged readback missing')
        finally:
            os.close(fd)
    return {'manifest': manifest, 'manifestFile': manifest_file}

def checked_stage(stage_readback, raw, bindings, case_head, case_tree):
    """Pure generator gate: require real stage observations and six actual controls."""
    c6 = validate_readback(raw, bindings, case_head, case_tree)
    m, mf = stage_readback['manifest'], stage_readback['manifestFile']
    need(m.get('schema') == 'sol-c6-evidence-stage-v1' and m.get('kind') == 'operator-documentary-copy' and
         m.get('nativeEventsCreated') is False and m.get('permissionChanges') is False, 'Invalid C6 documentary stage')
    for field in ('runtimeRevision', 'hostRun', 'hostJob', 'hostAttempt', 'sessionID', 'projectID', 'planRevisionID',
                  'contextRecordID', 'catalogAfterSeq', 'catalogCallEventID'):
        need(m.get(field) == bindings[field], 'C6 stage binding differs: ' + field)
    need((m.get('caseHead'), m.get('caseTree'), m.get('readbackSHA256')) == (case_head, case_tree, sha(raw)),
         'C6 stage case/hash differs')
    directory = PurePosixPath(m['reviewerReadableOutputDirectory'])
    need(directory == PurePosixPath(bindings['reviewerReadableOutputDirectory']) and directory.name == 'tool-output',
         'C6 stage is not in the observed reviewer-readable output directory')
    need(m.get('requiredControlEvidence') == control_map(c6) and
         m.get('restoredCatalogPair') == c6['nativeCatalogPinControls']['restored'], 'Staged control mapping differs')
    access = m['profileAccess']
    need(access.get('allFilesReadAllowed') is True and access.get('allFilesExternalDirectoryAllowed') is True,
         'C6 native-profile read access was not observed')
    need(mf['sha256'] == sha(encoded(m)) and mf['bytes'] == len(encoded(m)), 'C6 manifest bytes/hash differ')
    need(len(m['files']) == 6, 'C6 delivery requires raw output, actual attempt metadata and four qualified sources')
    paths = set()
    for item in [*m['files'], mf]:
        path = PurePosixPath(item['path'])
        need(path.parent == directory and path.name == item['file'] and '..' not in path.parts and
             item.get('mode') == '0400' and item.get('regular') is True and path not in paths,
             'Invalid flat regular readonly C6 evidence file')
        paths.add(path)
    raw_entry = [item for item in m['files'] if item['path'] == m['readbackPath']]
    need(len(raw_entry) == 1 and raw_entry[0]['sha256'] == sha(raw) and raw_entry[0]['bytes'] == len(raw), 'Raw C6 stage differs')
    for source, (_, expected) in SOURCE_PINS.items():
        matches = [item for item in m['files'] if item['file'].endswith('.' + source)]
        need(len(matches) == 1 and matches[0]['sha256'] == expected, 'Staged qualified source differs')
    lines = [
        '## Current C6 evidence available to the reviewer', '',
        'The following exact files were copied before this validation into the existing native reviewer-readable saved-output directory. No read grant or other permission was changed.', '',
        f"- Raw actual C6 output: `{m['readbackPath']}`; SHA-256 `{m['readbackSHA256']}`.",
        f"- Readonly delivery manifest: `{mf['path']}`; SHA-256 `{mf['sha256']}`.",
        f"- Actual Linux provenance: run `{m['hostRun']}`, job `{m['hostJob']}`, attempt `{m['hostAttempt']}`; plan `{m['planRevisionID']}`; parent head before validation `{m['parentHeadBeforeValidation']}`.",
        '', '| Required negative control | Exact raw-output location | Observed result |', '| --- | --- | --- |',
    ]
    for item in m['requiredControlEvidence']:
        observed = item['observed']
        value = observed['result'] if isinstance(observed, dict) else 'Recorded after the pinned verifier asserted the substitution was rejected'
        lines.append(f"| `{item['name']}` | `{item['pointer']}` | {value} |")
    lines.extend(['', 'The call-only control holds the sequence fixed; the sequence-only control holds the call fixed. `/nativeCatalogPinControls/restored` records PASS with the exact original pair.',
                  'The four Sprint names are compact actual execution results, not hypothetical source capabilities. The byte-pinned verifier emits each name only after its matching rejection assertion succeeds. The original sources and actual attempt timestamps are readable here:', ''])
    for item in m['files']:
        if item['path'] != m['readbackPath']:
            lines.append(f"- `{item['path']}`; SHA-256 `{item['sha256']}`.")
    lines.extend(['', 'This delivery manifest is operator documentary evidence. Independent finding disposition remains with the native reviewer; the prior FIX_FIRST remains in history.'])
    return {'stageReadbackSHA256': sha(encoded(stage_readback)), **stage_readback}, '\n'.join(lines)

if __name__ == '__main__':
    try:
        os.umask(0o077)
        payload_raw = sys.stdin.buffer.read(262145)
        need(len(payload_raw) <= 262144, 'C6 stage input too large')
        print(json.dumps(stage(json.loads(payload_raw)), ensure_ascii=False, sort_keys=True))
    except Refused as error:
        print('C6 documentary delivery refused: ' + str(error), file=sys.stderr)
        raise SystemExit(1)
    except Exception:
        print('C6 documentary delivery refused; no raw API credentials or native private data printed.', file=sys.stderr)
        raise SystemExit(1)
