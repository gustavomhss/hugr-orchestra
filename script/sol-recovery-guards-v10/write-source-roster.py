#!/usr/bin/env python3
"""Verify the reviewed CI source roster and retain actual Actions provenance.

This is a future CI preflight, not a native host/restoration helper. It never
opens campaign databases, credentials, native APIs or operator evidence.
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import platform
import subprocess
import sys

HERE = Path(__file__).resolve().parent

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def need(condition, message):
    if not condition:
        raise RuntimeError(message)

def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--repository-root", required=True, type=Path)
    cli.add_argument("--output-directory", required=True, type=Path)
    args = cli.parse_args()
    os.umask(0o077)
    root = args.repository_root.resolve(strict=True)
    output = args.output_directory
    need(output.is_absolute(), "Use the actual Actions temporary output directory")
    output.mkdir(parents=True, exist_ok=True)
    context = {
        "schema": "sol-recovery-guard-source-readback-v10",
        "observedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "repository": os.environ.get("GITHUB_REPOSITORY"),
        "commit": os.environ.get("GITHUB_SHA"),
        "ref": os.environ.get("GITHUB_REF"),
        "runID": os.environ.get("GITHUB_RUN_ID"),
        "attempt": os.environ.get("GITHUB_RUN_ATTEMPT"),
        "jobKey": os.environ.get("GITHUB_JOB"),
        "runnerOS": os.environ.get("RUNNER_OS"),
        "platform": platform.system(),
        "state": "REFUSED",
        "files": [],
        "nativeAuthorityClaimed": False,
        "productQualificationClaimed": False,
    }
    try:
        need(platform.system() == "Linux" and os.environ.get("GITHUB_ACTIONS") == "true" and
             os.environ.get("RUNNER_OS") == "Linux", "Run this preflight only in actual Linux GitHub Actions")
        need(os.environ.get("GITHUB_REPOSITORY") == "gustavomhss/hugr-orchestra" and
             os.environ.get("GITHUB_REF") == "refs/heads/sol-recovery-guards",
             "Use only the dedicated guard branch in the original repository")
        need(all(str(context[key]).isdigit() and int(context[key]) > 0 for key in ("runID", "attempt")),
             "Actual Actions run and attempt are required")
        need(HERE == root / "script/sol-recovery-guards-v10",
             "The source roster helper is outside the checked-out guard source")
        commit = subprocess.check_output(
            ["git", "--no-optional-locks", "-C", str(root), "rev-parse", "HEAD"],
            text=True).strip()
        need(commit == context["commit"], "Checkout does not match the actual Actions commit")
        roster_raw = (HERE / "source-roster.json").read_bytes()
        roster = json.loads(roster_raw)
        need(roster.get("schema") == "sol-recovery-guards-source-roster-v10",
             "Use the reviewed source roster")
        context["sourceRosterSHA256"] = sha(roster_raw)
        (output / "source-roster.expected.json").write_bytes(roster_raw)
        names = [item["path"] for item in roster["files"]]
        need(len(names) == len(set(names)) and names, "Duplicate or empty source roster")
        for item in roster["files"]:
            relative = PurePosixPath(item["path"])
            need(not relative.is_absolute() and ".." not in relative.parts,
                 "Unsafe source roster path")
            source = root / str(relative)
            need(source.is_file() and not source.is_symlink() and source.resolve(strict=True) == source,
                 "Source is missing or not a regular canonical checkout file: " + str(relative))
            raw = source.read_bytes()
            observed = {"path": str(relative), "bytes": len(raw), "sha256": sha(raw), "role": item["role"]}
            context["files"].append(observed)
            need(observed["bytes"] == item["bytes"] and observed["sha256"] == item["sha256"],
                 "Reviewed source hash differs: " + str(relative))
        context["state"] = "VERIFIED"
        context["fileCount"] = len(context["files"])
        sums = "".join(item["sha256"] + "  " + item["path"] + "\n" for item in context["files"])
        sums += sha(roster_raw) + "  script/sol-recovery-guards-v10/source-roster.json\n"
        (output / "source-roster.sha256").write_text(sums)
    except Exception as error:
        context["reason"] = str(error)
        (output / "source-roster-observation.json").write_bytes(encode(context))
        print(json.dumps(context, ensure_ascii=False))
        return 1
    (output / "source-roster-observation.json").write_bytes(encode(context))
    print(json.dumps({"state": context["state"], "filesVerified": context["fileCount"],
                      "sourceRosterSHA256": context["sourceRosterSHA256"],
                      "commit": context["commit"], "nativeAuthorityClaimed": False}))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
