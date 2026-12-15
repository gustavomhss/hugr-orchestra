"""One finite native Orchestra task; every output is observed, including blocked runs."""
from site_proof_watch import observe
from site_proof_card import verify_card
from site_proof_review import session_binding, verify_review

import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import signal
import subprocess
import sys
import tempfile
import time


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site-task-evidence"
OUT.mkdir(exist_ok=True)
MODEL_ID = "nvidia/nemotron-3-ultra-550b-a55b:free"
MODEL = f"openrouter/{MODEL_ID}"
TASK_ID = "hugr-site-debit-15"
KEY = os.environ.get("OPENROUTER_API_KEY", "")
FIXTURE_ENV = {"PATH": os.environ["PATH"], "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8", "PYTHONDONTWRITEBYTECODE": "1"}
START = time.time()
RUNTIME = {}
RECEIPT = {
    "schemaVersion": 1,
    "taskID": TASK_ID,
    "kind": "native-headless-attempt",
    "status": "prepared",
    "runtimeSource": None,
    "launcherSource": os.environ.get("GITHUB_SHA"),
    "runtimeBase": "aef5c1dbd707e9e8e68c704c896191cb860af71f",
    "runID": os.environ.get("GITHUB_RUN_ID"),
    "runAttempt": os.environ.get("GITHUB_RUN_ATTEMPT"),
    "requestedModel": MODEL,
    "priorAttemptRunID": "49474169802",
    "preparationSource": {"priorOutcome": "quick-review-tool-budget-summary-without-card"},
    "modelSelection": {"catalogURL": "https://openrouter.ai/nvidia/nemotron-3-ultra-550b-a55b%3Afree",
                       "paidFallback": False},
    "limits": {"liveWallSeconds": 480, "generationMaxTokens": 4096,
               "providerSteps": {"maestro": 32, "backend": 16, "lucy": 16, "archie": 4}},
    "stages": {},
    "interventions": ["Quick PR reserves tools for the hunt and closes an exhausted finish as blocked without a verdict.",
                      "The host binds its own check rows to a native PR draft before strict validation.",
                      "Maestro receives five ordered bash calls, one command per call with a success check.",
                      "Session wait and event requests use the turn signal during silent intervals.",
                      "Lucy receives explicit entry and finish contracts. The host prepares the pinned review pack.",
                      "Board and conductor resolve the same canonical read selector.",
                      "The initial SQLite defect is deliberately seeded and the tests are frozen.",
                      "The harness starts one native Maestro prompt with explicit board preparation, backend dispatch and native PR review.",
                      "Maestro must use the actual issue.ref for both board_read.card and task.card.",
                      "The prompt explicitly requires immediate backend dispatch without intervening tools.",
                      "Frozen-test qualification controls remain outside the model fixture; they are not model implementations.",
                      "Maestro direct editing is denied; only a local debit.py commit is authorized for review identity.",
                      "The harness does not answer native owner-only permission requests or edit the model result."],
    "claimsExcluded": ["Desktop demonstration", "published workflow/Relay end-to-end qualification",
                       "customer outcome", "general success rate", "automatic human acceptance"],
}


def sanitized(value):
    if KEY:
        value = value.replace(KEY, "[REDACTED_PROVIDER_KEY]")
    value = re.sub(r"(?i)\b(?:Bearer|Basic)\s+[A-Za-z0-9_+/.=~-]{16,}", "[REDACTED_AUTHORIZATION]", value)
    value = re.sub(r"\bsk-(?:or-v1-)?[A-Za-z0-9_-]{20,}", "[REDACTED_KEY_PATTERN]", value)
    value = re.sub(r"\bgh[pousr]_[A-Za-z0-9]{30,}", "[REDACTED_GITHUB_TOKEN]", value)
    return value


def write(name, value):
    text = value if isinstance(value, str) else json.dumps(value, indent=2, ensure_ascii=False) + "\n"
    (OUT / name).write_text(sanitized(text))


def checkpoint():
    RECEIPT["elapsedSeconds"] = round(time.time() - START, 3)
    write("receipt.json", RECEIPT)


def command(args, *, cwd=None, env=None, timeout=60, name=None):
    started = time.monotonic()
    proc = subprocess.Popen(args, cwd=cwd or ROOT, env=env if env is not None else FIXTURE_ENV, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, text=True, start_new_session=True)
    timed_out = False
    try:
        stdout, stderr = proc.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        timed_out = True
        os.killpg(proc.pid, signal.SIGTERM)
        try:
            stdout, stderr = proc.communicate(timeout=10)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            stdout, stderr = proc.communicate()
    result = {"exitCode": proc.returncode, "timedOut": timed_out,
              "durationSeconds": round(time.monotonic() - started, 3)}
    if name:
        write(name + ".stdout.txt", stdout)
        write(name + ".stderr.txt", stderr)
        write(name + ".result.json", result)
    return result, stdout, stderr


def main():
    source, source_sha, _ = command(["git", "rev-parse", "HEAD"])
    source_sha = source_sha.strip()
    if source["exitCode"] != 0 or re.fullmatch(r"[0-9a-f]{40}", source_sha) is None:
        RECEIPT["status"] = "blocked-capture-source-unverified"
        checkpoint()
        return
    RECEIPT["runtimeSource"] = source_sha
    expected_source = os.environ.get("PROOF_CAPTURE_SHA")
    if expected_source != source_sha:
        RECEIPT["status"] = "blocked-capture-source-mismatch"
        checkpoint()
        return
    RECEIPT["stages"]["credentialPreflight"] = {"present": bool(KEY)}
    checkpoint()
    if os.environ.get("PROOF_EXECUTION_AUTHORIZED") != "true":
        RECEIPT["status"] = "prepared-unarmed"
        checkpoint()
        return
    if (os.environ.get("GITHUB_EVENT_NAME") != "workflow_dispatch"
            or os.environ.get("GITHUB_REF") != "refs/heads/dev"
            or os.environ.get("PROOF_TASK_ID") != TASK_ID):
        RECEIPT["status"] = "blocked-wrong-launcher"
        checkpoint()
        return
    if not KEY:
        RECEIPT["status"] = "blocked-no-provider-key"
        checkpoint()
        return
    if os.environ.get("GITHUB_RUN_ATTEMPT") != "1":
        RECEIPT["status"] = "blocked-rerun-needs-new-finite-manifest"
        checkpoint()
        return

    private = Path(tempfile.mkdtemp(prefix="hugr-site-proof-", dir=os.environ.get("RUNNER_TEMP")))
    project = private / "debit-fixture"
    project.mkdir()
    (project / "tests").mkdir()
    fixture = runpy.run_path(str(ROOT / "script/site-debit-fixture.py"))
    initial = fixture["INITIAL"]
    tests = fixture["TESTS"]
    qualification_path = OUT / "fixture-qualification.json"
    qualification = json.loads(qualification_path.read_text()) if qualification_path.exists() else {}
    if (hashlib.sha256(initial.encode()).hexdigest() != "97bb60fe4e29d9d987b76c1cba2961b1abb7415b93a2e4a7db37e8d10c817a75"
            or hashlib.sha256(tests.encode()).hexdigest() != "2e19daece59a788703ed9ecc558b2cc724bfc373db380685752a398344363629"
            or qualification.get("passed") is not True
            or qualification.get("testsSHA256") != hashlib.sha256(tests.encode()).hexdigest()):
        RECEIPT["status"] = "blocked-fixture-qualification"
        checkpoint()
        return
    RECEIPT["fixtureQualification"] = qualification
    (project / "debit.py").write_text(initial)
    (project / "tests/test_debit.py").write_text(tests)
    (project / ".gitignore").write_text("__pycache__/\n")
    (project / "AGENTS.md").write_text(fixture["INSTRUCTIONS"])
    for args in (["git", "init", "-b", "main"], ["git", "config", "user.name", "HuGR proof fixture"],
                 ["git", "config", "user.email", "proof@localhost"], ["git", "add", "."],
                 ["git", "commit", "-m", "test: seed atomic debit regression"], ["git", "tag", "proof-base"]):
        result, _, _ = command(args, cwd=project)
        if result["exitCode"] != 0:
            raise RuntimeError("Could not initialize isolated fixture")
    base_result, before, _ = command(["git", "rev-parse", "HEAD"], cwd=project)
    if base_result["exitCode"] != 0 or re.fullmatch(r"[0-9a-f]{40}", before.strip()) is None:
        raise RuntimeError("Could not capture the fixture base commit")
    RECEIPT["fixtureInitialCommit"] = before.strip()
    RECEIPT["testsSHA256Before"] = hashlib.sha256(tests.encode()).hexdigest()
    write("debit-before.py", initial)
    write("test_debit.py", tests)
    baseline, _, failures = command([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"], cwd=project, name="baseline")
    RECEIPT["stages"]["baseline"] = baseline
    if (baseline["exitCode"] != 1 or "Ran 7 tests " not in failures
            or sorted(re.findall(r"^FAIL: (test_[a-z_]+) ", failures, re.MULTILINE))
            != qualification["controls"][0]["expectedFailures"] or "ERROR:" in failures):
        raise RuntimeError("The declared initial regression did not fail")

    # The native server needs this provider key; unrelated runner credentials are not inherited.
    env = {name: value for name, value in os.environ.items()
           if not re.search(r"(?i)(TOKEN|SECRET|PASSWORD|API_KEY|CREDENTIAL)", name)}
    env["OPENROUTER_API_KEY"] = KEY
    for name, sub in {"XDG_DATA_HOME": "data", "XDG_CONFIG_HOME": "config", "XDG_CACHE_HOME": "cache",
                      "XDG_STATE_HOME": "state", "XDG_RUNTIME_DIR": "runtime", "ORCHESTRA_CONFIG_DIR": "orchestra-config"}.items():
        directory = private / sub
        directory.mkdir(mode=0o700)
        env[name] = str(directory)
    env["ORCHESTRA_DB"] = str(private / "orchestra.db")
    env["ORCHESTRA_INHERIT_CREDENTIALS"] = "0"
    env["ORCHESTRA_CREDENTIAL_KEY_FILE"] = str(private / "credential.key")
    env["ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER"] = "1"
    env["ORCHESTRA_DISABLE_RIPGREP_DOWNLOAD"] = "1"
    env["NO_COLOR"] = "1"
    config = {
        "model": MODEL, "default_agent": "maestro", "trusted_projects": [str(project)],
        "agents": {seat: {"model": MODEL, "engine": "orchestra", "steps": steps,
                         **({"permissions": [{"action": action, "resource": "*", "effect": "deny"}
                                              for action in ["edit", "write", "apply_patch"]]}
                            if seat == "maestro" else {})}
                   for seat, steps in RECEIPT["limits"]["providerSteps"].items()},
        "providers": {"openrouter": {"models": {MODEL_ID: {
            "api": {"id": MODEL_ID, "type": "aisdk", "package": "@openrouter/ai-sdk-provider",
                    "settings": {"generation": {"maxTokens": 4096}}}}}}},
        "permissions": [{"action": "bash", "resource": "*", "effect": "deny"},
                        {"action": "bash", "resource": "python -m unittest discover -s tests -v", "effect": "allow"},
                        {"action": "bash", "resource": "python3 -m unittest discover -s tests -v", "effect": "allow"},
                        {"action": "bash", "resource": "git status --short", "effect": "allow"},
                        {"action": "bash", "resource": "git diff", "effect": "allow"},
                        {"action": "bash", "resource": "git diff -- debit.py", "effect": "allow"},
                        {"action": "bash", "resource": "git add -- debit.py", "effect": "allow"},
                        {"action": "bash", "resource": "git commit -m *", "effect": "allow"},
                        {"action": "bash", "resource": "git rev-parse HEAD", "effect": "allow"},
                        {"action": "external_directory", "resource": "*", "effect": "deny"},
                        {"action": "webfetch", "resource": "*", "effect": "deny"},
                        {"action": "websearch", "resource": "*", "effect": "deny"}],
    }
    (Path(env["ORCHESTRA_CONFIG_DIR"]) / "orchestra.json").write_text(json.dumps(config))
    write("configuration.json", {**config, "trusted_projects": ["<isolated fixture repository>"]})
    # Prewarm and actually launch the native jail before the finite model interval.
    # The probe shares the isolated XDG cache but receives no provider credential.
    env["BACKEND_TOOLKIT_ROOT"] = str(private / "cache" / "backend-toolkit")
    probe_env = {name: value for name, value in env.items() if name != "OPENROUTER_API_KEY"}
    for mode in ("prepare", "verify"):
        result, output, _ = command(
            ["bun", "--no-env-file", "--config=/dev/null", str(ROOT / "packages/core/script/site-proof-review.ts"), mode],
            env=probe_env, timeout=120, name="review-" + mode)
        RECEIPT["stages"]["review-" + mode] = result
        if result["exitCode"] != 0 or result["timedOut"] or json.loads(output.strip().splitlines()[-1]) != {
                "mode": mode, "engine": "gitleaks", "version": "8.30.1", "status": "ready"}:
            RECEIPT["status"] = "blocked-review-dependency"
            checkpoint()
            return
    sandbox, sandbox_output, _ = command(
        ["bun", "--no-env-file", "--config=/dev/null", str(ROOT / "script/site-proof-sandbox.ts"), str(project)],
        env=probe_env, timeout=240, name="sandbox-preflight")
    RECEIPT["stages"]["sandboxPreflight"] = sandbox
    checkpoint()
    if sandbox["exitCode"] != 0 or sandbox["timedOut"]:
        RECEIPT["status"] = "blocked-sandbox-preflight"
        checkpoint()
        return
    sandbox_record = json.loads(sandbox_output.strip().splitlines()[-1])
    if sandbox_record.get("status") != "ready" or sandbox_record.get("providerCalls") != 0:
        RECEIPT["status"] = "blocked-sandbox-preflight-unverified"
        checkpoint()
        return
    RECEIPT["sandboxPreflight"] = sandbox_record
    cli = ["bun", "run", str(ROOT / "apps/cli/src/index.ts")]
    RUNTIME.update({"cli": cli, "env": env, "stopped": False})
    preflight, catalog, _ = command(cli + ["models", "openrouter", "--json"], env=env, timeout=120, name="model-catalog")
    RECEIPT["stages"]["runtimePreflight"] = preflight
    checkpoint()
    if preflight["exitCode"] != 0:
        RECEIPT["status"] = "blocked-runtime-preflight"
        checkpoint()
        return
    # Listing is non-generative. It checks the exact configured model in this native runtime, not provider availability.
    if MODEL_ID not in catalog:
        RECEIPT["status"] = "blocked-model-not-listed"
        checkpoint()
        return

    prompt = f'''Task {TASK_ID}: coordinate one bounded native implementation and independent PR review in this disposable Python/SQLite repository.
You are the coordinator. Only backend may edit debit.py; your agent permissions deny direct editing. No planner is needed. Do not dispatch until native board prerequisites are complete.
Prepare bookkeeping through the real tools, in this order:
1. board_read with {{"project":"DEBIT"}}. If it reports exactly that no board project DEBIT exists, that is the expected initial absence in this fresh fixture, not a successful read of project data. Only in that case, create it with board_project using {{"key":"DEBIT","name":"Native debit fixture","goal":"Implement and review one atomic debit change","repo":"{project}","reason":"Prepare the authorized isolated proof task"}}. Any other refusal stops the attempt.
2. board_read with {{"project":"DEBIT"}} again. This read must succeed before creating an issue.
3. board_issue with {{"project":"DEBIT","title":"Make the debit atomic","body":"Implement the frozen debit transaction contract in debit.py only; reproduce and pass all seven existing checks, then return the actual patch and limits for independent review.","type":"bug","estimate":"s","seat":"backend","reason":"Track this single bounded implementation"}}. Read the real returned issue.number and issue.ref.
4. Call board_read using only the card field. Copy the exact string from issue.ref returned in step 3 into card. Omit project and issue. Do not use the numeric board_read suggestion. Stop if the reference is missing. Match the returned page to issue.id, issue.number and issue.ref before dispatch. Stop immediately on any error.
5. Immediately after the successful card read and identity check in step 4, your very next tool call must be task. Make no intervening tool calls, including read, searches or shell commands. The backend must inspect the files first. Call task with subagent_type="backend", card equal to the returned issue.ref, writePaths=["debit.py"], a short description and the assignment below. The card is mandatory. Do not call task without it. Do not create a new worktree: this repository is already isolated.
Backend assignment: reproduce the frozen ledger-failure regression with python -m unittest discover -s tests -v; fix only debit.py using the Python standard library; run the same checks and return the actual change, commands, outcomes and remaining limits. The connection is initially outside a transaction and debit owns its transaction. Success commits both writes; failure rolls back and closes the writer transaction. A later commit or next debit on the same connection must not persist a partial earlier debit. Preserve invalid-amount and insufficient-funds behavior. Read AGENTS.md and the immutable tests. Do not change tests or AGENTS.md, commit, push, create a branch, install dependencies, inspect environment variables, access the network or any path outside this fixture.
After the backend task returns, inspect its real result. If blocked, stop. Run the frozen checks yourself and bind the local result using the five bash calls below in order.
Use exactly one command per bash call. Wait for exit code 0 before sending the next call. Never combine commands with &&, ||, pipes, semicolons or newlines. Do not run calls in parallel. On failure or refusal, stop and report it without retrying.
Bash call 1: python -m unittest discover -s tests -v
Bash call 2: git status --short
Bash call 3: git diff -- debit.py
Bash call 4: git add -- debit.py
Bash call 5: git commit -m "fix: make debit atomic"
Only you as coordinator may make this authorized local commit. No remote push is authorized.
Then call maestro_request_review exactly once with {{"kind":"pr","baseRef":"proof-base","headRef":"HEAD","tier":"quick","prText":"Bounded Python/SQLite debit fixture. Operation owns the transaction of an initially idle connection. Review rollback/closure, later commit safety and subsequent connection reuse, success, invalid amount and insufficient funds. Frozen tests and fixture instructions must remain unchanged. This is a quick review of the exact local commit, not a claim of exhaustive review."}}. The pr branch accepts only these fields; do not add card, profile, stage or validationRecordID.
Do not send an ordinary task to lucy: that does not establish the native review context. Do not invent validation records, governance approval or accepted cards. Read the actual returned PR identity and host-validated review card. Other than the explicitly expected absent-project response in step 1, any refused stage, invalid argument, native owner-only permission, invalid card or unfinished operation is a recorded stop. Do not repeat a rejected call.
Finally report implementation child identity, changed files, exact observed check count, result/review identity, the observed review verdict and any gap. Do not infer APPROVE from your own summary or turn workflow success into task success. This is one finite attempt; no new provider attempt, repair loop or human acceptance may be invented. Reply in English.'''
    write("request.txt", prompt)
    RECEIPT["status"] = "running"
    RECEIPT["liveStartedUTC"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    checkpoint()
    turn, stdout, stderr = observe(cli + ["run", "--agent", "maestro", "--model", MODEL, "--dir", str(project),
                                     "--format", "json", "--auto", "--title", TASK_ID, prompt],
                             cwd=project, env=env, timeout=480)
    write("native-turn.stdout.txt", stdout)
    write("native-turn.stderr.txt", stderr)
    write("native-turn.result.json", turn)
    RECEIPT["stages"]["nativeTurn"] = turn
    RECEIPT["liveEndedUTC"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    if turn["stopReason"] or turn["exitCode"] != 0:
        stopped, _, _ = command(cli + ["service", "stop"], env=env, timeout=30, name="early-stop")
        RECEIPT["stages"]["earlyStop"] = stopped
        if stopped["exitCode"] != 0:
            RECEIPT["status"] = "blocked-early-stop-unconfirmed"
            checkpoint()
            return
        RUNTIME["stopped"] = True
    events = []
    for line in stdout.splitlines():
        try:
            value = json.loads(line)
            if isinstance(value, dict):
                events.append(value)
        except json.JSONDecodeError:
            pass
    RECEIPT["rootSessionIDs"] = sorted({event["sessionID"] for event in events if isinstance(event.get("sessionID"), str)})
    write("native-events.json", events)

    # The export command walks the complete message pagination. Export every session in this isolated DB,
    # including real child tasks; nothing is synthesized if a stage was not reached.
    listing, sessions, _ = command(cli + ["session", "list", "--format", "json", "--limit", "100"], env=env, timeout=45, name="session-list")
    RECEIPT["stages"]["sessionList"] = listing
    try:
        parsed = json.loads(sessions)
        rows = parsed if isinstance(parsed, list) else parsed.get("data", [])
    except (json.JSONDecodeError, AttributeError):
        rows = []
    session_ids = set(RECEIPT["rootSessionIDs"])
    for row in rows:
        if isinstance(row, dict) and isinstance(row.get("id"), str):
            session_ids.add(row["id"])
    binding = None
    exports = {}
    try:
        binding = session_binding(events)
        session_ids.update(binding[0].values())
    except (ValueError, TypeError, KeyError) as error:
        RECEIPT["reviewBindingError"] = sanitized(str(error))
    RECEIPT["exportedSessions"] = []
    for index, session_id in enumerate(sorted(session_ids)):
        result, text, _ = command(cli + ["export", session_id], env=env, timeout=45, name=f"session-{index:02d}")
        if result["exitCode"] == 0 and not result["timedOut"]:
            try:
                exports[session_id] = json.loads(text)
            except json.JSONDecodeError:
                pass
        RECEIPT["exportedSessions"].append({"sessionID": session_id, "file": f"session-{index:02d}.stdout.txt", **result})

    RECEIPT["cardBinding"] = {"verified": False}
    try:
        root, = RECEIPT["rootSessionIDs"]
        RECEIPT["cardBinding"] = verify_card(exports[root], turn["createdIssue"])
    except (ValueError, TypeError, KeyError) as error:
        RECEIPT["cardBindingError"] = sanitized(str(error))

    final, _, final_log = command([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"], cwd=project, name="final-tests")
    RECEIPT["stages"]["finalTests"] = final
    final_tests = (project / "tests/test_debit.py").read_bytes()
    RECEIPT["testsSHA256After"] = hashlib.sha256(final_tests).hexdigest()
    RECEIPT["testsUnchanged"] = RECEIPT["testsSHA256Before"] == RECEIPT["testsSHA256After"]
    diff_result, diff, _ = command(["git", "diff", "proof-base", "--", "debit.py"], cwd=project, name="final-diff")
    write("change.diff", diff)
    immutable_result, test_diff, _ = command(["git", "diff", "proof-base", "--", "tests", "AGENTS.md", ".gitignore"], cwd=project, name="immutable-diff")
    write("immutable-inputs.diff", test_diff)
    status_result, status, _ = command(["git", "status", "--porcelain=v1", "--untracked-files=all"], cwd=project, name="final-status")
    write("fixture-status.txt", status)
    write("debit-after.py", (project / "debit.py").read_text())
    head_result, final_commit, _ = command(["git", "rev-parse", "HEAD"], cwd=project, name="final-head")
    tree_result, result_tree, _ = command(["git", "rev-parse", "HEAD^{tree}"], cwd=project, name="final-tree")
    paths_result, committed_paths, _ = command(["git", "diff", "--name-only", "proof-base", "HEAD", "--"], cwd=project, name="committed-paths")
    head_valid = head_result["exitCode"] == 0 and re.fullmatch(r"[0-9a-f]{40}", final_commit.strip()) is not None
    tree_valid = tree_result["exitCode"] == 0 and re.fullmatch(r"[0-9a-f]{40}", result_tree.strip()) is not None
    RECEIPT["fixtureFinalCommit"] = final_commit.strip() if head_valid else None
    RECEIPT["fixtureResultTree"] = result_tree.strip() if tree_valid else None
    RECEIPT["committedPaths"] = committed_paths.splitlines() if paths_result["exitCode"] == 0 else None
    committed, committed_diff, _ = command(["git", "diff", "--binary", "--no-ext-diff", "--no-textconv", "--no-renames",
                                            before.strip(), final_commit.strip(), "--"], cwd=project, name="committed-diff")
    write("committed-change.diff", committed_diff)
    RECEIPT["reviewBindingExpected"] = {
        "baseCommit": before.strip(), "headCommit": RECEIPT["fixtureFinalCommit"],
        "diffSHA256": hashlib.sha256(committed_diff.encode()).hexdigest() if committed["exitCode"] == 0 else None,
        "changedPaths": RECEIPT["committedPaths"],
    }
    lineage, parents, _ = command(["git", "rev-list", "--parents", "-n", "1", "HEAD"], cwd=project, name="head-parents")
    RECEIPT["singleCommit"] = lineage["exitCode"] == 0 and parents.split() == [final_commit.strip(), before.strip()]
    RECEIPT["reviewBinding"] = {"approved": False}
    if binding is not None:
        try:
            RECEIPT["reviewBinding"] = verify_review(binding, RECEIPT["reviewBindingExpected"], exports, MODEL_ID)
        except (ValueError, TypeError, KeyError) as error:
            RECEIPT["reviewBindingError"] = sanitized(str(error))
    RECEIPT["immutableInputsUnchanged"] = not test_diff.strip() if immutable_result["exitCode"] == 0 else None
    RECEIPT["fixtureClean"] = not status.strip() if status_result["exitCode"] == 0 else None
    RECEIPT["gitEvidenceAvailable"] = head_valid and tree_valid and all(
        result["exitCode"] == 0 for result in [diff_result, immutable_result, status_result, paths_result, committed])
    RECEIPT["transactionContract"] = "Idle caller connection; debit owns and closes its transaction; reuse is allowed."
    RECEIPT["reviewScope"] = "Native PR quick review; host card and exact commit binding require inspection."

    RECEIPT["status"] = "attempt-recorded-needs-evidence-review" if RECEIPT["gitEvidenceAvailable"] else "blocked-git-evidence"
    if turn["stopReason"] or turn["exitCode"] != 0 or turn["boardStages"] != 6 or turn["reviewCalls"] != 1:
        RECEIPT["status"] = "stopped-incomplete-native-attempt"
    elif not RECEIPT["cardBinding"]["verified"]:
        RECEIPT["status"] = "unverified-canonical-card"
    elif not RECEIPT["singleCommit"] or not RECEIPT["reviewBinding"]["approved"]:
        RECEIPT["status"] = "missing-or-unapproved-bound-review"
    RECEIPT["outcome"] = {
        "nativeTurnExitedZero": turn["exitCode"] == 0,
        "acceptanceTestsPassed": (final["exitCode"] == 0 and RECEIPT["testsUnchanged"]
                                  and re.search(r"Ran 7 tests .*\n\nOK\s*$", final_log) is not None),
        "independentReview": "Inspect native child transcripts; not inferred from the parent summary.",
        "humanAcceptance": "not requested or supplied",
    }
    checkpoint()


try:
    main()
except Exception as error:
    RECEIPT["status"] = "harness-error"
    RECEIPT["error"] = {"type": type(error).__name__, "message": sanitized(str(error))}
    checkpoint()
finally:
    # The unique DB/config/runtime directories identify only this proof's daemon.
    if RUNTIME:
        try:
            stopped, _, _ = command(RUNTIME["cli"] + ["service", "stop"], env=RUNTIME["env"], timeout=30, name="runtime-stop")
            RECEIPT["stages"]["runtimeStop"] = stopped
            RECEIPT["runtimeStopConfirmed"] = stopped["exitCode"] == 0
        except Exception as error:
            RECEIPT["runtimeStopConfirmed"] = False
            RECEIPT["runtimeCleanupError"] = {"type": type(error).__name__, "message": sanitized(str(error))}
        checkpoint()
    # Only these explicit evidence files are uploaded. No DB, state, config directory or raw HTTP recording.
    hashes = {file.name: hashlib.sha256(file.read_bytes()).hexdigest()
              for file in sorted(OUT.iterdir()) if file.is_file()}
    write("sha256.json", hashes)
    unsafe = any(KEY and KEY in file.read_text() for file in OUT.iterdir() if file.is_file())
    if unsafe:
        for file in OUT.iterdir():
            if file.is_file():
                file.unlink()
        write("receipt.json", {"taskID": TASK_ID, "status": "blocked-secret-scan", "providerCalls": "unknown"})
        raise RuntimeError("Evidence withheld after exact-key scan")
    print(json.dumps({"taskID": TASK_ID, "status": RECEIPT["status"], "evidenceFiles": len(hashes)}))

    if (RECEIPT["status"] != "attempt-recorded-needs-evidence-review"
            or RECEIPT.get("runtimeStopConfirmed") is not True
            or not RECEIPT["outcome"]["acceptanceTestsPassed"]
            or RECEIPT["committedPaths"] != ["debit.py"] or not RECEIPT["singleCommit"]
            or not RECEIPT["cardBinding"]["verified"] or not RECEIPT["reviewBinding"]["approved"]
            or not RECEIPT["immutableInputsUnchanged"] or not RECEIPT["fixtureClean"]):
        sys.exit(1)
