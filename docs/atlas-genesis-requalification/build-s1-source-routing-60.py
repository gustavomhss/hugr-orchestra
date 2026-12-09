#!/usr/bin/env python3
"""Read-only S1 source and dependency routing. No product execution, judges or admission."""
import collections
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath

PIN = "0d645d3c00335de04ac73a095d32ee613607ffc3"
PACKAGE = "6ebae221780d84218c9c3490207b31d4d4d9c745"
BASE = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
HIST = "1cde2ff7a71bcf7aecb5d030917b577165135d38"
PROTOCOL = "ee2521a5b966bd505cc95bd1c733e09e12f33531"
ROOT = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s1/"
PREFIX = "docs/atlas-genesis-requalification/"
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
summary = {"state": "HOLD_INCOMPLETE_ROUTING", "baseline": BASE, "package_commit": PACKAGE,
           "input_note_commit": PIN, "semantic_admission": "PENDING", "new_judge_votes": 0,
           "runtime_binding": "NOT_RUN", "publication": "NOT_RUN", "activation": "NOT_RUN"}
trees, blobs = {}, {}

def require(ok, message):
    if not ok:
        raise ValueError(message)

def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args], stderr=subprocess.PIPE)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def write(name, data):
    (OUT / name).write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

def path_ok(path):
    return isinstance(path, str) and bool(path) and not path.startswith("/") and "\\" not in path and all(x not in ("", ".", "..") for x in path.split("/"))

def tree(commit):
    require(bool(re.fullmatch("[a-f0-9]{40}", commit)), "invalid pin")
    if commit not in trees:
        entries = {}
        for row in git("ls-tree", "-r", "-z", "--full-tree", commit).split(b"\0"):
            if not row:
                continue
            meta, name = row.split(b"\t", 1)
            mode, typ, obj = meta.decode("ascii").split(" ")
            path = name.decode("utf-8")
            require(path not in entries, "duplicate tree path")
            entries[path] = {"mode": mode, "type": typ, "git_blob_sha": obj}
        trees[commit] = entries
    return trees[commit]

def blob(obj):
    require(bool(re.fullmatch("[a-f0-9]{40}", obj)), "invalid blob")
    if obj not in blobs:
        data = git("cat-file", "blob", obj)
        require(hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest() == obj,
                "blob identity")
        blobs[obj] = {"sha256": sha(data), "byte_length": len(data)}
    return blobs[obj]

def exact(commit, path, expected_hash=None, expected_blob=None):
    require(path_ok(path), "invalid path")
    row = tree(commit).get(path)
    require(row is not None and row["type"] == "blob" and row["mode"] != "120000",
            "missing/nonregular historical file: " + commit + ":" + path)
    obj = row["git_blob_sha"]
    meta = blob(obj)
    require(expected_blob is None or obj == expected_blob, "historical blob mismatch: " + path)
    require(expected_hash is None or meta["sha256"] == expected_hash, "historical digest mismatch: " + path)
    return {"commit": commit, "path": path, "git_blob_sha": obj, **meta}

def read_json(commit, path, expected_blob=None):
    row = exact(commit, path, expected_blob=expected_blob)
    return row, json.loads(git("cat-file", "blob", row["git_blob_sha"]))

def classify(path):
    if path.startswith("modules/atlas/docs/design/genesis-chatgpt-results/"):
        return "HISTORICAL_GENESIS_RECORD_ONLY"
    if path.startswith(".orchestra/skills/execute-genesis/"):
        return "HISTORICAL_PROTOCOL_ONLY"
    return "PRODUCT"

def main():
    package_row, pkg = read_json(PACKAGE, ROOT + "native-package-final-o7.json",
                                 "fc633d72050be6a6868efe83670409a4eb5ecb3e")
    require(pkg["source_revision"] == HIST and pkg["protocol_ref"]["commit"] == PROTOCOL,
            "historical package pin")
    artifacts = pkg["artifacts"]
    by_key = {a["key"]: a for a in artifacts}
    require(len(by_key) == len(artifacts) == 69, "artifact population")
    require(collections.Counter(a["layer"] for a in artifacts) == {1: 43, 2: 11, 3: 7, 4: 8},
            "historical layer population")
    require(set(by_key) == set(pkg["required_artifact_keys"]), "required population")
    current_tree = tree(BASE)
    current_by_blob = collections.defaultdict(list)
    for path, row in current_tree.items():
        if row["type"] == "blob" and row["mode"] != "120000":
            current_by_blob[row["git_blob_sha"]].append(path)

    # Existing notes are reused by exact historical path/blob/digest and current blob,
    # never by a matching name, inferred successor, or accepted claim.
    note_inputs, note_map = {}, collections.defaultdict(list)
    def notes_file(name):
        path = name if name.startswith(PREFIX) else PREFIX + name
        row, data = read_json(PIN, path)
        require(data["baseline"] == BASE, "note baseline mismatch: " + path)
        note_inputs[path] = row
        return row, data

    _, s2route = notes_file("s2-shared-source-routing-32.json")
    _, s2cov = notes_file("s2-source-note-coverage-45.json")
    s2groups = {g["id"]: g for g in s2route["entries"]}
    for g in s2cov["groups"]:
        if g["route"] != "CURRENT_SOURCE_DELTA_REVIEW":
            continue
        route = s2groups[g["id"]]
        d = g["disposition"]
        note = exact(PIN, d["path"], expected_blob=d["git_blob_sha"])
        note_inputs[d["path"]] = note
        current = route["current"].get("git_blob_sha")
        require(current, "missing S2 current identity")
        k = (route["path"], route["historical_git_blob"], route["historical_sha256"], current)
        note_map[k].append({"lane": "S2", "id": g["id"], "note_path": note["path"],
                            "note_git_blob_sha": note["git_blob_sha"], "scope": d["scope"]})
    route_sets = {}
    for name in ("s3-shared-source-routing-18.json", "s4-remaining-source-routing-04.json",
                 "s4-new-source-routing-10.json"):
        _, r = notes_file(name)
        for row in r["entries"]:
            require(row["id"] not in route_sets, "duplicate cross-lane source id")
            route_sets[row["id"]] = row
    for lane, names in (
        ("S3", ["s3-relay-l1-intake-20.json", "s3-maestro-seat-composition-deltas-21.json",
                "s3-maestro-v2-coordination-deltas-22.json", "s3-guides-specialist-integration-deltas-23.json",
                "s3-runtime-integration-deltas-24.json"]),
        ("S4", ["s4-current-source-delta-notes-05.json", "s4-current-source-delta-notes-06.json",
                "s4-rag-documentation-deltas-11.json", "s4-rag-core-deltas-12.json",
                "s4-host-rag-integration-deltas-13.json"])):
        for name in names:
            n, data = notes_file(name)
            for item in data["entries"]:
                g = route_sets[item["id"]]
                old = item.get("historical_git_blob", item.get("historical"))
                new = item.get("current_git_blob", item.get("current"))
                require(item["path"] == g["path"] and old == g["historical_git_blob"] and
                        new == g["current"]["git_blob_sha"] and item.get("note"), "cross-lane note mismatch")
                k = (g["path"], old, g["historical_sha256"], new)
                note_map[k].append({"lane": lane, "id": item["id"], "note_path": n["path"],
                                    "note_git_blob_sha": n["git_blob_sha"],
                                    "scope": item.get("scope", item.get("depth", "SCOPED_STATIC_COMPARISON"))})

    groups = {}
    docs, receipts = [], {}
    for a in artifacts:
        key, body = a["key"], a["body"]
        require(path_ok(body["path"]) and body["encoding"] == "utf-8", "body locator")
        body_row = exact(PACKAGE, ROOT + body["path"], body["sha256"])
        require(body_row["byte_length"] == body["byte_length"], "body length: " + key)
        body_text = git("cat-file", "blob", body_row["git_blob_sha"]).decode("utf-8")
        headings = [l[3:] for l in body_text.splitlines() if l.startswith("## ")]
        sections = re.split(r"\n(?=## )", body_text)
        largest_section = max(len(s.encode("utf-8")) for s in sections)
        review_rows = []
        require(len(a["semantic_review_refs"]) == 2, "historical review pair count")
        for ref in a["semantic_review_refs"]:
            commit = ref.get("commit", PACKAGE)
            path = ref.get("path", ref.get("payload_path"))
            identity = (commit, path, ref["sha256"])
            if identity not in receipts:
                try:
                    row = exact(commit, path, ref["sha256"])
                    receipts[identity] = {**row, "custody": "EXACT_PINNED_BYTES_VERIFIED",
                                           "semantic_scope": "NOT_REEVALUATED"}
                except (ValueError, subprocess.CalledProcessError) as exc:
                    receipts[identity] = {"commit": commit, "path": path, "sha256": ref["sha256"],
                                          "custody": "DIRECT_PIN_CUSTODY_HOLD", "reason": str(exc)}
            review_rows.append(receipts[identity])
        for i, ref in enumerate(a["source_refs"]):
            k = (ref["path"], ref["git_blob_sha"], ref["sha256"])
            group = groups.setdefault(k, {"path": k[0], "historical_git_blob": k[1],
                                          "historical_sha256": k[2], "consumers": []})
            group["consumers"].append({"key": key, "index": i, "commit": ref["commit"]})
        docs.append({"key": key, "layer": a["layer"], "need": a["need"], "body": body_row,
                     "historical_review_refs": review_rows, "build_dependencies": a["build_dependencies"],
                     "source_reference_count": len(a["source_refs"]), "h2_count": len(headings),
                     "duplicate_h2": len(headings) - len(set(headings)), "largest_section_bytes": largest_section,
                     "routine_over_budget": largest_section > 16000, "deep_over_budget": body["byte_length"] > 64000,
                     "historical_validity": a.get("validity"), "admission": "PENDING"})
    require(len(groups) == 1896 and sum(len(g["consumers"]) for g in groups.values()) == 2787,
            "source population")
    require(len(receipts) == 85, "historical receipt population")
    routed, edge_to_id = [], {}
    source_holds = []
    for ordinal, (k, g) in enumerate(sorted(groups.items()), 1):
        gid = "S1-R-" + str(ordinal).zfill(4)
        path, old_obj, old_hash = k
        role = classify(path)
        commits = sorted({c["commit"] for c in g["consumers"]})
        require((role == "PRODUCT" and commits == [HIST]) or
                (role == "HISTORICAL_PROTOCOL_ONLY" and commits == [PROTOCOL]) or
                role == "HISTORICAL_GENESIS_RECORD_ONLY", "source authority classification")
        historical = []
        for commit in commits:
            try:
                historical.append(exact(commit, path, old_hash, old_obj))
            except (ValueError, subprocess.CalledProcessError) as exc:
                source_holds.append({"id": gid, "commit": commit, "path": path,
                                     "reason": str(exc), "state": "DIRECT_PIN_CUSTODY_HOLD"})
        row = {**g, "id": gid, "historical_commits": commits, "historical": historical,
               "current": None, "reused_notes": [], "semantic_admission": "PENDING"}
        if len(historical) != len(commits):
            row["route"] = "HISTORICAL_SOURCE_CUSTODY_HOLD"
        elif role != "PRODUCT":
            row["route"] = role
        else:
            new = current_tree.get(path)
            if new is not None and new["type"] == "blob" and new["mode"] != "120000":
                current = exact(BASE, path)
                row["current"] = current
                if current["git_blob_sha"] == old_obj:
                    require(current["sha256"] == old_hash, "exact current identity")
                    row["route"] = "CURRENT_EXACT_REUSE_CANDIDATE"
                else:
                    row["reused_notes"] = note_map.get((path, old_obj, old_hash, current["git_blob_sha"]), [])
                    row["route"] = ("CURRENT_DELTA_PRIOR_NOTE_REUSE_CANDIDATE" if row["reused_notes"]
                                    else "CURRENT_SOURCE_DELTA_REVIEW")
            else:
                locators = sorted(current_by_blob.get(old_obj, []))
                row["other_exact_blob_locators"] = [
                    {"path": p, "historical_record_only": classify(p) != "PRODUCT"} for p in locators]
                row["route"] = ("CURRENT_EXACT_RELOCATION_CANDIDATE" if any(classify(p) == "PRODUCT" for p in locators)
                                else "CURRENT_PATH_MISSING_FOLLOWUP")
        for c in g["consumers"]:
            key = (c["key"], c["index"])
            require(key not in edge_to_id, "duplicate source edge")
            edge_to_id[key] = row
        routed.append(row)
    require(len(edge_to_id) == 2787, "edge reconciliation")
    doc_order, visiting, visited = [], set(), set()
    def visit(key):
        require(key not in visiting, "cycle in declared historical build graph")
        if key in visited:
            return
        visiting.add(key)
        for dep in by_key[key]["build_dependencies"]:
            require(dep.get("same_package") is True and dep["key"] in by_key, "invalid build dependency")
            require(by_key[dep["key"]]["layer"] <= by_key[key]["layer"], "upward dependency")
            visit(dep["key"])
        visiting.remove(key)
        visited.add(key)
        doc_order.append(key)
    for key in by_key:
        visit(key)
    same_layer = [{"dependent": a["key"], "predecessor": dep["key"], "layer": a["layer"]}
                  for a in artifacts for dep in a["build_dependencies"]
                  if by_key[dep["key"]]["layer"] == a["layer"]]
    require(len(doc_order) == 69 and len(same_layer) == 8 and
            sum(len(a["build_dependencies"]) for a in artifacts) == 121, "build graph population")
    for doc in docs:
        r = [edge_to_id[(doc["key"], i)] for i in range(doc["source_reference_count"])]
        doc["source_group_ids_in_order"] = [g["id"] for g in r]
        doc["route_counts"] = dict(collections.Counter(g["route"] for g in r))
        doc["review_readiness"] = "WAIT_DECLARED_PREDECESSOR_ACCEPTANCE" if doc["build_dependencies"] else "SOURCE_REVIEW_REQUIRED"
    group_counts = collections.Counter(g["route"] for g in routed)
    edge_counts = collections.Counter()
    for g in routed:
        edge_counts[g["route"]] += len(g["consumers"])
    require(sum(group_counts.values()) == 1896 and sum(edge_counts.values()) == 2787, "routing totals")
    receipt_holds = [r for r in receipts.values() if r["custody"] != "EXACT_PINNED_BYTES_VERIFIED"]
    new_deltas = [g for g in routed if g["route"] == "CURRENT_SOURCE_DELTA_REVIEW"]
    next_queue = sorted(new_deltas, key=lambda g: (-len(g["consumers"]), g["path"], g["id"]))
    write("source-route-index.json", {"baseline": BASE, "original_package": package_row,
                                      "prior_note_inputs": list(note_inputs.values()), "entries": routed})
    write("document-index.json", {"documents": docs, "topological_order": doc_order, "same_layer_edges": same_layer})
    write("receipt-custody-index.json", {"receipts": list(receipts.values()), "source_holds": source_holds})
    write("new-delta-queue.json", [{"id": g["id"], "path": g["path"], "edges": len(g["consumers"]),
                                     "historical_git_blob": g["historical_git_blob"],
                                     "current_git_blob": g["current"]["git_blob_sha"]} for g in next_queue])
    # Emit a small deterministic route row per group so the coordinator can reconcile and
    # persist a compact index without re-reading the repository tree through individual calls.
    # These are metadata only, not source contents or receipt text.
    compact = [[g["id"], g["route"], (g["current"] or {}).get("git_blob_sha"),
                [n["id"] for n in g["reused_notes"]]] for g in routed]
    for i in range(0, len(compact), 100):
        print("S1_ROUTE_ROWS " + json.dumps(compact[i:i+100], separators=(",", ":")))
    summary.update(state="SOURCE_ROUTING_VERIFIED_NOT_ADMITTED", documents=69,
                   historical_body_bytes=sum(d["body"]["byte_length"] for d in docs),
                   layers={str(k): v for k,v in collections.Counter(d["layer"] for d in docs).items()},
                   source_groups=1896, source_reference_occurrences=2787, build_edges=121,
                   same_layer_build_edges=len(same_layer), predecessor_free=sum(not d["build_dependencies"] for d in docs),
                   route_groups=dict(group_counts), route_occurrences=dict(edge_counts),
                   historical_review_receipts=len(receipts), historical_review_references=138,
                   direct_receipt_custody_holds=len(receipt_holds), direct_source_custody_holds=len(source_holds),
                   routine_over_budget_documents=[d["key"] for d in docs if d["routine_over_budget"]],
                   deep_over_budget_documents=[d["key"] for d in docs if d["deep_over_budget"]],
                   top_new_delta_queue=[{"id": g["id"], "path": g["path"], "edges": len(g["consumers"])}
                                        for g in next_queue[:12]])
try:
    main()
except Exception as exc:
    summary["error"] = str(exc)
    raise
finally:
    write("summary.json", summary)
    print("S1_ROUTING_SUMMARY " + json.dumps(summary, ensure_ascii=False))
