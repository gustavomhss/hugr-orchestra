#!/usr/bin/env python3
"""Linux CI evidence only: the existing pwsh conversation on OS and staged Fabric PTYs."""
import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import platform
import pty
import select
import shutil
import signal
import struct
import subprocess
import sys
import termios
import time
from qa_pty_cursor import Terminal

STEP, PROBE, CLEANUP = 20, 90, 5
BYTE_LIMIT, TRACE_LIMIT = 1024 * 1024, 8 * 1024 * 1024
COLS, ROWS = 100, 30  # The existing QA-C dimensions, in both language runners.


def emit(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)


def save(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=True) + "\n")


def identity(path):
    path = Path(path).resolve(strict=True)
    return {"path": str(path), "bytes": path.stat().st_size,
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}


def checked(args, cwd, timeout=10, env=None):
    result = subprocess.run(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                            capture_output=True, timeout=timeout, check=True)
    return result.stdout.decode("utf-8", "replace").strip()


def plain(config):
    """Protocol adapter; pty.fork makes pwsh the controlling-terminal session leader."""
    child, master = pty.fork()
    if child == 0:
        fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", ROWS, COLS, 0, 0))
        os.chdir(config["cwd"])
        os.execve(config["program"], [config["program"], *config["args"]], config["env"])
    emit({"type": "ready", "pid": child, "transport": "os-pty"})
    os.set_blocking(master, False)
    pending, code, opened = b"", None, True
    until = time.monotonic() + PROBE + CLEANUP
    try:
        while time.monotonic() < until:
            if code is None:
                ended, status = os.waitpid(child, os.WNOHANG)
                if ended:
                    code = os.waitstatus_to_exitcode(status)
                    emit({"type": "exit", "code": code})
            if code is not None and not opened:
                break
            ready, _, _ = select.select([0, *([master] if opened else [])], [], [], 0.1)
            if master in ready:
                try:
                    data = os.read(master, 8192)
                except OSError as error:
                    if error.errno != errno.EIO:
                        raise
                    data = b""
                if data:
                    emit({"type": "data", "hex": data.hex()})
                else:
                    opened = False
                    emit({"type": "eof"})
            if 0 not in ready:
                continue
            more = os.read(0, 8192)
            if not more:
                break
            pending += more
            while b"\n" in pending:
                line, pending = pending.split(b"\n", 1)
                command = json.loads(line)
                if command["op"] == "stop":
                    return
                data = bytes.fromhex(command["hex"])
                written = 0
                limit = time.monotonic() + STEP
                while written < len(data):
                    if time.monotonic() >= limit:
                        raise TimeoutError("OS PTY write exceeded STEP")
                    if select.select([], [master], [], 0.1)[1]:
                        written += os.write(master, data[written:])
                emit({"type": "ack", "id": command["id"], "bytes": written})
    finally:
        if code is None:  # An unreaped direct child still owns its PID.
            os.killpg(child, signal.SIGKILL)
            os.waitpid(child, 0)
        os.close(master)


def probe(kind, responder, config, directory, tracer):
    directory.mkdir()
    home = directory / "home"
    home.mkdir()
    config = {**config, "env": {**config["env"], "HOME": str(home)}}
    save(directory / "config.json", config)  # Generated allowlisted environment only, never process.env.
    command = [sys.executable, __file__, "--plain", str(directory / "config.json")] if kind == "plain" else [
        config["node"], str(Path(__file__).with_suffix(".mjs")), str(directory / "config.json")]
    trace = directory / "strace.log"
    if tracer:
        command = [tracer, "-f", "-ttt", "-T", "-xx", "-s", "256", "--kill-on-exit", "-o", str(trace),
                   "-e", "trace=read,write,ioctl", "-e", "raw=read,write", "-e", "read=0", "-e", "write=1,2", "--", *command]
    result = {"qualifying": False, "transport": kind, "cursorResponseIntervention": responder,
              "outcome": "incomplete", "steps": [], "traceEnabled": bool(tracer), "command": command,
              "outputLostBytes": 0, "captureIncomplete": False}
    started = time.monotonic()
    log = (directory / "events.jsonl").open("x")
    raw_in, raw_out = (directory / "input.bin").open("xb"), (directory / "output.bin").open("xb")
    err = (directory / "adapter.stderr").open("xb")
    child = subprocess.Popen(command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=err,
                             cwd=config["cwd"], env=config["env"], start_new_session=True)
    pending, acknowledgements, sequence, at, code, eof, current = b"", set(), 0, 0, None, False, "startup"
    roots = []

    def event(value):
        line = json.dumps({"elapsedMs": round((time.monotonic() - started) * 1000, 3), "step": current, **value}) + "\n"
        if log.tell() + len(line) > TRACE_LIMIT:
            raise ValueError("event log exceeded 8 MiB bound")
        log.write(line)
        log.flush()

    def write(data, cause):
        nonlocal sequence
        if raw_in.tell() + len(data) > BYTE_LIMIT:
            raise ValueError("terminal input exceeded byte bound")
        sequence += 1
        event({"type": "input-request", "id": sequence, "cause": cause, "offset": raw_in.tell(), "hex": data.hex()})
        raw_in.write(data)
        raw_in.flush()
        child.stdin.write(json.dumps({"op": "write", "id": sequence, "hex": data.hex()}).encode() + b"\n")
        child.stdin.flush()
        return sequence

    terminal = Terminal(event, write if responder else None, COLS, ROWS)

    def tick(until):
        nonlocal pending, code, eof
        if time.monotonic() >= min(until, started + PROBE):
            raise TimeoutError("STEP or probe wall-time limit reached")
        if any(path.exists() and path.stat().st_size > TRACE_LIMIT for path in [trace, directory / "adapter.stderr", directory / "events.jsonl"]):
            raise ValueError("diagnostic file exceeded 8 MiB bound")
        if not select.select([child.stdout], [], [], min(0.1, max(0, until - time.monotonic())))[0]:
            return
        data = os.read(child.stdout.fileno(), 65536)
        if not data:
            raise EOFError("adapter output ended before the conversation completed")
        pending += data
        if len(pending) > BYTE_LIMIT * 2:
            raise ValueError("adapter message exceeded byte bound")
        while b"\n" in pending:
            line, pending = pending.split(b"\n", 1)
            value = json.loads(line)
            if value["type"] == "data":
                data = bytes.fromhex(value["hex"])
                if raw_out.tell() + len(data) > BYTE_LIMIT:
                    raise ValueError("terminal output exceeded byte bound")
                lost = value.get("lostBefore", 0)
                event({"type": "output", "offset": raw_out.tell(), "hex": data.hex(), "lostBefore": lost})
                raw_out.write(data)
                raw_out.flush()
                if lost:
                    result.update(outputLostBytes=result["outputLostBytes"] + lost, captureIncomplete=True)
                    raise ValueError("raw PTY capture lost output bytes")
                terminal.push(data)
            else:
                event(value)
                if value["type"] == "ack":
                    acknowledgements.add(value["id"])
                elif value["type"] == "exit":
                    code = value["code"]
                elif value["type"] == "eof":
                    eof = True
                elif value["type"] == "ready":
                    try:
                        roots.append(os.pidfd_open(value["pid"]))
                    except ProcessLookupError:
                        event({"type": "root-already-exited", "pid": value["pid"]})
                elif value["type"] == "error":
                    raise RuntimeError(value["error"])

    try:
        for current, action, value in [("prompt", "expect", config["prompt"]), ("say", "write", config["say"]),
                ("said", "expect", config["said"]), ("prompt-after-say", "expect", config["prompt"]),
                ("long", "write", config["long"]), ("longing", "expect", config["longing"]),
                ("ctrl-c", "write", "\x03"), ("prompt-after-ctrl-c", "expect", config["prompt"]),
                ("exit", "write", config["exit"]), ("exited", "exit", None)]:
            until = time.monotonic() + STEP
            wanted = write(value.encode(), current) if action == "write" else None
            while True:
                found = terminal.text.find(value, at) if action == "expect" else -1
                if found >= 0:
                    at = found + len(value)
                    break
                if action == "write" and wanted in acknowledgements or action == "exit" and code is not None and eof:
                    break
                if action == "expect" and eof:
                    raise EOFError("PTY ended before " + repr(value))
                tick(until)
            result["steps"].append(current)
        result["outcome"] = "conversation-completed" if code == 0 else "nonzero-shell-exit"
    except Exception as error:
        result["error"] = str(error)
        result["failedStep"] = current
    finally:
        terminal.respond = None
        drained, cleanup_errors = b"", []
        try:
            child.stdin.write(b'{"op":"stop"}\n')
            child.stdin.flush()
            drained, _ = child.communicate(timeout=CLEANUP)
        except (BrokenPipeError, subprocess.TimeoutExpired) as error:
            drained = getattr(error, "output", None) or b""
            if child.poll() is None:
                try:
                    os.killpg(child.pid, signal.SIGKILL)  # Tracer EXITKILL covers all traced descendants.
                except ProcessLookupError:
                    pass
            try:
                drained, _ = child.communicate(timeout=CLEANUP)
            except subprocess.TimeoutExpired as error:
                drained = error.output or drained
                cleanup_errors.append("adapter stdout remained open after forced cleanup")
        alive = [fd for fd in roots if not select.select([fd], [], [], 0)[0]]
        for fd in alive:
            try:
                signal.pidfd_send_signal(fd, signal.SIGKILL)
            except ProcessLookupError:
                pass
        cleanup_until = time.monotonic() + 2
        while alive and time.monotonic() < cleanup_until:
            ready = select.select(alive, [], [], 0.1)[0]
            alive = [fd for fd in alive if fd not in ready]
        try:
            child.wait(timeout=CLEANUP)
        except subprocess.TimeoutExpired:
            cleanup_errors.append("adapter did not exit after forced cleanup")
        result["cleanup"] = {"allObservedRootsExited": not alive, "observedRoots": len(roots), "errors": cleanup_errors}
        if cleanup_errors:
            result["captureIncomplete"] = True
        (directory / "cleanup.adapter.jsonl").write_bytes(pending + drained)
        for fd in roots:
            os.close(fd)
        result.update(exitCode=code, adapterExitCode=child.returncode, elapsedSeconds=time.monotonic() - started,
                      queries=terminal.queries, unknownCursorControls=sorted(terminal.unknown),
                      capture="input/output.bin cover conversation; cleanup.adapter.jsonl retains trailing output as hex events")
        for stream in [raw_in, raw_out, log, err, child.stdin, child.stdout]:
            stream.close()
        result["outputs"] = {path.name: identity(path) for path in directory.iterdir() if path.is_file()}
        save(directory / "receipt.json", result)
    return result


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true" or sys.platform != "linux" or platform.machine() != "x86_64":
        raise SystemExit("PTY diagnosis is Linux x64 GitHub Actions only")
    if len(sys.argv) == 3 and sys.argv[1] == "--plain":
        plain(json.loads(Path(sys.argv[2]).read_text()))
        return
    if len(sys.argv) != 1:
        raise SystemExit("usage: python3 scripts/qa-pty-diagnose.py")
    def interrupted(_signal, _frame):
        raise TimeoutError("diagnostic orchestrator interrupted")
    signal.signal(signal.SIGTERM, interrupted)
    root = Path(__file__).resolve().parent.parent
    out = Path(os.environ.get("HUGR_QA_PTY_OUT", root / "qa/out/pty-diagnostic")).resolve()
    out.mkdir(parents=True, exist_ok=False)
    receipt = {"schema": "hugr-fabric-pty-diagnostic-v1", "qualifying": False, "probes": [],
               "scope": "One pwsh spec; traced diagnostics never qualify QA or K4", "stepSeconds": STEP,
               "probeSeconds": PROBE, "cleanupSeconds": CLEANUP, "terminalSize": [COLS, ROWS],
               "byteLimit": BYTE_LIMIT, "traceByteLimit": TRACE_LIMIT, "responder": "partial cursor model intervention"}
    try:
        git = lambda *args: checked(["git", *args], root)
        head, prefix = git("rev-parse", "HEAD"), git("rev-parse", "--show-prefix").rstrip("/")
        if git("status", "--porcelain", "--untracked-files=no", "--", "."):
            raise ValueError("tracked Fabric source is dirty")
        proof_path = root / "dist/omni/linux-x64-gnu/proof.json"
        proof = json.loads(proof_path.read_text())
        expected = {"headSHA": head, "treeHash": git("rev-parse", "HEAD^{tree}"),
                    "omniTreeHash": git("rev-parse", "HEAD:" + prefix)}
        if proof["id"] != "linux-x64-gnu" or proof["source"] != expected or proof["host"] != {"os": "linux", "cpu": "x64"}:
            raise ValueError("staged artifact belongs to different source")
        previous_path = root / "qa/out/qa-ci/receipt.json"
        previous = json.loads(previous_path.read_text())
        if previous["source"] != {"head": head, "tree": expected["treeHash"], "omniTree": expected["omniTreeHash"], "prefix": prefix}:
            raise ValueError("previous full QA belongs to different source")
        for key, variable in [("repository", "GITHUB_REPOSITORY"), ("runId", "GITHUB_RUN_ID"),
                              ("runAttempt", "GITHUB_RUN_ATTEMPT"), ("job", "GITHUB_JOB")]:
            if previous["github"][key] != os.environ.get(variable):
                raise ValueError("previous QA belongs to different Actions context")
        receipt["previousQA"] = {"identity": identity(previous_path), "status": previous["status"], "github": previous["github"]}
        full = next(phase for phase in previous["phases"] if phase["name"] == "full")
        if full.get("status") != 1 or full.get("signal") is not None or full.get("executionError"):
            raise ValueError("diagnosis requires a completed failing full workload phase")
        files = {"proof": proof_path, "pythonScript": Path(__file__), "nodeScript": Path(__file__).with_suffix(".mjs"),
                 "cursorModel": Path(__file__).with_name("qa_pty_cursor.py"),
                 "previousQA": previous_path,
                 "previousFullReport": root / "qa/out/qa-ci/full/report.json",
                 "shells": root / "qa/workloads/shells.json", "binding": root / "bindings/node/index.js",
                 "supervisor": proof_path.parent / "hugr-fabric-supervisor", "addon": proof_path.parent / "hugr_fabric.node",
                 "node": Path(shutil.which("node")), "pwsh": Path(shutil.which("pwsh"))}
        receipt["source"], receipt["identityBefore"] = expected, {key: identity(path) for key, path in files.items()}
        recorded = next(output for output in full["outputs"] if output["name"] == "report.json")
        if recorded["sha256"] != receipt["identityBefore"]["previousFullReport"]["sha256"]:
            raise ValueError("the previous full report changed")
        for key, filename in [("supervisor", "hugr-fabric-supervisor"), ("addon", "hugr_fabric.node")]:
            if receipt["identityBefore"][key]["sha256"] != proof["sha256"][filename]:
                raise ValueError("staged hash mismatch: " + key)
        for key in ["node", "supervisor", "addon"]:
            if receipt["identityBefore"][key] != previous["identityBefore"][key]:
                raise ValueError("input differs from previous full QA: " + key)
        home = out / "home"
        home.mkdir()
        env = {key: os.environ[key] for key in ["PATH", "TERM", "LANG", "LC_ALL", "LC_CTYPE", "PSModulePath"] if key in os.environ}
        env.update(GITHUB_ACTIONS="true", HOME=str(home), HUGR_FABRIC_SUPERVISOR=str(files["supervisor"]),
                   HUGR_FABRIC_ADDON=str(files["addon"]), POWERSHELL_UPDATECHECK="Off", POWERSHELL_TELEMETRY_OPTOUT="1")
        receipt["environment"] = {key: env.get(key) for key in ["TERM", "LANG", "LC_ALL", "LC_CTYPE"]}
        receipt["generatedEnvironment"] = env
        receipt["environmentPolicy"] = "Same generated allowlist for both transports; metadata HOME shown here, fresh empty HOME per probe recorded in config.json; no CI credentials; not a reproduction of the full inherited QA environment"
        metadata = "$ErrorActionPreference='Stop'; $WarningPreference='SilentlyContinue'; Import-Module PSReadLine; [ordered]@{psVersion=$PSVersionTable.PSVersion.ToString();edition=$PSVersionTable.PSEdition;gitCommit=$PSVersionTable.GitCommitId;os=$PSVersionTable.OS;dotnet=[System.Runtime.InteropServices.RuntimeInformation]::FrameworkDescription;runtime=[Environment]::Version.ToString();console=[Console].Assembly.Location;consoleInfo=([Console].Assembly.GetCustomAttributes([System.Reflection.AssemblyInformationalVersionAttribute],$false)|Select-Object -First 1).InformationalVersion;psReadLineAssembly=[Microsoft.PowerShell.PSConsoleReadLine].Assembly.Location;loaded=@(Get-Module PSReadLine|ForEach-Object{@{version=$_.Version.ToString();path=$_.Path}});available=@(Get-Module -ListAvailable PSReadLine|ForEach-Object{@{version=$_.Version.ToString();path=$_.Path}})}|ConvertTo-Json -Depth 5 -Compress"
        receipt["runtimeMetadataProbe"] = json.loads(checked([str(files["pwsh"]), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", metadata], root, 20, env))
        for key in ["console", "psReadLineAssembly"]:
            files[key] = Path(receipt["runtimeMetadataProbe"][key])
            receipt["identityBefore"][key] = identity(files[key])
        tracer = shutil.which("strace")
        receipt["traceUnavailable"] = "strace is not installed" if not tracer else None
        if tracer:
            try:
                receipt["straceVersion"] = checked([tracer, "--version"], root)
                help_text = checked([tracer, "--help"], root)
                (out / "strace.help.txt").write_text(help_text)
                if not all(flag in help_text for flag in ["--kill-on-exit", "-e raw=", "-e read=", "-e write="]):
                    raise ValueError("required tracing and privacy flags unavailable")
                checked([tracer, "--kill-on-exit", "-e", "trace=none", "-o", str(out / "strace-preflight.log"), "--", "/usr/bin/true"], root, 5, env)
            except Exception as error:
                receipt["traceUnavailable"], tracer = str(error), None
        shell = next(s for s in json.loads(files["shells"].read_text())["shells"] if s["name"] == "pwsh")
        config = {**shell, "program": str(files["pwsh"].resolve()), "env": {**env, **shell["env"]},
                  "cwd": str(root), "node": str(files["node"].resolve()), "root": str(root)}
        for kind in ["plain", "fabric"]:
            baseline = probe(kind, False, config, out / (kind + "-no-response"), tracer)
            receipt["probes"].append(baseline)
            if baseline["queries"]:
                receipt["probes"].append(probe(kind, True, config, out / (kind + "-cursor-response"), tracer))
        receipt["identityAfter"] = {key: identity(path) for key, path in files.items()}
        if receipt["identityBefore"] != receipt["identityAfter"] or git("rev-parse", "HEAD") != head or git("status", "--porcelain", "--untracked-files=no", "--", "."):
            raise ValueError("diagnostic inputs changed")
        if any(not item["cleanup"]["allObservedRootsExited"] or item["cleanup"]["errors"] for item in receipt["probes"]):
            raise ValueError("a diagnostic cleanup was incomplete")
        receipt["outcome"] = "evidence-collected"
    except Exception as error:
        receipt.update(outcome="error", error=str(error))
    finally:
        save(out / "receipt.json", receipt)
        emit({"FABRIC_PTY_DIAGNOSTIC": str(out / "receipt.json"), "outcome": receipt["outcome"], "qualifying": False})
    if receipt["outcome"] == "error":
        raise SystemExit(1)


if __name__ == "__main__":
    main()
