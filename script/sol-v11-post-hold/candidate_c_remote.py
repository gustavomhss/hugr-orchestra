"""Remote operation body, transported over framed stdin; never run at preparation."""
import base64
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

DIAGNOSTIC_PATH = "docs/handoffs/sol-native-review/verify-candidate-diagnostic.sh"
DIAGNOSTIC_SHA256 = "e59952a97fc550881ef662ac1661057abaf180c1e7297f0cd0bd0b240a2f7e0a"
FROZEN_TEST = "packages/tui/test/util/error.test.ts"
FROZEN_BLOB = "d5acaeaed47de9a5500bd62c9887c506f7180ba8"
FROZEN_SHA256 = "fb2ca976ab3d85590ed1307ddc24744c85e759b6939cae8b3322f7ea279e509d"
PLAN_DIGEST = "ee6907dbc7a64d4562443c5d571571a395ecf24fe58cb647cde121d2a40f8699"
REVIEW_BASE = "a20cdb9e3cdb60c1dba51cd525b1666c59d27a07"
FILES = ("packages/tui/src/util/error.ts", "packages/tui/src/util/record.ts", FROZEN_TEST)
OFFICIAL_COMMAND = ["bun", "run", "test:ci", "tui", "test/util/error.test.ts", "--os", "linux", "--runner", "bun"]
GATES = [
    ("repo:bun run lint", ["bun", "run", "lint", "packages/tui", "packages/session-ui"]),
    ("repo:bun run typecheck", ["bun", "turbo", "typecheck", "--concurrency=1"]),
]


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def git(directory, *arguments):
    return subprocess.check_output(
        ["git", "--no-optional-locks", "--no-replace-objects", "-C", str(directory), *arguments],
        env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"})


def regular(path):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, "C evidence path is not canonical")
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, "rb") as source:
        info = os.fstat(source.fileno())
        need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.getuid(),
             "C evidence must be an owner regular single-link file")
        raw = source.read()
    return raw


def file_record(path):
    raw = regular(path)
    return {"path": str(path), "bytes": len(raw), "sha256": digest(raw)}


def save_new(path, value, *, raw=False):
    data = value if raw else encoded(value)
    if path.exists():
        need(regular(path) == data, "Refusing a different C evidence overwrite: " + path.name)
        return
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as target:
        target.write(data)
        target.flush()
        os.fsync(target.fileno())


def github(repository, endpoint):
    response = subprocess.run(["gh", "api", "repos/" + repository + "/" + endpoint],
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    need(response.returncode == 0, "Official Actions read failed: " + endpoint)
    return response.stdout


def github_json(repository, endpoint):
    return json.loads(github(repository, endpoint))


def restore_public_actions_environment():
    # An sshd shell does not inherit the runner process environment. Establish
    # public values from the protected bootstrap job pin and the actual API job;
    # never turn an arbitrary Linux machine into claimed hosted evidence.
    need(os.uname().sysname == "Linux" and
         regular(Path(config["hostRoot"]) / "operator/actions-job-id").decode().strip() == str(host["jobID"]),
         "Actual Linux/bootstrap job identity is absent")
    account = json.loads(subprocess.check_output(["gh", "api", "user"]))
    need(account.get("login") == "gustavomhss" and account.get("type") == "User",
         "Uploader requires the existing owner user credential, never GITHUB_TOKEN")
    job = github_json(repository, "actions/jobs/" + str(host["jobID"]))
    selected = [item for item in all_jobs(host["runID"], host["attempt"]) if item["id"] == host["jobID"]]
    need(len(selected) == 1 and job["run_id"] == host["runID"] and job["status"] == "in_progress" and
         job.get("runner_name") and job.get("runner_group_name") == "GitHub Actions",
         "Current job is not the actual active official hosted Actions job")
    os.environ.update(GITHUB_ACTIONS="true", RUNNER_OS="Linux", CI="true",
                      GITHUB_RUN_ID=str(host["runID"]), GITHUB_RUN_ATTEMPT=str(host["attempt"]),
                      GITHUB_JOB=job["name"], GITHUB_REPOSITORY=repository,
                      RUNNER_TEMP=str(Path(config["hostRoot"]).parent))
    return {"source": "protected bootstrap job ID and actual Actions API, not inherited sshd environment",
            "runID": host["runID"], "jobID": job["id"], "attempt": host["attempt"],
            "jobName": job["name"], "runnerName": job["runner_name"], "runnerGroupName": job["runner_group_name"],
            "ownerLogin": account["login"], "ownerType": account["type"]}


def protected_snapshot():
    index_path = Path(git(canonical, "rev-parse", "--git-path", "index").decode().strip())
    if not index_path.is_absolute():
        index_path = canonical / index_path
    return {
        "head": git(canonical, "rev-parse", "--verify", "HEAD^{commit}").decode().strip(),
        "indexPath": str(index_path.resolve(strict=True)),
        "indexSHA256": digest(regular(index_path.resolve(strict=True))),
        "refsSHA256": digest(git(canonical, "show-ref", "--head")),
    }


def refresh():
    # The shared reader observes real native events and the actual Relay view.
    # It never derives a current view from hold.expected.
    current_observation = held_candidate_readback()
    need(protected_snapshot() == canonical_before, "Canonical HEAD, index bytes or refs changed during C custody")
    need(current_observation["hold"] == held["hold"], "Current held target changed")
    return current_observation


def bound(value):
    need(value.get("heldObservationSHA256") == held_sha and value.get("holdEventID") == hold["id"] and
         value.get("holdChallenge") == challenge and value.get("resultTree") == tree and
         value.get("baseSHA") == plan_head and value.get("worktree") == str(canonical),
         "Candidate evidence belongs to a different hold, tree, base or observation")
    need(value.get("host") == host, "Candidate evidence belongs to another native host")
    return value


def identity():
    return {"host": host, "sessionID": payload["sessionID"], "projectID": payload["projectID"],
            "holdEventID": hold["id"], "holdChallenge": challenge,
            "validationRecordID": hold["data"]["target"]["validationRecordID"],
            "resultTree": tree, "worktree": str(canonical), "baseSHA": plan_head,
            "heldObservationSHA256": held_sha}


def plan_oracle():
    capture = capture_current(config, {"worktree": str(canonical), "baseSHA": REVIEW_BASE, "headSHA": plan_head})
    need(capture["digest"] == PLAN_DIGEST, "Independent signed plan oracle changed")
    receipt = capture["receipt"]
    cases = receipt.get("expectedPackageCases")
    need(isinstance(cases, list) and len(cases) == 5 and
         all(item.get("file") == FROZEN_TEST and isinstance(item.get("name"), str) for item in cases) and
         len({(item["file"], item["name"]) for item in cases}) == 5,
         "Five independent plan-oracle cases are unavailable")
    need(receipt["head"] == plan_head and receipt["tree"] ==
         git(canonical, "rev-parse", "--verify", plan_head + "^{tree}").decode().strip(),
         "Independent plan tree differs")
    return capture


def assert_no_candidate():
    need(not (Path(config["receiptDirectory"]) / (tree + ".json")).exists(),
         "Candidate receipt already exists; reconcile instead of overwriting or rerunning C")


def command_log(argv, cwd, output, *, owner_auth=False):
    child_env = {**os.environ, "GIT_OPTIONAL_LOCKS": "0"}
    if not owner_auth:
        child_env.pop("GH_TOKEN", None)
        child_env.pop("GITHUB_TOKEN", None)
    with output.open("xb") as stream:
        process = subprocess.run(argv, cwd=cwd, stdout=stream, stderr=subprocess.STDOUT,
                                 env=child_env)
        stream.flush()
        os.fsync(stream.fileno())
    return {"argv": argv, "cwd": str(cwd), "returnCode": process.returncode, "log": file_record(output)}


def attestation_readback():
    value = bound(json.loads(regular(evidence_dir / "candidate-diagnostic-attestation.json")))
    need(value.get("status") == "PASS" and value.get("diagnostic", {}).get("returnCode") == 0,
         "Actual candidate diagnostic has not passed")
    directory = Path(value["checkout"])
    need(directory.resolve(strict=True) == directory and not directory.is_relative_to(canonical),
         "Diagnostic checkout is not canonical and separate")
    need(git(directory, "rev-parse", "HEAD^{commit}").decode().strip() == value["commit"],
         "Diagnostic commit changed")
    need(git(directory, "rev-parse", "HEAD^{tree}").decode().strip() == tree and
         git(directory, "rev-list", "--parents", "-n", "1", "HEAD").decode().strip() == value["commit"] + " " + plan_head,
         "Diagnostic parent/tree changed")
    need(not git(directory, "status", "--porcelain=v1", "--untracked-files=all"), "Diagnostic checkout became dirty")
    for name in FILES:
        raw = regular(directory / name)
        expected = git(canonical, "show", tree + ":" + name)
        need(raw == expected, "Diagnostic raw bytes differ from held tree: " + name)
    need(file_record(value["diagnostic"]["log"]["path"]) == value["diagnostic"]["log"], "Diagnostic log changed")
    return value


def attest():
    assert_no_candidate()
    attempt = evidence_dir / "candidate-diagnostic-attempt.json"
    need(not attempt.exists(), "A diagnostic attempt is already retained; reconcile it before any further action")
    script = Path(config["hostRoot"]) / "runtime" / DIAGNOSTIC_PATH
    raw = regular(script)
    need(digest(raw) == DIAGNOSTIC_SHA256 and
         raw == git(Path(config["hostRoot"]) / "runtime", "show", config["runtimeRevision"] + ":" + DIAGNOSTIC_PATH),
         "Qualified diagnostic source differs")
    frozen = git(canonical, "show", tree + ":" + FROZEN_TEST)
    need(digest(frozen) == FROZEN_SHA256 and len(frozen) == 1995 and frozen.endswith(b"\n") and
         git(canonical, "rev-parse", tree + ":" + FROZEN_TEST).decode().strip() == FROZEN_BLOB,
         "Frozen five-case test changed")
    save_new(attempt, {**identity(), "startedAt": observed_at(), "diagnosticSHA256": digest(raw)})
    checkout = Path(tempfile.mkdtemp(prefix="sol-candidate-diagnostic.", dir=os.environ["RUNNER_TEMP"]))
    commit = git(canonical, "-c", "user.name=SOL qualification operator",
                 "-c", "user.email=sol-qualification@example.invalid", "-c", "commit.gpgSign=false",
                 "commit-tree", tree, "-p", plan_head, "-m", "SOL held-tree diagnostic attestation").decode().strip()
    creation = command_log(["git", "--no-optional-locks", "--no-replace-objects", "-C", str(canonical),
                            "worktree", "add", "--detach", str(checkout), commit], canonical,
                           evidence_dir / "candidate-diagnostic-checkout.log")
    need(creation["returnCode"] == 0, "Diagnostic detached worktree creation failed; attempt retained")
    need(git(checkout, "rev-parse", "HEAD^{commit}").decode().strip() == commit and
         git(checkout, "rev-parse", "HEAD^{tree}").decode().strip() == tree and
         git(checkout, "rev-list", "--parents", "-n", "1", "HEAD").decode().strip() == commit + " " + plan_head,
         "Diagnostic attestation identity differs")
    install = command_log(["bun", "install", "--frozen-lockfile", "--no-progress"], checkout,
                          evidence_dir / "candidate-diagnostic-install.log")
    need(install["returnCode"] == 0 and not git(checkout, "status", "--porcelain=v1", "--untracked-files=all"),
         "Diagnostic dependency install failed or changed the checkout; attempt retained")
    blobs = []
    for name in FILES:
        raw = regular(checkout / name)
        blob = git(checkout, "hash-object", "--no-filters", "--", name).decode().strip()
        need(blob == git(canonical, "rev-parse", "--verify", tree + ":" + name).decode().strip() and
             raw == git(canonical, "show", tree + ":" + name), "Diagnostic raw file parity differs")
        blobs.append({"path": name, "blob": blob, "sha256": digest(raw)})
    refresh()
    diagnostic = command_log(["bash", str(script), "candidate", commit, tree], checkout,
                             evidence_dir / "candidate-diagnostic.log")
    clean = not git(checkout, "status", "--porcelain=v1", "--untracked-files=all")
    refresh()
    value = {"schema": "sol-candidate-diagnostic-attestation-v1", **identity(), "checkout": str(checkout),
             "commit": commit, "parent": plan_head, "tree": tree, "files": blobs,
             "diagnosticSHA256": DIAGNOSTIC_SHA256, "checkoutCreation": creation, "install": install,
             "actionsEnvironment": actions_environment,
             "diagnostic": diagnostic, "cleanAfter": clean, "completedAt": observed_at(),
             "status": "PASS" if diagnostic["returnCode"] == 0 and clean else "FAIL",
             "nativeEventsCreated": False}
    save_new(evidence_dir / "candidate-diagnostic-attestation.json", value)
    need(value["status"] == "PASS", "Actual candidate diagnostic failed; evidence retained, no C signed")
    return value


def hosted_gates():
    assert_no_candidate()
    attestation = attestation_readback()
    attempt_file = evidence_dir / "candidate-hosted-gates-attempt.json"
    need(not attempt_file.exists(), "Hosted gate attempt already exists; reconcile retained results")
    job = github_json(repository, "actions/jobs/" + str(host["jobID"]))
    need(job["run_id"] == host["runID"] and any(item["id"] == job["id"] for item in all_jobs(host["runID"], host["attempt"])),
         "Hosted gates job tuple differs")
    run = github_json(repository, "actions/runs/" + str(host["runID"]) + "/attempts/" + str(host["attempt"]))
    save_new(attempt_file, {**identity(), "startedAt": observed_at(), "attestationCommit": attestation["commit"]})
    checks = []
    for gate_id, argv in GATES:
        refresh()
        attestation_readback()
        result = command_log(argv, Path(attestation["checkout"]),
                             evidence_dir / ("candidate-" + ("lint" if "lint" in gate_id else "typecheck") + ".log"))
        result.update({"id": gate_id, "invocation": " ".join(argv), "workflow": run["path"],
                       "snapshot": attestation["commit"], "run": host["runID"], "job": host["jobID"],
                       "attempt": host["attempt"], "status": "pass" if result["returnCode"] == 0 else "fail"})
        checks.append(result)
        save_new(evidence_dir / ("candidate-" + ("lint" if "lint" in gate_id else "typecheck") + "-readback.json"),
                 {**identity(), **result, "observedAt": observed_at()})
        refresh()
        attestation_readback()
        if result["returnCode"]:
            break
    value = {"schema": "sol-candidate-hosted-gates-v1", **identity(), "attestationCommit": attestation["commit"],
             "checks": checks, "hostRunObserved": run, "hostJobObserved": job, "actionsEnvironment": actions_environment,
             "status": "PASS" if len(checks) == 2 and all(item["status"] == "pass" for item in checks) else "FAIL",
             "meaning": "Actual commands on the attested candidate in the active official Linux host; this does not assert completion of the host workflow or job.",
             "observedAt": observed_at(), "nativeEventsCreated": False}
    save_new(evidence_dir / "candidate-hosted-gates-readback.json", value)
    need(value["status"] == "PASS", "Actual candidate lint/typecheck did not both pass")
    return value


def all_jobs(run_id, attempt):
    jobs = []
    page = 1
    while True:
        value = github_json(repository, f"actions/runs/{run_id}/attempts/{attempt}/jobs?per_page=100&page={page}")
        jobs.extend(value["jobs"])
        if len(jobs) >= value["total_count"]:
            return jobs
        need(value["jobs"], "Official jobs pagination ended before total_count")
        page += 1


def named_cases(log, expected):
    clean = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", log.decode("utf-8", "strict")).replace("\r", "")
    lines = [re.sub(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z\s*", "", line) for line in clean.splitlines()]
    passed = []
    for line in lines:
        match = re.match(r"^\s*\(pass\)\s+(.+?)(?:\s+\[[0-9.]+(?:ms|s)\])?\s*$", line)
        if not match:
            continue
        name = match.group(1)
        candidates = [case for case in expected if name == case["name"] or name.endswith(" > " + case["name"])]
        need(len(candidates) == 1, "Official run passed an unbound or ambiguous test name")
        passed.append(candidates[0])
    need(len(passed) == len(expected) == 5 and sorted((x["file"], x["name"]) for x in passed) ==
         sorted((x["file"], x["name"]) for x in expected), "Official run did not pass exactly the five oracle cases")
    need(any(re.search(r"(?:^|/)test/util/error\.test\.ts:\s*$", line) for line in lines), "Official test file marker is absent")
    need(any(re.fullmatch(r"\s*5 pass\s*", line) for line in lines) and
         any(re.fullmatch(r"\s*0 fail\s*", line) for line in lines), "Official Bun totals are incomplete")
    need(not any(re.search(r"\((?:fail|skip|todo)\)|\b[1-9]\d* (?:fail|skip|todo|error|errors)\b", line) for line in lines),
         "Official log contains failed, skipped, todo or error results")
    return passed


def actual_official(run_id, job_id, attempt):
    need(all(isinstance(value, int) and value > 0 for value in (run_id, job_id, attempt)), "Use actual positive official coordinates")
    run = github_json(repository, f"actions/runs/{run_id}/attempts/{attempt}")
    jobs = all_jobs(run_id, attempt)
    selected = [item for item in jobs if item["id"] == job_id]
    need(len(selected) == 1, "Official job is absent from the exact run attempt")
    job = selected[0]
    need(run["id"] == run_id and run["run_attempt"] == attempt and run["status"] == "completed" and
         run["conclusion"] == "success" and run["event"] == "push" and
         run["path"].split("@")[0] == ".github/workflows/test-ci.yml" and
         run["head_branch"].startswith("ci-run-linux-") and not run["head_branch"].startswith("ci-run-linux-arm64-"),
         "Official C workflow is not the completed successful Linux test:ci attempt")
    need(job["run_id"] == run_id and job["run_attempt"] == attempt and job["status"] == "completed" and
         job["conclusion"] == "success" and job["name"] == "test (ubuntu-24.04)",
         "Official C selected job is not the completed successful Linux test job")
    need(len([item for item in jobs if item["name"].startswith("test (")]) == 1, "Official C contains another test platform")
    test_steps = [item for item in job["steps"] if item["name"] == "Run tests"]
    need(len(test_steps) == 1 and test_steps[0]["conclusion"] == "success", "Official named test step did not pass")
    snapshot = run["head_sha"]
    commit = github_json(repository, "git/commits/" + snapshot)
    need(commit["sha"] == snapshot, "Official upload commit readback differs")
    uploaded = github_json(repository, "git/trees/" + commit["tree"]["sha"] + "?recursive=1")
    need(uploaded.get("truncated") is False and uploaded["sha"] == commit["tree"]["sha"], "Official checkout tree readback is truncated")
    actual_entries = {entry["path"]: (entry["mode"], entry["type"], entry["sha"])
                      for entry in uploaded["tree"] if entry["type"] != "tree"}
    expected_entries = {}
    for item in git(canonical, "ls-tree", "-r", "-z", tree).split(b"\0"):
        if item:
            meta, name = item.split(b"\t", 1)
            expected_entries[name.decode()] = tuple(meta.decode().split(" "))
    need(".ci-run.json" not in expected_entries and ".ci-run.json" in actual_entries,
         "Official generated request is not a sole transport addition")
    request_meta = actual_entries.pop(".ci-run.json")
    need(actual_entries == expected_entries, "Full official checkout differs from the held tree beyond generated .ci-run.json")
    need(request_meta[:2] == ("100644", "blob"), "Generated request mode/type differs")
    request_blob = github_json(repository, "git/blobs/" + request_meta[2])
    request_raw = base64.b64decode(request_blob["content"], validate=False)
    need(request_blob["sha"] == request_meta[2] and request_blob["encoding"] == "base64", "Generated request blob differs")
    request = json.loads(request_raw)
    need(request.get("package") == "tui" and request.get("packageSelector") == "packages/tui" and
         request.get("directory") == "packages/tui" and request.get("runner") == "bun" and request.get("env") == {},
         "Official request is not the exact TUI/Bun selection")
    args = request.get("args")
    need(isinstance(args, list) and len(args) == 3 and args[0] in ("./test/util/error.test.ts", "test/util/error.test.ts") and
         args[1] == "--timeout" and re.fullmatch(r"[1-9][0-9]*", str(args[2])),
         "Official test request has another selector or filter")
    need(set(request) == {"package", "packageSelector", "directory", "runner", "args", "env"},
         "Official test request includes other controls")
    log = github(repository, "actions/jobs/" + str(job_id) + "/logs")
    cases = named_cases(log, oracle["receipt"]["expectedPackageCases"])
    return {"run": run, "job": job, "jobs": jobs, "snapshot": snapshot, "commit": commit,
            "uploadedTree": uploaded, "requestRaw": request_raw, "request": request,
            "requestBlob": request_meta[2], "jobLog": log, "testCases": cases}


def official_readback(run_id, job_id, attempt):
    assert_no_candidate()
    attestation = attestation_readback()
    actual = actual_official(run_id, job_id, attempt)
    previous_path = evidence_dir / "candidate-c-official-run-readback.json"
    if previous_path.exists():
        previous = bound(json.loads(regular(previous_path)))
        need(previous.get("status") == "PASS" and
             (previous["run"], previous["job"], previous["attempt"]) == (run_id, job_id, attempt) and
             previous["snapshot"] == actual["snapshot"] and
             previous["attestationCommit"] == attestation["commit"] and
             previous["requestSHA256"] == digest(actual["requestRaw"]) and
             previous["logSHA256"] == digest(actual["jobLog"]) and
             previous["testCases"] == actual["testCases"], "Retained official C differs from current exact-attempt readback")
        for record in previous["evidence"].values():
            need(file_record(record["path"]) == record, "Retained official C source evidence changed")
        refresh()
        # Return the original observation unchanged after a lost transport,
        # rather than replacing its timestamp or rerunning the uploader.
        return previous
    # Every raw response is retained independently; claims reference those bytes.
    retained = {}
    for key, name in (("run", "run"), ("job", "job"), ("jobs", "jobs"), ("commit", "commit"), ("uploadedTree", "tree")):
        path = evidence_dir / ("candidate-c-official-" + name + ".json")
        save_new(path, actual[key])
        retained[key] = file_record(path)
    for key, name in (("requestRaw", "request.json"), ("jobLog", "job.log")):
        path = evidence_dir / ("candidate-c-official-" + name)
        save_new(path, actual[key], raw=True)
        retained[key] = file_record(path)
    refresh()
    value = {"schema": "sol-candidate-c-official-run-v1", **identity(), "status": "PASS",
             "run": run_id, "job": job_id, "attempt": attempt, "snapshot": actual["snapshot"],
             "snapshotTree": actual["commit"]["tree"]["sha"], "requestBlob": actual["requestBlob"],
             "requestSHA256": digest(actual["requestRaw"]), "logSHA256": digest(actual["jobLog"]),
             "workflow": actual["run"]["path"].split("@")[0], "invocation": " ".join(OFFICIAL_COMMAND),
             "id": "repo:bun run test:ci", "testCases": actual["testCases"], "evidence": retained,
             "attestationCommit": attestation["commit"], "independentPlanPayloadDigest": oracle["digest"],
             "fullCheckoutParity": {"heldTree": tree, "actualSnapshotTree": actual["commit"]["tree"]["sha"],
                                    "excludedGeneratedPath": ".ci-run.json", "status": "PASS"},
             "observedAt": observed_at(), "nativeEventsCreated": False}
    save_new(evidence_dir / "candidate-c-official-run-readback.json", value)
    return value


def official_submit():
    assert_no_candidate()
    attestation = attestation_readback()
    marker = evidence_dir / "candidate-c-submission-attempt.json"
    need(not marker.exists(), "A test:ci submission attempt is already retained; use readback, never resubmit blindly")
    checkout = Path(attestation["checkout"])
    # test-ci chooses a shared remote/dev base from a detached checkout. Its own
    # existing limit/selection remains authoritative; do not mutate native refs.
    remote = git(checkout, "remote", "get-url", "origin").decode().strip()
    need(remote.rstrip("/").removesuffix(".git").endswith(repository), "Official uploader origin differs")
    git(checkout, "rev-parse", "--verify", "refs/remotes/origin/dev^{commit}")
    save_new(marker, {**identity(), "attestationCommit": attestation["commit"], "startedAt": observed_at(),
                      "argv": OFFICIAL_COMMAND})
    result = command_log(OFFICIAL_COMMAND, checkout, evidence_dir / "candidate-c-uploader.log", owner_auth=True)
    raw = regular(result["log"]["path"])
    runs = sorted(set(int(item) for item in re.findall(
        rb"(?m)^test-ci: https://github\.com/" + re.escape(repository.encode()) + rb"/actions/runs/(\d+)\s*$", raw)))
    value = {"schema": "sol-candidate-c-submission-v1", **identity(), **result,
             "observedRunIDs": runs, "completedAt": observed_at(), "nativeEventsCreated": False}
    save_new(evidence_dir / "candidate-c-submission.json", value)
    refresh()
    attestation_readback()
    need(result["returnCode"] == 0 and len(runs) == 1, "Official uploader did not report one successful run; reconcile retained log")
    run = github_json(repository, "actions/runs/" + str(runs[0]))
    jobs = all_jobs(runs[0], run["run_attempt"])
    selected = [item for item in jobs if item["name"] == "test (ubuntu-24.04)"]
    need(len(selected) == 1, "Official successful Linux test job is not unique")
    return official_readback(runs[0], selected[0]["id"], run["run_attempt"])


def candidate_receipt():
    attestation = attestation_readback()
    gates = bound(json.loads(regular(evidence_dir / "candidate-hosted-gates-readback.json")))
    official = bound(json.loads(regular(evidence_dir / "candidate-c-official-run-readback.json")))
    need(gates.get("status") == "PASS" and len(gates["checks"]) == 2 and
         gates["attestationCommit"] == attestation["commit"] and official.get("status") == "PASS" and
         official["attestationCommit"] == attestation["commit"], "Actual candidate gates/C/attestation do not agree")
    for index, (gate_id, argv) in enumerate(GATES):
        check = gates["checks"][index]
        need(check["id"] == gate_id and check["argv"] == argv and check["returnCode"] == 0 and
             check["status"] == "pass" and file_record(check["log"]["path"]) == check["log"],
             "Candidate hosted gate or retained output differs")
    # Re-read the exact standalone attempt, including named cases and full tree.
    current = actual_official(official["run"], official["job"], official["attempt"])
    need(current["snapshot"] == official["snapshot"] and digest(current["jobLog"]) == official["logSHA256"] and
         digest(current["requestRaw"]) == official["requestSHA256"], "Official C changed since retained readback")
    fields = ("id", "invocation", "workflow", "snapshot", "run", "job", "attempt", "status")
    checks = [{key: item[key] for key in fields} for item in gates["checks"]]
    checks.append({"id": "repo:bun run test:ci", "invocation": official["invocation"],
                   "workflow": official["workflow"], "status": "pass", "snapshot": official["snapshot"],
                   "run": official["run"], "job": official["job"], "attempt": official["attempt"],
                   "testCases": current["testCases"]})
    receipt = {"version": 1, "platform": "linux", "repository": repository, "worktree": str(canonical),
               "base": plan_head, "head": tree, "tree": tree, "holdChallenge": challenge,
               "expectedPackageCases": oracle["receipt"]["expectedPackageCases"], "checks": checks}
    return receipt, attestation, gates, official


def publish():
    assert_no_candidate()
    receipt, attestation, gates, official = candidate_receipt()
    refresh()
    raw = json.dumps(receipt, ensure_ascii=False, separators=(",", ":")).encode()
    payload_digest = digest(raw)
    # SSH and the existing custody wrapper remain alive across this exchange.
    # Only public receipt bytes travel to the Mac; the private key stays there.
    print(json.dumps({"kind": "sol-c-signing-request-v1", "receipt": base64.b64encode(raw).decode(),
                      "payloadDigest": payload_digest, **identity()}), flush=True)
    response = json.loads(sys.stdin.readline())
    need(response.get("kind") == "sol-c-signed-envelope-v1", "Missing explicit signer response")
    envelope_raw = base64.b64decode(response["envelope"], validate=True)
    envelope = json.loads(envelope_raw)
    need(set(envelope) == {"receipt", "signature"} and
         base64.b64decode(envelope["receipt"], validate=True) == raw and
         len(base64.b64decode(envelope["signature"], validate=True)) == 64,
         "Signed envelope differs from the requested payload")
    verifier = (
        'import {createPublicKey,verify} from "node:crypto";'
        'const p=JSON.parse(await Bun.stdin.text());'
        'const k=createPublicKey({format:"der",type:"spki",key:Buffer.from(p.key,"base64")});'
        'if(k.asymmetricKeyType!=="ed25519" || !verify(null,Buffer.from(p.receipt,"base64"),k,Buffer.from(p.signature,"base64"))) process.exit(2);'
    )
    public_raw = regular(config["publicKeyPath"])
    need(digest(public_raw) == config["publicKeySHA256"], "Deployed public key changed before publication")
    signature_check = subprocess.run(["bun", "-e", verifier], cwd=Path(config["hostRoot"]) / "runtime",
        input=json.dumps({**envelope, "key": public_raw.decode().strip()}).encode(),
        stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    need(signature_check.returncode == 0, "Mac signature does not authenticate under the deployed key")
    refresh()
    target = Path(config["receiptDirectory"]) / (tree + ".json")
    save_new(target, envelope_raw, raw=True)
    capture = capture_current(config, artifact)
    need(capture["digest"] == payload_digest and capture["receipt"] == receipt,
         "Published C did not authenticate as the requested exact payload")
    refresh()
    value = {"schema": "sol-candidate-c-publication-v1", **identity(), "installed": True,
             "envelopePath": capture["envelopePath"], "envelopeSHA256": capture["envelopeSHA256"],
             "payloadDigest": payload_digest, "capture": {"digest": capture["digest"], "receipt": capture["receipt"]},
             "official": official, "attestation": attestation, "hostedGates": gates,
             "observedAt": observed_at(), "nativeEventsCreated": False,
             "custodyHelper": str(Path(config["hostRoot"]) / "runtime/docs/handoffs/sol-native-review/with-hosted-custody.sh")}
    save_new(evidence_dir / "candidate-c-publication-readback.json", value)
    return value


# Called only by the explicit operator CLI after framing and native preflight.
config = payload["publicConfig"]
held = payload["held"]
held_raw = base64.b64decode(payload["heldRaw"], validate=True)
held_sha = digest(held_raw)
need(json.loads(held_raw) == held, "Held observation bytes differ from validated input")
hold = held["hold"]
artifact = held["artifact"]
canonical = Path(config["worktree"])
plan_head = artifact["baseSHA"]
tree = artifact["headSHA"]
challenge = hold["data"]["challenge"]
need(hold["type"] == "maestro.task.workflow_review_held.3" and
     hold["data"]["target"]["resultTree"] == tree and
     re.fullmatch(r"[a-f0-9]{40}", tree) and re.fullmatch(r"[a-f0-9]{32}", challenge), "No exact actual strict hold")
host = {"runID": payload["runID"], "jobID": payload["jobID"], "attempt": payload["attempt"],
        "runtimeRevision": payload["runtimeRevision"]}
need(all(held["host"].get(key) == value for key, value in host.items()), "Held observation belongs to another host")
owner_token = payload.pop("ownerGithubToken", None)
need(isinstance(owner_token, str) and owner_token and "\n" not in owner_token,
     "Missing explicit in-memory owner authentication for official Actions operations")
os.environ.pop("GITHUB_TOKEN", None)
os.environ["GH_TOKEN"] = owner_token
os.environ["GH_HOST"] = "github.com"
del owner_token
canonical_before = protected_snapshot()
need(canonical_before["head"] == plan_head and canonical_before["indexSHA256"] == held["index"]["sha256"],
     "Canonical held HEAD/index differs")
refresh()
oracle = plan_oracle()
repository = oracle["receipt"]["repository"]
need(repository == "gustavomhss/hugr-orchestra", "Wrong protected repository")
actions_environment = restore_public_actions_environment()
evidence_dir = Path(config["hostRoot"]) / "operator/candidate-c-v11" / challenge
evidence_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
need(evidence_dir.resolve(strict=True) == evidence_dir, "C evidence directory is not canonical")
save_new(evidence_dir / "held-candidate-observation.json", held_raw, raw=True)
phase = payload["phase"]
if phase == "attest":
    result = attest()
elif phase == "gates":
    result = hosted_gates()
elif phase == "official":
    result = official_submit()
elif phase == "official-readback":
    result = official_readback(payload["officialRun"], payload["officialJob"], payload["officialAttempt"])
elif phase == "publish":
    result = publish()
else:
    raise SystemExit("Unknown explicit C phase")
print(json.dumps({"kind": "sol-c-phase-result-v1", "phase": phase, "result": result,
                  "remoteEvidenceDirectory": str(evidence_dir)}), flush=True)
