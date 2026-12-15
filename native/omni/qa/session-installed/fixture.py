"""Ordinary programs used by the installed-session acceptance, without a Fabric adapter."""

import json
import os
from pathlib import Path
import signal
import socket
import sys

from support import identity


PREFIX = "FABRIC_SESSION_EVENT="
LITERAL = 'literal $HOME %h with space "quotes"\nsecond line'


def emit(event, **fields):
    print(PREFIX + json.dumps({"event": event, **fields}), flush=True)


def resistant():
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    signal.signal(signal.SIGHUP, signal.SIG_IGN)


def detached_child(role, double_fork=False):
    reader, writer = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.close(reader)
        if double_fork:
            os.setsid()
            if os.fork() != 0:
                os._exit(0)
        resistant()
        null = os.open("/dev/null", os.O_RDWR)
        for destination in (0, 1, 2):
            os.dup2(null, destination)
        if null > 2:
            os.close(null)
        os.write(writer, (json.dumps({"role": role, **identity(os.getpid())}) + "\n").encode())
        os.close(writer)
        while True:
            signal.pause()
    os.close(writer)
    with os.fdopen(reader) as handle:
        value = json.loads(handle.readline())
    if double_fork:
        _, status = os.waitpid(pid, 0)
        if status != 0:
            raise RuntimeError("The double-fork intermediate failed")
    return value


def report(label):
    mask = os.umask(0)
    os.umask(mask)
    emit("report", label=label, process=identity(os.getpid()), root=identity(os.getppid()),
         sessionId=os.environ.get("FABRIC_SESSION_ID"), cwd=os.getcwd(), umask=mask,
         startupCount=int(os.environ.get("FABRIC_STARTUP_COUNT", "0")),
         loginCount=int(os.environ.get("FABRIC_LOGIN_COUNT", "0")),
         terminal=all(os.isatty(fd) for fd in (0, 1, 2)),
         literalEnvironment=os.environ.get("FABRIC_TEST_LITERAL") == LITERAL,
         previousStatus=int(sys.argv[3]) if len(sys.argv) > 3 else None,
         attemptMarkerExported="_HUGR_FABRIC_ATTEMPT_PID" in os.environ)


def root():
    control_path, expected_cwd, literal = sys.argv[2:]
    if literal != LITERAL or os.environ.get("FABRIC_TEST_LITERAL") != LITERAL:
        raise AssertionError("Literal argv/environment did not survive session entry")
    if os.getcwd() != expected_cwd:
        raise AssertionError("The caller's working directory was not retained")
    if "PATH" in os.environ:
        raise AssertionError("An absent caller variable was reintroduced by the manager")
    forbidden = ("INVOCATION_ID", "SYSTEMD_EXEC_PID", "NOTIFY_SOCKET", "LISTEN_FDS", "LISTEN_PID")
    if any(name in os.environ for name in forbidden):
        raise AssertionError("Manager activation metadata leaked to the target")
    mask = os.umask(0)
    os.umask(mask)
    if mask != 0o077:
        raise AssertionError("The caller's umask was not retained")
    created = Path("created-with-session-umask")
    created.write_text("fixture\n")
    if created.stat().st_mode & 0o777 != 0o600:
        raise AssertionError("A newly created file did not honor the caller's umask")
    signal.signal(signal.SIGHUP, signal.SIG_IGN)
    with socket.socket(socket.AF_UNIX) as control:
        control.settimeout(120)
        control.bind(control_path)
        control.listen(1)
        own = identity(os.getpid())
        children = [detached_child("child"), detached_child("double-fork", True)]
        emit("root-ready", root=own, children=children,
             sessionId=os.environ.get("FABRIC_SESSION_ID"), literalArgv=True,
             literalEnvironment=True, absentEnvironment=True, activationMetadataAbsent=True,
             literalCwd=True, umask=mask, createdFileMode=0o600,
             terminal=all(os.isatty(fd) for fd in (0, 1, 2)),
             resistantSignals=["SIGTERM", "SIGHUP"])
        connection, _ = control.accept()
        with connection:
            if connection.recv(64) != b"exit\n":
                raise AssertionError("Unexpected root control request")
            connection.sendall(b"exiting\n")
    os._exit(0)


def job():
    def changed(number, _):
        if number == signal.SIGINT:
            emit("job-interrupted")
            raise SystemExit(130)
        if number == signal.SIGCONT:
            emit("job-continued")
        if number == signal.SIGWINCH:
            size = os.get_terminal_size(0)
            emit("job-resized", columns=size.columns, lines=size.lines)
    for number in (signal.SIGINT, signal.SIGCONT, signal.SIGWINCH):
        signal.signal(number, changed)
    emit("job-ready", process=identity(os.getpid()), foreground=os.tcgetpgrp(0),
         processGroup=os.getpgrp(), terminal=all(os.isatty(fd) for fd in (0, 1, 2)))
    while True:
        signal.pause()


def main():
    mode = sys.argv[1]
    if mode == "report":
        report(sys.argv[2])
    elif mode == "root":
        root()
    elif mode == "job":
        job()
    elif mode in ("spawn", "agent-child"):
        value = {"root": identity(os.getpid()), "parent": identity(os.getppid()),
                 "children": [detached_child("child"), detached_child("double-fork", True)]}
        if mode == "agent-child":
            Path(sys.argv[2]).write_text(json.dumps(value) + "\n")
            print("fixture-child-ready", flush=True)
        else:
            emit("spawned", **value)
    elif mode == "sentinel":
        resistant()
        emit("sentinel-ready", root=identity(os.getpid()))
        while True:
            signal.pause()
    else:
        raise AssertionError("Unknown fixture mode")


if __name__ == "__main__":
    main()
