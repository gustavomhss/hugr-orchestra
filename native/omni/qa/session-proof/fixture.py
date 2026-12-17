"""A real fork/setsid/double-fork fixture; never infers cleanup from a closed pipe."""

import json
import os
import signal
import socket
import sys

from support import identity


LITERAL_ARGUMENT = 'literal $HOME %h with space "double quotes"'
LITERAL_ENVIRONMENT = "literal $HOME %h with space\nsecond line"


def resistant():
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    signal.signal(signal.SIGHUP, signal.SIG_IGN)


def detach_stdio():
    descriptor = os.open("/dev/null", os.O_RDWR)
    for destination in (0, 1, 2):
        os.dup2(descriptor, destination)
    if descriptor > 2:
        os.close(descriptor)


def descendant(role, descriptor):
    resistant()
    detach_stdio()
    value = {"role": role, **identity(os.getpid())}
    os.write(descriptor, (json.dumps(value) + "\n").encode())
    os.close(descriptor)
    while True:
        signal.pause()


def child(role, double_fork=False):
    reader, writer = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.close(reader)
        if double_fork:
            os.setsid()
            if os.fork() != 0:
                os._exit(0)
        descendant(role, writer)
        os._exit(99)
    os.close(writer)
    with os.fdopen(reader) as handle:
        value = json.loads(handle.readline())
    if double_fork:
        _, status = os.waitpid(pid, 0)
        if status != 0:
            raise RuntimeError("Double-fork intermediate failed")
    return value


def main():
    if sys.argv[1] == "sentinel":
        resistant()
        print(json.dumps({"event": "ready", "root": identity(os.getpid())}), flush=True)
        while True:
            signal.pause()
    if len(sys.argv) != 4 or sys.argv[1] != "root" or sys.argv[3] != LITERAL_ARGUMENT:
        raise AssertionError("Literal command arguments were changed")
    if os.environ.get("FABRIC_PROOF_LITERAL") != LITERAL_ENVIRONMENT:
        raise AssertionError("Literal environment was changed")
    if os.getcwd() != os.environ.get("FABRIC_PROOF_CWD"):
        raise AssertionError("Literal working directory was changed")
    with socket.socket(socket.AF_UNIX) as control:
        control.bind(sys.argv[2])
        control.listen(1)
        root = identity(os.getpid())
        children = [child("child"), child("double-fork", double_fork=True)]
        if children[1]["sessionId"] == root["sessionId"]:
            raise AssertionError("setsid did not establish a distinct session")
        print(json.dumps({"event": "ready", "root": root, "children": children,
                          "invocationId": os.environ.get("INVOCATION_ID"),
                          "literalArgv": True, "literalEnvironment": True,
                          "literalCwd": True, "detachedStdio": True,
                          "resistantSignals": ["SIGTERM", "SIGHUP"],
                          "doubleFork": True}), flush=True)
        connection, _ = control.accept()
        with connection:
            if connection.recv(64) != b"exit\n":
                raise AssertionError("Unknown proof control message")
            connection.sendall(b"exiting\n")
    # Deliberately do not kill/wait children. Their cleanup must come from the manager.
    os._exit(0)


if __name__ == "__main__":
    main()
