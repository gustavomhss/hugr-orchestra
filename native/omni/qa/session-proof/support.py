"""Linux identity and systemd oracles for the Actions-only session mechanism proof."""

import errno
import json
import os
from pathlib import Path
import re
import select
import signal
import subprocess
import time


PROPERTIES = (
    "LoadState", "ActiveState", "SubState", "MainPID", "InvocationID", "ControlGroup",
    "Type", "ExitType", "KillMode", "SendSIGKILL", "TimeoutStopUSec", "Restart",
    "RemainAfterExit", "Delegate",
    "Result", "ExecMainCode", "ExecMainStatus",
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


def termination_summary(stderr):
    """Read the manager status retained by systemd-run --wait, without a GC race.

    systemd v255 src/run/run.c pins the unit with AddRef, maps Result/ExecMainCode/
    ExecMainStatus in run_context_update, and emits these fields before releasing it.
    https://github.com/systemd/systemd/blob/v255/src/run/run.c
    """
    text = stderr.decode(errors="strict")
    results = re.findall(r"^Finished with result: ([a-z-]+)$", text, re.MULTILINE)
    main = re.findall(r"^Main processes terminated with: code=([a-z]+)/status=([A-Z0-9]+)$",
                      text, re.MULTILINE)
    if len(results) != 1 or len(main) != 1:
        raise AssertionError("Missing or ambiguous systemd-run termination summary: " + text)
    code, status = main[0]
    if code == "exited" and status.isdecimal():
        native_code, native_status = os.CLD_EXITED, int(status)
    elif code == "killed" and status == "KILL":
        native_code, native_status = os.CLD_KILLED, int(signal.SIGKILL)
    else:
        raise AssertionError("Unexpected root termination: " + code + "/" + status)
    return {"source": "systemd-run --wait manager summary", "Result": results[0],
            "ExecMainCode": native_code, "ExecMainStatus": native_status,
            "rawMainStatus": "code=" + code + "/status=" + status}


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
    directory = group_directory(group)
    try:
        text = (directory / "cgroup.events").read_text()
    except OSError as error:
        require_group_removed(directory, error)
        return False
    return events_populated(text)


def events_populated(text):
    values = {}
    for line in text.splitlines():
        fields = line.split()
        if len(fields) != 2 or fields[0] in values:
            raise AssertionError("Malformed or duplicate cgroup.events field")
        values[fields[0]] = fields[1]
    if values.get("populated") not in ("0", "1"):
        raise AssertionError("cgroup.events needs exactly one populated value of 0 or 1")
    return values["populated"] == "1"


def require_group_removed(directory, error):
    # An open kernfs events file can become ENODEV when the manager removes its cgroup.
    # Only absence of the directory itself proves removal; a missing/broken events file does not.
    if error.errno not in (errno.ENOENT, errno.ENODEV):
        raise error
    try:
        directory.stat(follow_symlinks=False)
    except FileNotFoundError as missing:
        if missing.errno == errno.ENOENT:
            return
        raise
    raise error


def wait_group_empty(group, timeout=10):
    directory = group_directory(group)
    try:
        handle = (directory / "cgroup.events").open()
    except OSError as error:
        require_group_removed(directory, error)
        return
    with handle:
        poller = select.poll()
        poller.register(handle.fileno(), select.POLLPRI | select.POLLERR | select.POLLHUP)
        deadline = time.monotonic() + timeout
        while True:
            try:
                handle.seek(0)
                populated = events_populated(handle.read())
            except OSError as error:
                require_group_removed(directory, error)
                return
            if not populated:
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
