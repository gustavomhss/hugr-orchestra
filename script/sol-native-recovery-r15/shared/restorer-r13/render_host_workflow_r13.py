#!/usr/bin/env python3
"""Render only a new host workflow from qualified source identities; never dispatch it."""
import argparse
import hashlib
import json
from pathlib import Path
import re

HERE = Path(__file__).resolve().parent


def render(template, operator_source, manifest_sha):
    if not re.fullmatch(r"[a-f0-9]{40}", operator_source) or not re.fullmatch(r"[a-f0-9]{64}", manifest_sha):
        raise ValueError("Observed operator source and qualified manifest pins required")
    if template.count("__OPERATOR_SOURCE__") != 2 or template.count("__RESTORE_MANIFEST_SHA__") != 2:
        raise ValueError("Template placeholders differ")
    result = template.replace("__OPERATOR_SOURCE__", operator_source).replace("__RESTORE_MANIFEST_SHA__", manifest_sha)
    if "__OPERATOR_SOURCE__" in result or "__RESTORE_MANIFEST_SHA__" in result or "__RUNTIME_SETUP__" in result:
        raise ValueError("Unresolved host template")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--operator-source", required=True)
    parser.add_argument("--source-manifest-sha256", required=True)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    raw = (HERE / "source-manifest.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != args.source_manifest_sha256:
        raise ValueError("Qualified source manifest differs")
    manifest = json.loads(raw)
    if manifest["schema"] != "sol-v11-transport-restore-source-r13":
        raise ValueError("Source package differs")
    checked_sources = {}
    for entry in manifest["files"]:
        path = HERE / entry["file"]
        if path.resolve(strict=True) != path:
            raise ValueError("Noncanonical package member")
        member = path.read_bytes()
        if len(member) != entry["bytes"] or hashlib.sha256(member).hexdigest() != entry["sha256"]:
            raise ValueError("Source package member differs")
        checked_sources[entry["file"]] = member
    rendered = render(checked_sources["host_workflow_r13.template.yml"].decode(), args.operator_source,
                      args.source_manifest_sha256)
    if not args.out.is_absolute() or args.out.parent.resolve(strict=True) != args.out.parent:
        raise ValueError("New canonical output file required")
    with args.out.open("x") as stream:
        stream.write(rendered)
    print(json.dumps({"schema": "sol-r13-rendered-host-workflow", "operatorSource": args.operator_source,
                      "sourceManifestSHA256": args.source_manifest_sha256,
                      "file": str(args.out), "bytes": len(rendered.encode()),
                      "sha256": hashlib.sha256(rendered.encode()).hexdigest(),
                      "workflowDispatched": False, "futureHostIdentityAssigned": False}))


if __name__ == "__main__":
    main()
