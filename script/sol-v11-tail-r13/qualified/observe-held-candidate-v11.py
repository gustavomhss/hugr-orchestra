#!/usr/bin/env python3
"""Acquire the first real held Task without admitting input or changing native state."""
import argparse
import hashlib
import json
import os
from pathlib import Path

from native_post_v11_common import load_state, parser, prepare_args, remote, require
from held_candidate_v11 import checked_held, remote_held_observer


def main():
    cli = parser(__doc__)
    cli.add_argument('--native-dir', required=True)
    args = prepare_args(cli.parse_args())
    native_dir = Path(args.native_dir)
    require(native_dir.is_absolute() and native_dir.resolve(strict=True) == native_dir, 'Use the canonical native preparation directory')
    source_args = argparse.Namespace(**vars(args))
    source_args.out = native_dir
    state = load_state(source_args)
    pointer = json.loads((native_dir / 'active-review.json').read_bytes())
    for key in ('workCardID', 'workCardHash', 'runtimeRevision'):
        require(pointer.get(key) == state[key], 'Prepared active-review binding differs: ' + key)
    state = {**state, 'validationRecordID': pointer['validationRecordID']}
    require(args.expected_head is not None and args.expected_head > args.after_seq, 'Actual idle held head required')
    source = "os.environ['PATH'] = '/home/runner/.bun/bin:' + os.environ.get('PATH', '/usr/bin:/bin')\n"
    source += remote_held_observer() + '\nprint(json.dumps(held_candidate_observation, ensure_ascii=False))\n'
    observed = remote(args, source, {'state': state}, label='held-candidate-observation', timeout=160)
    raw = (json.dumps(observed, ensure_ascii=False, indent=2) + '\n').encode()
    checked_held(raw, state)
    target = args.out / 'held-candidate-observation.json'
    if target.exists():
        prior_raw = target.read_bytes()
        prior = checked_held(prior_raw, state)
        # Different observation times are not permission to rewrite the immutable first acquisition.
        from held_candidate_v11 import STABLE_FIELDS
        require(all(prior[key] == observed[key] for key in STABLE_FIELDS), 'Existing held observation has different evidence')
        raw = prior_raw
    else:
        fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'wb') as output:
            output.write(raw)
            output.flush()
            os.fsync(output.fileno())
    print(json.dumps({'observed': True, 'readOnly': True, 'path': str(target), 'sha256': hashlib.sha256(raw).hexdigest(),
                      'holdEventID': observed['hold']['id'], 'executionSessionID': observed['executionSessionID'],
                      'taskID': observed['taskID'], 'resultTree': observed['artifact']['resultTree'],
                      'nativeAdmissionStillRequired': True}))


if __name__ == '__main__':
    main()
