"""Actions-only proof of user-systemd ownership; this does not qualify a Fabric product entry point."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import uuid

from fixture import LITERAL_ARGUMENT, LITERAL_ENVIRONMENT
from support import (Pinned, cleanup_unit, finish_bridge, group_populated, identity,
                     marker, properties, run, termination_summary, wait_group_empty)


def environment():
    uid = os.getuid()
    if uid == 0 or uid != os.geteuid():
        raise AssertionError("The session proof requires an ordinary unprivileged user")
    return {"HOME": str(Path.home().resolve()), "USER": os.environ.get("USER", "runner"),
            "LOGNAME": os.environ.get("LOGNAME", "runner"), "PATH": "/usr/bin:/bin",
            "LC_ALL": "C", "SYSTEMD_COLORS": "0", "SYSTEMD_LOG_TARGET": "console",
            "XDG_RUNTIME_DIR": f"/run/user/{uid}",
            "DBUS_SESSION_BUS_ADDRESS": f"unix:path=/run/user/{uid}/bus"}


def preflight(env):
    if os.environ.get("GITHUB_ACTIONS") != "true" or sys.platform != "linux":
        raise AssertionError("Run this proof only in GitHub Actions on Linux")
    if not hasattr(os, "pidfd_open") or not hasattr(signal, "pidfd_send_signal"):
        raise AssertionError("Python pidfd APIs are required; no numeric-PID fallback exists")
    if not Path("/sys/fs/cgroup/cgroup.controllers").is_file():
        raise AssertionError("The proof requires a mounted unified cgroup v2 hierarchy")
    version = run(["/usr/bin/systemctl", "--version"], env).stdout.splitlines()[0]
    match = re.match(r"systemd (\d+)", version)
    if not match or int(match[1]) < 254:
        raise AssertionError("systemd >=254 is required for literal argv without environment expansion")
    status = run(["/usr/bin/systemctl", "--user", "--no-ask-password", "show", "default.target",
                  "--property=ActiveState", "--value"], env, check=False)
    if status.returncode or status.stdout.strip() != "active":
        raise RuntimeError("An already active user systemd manager is required; no manager/account changes "
                           "were attempted. Diagnostic: " + status.stderr.strip())
    return {"kernel": platform.release(), "systemd": version, "cgroupVersion": 2,
            "python": platform.python_version(), "architecture": platform.machine(),
            "uid": os.getuid(), "managerInitiallyActive": True}


def check_active(fields, ready, kill_mode, sentinel):
    expected = {"LoadState": "loaded", "ActiveState": "active", "SubState": "running",
                "Type": "exec", "ExitType": "main", "KillMode": kill_mode,
                "SendSIGKILL": "yes", "TimeoutStopUSec": "2s", "Restart": "no",
                "RemainAfterExit": "no", "Delegate": "no"}
    for name, value in expected.items():
        if fields.get(name) != value:
            raise AssertionError(f"Effective property {name} differs from {value}")
    if int(fields["MainPID"]) != ready["root"]["pid"]:
        raise AssertionError("The fixture root is not the manager's MainPID")
    if not re.fullmatch(r"[0-9a-f]{32}", fields["InvocationID"]):
        raise AssertionError("The manager supplied no invocation identity")
    if ready["invocationId"] != fields["InvocationID"]:
        raise AssertionError("The process and manager invocation identities disagree")
    group = fields["ControlGroup"]
    for item in [ready["root"], *ready["children"]]:
        current = identity(item["pid"])
        if current["birth"] != item["birth"] or current["cgroup"] != group:
            raise AssertionError("The fixture is not inside the actual owned cgroup")
        if current["uids"] != [os.getuid()] * 4:
            raise AssertionError("The fixture changed user identity")
    if sentinel.exited() or sentinel.identity["cgroup"] == group:
        raise AssertionError("The independent sentinel is not outside this session")


def case(name, mode, root, fixture, env, sentinel, outcomes):
    unit = "hugr-fabric-proof-" + uuid.uuid4().hex + ".service"
    if properties(unit, env)["LoadState"] != "not-found":
        raise AssertionError("Generated proof unit already exists; refusing to touch it")
    cwd = root / (name + " $% work")
    cwd.mkdir(mode=0o700)
    control = str(cwd / "control.sock")
    local_env = {**env, "FABRIC_PROOF_LITERAL": LITERAL_ENVIRONMENT, "FABRIC_PROOF_CWD": str(cwd)}
    kill_mode = "process" if mode == "negative" else "control-group"
    command = ["/usr/bin/systemd-run", "--user", "--no-ask-password", "--wait",
               "--collect", "--pipe", "--service-type=exec", "--expand-environment=no",
               "--unit=" + unit, "--description=Fabric session ownership proof",
               "--working-directory=" + str(cwd), "--property=ExitType=main",
               "--property=KillMode=" + kill_mode, "--property=SendSIGKILL=yes",
               "--property=TimeoutStopSec=2s", "--property=Restart=no",
               "--property=RemainAfterExit=no", "--property=Delegate=no",
               "--setenv=FABRIC_PROOF_LITERAL", "--setenv=FABRIC_PROOF_CWD", "--",
               sys.executable, str(fixture), "root", control, LITERAL_ARGUMENT]
    bridge = subprocess.Popen(command, env=local_env, cwd="/", stdin=subprocess.PIPE,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    pins = []
    outcome = {"name": name, "unit": unit, "status": "failed", "negativeControl": mode == "negative"}
    outcomes.append(outcome)
    group = None
    try:
        ready = marker(bridge)
        for item in [ready["root"], *ready["children"]]:
            pins.append(Pinned(item))
        fields = properties(unit, env)
        group = fields["ControlGroup"]
        check_active(fields, ready, kill_mode, sentinel)
        outcome.update({"properties": fields, "fixture": ready, "ownershipAtCreation": True})
        if mode == "crash":
            pins[0].send(signal.SIGKILL)
        else:
            with socket.socket(socket.AF_UNIX) as client:
                client.settimeout(5)
                client.connect(control)
                client.sendall(b"exit\n")
                if client.recv(64) != b"exiting\n":
                    raise AssertionError("Root did not acknowledge the normal-exit request")
        pins[0].wait()
        _, stderr = bridge.communicate(timeout=15)
        outcome["bridgeReturnCode"] = bridge.returncode
        final = termination_summary(stderr)
        outcome["terminationProperties"] = final
        expected = {"normal": (os.CLD_EXITED, 0, "timeout", 1),
                    "crash": (os.CLD_KILLED, int(signal.SIGKILL), "signal", 255),
                    "negative": (os.CLD_EXITED, 0, "success", 0)}[mode]
        observed = (final["ExecMainCode"], final["ExecMainStatus"], final["Result"],
                    bridge.returncode)
        if observed != expected:
            raise AssertionError(f"Root/unit/bridge termination differs: {observed} != {expected}")
        outcome["rootTerminationVerified"] = True
        if mode == "negative":
            if any(pinned.exited() for pinned in pins[1:]) or not group_populated(group):
                raise AssertionError("Broken KillMode=process was not detected by live descendants")
            outcome["brokenCleanupDetected"] = True
        else:
            for pinned in pins[1:]:
                pinned.wait()
            wait_group_empty(group)
            outcome["allOwnedIdentitiesTerminated"] = True
            outcome["cgroupEmptyOrRemoved"] = True
        if sentinel.exited() or identity(sentinel.identity["pid"])["birth"] != sentinel.identity["birth"]:
            raise AssertionError("The independent sentinel did not survive")
        outcome["independentSentinelSurvived"] = True
        outcome["status"] = "pass"
    except Exception as error:
        outcome["error"] = str(error)
        raise
    finally:
        errors = cleanup_unit(unit, env, pins)
        try:
            finish_bridge(bridge)
        except (OSError, subprocess.TimeoutExpired) as error:
            errors.append(str(error))
        if group:
            try:
                wait_group_empty(group)
            except (OSError, TimeoutError) as error:
                errors.append(str(error))
        for pinned in pins:
            pinned.close()
        outcome["cleanup"] = "pass" if not errors else errors
        if errors:
            outcome["status"] = "failed"
            raise RuntimeError("Proof unit cleanup failed: " + "; ".join(errors))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--receipt", required=True)
    options = parser.parse_args()
    receipt = {"schema": "hugr-fabric-session-mechanism-v1", "stage": "mechanism-only",
               "productEntryPointQualified": False, "status": "failed",
               "sourceHead": os.environ.get("HUGR_PROOF_HEAD"), "cases": []}
    source = Path(__file__).resolve().parent
    root = None
    sentinel_process = None
    sentinel = None
    cleanup_errors = []
    try:
        env = environment()
        receipt["runtime"] = preflight(env)
        receipt["sourceSha256"] = {name: hashlib.sha256((source / name).read_bytes()).hexdigest()
                                   for name in ("probe.py", "fixture.py", "support.py")}
        root = Path(tempfile.mkdtemp(prefix="fabric-session-", dir=env["HOME"]))
        files = root / "fixture $% with space"
        files.mkdir(mode=0o700)
        for name in ("fixture.py", "support.py"):
            shutil.copyfile(source / name, files / name)
        fixture = files / "fixture.py"
        sentinel_process = subprocess.Popen([sys.executable, str(fixture), "sentinel"],
                                            env=env, stdin=subprocess.DEVNULL,
                                            stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        sentinel = Pinned(marker(sentinel_process)["root"])
        receipt["sentinel"] = sentinel.identity
        for name, mode in (("normal-exit", "normal"), ("root-crash", "crash"),
                           ("broken-kill-mode", "negative")):
            case(name, mode, root, fixture, env, sentinel, receipt["cases"])
            if sentinel.exited() or identity(sentinel.identity["pid"])["birth"] != sentinel.identity["birth"]:
                receipt["cases"][-1]["status"] = "failed"
                raise AssertionError("The independent sentinel did not survive harness cleanup")
            receipt["cases"][-1]["independentSentinelSurvivedHarnessCleanup"] = True
        receipt["status"] = "pass"
    except Exception as error:
        receipt["error"] = str(error)
        raise
    finally:
        if sentinel:
            try:
                if not sentinel.exited():
                    sentinel.send(signal.SIGKILL)
                sentinel.wait()
            except (OSError, TimeoutError) as error:
                cleanup_errors.append(str(error))
            sentinel.close()
        if sentinel_process:
            try:
                finish_bridge(sentinel_process)
            except (OSError, subprocess.TimeoutExpired) as error:
                cleanup_errors.append(str(error))
        if any(item.get("cleanup") != "pass" for item in receipt["cases"]):
            cleanup_errors.append("A proof unit did not clean up; private fixture directory retained")
        if root and not cleanup_errors:
            try:
                shutil.rmtree(root)
            except OSError as error:
                cleanup_errors.append(str(error))
        if cleanup_errors:
            receipt["status"] = "failed"
        receipt["cleanup"] = "pass" if not cleanup_errors else cleanup_errors
        Path(options.receipt).write_text(json.dumps(receipt, indent=2) + "\n")
        print("FABRIC_SESSION_MECHANISM_RECEIPT=" + json.dumps(receipt, sort_keys=True), flush=True)
        print("Fabric session mechanism proof: " + receipt["status"], flush=True)
        if cleanup_errors:
            raise RuntimeError("Proof cleanup failed: " + "; ".join(cleanup_errors))


if __name__ == "__main__":
    main()
