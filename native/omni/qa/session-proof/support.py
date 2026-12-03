"""Linux identity and systemd oracles for the Actions-only session mechanism proof."""

import json
import os
from pathlib import Path
import select
import signal
import subprocess
import time


PROPERTIES = (
    "LoadState", "ActiveState", "SubState", "MainPID", "InvocationID", "ControlGroup",
    "Type", "ExitType", "KillMode", "SendSIGKILL", "TimeoutStopUSec", "Restart",
    "RemainAfterExit", "Delegate",
)


def run(argv, environment, timeout=10, check=True):
    result = subprocess.run(argv, env=environment, cwd="/", capture_output=True,
                            text=True, timeout=timeout, check=False)
    if check and result.returncode:
        raise RuntimeError(f"{argv[0]} exited {result.returncode}: {result.stderr.strip()}")
    return result


def properties(unit, environment):
    result = run(["/usr/bin/systemctl", "--user", "--no-ask-password", "show", unit,
                  "--property=" + ",".join(PROPERTIES)], environment, check=False)
    fields = dict(line.split("=", 1) for line in result.stdout.splitlines() if "=" in line)
    if result.returncode and fields.get("LoadState") != "not-found":
        raise RuntimeError("Cannot query the user manager: " + result.stderr.strip())
    if not fields.get("LoadState"):
        raise RuntimeError("The user manager returned no LoadState")
    return fields


def identity(pid):
    stat = Path(f"/proc/{pid}/stat").read_text()
    fields = stat[stat.rindex(")") + 2:].split()
    uid = next(line for line in Path(f"/proc/{pid}/status").read_text().splitlines()
               if line.startswith("Uid:"))
    groups = Path(f"/proc/{pid}/cgroup").read_text().splitlines()
    group = next((line[3:] for line in groups if line.startswith("0::")), None)
    if group is None:
        raise RuntimeError("The process has no unified cgroup v2 membership")
    return {"pid": pid, "birth": Path("/proc/sys/kernel/random/boot_id").read_text().strip()
            + ":" + fields[19], "parentPid": int(fields[1]), "sessionId": int(fields[3]),
            "uids": [int(value) for value in uid.split()[1:]], "cgroup": group}


class Pinned:
    """A pidfd pinned only after comparing the fixture's native birth identity."""

    def __init__(self, expected):
        self.identity = expected
        if identity(expected["pid"])["birth"] != expected["birth"]:
            raise AssertionError("Fixture identity changed before pinning")
        self.fd = os.pidfd_open(expected["pid"])
        if self.exited() or identity(expected["pid"])["birth"] != expected["birth"]:
            os.close(self.fd)
            raise AssertionError("Fixture identity changed while pinning")

    def exited(self):
        return bool(select.select([self.fd], [], [], 0)[0])

    def send(self, number):
        signal.pidfd_send_signal(self.fd, number)

    def wait(self, timeout=10):
        if not select.select([self.fd], [], [], timeout)[0]:
            raise TimeoutError("Pinned fixture did not terminate before the deadline")

    def close(self):
        os.close(self.fd)


def marker(process, timeout=10):
    deadline = time.monotonic() + timeout
    buffer = b""
    while b"\n" not in buffer:
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([process.stdout], [], [], remaining)[0]:
            raise TimeoutError("Fixture readiness marker was not received")
        chunk = os.read(process.stdout.fileno(), 65536)
        if not chunk:
            diagnostic = process.stderr.read().decode(errors="replace") if process.poll() is not None else ""
            raise RuntimeError("Fixture ended before readiness: " + diagnostic)
        buffer += chunk
        if len(buffer) > 65536:
            raise RuntimeError("Fixture marker exceeds the proof's size bound")
    value = json.loads(buffer.split(b"\n", 1)[0])
    if value.get("event") != "ready":
        raise AssertionError("Unexpected fixture marker")
    return value


def group_directory(group):
    if not group.startswith("/") or ".." in group.split("/"):
        raise AssertionError("Invalid ControlGroup from the manager")
    return Path("/sys/fs/cgroup") / group.lstrip("/")


def group_populated(group):
    try:
        text = (group_directory(group) / "cgroup.events").read_text()
    except FileNotFoundError:
        return False
    values = dict(line.split() for line in text.splitlines())
    return values.get("populated") == "1"


def wait_group_empty(group, timeout=10):
    try:
        handle = (group_directory(group) / "cgroup.events").open()
    except FileNotFoundError:
        return
    with handle:
        poller = select.poll()
        poller.register(handle.fileno(), select.POLLPRI | select.POLLERR | select.POLLHUP)
        deadline = time.monotonic() + timeout
        while True:
            handle.seek(0)
            values = dict(line.split() for line in handle.read().splitlines())
            if values.get("populated") == "0":
                return
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not poller.poll(max(1, int(remaining * 1000))):
                raise TimeoutError("The owned cgroup did not become empty")


def cleanup_unit(unit, environment, pins):
    """Signal only pinned proof identities and the exact unit generated for this case."""
    errors = []
    for pinned in pins:
        try:
            if not pinned.exited():
                pinned.send(signal.SIGKILL)
            pinned.wait()
        except (OSError, TimeoutError) as error:
            errors.append(str(error))
    try:
        if properties(unit, environment)["LoadState"] != "not-found":
            run(["/usr/bin/systemctl", "--user", "--no-ask-password", "kill",
                 "--kill-whom=all", "--signal=SIGKILL", unit], environment, check=False)
            result = run(["/usr/bin/systemctl", "--user", "--no-ask-password", "stop", unit],
                         environment, check=False)
            if result.returncode and properties(unit, environment)["LoadState"] != "not-found":
                errors.append("Could not stop the proof's unit: " + result.stderr.strip())
    except (OSError, RuntimeError, subprocess.TimeoutExpired) as error:
        errors.append(str(error))
    return errors


def finish_bridge(process):
    if process.poll() is None:
        process.terminate()
    try:
        process.communicate(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.communicate(timeout=5)
