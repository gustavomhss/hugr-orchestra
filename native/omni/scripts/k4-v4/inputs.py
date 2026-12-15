"""Fetch only original calibration ZIPs after the first attempt has succeeded."""
import hashlib
import io
import json
import os
import pathlib
import subprocess
import zipfile
from ledger import collect
from concurrent.futures import ThreadPoolExecutor

repo = "gustavomhss/hugr-orchestra"
source = "02fc3df5f3203a32ce2f207ee336da068722d997"
run = 49667837698
root = pathlib.Path("calibrated")
targets = ["linux-x64-gnu", "darwin-x64", "darwin-arm64", "win32-x64-msvc", "win32-arm64-msvc"]


def check(value, message):
    if not value:
        raise ValueError(message)


def fetch(url):
    return subprocess.check_output(["gh", "api", "repos/" + repo + "/actions/" + url])


def status():
    data = json.loads(fetch("runs/" + str(run)))
    required = dict(id=run, run_attempt=1, event="workflow_dispatch", head_sha=source,
                    head_branch="omni-final-calibration", path=".github/workflows/omni-artifacts.yml",
                    status="completed", conclusion="success")
    check(all(data[k] == v for k, v in required.items()), "Calibration absent, not green or wrong identity")
    check(data["repository"]["full_name"] == repo and data["head_repository"]["full_name"] == repo, repo)


def download(a):
    name = a["name"]
    check(a["workflow_run"]["id"] == run and a["workflow_run"]["head_sha"] == source, name)
    check(not a["expired"], name)
    raw = fetch("artifacts/" + str(a["id"]) + "/zip")
    check("sha256:" + hashlib.sha256(raw).hexdigest() == a["digest"], name)
    folder = root / name
    folder.mkdir()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for item in z.infolist():
            check(pathlib.PurePath(item.filename).name == item.filename and not item.is_dir(), item.filename)
            with (folder / item.filename).open("xb") as file:
                file.write(z.read(item))


if __name__ == "__main__":
    check(os.environ["GITHUB_RUN_ATTEMPT"] == "1" and os.environ["GITHUB_REPOSITORY"] == repo, repo)
    status()
    root.mkdir()
    prefix = "runs/" + str(run)
    collect(run, source, "control", root, True)
    data = json.loads(fetch(prefix + "/artifacts?per_page=100"))
    check(len(data["artifacts"]) == data["total_count"], "Truncated inventory")
    expected = {"k4-v4-calibration"}
    for target in targets:
        expected.update(["k4-lean-" + target, "qa-" + target + "-" + source])
        for lang in ("node", "rust"):
            for mode in ("series", "parallel"):
                for part in ("audit", "wire"):
                    expected.add("-".join(["k4", part, "control", target, lang, mode]))
    records = [a for a in data["artifacts"] if a["name"] in expected]
    check(len(records) == len(expected) == len({a["name"] for a in records}), "Incomplete or ambiguous evidence")
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(download, records))
    original = json.loads((root / "k4-v4-calibration/ledger.json").read_text())
    fresh = json.loads((root / "ledger.json").read_text())
    for field in ("run", "attempt", "sha", "phase", "total_count", "notices"):
        check(original[field] == fresh[field], "changed ledger " + field)
    def references(record):
        return sorted((j["id"], j["name"], j["run_id"], j["head_sha"], j["run_attempt"]) for j in record["jobs"])
    check(references(original) == references(fresh), "changed job identity")
    (root / "artifacts.json").write_text(json.dumps(records))
    status()
