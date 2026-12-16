"""CI only. Stage a wheel and exercise a clean installation without network resolution."""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from stage import build


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", type=Path, required=True)
    parser.add_argument("--require-complete", action="store_true")
    args = parser.parse_args()
    profile = args.profile.resolve()
    fixture = profile / ("omni-fixture.exe" if os.name == "nt" else "omni-fixture")
    with tempfile.TemporaryDirectory(prefix="fabric-python-") as directory:
        root = Path(directory)
        package = root / "installed"
        wheel = build(profile, root, "0.1.0.dev0")
        subprocess.run([sys.executable, "-I", "-m", "pip", "--disable-pip-version-check",
                        "install", "--no-index", "--no-deps", "--target", str(package), str(wheel)],
                       cwd=root, check=True, timeout=90)
        consumer = Path(__file__).resolve().with_name("consumer.py")
        command = [sys.executable, "-I", str(consumer), str(package), str(fixture)]
        if args.require_complete:
            command.append("--require-complete")
        subprocess.run(command, cwd=root, check=True, timeout=90)


if __name__ == "__main__":
    main()
