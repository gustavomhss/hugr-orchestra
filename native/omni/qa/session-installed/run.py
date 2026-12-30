"""GitHub Actions acceptance of the installed product; never execute this on a user's machine."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import signal
import subprocess
import sys
import traceback

from agent import external_agent
from context import Case, alive
from lifecycle import bridge_death, explicit_stop, observer_and_normal_exit, root_crash_without_observer
from shell import (automatic_login, automatic_nonlogin, command_string, disable_live,
                   fallback, forged_marker, toggles)
from support import Pinned, finish_bridge, run
from terminal import pipe_event
from terminal_cases import job_control


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--settings", required=True)
    parser.add_argument("--receipt", required=True)
    options = parser.parse_args()
    settings = json.loads(Path(options.settings).read_text())
    target = Path(options.receipt)
    receipt = {"schema": "hugr-fabric-installed-session-v1", "status": "failed",
               "stage": "installed-product", "sourceHead": settings["sourceHead"],
               "package": settings["package"], "sha256": settings["sha256"],
               "cases": [], "cleanup": "pending"}
    sentinel, process = None, None
    cleanup_errors = []
    try:
        if os.environ.get("GITHUB_ACTIONS") != "true" or sys.platform != "linux" or os.getuid() == 0:
            raise AssertionError("Installed session acceptance requires an unprivileged Linux Actions runner")
        env = settings["environment"]
        manager = run(["/usr/bin/systemctl", "--user", "show", "default.target",
                       "--property=ActiveState", "--value"], env)
        if manager.stdout.strip() != "active":
            raise AssertionError("An already active user manager is required; none will be provisioned")
        if not Path("/sys/fs/cgroup/cgroup.controllers").is_file():
            raise AssertionError("A real unified cgroup v2 hierarchy is required")
        receipt["runtime"] = {"kernel": platform.release(), "architecture": platform.machine(),
                              "python": platform.python_version(), "uid": os.getuid(),
                              "systemd": run(["/usr/bin/systemctl", "--version"], env).stdout.splitlines()[0],
                              "bash": run(["/bin/bash", "--version"], env).stdout.splitlines()[0],
                              "cgroupVersion": 2, "managerInitiallyActive": True}
        sources = sorted(Path(__file__).parent.glob("*.py"))
        receipt["proofSourceSha256"] = {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in sources}
        fixture = str(Path(__file__).with_name("fixture.py"))
        process = subprocess.Popen(["/usr/bin/python3", fixture, "sentinel"], env=env, cwd="/",
                                   stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        sentinel = Pinned(pipe_event(process, "sentinel-ready")["root"])
        settings["sentinel"] = sentinel.identity
        receipt["sentinel"] = sentinel.identity
        scenarios = [
            ("native-normal-observer", observer_and_normal_exit),
            ("native-crash", root_crash_without_observer),
            ("native-explicit-stop", explicit_stop),
            ("native-bridge-death", bridge_death),
            ("shell-toggles", toggles),
            ("bash-nonlogin", automatic_nonlogin),
            ("bash-login", automatic_login),
            ("bash-forged-marker", forged_marker),
            ("bash-job-control", job_control),
            ("bash-command-string", command_string),
            ("bash-disable-live", disable_live),
            ("bash-manager-fallback", fallback),
            ("bash-binary-fallback", lambda case: fallback(case, missing_binary=True)),
            ("public-agent", external_agent),
        ]
        for name, action in scenarios:
            case = Case(settings, name)
            receipt["cases"].append(case.outcome)
            try:
                action(case)
                alive(sentinel)
                case.outcome["assertions"]["externalSentinelPreserved"] = True
                case.outcome["status"] = "pass"
            except Exception as error:
                case.outcome["error"] = str(error)
                case.outcome["failureLocation"] = traceback.format_exc()
            finally:
                try:
                    case.cleanup()
                    alive(sentinel)
                    case.outcome["assertions"]["externalSentinelPreservedAfterHarnessCleanup"] = True
                except Exception as error:
                    case.outcome["status"] = "failed"
                    cleanup_errors.append(name + ": " + str(error))
                trajectory = case.outcome.pop("trajectoryPath", None)
                if trajectory and Path(trajectory).is_file():
                    artifact = target.with_name(target.stem + "-agent-trajectory.json")
                    shutil.copyfile(trajectory, artifact)
                    case.outcome["agent"]["trajectoryArtifact"] = artifact.name
            print("FABRIC_SESSION_CASE=" + json.dumps({"name": name, "status": case.outcome["status"]}), flush=True)
            if cleanup_errors:
                break
        if hashlib.sha256(Path(settings["binary"]).read_bytes()).hexdigest() != settings["sha256"]["service"]:
            raise AssertionError("The installed native executable was not restored")
        if hashlib.sha256(Path(settings["cli"]).read_bytes()).hexdigest() != settings["sha256"]["cli"]:
            raise AssertionError("The installed CLI changed during qualification")
        if run(["/usr/bin/systemctl", "--user", "show", "default.target",
                "--property=ActiveState", "--value"], env).stdout.strip() != "active":
            raise AssertionError("The proof changed the initially active user manager")
        if all(case["status"] == "pass" for case in receipt["cases"]):
            receipt["status"] = "pass"
    except Exception as error:
        receipt["error"] = str(error)
    finally:
        if sentinel:
            try:
                alive(sentinel)
                sentinel.send(signal.SIGKILL)
                sentinel.wait()
            except (OSError, AssertionError, TimeoutError) as error:
                cleanup_errors.append("external sentinel: " + str(error))
            sentinel.close()
        if process:
            try:
                finish_bridge(process)
            except (OSError, subprocess.TimeoutExpired) as error:
                cleanup_errors.append("external sentinel bridge: " + str(error))
        if cleanup_errors:
            receipt["status"] = "failed"
        receipt["cleanup"] = "pass" if not cleanup_errors else cleanup_errors
        target.write_text(json.dumps(receipt, indent=2) + "\n")
        print("FABRIC_SESSION_PRODUCT_RECEIPT=" + json.dumps(receipt, sort_keys=True), flush=True)
    return 0 if receipt["status"] == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
