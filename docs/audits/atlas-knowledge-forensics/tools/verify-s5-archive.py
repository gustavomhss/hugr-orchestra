#!/usr/bin/env python3
"""Read-only S5 archive and selected body custody, with no extraction or production activation."""
import base64
import hashlib
import io
import json
import posixpath
import stat
import struct
import subprocess
import sys
import zipfile
from pathlib import Path

PIN = "b9a94e462fe89d312be6c0a60cb444e922ae9745"
BASELINE = "1cde2ff7a71bcf7aecb5d030917b577165135d38"
ARCHIVE_HASH = "6a394df46b925197ecc1f48f5da71f313ffd8a90d2f3b1782bb313074984373b"
stage = "arguments"


class AuditFailure(Exception):
    pass


def need(condition, code):
    if not condition:
        raise AuditFailure(code)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def blob(raw):
    return hashlib.sha1(f"blob {len(raw)}\0".encode() + raw).hexdigest()


def read(path):
    need(path.is_file() and not path.is_symlink(), "non-regular-input")
    return path.read_bytes()


def safe(name):
    return isinstance(name, str) and bool(name) and not any(c in name for c in ("\\", ":", "\0")) and all(p not in ("", ".", "..") for p in name.split("/"))


def main():
    global stage
    need(len(sys.argv) == 5, "argument-count")
    audit, source, baseline, receipt = map(lambda s: Path(s).resolve(), sys.argv[1:])
    stage = "pin-check"
    need(not receipt.exists(), "receipt-exists")
    need(subprocess.check_output(["git", "-C", str(source), "rev-parse", "HEAD"], text=True).strip() == PIN, "source-pin")
    need(subprocess.check_output(["git", "-C", str(baseline), "rev-parse", "HEAD"], text=True).strip() == BASELINE, "baseline-pin")
    inv = json.loads(read(audit / "inventory/s5-archive.json"))
    directory = json.loads(read(audit / "inventory/s5-archive-verified-through-112.json"))["centralDirectory"]
    need(inv["ref"] == PIN and inv["summary"]["archiveSha256"] == ARCHIVE_HASH, "inventory-pin")
    raw_status = read(source / inv["statusPath"])
    need(blob(raw_status) == inv["statusGitBlob"], "status-git-blob")
    status = json.loads(raw_status)
    need(status["archive"]["sha256"] == ARCHIVE_HASH and len(status["archive"]["parts"]) == len(inv["parts"]) == 112, "status-archive")
    stage = "archive-parts"
    chunks = []
    for i, (part, original) in enumerate(zip(inv["parts"], status["archive"]["parts"]), 1):
        need(part["ordinal"] == i and part["file"] == original["file"] == f"bundle-{i:03d}.json", "part-order")
        raw = read(source / inv["archivePath"] / part["file"])
        need(blob(raw) == part["gitBlob"] and sha(raw) == part["encoded_sha256"] == original["encoded_sha256"], "part-wrapper")
        wrapper = json.loads(raw)
        data = base64.b64decode(wrapper["data"], validate=True)
        need(base64.b64encode(data).decode() == wrapper["data"] and wrapper["encoding"] == "base64", "part-base64")
        need(len(data) == wrapper["bytes"] == part["decoded_bytes"] == original["decoded_bytes"], "part-size")
        need(sha(data) == wrapper["sha256"] == part["decoded_sha256"] == original["decoded_sha256"], "part-digest")
        chunks.append(data)
    archive = b"".join(chunks)
    need(sha(archive) == ARCHIVE_HASH and len(archive) == 2679664 == status["archive"]["bytes"], "archive-digest")
    stage = "zip-member-verification"
    members = {}
    metadata = []
    prior = {m["name"]: m for m in directory["members"]}
    folded = set()
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        infos = z.infolist()
        need(len(infos) == len(prior) == status["archive"]["files"] == 300, "member-count")
        need(sum(i.file_size for i in infos) <= 16 * 1024 * 1024, "archive-output-bound")
        for info in infos:
            name = info.filename
            need(safe(name) and name not in members and name.casefold() not in folded, "unsafe-or-duplicate-member")
            folded.add(name.casefold())
            need(not info.is_dir() and not (info.flag_bits & 1) and not stat.S_ISLNK(info.external_attr >> 16), "non-regular-or-encrypted-member")
            need(info.compress_type in (zipfile.ZIP_DEFLATED, zipfile.ZIP_STORED) and info.file_size <= 8 * 1024 * 1024, "member-method-or-size")
            original = prior.get(name)
            need(original and info.file_size == original["uncompressedBytes"] and info.compress_size == original["compressedBytes"] and info.header_offset == original["localHeaderOffset"] and f"{info.CRC:08x}" == original["crc32"], "central-member-mismatch")
            h = struct.unpack_from("<I5H3I2H", archive, info.header_offset)
            signature, version, flags, method, tm, dt, crc32, compressed, uncompressed, name_len, extra_len = h
            start = info.header_offset + 30
            need(signature == 0x04034b50 and flags == info.flag_bits and method == info.compress_type, "local-header")
            name_bytes = archive[start:start + name_len]
            local_name = name_bytes.decode("utf-8" if flags & 0x800 else "cp437")
            need(local_name == name and start + name_len + extra_len + info.compress_size <= directory["offset"], "local-name-or-range")
            if not (flags & 8):
                need(crc32 == info.CRC and compressed == info.compress_size and uncompressed == info.file_size, "local-crc-or-size")
            raw = z.read(info)  # Python zipfile validates member CRC and rejects overlapping entries.
            need(len(raw) == info.file_size, "inflated-size")
            members[name] = raw
            metadata.append({"name": name, "sha256": sha(raw), "bytes": len(raw), "crc32": f"{info.CRC:08x}"})
        need(z.testzip() is None and set(members) == set(prior), "zip-integrity")
    stage = "frozen-transport"
    prepared_raw = members["validation/prepared-final-82-custody.json"]
    prepared = json.loads(prepared_raw)
    candidate = prepared["candidate"]
    original_receipt = json.loads(members["validation/receipt-final-82-custody.json"])
    lock_raw = members["validation/final-82-custody-restoration-lock.json"]
    lock = json.loads(lock_raw)
    partition_raw = members["validation/source-partition.json"]
    coverage = json.loads(members["validation/source-coverage.json"])
    need(sha(prepared_raw) == status["atlas"]["prepared_sha256"] == original_receipt["output_sha256"], "prepared-hash")
    need(prepared["candidate_id"] == status["atlas"]["candidate_id"] == original_receipt["candidate_id"], "candidate-identity")
    need(sha(lock_raw) == original_receipt["restoration_lock_sha256"] and sha(partition_raw) == original_receipt["partition_sha256"], "restoration-lock-or-partition")
    need(lock["baseline"] == candidate["source_revision"] == status["source_revision"], "baseline-binding")
    path = candidate["transport"]["path"]
    need(safe(path), "transport-path")
    transport_raw = members["corpus/" + path]
    need(sha(transport_raw) == lock["transport_sha256"] == candidate["transport"]["sha256"] == status["atlas"]["transport_sha256"] == original_receipt["transport_sha256"], "transport-hash")
    transport = json.loads(transport_raw)
    artifacts = transport["artifacts"]
    keys = [a["key"] for a in artifacts]
    required = transport["required_artifact_keys"]
    need(len(keys) == len(set(keys)) == len(required) == len(set(required)) == 82, "artifact-population")
    need(set(keys) == set(required) == set(candidate["required_artifact_keys"]) == {e["key"] for e in candidate["entries"]}, "artifact-key-set")
    need(len(candidate["observations"]) == 983 and len(candidate["references"]) == 227, "prepared-population")
    stage = "selected-body-and-reference-census"
    bodies = []
    source_refs = []
    references = []
    lock_files = {}
    for f in lock["files"]:
        need(safe(f["path"]) and f["path"] not in lock_files, "lock-path")
        lock_files[f["path"]] = f
    need(lock["baseline"] == BASELINE, "restoration-baseline")

    # Read exact paths from the frozen overlay and tracked checkout blobs; if only a
    # content-addressed duplicate is available, identify it separately. A matching digest
    # proves the exact body bytes, not the historical path or original approval decision.
    archive_by_sha = {}
    for name, raw in members.items():
        archive_by_sha.setdefault(sha(raw), []).append(name)

    def tracked_blobs(root):
        output = subprocess.check_output(["git", "-C", str(root), "ls-tree", "-r", "-z", "HEAD"])
        result = {}
        for item in output.split(b"\0"):
            if not item:
                continue
            meta, path_bytes = item.split(b"\t", 1)
            mode, kind, digest = meta.decode("ascii").split(" ")
            name = path_bytes.decode("utf-8", "strict")
            if kind == "blob" and mode in ("100644", "100755"):
                result[name] = digest
        return result

    tracked = [(baseline, BASELINE, tracked_blobs(baseline)), (source, PIN, tracked_blobs(source))]
    cache = {}

    def candidate_bytes(path):
        if path in cache:
            return cache[path]
        found = []
        for name in ("corpus/" + path, path):
            if name in members:
                found.append(("ARCHIVE_PATH", name, None, members[name]))
        for root, revision, blobs in tracked:
            wanted = blobs.get(path)
            f = root / path
            if wanted and f.is_file() and not f.is_symlink():
                raw = read(f)
                need(blob(raw) == wanted, "tracked-checkout-blob")
                found.append(("TRACKED_PATH", path, revision, raw))
        cache[path] = found
        return found

    def resolve_exact(path, expected, expected_bytes=None):
        need(safe(path), "resolve-path")
        candidates = candidate_bytes(path)
        exact = [c for c in candidates if sha(c[3]) == expected and (expected_bytes is None or len(c[3]) == expected_bytes)]
        mismatch = [{"kind": c[0], "location": c[1], "revision": c[2], "sha256": sha(c[3]), "bytes": len(c[3])} for c in candidates if c not in exact]
        if exact:
            selected = exact[0]
            return selected[3], {"state": "EXACT_PATH", "location": selected[1], "kind": selected[0], "revision": selected[2], "otherPathCandidates": mismatch}
        duplicates = [n for n in archive_by_sha.get(expected, []) if expected_bytes is None or len(members[n]) == expected_bytes]
        if duplicates:
            return members[duplicates[0]], {"state": "EXACT_BYTES_OTHER_ARCHIVE_PATH", "locations": duplicates, "otherPathCandidates": mismatch}
        return None, {"state": "MISSING_OR_DIVERGENT", "otherPathCandidates": mismatch}

    for art in artifacts:
        body = art["body"]
        body_path = posixpath.join(posixpath.dirname(path), body["path"])
        need(safe(body["path"]) and safe(body_path) and body["encoding"] == "utf-8", "body-path-or-encoding")
        body_lock = lock_files.get(body_path)
        locked = bool(body_lock and body_lock["sha256"] == body["sha256"] and body_lock["bytes"] == body["byte_length"])
        raw, disposition = resolve_exact(body_path, body["sha256"], body["byte_length"])
        if raw is not None:
            raw.decode("utf-8", "strict")
        bodies.append({"key": art["key"], "path": body_path, "layer": art["layer"], "bytes": body["byte_length"], "sha256": body["sha256"], "validity": art["validity"], "buildDependencies": art["build_dependencies"], "restorationLockMatch": locked, **disposition})
        for ref in art["source_refs"]:
            source_refs.append({"artifact": art["key"], "path": ref["path"], "commit": ref["commit"], "gitBlob": ref["git_blob_sha"], "sha256": ref["sha256"]})
        need(len(art["semantic_review_refs"]) >= 2, "missing-semantic-review-refs")
        for role, refs in [("recipe", [art["recipe_ref"]]), ("producer_request", [art["producer_request_ref"]]), ("producer_response", [art["producer_response_ref"]]), ("semantic_review", art["semantic_review_refs"]), ("runtime_receipt", art["runtime_receipt_refs"])]:
            for ref in refs:
                refpath = ref.get("payload_path", ref.get("path"))
                need(safe(refpath), "reference-path")
                raw, disposition = resolve_exact(refpath, ref["sha256"])
                lock_entry = lock_files.get(refpath)
                references.append({"artifact": art["key"], "role": role, "path": refpath, "commit": ref.get("commit"), "sha256": ref["sha256"], "restorationLockMatch": bool(lock_entry and lock_entry["sha256"] == ref["sha256"]), "commitProvenanceVerified": bool(ref.get("commit") and disposition.get("revision") == ref["commit"]), **disposition})
    stage = "restoration-lock-census"
    lock_receipts = []
    for path, f in lock_files.items():
        raw, disposition = resolve_exact(path, f["sha256"], f["bytes"])
        lock_receipts.append({"path": path, "sha256": f["sha256"], "bytes": f["bytes"], **disposition})
    def counts(rows):
        return {key: sum(r["state"] == key for r in rows) for key in ("EXACT_PATH", "EXACT_BYTES_OTHER_ARCHIVE_PATH", "MISSING_OR_DIVERGENT")}
    body_counts = counts(bodies)
    reference_counts = counts(references)
    lock_counts = counts(lock_receipts)
    body_complete = body_counts["MISSING_OR_DIVERGENT"] == 0
    lock_matched = sum(b["restorationLockMatch"] for b in bodies)
    coverage_counts = {k: len(v) for k, v in coverage.items()}
    need(coverage_counts == status["atlas"]["source_paths"], "source-coverage-counts")
    result = {
        "status": "PASS_HISTORICAL_ARCHIVE_AND_BODY_CUSTODY" if body_complete and lock_matched == 82 else "PARTIAL_HISTORICAL_ARCHIVE_CUSTODY", "sourceRef": PIN, "baselineRef": BASELINE,
        "archiveBytes": len(archive), "archiveSha256": sha(archive), "parts": len(chunks),
        "members": len(members), "uncompressedBytes": sum(len(v) for v in members.values()),
        "selectedBodies": len(bodies), "selectedBodyBytes": sum(x["bytes"] for x in bodies), "selectedBodyCustody": body_counts, "selectedBodyRestorationLockMatches": lock_matched,
        "candidateId": prepared["candidate_id"], "transportSha256": sha(transport_raw),
        "preparedSha256": sha(prepared_raw), "observations": len(candidate["observations"]),
        "restorationLockEntries": len(lock_files), "restorationLockCustody": lock_counts,
        "referenceOccurrences": len(references), "referenceCustody": reference_counts, "referenceCommitProvenanceVerified": sum(x["commitProvenanceVerified"] for x in references),
        "sourceCoverageCounts": coverage_counts, "sourceReferenceOccurrences": len(source_refs),
        "uniqueSourcePaths": len({x["path"] for x in source_refs}), "modelCalls": 0, "activated": False,
        "memberReceipts": metadata, "bodyReceipts": bodies, "referenceReceipts": references,
        "sourceReferences": source_refs, "sourceCoverage": coverage, "restorationLockReceipts": lock_receipts
    }
    with receipt.open("x", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
        f.write("\n")
    summary = {k: v for k, v in result.items() if k not in ("memberReceipts", "bodyReceipts", "referenceReceipts", "sourceReferences", "sourceCoverage", "restorationLockReceipts")}
    print("ATLAS_FORENSICS_S5=" + json.dumps(summary, separators=(",", ":")))
    if not body_complete or lock_matched != 82:
        print("ATLAS_FORENSICS_S5_GAPS=" + json.dumps([b for b in bodies if b["state"] == "MISSING_OR_DIVERGENT" or not b["restorationLockMatch"]], separators=(",", ":")))
        sys.exit(2)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # No original bodies, responses, or input values in CI logs.
        print("ATLAS_FORENSICS_S5=FAIL stage=" + stage + " errorType=" + type(exc).__name__ + (" code=" + str(exc) if isinstance(exc, AuditFailure) else ""), file=sys.stderr)
        sys.exit(1)
