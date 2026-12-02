#!/usr/bin/env python3
"""Explicit documentary delivery over the already bound SSH route; no test or native input."""
import argparse
import json
import os
from pathlib import Path
import re
import shlex
import subprocess

from c6_evidence_v5 import checked_stage, encoded, need, regular, sha, validate_readback
from c6_readable_v11 import stage_c6_readable

def save_new(path, raw):
    if path.exists() or path.is_symlink():
        need(not path.is_symlink() and regular(path) == raw, 'Refusing a different existing local output')
        return
    with path.open('xb') as target:
        os.fchmod(target.fileno(), 0o600)
        target.write(raw)
        target.flush()
        os.fsync(target.fileno())

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--bindings', required=True, type=Path)
    p.add_argument('--c6-readback', required=True, type=Path)
    p.add_argument('--c6-result', required=True, type=Path)
    p.add_argument('--case-head', required=True)
    p.add_argument('--case-tree', required=True)
    p.add_argument('--expected-head', required=True, type=int)
    p.add_argument('--remote-attempt-file', required=True)
    p.add_argument('--ssh-helper', required=True, type=Path)
    p.add_argument('--out', required=True, type=Path)
    a = p.parse_args()
    os.umask(0o077)
    need(all(path.is_absolute() for path in (a.bindings, a.c6_readback, a.c6_result, a.ssh_helper, a.out)),
         'Use absolute known paths')
    need(all(re.fullmatch('[a-f0-9]{40}', pin) for pin in (a.case_head, a.case_tree)), 'Supply actual case pins')
    b = json.loads(regular(a.bindings))
    raw = regular(a.c6_readback)
    validate_readback(raw, b, a.case_head, a.case_tree)
    result = json.loads(regular(a.c6_result))
    need(result.get('ok') is True and result['attempt']['state'] == 'passed' and
         result['attempt']['returnCode'] == 0 and result['result']['result'] == 'PASS' and
         result['result']['readbackSHA256'] == sha(raw), 'Actual C6 result file differs')
    payload = {'bindings': b, 'caseHead': a.case_head, 'caseTree': a.case_tree,
               'expectedHead': a.expected_head, 'readbackPath': result['result']['readback'],
               'attemptPath': a.remote_attempt_file}
    remote_source = regular(Path(__file__).with_name('c6_evidence_v5.py')).decode()
    a.out.mkdir(parents=True, exist_ok=True, mode=0o700)
    need(not a.out.is_symlink() and a.out.resolve() == a.out and (a.out.stat().st_mode & 0o077) == 0,
         'Output directory must be canonical and private')
    # stdout is a copy manifest; credentials and API bodies are never written or printed.
    bootstrap = ("import hashlib,io,json,sys\nx=json.load(sys.stdin)\np=x['program']\n" +
        "assert hashlib.sha256(p.encode()).hexdigest()==" + repr(sha(remote_source.encode())) +
        "\nsys.stdin=io.StringIO(json.dumps(x['payload']))\nexec(compile(p,'<c6-stage-v9>','exec'))\n")
    response = subprocess.run([str(a.ssh_helper), str(b['hostRun']), shlex.join(['python3', '-c', bootstrap])],
                              input=encoded({'program': remote_source, 'payload': payload}), stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=90)
    if response.returncode != 0:
        safe = [line for line in response.stderr.decode(errors='replace').splitlines()
                if line.startswith('C6 documentary delivery refused: ')]
        raise SystemExit(safe[-1] if safe else 'C6 evidence delivery refused; reconcile known remote staged files before retry')
    stage = json.loads(response.stdout)
    provenance, supplement = checked_stage(stage, raw, b, a.case_head, a.case_tree)
    stage_raw = encoded(stage)
    save_new(a.out / 'c6-stage-readback.json', stage_raw)
    save_new(a.out / 'c6-evidence-supplement.md', (supplement + '\n').encode())
    save_new(a.out / 'c6-evidence-provenance.json', encoded(provenance))
    fragment = {'c6StageReadbackSHA256': sha(stage_raw),
                'c6ReviewerReadbackPath': stage['manifest']['readbackPath'],
                'c6StageManifestPath': stage['manifestFile']['path'],
                'c6StageManifestSHA256': stage['manifestFile']['sha256']}
    need(all(key not in b or b[key] == value for key, value in fragment.items()),
         'Bindings already contain different C6 delivery metadata')
    readable_raw, readable_fragment = stage_c6_readable(a, {**b, **fragment}, stage)
    save_new(a.out / 'c6-readable-stage-readback.json', readable_raw)
    fragment.update(readable_fragment)
    save_new(a.out / 'c6-bindings-fragment.json', encoded(fragment))
    save_new(a.out / 'actual-bindings-with-c6-delivery.json', encoded({**b, **fragment}))
    print(json.dumps({'kind': 'operator-documentary-copy', 'filesReadBack': len(stage['manifest']['files']) + 1,
                      **fragment, 'nativeEventsCreated': False, 'permissionChanges': False}, sort_keys=True))

if __name__ == '__main__':
    main()
