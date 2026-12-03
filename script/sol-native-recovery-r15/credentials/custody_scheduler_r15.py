"""R15 cadence: retain synchronously inside the existing idle interval."""
import fcntl
import os
import subprocess
import time


def run(module, args, receive, prune):
    lock_path = args.directory / '.checkpoint-watch.lock'
    lock = os.open(lock_path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        module.private_file(lock_path)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise module.OperatorError('operator_already_running')
        stop = args.directory / module.STOP_NAME
        pending = None
        failures = 0
        runtime_deadline = time.monotonic() + args.max_runtime_seconds
        module.emit('started')
        while not stop.exists():
            if not args.once and time.monotonic() >= runtime_deadline:
                module.emit('technical_stop_runtime_limit', pending)
                return 2
            delay = min(args.interval_seconds, 30)
            deadline = None
            try:
                if pending is None:
                    pending = module.capture(args)
                    module.emit('captured', pending)
                if stop.exists():
                    break
                receive(args, pending)
                idle_deadline = time.monotonic() + args.interval_seconds
                prune(args)
                module.emit('durable_acknowledged', pending)
                pending = None
                failures = 0
                if args.once:
                    return 0
                deadline = idle_deadline
            except module.OperatorError as error:
                failures += 1
                module.emit(str(error), pending)
            except (OSError, subprocess.SubprocessError, ValueError, TypeError, KeyError):
                failures += 1
                module.emit('operation_retry', pending)
            if not args.once and failures >= args.max_consecutive_failures:
                module.emit('technical_stop_consecutive_failures', pending)
                return 2
            if deadline is None:
                deadline = time.monotonic() + delay
            if not args.once:
                deadline = min(deadline, runtime_deadline)
            while not stop.exists() and time.monotonic() < deadline:
                time.sleep(min(1, max(0, deadline - time.monotonic())))
        module.emit('stopped')
        return 0
    finally:
        os.close(lock)
