#!/usr/bin/env python3
"""Render the finite R15 host workflow from actual qualified identities; no dispatch."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re

TIMER_ROSTER = ['timeout-minutes: 15', 'timeout-minutes: 360', 'seq 1 90', 'sleep 1', 'sleep 120',
               'seq 1 600', 'sleep 2', 'seq 1 180', 'sleep 5', 'seq 1 180', 'sleep 5',
               'seq 1 120', 'sleep 1', 'seq 1 3240', 'sleep 5', 'seq 1 30', 'sleep 1']
TOKENS = ('__OPERATOR_SOURCE__', '__RESTORE_MANIFEST_SHA__', '__CREDENTIAL_MANIFEST_SHA__',
          '__NATIVE_MANIFEST_SHA__', '__QUALIFICATION_RUN__', '__QUALIFICATION_ATTEMPT__',
          '__RESTORE_QUAL_JOB__', '__CREDENTIAL_QUAL_JOB__', '__NATIVE_QUAL_JOB__')

def render(template, operator_source, pins, qualification):
    if not re.fullmatch('[a-f0-9]{40}', operator_source):
        raise ValueError('Actual qualified operator commit required')
    if set(pins) != {'restore', 'credentials', 'native-bridge'} or not all(
            isinstance(value, str) and re.fullmatch('[a-f0-9]{64}', value) for value in pins.values()):
        raise ValueError('Exact three source manifest pins required')
    if set(qualification) != {'runID', 'attempt', 'jobs'} or set(qualification['jobs']) != set(pins):
        raise ValueError('Actual three-job qualification required')
    numbers = [qualification['runID'], qualification['attempt'], *qualification['jobs'].values()]
    if not all(type(value) is int and value > 0 for value in numbers) or len(set(qualification['jobs'].values())) != 3:
        raise ValueError('Distinct actual job identities required')
    if re.findall(r'seq 1 \d+|sleep \d+|timeout-minutes: \d+', template) != TIMER_ROSTER:
        raise ValueError('Finite lifetime/custody wait limits changed')
    if set(re.findall(r'__[A-Z_]+__', template)) != set(TOKENS):
        raise ValueError('Exact typed template slots required')
    values = (operator_source, pins['restore'], pins['credentials'], pins['native-bridge'],
              qualification['runID'], qualification['attempt'], qualification['jobs']['restore'],
              qualification['jobs']['credentials'], qualification['jobs']['native-bridge'])
    for key, value in zip(TOKENS, values):
        template = template.replace(key, str(value))
    if re.search(r'__[A-Z_]+__', template) or 'python3 -m unittest discover' in template:
        raise ValueError('Unresolved slot or historical suite replay')
    return template

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-directory', type=Path, required=True)
    parser.add_argument('--source-manifest-sha256', required=True)
    parser.add_argument('--operator-source', required=True)
    parser.add_argument('--credential-manifest-sha256', required=True)
    parser.add_argument('--native-manifest-sha256', required=True)
    parser.add_argument('--qualification-run-id', type=int, required=True)
    parser.add_argument('--qualification-attempt', type=int, required=True)
    for component in ('restore', 'credential', 'native'):
        parser.add_argument('--' + component + '-qualification-job-id', type=int, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    directory = args.source_directory
    if not directory.is_absolute() or directory.resolve(strict=True) != directory:
        raise ValueError('Physical source directory required')
    raw = (directory / 'source-manifest.json').read_bytes()
    if hashlib.sha256(raw).hexdigest() != args.source_manifest_sha256:
        raise ValueError('Qualified source manifest differs')
    manifest = json.loads(raw)
    if manifest['schema'] != 'sol-native-restorer-source-r15':
        raise ValueError('R15 restorer source required')
    files = {}
    for row in manifest['files']:
        path = directory / row['path']
        if Path(row['path']).is_absolute() or '..' in Path(row['path']).parts or path.resolve(strict=True) != path:
            raise ValueError('Safe physical source member required')
        data = path.read_bytes()
        if len(data) != row['bytes'] or hashlib.sha256(data).hexdigest() != row['sha256']:
            raise ValueError('Qualified source member differs')
        files[row['path']] = data
    pins = {'restore': args.source_manifest_sha256, 'credentials': args.credential_manifest_sha256,
            'native-bridge': args.native_manifest_sha256}
    qualification = {'runID': args.qualification_run_id, 'attempt': args.qualification_attempt,
        'jobs': {'restore': args.restore_qualification_job_id, 'credentials': args.credential_qualification_job_id,
                 'native-bridge': args.native_qualification_job_id}}
    value = render(files['host_workflow_r15.template.yml'].decode(), args.operator_source, pins, qualification).encode()
    if not args.out.is_absolute() or args.out.parent.resolve(strict=True) != args.out.parent:
        raise ValueError('New physical output required')
    fd = os.open(args.out, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(value); stream.flush(); os.fsync(stream.fileno())
    parent = os.open(args.out.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(parent)
    finally:
        os.close(parent)
    print(json.dumps({'schema': 'sol-rendered-host-workflow-r15', 'operatorSource': args.operator_source,
        'sourceManifests': pins, 'qualification': qualification, 'path': str(args.out), 'bytes': len(value),
        'sha256': hashlib.sha256(value).hexdigest(), 'workflowDispatched': False, 'futureHostIdentityAssigned': False}))

if __name__ == '__main__':
    main()
