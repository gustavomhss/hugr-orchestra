"""Restore only the reviewed operator archive, across Actions artifact rotation."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import zipfile

SEED = 16836757322
NAME = "genesis-five-operator-renewal"
EXPECTED = "626cf549fe05d445e4d17523f65a8bd0a4f6f81fa089fe1ca9b559a7b787f7b1"
SIZE = 15842828


def verified(data, wrapped):
    if wrapped:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if archive.namelist() != ["operator.zip"] or archive.getinfo("operator.zip").file_size != SIZE:
                raise ValueError("unexpected operator envelope")
            data = archive.read("operator.zip")
    if len(data) != SIZE or hashlib.sha256(data).hexdigest() != EXPECTED:
        raise ValueError("operator archive mismatch")
    return data


def candidates(rows, seed):
    # A branch, artifact name or timestamp alone cannot authenticate a baseline.
    for row in sorted(rows, key=lambda x: x["created_at"], reverse=True):
        if row["name"] == NAME and not row["expired"] and row["workflow_run"]["head_branch"] == "dev":
            yield int(row["id"]), True
    if seed:
        yield SEED, False


def restore(rows, fetch, seed=True):
    for identifier, wrapped in candidates(rows, seed):
        try:
            data = verified(fetch(identifier), wrapped)
        except (ValueError, zipfile.BadZipFile, OSError, subprocess.SubprocessError, RuntimeError) as error:
            print(f"Rejected artifact {identifier}: {type(error).__name__}", file=sys.stderr)
            continue
        print(f"Verified operator artifact {identifier} ({EXPECTED})")
        return data
    raise RuntimeError("No verified operator archive. Recover the pinned private backup.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--renewal-only", action="store_true")
    args = parser.parse_args()
    repo = os.environ["GITHUB_REPOSITORY"]
    if repo != "gustavomhss/hugr-orchestra":
        raise ValueError("unexpected operator repository")

    def api(suffix):
        return subprocess.check_output(["gh", "api", f"repos/{repo}/actions/artifacts{suffix}"], timeout=150)

    try:
        rows = json.loads(api(f"?name={NAME}&per_page=100"))["artifacts"]
    except (subprocess.SubprocessError, ValueError, KeyError):
        rows = []
    raw = restore(rows, lambda i: api(f"/{i}/zip"), not args.renewal_only)
    with args.output.open("xb") as out:
        out.write(raw)


if __name__ == "__main__":
    main()
