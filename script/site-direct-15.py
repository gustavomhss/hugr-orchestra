# MIT (LICENSE), script/site-direct-06.py at c81ac3ad75f69c2b3dbae179cb391799d363b310.
# Bind the direct control to registration 15 and its two isolated CI refs.
# Retain exact inputs and committed diff for blind review.
"""One direct agent on the public frozen debit task. No Orchestra process or SDK."""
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
import urllib.error
import urllib.request


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site-task-evidence"
MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free"
INITIAL = "97bb60fe4e29d9d987b76c1cba2961b1abb7415b93a2e4a7db37e8d10c817a75"
TESTS = "2e19daece59a788703ed9ecc558b2cc724bfc373db380685752a398344363629"
LIMIT = 68
PUBLIC = {"PATH": "/usr/bin:/bin", "HOME": "/nonexistent", "LANG": "C.UTF-8", "GIT_CONFIG_NOSYSTEM": "1"}
LIVE = os.environ["GITHUB_REF"] == "refs/heads/codex/direct-fifteen-live2"
KEY = os.environ.pop("OPENROUTER_API_KEY", "")
START = time.monotonic()
RECEIPT = {
    "task": "debit-direct-15", "source": os.environ["GITHUB_SHA"], "run": os.environ["GITHUB_RUN_ID"],
    "registration": "e1af1212169261e56e792abc0bdd137907cbb7c1fd115217aa29d50265304c49",
    "model": MODEL, "live": LIVE, "status": "preparing", "steps": [], "calls": 0,
    "humanAcceptance": None, "paidFallback": False, "limits": [LIMIT, 4096, 480],
}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def save(name, data):
    if not isinstance(data, bytes):
        data = (json.dumps(data, indent=2) + "\n").encode()
    if KEY and KEY.encode() in data:
        raise ValueError("evidence withheld")
    (OUT / name).write_bytes(data)


def git(path, *args):
    return subprocess.run(["git", *args], cwd=path, env=PUBLIC, capture_output=True, check=True,
                          timeout=15).stdout


def check(path):
    # Model output is data for the host. Execute only inside a fresh networkless,
    # read-only fixture. No host checkout, credentials or .git directory mounted.
    tests = path / "tests/test_debit.py"
    if digest(tests.read_bytes()) != TESTS:
        raise ValueError("suite changed")
    run = subprocess.run([
        "/usr/bin/bwrap", "--unshare-all", "--new-session", "--die-with-parent",
        "--ro-bind", "/usr", "/usr", "--symlink", "usr/lib", "/lib",
        "--symlink", "usr/lib64", "/lib64", "--symlink", "usr/bin", "/bin",
        "--dev", "/dev", "--proc", "/proc", "--tmpfs", "/tmp",
        "--ro-bind", str(tests), "/work/tests/test_debit.py",
        "--ro-bind", str(path / "debit.py"), "/work/debit.py", "--chdir", "/work",
        "/usr/bin/python3", "-B", "-m", "unittest", "discover", "-s", "tests", "-v",
    ], env=PUBLIC, capture_output=True, timeout=25, text=True)
    log = run.stderr + run.stdout
    return run.returncode, log


def tool(name, description, properties):
    return {"type": "function", "function": {"name": name, "description": description,
            "parameters": {"type": "object", "properties": properties,
                           "required": list(properties), "additionalProperties": False}}}


TOOLS = [
    tool("read_file", "Read a task file.", {"path": {"type": "string",
         "enum": ["debit.py", "tests/test_debit.py", "AGENTS.md"]}}),
    tool("write_debit", "Replace debit.py with the complete Python source file, without Markdown.",
         {"source": {"type": "string"}}),
    tool("run_tests", "Run python -m unittest discover -s tests -v against the working copy.", {}),
]


def agent(path):
    prompt = """You are the sole coding agent for an isolated SQLite task. Read AGENTS.md, debit.py
and tests/test_debit.py. Reproduce the ledger-failure regression with run_tests, implement the
fix in debit.py only with write_debit, then use run_tests to verify and report the actual result.
The connection is initially outside a transaction and debit owns its transaction. Success commits
both writes. Failure rolls back and closes the writer transaction. A later commit or next debit
on the same connection must not persist a partial earlier debit. Preserve invalid-amount and
insufficient-funds behavior. Use the Python standard library only. Use the available tools to
make the change. A final answer alone does not edit the file. No commits, external tools or
network access. Stop on a refused tool or failed post-change checks. Reply in English."""
    save("assignment.txt", prompt.encode())
    messages = [{"role": "user", "content": prompt}]
    for number in range(LIMIT):
        request = urllib.request.Request("https://openrouter.ai/api/v1/chat/completions",
            data=json.dumps({"model": MODEL, "max_tokens": 4096, "messages": messages,
                             "tools": TOOLS, "tool_choice": "auto"}).encode(),
            headers={"Authorization": "Bearer " + KEY, "Content-Type": "application/json"})
        RECEIPT["calls"] += 1
        with urllib.request.urlopen(request, timeout=120) as response:
            data = json.load(response)
        if data.get("error") or data.get("model") not in (MODEL, MODEL.removesuffix(":free")):
            raise ValueError("provider response or identity")
        choice = data["choices"][0]
        turn = {"step": number + 1, "id": data.get("id"), "model": data["model"],
                "usage": data.get("usage"), "finish": choice["finish_reason"], "tools": []}
        RECEIPT["steps"].append(turn)
        message = choice["message"]
        messages.append(message)
        calls = message.get("tool_calls") or []
        if not calls:
            if choice["finish_reason"] != "stop":
                raise ValueError("incomplete response")
            return
        for call in calls:
            name = call["function"]["name"]
            args = json.loads(call["function"]["arguments"])
            entry = {"tool": name}
            turn["tools"].append(entry)
            if name == "read_file" and set(args) == {"path"} and args["path"] in (
                    "debit.py", "tests/test_debit.py", "AGENTS.md"):
                entry["path"] = args["path"]
                text = (path / args["path"]).read_text()
            elif name == "write_debit" and set(args) == {"source"} and isinstance(args["source"], str):
                source = args["source"].encode()
                if not source or len(source) > 65536:
                    raise ValueError("source size")
                (path / "debit.py").write_bytes(source)
                entry["sha256"] = digest(source)
                text = "debit.py written"
            elif name == "run_tests" and args == {}:
                code, text = check(path)
                entry["exit"] = code
                entry["sha256"] = digest((path / "debit.py").read_bytes())
                if code and entry["sha256"] != INITIAL:
                    raise ValueError("post-change checks failed")
            else:
                raise ValueError("invalid tool request")
            messages.append({"role": "tool", "tool_call_id": call["id"], "content": text[:12000]})
        save("direct.json", RECEIPT)
    raise TimeoutError("step budget")


def expire(signum, frame):
    raise TimeoutError("wall budget")


def main(path):
    fixture = runpy.run_path(str(ROOT / "script/site-debit-fixture.py"))
    controls = json.loads((OUT / "fixture-qualification.json").read_text())
    initial = fixture["INITIAL"].encode()
    tests = fixture["TESTS"].encode()
    if (not controls["passed"] or digest(initial) != INITIAL or digest(tests) != TESTS
            or controls["testsSHA256"] != TESTS or controls["providerCalls"] != 0):
        raise ValueError("fixture mismatch")
    instructions = fixture["INSTRUCTIONS"].split("Only the backend seat")[0] + (
        "Only change debit.py. Tests and instructions are immutable. Use the Python standard library. "
        "Do not install dependencies, access the network or publish. Use run_tests for verification.\n")
    (path / "debit.py").write_bytes(initial)
    (path / "tests").mkdir()
    (path / "tests/test_debit.py").write_bytes(tests)
    (path / "AGENTS.md").write_text(instructions)
    save("instructions.txt", instructions.encode())
    git(path, "init", "-b", "main")
    git(path, "config", "user.name", "CI fixture")
    git(path, "config", "user.email", "fixture@localhost")
    git(path, "add", "--", "debit.py", "tests/test_debit.py", "AGENTS.md")
    git(path, "commit", "-m", "test: seed debit regression")
    RECEIPT["base"] = git(path, "rev-parse", "HEAD").decode().strip()
    code, log = check(path)
    save("baseline.txt", log.encode())
    failures = sorted(re.findall(r"^FAIL: (test_[a-z_]+) ", log, re.MULTILINE))
    if code != 1 or "Ran 7 tests " not in log or failures != controls["controls"][0]["expectedFailures"]:
        raise ValueError("baseline mismatch")
    if not LIVE:
        if KEY:
            raise ValueError("unexpected credential")
        RECEIPT["status"] = "qualified"
        return
    if not KEY or os.environ.get("GITHUB_RUN_ATTEMPT") != "1" or os.environ.get("GITHUB_EVENT_NAME") != "push":
        raise ValueError("launch conditions")
    started = time.monotonic()
    signal.signal(signal.SIGALRM, expire)
    signal.alarm(480)
    try:
        agent(path)
        RECEIPT["status"] = "returned"
    finally:
        signal.alarm(0)
        RECEIPT["turnSeconds"] = round(time.monotonic() - started, 3)
        source = (path / "debit.py").read_bytes()
        save("debit-after.py", source)
        save("change.diff", git(path, "diff", "HEAD", "--", "debit.py"))
        code, log = check(path)
        save("final-tests.txt", log.encode())
        RECEIPT["testsPassed"] = code == 0 and bool(re.search(r"Ran 7 tests .*\n\nOK\s*$", log))
        RECEIPT["changed"] = source != initial
        RECEIPT["sourceDigest"] = digest(source)
    if not RECEIPT["testsPassed"] or not RECEIPT["changed"]:
        raise ValueError("no qualifying patch")
    git(path, "add", "--", "debit.py")
    git(path, "commit", "-m", "fix: make debit atomic")
    RECEIPT["head"] = git(path, "rev-parse", "HEAD").decode().strip()
    if git(path, "show", "HEAD:debit.py") != source or git(path, "status", "--porcelain"):
        raise ValueError("commit identity")
    if git(path, "diff", "--name-only", RECEIPT["base"], "HEAD") != b"debit.py\n":
        raise ValueError("unexpected commit scope")
    save("committed-change.diff", git(path, "diff", RECEIPT["base"], "HEAD", "--", "debit.py"))
    save("debit-before.py", initial)
    save("test_debit.py", tests)
    RECEIPT["status"] = "awaiting-review"


try:
    with tempfile.TemporaryDirectory() as directory:
        main(Path(directory))
except Exception as error:
    RECEIPT["status"] = "stopped"
    RECEIPT["error"] = type(error).__name__
    if isinstance(error, urllib.error.HTTPError):
        RECEIPT["httpStatus"] = error.code
        delay = error.headers.get("Retry-After", "") if error.headers else ""
        if re.fullmatch(r"[0-9]{1,10}", delay):
            RECEIPT["retryAfterSeconds"] = int(delay)
    elif isinstance(error, (ValueError, TimeoutError)) and type(error) in (ValueError, TimeoutError):
        RECEIPT["reason"] = str(error)[:128]
finally:
    RECEIPT["elapsedSeconds"] = round(time.monotonic() - START, 3)
    save("direct.json", RECEIPT)
    save("sha256.json", {p.name: digest(p.read_bytes()) for p in OUT.iterdir() if p.is_file()})
    print("CI receipt recorded")
    if RECEIPT["status"] not in ("qualified", "awaiting-review"):
        sys.exit(1)
