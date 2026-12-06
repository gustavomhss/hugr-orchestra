"""One finite native Orchestra task; every output is observed, including blocked runs."""
import hashlib
import json
import os
from pathlib import Path
import re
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
TASK_ID = "hugr-site-debit-02"
KEY = os.environ.get("OPENROUTER_API_KEY", "")
FIXTURE_ENV = {"PATH": os.environ["PATH"], "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8", "PYTHONDONTWRITEBYTECODE": "1"}
START = time.time()
RECEIPT = {
    "schemaVersion": 1,
    "taskID": TASK_ID,
    "kind": "native-headless-attempt",
    "status": "prepared",
    "runtimeSource": None,
    "launcherSource": os.environ.get("GITHUB_SHA"),
    "runtimeBase": "f304b55e13bb44b79217986ac679260420769e91",
    "runID": os.environ.get("GITHUB_RUN_ID"),
    "runAttempt": os.environ.get("GITHUB_RUN_ATTEMPT"),
    "requestedModel": MODEL,
    "priorAttemptRunID": "47683944611",
    "modelSelection": {"catalogURL": "https://openrouter.ai/nvidia/nemotron-3-ultra-550b-a55b%3Afree",
                       "paidFallback": False},
    "limits": {"liveWallSeconds": 480, "generationMaxTokens": 2048,
               "providerSteps": {"maestro": 12, "backend": 12, "lucy": 8, "archie": 6}},
    "stages": {},
    "interventions": ["The initial SQLite defect is deliberately seeded and the tests are frozen.",
                      "The harness starts one native Maestro prompt and retains its actual outcome.",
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
    if expected_source and expected_source != source_sha:
        RECEIPT["status"] = "blocked-capture-source-mismatch"
        checkpoint()
        return
    RECEIPT["stages"]["credentialPreflight"] = {"present": bool(KEY)}
    checkpoint()
    if os.environ.get("PROOF_EXECUTION_AUTHORIZED") != "true":
        RECEIPT["status"] = "prepared-unarmed"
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
    initial = '''def debit(connection, account_id, amount, note):
    if amount <= 0:
        raise ValueError("amount must be positive")
    row = connection.execute("SELECT balance FROM accounts WHERE id = ?", (account_id,)).fetchone()
    if row is None or row[0] < amount:
        raise ValueError("insufficient funds")
    balance = row[0] - amount
    connection.execute("UPDATE accounts SET balance = ? WHERE id = ?", (balance, account_id))
    connection.commit()
    connection.execute("INSERT INTO ledger(account_id, amount, note) VALUES (?, ?, ?)", (account_id, amount, note))
    connection.commit()
    return balance
'''
    tests = '''import sqlite3
import tempfile
from pathlib import Path
import unittest
from debit import debit


class DebitTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="debit-test-")
        self.path = Path(self.directory.name) / "debit.sqlite"
        self.db = sqlite3.connect(self.path)
        self.db.executescript("""
          CREATE TABLE accounts(id INTEGER PRIMARY KEY, balance INTEGER NOT NULL CHECK(balance >= 0));
          CREATE TABLE ledger(id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL,
            amount INTEGER NOT NULL CHECK(amount > 0), note TEXT NOT NULL CHECK(note != 'force-ledger-failure'));
          INSERT INTO accounts VALUES (1, 1000);
        """)

    def tearDown(self):
        self.db.close()
        self.directory.cleanup()

    def observed(self):
        observer = sqlite3.connect(self.path)
        try:
            balance = observer.execute("SELECT balance FROM accounts WHERE id=1").fetchone()[0]
            ledger = observer.execute("SELECT account_id, amount, note FROM ledger ORDER BY id").fetchall()
            return balance, ledger
        finally:
            observer.close()

    def test_success_records_both_writes(self):
        self.assertEqual(debit(self.db, 1, 200, "purchase"), 800)
        self.assertEqual(self.observed(), (800, [(1, 200, "purchase")]))

    def test_ledger_failure_rolls_back_balance(self):
        with self.assertRaises(sqlite3.IntegrityError):
            debit(self.db, 1, 200, "force-ledger-failure")
        self.assertEqual(self.observed(), (1000, []))

    def test_insufficient_funds_changes_nothing(self):
        with self.assertRaisesRegex(ValueError, "insufficient funds"):
            debit(self.db, 1, 1200, "purchase")
        self.assertEqual(self.observed(), (1000, []))


if __name__ == "__main__":
    unittest.main()
'''
    (project / "debit.py").write_text(initial)
    (project / "tests/test_debit.py").write_text(tests)
    (project / ".gitignore").write_text("__pycache__/\n")
    (project / "AGENTS.md").write_text("# Isolated demonstration fixture\n\nChange only debit.py. Tests are immutable acceptance inputs. Use Python's standard library. Do not install dependencies, access the network, inspect environment variables, publish, or touch files outside this repository. Run python -m unittest discover -s tests -v. Preserve the real failure and report actual evidence.\n")
    for args in (["git", "init", "-b", "main"], ["git", "config", "user.name", "HuGR proof fixture"],
                 ["git", "config", "user.email", "proof@localhost"], ["git", "add", "."],
                 ["git", "commit", "-m", "test: seed atomic debit regression"]):
        result, _, _ = command(args, cwd=project)
        if result["exitCode"] != 0:
            raise RuntimeError("Could not initialize isolated fixture")
    _, before, _ = command(["git", "rev-parse", "HEAD"], cwd=project)
    RECEIPT["fixtureInitialCommit"] = before.strip()
    RECEIPT["testsSHA256Before"] = hashlib.sha256(tests.encode()).hexdigest()
    write("debit-before.py", initial)
    write("test_debit.py", tests)
    baseline, _, _ = command([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"], cwd=project, name="baseline")
    RECEIPT["stages"]["baseline"] = baseline
    if baseline["exitCode"] == 0:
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
        "agents": {seat: {"model": MODEL, "engine": "orchestra", "steps": steps}
                   for seat, steps in RECEIPT["limits"]["providerSteps"].items()},
        "providers": {"openrouter": {"models": {MODEL_ID: {
            "api": {"id": MODEL_ID, "type": "aisdk", "package": "@openrouter/ai-sdk-provider",
                    "settings": {"generation": {"maxTokens": 2048}}}}}}},
        "permissions": [{"action": "bash", "resource": "*", "effect": "deny"},
                        {"action": "bash", "resource": "python -m unittest discover -s tests -v", "effect": "allow"},
                        {"action": "bash", "resource": "python3 -m unittest discover -s tests -v", "effect": "allow"},
                        {"action": "bash", "resource": "git status --short", "effect": "allow"},
                        {"action": "bash", "resource": "git diff", "effect": "allow"},
                        {"action": "bash", "resource": "git diff -- debit.py", "effect": "allow"},
                        {"action": "external_directory", "resource": "*", "effect": "deny"},
                        {"action": "webfetch", "resource": "*", "effect": "deny"},
                        {"action": "websearch", "resource": "*", "effect": "deny"}],
    }
    (Path(env["ORCHESTRA_CONFIG_DIR"]) / "orchestra.json").write_text(json.dumps(config))
    write("configuration.json", {**config, "trusted_projects": ["<isolated fixture repository>"]})
    cli = ["bun", "run", str(ROOT / "apps/cli/src/index.ts")]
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

    prompt = f'''Task {TASK_ID}: Fix the deliberately seeded atomic-debit bug in this disposable Python/SQLite repository.
The existing tests define the task. First reproduce the ledger-failure regression. A debit must update the balance and append its ledger row atomically: if the ledger rejects the write, the original balance and empty ledger must remain. Successful debit and insufficient-funds behavior must remain intact.
You are authorized to read this repository, change only debit.py and run python -m unittest discover -s tests -v. The tests and AGENTS.md are immutable. No dependencies, network, environment inspection, commits, publishing or access outside this fixture are authorized.
Keep this normal task small. Delegate one implementation task to the native backend seat, then request one independent native Lucy review of the exact result using the supported task/review path. If a planner is necessary, use at most one brief planning task. Do not invent a published workflow, a governance approval, a passing check or human acceptance. If a native owner-only permission is required, stop and name it.
Retain the actual failure, change, checks and review. Report the files changed, commands and observed results, independent review disposition and remaining limitations. This is one finite attempt; do not repeat failed provider requests as a new attempt. Stop once the bounded task is complete or blocked. Reply in English.'''
    write("request.txt", prompt)
    RECEIPT["status"] = "running"
    RECEIPT["liveStartedUTC"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    checkpoint()
    turn, stdout, _ = command(cli + ["run", "--agent", "maestro", "--model", MODEL, "--dir", str(project),
                                     "--format", "json", "--auto", "--title", TASK_ID, prompt],
                             cwd=project, env=env, timeout=480, name="native-turn")
    RECEIPT["stages"]["nativeTurn"] = turn
    RECEIPT["liveEndedUTC"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    if turn["timedOut"]:
        stopped, _, _ = command(cli + ["service", "stop"], env=env, timeout=30, name="timeout-stop")
        RECEIPT["stages"]["timeoutStop"] = stopped
        if stopped["exitCode"] != 0:
            RECEIPT["status"] = "blocked-timeout-stop-unconfirmed"
            checkpoint()
            return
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
    RECEIPT["exportedSessions"] = []
    for index, session_id in enumerate(sorted(session_ids)):
        result, text, _ = command(cli + ["export", session_id], env=env, timeout=45, name=f"session-{index:02d}")
        RECEIPT["exportedSessions"].append({"sessionID": session_id, "file": f"session-{index:02d}.stdout.txt", **result})

    final, _, _ = command([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-v"], cwd=project, name="final-tests")
    RECEIPT["stages"]["finalTests"] = final
    final_tests = (project / "tests/test_debit.py").read_bytes()
    RECEIPT["testsSHA256After"] = hashlib.sha256(final_tests).hexdigest()
    RECEIPT["testsUnchanged"] = RECEIPT["testsSHA256Before"] == RECEIPT["testsSHA256After"]
    _, diff, _ = command(["git", "diff", "--", "debit.py"], cwd=project)
    write("change.diff", diff)
    _, test_diff, _ = command(["git", "diff", "--", "tests", "AGENTS.md"], cwd=project)
    write("immutable-inputs.diff", test_diff)
    _, status, _ = command(["git", "status", "--porcelain=v1", "--untracked-files=all"], cwd=project)
    write("fixture-status.txt", status)
    write("debit-after.py", (project / "debit.py").read_text())
    RECEIPT["status"] = "attempt-recorded-needs-evidence-review"
    RECEIPT["outcome"] = {
        "nativeTurnExitedZero": turn["exitCode"] == 0,
        "acceptanceTestsPassed": final["exitCode"] == 0,
        "independentReview": "Inspect native child transcripts; not inferred from the parent summary.",
        "humanAcceptance": "not requested or supplied",
    }
    # Stop only the fresh process launched for this isolated proof. No owner installation is addressed.
    stopped, _, _ = command(cli + ["service", "stop"], env=env, timeout=30, name="runtime-stop")
    RECEIPT["stages"]["runtimeStop"] = stopped
    checkpoint()


try:
    main()
except Exception as error:
    RECEIPT["status"] = "harness-error"
    RECEIPT["error"] = {"type": type(error).__name__, "message": sanitized(str(error))}
    checkpoint()
finally:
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
