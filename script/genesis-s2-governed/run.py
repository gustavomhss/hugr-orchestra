#!/usr/bin/env python3
"""Prepare and publish the reviewed S2 package using the ordinary Atlas doors."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

RUNTIME = "9b0188b2be5ea69638dff8a44e3e931b4d6d8b10"
SCOPE = "orchestra.interfaces"
PATH = Path("script/genesis-s2-governed")
PLAN = PATH / "publication-plan.json"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def load(path):
    return json.loads(path.read_bytes())


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write(path, value):
    with path.open("xb") as file:
        file.write((json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode())


def git(path, *argv):
    return subprocess.check_output(["git", "-C", str(path), *argv], text=True).strip()


def main():
    require(os.environ["GITHUB_ACTIONS"] == "true"
            and os.environ["GITHUB_REPOSITORY"] == "gustavomhss/hugr-orchestra"
            and os.environ["GITHUB_REF"] == "refs/heads/genesis-interfaces-resume",
            "Use only the hosted S2 workflow")
    repo = Path(os.environ["GITHUB_WORKSPACE"]).resolve(strict=True)
    temp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    runtime = temp / "s2-governed-runtime"
    root = temp / "s2-governed-corpus"
    evidence = temp / "s2-governed-evidence"
    evidence.mkdir()
    require(git(repo, "rev-parse", "HEAD") == os.environ["GITHUB_SHA"], "checkout drift")
    require(git(runtime, "rev-parse", "HEAD") == RUNTIME
            and not git(runtime, "diff", "--name-only", "HEAD"), "runtime drift")
    plan = load(repo / PLAN)
    require(plan["mode"] in ("prepare", "publish"), "unexpected operation")
    subprocess.run([sys.executable, str(repo / PATH / "materialize.py"),
                    "--repository", str(repo), "--root", str(root), "--evidence", str(evidence)],
                   check=True)
    materialized = load(evidence / "materialization.json")
    require(not (root / ".atlas").exists(), "inherited policy or projection")
    package_path = materialized["package_path"]
    package = load(root / package_path)
    require(package["scope"] == SCOPE and len(package["artifacts"]) == 13, "wrong S2 package")
    expected = {row["key"]: row for row in materialized["entries"]}
    require(len(expected) == 13, "incomplete evaluated identities")
    env = {key: value for key, value in os.environ.items() if key not in (
        "ATLAS_ACTOR", "ATLAS_RATIFY_TOKEN", "ATLAS_REPO_ROOT")}
    cwd = runtime / "modules/atlas"

    def call(tag, *args, actor=None):
        call_env = env if actor is None else {**env, "ATLAS_ACTOR": actor, "ATLAS_RATIFY_TOKEN": actor}
        result = subprocess.run(["bun", "scripts/genesis-native.ts", *map(str, args)], cwd=cwd,
                                env=call_env, stdin=subprocess.DEVNULL, capture_output=True, check=False)
        (evidence / f"{tag}.stdout.json").write_bytes(result.stdout)
        (evidence / f"{tag}.stderr.txt").write_bytes(result.stderr)
        write(evidence / f"{tag}.receipt.json", {
            "argv": list(map(str, args)), "exit_code": result.returncode,
            "stdout_sha256": digest(result.stdout), "stderr_sha256": digest(result.stderr),
        })
        require(result.returncode == 0, f"{tag} refused, see its operation receipt")
        return json.loads(result.stdout)

    prepared_path = evidence / "prepared.json"
    prepared = call("prepare", "prepare", root, package_path, prepared_path)
    require(prepared == load(prepared_path) and prepared["schema"] == "genesis-native-prepared/v1",
            "native prepare outputs differ")
    candidate = prepared["candidate"]
    candidate_entries = {row["key"]: row for row in candidate["entries"]}
    require(set(candidate_entries) == set(expected), "native candidate membership drift")
    for key, row in candidate_entries.items():
        require(row["artifact"]["result"] == expected[key]["result"],
                f"evaluated result changed for {key}")
        require(row["dependencies"] == expected[key]["dependencies"],
                f"evaluated dependency identity changed for {key}")

    summary = {
        "operation": plan["mode"], "workflow_sha": os.environ["GITHUB_SHA"],
        "runtime": RUNTIME, "candidate_id": prepared["candidate_id"],
        "contract": candidate["contract"], "scope": SCOPE,
        "prepared_sha256": digest(prepared_path.read_bytes()), "source_revision": candidate["observed_head"],
        "transport": candidate["transport"], "observations": len(candidate["observations"]),
        "compared_evaluated_results": len(expected), "entries": [
            {"key": row["key"], "result": row["artifact"]["result"], "inputs": row["inputs_id"],
             "body_sha256": expected[row["key"]]["body_sha256"]}
            for row in candidate["entries"]
        ], "criteria": candidate["criteria"],
    }
    write(evidence / "review-packet.json", summary)
    print("S2_GOVERNED_PREPARED=" + json.dumps(summary, separators=(",", ":")), flush=True)
    if plan["mode"] == "prepare":
        return

    require(prepared["candidate_id"] == plan["candidate_id"]
            and digest(prepared_path.read_bytes()) == plan["prepared_sha256"], "candidate replay drift")
    approval_dir = PATH / "binding"
    binding_files = {"approval.json", "j1-request.txt", "j1-response.json", "j2-request.txt", "j2-response.json"}
    require({path.name for path in (repo / approval_dir).iterdir()} == binding_files,
            "missing or unexpected native binding files")
    target_dir = root / approval_dir
    target_dir.mkdir(parents=True, exist_ok=True)
    for name in sorted(binding_files):
        data = (repo / approval_dir / name).read_bytes()
        with (target_dir / name).open("xb") as file:
            file.write(data)
    policy = plan["authority"]
    actor = policy["actor"]
    require(actor == "/root" and policy["scope"] == SCOPE
            and policy["only_fresh_hosted_corpus"] is True, "authority exceeds isolated S2 scope")
    write(root / ".atlas/policy.json", {
        "t0Heuristic": {"keywords": ["auth", "payments", "secrets", "kms", "crypto", "billing"]},
        "authz": {"scopes": {SCOPE: [actor]}, "anchors": {".": SCOPE}},
    })
    result = call("publish", "publish", root, prepared_path, approval_dir / "approval.json", actor=actor)
    require(result["kind"] == "publication-attempt" and result["candidate_id"] == prepared["candidate_id"]
            and result["check"]["wouldEmit"] is True
            and result["emission"]["data"]["emitted"] is True, "governed emit did not publish")
    manifest = result["ownership"]
    query = evidence / "index-query.json"
    write(query, {"scope": SCOPE, "need": "entry"})
    index = call("index", "index", root, query)
    require(index["kind"] == "index" and index["manifest"] == manifest
            and index["key"] == package["roots"]["entry"] and index["bodiesReturned"] == 0
            and index["result"] == expected[index["key"]]["result"],
            "index did not resolve the current published manifest")
    readback = []
    for key, expected_entry in expected.items():
        query = evidence / f"{key}-query.json"
        write(query, {"scope": SCOPE, "key": key, "maxBytes": 131072})
        reply = call(key, "read", root, query)
        require(reply["kind"] == "ready" and reply["manifest"] == manifest and reply["historical"] is False
                and reply["result"] == expected_entry["result"]
                and digest(reply["body"].encode()) == expected_entry["body_sha256"],
                f"current read drift for {key}")
        readback.append({"key": key, "result": reply["result"], "body_sha256": expected_entry["body_sha256"]})
    publication = {
        **summary, "published_manifest": manifest, "readback": readback,
        "consumer_cases_reused": 14, "maintenance_run_reused": 46173202455,
        "activation_scope": "hosted isolated S2 corpus", "merge_performed": False,
    }
    write(evidence / "publication-result.json", publication)
    print("S2_GOVERNED_PUBLISHED=" + json.dumps(publication, separators=(",", ":")), flush=True)


if __name__ == "__main__":
    main()
