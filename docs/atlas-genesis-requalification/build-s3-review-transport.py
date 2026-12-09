#!/usr/bin/env python3
"""Assemble immutable S3 review evidence in one read-only CI job. No product/model execution."""
import difflib
import hashlib
import json
import subprocess
import sys
from pathlib import Path

PIN = "7f1f1e1e5cdec468e5f112958bdcf33f73e8e00c"
PREFIX = "docs/atlas-genesis-requalification/"
PACKAGE_PIN = "d854b8dbbe0ec90b1a323e8c88bc808fda19cbfb"
BASE = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
ROOT = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s3/"
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
objects = {}
locations = {}
summary = {"state": "HOLD_INCOMPLETE_TRANSPORT", "candidate_index_commit": PIN,
           "product_comparison_commit": BASE, "semantic_admission": "PENDING",
           "runtime_binding": "NOT_RUN", "activation": "NOT_RUN"}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def blob_id(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()

def write(path, data):
    target = OUT / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)

def js(path, data):
    write(path, (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode())

def anchored(ref, path, sha=None, blob=None, length=None):
    key = (ref, path)
    if key not in locations:
        data = subprocess.check_output(["git", "show", f"{ref}:{path}"], stderr=subprocess.PIPE)
        h = digest(data)
        if h not in objects:
            write("objects/" + h, data)
            objects[h] = len(data)
        locations[key] = {"commit": ref, "path": path, "sha256": h,
                          "git_blob_sha": blob_id(data), "bytes": len(data)}
    row = locations[key]
    require(sha is None or sha == row["sha256"], "SHA256 mismatch: " + path)
    require(blob is None or blob == row["git_blob_sha"], "blob mismatch: " + path)
    require(length is None or length == row["bytes"], "length mismatch: " + path)
    return row

def raw(row):
    return (OUT / "objects" / row["sha256"]).read_bytes()

def read_manifest(name, blob=None):
    row = anchored(PIN, PREFIX + name, blob=blob)
    write("analysis/" + name, raw(row))
    return json.loads(raw(row))

def evidence(ref, item):
    return anchored(item.get("commit", ref), item.get("payload_path") or item["path"], item.get("sha256"))

def diff(path_before, path_after, before, after):
    try:
        a = before.decode("utf-8").splitlines(keepends=True)
        b = after.decode("utf-8").splitlines(keepends=True)
    except UnicodeDecodeError:
        return None
    return "".join(difflib.unified_diff(a, b, fromfile="historical/" + path_before,
                                        tofile="comparison/" + path_after, n=3)).encode()

def build():
    idx = read_manifest("s3-candidate-set-29.json", "17dfa2d028182bc044e2772c4d82786f14e9e55c")
    req = read_manifest("s3-semantic-review-request-29.json", "3d6bc97ca6296af5f9848572ffdf931641ec96d3")
    route = read_manifest("s3-shared-source-routing-18.json", "77aa67d2bc6e6282a90105bc3812ec75c195422c")
    locator = read_manifest("s3-locator-overlay-19.json", "28ce1f6dfc0ef3d38d2867a6ebbaeb2faf9b799a")
    require(idx["baseline"] == req["baseline"] == route["baseline"] == locator["baseline"] == BASE,
            "baseline drift")
    package = idx["original_package"]
    require(package == route["original_package"] and package["commit"] == PACKAGE_PIN, "package pin")
    p = anchored(PACKAGE_PIN, package["path"], blob=package["git_blob_sha"])
    pkg = json.loads(raw(p))
    write("original-native-package.json", raw(p))
    js("candidate-index.json", idx)
    js("review-request.json", req)
    original = {x["key"]: x for x in pkg["artifacts"]}
    candidate = {x["key"]: x for x in idx["documents"]}
    require(len(original) == len(candidate) == len(pkg["artifacts"]) == len(idx["documents"]) == 11
            and set(original) == set(candidate), "document population")
    groups = {g["id"]: g for g in route["entries"]}
    overlays = {g["id"]: g for g in locator["entries"]}
    require(len(groups) == len(route["entries"]) == 263 and len(overlays) == 8, "source routing population")
    by_index = {}
    routed = []
    changed = []
    for gid, g in sorted(groups.items()):
        oldrows = {}
        for ref in g["historical_commits"]:
            oldrows[ref] = anchored(ref, g["path"], g["historical_sha256"], g["historical_git_blob"])
        for consumer in g["consumers"]:
            key = (consumer["key"], consumer["index"])
            require(key not in by_index, "duplicate source edge")
            s = original[key[0]]["source_refs"][key[1]]
            require(s["commit"] == consumer["commit"] and s["path"] == g["path"]
                    and s["sha256"] == g["historical_sha256"]
                    and s["git_blob_sha"] == g["historical_git_blob"]
                    and s["commit"] in oldrows, "historical source edge drift")
            by_index[key] = gid
        old = oldrows[g["historical_commits"][0]]
        state = g["route"]
        new = None
        if gid in overlays:
            overlay = overlays[gid]
            require(overlay["historical_path"] == g["path"] and overlay["historical_sha256"] == old["sha256"],
                    "locator historical identity")
            state = overlay["route"]
            if overlay.get("current_path"):
                require(overlay["current_commit"] == BASE, "locator baseline")
                new = anchored(BASE, overlay["current_path"], overlay["current_sha256"], overlay["current_git_blob"])
        elif state in ("CURRENT_SOURCE_DELTA_REVIEW", "CURRENT_EXACT_REUSE_CANDIDATE"):
            new = anchored(BASE, g["path"], blob=g["current"]["git_blob_sha"], length=g["current"]["byte_length"])
        else:
            require(state == "HISTORICAL_PROTOCOL_ONLY", "unrouted current evidence: " + gid)
        item = {"id": gid, "historical": list(oldrows.values()), "current": new,
                "route": state, "consumers": g["consumers"],
                "semantic_admission": "PENDING"}
        if gid in overlays:
            item["scope"] = overlays[gid]["scope"]
        if new is not None:
            different = new["sha256"] != old["sha256"]
            expect_changed = state in ("CURRENT_SOURCE_DELTA_REVIEW", "CANONICAL_RELOCATION_CHANGED_DELTA_REVIEWED")
            require(different == expect_changed, "unexpected content delta " + gid)
            if different:
                patch = diff(old["path"], new["path"], raw(old), raw(new))
                if patch is not None:
                    item["diff"] = "deltas/" + gid + ".diff"
                    write(item["diff"], patch)
                else:
                    item["diff"] = None
                changed.append(item)
        routed.append(item)
    require(len(by_index) == 2030, "source occurrence count")
    require(len(changed) == 64 and sum(g["current"] is not None for g in routed) == 257,
            "current/delta population")
    require(sum(g["route"] == "HISTORICAL_CUSTODY_VERIFIED_CURRENT_EQUIVALENCE_HOLD" for g in routed) == 1,
            "historical-only hold")
    evidence(locator["canonical_source_map"]["commit"], locator["canonical_source_map"])
    rows = []
    receipt_ids = set()
    request_units = {u["key"]: (w["layer"], w["dispatch_status"], u) for w in req["waves"] for u in w["units"]}
    require(set(request_units) == set(candidate) and len(req["waves"]) == 4, "review wave population")
    for d in idx["documents"]:
        key = d["key"]
        a = original[key]
        c = d["candidate"]
        old = anchored(PACKAGE_PIN, d["original"]["path"], a["body"]["sha256"],
                       d["original"]["git_blob_sha"], a["body"]["byte_length"])
        new = anchored(PIN, c["path"], c["sha256"], c["git_blob_sha"], c["byte_length"])
        require(d["original"]["path"] == package["path"].rsplit("/", 1)[0] + "/" + a["body"]["path"],
                "original locator " + key)
        require(d["layer"] == a["layer"] and new["bytes"] <= c["preparation_ceiling"], "candidate limits")
        text = raw(new).decode("utf-8")
        headings = [line[3:] for line in text.splitlines() if line.startswith("## ")]
        require(len(headings) == c["h2_count"] == len(set(headings)), "H2 count/uniqueness " + key)
        folder = f"waves/L{d['layer']}/{key}/"
        write(folder + "original.md", raw(old))
        write(folder + "candidate.md", raw(new))
        write(folder + "body.diff", diff(key, key, raw(old), raw(new)) or b"")
        reviews = []
        require(len(a["semantic_review_refs"]) == len(d["historical_review_refs"]) == 2, "review pair")
        for original_ref, pinned_ref in zip(a["semantic_review_refs"], d["historical_review_refs"]):
            require(original_ref["payload_path"] == pinned_ref["payload_path"] and
                    original_ref["sha256"] == pinned_ref["sha256"], "review reference identity")
            row = anchored(pinned_ref.get("commit", PACKAGE_PIN), original_ref["payload_path"],
                           original_ref["sha256"], pinned_ref.get("git_blob_sha"))
            receipt_ids.add(row["sha256"])
            reviews.append({**row, "scope": "ORIGINAL_ONLY"})
        payloads = []
        for role in ("recipe_ref", "producer_request_ref", "producer_response_ref"):
            item = a.get(role)
            if item and item.get("sha256") and item.get("payload_path"):
                payloads.append({"role": role, **evidence(PACKAGE_PIN, item)})
        provenance = []
        for raw_evidence in a.get("evidence", []):
            item = json.loads(raw_evidence) if isinstance(raw_evidence, str) else raw_evidence
            if item.get("sha256") and (item.get("payload_path") or item.get("path")):
                payloads.append({"role": "historical_evidence", **evidence(PACKAGE_PIN, item)})
            else:
                provenance.append(item)
        edges = d["build_dependencies"]
        require([x["key"] for x in edges] == [x["key"] for x in a["build_dependencies"]], "build edges")
        for edge in edges:
            pred = candidate[edge["key"]]
            require(pred["layer"] < d["layer"] and pred["candidate"]["sha256"] == edge["sha256"]
                    and pred["candidate"]["path"] == edge["path"], "dependency identity")
        layer, status, unit = request_units[key]
        require(layer == d["layer"] and unit["sha256"] == c["sha256"] and unit["path"] == c["path"]
                and not unit["new_decisions"], "request candidate identity")
        require(status == ("READY_FOR_TRANSPORT_PREPARATION" if layer == 1 else "WAIT_PREDECESSOR_ADMISSION"),
                "request sequencing")
        require(unit["predecessors"] == [{"key": e["key"], "sha256": e["sha256"]} for e in edges],
                "request dependency identity")
        source_ids = [by_index[(key, i)] for i in range(len(a["source_refs"]))]
        require(len(source_ids) == d["source_reference_count"], "document source count")
        row = {"key": key, "layer": layer, "original": old, "candidate": new, "original_metadata": a,
               "historical_reviews": reviews, "historical_payloads": payloads, "historical_provenance": provenance,
               "source_group_ids_in_original_order": source_ids, "predecessors": edges,
               "review_dispatch": "L1_TRANSPORT_ONLY" if layer == 1 else "WAIT_PREDECESSOR_ADMISSION",
               "semantic_admission": "PENDING", "runtime_binding": "NOT_RUN"}
        js(folder + "evidence.json", row)
        rows.append(row)
    require(len(receipt_ids) == 14, "receipt population")
    require(sum(len(x["predecessors"]) for x in rows) == 23, "build edge population")
    oracle_rows = []
    oracle_blobs = {
        "L1-A.json": "35c2d9887077004b4d2dcd0387bb007865710438",
        "L1-B.json": "ff36d4ff8494404abdc4b5e2dcd9e1111ecf6da0",
        "L1-C.json": "daee82700eda1dd7340dc51df3c6d8428882b066",
        "L2-all.json": "4d3c922994166413fb7795808a13e9ad72f1682e",
        "L3-flows.json": "536f41f97bbb3a0b023055161d81eb8d6a5ee971",
        "L4-ownership.json": "51e1c0e015810c553007696170722da9c7b8bee8",
        "ownership-cases.json": "e6c78945fbb3374cce3ea6f7d8b6fec70ca271f2",
    }
    for name, blob in oracle_blobs.items():
        row = anchored(PACKAGE_PIN, ROOT + "oracles/" + name, blob=blob)
        oracle_rows.append(row)
        write("oracles/" + name, raw(row))
    evidence(PACKAGE_PIN, pkg["contract"]["oracle_ref"])
    for name in ("s3-relay-l1-intake-20.json", "s3-maestro-seat-composition-deltas-21.json",
                 "s3-maestro-v2-coordination-deltas-22.json", "s3-guides-specialist-integration-deltas-23.json",
                 "s3-runtime-integration-deltas-24.json", "s3-maestro-integrations-l1-intake-25.json",
                 "s3-local-l2-intake-26.json", "s3-flow-l3-intake-27.json", "s3-root-l4-intake-28.json"):
        read_manifest(name)
    by_key = {x["key"]: x for x in rows}
    entry = raw(by_key["s3-l4-entry"]["candidate"]).decode()
    heads = []
    for key in ("s3-l1-relay", "s3-l1-integrations"):
        heads.extend(line[3:] for line in raw(by_key[key]["candidate"]).decode().splitlines() if line.startswith("## "))
    require(len(heads) == 18 and all(entry.count("- " + chr(96) + h + chr(96)) == 1 for h in heads),
            "entry catalogue mismatch")
    js("source-route-index.json", routed)
    js("source-delta-index.json", changed)
    js("oracle-index.json", oracle_rows)
    body_bytes = sum(x["candidate"]["bytes"] for x in rows)
    require(body_bytes == 140311, "candidate bytes population")
    summary.update({"state": "TRANSPORT_VERIFIED_NOT_ADMITTED", "documents": len(rows),
                    "candidate_body_bytes": body_bytes, "historical_source_groups": len(routed),
                    "source_reference_occurrences": len(by_index), "current_source_groups": 257,
                    "changed_source_groups": len(changed), "historical_only_current_equivalence_holds": 1,
                    "historical_review_receipts": len(receipt_ids), "build_edges": 23,
                    "oracles": len(oracle_rows), "entry_catalog_h2": len(heads),
                    "ready_for_independent_review": ["L1"], "later_waves": "WAIT_PREDECESSOR_ADMISSION",
                    "new_judge_votes": 0})

try:
    build()
except Exception as exc:
    summary["error"] = str(exc)
    raise
finally:
    summary["deduplicated_objects"] = len(objects)
    js("object-index.json", objects)
    js("summary.json", summary)
    print(json.dumps(summary, ensure_ascii=False))
