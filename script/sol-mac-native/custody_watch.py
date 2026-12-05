"""Refresh actual Mac custody and credential observations; failures stop the watcher."""
import argparse
import hashlib
import importlib.util
import json
import os
import re
from pathlib import Path
import secrets
import stat
import subprocess
import sys
import time

PIN = '24d1df1bb15d7e205a9ea365359796e118a2534c195298981efa20635d630c79'

def need(ok):
    if not ok:
        raise ValueError('custody observation refused')

def atomic(path, value):
    path = Path(path)
    need(path.is_absolute() and path.parent.resolve(strict=True) == path.parent and path.parent.stat().st_uid == os.getuid() and stat.S_IMODE(path.parent.stat().st_mode) & 0o077 == 0)
    if os.path.lexists(path):
        info = path.lstat()
        need(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1 and stat.S_IMODE(info.st_mode) in (0o400,0o600))
    name = path.parent / ('.' + path.name + '.' + secrets.token_hex(16))
    fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        with os.fdopen(fd, 'wb') as out:
            out.write((json.dumps(value, sort_keys=True, indent=2, ensure_ascii=False, allow_nan=False) + '\n').encode())
            out.flush(); os.fsync(out.fileno())
        os.replace(name, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try: os.fsync(directory)
        finally: os.close(directory)
    finally:
        if os.path.lexists(name): os.unlink(name)

def lease_value(binding, nonce, sequence, now, credential_hash):
    h = binding['executionHost']; custodian = binding['custodian']
    need(isinstance(nonce,str) and len(nonce) == 32 and type(sequence) is int and sequence > 0)
    return {'schema':'sol-mac-custody-lease-r15-v1','hostID':h['hostID'],'custodianPID':custodian['pid'],'custodianStartedAt':custodian['startedAt'],'runtimePID':h['runtimePID'],'runtimeStartedAt':h['runtimeStartedAt'],'observedAtEpoch':now,'validUntilEpoch':now+60,'nonce':nonce,'sequence':sequence,'credentialReceiptSHA256':credential_hash}

def run(binding_path, binding_sha):
    bridge = Path(__file__).resolve().parents[1] / 'sol-native-recovery-r15/native-bridge'
    sys.path.insert(0, str(bridge))
    import mac_host_r15 as host
    binding = host.read_binding(binding_path, binding_sha)
    h = binding['executionHost']; root = Path(h['runtimeRoot']); custodian = binding['custodian']
    need(sys.platform == 'darwin' and h['operatorUID'] == os.getuid() and os.uname().nodename == h['hostname'] and custodian['pid'] == os.getpid())
    reader = root / 'script/sol-native-recovery-r15/credentials/qualified_owner_r12.py'
    raw = reader.read_bytes()
    need(hashlib.sha256(raw).hexdigest() == binding['credentialReaderSourceSHA256'] == PIN)
    module = importlib.util.module_from_spec(importlib.util.spec_from_loader('qualified_owner_reader', loader=None))
    module.__file__ = str(reader)
    exec(compile(raw, str(reader), 'exec'), module.__dict__)
    nonce = secrets.token_hex(16); sequence = 0; receipt = None; refreshed = 0
    while True:
        now = time.time()
        host.process(h['runtimePID'],h['runtimeStartedAt'],h['operatorUID'])
        host.process(custodian['pid'],custodian['startedAt'],h['operatorUID'])
        need(host.git(str(root),'rev-parse','HEAD') == h['runtimeCommit'] and host.git(str(root),'rev-parse','HEAD^{tree}') == h['runtimeTree'] and host.git(str(root),'status','--porcelain','--untracked-files=no') == '')
        if receipt is None or now - refreshed >= 240:
            key, expiry = module.candidate()
            need(expiry >= now + binding['minimumCredentialValiditySeconds'])
            env = dict(os.environ, ORCHESTRA_DB=binding['database'], ORCHESTRA_INHERIT_CREDENTIALS='0', ORCHESTRA_CREDENTIAL_KEY_FILE=str(Path(h['profileRoot'])/'data/orchestra/credential.key'))
            payload = json.dumps({'key':key,'expiry':expiry,'credentialID':binding['credentialID'],'database':binding['database']}).encode()
            result = subprocess.run(['bun',str(root/'script/sol-mac-native/credential_observer.ts')], input=payload, cwd=root, env=env, capture_output=True, timeout=30, check=True)
            del key, payload
            value = json.loads(result.stdout)
            need(set(value) == {'equality','cipherSHA256','credentialID','expiry'} and value['equality'] is True and value['credentialID'] == binding['credentialID'] and value['expiry'] == expiry and len(value['cipherSHA256']) == 64)
            refreshed = time.time()
            receipt = {'schema':'sol-mac-credential-current-r15-v1','hostID':h['hostID'],'credentialID':binding['credentialID'],'providerID':'xai','modelID':'grok-4.7','observedAtEpoch':refreshed,'expiresAtEpoch':expiry,'cipherSHA256':value['cipherSHA256'],'equalityVerified':True,'gateSHA256':binding['credentialGateSHA256'],'nativeUpdatePerformed':False,'readMode':'native-credential-table-readonly','readerSourceSHA256':PIN,'noPlaintextCredentialEmitted':True}
            atomic(binding['credentialEvidenceFile'],receipt)
        need(time.time() - refreshed <= 300 and receipt['expiresAtEpoch'] >= time.time() + binding['minimumCredentialValiditySeconds'])
        credential_hash = hashlib.sha256(host.private(binding['credentialEvidenceFile'])).hexdigest()
        need(json.loads(host.private(binding['credentialEvidenceFile'])) == receipt)
        sequence += 1; observed = time.time()
        atomic(binding['leaseFile'], lease_value(binding, nonce, sequence, observed, credential_hash))
        time.sleep(5)

def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--binding',required=True)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--binding-sha'); group.add_argument('--binding-sha-file')
    args = parser.parse_args()
    try:
        if args.binding_sha_file:
            path = Path(args.binding_sha_file); deadline = time.monotonic() + 20
            while not path.exists() and time.monotonic() < deadline:
                time.sleep(0.1)
            need(path.is_absolute() and path.resolve(strict=True) == path)
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
            with os.fdopen(fd,'rb') as stream:
                info = os.fstat(stream.fileno())
                need(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1 and stat.S_IMODE(info.st_mode) in (0o400,0o600))
                sha = stream.read(80).decode().strip()
        else:
            sha = args.binding_sha
        need(re.fullmatch('[a-f0-9]{64}',sha) is not None)
        run(args.binding,sha)
    except Exception:
        print('custody observation stopped', file=sys.stderr); return 1
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
