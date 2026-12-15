"""Stage the exact locked Fabric npm tarballs through GitHub Actions OIDC."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import quote
from urllib.request import Request, urlopen
from zipfile import ZipFile


REGISTRY = "https://registry.npmjs.org"
SOURCE_REPOSITORY = "gustavomhss/hugr-orchestra"
MIRROR_REPOSITORY = "gustavomhss/hugr-fabric"
MAIN = "hugr-fabric"
NATIVE = (
    "hugr-fabric-linux-x64-gnu", "hugr-fabric-linux-arm64-gnu",
    "hugr-fabric-linux-x64-musl", "hugr-fabric-linux-arm64-musl",
    "hugr-fabric-darwin-x64", "hugr-fabric-darwin-arm64",
    "@gmhs/hugr-fabric-win32-x64-msvc", "hugr-fabric-win32-arm64-msvc",
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def fail(message):
    raise SystemExit(message)


def load_lock(path):
    data = path.read_bytes()
    record = json.loads(data)
    if record.get("schema") != "hugr-fabric/npm-content-lock@1" or record.get("status") != "locked":
        fail("A newly qualified, locked HuGR - Fabric content manifest is required")
    version = record["version"]
    entries = record["packages"]
    if record["source_repository"] != SOURCE_REPOSITORY:
        fail("Unexpected canonical artifact repository")
    if [entry["name"] for entry in entries] != [*NATIVE, MAIN]:
        fail("The lock must list all eight native packages followed by the main package")
    for entry in entries:
        archive_name = entry["name"].removeprefix("@").replace("/", "-")
        if entry["filename"] != f"{archive_name}-{version}.tgz":
            fail(f"Unexpected filename for {entry['name']}")
    return record, digest(data)


def authorize(record, lock_sha):
    if (os.environ.get("GITHUB_REPOSITORY"), os.environ.get("GITHUB_REF")) != (
        MIRROR_REPOSITORY, "refs/heads/main",
    ):
        fail("The release workflow must run on mirror main")
    if os.environ.get("APPROVED_RELEASE_LOCK_SHA256") != lock_sha:
        fail("The release lock digest is missing or differs from the approved digest")
    binding = json.loads(os.environ.get("RELEASE_SOURCE_BINDING") or "{}")
    if binding.get("content_lock_sha256") != lock_sha:
        fail("The canonical and mirror commits have not been bound to this release lock")
    for field in ("canonical_commit", "mirror_commit", "mirror_tree"):
        if not re.fullmatch(r"[0-9a-f]{40}", binding.get(field, "")):
            fail(f"Invalid integration binding field: {field}")
    token = os.environ.get("GH_TOKEN")
    if not token:
        fail("The release authorization check requires a GitHub credential with Actions read access")
    environment_url = f"https://api.github.com/repos/{MIRROR_REPOSITORY}/environments/npm-release"
    request = Request(environment_url, headers={"Accept": "application/vnd.github+json"})
    request.add_unredirected_header("Authorization", f"Bearer {token}")
    with urlopen(request, timeout=20) as response:
        if response.geturl() != environment_url:
            fail("Unexpected redirect when checking the npm-release environment")
        environment = json.load(response)
    if environment.get("can_admins_bypass") is not False or not any(
        rule["type"] == "required_reviewers" and rule.get("reviewers")
        for rule in environment["protection_rules"]
    ):
        fail("The npm-release environment must require review with administrator bypass disabled")
    mirror = binding["mirror_commit"]
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    if head != mirror:
        fail("The workflow checkout must be the exact mirror commit bound to this release")
    tree = subprocess.check_output(["git", "rev-parse", f"{mirror}^{{tree}}"], text=True).strip()
    message = subprocess.check_output(["git", "show", "-s", "--format=%B", mirror], text=True)
    if tree != binding["mirror_tree"] or message.strip().splitlines()[-1] != (
        f"Orchestra-Commit: {binding['canonical_commit']}"
    ):
        fail("The mirror tree or trailer differs from the integration binding")


def verify_tarball(entry, data):
    if len(data) != entry["bytes"] or digest(data) != entry["sha256"]:
        fail(f"Unexpected tarball bytes for {entry['name']}")


def fetch(record, directory):
    if not os.environ.get("GH_TOKEN"):
        fail("Canonical artifact intake requires a GitHub credential with Actions read access")
    directory.mkdir(mode=0o700, parents=True, exist_ok=False)
    with tempfile.TemporaryDirectory(prefix="fabric-release-intake-") as workspace:
        workdir = Path(workspace)
        for entry in record["packages"]:
            if entry["origin"]["kind"] == "retained_unchanged":
                data = artifact_member(workdir, entry["artifact_id"], entry["archive_sha256"],
                                       entry["origin"]["archive_member"])
                verify_tarball(entry, data)
                (directory / entry["filename"]).write_bytes(data)
        reconstruct_windows_pair(record, workdir, directory)
        for entry in record["packages"]:
            verify_tarball(entry, (directory / entry["filename"]).read_bytes())


def artifact_member(workdir, artifact_id, archive_sha, member):
    artifact = int(artifact_id)
    archive_path = workdir / f"{artifact}.zip"
    if not archive_path.is_file():
        with archive_path.open("xb") as output:
            subprocess.run(
                ["gh", "api", f"repos/{SOURCE_REPOSITORY}/actions/artifacts/{artifact}/zip"],
                stdout=output,
                check=True,
            )
    with archive_path.open("rb") as archive:
        if hashlib.file_digest(archive, "sha256").hexdigest() != archive_sha:
            fail(f"Unexpected bytes for canonical archive {artifact}")
        with ZipFile(archive_path) as archive:
            matches = [entry for entry in archive.infolist() if not entry.is_dir() and entry.filename == member]
            if len(matches) != 1:
                fail(f"Canonical archive {artifact} has an unexpected package member: {member}")
            return archive.read(matches[0])


def reconstruct_windows_pair(record, workdir, directory):
    entries = [entry for entry in record["packages"] if entry["origin"]["kind"] == "reconstructed_exact_bytes"]
    if {entry["name"] for entry in entries} != {MAIN, "@gmhs/hugr-fabric-win32-x64-msvc"}:
        fail("The lock must identify the two reconstructed packages")
    origin = entries[0]["origin"]["reconstruction"]
    if any(entry["origin"]["reconstruction"] != origin for entry in entries):
        fail("The reconstructed packages must use the same verified recipe")
    root = Path(__file__).resolve().parent.parent
    recipe_path = root / "docs/evidence/releases/hugr-fabric/0.1.0/windows-x64-reconstruction.json"
    recipe_bytes = recipe_path.read_bytes()
    if digest(recipe_bytes) != origin["recipe_sha256"]:
        fail("The Windows x64 reconstruction recipe differs from the release lock")
    recipe = json.loads(recipe_bytes)
    expected = {entry["filename"]: entry["sha256"] for entry in entries}
    if (recipe["source"] != record["candidate_source"]
            or {item["filename"]: item["sha256"] for item in recipe["packages"]} != expected):
        fail("The reconstruction recipe targets different tarball bytes")
    originals = workdir / "originals"
    originals.mkdir()
    for entry in entries:
        previous = entry["origin"]["previous_package"]
        data = artifact_member(workdir, origin["input_artifact_id"],
                               origin["input_archive_sha256"], f"dist/npm/tarballs/{previous}")
        if digest(data) != entry["origin"]["previous_sha256"]:
            fail(f"Original tarball differs from the release lock: {previous}")
        (originals / previous).write_bytes(data)
    subprocess.run(["node", str(root / "scripts/restore-locked-tarballs.cjs"),
                    str(recipe_path), str(originals), str(directory)], check=True)


def posted_version(entry, version):
    name = entry["name"]
    headers = {"Accept": "application/json", "Cache-Control": "no-cache"}
    with urlopen(Request(f"{REGISTRY}/{quote(name, safe='@')}", headers=headers), timeout=20) as response:
        packument = json.load(response)
    if packument["name"] != name:
        fail(f"Unexpected registry identity for {name}")
    published = packument["versions"].get(version)
    if published is None:
        return False
    if not published["dist"].get("attestations", {}).get("provenance"):
        fail(f"{name}@{version} has no registry provenance")
    basename = name.rsplit("/", 1)[-1]
    tarball_url = f"{REGISTRY}/{name}/-/{basename}-{version}.tgz"
    if published["dist"]["tarball"] != tarball_url:
        fail(f"Unexpected registry tarball URL for {name}")
    with urlopen(tarball_url, timeout=30) as response:
        verify_tarball(entry, response.read(entry["bytes"] + 1))
    return True


def stage(record, directory, phase):
    oidc_env = ("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "ACTIONS_ID_TOKEN_REQUEST_URL")
    if not all(os.environ.get(name) for name in oidc_env):
        fail("GitHub Actions OIDC is required for npm staging")
    auth_variables = {"NODE_AUTH_TOKEN", "NPM_TOKEN", "NPM_ID_TOKEN", "GH_TOKEN"}
    clean_env = {
        key: value for key, value in os.environ.items()
        if not key.lower().startswith("npm_config_") and key not in auth_variables
    }
    entries = record["packages"]
    for entry in entries:
        verify_tarball(entry, (directory / entry["filename"]).read_bytes())
    published = {entry["name"]: posted_version(entry, record["version"]) for entry in entries}
    native_ready = all(published[entry["name"]] for entry in entries[:-1])
    if not native_ready and (phase == "main" or published[MAIN]):
        fail("The eight native registry tarballs must match the lock before staging the main package")
    selected = entries[:-1] if phase == "native" else entries[-1:]
    with tempfile.TemporaryDirectory() as clean_workdir:
        user_config = Path(clean_workdir) / "user.npmrc"
        global_config = Path(clean_workdir) / "global.npmrc"
        user_config.touch(mode=0o600)
        global_config.touch(mode=0o600)
        clean_env.update(NPM_CONFIG_USERCONFIG=str(user_config),
                         NPM_CONFIG_GLOBALCONFIG=str(global_config))
        for entry in selected:
            if published[entry["name"]]:
                print(f"Already published with the approved hash: {entry['name']}", flush=True)
                continue
            subprocess.run(
                ["npm", "stage", "publish", str((directory / entry["filename"]).resolve()),
                 f"--registry={REGISTRY}", "--access=public", "--ignore-scripts", "--provenance", "--json"],
                cwd=clean_workdir,
                env=clean_env,
                check=True,
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for command in ("authorize", "fetch", "stage"):
        subparser = commands.add_parser(command)
        subparser.add_argument("lock", type=Path)
        if command in {"fetch", "stage"}:
            subparser.add_argument("directory", type=Path)
        if command == "stage":
            subparser.add_argument("phase", choices=("native", "main"))
    args = parser.parse_args()
    record, lock_sha = load_lock(args.lock)
    if args.command == "authorize":
        authorize(record, lock_sha)
    elif args.command == "fetch":
        fetch(record, args.directory)
    else:
        stage(record, args.directory, args.phase)


if __name__ == "__main__":
    main()
