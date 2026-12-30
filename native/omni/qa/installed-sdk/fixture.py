"""Linux installed-SDK workload and independent pidfd witness; Python is QA-only."""

import json
import os
from pathlib import Path
import select
import signal
import subprocess
import sys
import time


def identity(pid):
    fields = Path(f"/proc/{pid}/stat").read_text().rsplit(") ", 1)[1].split()
    if len(fields) < 20 or fields[0] not in "RSDZTWXxKPI":
        raise RuntimeError("Unknown Linux process state")
    uids = next(line.split()[1:] for line in Path(f"/proc/{pid}/status").read_text().splitlines()
                if line.startswith("Uid:"))
    return {"pid": pid, "birth": Path("/proc/sys/kernel/random/boot_id").read_text().strip()
            + ":" + fields[19], "parentPid": int(fields[1]), "sessionId": int(fields[3]),
            "state": fields[0], "uids": [int(value) for value in uids]}


def register(registry, role):
    member = identity(os.getpid())
    data = (json.dumps({"role": role, "identity": member}) + "\n").encode()
    fd = os.open(registry, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)
    try:
        if os.write(fd, data) != len(data):
            raise RuntimeError("Incomplete fixture identity record")
    finally:
        os.close(fd)
    return member


def same(expected, current):
    return all(current[key] == expected[key] for key in ("pid", "birth", "sessionId", "uids"))


class Pinned:
    def __init__(self, expected):
        if not same(expected, identity(expected["pid"])):
            raise RuntimeError("Fixture identity changed before pinning")
        self.member = expected
        self.fd = os.pidfd_open(expected["pid"], 0)
        try:
            if not same(expected, identity(expected["pid"])) or self.exited():
                raise RuntimeError("Fixture identity changed while pinning")
        except Exception:
            os.close(self.fd)
            raise

    def exited(self):
        return bool(select.select([self.fd], [], [], 0)[0])

    def close(self):
        os.close(self.fd)


def terminate(pins):
    for pin in pins:
        if not pin.exited():
            signal.pidfd_send_signal(pin.fd, signal.SIGKILL)
    deadline = time.monotonic() + 5
    for pin in pins:
        remaining = max(0, deadline - time.monotonic())
        if not select.select([pin.fd], [], [], remaining)[0]:
            raise TimeoutError("Pinned fixture survived cleanup")


def witness(registry):
    sentinel = register(registry, "pidfd-witness")
    pins = {}
    try:
        for line in sys.stdin:
            request = json.loads(line)
            response = {"id": request["id"], "sentinel": sentinel}
            try:
                members = request.get("members", [])
                keys = [f'{member["pid"]}:{member["birth"]}' for member in members]
                if request["op"] == "pin":
                    for key, member in zip(keys, members):
                        if key in pins:
                            raise RuntimeError("Duplicate pin request")
                        pins[key] = Pinned(member)
                elif request["op"] == "cleanup":
                    terminate(list(pins.values()))
                elif request["op"] not in ("state", "identity", "quit"):
                    raise RuntimeError("Unknown witness operation")
                response["states"] = [{"pid": pins[key].member["pid"],
                                       "birth": pins[key].member["birth"],
                                       "exited": pins[key].exited()} for key in keys]
            except Exception as error:
                response["error"] = str(error)
            print(json.dumps(response), flush=True)
            if request["op"] == "quit":
                return
    finally:
        for pin in pins.values():
            pin.close()


def resistant():
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    signal.signal(signal.SIGHUP, signal.SIG_IGN)


def ready_pipe(fd):
    data = b""
    deadline = time.monotonic() + 5
    while b"\n" not in data:
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([fd], [], [], remaining)[0]:
            raise TimeoutError("Descendant readiness timed out")
        chunk = os.read(fd, 65536)
        if not chunk or len(data) + len(chunk) > 65536:
            raise RuntimeError("Incomplete descendant readiness")
        data += chunk
    return json.loads(data.split(b"\n", 1)[0])


def tree(registry, depth, notify=None, ready=None):
    resistant()
    members = [register(registry, "tree-" + str(depth))]
    if depth:
        read, write = os.pipe()
        subprocess.Popen([sys.executable, __file__, "descendant", registry, str(depth - 1), str(write)],
                         pass_fds=(write,), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
        os.close(write)
        try:
            members += ready_pipe(read)
        finally:
            os.close(read)
    if notify is not None:
        os.write(notify, (json.dumps(members) + "\n").encode())
        os.close(notify)
    else:
        event = {"event": "tree-ready", "members": members}
        print("FABRIC_READY " + json.dumps(event), flush=True)
        print("FABRIC_TREE_STDERR", file=sys.stderr, flush=True)
        if ready:
            pending = ready + ".pending"
            Path(pending).write_text(json.dumps(event))
            os.replace(pending, ready)
    while True:
        signal.pause()


def tty(registry):
    resistant()
    member = register(registry, "pty-root")

    def on_resize(number, _frame):
        size = os.get_terminal_size(0)
        event = {"signal": signal.Signals(number).name, "cols": size.columns, "rows": size.lines}
        data = ("FABRIC_RESIZED " + json.dumps(event) + "\n").encode()
        # Avoid re-entering Python's buffered stdout from a signal handler.
        if os.write(1, data) != len(data):
            raise RuntimeError("Incomplete PTY resize marker")

    signal.signal(signal.SIGWINCH, on_resize)
    size = os.get_terminal_size(0)
    event = {"event": "pty-ready", "members": [member], "tty": [os.isatty(fd) for fd in (0, 1, 2)],
             "cols": size.columns, "rows": size.lines}
    print("FABRIC_READY " + json.dumps(event), flush=True)
    for line in sys.stdin:
        command = line.rstrip("\r\n")
        if command == "ping-installed-sdk":
            print("FABRIC_PONG installed-sdk", flush=True)
        elif command == "size":
            size = os.get_terminal_size(0)
            print("FABRIC_SIZE " + json.dumps({"cols": size.columns, "rows": size.lines}), flush=True)
        else:
            raise RuntimeError("Unexpected PTY input: " + command)


def cleanup(registry):
    pins = []
    inspected = []
    try:
        entries = [json.loads(line) for line in Path(registry).read_text().splitlines()]
        unique = {f'{entry["identity"]["pid"]}:{entry["identity"]["birth"]}': entry["identity"]
                  for entry in entries}
        for expected in unique.values():
            try:
                current = identity(expected["pid"])
            except ProcessLookupError:
                inspected.append({**expected, "cleanup": "absent"})
                continue
            except FileNotFoundError:
                inspected.append({**expected, "cleanup": "absent"})
                continue
            if current["birth"] != expected["birth"]:
                inspected.append({**expected, "cleanup": "reused-not-signalled"})
                continue
            if not same(expected, current):
                raise RuntimeError("Cleanup refused a changed UID or session identity")
            if current["state"] in "ZXx":
                inspected.append({**expected, "cleanup": "already-terminated"})
                continue
            try:
                pins.append(Pinned(expected))
            except (FileNotFoundError, ProcessLookupError, RuntimeError):
                # Natural exit can race failure cleanup; re-observe, never signal an unpinned PID.
                try:
                    after = identity(expected["pid"])
                except (FileNotFoundError, ProcessLookupError):
                    inspected.append({**expected, "cleanup": "exited-during-pin"})
                    continue
                if after["birth"] != expected["birth"] or after["state"] in "ZXx":
                    inspected.append({**expected, "cleanup": "exited-during-pin"})
                    continue
                raise
            inspected.append({**expected, "cleanup": "pidfd"})
        terminate(pins)
        print(json.dumps({"status": "pass", "scope": "registered identities only", "members": inspected}), flush=True)
    finally:
        for pin in pins:
            pin.close()


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "finite":
        print("installed stdout", flush=True)
        print("installed stderr", file=sys.stderr, flush=True)
        sys.exit(int(sys.argv[2]))
    elif mode == "tree":
        tree(sys.argv[2], 2, ready=sys.argv[3] if len(sys.argv) > 3 else None)
    elif mode == "descendant":
        tree(sys.argv[2], int(sys.argv[3]), notify=int(sys.argv[4]))
    elif mode == "tty":
        tty(sys.argv[2])
    elif mode == "witness":
        witness(sys.argv[2])
    elif mode == "cleanup":
        cleanup(sys.argv[2])
    else:
        raise RuntimeError("Unknown installed-SDK fixture mode")
