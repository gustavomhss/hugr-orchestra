"""One credential-free Linux preparation capture; no model or native task runs here."""
import ast
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site-task-evidence"
BASE = "aef5c1dbd707e9e8e68c704c896191cb860af71f"
TESTS_SHA256 = "2e19daece59a788703ed9ecc558b2cc724bfc373db380685752a398344363629"
PROTECTIONS = (
    "/proc/sys/kernel/unprivileged_userns_clone",
    "/proc/sys/kernel/apparmor_restrict_unprivileged_userns",
    "/proc/sys/kernel/apparmor_restrict_unprivileged_unconfined",
    "/proc/sys/user/max_user_namespaces",
    "/sys/module/apparmor/parameters/enabled",
)
PRESERVED = {
    "script/site-proof-14-preflight.py", "script/site-task-proof-14.py", "script/site-task-proof-14.md",
    "packages/core/src/review/catalog/entries.ts", "packages/core/test/session-scope.test.ts",
    "modules/maestro/coordination/src/v2/governance/review-result.ts",
    "modules/maestro/coordination/test/fixture/lucy-durable.ts",
    "modules/maestro/coordination/test/fixture/lucy-pr-entry.ts",
    "script/site-proof-13-preflight.py", "script/site-task-proof-13.py", "script/site-task-proof-13.md",
    "modules/maestro/coordination/src/v2/workflow/review-checks.ts",
    "modules/maestro/coordination/test/lucy-check-policy.test.ts",
    "modules/maestro/coordination/test/lucy-pr-entry.test.ts",
    "apps/cli/src/commands/handlers/run.ts",
    "apps/cli/src/services/daemon.ts",
    "apps/cli/src/turn.ts",
    "apps/cli/src/turn-transport.ts",
    "apps/cli/src/turn-transport.test.ts",
    "script/site-proof-12-preflight.py", "script/site-task-proof-12.py", "script/site-task-proof-12.md",
    "packages/core/src/permission.ts", "packages/core/src/util/wildcard.ts",
    "modules/maestro/coordination/test/lucy-stage-contract.test.ts",
    "modules/maestro/coordination/test/lucy-review-result.test.ts",
    "packages/core/script/site-proof-review.ts",
    "script/site-proof-11-preflight.py", "script/site-task-proof-11.py", "script/site-task-proof-11.md",
    "packages/client/src/generated/client.ts", "packages/server/src/handlers/session.ts",
    "apps/cli/src/turn.test.ts", "apps/cli/src/turn-ancestry.test.ts",
    "modules/maestro/coordination/src/v2/conductor.ts",
    "modules/maestro/coordination/test/v2-conductor.test.ts",
    "modules/maestro/coordination/test/v2-conductor-concurrency.test.ts",
    "packages/core/package.json",
    "packages/core/src/board/selector.ts",
    "packages/core/src/board/tools.ts",
    "script/site-proof-10-preflight.py", "script/site-task-proof-10.py", "script/site-task-proof-10.md",
    "packages/core/src/backend-toolkit/packs/gitleaks.ts", "packages/core/src/review-toolkit/packs/gitleaks.ts",
    ".github/actions/setup-bun/action.yml", ".github/actions/omni-binaries/action.yml",
    ".github/actions/ripgrep/action.yml", ".github/workflows/site-task-proof.yml",
    "packages/script/src/ci-install-inputs.ts", "packages/script/src/ci-install-lock.ts",
    "script/spawn-allowlist.json", "script/site-debit-fixture.py", "script/site_debit_contract.py",
    "script/site-task-proof-04.py", "script/site-task-proof-04.md",
    "script/site-proof-sandbox.ts", "packages/core/script/site-proof-sandbox.ts",
    "script/site-proof-05-preflight.py", "script/site-task-proof-05.py",
    "script/site-task-proof-05.md",
    "script/site-proof-06-preflight.py", "script/site-task-proof-06.py", "script/site-task-proof-06.md",
    "script/site-proof-07-preflight.py", "script/site-task-proof-07.py", "script/site-task-proof-07.md",
    "script/site-proof-08-preflight.py", "script/site-task-proof-08.py", "script/site-task-proof-08.md",
    "script/site-proof-09-preflight.py", "script/site-task-proof-09.py", "script/site-task-proof-09.md",
    "script/site_proof_card.py", "script/test_site_proof_card.py",
    "script/site_proof_watch.py", "script/test_site_proof_watch.py",
    "script/site_proof_review.py", "script/test_site_proof_review.py",
    "packages/schema/src/board.ts", "modules/maestro/coordination/playbooks/maestro-orchestra/work/board/SKILL.md",
    "packages/core/test/board-tools.test.ts",
}
MANIFEST_NAMES = {
    "package.json", "bunfig.toml", "bun.lock", "bun.lockb", "Cargo.lock", "Cargo.toml",
    "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "rust-toolchain.toml",
    "pnpm-workspace.yaml",
}
CREDENTIAL = re.compile(r"API_?KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL", re.IGNORECASE)
CAPTURE_FILES = {
    "modules/maestro/coordination/test/lucy-check-binding.test.ts",
    "modules/maestro/coordination/src/v2/tools/review-pr-facts.ts",
    "modules/maestro/coordination/src/v2/tools/review-pr.ts",
    "modules/maestro/coordination/src/v2/workflow/review-card.ts",
    "modules/maestro/coordination/src/v2/workflow/review-fanout.ts",
    "modules/maestro/coordination/test/lucy-durable-fanout.test.ts",
    "modules/maestro/coordination/test/lucy-review-card.test.ts",
    "modules/maestro/coordination/test/v2-atlas.test.ts",
    "packages/core/src/session/runner/llm.ts",
    "packages/core/src/session/runner/max-steps.ts",
    "packages/core/src/session/scope.ts",
    "packages/core/src/session/store.ts",
    "packages/core/test/session-runner-review-budget.test.ts",
    "script/test_site_proof_commands.py",
    ".github/workflows/site-proof-preflight.yml",
    "script/site-proof-15-preflight.py",
    "script/site-task-proof-15.py",
    "script/site-task-proof-15.md",
}
OUTCOME_NAMES = ("FIXTURE", "WATCH", "LINUX", "BUN", "RIPGREP", "OMNI", "GUARDS", "BOARD", "TYPES", "PROBE")


def stamp():
    return {"recordedUTC": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "monotonicSeconds": round(time.monotonic(), 6)}


def sanitized(value):
    value = re.sub(r"(?i)\b(?:Bearer|Basic)\s+[A-Za-z0-9_+/.=~-]{16,}", "[REDACTED_AUTHORIZATION]", value)
    value = re.sub(r"\bsk-(?:or-v1-)?[A-Za-z0-9_-]{20,}", "[REDACTED_KEY_PATTERN]", value)
    return re.sub(r"\bgh[pousr]_[A-Za-z0-9]{30,}", "[REDACTED_GITHUB_TOKEN]", value)


def write(name, value, *, exclusive=False):
    OUT.mkdir(exist_ok=True)
    text = value if isinstance(value, str) else json.dumps(value, indent=2, sort_keys=True) + "\n"
    with (OUT / name).open("x" if exclusive else "w") as stream:
        stream.write(sanitized(text))


def git(*args):
    result = subprocess.run(["git", *args], cwd=ROOT, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=30, check=False)
    if result.returncode != 0:
        raise RuntimeError("Git source verification failed: " + sanitized(result.stderr.decode(errors="replace")))
    return result.stdout.decode()


def state():
    if any(value and CREDENTIAL.search(name) for name, value in os.environ.items()):
        raise RuntimeError("Credential-bearing environment refused; no credential value was recorded")
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_RUN_ATTEMPT") != "1":
        raise RuntimeError("This capture requires one first-attempt GitHub Actions job")
    release = dict(line.split("=", 1) for line in Path("/etc/os-release").read_text().splitlines() if "=" in line)
    if platform.system() != "Linux" or release.get("ID", "").strip('"') != "ubuntu" or release.get("VERSION_ID", "").strip('"') != "22.04":
        raise RuntimeError("The preparation contract requires Ubuntu 22.04")
    head = git("rev-parse", "HEAD").strip()
    if re.fullmatch(r"[0-9a-f]{40}", head) is None or os.environ.get("PROOF_CAPTURE_SHA") != head:
        raise RuntimeError("PROOF_CAPTURE_SHA must identify the exact checked-out commit")
    if (os.environ.get("PROOF_BASE_SHA") != BASE or os.environ.get("GITHUB_EVENT_NAME") != "push"
            or os.environ.get("GITHUB_REF") != "refs/heads/codex/debit-fifteen"):
        raise RuntimeError("Wrong preparation branch, trigger or runtime base")
    git("merge-base", "--is-ancestor", BASE, "HEAD")
    git("diff", "--exit-code", "HEAD", "--")
    delta = set(git("diff", "--no-renames", "--name-only", BASE, "HEAD", "--").splitlines())
    if delta != CAPTURE_FILES:
        raise RuntimeError("The immutable capture must change exactly the declared preparation files")
    tracked = set(git("ls-files", "-z").rstrip("\0").split("\0"))
    if not PRESERVED.issubset(tracked):
        raise RuntimeError("Required proof or policy sources are missing from the immutable checkout")
    selected = {path for path in tracked if Path(path).name in MANIFEST_NAMES or path in PRESERVED or path in CAPTURE_FILES
                or (path.startswith(".github/workflows/") and "site" in Path(path).name)}
    hashes = {}
    for name in sorted(selected):
        path = ROOT / name
        if path.is_symlink() or not path.is_file():
            raise RuntimeError("Expected a regular tracked policy/manifest file: " + name)
        hashes[name] = hashlib.sha256(path.read_bytes()).hexdigest()
    fixture = ast.parse((ROOT / "script/site-debit-fixture.py").read_text())
    frozen = {}
    for name in ("INITIAL", "TESTS", "INSTRUCTIONS"):
        values = [node.value.value for node in fixture.body
                  if isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id == name for target in node.targets)
                  and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str)]
        if len(values) != 1:
            raise RuntimeError("A frozen fixture input is absent or ambiguous: " + name)
        frozen[name] = hashlib.sha256(values[0].encode()).hexdigest()
    if frozen["INITIAL"] != "97bb60fe4e29d9d987b76c1cba2961b1abb7415b93a2e4a7db37e8d10c817a75":
        raise RuntimeError("The starting implementation changed")
    if frozen["TESTS"] != TESTS_SHA256:
        raise RuntimeError("The frozen seven-check source changed")
    protections = {}
    for name in PROTECTIONS:
        path = Path(name)
        try:
            protections[name] = {"present": True, "value": path.read_text().strip()}
        except FileNotFoundError:
            protections[name] = {"present": False}
    return {
        "schemaVersion": 1, "kind": "credential-free-preflight", "taskID": "hugr-site-debit-15",
        "runtimeBase": BASE, "sourceCommit": head, "sourceTree": git("rev-parse", "HEAD^{tree}").strip(),
        "captureDeltaPaths": sorted(delta), **stamp(),
        "workflow": {name: os.environ.get(name) for name in
                     ("GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT", "GITHUB_JOB", "GITHUB_WORKFLOW", "GITHUB_REF")},
        "host": {"system": platform.system(), "release": platform.release(), "machine": platform.machine(),
                 "distribution": "ubuntu", "version": "22.04", "python": platform.python_version(),
                 "imageOS": os.environ.get("ImageOS"), "imageVersion": os.environ.get("ImageVersion"),
                 "runnerOS": os.environ.get("RUNNER_OS"), "runnerArch": os.environ.get("RUNNER_ARCH")},
        "protections": protections, "sourceSHA256": hashes, "frozenTestsSHA256": TESTS_SHA256,
        "frozenInputsSHA256": frozen,
        "credentialPresent": False, "providerCalls": 0,
    }


def before():
    value = json.loads((OUT / "preflight-before.json").read_text())
    if value.get("status") != "captured":
        raise RuntimeError("The initial preparation snapshot is absent or invalid")
    return value


def compare(initial, current):
    fields = ("sourceCommit", "sourceTree", "captureDeltaPaths", "workflow", "host", "protections",
              "sourceSHA256", "frozenTestsSHA256", "frozenInputsSHA256")
    changed = [field for field in fields if initial.get(field) != current.get(field)]
    if changed:
        raise RuntimeError("Preparation invariants changed: " + ", ".join(changed))


def probe():
    receipt = {"schemaVersion": 1, "taskID": "hugr-site-debit-15", "status": "started",
               "timeoutSeconds": 240, "providerCalls": 0, "probeCalls": 0, **stamp()}
    write("preflight-probe.json", receipt, exclusive=True)
    private = None
    try:
        initial = before()
        receipt.update({"sourceCommit": initial["sourceCommit"], "workflow": initial["workflow"]})
        compare(initial, state())
        qualification = json.loads((OUT / "fixture-qualification.json").read_text())
        if qualification.get("passed") is not True or qualification.get("testsSHA256") != TESTS_SHA256 or qualification.get("providerCalls") != 0:
            raise RuntimeError("The unchanged frozen controls must qualify before the sandbox probe")
        bun = shutil.which("bun")
        if not bun or not shutil.which("bwrap") or not shutil.which("socat"):
            raise RuntimeError("Bun, bubblewrap and socat must be installed by the normal preparation actions")
        binaries = {}
        for name in ("HUGR_FABRIC_ADDON", "HUGR_FABRIC_SUPERVISOR"):
            path = Path(os.environ.get(name, ""))
            if not path.is_absolute() or not path.is_file() or path.stat().st_size == 0:
                raise RuntimeError("A prepared native Omni binary is required: " + name)
            binaries[name] = str(path.resolve())
        if not os.access(binaries["HUGR_FABRIC_SUPERVISOR"], os.X_OK):
            raise RuntimeError("The native Omni supervisor is not executable")
        receipt["binarySHA256"] = {name: hashlib.sha256(Path(path).read_bytes()).hexdigest() for name, path in binaries.items()}
        # SRT adds Unix socket names below TMPDIR; keep this private root short.
        private = Path(tempfile.mkdtemp(prefix="sp15-", dir="/tmp"))
        project = private / "fixture with spaces"
        project.mkdir(mode=0o700)
        env = {"PATH": os.environ["PATH"], "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8",
               "ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER": "1", "ORCHESTRA_DISABLE_RIPGREP_DOWNLOAD": "1", **binaries}
        directories = {"ORCHESTRA_TEST_HOME": "home", "ORCHESTRA_CONFIG_DIR": "orchestra-config",
                       "XDG_DATA_HOME": "data", "XDG_CONFIG_HOME": "config", "XDG_CACHE_HOME": "cache",
                       "XDG_STATE_HOME": "state", "XDG_RUNTIME_DIR": "runtime", "TMPDIR": "tmp"}
        for name, subdir in directories.items():
            path = private / subdir
            path.mkdir(mode=0o700)
            env[name] = str(path)
        receipt["childEnvironmentNames"] = sorted(env)
        receipt["command"] = [bun, "--no-env-file", "--config=/dev/null", "script/site-proof-sandbox.ts", "<isolated fixture with spaces>"]
        receipt["probeCalls"] = 1
        write("preflight-probe.json", receipt)
        started = time.monotonic()
        child = subprocess.Popen([bun, "--no-env-file", "--config=/dev/null", str(ROOT / "script/site-proof-sandbox.ts"), str(project)],
                                 cwd=ROOT, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                 stderr=subprocess.PIPE, start_new_session=True)
        timed_out = False
        stdout, stderr = b"", b""
        try:
            stdout, stderr = child.communicate(timeout=240)
        except subprocess.TimeoutExpired as timeout:
            timed_out = True
            stdout, stderr = timeout.output or b"", timeout.stderr or b""
            receipt.update({"timedOut": True, "durationSeconds": round(time.monotonic() - started, 3)})
            write("preflight-probe.json", receipt)
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            try:
                stdout, stderr = child.communicate(timeout=10)
            except subprocess.TimeoutExpired as cleanup:
                stdout, stderr = cleanup.output or stdout, cleanup.stderr or stderr
                receipt["processReapingConfirmed"] = False
                raise RuntimeError("The timed-out probe did not finish bounded process reaping") from cleanup
        finally:
            receipt.update({"exitCode": child.returncode, "timedOut": timed_out,
                            "durationSeconds": round(time.monotonic() - started, 3)})
            output = stdout.decode(errors="replace")
            errors = stderr.decode(errors="replace")
            write("preflight-probe.stdout.txt", output)
            write("preflight-probe.stderr.txt", errors)
            receipt["logsRedacted"] = sanitized(output) != output or sanitized(errors) != errors
        if timed_out or child.returncode != 0:
            raise RuntimeError("The single confined probe did not exit successfully")
        record = json.loads(output.strip().splitlines()[-1])
        if not isinstance(record, dict) or set(record) != {"status", "runtime", "probe", "providerCalls", "exitCode", "signal"}:
            raise RuntimeError("The confined probe returned an unexpected record")
        if (record["status"] != "ready" or record["probe"] != "/usr/bin/true" or record["signal"] is not None
                or type(record["providerCalls"]) is not int or record["providerCalls"] != 0
                or type(record["exitCode"]) is not int or record["exitCode"] != 0 or not isinstance(record["runtime"], str)):
            raise RuntimeError("The confined probe did not establish the exact ready result")
        runtime = Path(record["runtime"])
        cache = Path(env["XDG_CACHE_HOME"]).resolve()
        if not runtime.is_absolute() or not runtime.is_dir() or not runtime.resolve().is_relative_to(cache) or runtime.resolve() == cache:
            raise RuntimeError("The reported native runtime is outside the isolated cache")
        marker = runtime / ".complete"
        if marker.is_symlink() or not marker.is_file():
            raise RuntimeError("The reported runtime has no actual installed-runtime marker")
        receipt["runtimeRecord"] = record
        receipt["runtimeMarker"] = {"relativePath": str(marker.resolve().relative_to(cache)),
                                    "sha256": hashlib.sha256(marker.read_bytes()).hexdigest()}
        compare(initial, state())
        receipt["status"] = "passed"
    except Exception as error:
        receipt["status"] = "failed"
        receipt["error"] = {"type": type(error).__name__, "message": sanitized(str(error))}
        raise
    finally:
        receipt["isolatedFilesRemoved"] = private is None
        if private is not None:
            try:
                shutil.rmtree(private)
                receipt["isolatedFilesRemoved"] = True
            except OSError as error:
                receipt["status"] = "failed"
                receipt["cleanupError"] = {"type": type(error).__name__, "message": sanitized(str(error))}
        write("preflight-probe.json", receipt)
    if receipt["status"] != "passed":
        raise RuntimeError("The isolated probe cleanup did not complete")


def finalize():
    current = {"schemaVersion": 1, "taskID": "hugr-site-debit-15", "status": "started", "providerCalls": 0, **stamp()}
    write("preflight-after.json", current, exclusive=True)
    errors = []
    try:
        current.update(state())
        initial = before()
        compare(initial, current)
        current["invariantsUnchanged"] = True
    except Exception as error:
        current["invariantsUnchanged"] = False
        errors.append({"check": "preservation", "type": type(error).__name__, "message": sanitized(str(error))})
    try:
        receipt = json.loads((OUT / "preflight-probe.json").read_text())
        if (receipt.get("status") != "passed" or receipt.get("sourceCommit") != current.get("sourceCommit")
                or receipt.get("workflow") != current.get("workflow") or receipt.get("probeCalls") != 1
                or receipt.get("providerCalls") != 0 or receipt.get("isolatedFilesRemoved") is not True):
            raise RuntimeError("Exactly one successful, cleaned and source-bound sandbox probe is required")
    except Exception as error:
        errors.append({"check": "probe", "type": type(error).__name__, "message": sanitized(str(error))})
    current["stepOutcomes"] = {name.lower(): os.environ.get("PREFLIGHT_" + name + "_OUTCOME") for name in OUTCOME_NAMES}
    if any(value != "success" for value in current["stepOutcomes"].values()):
        errors.append({"check": "workflow-steps", "message": "Every declared preparation step must report success"})
    current["status"] = "failed" if errors else "ready"
    current["errors"] = errors
    current["scope"] = "Frozen preparation and one confined /usr/bin/true launch; no model, task or review executed"
    write("preflight-after.json", current)
    if errors:
        raise RuntimeError("Preparation is incomplete; see preserved invariants, probe and literal step outcomes")


mode = sys.argv[1] if len(sys.argv) == 2 else "invalid"
try:
    if mode == "snapshot":
        write("preflight-before.json", {"schemaVersion": 1, "taskID": "hugr-site-debit-15",
                                       "status": "started", "providerCalls": 0, **stamp()}, exclusive=True)
        initial = state()
        initial["status"] = "captured"
        write("preflight-before.json", initial)
    elif mode == "probe":
        probe()
    elif mode == "finalize":
        finalize()
    else:
        raise RuntimeError("Expected exactly one mode: snapshot, probe or finalize")
except Exception as error:
    failure = {"taskID": "hugr-site-debit-15", "mode": mode, "status": "failed", "providerCalls": 0,
               "error": {"type": type(error).__name__, "message": sanitized(str(error))}}
    write("preflight-" + (mode if mode in {"snapshot", "probe", "finalize"} else "invalid") + "-failure.json", failure)
    print(json.dumps(failure))
    sys.exit(1)
finally:
    if OUT.is_dir():
        hashes = {path.name: hashlib.sha256(path.read_bytes()).hexdigest()
                  for path in sorted(OUT.iterdir()) if path.is_file() and path.name != "preflight-sha256.json"}
        write("preflight-sha256.json", {"schemaVersion": 1, "files": hashes})
print(json.dumps({"taskID": "hugr-site-debit-15", "mode": mode, "status": "completed", "providerCalls": 0}))
