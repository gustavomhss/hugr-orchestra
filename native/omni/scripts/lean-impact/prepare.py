"""Prepare an isolated Actions checkout. Only read archived dependencies, never publish."""
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
from zipfile import ZipFile

ROOT = Path("native/omni")
DATA = ROOT / "docs/evidence/releases/0.1.0"
TARGET = os.environ["LEAN_TARGET"]
BIN = Path("bin")
RG = {
    "linux-x64-gnu": ("x86_64-unknown-linux-musl.tar.gz", "1c9297be4a084eea7ecaedf93eb03d058d6faae29bbc57ecdaf5063921491599"),
    "darwin-arm64": ("aarch64-apple-darwin.tar.gz", "378e973289176ca0c6054054ee7f631a065874a352bf43f0fa60ef079b6ba715"),
    "darwin-x64": ("x86_64-apple-darwin.tar.gz", "64811cb24e77cac3057d6c40b63ac9becf9082eedd54ca411b475b755d334882"),
    "win32-arm64-msvc": ("aarch64-pc-windows-msvc.zip", "00d931fb5237c9696ca49308818edb76d8eb6fc132761cb2a1bd616b2df02f8e"),
    "win32-x64-msvc": ("x86_64-pc-windows-msvc.zip", "124510b94b6baa3380d051fdf4650eaa80a302c876d611e9dba0b2e18d87493a"),
}


def verified(data, expected):
    actual = sha256(data).hexdigest()
    if actual != expected:
        raise ValueError(f"Unexpected bytes {actual}, required {expected}")
    return data


def source(path):
    # Restore literal Git blobs in the disposable checkout even when core.autocrlf is true.
    blob = subprocess.check_output(["git", "cat-file", "blob", "HEAD:" + path.as_posix()])
    path.write_bytes(blob)
    return blob


def member(archive, name):
    if archive.namelist().count(name) != 1:
        raise ValueError("Absent or ambiguous artifact member " + name)
    return archive.read(name)


def inputs(entry, lock):
    recipe = entry["origin"].get("reconstruction")
    if recipe:
        artifact, digest = recipe["input_artifact_id"], recipe["input_archive_sha256"]
    else:
        artifact, digest = entry["artifact_id"], entry["archive_sha256"]
    url = f"repos/gustavomhss/hugr-orchestra/actions/artifacts/{artifact}/zip"
    data = subprocess.check_output(["gh", "api", url])
    os.environ.pop("GH_TOKEN", None)
    with ZipFile(BytesIO(verified(data, digest))) as archive:
        if not recipe:
            package = member(archive, entry["origin"]["archive_member"])
        else:
            plan = DATA / "windows-x64-reconstruction.json"
            verified(source(plan), recipe["recipe_sha256"])
            source(ROOT / "bindings/node/cli/resolve.cjs")
            originals = Path("originals")
            restored = Path("restored")
            originals.mkdir()
            restored.mkdir()
            pair = [p for p in lock["packages"] if p["origin"].get("reconstruction") == recipe]
            if len(pair) != 2:
                raise ValueError("Expected the main and scoped Windows packages")
            for p in pair:
                name = p["origin"]["previous_package"]
                old = member(archive, "dist/npm/tarballs/" + name)
                (originals / name).write_bytes(verified(old, p["origin"]["previous_sha256"]))
            subprocess.run(["node", ROOT / "scripts/restore-locked-tarballs.cjs", plan, originals, restored], check=True)
            for p in pair:
                verified((restored / p["filename"]).read_bytes(), p["sha256"])
            package = (restored / entry["filename"]).read_bytes()
    return verified(package, entry["sha256"]), artifact, digest


def native(package, entry):
    with tarfile.open(fileobj=BytesIO(package), mode="r:gz") as archive:
        if sorted(archive.getnames()) != sorted("package/" + f["path"] for f in entry["files"]):
            raise ValueError("Unexpected package layout")
        for f in entry["files"]:
            name = f["path"]
            item = archive.getmember("package/" + name)
            if not item.isfile() or Path(name).name != name:
                raise ValueError("Invalid member " + name)
            data = verified(archive.extractfile(item).read(), f["sha256"])
            path = BIN / name
            path.write_bytes(data)
            if os.name != "nt":
                path.chmod(int(f["mode"], 8))


def ripgrep():
    suffix, digest = RG[TARGET]
    name = "ripgrep-15.1.0-" + suffix
    url = "https://github.com/BurntSushi/ripgrep/releases/download/15.1.0/" + name
    raw = subprocess.check_output(["curl", "--fail", "--silent", "--show-error", "--location", url])
    data = BytesIO(verified(raw, digest))
    if name.endswith(".zip"):
        with ZipFile(data) as archive:
            path, = [p for p in archive.namelist() if p.replace(chr(92), "/").split("/")[-1] == "rg.exe"]
            exe = member(archive, path)
            (BIN / "rg.exe").write_bytes(exe)
    else:
        with tarfile.open(fileobj=data, mode="r:gz") as archive:
            path, = [item for item in archive if item.isfile() and item.name.split("/")[-1] == "rg"]
            exe = archive.extractfile(path).read()
            (BIN / "rg").write_bytes(exe)
            (BIN / "rg").chmod(0o755)
    return dict(url=url, archive=digest, binary=sha256(exe).hexdigest())


if __name__ == "__main__":
    if os.environ["GITHUB_RUN_ATTEMPT"] != "1" or TARGET not in RG:
        raise ValueError("Unexpected host or execution attempt")
    lock = json.loads(verified(source(DATA / "scoped-release-lock.json"),
                               "38de83d447d52c5dd93d2a886ecc893ed9af4eea4e757d9b4c6bf0a568d82c75"))
    for file in ("index.js", "npm-names.cjs"):
        source(ROOT / "bindings/node" / file)
    name = ("@gmhs/" if TARGET == "win32-x64-msvc" else "") + "hugr-omni-" + TARGET
    entry, = [p for p in lock["packages"] if p["name"] == name]
    BIN.mkdir()
    Path("empty.gitconfig").write_bytes(b"")
    package, artifact, digest = inputs(entry, lock)
    native(package, entry)
    git = Path(shutil.which("git.exe" if os.name == "nt" else "git")).absolute()
    metadata = dict(target=TARGET, name=name, artifact=artifact, archive=digest, tarball=entry["sha256"],
                    rg=ripgrep(), gitPath=str(git), gitSha256=sha256(git.read_bytes()).hexdigest())
    print(json.dumps(metadata))
    Path("inputs.json").write_text(json.dumps(metadata), encoding="utf8")
