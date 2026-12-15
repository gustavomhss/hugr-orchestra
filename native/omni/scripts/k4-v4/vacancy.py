"""Read-only Actions proof that no hosted Mac acquired a previous request."""
from datetime import datetime
import json
import os
import re
import subprocess

REPOSITORY = "gustavomhss/hugr-orchestra"
FAILURE = "The job was not acquired by Runner of type hosted even after multiple attempts"
NOTICE = "Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times."
LABELS = {"darwin-arm64": "macos-15", "darwin-x64": "macos-15-intel"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def identity(lane, label, sha=None):
    """Bind the job name, label and wire artifact independently of the supplied artifact."""
    if lane.startswith("Build "):
        target = lane.removeprefix("Build ")
        require(label == LABELS.get(target) and label and sha and re.fullmatch("[0-9a-f]{40}", sha), "wrong build")
        return f"qa-{target}-{sha}"
    parts = re.fullmatch(r"(K4|Lean|Margin) ([AB]-)?(darwin-arm64|darwin-x64)(-(?:node|rust)-(?:parallel|series))?", lane)
    require(parts, "unexpected lane")
    kind, replica, target, mode = parts.groups()
    require(LABELS[target] == label, "wrong Mac image")
    if kind == "Lean":
        require(mode is None, "unexpected Lean flow")
        return ("margin-lean-" if replica else "k4-lean-") + (replica or "") + target
    require(mode and bool(replica) == (kind == "Margin"), "invalid technical lane")
    return ("margin-wire-" if replica else "k4-wire-control-") + (replica or "") + target + mode


def positive(n):
    return type(n) is int and n > 0


def stamp(value):
    require(isinstance(value, str) and value.endswith("Z"), "missing UTC time")
    return datetime.fromisoformat(value[:-1] + "+00:00")


def denied(job, lane, slot, label, run, sha, annotations):
    """Accept only a documented refusal. Empty steps alone cannot prove a vacancy."""
    identity(lane, label, sha)
    require(type(slot) is int and slot in (1, 2), "invalid prior slot")
    require(positive(run) and re.fullmatch("[0-9a-f]{40}", sha), "invalid origin")
    require(isinstance(job, dict) and positive(job.get("id")), "missing job ID")
    require(job.get("name") == f"{lane} / measure {slot}" and job.get("labels") == [label], "different job")
    require(type(job.get("run_id")) is int and job["run_id"] == run and job.get("head_sha") == sha, "wrong run or SHA")
    require(type(job.get("run_attempt")) is int and job["run_attempt"] == 1, "not attempt one")
    check = f"https://api.github.com/repos/{REPOSITORY}/check-runs/{job['id']}"
    require(job.get("check_run_url") == check, "unexpected check ID or repository")
    require(job.get("status") == "completed" and job.get("conclusion") == "cancelled", "not cancelled")
    # GitHub populates started_at at queuing even when runner_id is zero.
    require(stamp(job.get("created_at")) <= stamp(job.get("completed_at")), "invalid completion")
    for field in ("runner", "runner_group"):
        number = job.get(field + "_id")
        require(type(number) is int and number == 0 and job.get(field + "_name") == "", "runner identity present or missing")
    require(job.get("steps") == [], "steps present or missing")
    require(isinstance(annotations, list) and all(isinstance(a, dict) for a in annotations), "invalid annotations")
    entries = [(a.get("annotation_level"), a.get("message")) for a in annotations]
    failure, notice = ("failure", FAILURE), ("notice", NOTICE)
    require(entries == [failure] or (label == "macos-15" and entries in ([failure, notice], [notice, failure])),
            "missing or ambiguous failure to allocate hosted runner")
    return True


def pages(endpoint, key=None):
    route = f"repos/{REPOSITORY}/{endpoint}?per_page=100"
    output = subprocess.check_output(["gh", "api", "--paginate", "--slurp", route], timeout=90)
    groups = json.loads(output)
    require(isinstance(groups, list) and groups, "empty response")
    rows = []
    for group in groups:
        batch = group[key] if key else group
        require(isinstance(batch, list), "invalid API page")
        rows.extend(batch)
    if key:
        require(groups[-1]["total_count"] == len(rows), "incomplete inventory")
        ids = [r.get("id") for r in rows]
        require(all(positive(i) for i in ids) and len(set(ids)) == len(ids), "invalid or duplicate IDs")
    return rows


def fetch_annotations(job_id):
    require(positive(job_id), "invalid check ID")
    return pages(f"check-runs/{job_id}/annotations")


def prove(lane, slot, label, run, sha, artifact, jobs, artifacts, annotations):
    require(positive(slot) and slot <= 2, "three requests maximum")
    require(identity(lane, label, sha) == artifact, "unexpected wire artifact name")
    expected = [f"{lane} / measure {i}" for i in range(1, slot + 1)]
    prior = [job for job in jobs if job["name"].startswith(lane + " / measure")]
    require(sorted(j["name"] for j in prior) == expected, "missing, duplicate or overlapping request")
    ids, last = [], None
    for i, job in enumerate(sorted(prior, key=lambda row: row["name"]), 1):
        job_id = job["id"]
        require(positive(job_id) and job_id not in ids, "duplicate or missing request ID")
        print(f"Checking run={run} lane={lane} request={i} job={job_id}", flush=True)
        denied(job, lane, i, label, run, sha, annotations(job_id))
        require(last is None or last <= stamp(job["created_at"]), "concurrent requests")
        last = stamp(job["completed_at"])
        ids.append(job_id)
    for item in artifacts:
        name = item.get("name")
        require(isinstance(name, str) and name, "ambiguous artifact name")
        require(name.casefold() != artifact.casefold(), "measurement artifact already exists")
    return ids


def main():
    env = os.environ
    require(env["GITHUB_REPOSITORY"] == REPOSITORY and env["GITHUB_RUN_ATTEMPT"] == "1", "wrong campaign")
    require(env["GH_TOKEN"] and env["SLOT"] in ("1", "2"), "invalid request")
    require(re.fullmatch("[1-9][0-9]*", env["GITHUB_RUN_ID"]), "invalid run")
    run, slot, sha = int(env["GITHUB_RUN_ID"]), int(env["SLOT"]), env["GITHUB_SHA"]
    jobs = pages(f"actions/runs/{run}/attempts/1/jobs", "jobs")
    artifacts = pages(f"actions/runs/{run}/artifacts", "artifacts")
    ids = prove(env["LANE"], slot, env["LABEL"], run, sha, env["ARTIFACT"], jobs, artifacts, fetch_annotations)
    print(json.dumps(dict(run=run, source=sha, attempt=1, refused=ids, nextSlot=slot + 1, absent=env["ARTIFACT"])))


if __name__ == "__main__":
    main()
