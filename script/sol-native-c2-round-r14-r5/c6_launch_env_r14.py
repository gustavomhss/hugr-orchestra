"""Read-only public C6 launch environment; no subprocess, database, native API or key-file read."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat

ROOT = Path("/home/runner/work/_temp/sol-native-recovery")
DERIVED_FROM = "89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55"
SELECTED = {"HOME", "PATH", "XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME",
            "ORCHESTRA_DB", "ORCHESTRA_INHERIT_CREDENTIALS", "ORCHESTRA_CONFIG_DIR",
            "ORCHESTRA_CREDENTIAL_KEY_FILE", "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT", "DBUS_SESSION_BUS_ADDRESS"}
EXTRA = {"HUGR_OMNI_ADDON", "HUGR_OMNI_SUPERVISOR", "GITHUB_ACTIONS", "RUNNER_OS"}
IDENTITY = ("pid", "startTimeTicks", "executableSHA256", "commandSHA256", "selectedEnvironmentSHA256")

def need(value, message):
    if not value:
        raise ValueError("C6 launch environment: " + message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def canonical(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()

def regular(path, limit=512 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, "physical regular path required")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid in (0, os.getuid())
             and 0 < before.st_size <= limit, "bounded host/owner regular file required")
        raw = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
    fields = ("st_dev", "st_ino", "st_mode", "st_uid", "st_gid", "st_nlink", "st_size", "st_mtime_ns", "st_ctime_ns")
    need(len(raw) == before.st_size and all(getattr(before, key) == getattr(after, key) ==
         getattr(path.lstat(), key) for key in fields), "file changed during public readback")
    return raw, {"path": str(path), "device": before.st_dev, "inode": before.st_ino,
                 "mode": format(stat.S_IMODE(before.st_mode), "04o"), "uid": before.st_uid, "gid": before.st_gid,
                 "nlink": before.st_nlink, "bytes": len(raw), "mtimeNS": before.st_mtime_ns,
                 "ctimeNS": before.st_ctime_ns, "sha256": sha(raw)}

def process(expected, host):
    pid_raw, _ = regular(ROOT / "orchestra.pid", 100)
    pid = int(pid_raw)
    need(type(expected["pid"]) is int and pid == expected["pid"], "actual qualified Serve PID differs")
    proc = Path("/proc") / str(pid)
    start = (proc / "stat").read_text().rsplit(")", 1)[1].split()[19]
    need(os.readlink(proc / "cwd") == str(ROOT / "runtime"), "Serve cwd differs")
    arguments = [item.decode() for item in (proc / "cmdline").read_bytes().split(b"\0") if item]
    need(arguments[-6:] == ["apps/cli/src/index.ts", "serve", "--hostname", "127.0.0.1", "--port", "1456"],
         "actual Serve invocation differs")
    executable = Path(os.readlink(proc / "exe"))
    _, executable_record = regular(executable)
    selected, extra = {}, {}
    for item in (proc / "environ").read_bytes().split(b"\0"):
        key, separator, value = item.partition(b"=")
        name = key.decode(errors="replace")
        if separator and name in SELECTED:
            selected[name] = value.decode()
        elif separator and name in EXTRA:
            extra[name] = value.decode()
    observed = {"pid": pid, "startTimeTicks": start, "executableSHA256": executable_record["sha256"],
                "commandSHA256": sha(canonical(arguments)), "selectedEnvironmentSHA256": sha(canonical(selected))}
    need(observed == {key: expected[key] for key in IDENTITY}, "qualified public process identity changed")
    need(selected.get("GITHUB_RUN_ID") == str(host["runID"])
         and selected.get("GITHUB_RUN_ATTEMPT") == str(host["attempt"])
         and extra.get("GITHUB_ACTIONS") == "true" and extra.get("RUNNER_OS") == "Linux",
         "actual process Actions/Linux environment is absent or differs")
    need(selected.get("ORCHESTRA_DB") == str(ROOT / "orchestra.sqlite")
         and selected.get("ORCHESTRA_INHERIT_CREDENTIALS") == "0" and not selected.get("DBUS_SESSION_BUS_ADDRESS"),
         "qualified storage/inheritance environment differs")
    job, job_record = regular(ROOT / "operator/actions-job-id", 100)
    need(job.decode().strip() == str(host["jobID"]), "protected actual Actions job differs")
    return observed, executable, executable_record, selected, extra, job_record

def capture(expected_process, execution_host):
    need(set(execution_host) == {"runID", "jobID", "attempt", "workflowSource", "branch"}
         and all(type(execution_host[key]) is int and execution_host[key] > 0 for key in ("runID", "jobID", "attempt"))
         and re.fullmatch("[a-f0-9]{40}", execution_host["workflowSource"])
         and execution_host["branch"] == "sol-v10-transport", "exact qualified execution host required")
    before, executable, binary_record, selected, extra, job_record = process(expected_process, execution_host)
    need(executable.name == "bun" and type(selected.get("PATH")) is str and selected["PATH"], "actual Bun/PATH required")
    path = str(executable.parent) + ":" + selected["PATH"]
    bun = shutil.which("bun", path=path)
    tracer = shutil.which("strace", path=path)
    need(bun is not None and Path(bun).resolve(strict=True) == executable and tracer is not None,
         "actual Serve Bun and strace must resolve")
    _, tracer_record = regular(Path(tracer).resolve(strict=True))
    omni = {}
    for name in ("HUGR_OMNI_ADDON", "HUGR_OMNI_SUPERVISOR"):
        need(type(extra.get(name)) is str and extra[name], "actual Omni variable missing: " + name)
        _, omni[name] = regular(Path(extra[name]))
    need(os.access(extra["HUGR_OMNI_SUPERVISOR"], os.X_OK), "actual Omni supervisor is not executable")
    after, executable_after, binary_after, selected_after, extra_after, job_after = process(expected_process, execution_host)
    need(before == after and executable_after == executable and binary_after == binary_record
         and selected_after == selected and extra_after == extra and job_after == job_record,
         "public process/launch environment changed during acquisition")
    for record in (*omni.values(), tracer_record):
        need(regular(Path(record["path"]))[1] == record, "launch dependency changed during acquisition")
    environment = {"PATH": path, "HUGR_OMNI_ADDON": extra["HUGR_OMNI_ADDON"],
                   "HUGR_OMNI_SUPERVISOR": extra["HUGR_OMNI_SUPERVISOR"],
                   "GITHUB_ACTIONS": extra["GITHUB_ACTIONS"], "RUNNER_OS": extra["RUNNER_OS"],
                   "GITHUB_RUN_ID": selected["GITHUB_RUN_ID"], "GITHUB_RUN_ATTEMPT": selected["GITHUB_RUN_ATTEMPT"]}
    return {"schema": "sol-c6-launch-environment-r14", "derivedFromQualifiedHelperSHA256": DERIVED_FROM,
            "executionHost": dict(execution_host), "processBefore": before, "processAfter": after,
            "runtimeExecutable": binary_record, "omni": omni, "strace": tracer_record,
            "protectedJob": job_record, "environment": environment, "environmentSHA256": sha(canonical(environment)),
            "keyFileRead": False, "nativeAPIInvoked": False, "databaseRead": False, "nativeInputSubmitted": False}

def validate(value, expected_process, execution_host):
    actual = capture(expected_process, execution_host)
    need(actual == value, "actual launch context no longer matches the retained acquisition")
    return dict(actual["environment"])
