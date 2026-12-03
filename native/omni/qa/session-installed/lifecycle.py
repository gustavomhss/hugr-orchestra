"""Installed native session, observer independence, attribution, and explicit stop acceptance."""

import json
import os
from pathlib import Path
import signal
import socket

from context import alive, payload
from fixture import LITERAL
from support import group_populated, identity, properties, wait_group_empty
from terminal import pipe_event


def launch(case, terminal=False):
    env = dict(case.env)
    del env["PATH"]
    control = str(case.root / "control.sock")
    argv = [case.binary, "session", "--state-dir", str(case.state), "--",
            case.python, case.fixture, "root", control, str(case.work), LITERAL]
    bridge = case.terminal(argv, env) if terminal else case.spawn(argv, env)
    ready = bridge.event("root-ready") if terminal else pipe_event(bridge, "root-ready")
    if ready["terminal"] != terminal:
        raise AssertionError("The installed launcher selected the wrong real stdio transport")
    session = case.bind(ready["root"], ready["children"])
    if ready["sessionId"] != session["id"]:
        raise AssertionError("The installed session did not publish its informative ID")
    if ready["children"][1]["sessionId"] == ready["root"]["sessionId"]:
        raise AssertionError("The detached descendant did not use setsid")
    case.outcome["transport"] = {key: ready[key] for key in
                                ("literalArgv", "literalEnvironment", "absentEnvironment",
                                 "activationMetadataAbsent", "literalCwd", "umask", "createdFileMode", "terminal")}
    return bridge, session, control


def finish(case, bridge, session, control, crash=False):
    bridge_pin = case.pin(identity(bridge.pid))
    if Path(f"/proc/{bridge.pid}/exe").resolve() != Path("/usr/bin/systemd-run").resolve():
        raise AssertionError("The installed native launcher did not exec the systemd bridge")
    # --wait holds AddRef. Pausing this exact launcher preserves final properties while the
    # manager independently stops the cgroup, even with --collect and no observer running.
    bridge_pin.send(signal.SIGSTOP)
    try:
        if crash:
            session["pins"][0].send(signal.SIGKILL)
        else:
            with socket.socket(socket.AF_UNIX) as connection:
                connection.settimeout(5)
                connection.connect(control)
                connection.sendall(b"exit\n")
                if connection.recv(64) != b"exiting\n":
                    raise AssertionError("The root did not acknowledge its normal exit")
        for pin in session["pins"]:
            pin.wait(15)
        wait_group_empty(session["cgroup"])
        final = properties(session["unit"], case.env)
        expected = ("2", "9", "signal") if crash else ("1", "0", "timeout")
        observed = tuple(final[key] for key in ("ExecMainCode", "ExecMainStatus", "Result"))
        if observed != expected:
            raise AssertionError("The root and unit termination statuses did not match: " + str(observed))
        case.outcome["terminationProperties"] = final
        case.outcome["statusOracle"] = "manager properties while the exact AddRef holder is stopped"
    finally:
        if not bridge_pin.exited():
            bridge_pin.send(signal.SIGCONT)
    bridge.communicate(timeout=15)
    if bridge.returncode != (255 if crash else 1):
        raise AssertionError("The installed launcher hid or altered the unit's termination result")
    case.outcome["bridgeReturnCode"] = bridge.returncode
    case.outcome["assertions"].update(rootTerminationVerified=True, ownedIdentitiesTerminated=True,
                                      cgroupEmptyOrRemoved=True, stoppedBridgeDidNotPreventCleanup=True)


def observer_and_normal_exit(case):
    bridge, session, control = launch(case)
    observer = case.observer()
    case.outcome["initialInventory"] = case.inventory(session)
    case.stop_observer(observer)
    for pin in session["pins"]:
        alive(pin)
    if not group_populated(session["cgroup"]):
        raise AssertionError("Observer death ended the live session")
    observer = case.observer()
    case.outcome["restartedInventory"] = case.inventory(session)
    original = session["recordPath"].read_text()
    forged = {**session["record"], "invocationId": "0" * 32}
    session["recordPath"].write_text(json.dumps(forged) + "\n")
    try:
        case.stop_observer(observer)
        observer = case.observer()
        case.outcome["staleInventory"] = case.inventory(session, managed=False)
        stale_stop = case.cli_call(["sessions", "stop", session["id"]], check=False)
        if stale_stop.returncode == 0:
            raise AssertionError("Explicit stop accepted an inconsistent activation receipt")
        for pin in session["pins"]:
            alive(pin)
    finally:
        session["recordPath"].write_text(original)
    case.stop_observer(observer)
    observer = case.observer()
    case.inventory(session)
    case.outcome["assertions"].update(observerCrashPreservedSession=True,
                                      observerRestartReverifiedSession=True,
                                      mismatchedActivationNeverManaged=True,
                                      mismatchedActivationStopRejected=True)
    finish(case, bridge, session, control)
    case.stop_observer(observer)
    case.observer()
    listing = case.request()
    if listing["counts"]["managed"] != 0:
        raise AssertionError("A terminated session receipt still granted managed attribution")
    if any(item["id"] == session["id"] for item in payload(case.cli_call(["sessions", "list"]))):
        raise AssertionError("A terminated root still appeared as a live managed session")
    case.outcome["assertions"]["terminatedReceiptNeverManaged"] = True


def root_crash_without_observer(case):
    bridge, session, control = launch(case)
    observer = case.observer()
    case.inventory(session)
    case.stop_observer(observer)
    finish(case, bridge, session, control, crash=True)
    case.outcome["assertions"]["rootCrashCleansWithObserverDead"] = True


def explicit_stop(case):
    bridge, session, _ = launch(case)
    result = payload(case.cli_call(["sessions", "stop", session["id"]]))
    if result.get("outcome") != "stopped" or result.get("id") != session["id"]:
        raise AssertionError("Explicit session stop did not confirm the requested activation")
    for pin in session["pins"]:
        pin.wait(15)
    wait_group_empty(session["cgroup"])
    bridge.communicate(timeout=15)
    case.outcome["assertions"].update(explicitStopConfirmed=True, ownedIdentitiesTerminated=True,
                                      cgroupEmptyOrRemoved=True)


def bridge_death(case):
    bridge, session, _ = launch(case, terminal=True)
    if Path(f"/proc/{bridge.pid}/exe").resolve() != Path("/usr/bin/systemd-run").resolve():
        raise AssertionError("The real PTY bridge is not the expected installed native exec")
    bridge.pin.send(signal.SIGKILL)
    if bridge.wait(timeout=5) != -int(signal.SIGKILL):
        raise AssertionError("The real PTY bridge did not die from the requested signal")
    for pin in session["pins"]:
        alive(pin)
    if not group_populated(session["cgroup"]):
        raise AssertionError("The descriptive bridge case unexpectedly ended the resistant root")
    if not any(item["id"] == session["id"] for item in payload(case.cli_call(["sessions", "list"]))):
        raise AssertionError("A surviving root lost attribution after bridge death")
    result = payload(case.cli_call(["sessions", "stop", session["id"]]))
    if result.get("outcome") != "stopped":
        raise AssertionError("The surviving session could not be explicitly stopped")
    for pin in session["pins"]:
        pin.wait(15)
    wait_group_empty(session["cgroup"])
    case.outcome["assertions"].update(bridgeDeathIsNotRootDeath=True,
                                      realPtyBridgeKilled=True,
                                      resistantRootSurvivedBridge=True,
                                      survivingSessionExplicitlyStopped=True)
