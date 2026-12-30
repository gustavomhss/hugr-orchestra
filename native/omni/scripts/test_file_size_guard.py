#!/usr/bin/env python3
"""Teeth for scripts/file-size-guard.py: plant every defect class it claims to catch.

Run: python3 scripts/test_file_size_guard.py
"""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

GUARD = Path(__file__).resolve().parent / "file-size-guard.py"


def repo(files: dict, fabric: str = ""):
    """A git repo holding `files`, with the guard copied (untracked) to `<fabric>/scripts/`, as it sits in fabric."""
    root = Path(tempfile.mkdtemp(prefix="fsg-"))
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    for name, content in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content if isinstance(content, bytes) else content.encode())
    if files:
        subprocess.run(["git", "add", "-A"], cwd=root, check=True)
    guard = root / fabric / "scripts" / GUARD.name
    guard.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(GUARD, guard)
    return root, guard


def run(root: Path, guard: Path):
    # Run from the repo's top level: the guard must scan its own root whatever the caller's directory is.
    out = subprocess.run([sys.executable, str(guard)], cwd=root, capture_output=True, text=True)
    return out.returncode, out.stdout


def lines(n: int, end_newline: bool = True) -> str:
    body = "\n".join(f"x{i}" for i in range(n))
    return body + ("\n" if end_newline else "")


NESTED = "native/omni"

CASES = [
    # (name, files, expected exit code, text that must appear in the output[, fabric root inside the repo])
    ("400 lines passes", {"src/a.rs": lines(400)}, 0, "sweet 1"),
    ("401 lines fails and names the file", {"src/big.rs": lines(401)}, 1, "FAIL   401  src/big.rs"),
    ("C is code", {"runtime/client.c": lines(401)}, 1, "FAIL   401  runtime/client.c"),
    ("headers are code", {"runtime/api.h": lines(401)}, 1, "FAIL   401  runtime/api.h"),
    ("SQL is code", {"runtime/schema.sql": lines(401)}, 1, "FAIL   401  runtime/schema.sql"),
    ("no trailing newline still counts the last line",
     {"src/a.py": lines(401, end_newline=False)}, 1, "FAIL   401  src/a.py"),
    ("documents are not checked",
     {"PLAN.md": lines(5000), "data.json": lines(5000), "docs/evidence/trace.csv": lines(5000),
      "src/a.ts": lines(10)}, 0, "fail 0"),
    ("extensionless shebang script is code",
     {"scripts/tool": "#!/bin/sh\n" + lines(700), "src/a.rs": lines(1)}, 1, "scripts/tool"),
    ("unclassified extension is broken, named", {"src/a.rs": lines(1), "x.weird": "1\n"}, 2, "x.weird"),
    ("empty repo is broken, not a pass", {}, 2, "returned no files"),
    ("only documents is broken, not a pass", {"README.md": "hi\n"}, 2, "zero code files"),
    # Inside a host repo (Orchestra's native/omni) the guard scans its own subtree and nothing else.
    ("nested: a big file outside the fabric root is not ours",
     {"src/huge.ts": lines(5000), "x.weird": "1\n", f"{NESTED}/src/a.rs": lines(10)}, 0, "1 code files checked", NESTED),
    ("nested: a big file inside the fabric root fails, named from the root",
     {"src/a.ts": lines(1), f"{NESTED}/src/big.rs": lines(401)}, 1, "FAIL   401  src/big.rs", NESTED),
    ("nested: an empty fabric root is broken, not a pass",
     {"src/a.ts": lines(1)}, 2, "returned no files", NESTED),
]


def main() -> int:
    failures = 0
    for name, files, want_code, want_text, *fabric in CASES:
        code, out = run(*repo(files, *fabric))
        ok = code == want_code and want_text in out
        failures += not ok
        print(f"{'ok  ' if ok else 'FAIL'} {name}" + ("" if ok else f"\n     exit={code} out={out!r}"))
    print(f"{len(CASES) - failures}/{len(CASES)} teeth cases passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
