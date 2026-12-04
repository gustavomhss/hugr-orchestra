"""Stage the exact locked Omni npm tarballs through GitHub Actions OIDC."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import quote
from urllib.request import Request, urlopen
from zipfile import ZipFile


REGISTRY = "https://registry.npmjs.org"
SOURCE_REPOSITORY = "gustavomhss/hugr-orchestra"
MIRROR_REPOSITORY = "gustavomhss/hugr-omni"
MAIN = "hugr-omni"
NATIVE = (
    "hugr-omni-linux-x64-gnu", "hugr-omni-linux-arm64-gnu",
    "hugr-omni-linux-x64-musl", "hugr-omni-linux-arm64-musl",
    "hugr-omni-darwin-x64", "hugr-omni-darwin-arm64",
    "@gmhs/hugr-omni-win32-x64-msvc", "hugr-omni-win32-arm64-msvc",
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def fail(message):
    raise SystemExit(message)


def load_lock(path):
    data = path.read_bytes()
    record = json.loads(data)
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
    environment_url = f"https://api.github.com/repos/{MIRROR_REPOSITORY}/environments/npm-release"
    with urlopen(environment_url, timeout=20) as response:
        environment = json.load(response)
    if not any(rule["type"] == "required_reviewers" and rule.get("reviewers")
               for rule in environment["protection_rules"]):
        fail("The npm-release environment must have required reviewers")
    mirror = record["mirror_commit"]
    subprocess.run(["git", "merge-base", "--is-ancestor", mirror, "HEAD"], check=True)
    tree = subprocess.check_output(["git", "rev-parse", f"{mirror}^{{tree}}"], text=True).strip()
    message = subprocess.check_output(["git", "show", "-s", "--format=%B", mirror], text=True)
    if tree != record["omni_tree"] or message.strip().splitlines()[-1] != (
        f"Orchestra-Commit: {record['canonical_commit']}"
    ):
        fail("The qualified mirror commit differs from the release lock")


def verify_tarball(entry, data):
    if len(data) != entry["bytes"] or digest(data) != entry["sha256"]:
        fail(f"Unexpected tarball bytes for {entry['name']}")


def fetch(record, directory):
    if not os.environ.get("GH_TOKEN"):
        fail("Canonical artifact intake requires a GitHub credential with Actions read access")
    directory.mkdir(mode=0o700, parents=True, exist_ok=False)
    archives = {}
    for entry in record["packages"]:
        artifact = int(entry["artifact_id"])
        if artifact not in archives:
            archive_path = directory / f"{artifact}.zip"
            with archive_path.open("wb") as output:
                subprocess.run(
                    ["gh", "api", f"repos/{SOURCE_REPOSITORY}/actions/artifacts/{artifact}/zip"],
                    stdout=output,
                    check=True,
                )
            with archive_path.open("rb") as archive:
                archives[artifact] = (archive_path, hashlib.file_digest(archive, "sha256").hexdigest())
        archive_path, archive_sha = archives[artifact]
        if archive_sha != entry["archive_sha256"]:
            fail(f"Unexpected bytes for canonical archive {artifact}")
        with ZipFile(archive_path) as archive:
            matches = [
                member for member in archive.infolist()
                if not member.is_dir() and Path(member.filename).name == entry["filename"]
            ]
            if len(matches) != 1 or matches[0].file_size != entry["bytes"]:
                fail(f"Canonical archive {artifact} has an unexpected package member")
            data = archive.read(matches[0])
        verify_tarball(entry, data)
        (directory / entry["filename"]).write_bytes(data)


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
    clean_env.update(NPM_CONFIG_USERCONFIG=os.devnull, NPM_CONFIG_GLOBALCONFIG=os.devnull)
    entries = record["packages"]
    for entry in entries:
        verify_tarball(entry, (directory / entry["filename"]).read_bytes())
    published = {entry["name"]: posted_version(entry, record["version"]) for entry in entries}
    native_ready = all(published[entry["name"]] for entry in entries[:-1])
    if not native_ready and (phase == "main" or published[MAIN]):
        fail("The eight native registry tarballs must match the lock before staging the main package")
    selected = entries[:-1] if phase == "native" else entries[-1:]
    with tempfile.TemporaryDirectory() as clean_workdir:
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
