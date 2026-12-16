"""Install the wheel offline, relocate it, upgrade, and roll back in clean processes."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from stage import CATALOG, build, layout


def digest(path: Path) -> str:
    with path.open('rb') as src:
        h = hashlib.sha256()
        for block in iter(lambda: src.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def install(root: Path, wheel: Path, package: Path) -> None:
    staged = root / "stage"
    subprocess.run([sys.executable, "-I", "-m", "pip", "--disable-pip-version-check",
                    "install", "--no-index", "--no-deps", "--no-compile", "--no-cache-dir",
                    "--target", str(staged), str(wheel)], cwd=root, check=True, timeout=90)
    # Relocate only this private staging tree. Keep the last installation until
    # the incoming wheel has installed, independent of pip's upgrade heuristics.
    if package.exists():
        package.rename(root / "retired")
    staged.rename(package)
    if (root / "retired").exists():
        shutil.rmtree(root / "retired")


def run(root: Path, package: Path, fixture: Path, *opts: str) -> None:
    env = os.environ.copy()
    env.pop("HUGR_FABRIC_SUPERVISOR", None)
    subprocess.run([sys.executable, "-I", str(root / 'consumer.py'), str(package), str(fixture), *opts],
                   cwd=root, env=env, check=True, timeout=90)


def identity(profile: Path, version: str) -> dict:
    stem, tag, lib, supervisor = layout(version)
    source = HERE / "hugr_fabric"
    inputs = [HERE / "stage.py", HERE / "observer.py", *sorted(CATALOG.glob("*.json")),
              *(p for p in sorted(source.iterdir()) if p.suffix in {".py", ".pyi"} or p.name == "py.typed")]
    return {
        "wheel": f"{stem}-{tag}.whl",
        "revision": os.getenv("HUGR_PROOF_HEAD") or os.getenv("GITHUB_SHA"),
        "run": os.getenv("GITHUB_RUN_ID"), "attempt": os.getenv("GITHUB_RUN_ATTEMPT"),
        "inputs": {f"{p.parent.name}/{p.name}": digest(p) for p in inputs},
        "native": {name: digest(profile / name) for name in (lib, supervisor)},
    }


def preserve(profile: Path, wheel: Path, info: dict) -> None:
    # Publish the receipt last. A partial replacement must never authorize use.
    store = profile / "fabric-python"
    store.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=store) as tmp:
        copy = Path(tmp) / wheel.name
        shutil.copyfile(wheel, copy)
        if digest(copy) != info["sha256"]:
            raise RuntimeError("Wheel changed during staging")
        receipt = Path(tmp) / "candidate.json"
        receipt.write_text(json.dumps(info, sort_keys=True), encoding="utf-8")
        os.replace(copy, store / wheel.name)
        os.replace(receipt, store / receipt.name)


def observer_wheel(profile: Path, root: Path, args: argparse.Namespace) -> tuple[Path, str]:
    store = profile / "fabric-python"
    receipt = store / "candidate.json"
    # The full workspace gate always follows the installed matrix. A focused
    # test with just the native binaries can still stage a standalone client.
    required = args.reuse or "FABRIC_CUT_ATTEMPT" in os.environ
    if not required and not store.exists():
        wheel = build(profile, root, args.version)
        print("FABRIC_PYTHON_OBSERVER_SOURCE=standalone")
        return wheel, digest(wheel)
    info = json.loads(receipt.read_text(encoding="utf-8"))
    expected = identity(profile, args.version)
    wheel = root / expected["wheel"]
    shutil.copyfile(store / wheel.name, wheel)
    sha = digest(wheel)
    if info != {**expected, "sha256": sha, "bytes": wheel.stat().st_size}:
        raise RuntimeError("Observer wheel differs from the installed matrix candidate")
    print("FABRIC_PYTHON_OBSERVER_SOURCE=matrix")
    return wheel, sha


def qualify(profile: Path, root: Path, args: argparse.Namespace) -> None:
    if args.observer_dir:
        wheel, sha = observer_wheel(profile, root, args)
        directory = args.observer_dir.resolve()
        if directory.exists() and any(directory.iterdir()):
            raise ValueError("Use a new, private directory for the installed observer")
        directory.mkdir(parents=True, exist_ok=True)
        # pip stages on the destination volume, which can differ from TEMP on Windows.
        with tempfile.TemporaryDirectory(dir=directory) as work:
            install(Path(work), wheel, directory / "installed")
        shutil.copy2(HERE / "observer.py", directory)
        if digest(wheel) != sha:
            raise RuntimeError("Observer wheel changed during installation")
        print("FABRIC_PYTHON_OBSERVER_SHA256=" + sha)
        return

    info = identity(profile, args.version)
    wheel = build(profile, root, args.version)
    package = root / "installed"
    previous = args.previous_wheel.resolve() if args.previous_wheel else build(profile, root, "0.1.0.dev0")
    if previous == wheel:
        raise ValueError("Previous and candidate wheel must have distinct versions")
    fixture = root / ("omni-fixture.exe" if os.name == "nt" else "omni-fixture")
    shutil.copy2(profile / fixture.name, fixture)
    shutil.copy2(HERE / "consumer.py", root)
    prior = digest(previous)
    candidate = digest(wheel)
    install(root, previous, package)
    run(root, package, fixture, "--smoke")
    install(root, wheel, package)
    run(root, package, fixture)

    # Mix actual binaries from two different roles. The SDK must reject the
    # installed pair before a child can make the requested pidlog entry.
    native = package / "hugr_fabric" / "_native"
    binaries = sorted(path for path in native.iterdir() if path.is_file())
    if len(binaries) != 2:
        raise RuntimeError("Expected the ABI and supervisor in the wheel")
    for path in binaries:
        if digest(path) != digest(profile / path.name):
            raise RuntimeError(f"Unexpected installed component {path.name}")
        saved = root / path.name
        path.rename(saved)
        shutil.copy2(fixture, path)
        run(root, package, fixture, "--incompatible")
        os.replace(saved, path)
    if digest(previous) != prior or digest(wheel) != candidate:
        raise RuntimeError("Wheel changed during qualification")
    install(root, previous, package)
    run(root, package, fixture, "--smoke")
    if info != identity(profile, args.version):
        raise RuntimeError("Wheel inputs changed during qualification")
    info.update(sha256=candidate, bytes=wheel.stat().st_size)
    preserve(profile, wheel, info)
    print("FABRIC_PYTHON_RECEIPT=" + json.dumps({
        "sha256": candidate, "bytes": info["bytes"], "previous_sha256": prior,
        "wheel": wheel.name, "revision": info["revision"], "native": info["native"],
        "previous_source": "provided" if args.previous_wheel else "same_native_candidate",
        "order": [previous.name, wheel.name, previous.name],
        "cases": ["offline", "relocation", "concurrent_waits", "cancel_wait",
                  "mixed_supervisor", "mixed_abi", "package_rollback"],
    }, separators=(",", ":")))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", type=Path, required=True)
    parser.add_argument("--require-complete", action="store_true", help="Require all ABI slots (always enabled)")
    parser.add_argument("--version", default="0.1.0.dev1")
    parser.add_argument("--previous-wheel", type=Path)
    parser.add_argument("--observer-dir", type=Path)
    parser.add_argument("--reuse", action="store_true", help="Require an existing matrix wheel for the observer")
    args = parser.parse_args()
    if args.reuse and not args.observer_dir:
        parser.error("--reuse requires --observer-dir")
    with tempfile.TemporaryDirectory(prefix="fabric-python-") as directory:
        qualify(args.profile.resolve(), Path(directory), args)


if __name__ == "__main__":
    main()
