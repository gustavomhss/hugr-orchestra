#!/usr/bin/env python3
"""Materialize the pinned S2 input view and accepted L2 amendment for hosted prepare."""

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys


QUALIFICATION_COMMIT = "c4f1a608495fc26927bc16e5c5d5ea4ad8e5b324"
QUALIFICATION_BASE = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/resume-20261128/runtime-qualification"
INPUT_LOCK_PATH = f"{QUALIFICATION_BASE}/input-lock.json"
QUALIFICATION_PATH = f"{QUALIFICATION_BASE}/qualification.py"
AMENDMENT_COMMIT = "e913e8c4411f70631b0da19f3bad7cd30eec54fa"
AMENDMENT_DIR = "script/genesis-s2/amendment"
AMENDMENT_MANIFEST = f"{AMENDMENT_DIR}/manifest.json"
EXPECTED_VECTOR = Path(__file__).with_name("expected-vector.json")


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def git(repository, *args):
    result = subprocess.run(
        ["git", "-C", str(repository), *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    require(result.returncode == 0, f"git {args[0]} failed: {result.stderr.decode(errors='replace')[-2000:]}")
    return result.stdout


def read_pinned(repository, commit, path):
    return git(repository, "show", f"{commit}:{path}")


def git_blob(repository, commit, path):
    rows = git(repository, "ls-tree", "-z", commit, "--", path).split(b"\0")
    matches = [row.split(b"\t", 1)[0].decode().split() for row in rows if b"\t" in row and row.split(b"\t", 1)[1].decode() == path]
    require(len(matches) == 1 and matches[0][0] in ("100644", "100755") and matches[0][1] == "blob", f"Not a regular source blob: {commit}:{path}")
    return matches[0][2]


def safe_path(value):
    require(isinstance(value, str) and value and not re.search(r'[\\:*?"<>|\x00-\x1f\x7f]', value), f"Unsafe relative path: {value!r}")
    parts = value.split("/")
    require(all(part and part not in (".", "..") and part.lower() not in (".git", ".atlas") and not part.endswith((".", " ")) for part in parts), f"Unsafe relative path: {value!r}")
    return Path(*PurePosixPath(value).parts)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repository", required=True, type=Path, help="Full-history Git checkout containing the pinned commits")
    parser.add_argument("--root", required=True, type=Path, help="Absent exact hosted data-worktree path")
    parser.add_argument("--evidence", required=True, type=Path, help="Output directory for public-safe materialization metadata")
    args = parser.parse_args()

    repository = args.repository.resolve(strict=True)
    root = args.root.absolute()
    evidence = args.evidence.absolute()
    require(root.resolve(strict=False) == root, "Root path must be canonical")
    require(not root.exists(), f"Data root already exists: {root}")
    require(evidence.resolve(strict=False) != root and root not in evidence.resolve(strict=False).parents, "Evidence directory must be outside the data root")
    require(git(repository, "rev-parse", "--verify", f"{QUALIFICATION_COMMIT}^{{commit}}").decode().strip() == QUALIFICATION_COMMIT, "Pinned qualification commit is unavailable")

    lock = json.loads(read_pinned(repository, QUALIFICATION_COMMIT, INPUT_LOCK_PATH))
    spec = next((item for item in lock["packages"] if item["id"] == "S2"), None)
    require(spec is not None and spec["materialized_file_count"] == 667 and spec["expected_observation_count"] == 626, "Pinned S2 input lock does not match the qualified 667-file vector")
    qualification_source = read_pinned(repository, QUALIFICATION_COMMIT, QUALIFICATION_PATH).decode("utf-8")
    namespace = {"__name__": "_pinned_s4_qualification"}
    exec(compile(qualification_source, f"{QUALIFICATION_COMMIT}:{QUALIFICATION_PATH}", "exec"), namespace)
    package, materialized_files, provenance = namespace["materialize"](repository, root, spec, {})

    repository_head = git(repository, "rev-parse", "HEAD").decode().strip()
    require(git(repository, "rev-parse", "--verify", f"{AMENDMENT_COMMIT}^{{commit}}").decode().strip() == AMENDMENT_COMMIT, "Pinned amendment evidence commit is unavailable")
    manifest_bytes = read_pinned(repository, AMENDMENT_COMMIT, AMENDMENT_MANIFEST)
    manifest = json.loads(manifest_bytes)
    vector = json.loads(EXPECTED_VECTOR.read_text(encoding="utf-8"))
    require(manifest["schema"] == "genesis-s2-amendment/v1" and sha256(manifest_bytes) == vector["amendment_manifest_sha256"], "S2 amendment manifest differs from the frozen accepted vector")
    require(len(manifest["deltas"]) == 3, "Expected exactly three amended L2 bodies")
    expected_by_key = {item["key"]: item for item in vector["entries"]}
    deltas_by_key = {item["key"]: item for item in manifest["deltas"]}
    require(set(deltas_by_key) == {"s2.l2.app-session", "s2.l2.design-tui", "s2.l2.desktop-web"}, "Amendment manifest changed its accepted L2 set")

    extra_files = []

    def capture_ref(path):
        relative = safe_path(path)
        data = read_pinned(repository, AMENDMENT_COMMIT, path)
        blob = git_blob(repository, AMENDMENT_COMMIT, path)
        target = root / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        extra_files.append({"path": path, "commit": AMENDMENT_COMMIT, "git_blob_sha": blob, "sha256": sha256(data), "byte_length": len(data)})
        return {"payload_path": path, "sha256": sha256(data)}

    manifest_ref = capture_ref(AMENDMENT_MANIFEST)
    artifacts = {item["key"]: item for item in package["artifacts"]}
    for key, delta in deltas_by_key.items():
        artifact = artifacts[key]
        response_path = f"{AMENDMENT_DIR}/{delta['response']}"
        response_ref = capture_ref(response_path)
        response = json.loads((root / safe_path(response_path)).read_text(encoding="utf-8"))
        body = response["body"].encode("utf-8")
        require(sha256(body) == delta["body_sha256"], f"Accepted response body hash mismatch: {key}")
        body_path = safe_path(str(PurePosixPath(spec["package_path"]).parent / artifact["body"]["path"]))
        (root / body_path).write_bytes(body)
        artifact["body"]["byte_length"] = len(body)
        artifact["body"]["sha256"] = sha256(body)
        if "validity" in response:
            artifact["validity"] = response["validity"]
        artifact["producer_response_ref"] = response_ref
        artifact["semantic_review_refs"] = [
            capture_ref(f"{AMENDMENT_DIR}/{review_path}") for review_path in delta["decisions"]
        ]
        recipe_path = safe_path(delta["recipe_path"])
        original_recipe = (root / recipe_path).read_bytes()
        require(sha256(original_recipe) == delta["recipe_sha256_before"], f"Original recipe SHA mismatch: {key}")
        amended_recipe = original_recipe + (
            f"\n\n## S2 consumer evidence amendment\n\n"
            f"Use the reviewed correction for `{key}`, with exact UTF-8 body SHA-256 `{delta['body_sha256']}`. "
            "Preserve all other conclusions and their original source scope.\n"
        ).encode("utf-8")
        require(sha256(amended_recipe) == delta["recipe_sha256_after"], f"Amended recipe SHA mismatch: {key}")
        fresh_recipe_path = safe_path(str(PurePosixPath(delta["recipe_path"]).parent / "amended-20261128" / PurePosixPath(delta["recipe_path"]).name))
        (root / fresh_recipe_path).parent.mkdir(parents=True, exist_ok=True)
        (root / fresh_recipe_path).write_bytes(amended_recipe)
        artifact["recipe_ref"] = {"payload_path": fresh_recipe_path.as_posix(), "sha256": sha256(amended_recipe)}
        fresh_recipe_key = f"file:{fresh_recipe_path.as_posix()}"
        if fresh_recipe_key not in artifact["input_keys"]:
            artifact["input_keys"].append(fresh_recipe_key)
        artifact["runtime_receipt_refs"].append(manifest_ref)
        expected = expected_by_key[key]
        require(expected["body_sha256"] == sha256(body), f"Frozen vector body differs: {key}")

    for artifact in package["artifacts"]:
        require(artifact["key"] in expected_by_key, f"Unexpected artifact in frozen vector: {artifact['key']}")
        expected = expected_by_key[artifact["key"]]
        body_path = safe_path(str(PurePosixPath(spec["package_path"]).parent / artifact["body"]["path"]))
        body_bytes = (root / body_path).read_bytes()
        require(sha256(body_bytes) == expected["body_sha256"] == artifact["body"]["sha256"], f"Body identity differs from frozen vector: {artifact['key']}")
    package_bytes = json.dumps(package, ensure_ascii=False, indent=2).encode("utf-8") + b"\n"
    package_path = safe_path(spec["package_path"])
    (root / package_path).write_bytes(package_bytes)

    entries = []
    for expected in vector["entries"]:
        entries.append({
            "key": expected["key"],
            "result": expected["result"],
            "dependencies": expected["dependencies"],
            "body_sha256": expected["body_sha256"],
            "package_path": spec["package_path"],
        })

    evidence.mkdir(parents=True, exist_ok=True)
    output = evidence / "materialization.json"
    require(not output.exists(), f"Refusing to overwrite evidence: {output}")
    record = {
        "schema": "genesis-s2-governed-materialization/v1",
        "state": "STATIC_DATA_MATERIALIZED",
        "qualification_commit": QUALIFICATION_COMMIT,
        "qualification_input_lock_sha256": sha256(read_pinned(repository, QUALIFICATION_COMMIT, INPUT_LOCK_PATH)),
        "repository_head": repository_head,
        "source_revision": lock["source_revision"],
        "package_path": spec["package_path"],
        "package_sha256": sha256(package_bytes),
        "official_materialized_file_count": len(materialized_files),
        "official_declared_input_count": 625,
        "official_observation_count": spec["expected_observation_count"],
        "amendment_manifest": manifest_ref,
        "amendment_evidence_files": extra_files,
        "candidate_id": vector["candidate_id"],
        "manifest_sha256": vector["manifest_sha256"],
        "entries": entries,
        "provenance": provenance,
        "product_execution": "NOT_RUN_BY_MATERIALIZER",
    }
    with output.open("x", encoding="utf-8") as stream:
        json.dump(record, stream, indent=2, ensure_ascii=False)
        stream.write("\n")
    print(json.dumps({"state": record["state"], "package_path": spec["package_path"], "entry_count": len(entries), "evidence": str(output)}, separators=(",", ":")))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"materialization failed: {error}", file=sys.stderr)
        raise
