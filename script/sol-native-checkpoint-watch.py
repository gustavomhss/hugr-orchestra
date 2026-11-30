#!/usr/bin/env python3
"""Receive encrypted native checkpoints on the operator Mac; never start a provider.

The SSH helper is invoked as: HELPER RUN_ID 'one remote shell command'.
Create DIRECTORY/stop-checkpoints to stop between operations or during the wait.
--once retries until one checkpoint is locally durable and remotely acknowledged.
Continuous watching stops after its lifetime or consecutive-failure limit; these
technical stops never cancel an operation in progress or certify qualification.
Only the remote save command reads the databases. This process receives ciphertext
and the public receipt, and never reads an age identity or provider credentials.
"""

import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import stat
import subprocess
import sys
import tempfile
import time


FORMAT = "orchestra-native-checkpoint-v1"
MAX_BYTES = 2 * 1024**3 + 16 * 1024**2
FIELDS = {
    "format", "checkpointID", "checkpointFile", "ciphertextSHA256",
    "ciphertextBytes", "ciphertextReadback", "decryptedReadback",
    "qualificationReceipt",
}
STATES = ("running", "interrupted", "failed", "held", "waiting-owner")
STOP_NAME = "stop-checkpoints"

# Arguments remain positional data, including the public recipient. No shell
# interpolation enters Python source, and source databases are never changed here.
REMOTE_SAVE = r"""
import os, pathlib, stat, sys
root, project, session, recipient, state, operator_relative = sys.argv[1:]
root = pathlib.Path(root).resolve(strict=True)
operator = root / operator_relative
if operator.is_symlink() or not operator.is_file() or root not in operator.resolve(strict=True).parents:
    sys.exit(2)
destination = root / 'checkpoint-out'
if destination.is_symlink():
    sys.exit(2)
destination.mkdir(mode=0o700, exist_ok=True)
info = destination.stat()
if not stat.S_ISDIR(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o700 or info.st_uid != os.getuid():
    sys.exit(2)
os.umask(0o077)
os.execv(sys.executable, [sys.executable,
    str(operator), 'save',
    '--database', str(root / 'orchestra.sqlite'),
    '--authoring-database', str(root / 'data/orchestra/relay' / project / 'authoring.sqlite3'),
    '--destination', str(destination), '--recipient', recipient,
    '--session-id', session, '--technical-state', state])
"""

REMOTE_ACK = r"""
import json, os, pathlib, stat, sys, tempfile, time
directory = pathlib.Path(sys.argv[1])
ack = json.loads(sys.argv[2])
info = directory.stat()
if directory.is_symlink() or not stat.S_ISDIR(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o700 or info.st_uid != os.getuid():
    sys.exit(2)
path = directory / 'checkpoint-ack.json'
if path.is_symlink() or (path.exists() and not path.is_file()):
    sys.exit(2)
ack['receivedAt'] = int(time.time())
data = (json.dumps(ack, sort_keys=True, separators=(',', ':')) + '\n').encode()
descriptor, temporary = tempfile.mkstemp(prefix='.checkpoint-ack-', dir=directory)
try:
    with os.fdopen(descriptor, 'wb') as output:
        output.write(data)
        output.flush()
        os.fsync(output.fileno())
    os.replace(temporary, path)
    descriptor = os.open(directory, os.O_RDONLY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
finally:
    if os.path.exists(temporary):
        os.unlink(temporary)
print(json.dumps({'ok': True, 'checkpointID': ack['checkpointID']}))
"""


class OperatorError(Exception):
    """Carries only a fixed public status, never a subprocess diagnostic."""


class Parser(argparse.ArgumentParser):
    def error(self, _message):
        raise OperatorError("invalid_arguments")


def emit(status, receipt=None):
    event = {"status": status}
    if receipt is not None:
        for key in ("checkpointID", "ciphertextSHA256", "ciphertextBytes"):
            event[key] = receipt[key]
    print(json.dumps(event, separators=(",", ":")), flush=True)


def encode(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":")) + "\n").encode()


def flush_directory(directory):
    descriptor = os.open(directory, os.O_RDONLY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def flush_file(output):
    output.flush()
    os.fsync(output.fileno())
    # On macOS this also requests the drive's cache flush, where available.
    if sys.platform == "darwin" and hasattr(fcntl, "F_FULLFSYNC"):
        fcntl.fcntl(output.fileno(), fcntl.F_FULLFSYNC)


def private_file(path):
    info = path.lstat()
    if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o600 or info.st_uid != os.getuid():
        raise OperatorError("local_file_refused")


def write_new(path, content):
    if path.exists() or path.is_symlink():
        private_file(path)
        if path.stat().st_size != len(content) or path.read_bytes() != content:
            raise OperatorError("local_name_collision")
        return
    descriptor, temporary = tempfile.mkstemp(prefix=".checkpoint-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as output:
            output.write(content)
            flush_file(output)
        os.link(temporary, path)  # Atomic publication without replacement.
        flush_directory(path.parent)
    finally:
        os.unlink(temporary)


def validate_receipt(value, save_response=False):
    expected = FIELDS | ({"ok"} if save_response else set())
    if not isinstance(value, dict) or set(value) != expected:
        raise OperatorError("receipt_rejected")
    if save_response and value.get("ok") is not True:
        raise OperatorError("capture_retry")
    receipt = {key: value[key] for key in FIELDS}
    identifier = receipt["checkpointID"]
    digest = receipt["ciphertextSHA256"]
    if not isinstance(identifier, str) or not re.fullmatch(r"[0-9a-f]{32}", identifier):
        raise OperatorError("receipt_rejected")
    if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
        raise OperatorError("receipt_rejected")
    if receipt["checkpointFile"] != f"checkpoint-{identifier}.age":
        raise OperatorError("receipt_rejected")
    size = receipt["ciphertextBytes"]
    if type(size) is not int or not 0 < size <= MAX_BYTES:
        raise OperatorError("receipt_rejected")
    if (receipt["format"] != FORMAT or receipt["ciphertextReadback"] is not True
            or receipt["decryptedReadback"] is not False
            or receipt["qualificationReceipt"] is not False):
        raise OperatorError("receipt_rejected")
    return receipt


def helper(args, command, output=None, operation="remote"):
    result = subprocess.run(
        [str(args.ssh_helper), args.run_id, command],
        stdin=subprocess.DEVNULL, stdout=output if output is not None else subprocess.PIPE,
        stderr=subprocess.DEVNULL, timeout=660, check=False,
    )
    if result.returncode == 255:
        raise OperatorError("ssh_transport_retry")
    if result.returncode:
        # Exit 2 is the checkpoint CLI's refusal, not proof that SSH failed.
        # Neither raw stdout nor stderr is included in these fixed diagnostics.
        if operation == "capture" and result.returncode == 2:
            raise OperatorError("checkpoint_capture_retry")
        raise OperatorError("remote_operation_retry")
    if output is not None:
        return None
    if len(result.stdout) > 16384:
        raise OperatorError("response_rejected")
    return result.stdout


def capture(args):
    command = shlex.join([
        "python3", "-c", REMOTE_SAVE, args.remote_root, args.project_id,
        args.session_id, args.recipient, args.technical_state, args.checkpoint_operator_relative,
    ])
    return validate_receipt(json.loads(helper(args, command, operation="capture")), save_response=True)


def verify_ciphertext(path, receipt):
    private_file(path)
    if path.stat().st_size != receipt["ciphertextBytes"]:
        raise OperatorError("ciphertext_rejected")
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    if digest.hexdigest() != receipt["ciphertextSHA256"]:
        raise OperatorError("ciphertext_rejected")


def receive(args, receipt):
    remote = PurePosixPath(args.remote_root) / "checkpoint-out"
    identifier = receipt["checkpointID"]
    receipt_name = f"checkpoint-{identifier}.receipt.json"
    downloaded = helper(args, shlex.join(["cat", "--", str(remote / receipt_name)]))
    if validate_receipt(json.loads(downloaded)) != receipt:
        raise OperatorError("receipt_rejected")
    local = args.directory / receipt["checkpointFile"]
    if not local.exists() and not local.is_symlink():
        descriptor, temporary = tempfile.mkstemp(prefix=".checkpoint-", dir=args.directory)
        try:
            with os.fdopen(descriptor, "wb") as output:
                helper(args, shlex.join(["cat", "--", str(remote / local.name)]), output)
                flush_file(output)
            verify_ciphertext(Path(temporary), receipt)
            os.link(temporary, local)
            flush_directory(args.directory)
        finally:
            os.unlink(temporary)  # Only this attempt's incomplete staging file.
    verify_ciphertext(local, receipt)
    write_new(args.directory / receipt_name, downloaded)
    if (args.directory / receipt_name).read_bytes() != downloaded:
        raise OperatorError("receipt_readback_failed")
    flush_directory(args.directory)

    # These acknowledgements are created only after both received files have
    # been validated, fsynced and published in the private operator directory.
    ack = {
        "format": "orchestra-checkpoint-custody-v1",
        "checkpointID": identifier,
        "ciphertextSHA256": receipt["ciphertextSHA256"],
        "ciphertextBytes": receipt["ciphertextBytes"],
        "operatorFilesDurable": True,
    }
    write_new(args.directory / f"checkpoint-{identifier}.local-ack.json", encode(ack))
    response = json.loads(helper(args, shlex.join([
        "python3", "-c", REMOTE_ACK, args.remote_root, encode(ack).decode().strip(),
    ])))
    if response != {"ok": True, "checkpointID": identifier}:
        raise OperatorError("remote_ack_retry")


def arguments():
    parser = Parser(description=__doc__)
    parser.add_argument("--ssh-helper", required=True, type=Path)
    parser.add_argument("--run-id", required=True)
    parser.add_argument("--remote-root", default="/home/runner/work/_temp/sol-native-recovery")
    parser.add_argument("--checkpoint-operator-relative", default="runtime/script/sol-native-checkpoint.py")
    parser.add_argument("--directory", required=True, type=Path)
    parser.add_argument("--recipient", required=True)
    parser.add_argument("--interval-seconds", type=int, default=180)
    parser.add_argument("--max-runtime-seconds", type=int, default=21600)
    parser.add_argument("--max-consecutive-failures", type=int, default=3)
    parser.add_argument("--once", action="store_true")
    parser.add_argument("--technical-state", choices=STATES, default="running")
    parser.add_argument("--session-id", default="ses_ddcdd167effe1eV28PIu3oGtEJ")
    parser.add_argument("--project-id", default="6d2de99a197af9c167f4291bc31321b4dd341c0c")
    args = parser.parse_args()
    if (not args.ssh_helper.is_absolute() or args.ssh_helper.is_symlink()
            or not args.ssh_helper.is_file() or not os.access(args.ssh_helper, os.X_OK)
            or not args.directory.is_absolute() or args.directory.is_symlink()
            or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,127}", args.run_id)
            or not re.fullmatch(r"age1[a-z0-9]{58}", args.recipient)
            or not re.fullmatch(r"[0-9a-f]{40}", args.project_id)
            or not re.fullmatch(r"[A-Za-z0-9_]{1,160}", args.session_id)
            or not 1 <= args.interval_seconds <= 86400
            or not 1 <= args.max_runtime_seconds <= 86400
            or not 1 <= args.max_consecutive_failures <= 100):
        raise OperatorError("invalid_arguments")
    remote = PurePosixPath(args.remote_root)
    if (not remote.is_absolute() or str(remote) == "/" or ".." in remote.parts
            or any(ord(character) < 32 for character in args.remote_root)):
        raise OperatorError("invalid_remote_root")
    operator = PurePosixPath(args.checkpoint_operator_relative)
    if (operator.is_absolute() or str(operator) != args.checkpoint_operator_relative
            or str(operator) == "." or ".." in operator.parts
            or any(ord(character) < 32 for character in args.checkpoint_operator_relative)):
        raise OperatorError("invalid_checkpoint_operator")
    args.directory.mkdir(mode=0o700, exist_ok=True)
    info = args.directory.stat()
    if not stat.S_ISDIR(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o700 or info.st_uid != os.getuid():
        raise OperatorError("operator_directory_not_private")
    args.directory = args.directory.resolve(strict=True)
    return args


def main():
    os.umask(0o077)
    args = arguments()
    lock_path = args.directory / ".checkpoint-watch.lock"
    lock = os.open(lock_path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        private_file(lock_path)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise OperatorError("operator_already_running")
        stop = args.directory / STOP_NAME
        pending = None
        failures = 0
        runtime_deadline = time.monotonic() + args.max_runtime_seconds
        emit("started")
        while not stop.exists():
            if not args.once and time.monotonic() >= runtime_deadline:
                emit("technical_stop_runtime_limit", pending)
                return 2
            delay = min(args.interval_seconds, 30)
            try:
                if pending is None:
                    pending = capture(args)
                    emit("captured", pending)
                if stop.exists():
                    break
                receive(args, pending)
                emit("durable_acknowledged", pending)
                pending = None
                failures = 0
                if args.once:
                    return 0
                delay = args.interval_seconds
            except OperatorError as error:
                failures += 1
                emit(str(error), pending)
            except (OSError, subprocess.SubprocessError, ValueError, TypeError, KeyError):
                failures += 1
                emit("operation_retry", pending)
            if not args.once and failures >= args.max_consecutive_failures:
                emit("technical_stop_consecutive_failures", pending)
                return 2
            deadline = time.monotonic() + delay
            if not args.once:
                deadline = min(deadline, runtime_deadline)
            while not stop.exists() and time.monotonic() < deadline:
                time.sleep(min(1, max(0, deadline - time.monotonic())))
        emit("stopped")
        return 0
    finally:
        os.close(lock)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        emit("interrupted")
        sys.exit(130)
    except OperatorError as error:
        emit(str(error))
        sys.exit(2)
    except (OSError, ValueError, TypeError):
        emit("operator_configuration_failed")
        sys.exit(2)
