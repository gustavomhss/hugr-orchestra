#!/usr/bin/env python3
"""Build the Orchestra 0.3.10 promotion receipt from original CI evidence."""

import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import datetime
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit
import re
import shutil
import stat
import subprocess
import sys
import tarfile
import time
import zipfile


REPO = "gustavomhss/hugr-orchestra"
VERSION = "0.3.10"
BRANCH = f"release-{VERSION}"
BASELINE_DMG = "71865950ff0fcf36b867e9ac0fdc2e403ce872b2d8d87318a729399405f93a8d"
SHA1 = r"[0-9a-f]{40}"
SHA256 = r"[0-9a-f]{64}"
BUN_VALIDATORS = (
    "script/release-artifact-identity.ts",
    "packages/script/src/release-artifact-identity.ts",
    "packages/script/src/desktop-feed.ts",
    "packages/script/src/models-snapshot.ts",
    "packages/script/src/test-stability.ts",
)
CLI_TARGETS = (
    "linux-x64-baseline", "linux-arm64", "darwin-arm64", "darwin-x64-baseline",
    "windows-x64-baseline", "windows-arm64", "linux-x64-baseline-musl", "linux-arm64-musl",
)
DESKTOP_TARGETS = ("mac-arm64", "mac-x64", "win-x64", "win-arm64", "linux-x64")
RUN_FILES = {
    "cli": "release-cli.yml", "desktop": "release-desktop.yml",
    "distribution": "distribution-bundle.yml", "full": "test.yml",
    "signed": "omni-desktop-smoke.yml", "intel": "omni-desktop-smoke.yml",
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def api(suffix, paginate=False):
    cmd = ["gh", "api", f"repos/{REPO}/{suffix}"]
    if paginate:
        cmd += ["--paginate", "--slurp"]
    for attempt in range(5):
        result = subprocess.run(cmd, capture_output=True)
        if result.returncode == 0:
            return json.loads(result.stdout)
        error = result.stderr.decode(errors="replace").strip()
        if attempt == 4 or not re.search(r"HTTP 50[234]|timed out|connection reset|unexpected EOF", error, re.IGNORECASE):
            raise ValueError(f"GitHub API request failed for {suffix}: {error}")
        time.sleep(2**attempt)


def git(checkout, *args):
    return subprocess.check_output(["git", "-C", str(checkout), *args])


def verify_freeze(sha):
    target = api(f"git/ref/heads/{BRANCH}")["object"]
    require(target["sha"] == sha and target["type"] == "commit", "Frozen release branch does not identify the requested commit")
    require(api(f"compare/{sha}...dev")["status"] in ("ahead", "identical"), "Frozen commit is outside dev")


def verify_run(run_id, role, expected_sha, expected_branch, workflow, *, require_success=True):
    value = api(f"actions/runs/{run_id}")
    require(value["id"] == run_id and value["head_sha"] == expected_sha and value["head_branch"] == expected_branch
            and value["head_repository"]["full_name"] == REPO and value["repository"]["full_name"] == REPO
            and value["path"] == f".github/workflows/{workflow}"
            and value["event"] == "workflow_dispatch" and value["run_attempt"] > 0,
            f"{role} run {run_id} does not match the candidate qualification identity")
    if require_success:
        require(value["status"] == "completed" and value["conclusion"] == "success",
                f"{role} run {run_id} did not complete successfully")
    return value


def verify_completed_full(run_id, sha):
    for _ in range(40):
        run = verify_run(run_id, "full", sha, BRANCH, RUN_FILES["full"], require_success=False)
        if run["status"] == "completed":
            require(run["conclusion"] == "success", f"Full CI run {run_id} did not complete successfully")
            return run
        print(f"Waiting for full CI run {run_id}, attempt {run['run_attempt']}: {run['status']}", flush=True)
        time.sleep(15)
    raise ValueError(f"Full CI run {run_id} is still pending")


def collect_jobs(run):
    pages = api(f"actions/runs/{run['id']}/jobs?per_page=30&filter=latest", paginate=True)
    jobs = [job for page in pages for job in page["jobs"]]
    require(all(job["run_id"] == run["id"] and job["head_sha"] == run["head_sha"] for job in jobs),
            f"Unexpected job identities for {run['id']}")
    return jobs


def observe(jobs, job_name, step_name, conclusion="success"):
    matched = [job for job in jobs if job["name"] == job_name and job["conclusion"] == "success"]
    require(len(matched) == 1, f"Expected successful job: {job_name}")
    job = matched[0]
    steps = [step for step in job["steps"] if step["name"] == step_name and step["conclusion"] == conclusion]
    require(len(steps) == 1, f"{job_name} step conclusion must be {conclusion}: {step_name}")
    step = steps[0]
    return {
        "runId": job["run_id"], "jobId": job["id"], "attempt": job["run_attempt"], "url": job["html_url"],
        "stepName": step_name, "stepNumber": step["number"], "stepConclusion": conclusion,
        "startedAt": step["started_at"], "completedAt": step["completed_at"],
    }


def producer_checks(runs):
    cli = collect_jobs(runs["cli"])
    desktop = collect_jobs(runs["desktop"])
    signed = collect_jobs(runs["signed"])
    checks = []
    for target in CLI_TARGETS:
        job = f"build ({target})"
        step = "Build the musl CLI in the native Alpine guest" if target.endswith("-musl") else "Require the built version"
        checks.append({"id": f"cli-runtime-version-{target}", "status": "pass", "version": VERSION,
                       "execution": "Executed compiled CLI --version on the producer and required exact version equality.",
                       "evidence": observe(cli, job, step)})
        if target.startswith("darwin"):
            checks.append({"id": f"cli-signature-{target}", "status": "skipped",
                           "evidence": observe(cli, job, "Sign and notarize the macOS binaries", "skipped")})
        if target.startswith("windows"):
            checks.append({"id": f"cli-signature-{target}", "status": "skipped",
                           "evidence": observe(cli, job, "Sign the Windows binaries", "skipped")})
    for target, step in (("linux-x64", "Pack npm packages and run the packed Linux CLI"),
                         ("alpine-musl", "Run the packed musl CLI in Alpine")):
        checks.append({"id": f"cli-installed-npm-{target}", "status": "pass", "version": VERSION,
                       "execution": "Installed and ran --version through the final npm wrapper and platform package.",
                       "evidence": observe(cli, "assemble", step)})
    for target in DESKTOP_TARGETS:
        job = f"build ({target})"
        checks.append({"id": f"desktop-feed-configuration-{target}", "status": "pass",
                       "evidence": observe(desktop, job, "Require the packaged app to read the desktop-latest feed")})
        if target.startswith("mac"):
            checks.append({"id": f"desktop-signature-gatekeeper-notarization-{target}", "status": "pass",
                           "evidence": observe(desktop, job, "Verify the macOS signature, Gatekeeper assessment and notarization")})
        if target.startswith("win"):
            checks.append({"id": f"desktop-windows-signature-{target}", "status": "skipped",
                           "evidence": observe(desktop, job, "Verify the Windows signatures", "skipped")})
    checks.append({"id": "desktop-final-feed-metadata", "status": "pass",
                   "evidence": observe(desktop, "feed", "Assemble and verify the update feed and checksums")})
    signed_job = "signed Apple Silicon Desktop global Lean"
    lean_step = observe(signed, signed_job, "Run Lean on and off through the same signed Desktop")
    upgrade_step = observe(signed, signed_job, "Rehearse the native macOS update with the original ZIP")
    return checks, lean_step, upgrade_step


def artifact_inventory(run):
    pages = api(f"actions/runs/{run['id']}/artifacts?per_page=100", paginate=True)
    return [artifact for page in pages for artifact in page["artifacts"]]


def select_artifact(artifacts, run, name):
    matches = [artifact for artifact in artifacts if artifact["name"] == name and not artifact["expired"]]
    require(len(matches) == 1, f"Expected exactly one intact {name} artifact from {run['id']}")
    artifact = matches[0]
    origin = artifact["workflow_run"]
    require(origin["id"] == run["id"] and origin["head_branch"] == run["head_branch"]
            and origin["head_repository_id"] == run["head_repository"]["id"] and origin["head_sha"] == run["head_sha"]
            and artifact["size_in_bytes"] > 0 and re.fullmatch(f"sha256:{SHA256}", artifact["digest"]),
            f"Unexpected artifact provenance for {name}")
    return artifact


def digests(file):
    sha256, sha512, size = hashlib.sha256(), hashlib.sha512(), 0
    with file.open("rb") as reader:
        while chunk := reader.read(1024 * 1024):
            sha256.update(chunk)
            sha512.update(chunk)
            size += len(chunk)
    return {"size": size, "sha256": sha256.hexdigest(), "sha512": base64.b64encode(sha512.digest()).decode()}


def fetch_artifact(item, out, provenance):
    artifact, relative = item
    destination = out / relative
    destination.mkdir(parents=True, exist_ok=True)
    cache_root = os.environ.get("ORCHESTRA_0310_ARTIFACT_CACHE")
    archive_name = f"{artifact['id']}-{artifact['digest'].removeprefix('sha256:')}.zip"
    cached = Path(cache_root) / archive_name if cache_root else None
    from_cache = cached is not None and cached.is_file()
    temporary = cached if from_cache else out / f"{artifact['id']}.zip"
    verb = "Reading and verifying" if from_cache else "Downloading"
    print(f"{verb} {artifact['name']} ({artifact['id']})", file=sys.stderr, flush=True)
    try:
        if not from_cache:
            with temporary.open("xb") as stream:
                subprocess.run(["gh", "api", f"repos/{REPO}/actions/artifacts/{artifact['id']}/zip"],
                               stdout=stream, check=True)
        verified = digests(temporary)
        require(verified["size"] == artifact["size_in_bytes"]
                and f"sha256:{verified['sha256']}" == artifact["digest"],
                f"GitHub artifact archive does not match its recorded identity: {artifact['name']}")
        members = []
        with zipfile.ZipFile(temporary) as archive:
            for entry in archive.infolist():
                member = PurePosixPath(entry.filename)
                require(not member.is_absolute() and member.parts and ".." not in member.parts
                        and "\\" not in entry.filename and "\x00" not in entry.orig_filename,
                        f"Invalid path in artifact {artifact['name']}")
                target = destination.joinpath(*member.parts)
                mode = stat.S_IFMT(entry.external_attr >> 16)
                if entry.is_dir():
                    require(mode in (0, stat.S_IFDIR), f"Invalid directory in artifact {artifact['name']}")
                    target.mkdir(parents=True, exist_ok=True)
                    continue
                require(mode in (0, stat.S_IFREG), f"Unexpected archive member type in {artifact['name']}")
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(entry) as source, target.open("xb") as sink:
                    shutil.copyfileobj(source, sink)
                members.append(member.as_posix())
        require(members, f"Empty artifact {artifact['name']}")
    finally:
        if not from_cache:
            temporary.unlink(missing_ok=True)
    provenance.append({
        "id": artifact["id"], "name": artifact["name"], "runId": artifact["workflow_run"]["id"],
        "destination": relative, "size": verified["size"], "sha256": verified["sha256"],
        "apiUrl": artifact["url"], "members": sorted(members),
    })


def read_json(file):
    return json.loads(file.read_text(encoding="utf-8"))


def signed_observations(root, sha, tree, desktop, signed, proof_sha):
    build, lean, upgrade = (read_json(root / name) for name in
                           ("build.json", "lean-global.json", "lean-release-upgrade.json"))
    proof_run, desktop_run = str(signed["id"]), str(desktop["id"])
    require(build["sourceSHA"] == lean["sourceSHA"] == upgrade["source"] == sha and build["sourceTree"] == lean["sourceTree"] == tree
            and build["version"] == upgrade["version"] == VERSION and build["proofRun"] == lean["run"] == upgrade["run"] == proof_run
            and build["proofSHA"] == proof_sha and build["producerRun"] == upgrade["desktopProducerRun"] == desktop_run
            and build["producerAttempt"] == str(desktop["run_attempt"]) and build["os"] == lean["platform"] == "darwin"
            and build["arch"] == lean["arch"] == "arm64" and all(build["checks"].get(check) == "pass" for check in
                ("notarization", "installerSignature", "signature", "gatekeeper", "bundleVersion", "architecture")),
            "Signed installer evidence does not identify this candidate and producer")
    require(build["installer"] == "orchestra-desktop-mac-arm64.dmg" and build["installerBytes"] > 0
            and re.fullmatch(SHA256, build["installerSha256"]), "Missing signed installer byte identity")
    require(lean["status"] == lean["cleanup"] == "pass" and lean["command"] == "git status"
            and lean["offBytes"] - lean["onBytes"] == 65 and lean["onBytes"] > 0
            and lean["failureExact"] is True and lean["failureExit"] == 129 and lean["failureBytes"] > 0
            and lean["desktopPID"] > 0 and lean["sidecarPID"] > 0 and lean["desktopPID"] != lean["sidecarPID"]
            and lean["bundledLeanEnabled"] is False and all(lean[name] is True for name in
                ("packaged", "visibleWindow", "defaultShell", "cleanLaunchPath")),
            "Signed Desktop Lean A/B did not prove the expected behavior")
    require(upgrade["status"] == upgrade["cleanup"] == "pass" and upgrade["baselineVersion"] == "0.3.9"
            and upgrade["dmgSha256"] == BASELINE_DMG and upgrade["zipBytes"] > 0
            and upgrade["counts"]["feed"] > 0 and upgrade["counts"]["zip"] > 0
            and upgrade["beforePID"] > 0 and upgrade["afterPID"] > 0 and upgrade["beforePID"] != upgrade["afterPID"]
            and upgrade["signing"]["teamID"] == build["teamID"] and bool(build["teamID"]),
            "Signed in-place upgrade did not prove an isolated exact ZIP installation and relaunch")
    for key in ("executableSha256", "archiveSha256"):
        require(build[key] == lean[key] == upgrade[key] and re.fullmatch(SHA256, build[key]),
                f"Signed DMG launch and ZIP relaunch package mismatch: {key}")
    return build, lean, upgrade


def checksum_manifest(path):
    entries = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        match = re.fullmatch(f"({SHA256}) [ *]([^/]+)", line)
        require(match and match[2] not in entries, f"Invalid checksum manifest {path}: {line}")
        entries[match[2]] = match[1]
    return entries


def verify_assets(publication, build, upgrade):
    measured = {file.relative_to(publication).as_posix(): digests(file)
                for file in sorted(publication.rglob("*")) if file.is_file()}
    for domain, kinds, manifest in (("cli", (".tar.gz",), "cli/SHA256SUMS"),
                                    ("desktop", (".dmg", ".zip", ".exe", ".AppImage", ".deb", ".rpm"), "feed/SHA256SUMS")):
        expected = {Path(name).name: row["sha256"] for name, row in measured.items()
                    if name.startswith(f"{domain}/") and name.endswith(kinds)}
        require(expected and checksum_manifest(publication / manifest) == expected, f"Original producer checksums mismatch: {manifest}")
    dmg = measured["desktop/orchestra-desktop-mac-arm64.dmg"]
    require(dmg["size"] == build["installerBytes"] and dmg["sha256"] == build["installerSha256"], "Signed Lean installer differs from publication bytes")
    mac_zip = measured["desktop/orchestra-desktop-mac-arm64.zip"]
    require(mac_zip["size"] == upgrade["zipBytes"] and mac_zip["sha512"] == upgrade["zipSha512"], "Rehearsed update ZIP differs from publication bytes")
    files = [{"path": name, "size": row["size"], "sha256": row["sha256"]} for name, row in measured.items()]
    packages = []
    for src, identity in measured.items():
        if not src.startswith("cli/npm-packs/") or not src.endswith(".tgz"):
            continue
        with tarfile.open(publication / src, "r:gz") as archive:
            members = [member for member in archive.getmembers() if member.name == "package/package.json"]
            require(len(members) == 1 and members[0].isfile() and members[0].size <= 1024 * 1024, f"Invalid npm metadata in {src}")
            with archive.extractfile(members[0]) as stream:
                npm = json.load(stream)
        require(npm["version"] == VERSION and npm["name"] in ("@humanguardrail/cli", *(f"@humanguardrail/cli-{target}" for target in CLI_TARGETS))
                and Path(src).name == f"{npm['name'][1:].replace('/', '-')}-{VERSION}.tgz", f"Unexpected npm metadata in {src}")
        packages.append({"path": src, "name": npm["name"], "version": VERSION, "size": identity["size"],
                         "sha256": identity["sha256"], "integrity": f"sha512-{identity['sha512']}"})
    require(len({package["name"] for package in packages}) == len(CLI_TARGETS) + 1, "Incomplete npm identities")
    return files, packages


def intel_observations(root, sha, tree, desktop, intel, proof_sha, team_id, files):
    build = read_json(root / "build.json")
    lean = read_json(root / "lean-global.json")
    installer = "orchestra-desktop-mac-x64.dmg"
    asset = next(row for row in files if row["path"] == f"desktop/{installer}")
    require(build["sourceSHA"] == lean["sourceSHA"] == sha and build["sourceTree"] == lean["sourceTree"] == tree
            and build["proofSHA"] == proof_sha and build["producerRun"] == str(desktop["id"])
            and build["proofRun"] == lean["run"] == str(intel["id"])
            and build["arch"] == lean["arch"] == "x64" and build["os"] == lean["platform"] == "darwin"
            and build["version"] == VERSION and build["installer"] == installer
            and build["installerSha256"] == asset["sha256"] and build["installerBytes"] == asset["size"]
            and build["teamID"] == team_id and all(build["checks"].get(check) == "pass" for check in
                ("notarization", "installerSignature", "signature", "gatekeeper", "bundleVersion", "architecture")),
            "Signed Intel installer evidence does not identify this candidate and producer")
    require(lean["status"] == lean["cleanup"] == "pass" and lean["visibleWindow"] is True
            and lean["command"] == "git status" and lean["offBytes"] - lean["onBytes"] == 65
            and lean["failureExit"] == 129 and lean["failureExact"] is True,
            "Signed Intel Desktop Lean proof did not pass")
    evidence = observe(collect_jobs(intel), "signed Intel Desktop global Lean preflight",
                       "Run Lean on and off through the same signed Desktop")
    return {"id": "desktop-signed-lean-intel", "status": "pass", "version": VERSION, "evidence": evidence,
            "installerSha256": asset["sha256"], "observations": {key: lean[key] for key in
                ("command", "onBytes", "offBytes", "failureBytes", "failureExit", "failureExact", "visibleWindow")}}


def windows_observations(root, files, run, desktop, sha, architectures):
    jobs = collect_jobs(run)
    assets = {row["path"]: row["sha256"] for row in files}
    checks = []
    for arch in architectures:
        machine = {"x64": 0x8664, "arm64": 0xAA64}[arch]
        installer = f"orchestra-desktop-win-{arch}.exe"
        install = read_json(root / arch / "install.json")
        runtime = read_json(root / arch / "runtime.json")
        renderer = urlsplit(runtime["renderer"])
        renderer_state = runtime["rendererState"]
        require(install["sourceSHA"] == sha and int(install["producerRun"]) == desktop["id"]
                and install["installer"] == installer and install["installerSha256"] == assets[f"desktop/{installer}"]
                and install["architecture"] == arch and install["peMachine"] == machine
                and all(install["peFiles"].get(file) == machine for file in ("HuGR Orchestra.exe", "ffmpeg.dll"))
                and install["version"] == VERSION and install["exitCode"] == 0
                and install["signature"] == "NotSigned", f"Windows {arch} installer evidence mismatch")
        require(runtime["sourceSHA"] == sha and int(runtime["producerRun"]) == desktop["id"]
                and int(runtime["run"]) == run["id"] and runtime["installer"] == install and runtime["arch"] == arch
                and runtime["platform"] == "win32" and re.fullmatch(SHA256, runtime["exeSha256"])
                and runtime["installedVersion"] == VERSION and runtime["status"] == "pass"
                and runtime["packaged"] is True and runtime["visibleWindow"] is True and runtime["displays"] > 0
                and (renderer.scheme, renderer.netloc, renderer.path) == ("oc", "renderer", "/index.html")
                and renderer.query in ("", "splash") and renderer_state["url"] == runtime["renderer"]
                and renderer_state["visible"] is True and renderer_state["mounted"] is True
                and renderer_state["loading"] is False and renderer_state["splash"] is False
                and runtime["desktopPID"] > 0 and runtime["sidecarPID"] > 0 and runtime["desktopPID"] != runtime["sidecarPID"]
                and runtime["nativeTool"] == "bash" and runtime["command"] == "git status --porcelain"
                and runtime["nativeToolExit"] == 0 and runtime["isolatedGitOutput"] is True
                and runtime["cleanup"] == "pass", f"Windows {arch} runtime evidence mismatch")
        job = f"Install and exercise the exact Windows {arch} Desktop package"
        checks.append({"id": f"desktop-installed-windows-{arch}", "status": "pass", "version": VERSION,
                       "installation": observe(jobs, job, "Verify installer hash and install with NSIS"),
                       "evidence": observe(jobs, job, "Exercise the installed Desktop GUI and native shell tool"),
                       "observations": runtime})
    return checks


def run_bun(checkout, env, *args):
    subprocess.run(["bun", *args], cwd=checkout, env={**os.environ, **env}, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkout", type=Path, required=True, help="Orchestra checkout containing the candidate commit and unchanged validation scripts")
    parser.add_argument("--out", type=Path, required=True, help="New output directory outside the checkout")
    parser.add_argument("--sha", required=True, help="Exact frozen source commit")
    parser.add_argument("--proof-sha", required=True, help="Exact signed-proof harness commit used by the hosted run")
    parser.add_argument("--proof-branch", choices=("lean-signed-proof", "codex/lean-signed-proof-macos26"),
                        default="lean-signed-proof", help="Reviewed branch executing the exact signed-proof harness")
    for role in RUN_FILES:
        parser.add_argument(f"--{role}-run", required=True, type=int)
    parser.add_argument("--windows-run", required=True, type=int)
    parser.add_argument("--windows-proof-sha", required=True)
    parser.add_argument("--windows-arch", choices=("x64", "both"), default="both")
    args = parser.parse_args()
    windows_arches = ("x64", "arm64") if args.windows_arch == "both" else ("x64",)
    checkout, out = args.checkout.resolve(), args.out.resolve()
    require(all(re.fullmatch(SHA1, sha) for sha in (args.sha, args.proof_sha, args.windows_proof_sha)),
            "Invalid source or proof SHA")
    require(not out.exists() and not out.is_relative_to(checkout), "Output must be a new directory outside the checkout")
    ids = {role: getattr(args, f"{role}_run") for role in (*RUN_FILES, "windows")}
    require(len(set(ids.values())) == len(ids) and all(0 < value < 2**53 for value in ids.values()), "Invalid or duplicate run IDs")
    verify_freeze(args.sha)
    runs = {role: verify_run(ids[role], role, args.sha, BRANCH, RUN_FILES[role])
            for role in ("cli", "desktop", "distribution")}
    runs["full"] = verify_run(ids["full"], "full", args.sha, BRANCH, RUN_FILES["full"], require_success=False)
    runs["signed"] = verify_run(ids["signed"], "signed", args.proof_sha, args.proof_branch, RUN_FILES["signed"])
    runs["intel"] = verify_run(ids["intel"], "intel", args.proof_sha, args.proof_branch, RUN_FILES["intel"])
    runs["windows"] = verify_run(ids["windows"], "windows", args.windows_proof_sha, "windows-desktop-proof", "typecheck.yml")
    checks, lean_step, upgrade_step = producer_checks(runs)
    for file in BUN_VALIDATORS:
        require((checkout / file).read_bytes() == git(checkout, "show", f"{args.sha}:{file}"), f"Local validator differs from frozen source: {file}")
    tree = git(checkout, "rev-parse", f"{args.sha}^{{tree}}").decode().strip()
    inventories = {role: artifact_inventory(runs[role]) for role in ("cli", "desktop", "full", "signed", "intel", "windows")}

    def plan(role, name, target):
        return select_artifact(inventories[role], runs[role], name), target

    proof = plan("signed", f"lean-native-signed-desktop-{args.sha}", "signed")
    scope_file = plan("full", "test-scope", "qualification")
    stability = sorted({artifact["name"] for artifact in inventories["full"]
                        if artifact["name"].startswith("e2e-stability-") and not artifact["expired"]})
    require(stability, "Missing E2E stability artifacts")
    receipts = [plan("full", name, f"qualification/stability/{name}") for name in stability]
    models = [plan(role, "models-dev-snapshot", f"models-{role}") for role in ("cli", "desktop")]
    assets = [plan("cli", "release-assembled", "validated/cli"), plan("desktop", "release-desktop-feed", "validated/feed")]
    assets += [plan("desktop", f"desktop-{target}", "validated/desktop") for target in DESKTOP_TARGETS]

    out.mkdir(parents=True)
    originals = []
    fetch_artifact(proof, out, originals)
    build, lean, upgrade = signed_observations(out / "signed", args.sha, tree, runs["desktop"], runs["signed"], args.proof_sha)
    fetch_artifact(scope_file, out, originals)
    scope = read_json(out / "qualification/test-scope.json")
    platforms, shard_count = scope["e2ePlatforms"], scope["e2eShards"]
    require(scope["sourceSha"] == args.sha and scope["runId"] == ids["full"] and scope["packages"] == ""
            and type(shard_count) is int and shard_count > 0
            and sorted(platforms) == ["linux", "windows"], "Expected full Linux and Windows test scope")
    shards = [f"e2e-{platform}-{part}of{shard_count}" for platform in platforms for part in range(1, shard_count + 1)]
    require(set(stability) == {f"e2e-stability-{shard.removeprefix('e2e-')}" for shard in shards},
            "Wrong set of original stability artifacts")
    for item in [*receipts, *models]:
        fetch_artifact(item, out, originals)
    cli_model_bytes = (out / "models-cli/models-api.json").read_bytes()
    require(cli_model_bytes == (out / "models-desktop/models-api.json").read_bytes(), "Producer model bytes differ")
    model_digest = hashlib.sha256(cli_model_bytes).hexdigest()
    frozen_lock = hashlib.sha256(git(checkout, "show", f"{args.sha}:bun.lock")).hexdigest()
    bun_pin = json.loads(git(checkout, "show", f"{args.sha}:package.json"))["packageManager"].removeprefix("bun@")
    for role in ("cli", "desktop"):
        manifest = read_json(out / f"models-{role}/models-inputs.json")
        require(manifest["lockfileSha256"] == frozen_lock and manifest["bunVersion"] == bun_pin,
                f"{role} model manifest does not bind the frozen lockfile and Bun")
    bun_env = {"VERSION": VERSION, "GITHUB_REPOSITORY": REPO, "GITHUB_SHA": args.sha,
               "CLI_RUN_ID": str(ids["cli"]), "DESKTOP_RUN_ID": str(ids["desktop"]), "QUALIFICATION_RUN_ID": str(ids["distribution"]),
               "FULL_RUN_ID": str(ids["full"]), "VALIDATION_ROOT": str(out), "MODELS_SHA": model_digest,
               "E2E_SHARDS": json.dumps(shards)}
    run_bun(checkout, bun_env, "--eval", """
import { readdir } from "node:fs/promises"
import { verifyReleaseModels } from "./packages/script/src/models-snapshot.ts"
import { requireStableQualification } from "./packages/script/src/test-stability.ts"
const root = process.env.VALIDATION_ROOT
verifyReleaseModels({
  cli: await Bun.file(root + "/models-cli/models-api.json").bytes(),
  cliManifest: await Bun.file(root + "/models-cli/models-inputs.json").json(),
  desktop: await Bun.file(root + "/models-desktop/models-api.json").bytes(),
  desktopManifest: await Bun.file(root + "/models-desktop/models-inputs.json").json(),
  sourceSha: process.env.GITHUB_SHA, version: process.env.VERSION, modelsSnapshotSha256: process.env.MODELS_SHA,
})
const dir = root + "/qualification/stability"
const receipts = await Promise.all((await readdir(dir)).map((name) => Bun.file(dir + "/" + name + "/stability.json").json()))
requireStableQualification(receipts, {sourceSha: process.env.GITHUB_SHA, runId: Number(process.env.FULL_RUN_ID), shards: JSON.parse(process.env.E2E_SHARDS)})
""")
    def fetch_producer(item):
        requested = []
        fetch_artifact(item, out, requested)
        return requested[0]

    with ThreadPoolExecutor(max_workers=3) as downloads:
        originals.extend(downloads.map(fetch_producer, assets))
    files, packages = verify_assets(out / "validated", build, upgrade)
    fetch_artifact(plan("intel", f"lean-native-signed-desktop-{args.sha}", "intel"), out, originals)
    checks.append(intel_observations(out / "intel", args.sha, tree, runs["desktop"], runs["intel"],
                                     args.proof_sha, build["teamID"], files))
    for arch in windows_arches:
        fetch_artifact(plan("windows", f"windows-{arch}-installed-{args.sha}", f"windows/{arch}"), out, originals)
    checks.extend(windows_observations(out / "windows", files, runs["windows"], runs["desktop"], args.sha, windows_arches))

    runs["full"] = verify_completed_full(ids["full"], args.sha)
    clean_receipts = [read_json(out / relative / "stability.json") for _, relative in receipts]
    if scope.get("cold") is True:
        require(all(row["reused"] is False and row["origin"]["sourceSha"] == args.sha
                    and row["origin"]["runId"] == ids["full"] for row in clean_receipts),
                "Cold qualification must execute every E2E shard on the candidate")
    checks.extend([
        {"id": "desktop-signed-lean-arm64", "status": "pass", "version": VERSION, "evidence": lean_step,
         "observations": {name: lean[name] for name in ("command", "onBytes", "offBytes", "failureBytes", "failureExit",
                         "failureExact", "bundledLeanEnabled", "defaultShell", "visibleWindow", "cleanLaunchPath")},
         "installerSha256": build["installerSha256"], "archiveSha256": build["archiveSha256"]},
        {"id": "desktop-signed-in-place-upgrade-arm64", "status": "pass", "version": VERSION, "evidence": upgrade_step,
         "observations": {name: upgrade[name] for name in ("baselineVersion", "dmgSha256", "zipSha512", "zipBytes",
                         "signing", "counts", "beforePID", "afterPID", "executableSha256", "archiveSha256")}},
        {"id": "shared-models-snapshot", "status": "pass", "sha256": model_digest},
        {"id": "distribution-qualification", "status": "pass", "runId": ids["distribution"]},
        {"id": "full-test-scope-and-e2e-stability", "status": "pass", "runId": ids["full"], "scope": scope,
         "cleanShards": len(clean_receipts), "reusedShards": sum(row["reused"] for row in clean_receipts)},
    ])
    receipt = {
        "schemaVersion": 1, "version": VERSION, "sourceSha": args.sha,
        "cliRunId": ids["cli"], "desktopRunId": ids["desktop"], "qualificationRunId": ids["distribution"],
        "fullRunId": ids["full"], "modelsSnapshotSha256": model_digest,
        "validation": {
            "result": "pass", "appVersion": VERSION, "cliVersion": VERSION,
            "completedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
            "method": "Product execution, signing checks, and verification of original artifact bytes ran in GitHub Actions.",
            "checks": checks,
            "signingScope": {"desktopMac": "Developer ID signed and notarized", "desktopWindows": "unsigned",
                             "standaloneCLI": "no release signing requested"},
            "limitations": ["Native in-place update was exercised on Apple Silicon.",
                            f"Windows installed runtime proof covered {', '.join(windows_arches)} in hosted runners with a deterministic loopback model.",
                            "The upgrade rehearsal used the original release ZIP from an isolated feed and did not publish it.",
                            "Windows signing and standalone CLI release signing were skipped."],
        },
        "files": files, "npmPackages": packages,
        "provenance": {
            "runs": [{"runId": run["id"], "workflow": run["path"], "sourceSha": run["head_sha"],
                      "branch": run["head_branch"], "event": run["event"], "status": run["status"],
                      "conclusion": run["conclusion"], "attempt": run["run_attempt"], "url": run["html_url"],
                      "updatedAt": run["updated_at"]} for run in runs.values()],
            "originalArtifacts": originals,
            "e2eReceipts": [{"shard": row["shard"], "runId": row["runId"], "runAttempt": row["runAttempt"],
                            "reused": row["reused"], "inputKey": row.get("inputKey"),
                            "origin": {key: row["origin"][key] for key in
                                       ("sourceSha", "runId", "runAttempt", "executed", "skipped", "flaky", "retried", "attempts")}}
                           for row in clean_receipts],
        },
    }
    pending = out / "VALIDATION.pending.json"
    pending.write_text(json.dumps(receipt, indent=2, sort_keys=False) + "\n", encoding="utf-8")
    run_bun(checkout, bun_env, "script/release-artifact-identity.ts", str(out / "validated"), str(pending))
    verify_freeze(args.sha)
    final = out / "VALIDATION.json"
    pending.rename(final)
    print(f"{final}\nSHA256 {digests(final)['sha256']}")


if __name__ == "__main__":
    try:
        main()
    except (KeyError, ValueError, OSError, subprocess.CalledProcessError) as failure:
        sys.exit(f"Validation stopped: {failure}")
