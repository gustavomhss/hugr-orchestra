"""Manual CI only. A single authorized GitHub reader supplies both decision paths."""
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import tempfile
import time
from urllib import request, error
from b5 import ACTIONS, LIVE, digest, replay, require

B4 = "https://github.com/gustavomhss/hugr-orchestra/actions/runs/49713013265/attempts/1"
ATTEMPT = re.compile(r"https://github\.com/([A-Za-z0-9_-]+/[A-Za-z0-9_-][A-Za-z0-9_.-]*)/actions/runs/([1-9]\d{0,19})/attempts/([1-9]\d{0,8})", re.ASCII)
CADENCE = 15
LIMIT = 80


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read(opener, path, limit):
    start = time.monotonic()
    try:
        with opener.open(request.Request("https://api.github.com" + path, method="GET"), timeout=9) as response:
            data = response.read(limit + 1)
    except error.HTTPError as exc:
        remaining = exc.headers.get("X-RateLimit-Remaining", "")
        reset = exc.headers.get("X-RateLimit-Reset", "")
        retry = exc.headers.get("Retry-After", "")
        reason = "limited" if remaining == "0" or retry else "request_refused"
        # No token, body, redirect destination or untrusted error text in the receipt.
        hints = [v if re.fullmatch("[0-9]{1,12}", v) else None for v in (remaining, reset, retry)]
        raise RuntimeError(f"Observe HTTP {exc.code} {reason} remaining/reset/retry={hints}") from None
    require(time.monotonic() - start < 10 and len(data) <= limit, "GitHub response exceeded time or byte limit")
    return data


def snapshot(opener, url):
    match = ATTEMPT.fullmatch(url)
    require(match, "Expected a pinned public Actions attempt URL")
    repo, run, number = match.groups()
    require(run != os.environ["GITHUB_RUN_ID"], "Self-observation is not evidence")
    path = f"/repos/{repo}/actions/runs/{run}/attempts/{number}"
    raw = read(opener, path, 1 << 20)
    attempt = json.loads(raw)
    require(attempt["repository"]["private"] is False and attempt["repository"]["full_name"].lower() == repo.lower()
            and attempt["id"] == int(run) and attempt["run_attempt"] == int(number)
            and re.fullmatch("[a-f0-9]{40}", attempt["head_sha"]), "Unexpected source")
    jobs = read(opener, path + "/jobs?per_page=100&page=1", (1 << 20) - len(raw))
    page = json.loads(jobs)
    require(len(page["jobs"]) == page["total_count"] <= 100 and
            len({j["id"] for j in page["jobs"]}) == page["total_count"] and
            all(j["run_id"] == int(run) and j["run_attempt"] == int(number) for j in page["jobs"]),
            "Incomplete or mixed attempt")
    return attempt, page, raw, jobs


def terminal(opener, binary):
    _, _, raw, jobs = snapshot(opener, B4)
    with tempfile.TemporaryDirectory(prefix="b5-terminal-") as folder:
        root = Path(folder)
        (root / "attempt").write_bytes(raw)
        (root / "jobs").write_bytes(jobs)
        result = replay(binary, ACTIONS, "FABRIC_B5_GITHUB", root)
        require("B5-B4 run=49713013265" in result, "Missing terminal receipt")


def failed(item):
    return item.get("conclusion") in ("failure", "timed_out", "startup_failure")


def compare(opener, child, url):
    # Both clients see the very same responses, including any intermediate failed job.
    start = time.monotonic_ns()
    sha = decision = observed = None
    size = 0
    for n in range(1, LIMIT + 1):
        if n > 1:
            time.sleep(CADENCE)  # Provider cadence only. Completion always requires an explicit result.
        attempt, page, raw, jobs = snapshot(opener, url)
        received = time.monotonic_ns()
        tick = (received - start) // 1_000_000
        size += len(raw) + len(jobs)
        status = attempt["status"]
        if n == 1:
            require(status in ("queued", "in_progress", "waiting", "pending", "requested"),
                    "Missing active first observation")
            sha = attempt["head_sha"]
        require(attempt["head_sha"] == sha, "Attempt SHA changed")
        ended = status == "completed"
        failure = failed(attempt) or any(failed(j) or any(map(failed, j.get("steps") or [])) for j in page["jobs"])
        if (failure or ended) and decision is None:
            decision = n
        baseline = time.monotonic_ns() - received
        row = json.dumps([tick, attempt, page, failure], separators=(",", ":")).encode("ascii")
        child.stdin.write(row + b"\n")
        child.stdin.flush()
        # Wait for Observe to process and arm before requesting another round.
        line = next((line for line in child.stdout if b"OBSERVE round=" in line), b"")
        match = re.search(rb"OBSERVE round=(\d+) updates=(\d+) delivered=(true|false) gets=(\d+) wakes=(\d+) processing_ns=(\d+)", line)
        require(match and int(match[1]) == n and int(match[4]) == 2*n and
                (match[3] == b"true") == (decision is not None), "Host and Observe decisions differ")
        if match[3] == b"true" and observed is None:
            observed = n
        print(match[0].decode("ascii"), "status", status, "jobs", page["total_count"], "t_ms", tick,
              "host_ns", baseline, "with_ipc_ns", time.monotonic_ns() - received, flush=True)
        if ended:
            require(attempt["conclusion"] and all(j["status"] == "completed" for j in page["jobs"]),
                    "Missing final verdict or unfinished jobs")
            return dict(target=url, target_sha=sha, conclusion=attempt["conclusion"], rounds=n, pages=n, gets=2*n,
                        bytes=size, host_delivery=decision, observe_delivery=observed,
                        initial_failure=decision == 1, updates=int(match[2]),
                        wakes=int(match[5]), cadence_s=CADENCE, elapsed_ms=tick, model_calls=None, tokens=None)
    raise RuntimeError("No terminal evidence within the observation budget")


def main():
    token = os.environ.pop("OBSERVE_TOKEN")
    head = os.environ["GITHUB_SHA"]
    require(token and os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch" and
            os.environ["GITHUB_REPOSITORY"] == "gustavomhss/hugr-orchestra" and
            os.environ["GITHUB_REF_NAME"] == "fabric-intelligence" and
            head == os.environ["EXPECTED_SHA"] == subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip(),
            "Unexpected checkout or missing read grant")
    url = os.environ["OBSERVE_ATTEMPT"]
    require(ATTEMPT.fullmatch(url), "Invalid attempt URL")
    manifest = Path(os.environ["RUNNER_TEMP"]) / "observe.jsonl"
    records = map(json.loads, manifest.read_text(encoding="utf-8").splitlines())
    binary, = [r["executable"] for r in records if r.get("executable") and r["target"]["name"] == "b2"
               and r["target"]["kind"] == ["test"]]
    opener = request.build_opener(NoRedirect)
    opener.addheaders = [("Accept", "application/vnd.github+json"), ("User-Agent", "HuGR-Fabric-Observe"),
                         ("Authorization", "Bearer " + token)]
    terminal(opener, binary)
    args = [binary, "--exact", LIVE, "--nocapture", "--color", "never"]
    with subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          env={**os.environ, "FABRIC_B5_LIVE": url}) as child:
        try:
            data = compare(opener, child, url)
            child.stdin.close()
            require(child.wait(timeout=15) == 0 and b"1 passed" in child.stdout.read(),
                    "Missing end-of-collection proof")
        finally:
            if child.poll() is None:
                child.kill()
    data.update(sha=head, system=sys.platform, arch=platform.machine(), run=os.environ["GITHUB_RUN_ID"],
                attempt=os.environ["GITHUB_RUN_ATTEMPT"], client=platform.python_version(), binaries={"b2": digest(binary)},
                terminal="passed", live_transition="passed")
    print("B5 external receipt", json.dumps(data, sort_keys=True))


if __name__ == "__main__":
    main()
