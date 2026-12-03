#!/usr/bin/env python3
"""Direct OS PTY adapter for the macOS Python QA-C diagnostic."""

import errno
import fcntl
import json
import os
import pty
import select
import signal
import struct
import sys
import termios
import time


def emit(**event):
    print(json.dumps(event), flush=True)


def read_pty(master):
    try:
        return os.read(master, 8192)
    except OSError as error:
        if error.errno != errno.EIO:
            raise
        return b""


def write_pty(master, data, deadline):
    while data:
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([], [master], [], remaining)[1]:
            raise TimeoutError("direct PTY write exceeded its deadline")
        try:
            data = data[os.write(master, data):]
        except BlockingIOError:
            continue


def clean_root(pid):
    try:
        # This adapter owns the unreaped child and the session created by forkpty.
        os.killpg(pid, signal.SIGKILL)
    except ProcessLookupError:
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass  # An exited child still needs to be reaped.
    deadline = time.monotonic() + 4
    while time.monotonic() < deadline:
        if os.waitpid(pid, os.WNOHANG)[0]:
            return
        select.select([], [], [], 0.02)
    raise TimeoutError("direct PTY root could not be reaped")


def interrupted(_number, _frame):
    raise SystemExit("direct PTY adapter was terminated")


def main():
    if sys.platform != "darwin" or os.environ.get("GITHUB_ACTIONS") != "true":
        raise RuntimeError("macOS GitHub Actions adapter required")
    signal.signal(signal.SIGTERM, interrupted)
    program, child_args = sys.argv[1], sys.argv[2:]
    pid, master = pty.fork()
    if pid == 0:
        try:
            fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", 30, 100, 0, 0))
            os.execv(program, [program, *child_args])
        except OSError as error:
            os.write(2, f"direct PTY exec: {error}\n".encode())
            os._exit(126)

    status, opened, pending, total = None, True, b"", 0
    deadline = time.monotonic() + 160
    try:
        os.set_blocking(master, False)
        emit(type="ready", pid=pid)
        while time.monotonic() < deadline:
            if status is None:
                ended, raw_status = os.waitpid(pid, os.WNOHANG)
                if ended:
                    status = raw_status
                    code = os.waitstatus_to_exitcode(status)
                    number = -code if code < 0 else None
                    name = next((item.name for item in signal.Signals if item.value == number), None)
                    emit(type="exit", rawWaitStatus=status, exitCode=code if code >= 0 else None,
                         signalNumber=number, signal=name)
            if status is not None and not opened:
                return
            fds, _, _ = select.select([0, *([master] if opened else [])], [], [], 0.05)
            if master in fds:
                data = read_pty(master)
                if data:
                    total += len(data)
                    if total > 1024 * 1024:
                        raise ValueError("direct PTY exceeded the transcript limit")
                    emit(type="data", hex=data.hex())
                else:
                    opened = False
                    emit(type="eof")
            if 0 in fds:
                data = os.read(0, 8192)
                if not data:
                    return
                pending += data
                if len(pending) > 65536:
                    raise ValueError("oversize direct PTY command")
                while b"\n" in pending:
                    line, pending = pending.split(b"\n", 1)
                    command = json.loads(line)
                    write_pty(master, bytes.fromhex(command["hex"]), min(deadline, time.monotonic() + 20))
                    emit(type="ack", id=command["id"])
        raise TimeoutError("direct PTY task deadline expired")
    finally:
        try:
            if status is None:
                clean_root(pid)
        finally:
            os.close(master)
        emit(type="cleaned")


if __name__ == "__main__":
    main()
