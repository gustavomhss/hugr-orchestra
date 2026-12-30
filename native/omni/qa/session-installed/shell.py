"""One-time Bash integration exercised through ordinary startup in a real terminal."""

import os
from pathlib import Path
import re
import shlex

from context import alive, payload
from support import run, wait_group_empty


BEGIN = "# >>> hugr-fabric bash sessions v1 >>>"
END = "# <<< hugr-fabric bash sessions v1 <<<"


def command(case, mode, *args):
    return shlex.join([case.python, case.fixture, mode, *args])


def prepare(case):
    rc = ("export FABRIC_STARTUP_COUNT=$((FABRIC_STARTUP_COUNT + 1))\n"
          "PS1='FABRIC_PROMPT> '\n" + command(case, "report", "startup") + "\n")
    profile = ('export FABRIC_LOGIN_COUNT=$((FABRIC_LOGIN_COUNT + 1))\n'
               '. "$HOME/.bashrc"\n')
    for name, body in ((".bashrc", rc), (".bash_profile", profile)):
        path = case.home / name
        path.write_text(body)
        path.chmod(0o644)
    return rc, profile


def enable(case):
    result = payload(case.cli_call(["sessions", "enable", "--shell", "bash"]))
    if result.get("enabled") is not True:
        raise AssertionError("The installed CLI did not enable Bash entry")
    status = payload(case.cli_call(["sessions", "status", "--shell", "bash"]))
    if status.get("enabled") is not True or status.get("shell") != "bash":
        raise AssertionError("Bash integration status did not reflect enable")
    return result


def unavailable_manager(case):
    runtime = case.root / "unavailable-runtime"
    runtime.mkdir(mode=0o700)
    env = {**case.env, "XDG_RUNTIME_DIR": str(runtime),
           "DBUS_SESSION_BUS_ADDRESS": "unix:path=" + str(runtime / "bus")}
    manager = run(["/usr/bin/systemctl", "--user", "show", "--property=Version", "--value"],
                  env, check=False)
    if manager.returncode == 0:
        raise AssertionError("The unavailable-manager fixture still reached a user manager")
    probe = run([case.binary, "session-probe", "--state-dir", str(case.state), "--json"],
                env, check=False)
    result = payload(probe)
    if (probe.returncode != 20 or result.get("supported") is not False
            or result.get("inside") is not False or result.get("sessionId") is not None):
        raise AssertionError("The verified unavailable manager did not yield an explicit unsupported probe")
    case.outcome["unavailableManager"] = {
        "systemctlExitCode": manager.returncode, "probeExitCode": probe.returncode, "probe": result}
    return env


def startup(case, login=False, forged=False, trace=False):
    env = dict(case.env)
    if forged:
        env["FABRIC_SESSION_ID"] = "f" * 32
    if trace:
        env["PS4"] = "+FABRIC_TRACE:" + chr(36) + "{BASH_SOURCE[0]}:" + chr(36) + "LINENO:"
    args = ["/bin/bash", "-i"]
    if login:
        args.append("-l")
    if trace:
        args.append("-x")
    if forged:
        args = ["/bin/bash", "-c", "export _HUGR_FABRIC_ATTEMPT_PID=$$; exec /bin/bash -i"]
    terminal = case.terminal(args, env)
    ready = terminal.event("report", "startup")
    session = case.bind(ready["root"])
    if ready["sessionId"] != session["id"] or (forged and ready["sessionId"] == "f" * 32):
        raise AssertionError("An environment marker bypassed live ownership verification")
    if ready["startupCount"] != 1 or ready["loginCount"] != int(login):
        raise AssertionError("User startup content did not execute exactly once")
    if ready["cwd"] != str(case.work) or ready["umask"] != 0o077:
        raise AssertionError("Automatic Bash entry changed cwd or umask")
    if not ready["literalEnvironment"] or not ready["terminal"]:
        raise AssertionError("Automatic Bash entry changed the environment or real terminal")
    if ready["attemptMarkerExported"]:
        raise AssertionError("The shell-local attempt marker leaked into program environments")
    case.outcome["startup"] = ready
    return terminal, session


def exit_shell(case, terminal, session, code=0):
    terminal.command("exit")
    if terminal.wait() != code:
        raise AssertionError("The Bash session launcher returned an unexpected unit result")
    for pin in session["pins"]:
        pin.wait(15)
    wait_group_empty(session["cgroup"])
    case.outcome["assertions"]["automaticRootEndedOwnedCgroup"] = True


def toggles(case):
    original = prepare(case)
    unavailable = unavailable_manager(case)
    failed = case.cli_call(["sessions", "enable", "--shell", "bash"], check=False, env=unavailable)
    if failed.returncode == 0:
        raise AssertionError("Enable accepted an unavailable manager")
    if tuple((case.home / name).read_text() for name in (".bashrc", ".bash_profile")) != original:
        raise AssertionError("A failed preflight changed startup content")
    enable(case)
    paths = [case.home / name for name in (".bashrc", ".bash_profile")]
    installed = [path.read_bytes() for path in paths]
    enable(case)
    if [path.read_bytes() for path in paths] != installed:
        raise AssertionError("Repeated enable changed already owned startup files")
    if any(path.stat().st_mode & 0o777 != 0o644 for path in paths):
        raise AssertionError("Enable changed existing startup-file modes under umask 027")
    note = "# unrelated edit made after enabling\n"
    with paths[0].open("a") as handle:
        handle.write(note)
    payload(case.cli_call(["sessions", "disable", "--shell", "bash"]))
    expected = (original[0] + note, original[1])
    if tuple(path.read_text() for path in paths) != expected:
        raise AssertionError("Disable lost unrelated startup content")
    payload(case.cli_call(["sessions", "disable", "--shell", "bash"]))
    if tuple(path.read_text() for path in paths) != expected:
        raise AssertionError("Repeated disable changed restored startup content")
    if any(path.stat().st_mode & 0o777 != 0o644 for path in paths):
        raise AssertionError("Disable changed existing startup-file modes under umask 027")
    enable(case)
    owned = paths[0].read_text()
    if BEGIN not in owned or END not in owned:
        raise AssertionError("The installed shell hook has no recognizable ownership boundary")
    changed = owned.replace(END, "# edit inside the owned block\n" + END, 1)
    paths[0].write_text(changed)
    refused = case.cli_call(["sessions", "disable"], check=False)
    if refused.returncode == 0 or paths[0].read_text() != changed:
        raise AssertionError("Disable overwrote a changed owned block")
    paths[0].write_text(owned)
    payload(case.cli_call(["sessions", "disable"]))
    foreign = case.work / "foreign-rc"
    foreign.write_text("keep foreign target\n")
    paths[0].unlink()
    paths[0].symlink_to(foreign)
    profile_before = paths[1].read_bytes()
    refused = case.cli_call(["sessions", "enable", "--shell", "bash"], check=False)
    if (refused.returncode == 0 or foreign.read_text() != "keep foreign target\n"
            or paths[1].read_bytes() != profile_before):
        raise AssertionError("Enable followed or overwrote a foreign startup symlink")
    case.outcome["assertions"].update(enablePreflightBeforeWrites=True, enableIdempotent=True,
                                      disableIdempotent=True, unrelatedEditsPreserved=True,
                                      startupModesPreservedUnderRestrictiveUmask=True,
                                      modifiedOwnedBlockRefused=True, symlinkRefused=True)


def automatic_nonlogin(case):
    prepare(case)
    enable(case)
    terminal, session = startup(case)
    terminal.command("/bin/bash -i")
    nested = terminal.event("report", "startup")
    if nested["root"]["cgroup"] != session["cgroup"] or nested["startupCount"] != 2:
        raise AssertionError("A nested interactive shell did not retain its existing session")
    if len(payload(case.cli_call(["sessions", "list"]))) != 1:
        raise AssertionError("A nested shell created another managed session")
    terminal.command("exit")
    terminal.command(command(case, "report", "outer"))
    outer = terminal.event("report", "outer")
    if outer["root"]["pid"] != session["root"]["pid"] or outer["startupCount"] != 1:
        raise AssertionError("Nested startup changed the outer shell")
    receipt = session["recordPath"]
    original = receipt.read_text()
    receipt.unlink()
    try:
        terminal.command("/bin/bash -i")
        uncertain = terminal.event("report", "startup")
        if uncertain["root"]["cgroup"] != session["cgroup"]:
            raise AssertionError("An uncertain candidate cgroup recursively entered another session")
        if payload(case.cli_call(["sessions", "list"])):
            raise AssertionError("A missing receipt granted managed status")
        terminal.command("exit")
        terminal.command(command(case, "report", "after-uncertain"))
        terminal.event("report", "after-uncertain")
    finally:
        receipt.write_text(original)
        receipt.chmod(0o600)
    terminal.command(command(case, "spawn"))
    spawned = terminal.event("spawned")
    for item in spawned["children"]:
        if item["cgroup"] != session["cgroup"]:
            raise AssertionError("An ordinary command's detached child escaped session ownership")
        session["pins"].append(case.pin(item))
    case.outcome["descendants"] = spawned["children"]
    exit_shell(case, terminal, session, code=1)
    case.outcome["assertions"].update(automaticNonlogin=True, nestedSessionReused=True,
                                      missingReceiptDidNotRecurseOrGrantOwnership=True,
                                      ordinaryCommandNeededNoFabricPrefix=True)


def automatic_login(case):
    prepare(case)
    enable(case)
    terminal, session = startup(case, login=True, trace=True)
    traces = re.findall(r"(?m)^\+FABRIC_TRACE:/etc/profile:([0-9]+):", terminal.transcript)
    if not traces or traces.count(traces[0]) != 2:
        raise AssertionError("The documented two executions of system login startup were not observed")
    case.outcome["systemLoginStartupPasses"] = 2
    case.outcome["assertions"].update(automaticLogin=True, userStartupRunsOnce=True,
                                      systemLoginStartupBehaviorObserved=True)
    exit_shell(case, terminal, session)


def forged_marker(case):
    prepare(case)
    enable(case)
    terminal, session = startup(case, forged=True)
    case.outcome["assertions"].update(forgedSessionMarkerDidNotBypassEntry=True,
                                      samePidExportedAttemptMarkerDidNotBypassEntry=True)
    exit_shell(case, terminal, session)


def fallback(case, missing_binary=False):
    prepare(case)
    enable(case)
    env = dict(case.env)
    moved = Path(case.binary + ".temporarily-unavailable")
    if missing_binary:
        os.rename(case.binary, moved)
    else:
        env = unavailable_manager(case)
    try:
        terminal = case.terminal(["/bin/bash", "-i"], env)
        ready = terminal.event("report", "startup")
        if "hugr-fabric-session-" in ready["root"]["cgroup"] or ready["startupCount"] != 1:
            raise AssertionError("Failed preflight did not retain the original shell")
        terminal.command("exit")
        if terminal.wait() != 0:
            raise AssertionError("The original shell was not usable after preflight failure")
        case.outcome["assertions"]["missingBinaryFallback" if missing_binary else "missingManagerFallback"] = True
    finally:
        if missing_binary:
            os.rename(moved, case.binary)


def command_string(case):
    prepare(case)
    enable(case)
    terminal = case.terminal(["/bin/bash", "-i", "-c", command(case, "report", "command-string")])
    report = terminal.event("report", "command-string")
    if "hugr-fabric-session-" in report["root"]["cgroup"] or payload(case.cli_call(["sessions", "list"])):
        raise AssertionError("A Bash command string was automatically intercepted")
    if terminal.wait() != 0:
        raise AssertionError("The unmodified command string did not run normally")
    case.outcome["assertions"]["commandStringNotIntercepted"] = True


def disable_live(case):
    prepare(case)
    enable(case)
    terminal, session = startup(case)
    payload(case.cli_call(["sessions", "disable"]))
    alive(session["pins"][0])
    terminal.command(command(case, "report", "after-disable"))
    report = terminal.event("report", "after-disable")
    if report["root"]["pid"] != session["root"]["pid"]:
        raise AssertionError("Disable replaced the active session")
    fresh = case.terminal(["/bin/bash", "-i"])
    outside = fresh.event("report", "startup")
    if "hugr-fabric-session-" in outside["root"]["cgroup"]:
        raise AssertionError("New shells still entered after disable")
    fresh.command("exit")
    if fresh.wait() != 0:
        raise AssertionError("The disabled ordinary shell failed")
    exit_shell(case, terminal, session)
    case.outcome["assertions"].update(disablePreservedActiveSession=True, disableAffectedNewShells=True)
