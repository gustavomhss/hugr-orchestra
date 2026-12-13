"""Verify the preceding builder artifacts before allocating a measurement job."""
import hashlib
import io
import json
from pathlib import Path
import subprocess
import zipfile

source = "55573c69ae3328ee4d40e4aade865b8ff6aa1c20"
run = 49141137679
api = "repos/gustavomhss/hugr-orchestra/actions/"
locks = json.loads(Path(__file__).with_name("builds.json").read_text())


def get(path):
    return subprocess.check_output(["gh", "api", api + path], timeout=60)


def require(ok, message):
    if not ok:
        raise ValueError(message)


require(set(locks) == {"darwin-x64", "darwin-arm64", "win32-arm64-msvc", "win32-x64-msvc", "linux-x64-gnu"},
        "incorrect builder set")
origin = json.loads(get(f"runs/{run}"))
require(origin["head_sha"] == source and origin["run_attempt"] == 1, "unexpected source")
for target, lock in locks.items():
    route = "artifacts/" + str(lock["id"])
    metadata = json.loads(get(route))
    require(not metadata["expired"] and metadata["workflow_run"]["id"] == run and
            metadata["name"] == f"qa-{target}-{source}", "unexpected artifact")
    archive = get(route + "/zip")
    require(hashlib.sha256(archive).hexdigest() == lock["zip"], "unexpected archive")
    binary = "omni-qa.exe" if target.startswith("win32-") else "omni-qa"
    with zipfile.ZipFile(io.BytesIO(archive)) as files:
        require(sorted(files.namelist()) == ["SHA256SUMS", "head", binary], "unexpected contents")
        require(files.read("head").decode().strip() == source, "unexpected source stamp")
        require(hashlib.sha256(files.read(binary)).hexdigest() == lock["bin"], "unexpected binary")
    print(target, lock["bin"], flush=True)
