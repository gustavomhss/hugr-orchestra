#!/usr/bin/env python3
"""Preserve V10 review pointer and atomically install the prepared V11 VALID pointer."""
import base64
import json
from native_v11_common import load_state, parser, prepare_args, remote, save, require
from v11_plan_support import review_guard

REMOTE = r'''
import fcntl, stat
state = payload['state']
binding = payload['newReviewGuard']
pointer = binding['expectedValue']
raw = base64.b64decode(payload['pointerBase64'], validate=True)
need(hashlib.sha256(raw).hexdigest() == binding['current']['sha256'] and
     len(raw) == binding['current']['bytes'] and json.loads(raw) == pointer, 'Prepared pointer bytes differ')
target = root / 'operator/active-review.json'
backup = root / 'operator/active-review-v10-before-v11.json'
temporary = root / 'operator/active-review-v11.pending'
marker = root / 'operator/active-review-v11-attempt.json'
lock = root / 'operator/active-review-v11.lock'
need(str(target) == binding['current']['path'] and str(backup) == binding['historicalBackupPath'],
     'Pointer paths differ from narrow approved scope')
need(not marker.exists() and not marker.is_symlink() and not temporary.exists() and not temporary.is_symlink(),
     'A pointer attempt already exists; reconcile without retry')
lockfd = os.open(lock, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
try:
    fcntl.flock(lockfd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    v11_preflight()
    report_readback(state)
    old, descriptor = _v11_q.regular(target)
    need(len(old) == 410 and hashlib.sha256(old).hexdigest() ==
         'f4df7364ef41d542ad36015518bcad2cf0559f775e60115933363c2bc43fdad1' and
         stat.S_IMODE(target.stat().st_mode) == 0o400, 'Original V10 pointer differs')
    with database() as db:
        row = db.execute('SELECT aggregate_id,type,data FROM event WHERE id=?', (binding['validationID'],)).fetchone()
        need(row is not None and row[:2] == (sid, 'maestro.validation.recorded.3'), 'Actual V11 VALID is absent')
        valid = json.loads(row[2])
        need(valid['sessionID'] == sid and valid['outcome'] == 'VALID',
             'Native validation identity/outcome differs')
        for key in ('planRevisionID', 'contextRecordID', 'contextHash', 'workCardID', 'workCardHash'):
            need(valid[key] == state[key], 'Native VALID binding differs: ' + key)
        need(hashlib.sha256(valid['workCard'].encode()).hexdigest() == pointer['workCardHash'],
             'Native validated card bytes differ')
        need(db.execute("SELECT id FROM event WHERE aggregate_id=? AND type='maestro.validation.recorded.3' ORDER BY seq DESC LIMIT 1",
                        (sid,)).fetchone() == (binding['validationID'],), 'A newer native validation exists')
    need(not backup.exists() and not backup.is_symlink(), 'Historical pointer backup already exists; reconcile')
    v11_preflight()
    with marker.open('x') as output:
        json.dump({'state': 'attempted', 'beforeSequence': payload['expectedSequence'],
                   'validationID': binding['validationID'], 'pointerSHA256': binding['current']['sha256'],
                   'nativeEventsCreated': False}, output); output.write('\n'); output.flush(); os.fsync(output.fileno())
    fd = os.open(backup, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    with os.fdopen(fd, 'wb') as output:
        output.write(old); output.flush(); os.fsync(output.fileno())
    need(_v11_q.regular(backup)[0] == old, 'Historical backup readback differs')
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400)
    with os.fdopen(fd, 'wb') as output:
        output.write(raw); output.flush(); os.fsync(output.fileno())
    need(_v11_q.regular(target)[0] == old, 'Pointer changed before compare-and-swap')
    os.replace(temporary, target)
    fd = os.open(target.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    after = v11_preflight(active_review=binding)
    need(_v11_q.regular(target)[0] == raw and _v11_q.regular(backup)[0] == old, 'Pointer/backup final readback differs')
    result = {'state': 'pointer-installed', 'validationID': binding['validationID'],
              'beforeSequence': payload['expectedSequence'], 'after': after,
              'activeReviewGuard': binding, 'historicalPointerSHA256': hashlib.sha256(old).hexdigest(),
              'nativeEventsCreated': False, 'automaticRetryPermitted': False}
    marker.write_text(json.dumps(result, ensure_ascii=False) + '\n')
    print(json.dumps(result, ensure_ascii=False))
finally:
    os.close(lockfd)
'''


def main():
    cli = parser(__doc__)
    cli.add_argument('--expected-seq', required=True, type=int)
    args = prepare_args(cli.parse_args())
    state = load_state(args)
    raw = (args.out / 'active-review.json').read_bytes()
    binding = review_guard(state, raw)
    require(args.expected_seq > args.after_seq, 'Actual post-VALID idle head required')
    value = remote(args, REMOTE, {'state': state, 'phase': 'review-pointer',
                   'expectedSequence': args.expected_seq, 'expectedPlan': state['planRevisionID'],
                   'newReviewGuard': binding, 'pointerBase64': base64.b64encode(raw).decode()},
                   label='active-review-stage', timeout=110)
    save(args, 'active-review-stage-readback.json', value)
    print(json.dumps(value, ensure_ascii=False))


if __name__ == '__main__':
    main()
