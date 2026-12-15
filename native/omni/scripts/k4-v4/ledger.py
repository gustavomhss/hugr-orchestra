"""Authenticate the full first attempt before projecting Mac slots onto the original K4 inventory."""
import json
import os
from datetime import datetime
from itertools import product
from pathlib import Path
import re
import sys
from urllib.request import Request, urlopen

from vacancy import denied, fetch_annotations

REPO = "gustavomhss/hugr-orchestra"
LINUX = "ubuntu-24.04"
RUNNERS = {
    "linux-x64-gnu": LINUX, "win32-x64-msvc": "windows-2022",
    "win32-arm64-msvc": "windows-11-arm", "darwin-arm64": "macos-15",
    "darwin-x64": "macos-15-intel",
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def valid_id(value):
    return type(value) is int and 0 < value < 2**53


def layout(phase):
    require(phase in ("control", "margin"), "unknown phase")
    control = phase == "control"
    fixed = {"join": LINUX}
    if control:
        fixed["validate"] = LINUX
        fixed.update({"Build " + target: runner for target, runner in RUNNERS.items()})
    else:
        fixed.update(preflight=LINUX, review=LINUX)
    lanes = {}
    for target, label in RUNNERS.items():
        for prefix in ([""] if control else ["A-", "B-"]):
            lanes["Lean " + prefix + target] = label
            for language, mode in product(("node", "rust"), ("series", "parallel")):
                lane = ("K4 " if control else "Margin ") + prefix + "-".join([target, language, mode])
                lanes[lane] = label
    return fixed, lanes


def expected(phase):
    names, lanes = layout(phase)
    for lane in list(names):
        if lane.startswith("Build darwin-"):
            lanes[lane] = names.pop(lane)
    for lane, label in lanes.items():
        if not lane.startswith(("Lean ", "Build ")):
            names[lane + " / prepare"] = names[lane + " / audit"] = LINUX
        if label.startswith("macos-"):
            for slot in (1, 2, 3):
                names[f"{lane} / measure {slot}"] = label
                if slot < 3:
                    names[f"{lane} / vacancy {slot}"] = LINUX
        else:
            names[lane if lane.startswith("Lean ") else lane + " / measure"] = label
    require(len(names) == (120 if phase == "control" else 213), "invalid campaign layout")
    return names


def stamp(job, field):
    value = job[field]
    require(isinstance(value, str) and value.endswith("Z"), f"{job['name']} invalid {field}")
    return datetime.fromisoformat(value[:-1] + "+00:00")


def interval(job, previous):
    start = stamp(job, "started_at")
    end = stamp(job, "completed_at")
    require(start <= end and (previous is None or previous <= start), "overlap: " + job["name"])
    return end


def hosted(job, label, previous=None, live=False):
    name = job["name"]
    require(job["labels"] == [label] and job["runner_group_name"] == "GitHub Actions"
            and valid_id(job["runner_id"]), "wrong hosted runner: " + name)
    steps = job["steps"]
    require(isinstance(steps, list) and steps, "no steps: " + name)
    if live:
        require(job["status"] == "in_progress" and job["conclusion"] is None
                and job["completed_at"] is None and previous <= stamp(job, "started_at"), "invalid live join")
        return
    require(job["status"] == "completed" and job["conclusion"] == "success", "unsuccessful: " + name)
    require(all(s["status"] == "completed" and s["conclusion"] in ("success", "skipped") for s in steps)
            and any(s["conclusion"] == "success" for s in steps), "incomplete steps: " + name)
    return interval(job, previous)


def skipped(job):
    # Skips have no executor. Their API timestamps may be synthetic, even reversed by a second.
    require(job["status"] == "completed" and job["conclusion"] == "skipped" and job["steps"] == []
            and job["runner_id"] in (None, 0) and not job.get("runner_name"),
            "unused slot was not skipped: " + job["name"])


def mac_slot(jobs, lane, label, previous, run, sha, notices, used):
    winner = None
    for slot in (1, 2, 3):
        job = jobs[f"{lane} / measure {slot}"]
        vacancy = jobs[f"{lane} / vacancy {slot}"] if slot < 3 else None
        if winner is not None:
            skipped(job)
            if vacancy is not None:
                skipped(vacancy)
            continue
        if slot > 1:
            require(previous <= stamp(job, "created_at") <= stamp(job, "started_at"),
                    "premature slot request: " + job["name"])
        if job["conclusion"] == "cancelled":
            key = str(job["id"])
            require(vacancy is not None and key in notices, "no proven alternative for " + job["name"])
            require(denied(job, lane, slot, label, run, sha, notices[key]) is True, job["name"])
            used.add(key)
            previous = hosted(vacancy, LINUX, interval(job, previous))
            continue
        previous = hosted(job, label, previous)
        winner = job
        if vacancy is not None:
            skipped(vacancy)
    require(winner is not None, "missing Mac measurement: " + lane)
    return winner, previous


def normalize(raw, notices, run, sha, phase, finished):
    require(valid_id(run) and re.fullmatch("[a-f0-9]{40}", sha) and type(finished) is bool, "bad provenance")
    jobs, ids = {}, set()
    for job in raw:
        name, number = job["name"], job["id"]
        require(valid_id(number) and number not in ids and name not in jobs, "duplicate id or name: " + name)
        require(type(job["run_attempt"]) is int and job["run_attempt"] == 1 and valid_id(job["run_id"])
                and job["run_id"] == run and job["head_sha"] == sha, "foreign job: " + name)
        ids.add(number)
        jobs[name] = job
    names = expected(phase)
    require(jobs.keys() == names.keys(), f"unexpected or missing jobs: {sorted(jobs.keys() ^ names.keys())}")
    fixed, lanes = layout(phase)
    used = set()
    projected = {name: jobs[name] for name in fixed if name != "validate" and not name.startswith("Build darwin-")}
    if phase == "control":
        checked = hosted(jobs["validate"], LINUX)
        ready = checked
        for name, label in fixed.items():
            if name.startswith("Build darwin-"):
                projected[name], end = mac_slot(jobs, name, label, checked, run, sha, notices, used)
                ready = max(ready, end)
            elif name.startswith("Build "):
                ready = max(ready, hosted(jobs[name], label, checked))
    else:
        ready = hosted(jobs["review"], LINUX, hosted(jobs["preflight"], LINUX))
    last = ready
    sessions = {}
    for lane, label in lanes.items():
        lean = lane.startswith("Lean ")
        previous = ready
        if not lean:
            prepare = lane + " / prepare"
            projected[prepare] = jobs[prepare]
            previous = hosted(jobs[prepare], LINUX, previous)
        original = lane if lean else lane + " / measure"
        if label.startswith("macos-"):
            job, previous = mac_slot(jobs, lane, label, previous, run, sha, notices, used)
            first = jobs[lane + " / measure 1"]
            sessions.setdefault(label, []).append((stamp(first, "started_at"), previous, lean))
        else:
            job = jobs[original]
            previous = hosted(job, label, previous)
        projected[original] = job
        if not lean:
            audit = lane + " / audit"
            projected[audit] = jobs[audit]
            previous = hosted(jobs[audit], LINUX, previous)
        last = max(last, previous)
    for intervals in sessions.values():
        ordered = sorted(intervals)
        for (start, end, lean), (following, _, next_lean) in zip(ordered, ordered[1:]):
            require(end <= following and (not lean or next_lean), "overlap or early Lean on Mac")
    hosted(jobs["join"], LINUX, last, live=not finished)
    require(used == notices.keys(), "unmatched cancellation notices")
    require(len(projected) == (71 if phase == "control" else 133), "bad job count")
    return [dict(job, original_name=job["name"], name=name) for name, job in projected.items()]


def page(run, index):
    url = f"https://api.github.com/repos/{REPO}/actions/runs/{run}/attempts/1/jobs?per_page=100&page={index}"
    request = Request(url, headers={"Accept": "application/vnd.github+json",
                                   "Authorization": "Bearer " + os.environ["GH_TOKEN"]})
    with urlopen(request, timeout=60) as response:
        return json.load(response)


def write(path, data):
    with path.open("x", encoding="utf-8") as handle:
        json.dump(data, handle, separators=(",", ":"))
        handle.write("\n")


def collect(run, sha, phase, root, finished):
    """Keep even a rejected inventory for inspection. Only emit jobs.json after full validation."""
    require(valid_id(run) and re.fullmatch("[a-f0-9]{40}", sha), "invalid run or SHA")
    names = expected(phase)
    root.mkdir(exist_ok=True)
    raw, notices = [], {}
    ledger = dict(phase=phase, run=run, sha=sha, attempt=1, finished=finished, jobs=raw, notices=notices)
    try:
        total = None
        index = 1
        while total is None or len(raw) < total:
            result = page(run, index)
            chunk = result["jobs"]
            if total is None:
                total = ledger["total_count"] = result["total_count"]
            offset = len(raw)
            raw.extend(chunk)
            require(valid_id(total) and total == result["total_count"] and total <= 1000, "invalid total")
            require(len(chunk) == min(100, total - offset), "truncated jobs page")
            index += 1
        for job in raw:
            if job["conclusion"] == "cancelled" and job["name"] in names and valid_id(job["id"]):
                key = str(job["id"])
                require(key not in notices, "duplicate cancellation")
                notices[key] = fetch_annotations(job["id"])
        normalized = normalize(raw, notices, run, sha, phase, finished)
    finally:
        write(root / "ledger.json", ledger)
    write(root / "jobs.json", normalized)
    return normalized


if __name__ == "__main__":
    env = os.environ
    require(len(sys.argv) == 2 and env["GITHUB_REPOSITORY"] == REPO and env["GITHUB_RUN_ATTEMPT"] == "1"
            and env["GITHUB_JOB"] == "join", "requires join on the first attempt")
    collect(int(env["GITHUB_RUN_ID"]), env["GITHUB_SHA"], sys.argv[1], Path("records"), False)
