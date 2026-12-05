"""Fail-closed owner-authorized local Mac host observation."""
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
import sys
import time
import urllib.request
import uuid

SID = 'ses_ddcdd167effe1eV28PIu3oGtEJ'
PROJECT = '6d2de99a197af9c167f4291bc31321b4dd341c0c'
KEYS = {'kind','hostID','bootID','hostname','operatorUID','runtimePID','runtimeStartedAt','runtimeRoot','profileRoot','caseWorktree','runtimeCommit','runtimeTree'}

def need(ok, message):
    if not ok:
        raise ValueError(message)

def digest(raw):
    return hashlib.sha256(raw).hexdigest()

def private(path, limit=1048576):
    p = Path(path)
    need(p.is_absolute() and p.resolve(strict=True) == p, 'Noncanonical private path')
    fd = os.open(p, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        a = os.fstat(f.fileno())
        need(stat.S_ISREG(a.st_mode) and a.st_uid == os.getuid() and a.st_nlink == 1 and stat.S_IMODE(a.st_mode) in (0o400, 0o600) and a.st_size <= limit, 'Unsafe private file')
        raw = f.read(limit + 1)
        z = os.fstat(f.fileno())
        need(len(raw) == a.st_size and (a.st_dev,a.st_ino,a.st_size,a.st_mtime_ns,a.st_ctime_ns) == (z.st_dev,z.st_ino,z.st_size,z.st_mtime_ns,z.st_ctime_ns), 'Private file changed')
    return raw

def validate_host(value):
    need(isinstance(value, dict) and set(value) == KEYS and value['kind'] == 'mac-local', 'Invalid Mac host')
    need(type(value['operatorUID']) is int and value['operatorUID'] >= 0 and type(value['runtimePID']) is int and value['runtimePID'] > 0, 'Invalid process identity')
    need(all(isinstance(value[k], str) and value[k] for k in ('hostname','runtimeStartedAt')), 'Invalid process metadata')
    try:
        need(str(uuid.UUID(value['bootID'])) == value['bootID'], 'Invalid boot UUID')
    except (ValueError, TypeError, AttributeError):
        raise ValueError('Invalid boot UUID') from None
    need(all(isinstance(value[k],str) and re.fullmatch('[a-f0-9]{40}',value[k]) for k in ('runtimeCommit','runtimeTree')), 'Invalid source identity')
    need(all(isinstance(value[k],str) and Path(value[k]).is_absolute() and str(Path(value[k])) == value[k] for k in ('runtimeRoot','profileRoot','caseWorktree')), 'Invalid paths')
    canonical = json.dumps({k:v for k,v in value.items() if k != 'hostID'}, sort_keys=True, separators=(',',':'), ensure_ascii=False, allow_nan=False).encode()
    need(value['hostID'] == digest(canonical), 'Host identity hash differs')
    return value

def read_binding(path, expected_sha256):
    raw = private(path)
    need(isinstance(expected_sha256,str) and re.fullmatch('[a-f0-9]{64}',expected_sha256) and digest(raw) == expected_sha256, 'Binding hash differs')
    b = json.loads(raw)
    need(isinstance(b,dict) and b.get('schema') == 'sol-mac-binding-r15-v1' and b.get('sessionID') == SID and b.get('endpoint') == 'http://127.0.0.1:43124', 'Binding identity differs')
    h = validate_host(b['executionHost']); root = Path(h['profileRoot'])
    need(Path(h['runtimeRoot']) == root/'runtime' and Path(b['database']) == root/'orchestra.sqlite' and Path(b['authoringDatabase']) == root/'data/orchestra/relay'/PROJECT/'authoring.sqlite3', 'Binding layout differs')
    need(isinstance(b.get('preservedPrefixes'),list) and b['preservedPrefixes'] and isinstance(b.get('currentPolicyRules'),list) and len(b['currentPolicyRules']) == 13, 'Missing history or policy')
    need(b.get('credentialReaderSourceSHA256') == '24d1df1bb15d7e205a9ea365359796e118a2534c195298981efa20635d630c79', 'Qualified reader pin differs')
    need(isinstance(b.get('credentialID'),str) and b['credentialID'] and re.fullmatch('[a-f0-9]{64}',b.get('credentialGateSHA256','')) and type(b.get('minimumCredentialValiditySeconds')) is int and b['minimumCredentialValiditySeconds'] >= 3600, 'Missing credential binding')
    need(isinstance(b.get('custodian'),dict) and type(b['custodian'].get('pid')) is int and b['custodian']['pid'] > 0 and isinstance(b['custodian'].get('startedAt'),str) and b['custodian']['startedAt'], 'Missing custodian')
    need(b.get('sourceQualification') and b.get('ownerAuthorization'), 'Missing authority evidence')
    for key in ('serverPasswordFile','leaseFile','credentialEvidenceFile'):
        p = Path(b[key]); need(p.is_relative_to(root), 'Evidence outside profile'); private(p)
    return b

def process(pid, started, uid):
    result = subprocess.run(['ps','-p',str(pid),'-o','uid=','-o','lstart='], capture_output=True, text=True, check=True).stdout.strip()
    parts = result.split(None, 1)
    need(len(parts) == 2 and parts[0] == str(uid) and parts[1] == started, 'Process changed')

def git(path, *args):
    return subprocess.run(['git','-C',path,*args], capture_output=True, text=True, check=True).stdout.strip()

def prefix(db, aggregate, through):
    need(type(through) is int and through >= 0, 'Invalid prefix boundary')
    hasher = hashlib.sha256(); count = 0; last = None
    for row in db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq',(aggregate,through)):
        need(row[1] == count, 'Incomplete sealed prefix')
        hasher.update(json.dumps(list(row), ensure_ascii=False, separators=(',',':')).encode() + b'\n'); count += 1; last = row
    need(count == through + 1 and last is not None and last[4], 'Missing sealed prefix')
    return {'throughSequence':through,'eventCount':count,'lastEventID':last[0],'lastSealHash':last[4],'rawEventsSHA256':hasher.hexdigest()}

def prefixes(db, requests):
    grouped = {}
    for aggregate, through in requests:
        need(isinstance(aggregate, str) and aggregate and type(through) is int and through >= 0, 'Invalid prefix boundary')
        grouped.setdefault(aggregate, set()).add(through)
    result = {}
    for aggregate, boundaries in grouped.items():
        hasher = hashlib.sha256(); count = 0
        for row in db.execute('SELECT id,seq,type,data,seal_hash FROM event WHERE aggregate_id=? AND seq<=? ORDER BY seq', (aggregate, max(boundaries))):
            need(row[1] == count, 'Incomplete sealed prefix')
            hasher.update(json.dumps(list(row), ensure_ascii=False, separators=(',',':')).encode() + b'\n'); count += 1
            if row[1] in boundaries:
                need(bool(row[4]), 'Missing sealed prefix')
                result[(aggregate,row[1])] = {'throughSequence':row[1], 'eventCount':count, 'lastEventID':row[0], 'lastSealHash':row[4], 'rawEventsSHA256':hasher.hexdigest()}
        need(all((aggregate, boundary) in result for boundary in boundaries), 'Missing prefix boundary')
    return result

def check_heartbeat(before, after, initial_credential, final_credential):
    need(all(before.get(k) == after.get(k) for k in ('hostID','custodianPID','custodianStartedAt','runtimePID','runtimeStartedAt','nonce'))
         and type(before.get('sequence')) is int and type(after.get('sequence')) is int and after['sequence'] >= before['sequence']
         and all(initial_credential.get(k) == final_credential.get(k) for k in ('hostID','credentialID','providerID','modelID','cipherSHA256','gateSHA256','readerSourceSHA256')),
         'Mac custody or credential changed')
    return after

CASE_BASE = '3c199f8ba92a808da542b387ef869dacf73cf9a2'
CASE_TREE = 'e31ac27d009ee9112a62ebce499f7f0b12225614'
CASE_PATHS = ['packages/tui/src/util/error.ts', 'packages/tui/test/util/error.test.ts']

def accepted(value):
    if value is None:
        return None
    need(isinstance(value, dict) and set(value) == {'taskID','baseHead','resultTree','writePaths'}
         and isinstance(value['taskID'], str) and bool(value['taskID'])
         and value['baseHead'] == CASE_BASE and value['writePaths'] == CASE_PATHS
         and isinstance(value['resultTree'], str) and re.fullmatch('[a-f0-9]{40}', value['resultTree']),
         'Invalid held Task tree')
    return value

def check_snapshot(snapshot, binding, *, expected_sequence=None, idle=False, accepted_case=None):
    h = validate_host(binding['executionHost']); now = snapshot['observedAtEpoch']; lease = snapshot['lease']; cred = snapshot['credentialCurrent']
    need(type(now) in (int,float) and math.isfinite(now), 'Invalid observation time')
    started = snapshot.get('observedStartedAtEpoch', now)
    need(type(started) in (int,float) and math.isfinite(started) and 0 <= now - started <= 15, 'Invalid observation duration')
    need(snapshot.get('schema') == 'sol-mac-observation-r15-v1' and snapshot['executionHost'] == h and type(snapshot.get('observedMonotonicNS')) is int and snapshot['observedMonotonicNS'] > 0, 'Stale host observation')
    need(type(snapshot.get('parentHead')) is int and snapshot['parentHead'] >= 0 and snapshot.get('parentPrefix', {}).get('throughSequence') == snapshot['parentHead'] and snapshot['parentPrefix'].get('eventCount') == snapshot['parentHead'] + 1, 'Invalid parent prefix')
    need(expected_sequence is None or snapshot['parentHead'] == expected_sequence, 'Sequence changed')
    need(snapshot['health'].get('healthy') is True and snapshot['health'].get('pid') == h['runtimePID'] and isinstance(snapshot['health'].get('version'),str) and snapshot['health']['version'], 'Health differs')
    s = snapshot['session']; need(s.get('id') == SID and s.get('projectID') == PROJECT and s.get('parentID') is None and s.get('agent') == 'maestro' and s.get('location',{}).get('directory') == h['caseWorktree'], 'Session differs')
    held = accepted(accepted_case); fs = snapshot['filesystem']
    need(snapshot.get('acceptedCase') == held and snapshot['policyRules'] == binding['currentPolicyRules']
         and fs['caseHead'] == CASE_BASE and fs['caseTree'] == CASE_TREE, 'Case or policy differs')
    if held is None:
        need(fs['dirty'] == '', 'Pre-task Case must be clean')
    else:
        need(fs.get('caseIndexTree') == held['resultTree'] and fs.get('caseChangedPaths') == CASE_PATHS
             and fs.get('caseWorktreeClean') is True and fs.get('caseUntracked') == [], 'Held Case differs')
    need(snapshot['source'] == {'commit':h['runtimeCommit'],'tree':h['runtimeTree'],'dirty':''}, 'Runtime source differs')
    need(snapshot['preservedPrefixes'] == binding['preservedPrefixes'], 'Preserved history differs')
    need(lease.get('schema') == 'sol-mac-custody-lease-r15-v1' and lease.get('hostID') == h['hostID'] and lease.get('custodianPID') == binding['custodian']['pid'] and lease.get('custodianStartedAt') == binding['custodian']['startedAt'] and lease.get('runtimePID') == h['runtimePID'] and lease.get('runtimeStartedAt') == h['runtimeStartedAt'] and type(lease.get('sequence')) is int and lease['sequence'] > 0 and isinstance(lease.get('nonce'),str) and re.fullmatch('[a-f0-9]{32}',lease['nonce']), 'Lease identity differs')
    need(all(type(lease.get(k)) in (int,float) and math.isfinite(lease[k]) for k in ('observedAtEpoch','validUntilEpoch')) and abs(now-lease['observedAtEpoch']) <= 15 and now < lease['validUntilEpoch'] <= lease['observedAtEpoch'] + 90 and lease['validUntilEpoch'] == lease['observedAtEpoch'] + 60, 'Lease expired')
    need(lease.get('credentialReceiptSHA256') == snapshot['credentialEvidence']['sha256'] and cred.get('schema') == 'sol-mac-credential-current-r15-v1' and cred.get('hostID') == h['hostID'] and cred.get('credentialID') == binding['credentialID'] and cred.get('providerID') == 'xai' and cred.get('modelID') == 'grok-4.7' and cred.get('gateSHA256') == binding['credentialGateSHA256'] and cred.get('readerSourceSHA256') == binding['credentialReaderSourceSHA256'] and cred.get('equalityVerified') is True and cred.get('noPlaintextCredentialEmitted') is True and type(cred.get('nativeUpdatePerformed')) is bool, 'Credential identity differs')
    need(all(type(cred.get(k)) in (int,float) and math.isfinite(cred[k]) for k in ('observedAtEpoch','expiresAtEpoch')) and 0 <= now-cred['observedAtEpoch'] <= 600 and cred['expiresAtEpoch'] >= now+binding['minimumCredentialValiditySeconds'], 'Credential stale')
    need(snapshot['scheduledEnabled'] == 0 and snapshot['scheduledRunning'] == 0 and (not idle or (snapshot['active'] == {} and snapshot['pendingInputs'] == 0)), 'Native runtime is active')
    return snapshot

def check_pair(before, after):
    check_heartbeat(before["lease"], after["lease"], before["credentialCurrent"], after["credentialCurrent"])
    need(after.get("acceptedCase") == before.get("acceptedCase") and after["parentHead"] == before["parentHead"] and after["parentPrefix"] == before["parentPrefix"]
         and after["preservedPrefixes"] == before["preservedPrefixes"]
         and after["filesystem"] == before["filesystem"] and after["source"] == before["source"]
         and after["lease"]["nonce"] == before["lease"]["nonce"]
         and after["lease"]["sequence"] >= before["lease"]["sequence"]
         and after["observedMonotonicNS"] >= before["observedMonotonicNS"], 'Mac custody changed during observation')
    return after

def observe(binding, *, expected_sequence=None, idle=False, accepted_case=None):
    held = accepted(accepted_case)
    h = validate_host(binding['executionHost']); started = time.time(); monotonic_started = time.monotonic()
    need(sys.platform == 'darwin' and os.getuid() == h['operatorUID'] and os.uname().nodename == h['hostname'], 'Actual Darwin host required')
    boot = subprocess.run(['sysctl','-n','kern.bootsessionuuid'], capture_output=True, text=True, check=True).stdout.strip().lower()
    need(boot == h['bootID'], 'Boot changed')
    for path in (h['profileRoot'],h['runtimeRoot'],h['caseWorktree'],binding['database'],binding['authoringDatabase']):
        p = Path(path); need(p.resolve(strict=True) == p and p.stat().st_uid == os.getuid(), 'Path ownership or identity differs')
    need(stat.S_IMODE(Path(h['profileRoot']).stat().st_mode) & 0o077 == 0, 'Profile is not private')
    process(h['runtimePID'],h['runtimeStartedAt'],h['operatorUID']); process(binding['custodian']['pid'],binding['custodian']['startedAt'],h['operatorUID'])
    password = private(binding['serverPasswordFile'],4096).decode().rstrip('\n')
    token = base64.b64encode(('orchestra:'+password).encode()).decode()
    def get(path, wrapped=True):
        request = urllib.request.Request(binding['endpoint']+path, headers={'Authorization':'Basic '+token})
        with urllib.request.urlopen(request, timeout=5) as response:
            raw = response.read(1048577)
        need(len(raw) <= 1048576, 'HTTP response too large')
        data = json.loads(raw)
        return data['data'] if wrapped else data
    health = get('/api/health',False); session = get('/api/session/'+SID); active = get('/api/session/active'); rules = get('/api/session/'+SID+'/permission-rules')
    initial_lease = json.loads(private(binding['leaseFile'])); initial_raw = private(binding['credentialEvidenceFile']); initial_credential = json.loads(initial_raw)
    need(initial_lease.get('credentialReceiptSHA256') == digest(initial_raw), 'Initial lease receipt differs')
    with sqlite3.connect(Path(binding['database']).as_uri()+'?mode=ro',uri=True) as db:
        db.execute('PRAGMA query_only=ON'); db.execute('BEGIN')
        head = db.execute('SELECT max(seq) FROM event WHERE aggregate_id=?',(SID,)).fetchone()[0]
        need(type(head) is int and db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?',(SID,)).fetchone() == (head,), 'Native sequence differs')
        need(db.execute('SELECT project_id,parent_id,directory FROM session WHERE id=?',(SID,)).fetchone() == (PROJECT,None,h['caseWorktree']), 'Native database placement differs')
        requests = [(item['aggregateID'],item['throughSequence']) for item in binding['preservedPrefixes']]
        calculated = prefixes(db, requests + [(SID,head)])
        parent = calculated[(SID,head)]
        preserved = [{'aggregateID':item['aggregateID'], **calculated[(item['aggregateID'],item['throughSequence'])]} for item in binding['preservedPrefixes']]
        need(preserved == binding['preservedPrefixes'], 'Preserved history differs')
        pending = db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]
        enabled = db.execute('SELECT count(*) FROM scheduled_task WHERE enabled=1').fetchone()[0]
        running = db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone()[0]
        row = db.execute('SELECT value FROM credential WHERE id=?',(binding['credentialID'],)).fetchone()
        need(row is not None and isinstance(row[0],(str,bytes)) and digest(row[0].encode() if isinstance(row[0],str) else row[0]) == initial_credential.get('cipherSHA256'), 'Credential ciphertext differs')
    index = Path(git(h['caseWorktree'],'rev-parse','--path-format=absolute','--git-path','index'))
    case_path = h['caseWorktree']
    filesystem = {'caseHead':git(case_path,'rev-parse','HEAD'),'caseTree':git(case_path,'rev-parse','HEAD^{tree}'),'dirty':git(case_path,'status','--porcelain','--untracked-files=all'),'indexSHA256':digest(index.read_bytes())}
    if held is not None:
        filesystem.update(caseIndexTree=git(case_path,'write-tree'),
                          caseChangedPaths=git(case_path,'diff','--cached','--name-only','--no-renames',CASE_BASE,'--').splitlines(),
                          caseWorktreeClean=subprocess.run(['git','-C',case_path,'diff','--quiet','--no-ext-diff','--'],capture_output=True).returncode == 0,
                          caseUntracked=git(case_path,'ls-files','--others','--exclude-standard').splitlines())
    source = {'commit':git(h['runtimeRoot'],'rev-parse','HEAD'),'tree':git(h['runtimeRoot'],'rev-parse','HEAD^{tree}'),'dirty':git(h['runtimeRoot'],'status','--porcelain','--untracked-files=no')}
    process(h['runtimePID'],h['runtimeStartedAt'],h['operatorUID']); process(binding['custodian']['pid'],binding['custodian']['startedAt'],h['operatorUID'])
    need(digest(index.read_bytes()) == filesystem['indexSHA256'] and git(case_path,'status','--porcelain','--untracked-files=all') == filesystem['dirty'], 'Case changed during observation')
    with sqlite3.connect(Path(binding['database']).as_uri()+'?mode=ro',uri=True) as db:
        db.execute('PRAGMA query_only=ON'); db.execute('BEGIN')
        need(db.execute('SELECT seq FROM event_sequence WHERE aggregate_id=?',(SID,)).fetchone() == (head,) and prefix(db,SID,head) == parent, 'Native state changed during observation')
        row = db.execute('SELECT value FROM credential WHERE id=?',(binding['credentialID'],)).fetchone()
        need(row is not None and isinstance(row[0],(str,bytes)), 'Credential ciphertext absent')
        cipher = digest(row[0].encode() if isinstance(row[0],str) else row[0])
    lease = json.loads(private(binding['leaseFile'])); credraw = private(binding['credentialEvidenceFile']); credential = json.loads(credraw)
    need(lease.get('credentialReceiptSHA256') == digest(credraw) and cipher == credential.get('cipherSHA256'), 'Final lease or credential differs')
    check_heartbeat(initial_lease, lease, initial_credential, credential)
    now = time.time()
    need(0 <= time.monotonic() - monotonic_started <= 15 and now >= started, 'Observation took too long')
    result = {'acceptedCase':held,'schema':'sol-mac-observation-r15-v1','executionHost':h,'observedStartedAtEpoch':started,'observedAtEpoch':now,'observedMonotonicNS':time.monotonic_ns(),'parentHead':head,'parentPrefix':parent,'preservedPrefixes':preserved,'session':session,'health':health,'active':active,'pendingInputs':pending,'scheduledEnabled':enabled,'scheduledRunning':running,'policyRules':rules,'filesystem':filesystem,'source':source,'lease':lease,'credentialCurrent':credential,'credentialEvidence':{'path':binding['credentialEvidenceFile'],'bytes':len(credraw),'sha256':digest(credraw)}}
    check_snapshot(result,binding,expected_sequence=expected_sequence,idle=idle,accepted_case=held)
    return result
