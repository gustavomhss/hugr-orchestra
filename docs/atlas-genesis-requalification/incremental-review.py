#!/usr/bin/env python3
"""Read-only incremental review triage over the exact recovered corpus.

Historical semantic evidence, current source deltas and runtime approval are
separate dimensions. This program cannot approve or publish knowledge.
"""
from __future__ import annotations
import base64
import collections
import hashlib
import io
import json
import pathlib
import re
import runpy
import subprocess
import sys
import zipfile

BASE = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
BODY_SET = "21a6e37d3ca6c427405b77f012f4d2b35a557ac2cb8eb8b625ac848b282d3682"
COLLECTOR = "a2928c77532f9fc43bd9cc111ad8c553d538cd9e"
ROOT = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh"
S5_PACKAGE = "corpus/" + ROOT + "/s5/resume-20261128/combined-partial/native-final-82-custody-verified.json"
COUNTS = {"S1":69,"S2":13,"S3":11,"S4":15,"S5":82}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def git(*args):
    p = subprocess.run(["git", "--no-replace-objects", *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    return p.stdout if p.returncode == 0 else None

def read(ref, path):
    return git("show", f"{ref}:{path}")

def require(ref, path):
    raw = read(ref, path)
    if raw is None:
        raise RuntimeError(f"missing pinned input {ref}:{path}")
    return raw

def save(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")

def safe_path(path):
    return isinstance(path, str) and bool(path) and not path.startswith("/") and "\\" not in path and all(p not in ("", ".", "..") for p in path.split("/"))

def role(path):
    if path.startswith("modules/atlas/docs/design/genesis-chatgpt-results/"):
        return "GENESIS_RECORD"
    if path.startswith(".orchestra/skills/execute-genesis/"):
        return "PROTOCOL_RECORD"
    return "PRODUCT_OR_OTHER_SOURCE"

def explicit_pass(raw, key, digest):
    """Only recognize a structured, exact semantic PASS. Other formats need inspection."""
    try:
        value = json.loads(raw)
    except (ValueError, UnicodeError):
        return False
    def visit(obj):
        if isinstance(obj, list):
            return any(visit(x) for x in obj)
        if isinstance(obj, dict):
            exact = obj.get("key") == key and obj.get("body_sha256", obj.get("bodySha256")) == digest
            if exact and obj.get("verdict") == "PASS" and obj.get("purpose", "semantic-acceptance") != "runtime-import-binding":
                return True
            return any(visit(x) for x in obj.values() if isinstance(x, (dict, list)))
        return False
    return visit(value)

def main(out):
    out.mkdir(parents=True, exist_ok=True)
    # Reuse the already reviewed, finite collector, with its original vector pin.
    # No search for older commits and no reconstruction of historical CAS identities.
    collector = out / "pinned-collector.py"
    collector.write_bytes(require(COLLECTOR, "script/atlas-genesis-review-corpus.py"))
    old_argv = sys.argv[:]
    sys.argv = [str(collector), str(out / "material")]
    try:
        state = runpy.run_path(str(collector))
    finally:
        sys.argv = old_argv
        collector.unlink()
    records = state["records"]
    pins = state["PINS"]
    if {lane:len(items) for lane,items in records.items()} != COUNTS:
        raise RuntimeError("recovered population mismatch")
    rows = sorted(f"{lane}\0{key}\0{doc['body_sha256']}\0{doc['bytes']}\n"
                  for lane, items in records.items() for key, doc in items.items())
    if sha("".join(rows).encode()) != BODY_SET:
        raise RuntimeError("exact recovered body population changed")
    for items in records.values():
        for doc in items.values():
            raw = (out / "material" / doc["body"]).read_bytes()
            if sha(raw) != doc["body_sha256"] or len(raw) != doc["bytes"]:
                raise RuntimeError("body digest mismatch")
    packages = {}
    package_digests = {}
    for lane, path in state["sources"].items():
        raw = require(pins[lane], path)
        packages[lane] = json.loads(raw)
        package_digests[lane] = sha(raw)
    # The S5 final package is an exact member of an already verified split ZIP.
    # It is NOT a file in the live source tree.
    candidates = []
    for raw, origin in state["s5_archives"]:
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            if S5_PACKAGE in z.namelist():
                candidates.append(z.read(S5_PACKAGE))
    if not candidates or len(set(candidates)) != 1:
        raise RuntimeError("S5 final package absent or ambiguous")
    packages["S5"] = json.loads(candidates[0])
    package_digests["S5"] = sha(candidates[0])
    specs = {}
    for lane, package in packages.items():
        by_key = {}
        for item in package["artifacts"]:
            key = item["key"]
            if key in by_key:
                raise RuntimeError("duplicate artifact key")
            by_key[key] = item
        if set(by_key) != set(records[lane]):
            raise RuntimeError("package/recovery keys mismatch: " + lane)
        for key, item in by_key.items():
            doc = records[lane][key]
            if item["body"]["sha256"] != doc["body_sha256"] or item["body"]["byte_length"] != doc["bytes"]:
                raise RuntimeError("manifest does not bind recovered body: " + key)
            specs[(lane, key)] = item

    # Index already validated archive bytes by digest. S2's named source archive
    # is also available at its existing pin; no archive extraction is necessary.
    archive = dict(state["archive_bodies"])
    s2 = read(pins["S2"], ROOT + "/s2/archives/native-final-preparation-and-source-root.zip")
    if s2:
        with zipfile.ZipFile(io.BytesIO(s2)) as z:
            for item in z.infolist():
                if not item.is_dir() and safe_path(item.filename) and item.file_size <= 8*1024*1024:
                    data = z.read(item)
                    archive.setdefault(sha(data), (data, "S2 source archive!" + item.filename))

    # Fetch only immutable commits explicitly named by original semantic refs,
    # if not already present. A failed fetch leaves receipts unresolved.
    review_commits = sorted({r["commit"] for item in specs.values()
        for r in item.get("semantic_review_refs", [])
        if isinstance(r, dict) and re.fullmatch(r"[a-f0-9]{40}", str(r.get("commit", "")))})
    missing = [ref for ref in review_commits if git("cat-file", "-e", ref + "^{commit}") is None]
    if len(missing) > 20:
        raise RuntimeError("unexpected historical review commit population")
    if missing:
        subprocess.run(["git", "fetch", "--no-tags", "--depth", "1", "origin", *missing], check=False)

    receipt_cache = {}
    def locate(lane, ref):
        digest = ref.get("sha256")
        path = ref.get("path", ref.get("payload_path"))
        if not isinstance(digest, str) or not re.fullmatch(r"[a-f0-9]{64}", digest) or not safe_path(path):
            return None, "INVALID_REF"
        pin = ref.get("commit", pins[lane])
        if not isinstance(pin, str) or not re.fullmatch(r"[a-f0-9]{40}", pin):
            return None, "INVALID_PIN"
        cache_key = (pin, path, digest)
        if cache_key in receipt_cache:
            return receipt_cache[cache_key]
        raw = read(pin, path)
        if raw is not None and sha(raw) == digest:
            found = (raw, pin + ":" + path)
        elif digest in archive:
            found = archive[digest]
        else:
            found = (None, "UNRESOLVED_OR_DIGEST_MISMATCH")
        receipt_cache[cache_key] = found
        return found

    # Exact current source hashes once per distinct path. A unique same-blob
    # successor is a relocation *candidate*, not an automatic proof of meaning.
    tree = git("ls-tree", "-r", "-z", BASE)
    if tree is None:
        raise RuntimeError("current baseline unavailable")
    current_paths = {}
    paths_by_blob = collections.defaultdict(list)
    for line in tree.split(b"\0"):
        if not line:
            continue
        metadata, rawpath = line.split(b"\t", 1)
        mode, kind, oid = metadata.decode("ascii").split()
        path = rawpath.decode("utf-8")
        if kind == "blob":
            current_paths[path] = oid
            paths_by_blob[oid].append(path)
    current_hashes = {}
    units = {}
    docs = {}
    for (lane, key), item in specs.items():
        doc = records[lane][key]
        identity = lane + ":" + key
        linked = []
        direct = collections.Counter()
        receipts = []
        for ref in item.get("semantic_review_refs", []):
            if not isinstance(ref, dict):
                receipts.append({"state":"INVALID_REF"})
                continue
            raw, origin = locate(lane, ref)
            receipts.append({"reference":ref, "bytes_verified":raw is not None, "origin":origin,
                             "structured_exact_semantic_pass":bool(raw is not None and explicit_pass(raw,key,doc["body_sha256"]))})
        for ref in item.get("source_refs", []):
            if not isinstance(ref, dict) or not safe_path(ref.get("path")):
                direct["INVALID_REF"] += 1
                continue
            path = ref["path"]
            expected = ref.get("sha256")
            if path not in current_hashes:
                raw = read(BASE, path) if path in current_paths else None
                current_hashes[path] = sha(raw) if raw is not None else None
            current = current_hashes[path]
            if current is not None and expected == current:
                direct["IDENTICAL_BYTES"] += 1
                continue
            source_role = role(path)
            blob = ref.get("git_blob_sha")
            successors = [p for p in paths_by_blob.get(blob, []) if p != path]
            if source_role != "PRODUCT_OR_OTHER_SOURCE":
                raw, origin = locate(lane, ref)
                status = "HISTORICAL_RECORD_EXACT" if raw is not None else "HISTORICAL_RECORD_CUSTODY_PENDING"
            elif len(successors) == 1:
                origin = None
                status = "EXACT_GIT_RELOCATION_CANDIDATE"
            else:
                origin = None
                status = "CURRENT_SOURCE_MISSING" if current is None else "CURRENT_SOURCE_CHANGED_OR_UNBOUND"
            direct[status] += 1
            group = (path, expected, current, status)
            if group not in units:
                units[group] = {"path":path,"historical_sha256":expected,"current_sha256":current,
                                "role":source_role,"status":status,"historical_origin":origin,
                                "same_git_blob_successors":successors,"consumers":[]}
            units[group]["consumers"].append(identity)
            linked.append(group)
        deps = item.get("build_dependencies", [])
        internal = [lane + ":" + d["key"] for d in deps if isinstance(d,dict) and d.get("same_package") is True and isinstance(d.get("key"),str)]
        external = [d for d in deps if not (isinstance(d,dict) and d.get("same_package") is True and isinstance(d.get("key"),str))]
        membership = [k for k in item.get("input_keys",[]) if isinstance(k,str) and k.startswith("members:")]
        active = sum(direct[k] for k in ("INVALID_REF","EXACT_GIT_RELOCATION_CANDIDATE","CURRENT_SOURCE_MISSING","CURRENT_SOURCE_CHANGED_OR_UNBOUND"))
        docs[identity] = {"lane":lane,"key":key,"body_sha256":doc["body_sha256"],"bytes":doc["bytes"],
            "historical_package_state":packages[lane].get("package_state"),
            "historical_receipts":receipts,"direct":dict(direct),"source_groups":linked,
            "build_dependencies":internal,"external_or_unresolved_build_dependencies":external,
            "navigation":item.get("navigation",[]),"membership_inputs":membership,
            "direct_active_delta":active>0,"historical_custody_pending":direct["HISTORICAL_RECORD_CUSTODY_PENDING"]>0,
            "runtime_binding":"PENDING","publication":"NOT_AUTHORIZED"}
    # Propagate only build edges. A navigation link is not a derivation edge.
    affected = {k for k,d in docs.items() if d["direct_active_delta"] or d["historical_custody_pending"] or d["external_or_unresolved_build_dependencies"] or d["membership_inputs"] or any(p not in docs for p in d["build_dependencies"])}
    while True:
        extra = {k for k,d in docs.items() if any(p in affected for p in d["build_dependencies"])}
        if extra <= affected:
            break
        affected |= extra
    for k,d in docs.items():
        d["build_dependency_impact"] = sorted(p for p in d["build_dependencies"] if p in affected or p not in docs)
        d["route"] = ("DELTA_ONLY_REVIEW" if d["direct_active_delta"] else
                      "CUSTODY_OR_DEPENDENCY_CHECK" if k in affected else
                      "PRESERVE_BODY_CANDIDATE")
        if not d["historical_receipts"] or not all(r.get("bytes_verified") for r in d["historical_receipts"]):
            d["historical_acceptance_state"] = "RECEIPT_CUSTODY_PENDING"
        else:
            d["historical_acceptance_state"] = "EXACT_RECEIPT_BYTES_AVAILABLE_INTERPRET_SCOPE"
        d["fresh_judge_decision"] = "NOT_RUN"
    unit_list = []
    ids = {}
    for i,(group,unit) in enumerate(sorted(units.items(),key=lambda pair:repr(pair[0])),1):
        ident = f"SRC-{i:04d}"
        ids[group] = ident
        unit_list.append({"id":ident,**unit,"consumers":sorted(set(unit["consumers"]))})
    for d in docs.values():
        d["source_groups"] = sorted({ids[g] for g in d["source_groups"]})
    summary = {"schema":"genesis-incremental-triage/v1","baseline":BASE,"body_set_sha256":BODY_SET,
        "package_digests":package_digests,"documents":len(docs),
        "routes":dict(collections.Counter(d["route"] for d in docs.values())),
        "direct_reference_counts":dict(sum((collections.Counter(d["direct"]) for d in docs.values()),collections.Counter())),
        "source_units":dict(collections.Counter(u["status"] for u in unit_list)),
        "receipt_custody":dict(collections.Counter(d["historical_acceptance_state"] for d in docs.values())),
        "documents_with_structured_exact_pass_refs":sum(sum(bool(r.get("structured_exact_semantic_pass")) for r in d["historical_receipts"])>=2 for d in docs.values()),
        "limits":["Historical evidence and protocol records are separate custody work; they are not automatically current claims.",
                  "Identical bytes or an exact Git relocation do not prove a claim under changed surrounding contracts.",
                  "Membership and external dependency checks remain explicit.",
                  "Receipt bytes and structured PASS matches are not a fresh semantic decision, and do not prove distinct reviewer identity or exact review scope.",
                  "No runtime binding, publication, activation, or product tests performed."]}
    save(out / "summary.json",summary)
    save(out / "source-worklist.json",unit_list)
    save(out / "document-worklist.json",list(docs.values()))
    # Collect the original exact receipts for the clean candidate population.
    # These are evidence for a reviewer, never newly issued approvals.
    preservation = {"schema":"genesis-preservation-evidence/v1","baseline":BASE,
                    "body_set_sha256":BODY_SET,"documents":[],"receipts":{},"relocations":[]}
    for identity, d in docs.items():
        if d["route"] != "PRESERVE_BODY_CANDIDATE":
            continue
        item = specs[(d["lane"], d["key"])]
        original = records[d["lane"]][d["key"]]
        entry = {"identity":identity,"body":item["body"],"historical_result":original.get("historical_result"),
                 "authority":item.get("authority"),"validity":item.get("validity"),"gaps":item.get("gaps",[]),
                 "source_refs":item.get("source_refs",[]),"input_keys":item.get("input_keys",[]),
                 "build_dependencies":item.get("build_dependencies",[]),"review_refs":[]}
        for ref in item.get("semantic_review_refs", []):
            raw, origin = locate(d["lane"], ref)
            digest = ref["sha256"]
            if raw is None or sha(raw) != digest:
                raise RuntimeError("preservation receipt unavailable: " + identity)
            preservation["receipts"].setdefault(digest,{"origin":origin,"base64":base64.b64encode(raw).decode("ascii")})
            entry["review_refs"].append(ref)
        preservation["documents"].append(entry)
    for unit in unit_list:
        if unit["status"] != "EXACT_GIT_RELOCATION_CANDIDATE":
            continue
        successor, = unit["same_git_blob_successors"]
        data = read(BASE, successor)
        actual = sha(data) if data is not None else None
        if actual != unit["historical_sha256"]:
            status = "SUCCESSOR_DIGEST_MISMATCH"
        elif role(successor) != "PRODUCT_OR_OTHER_SOURCE":
            status = "HISTORICAL_CAPTURE_NOT_ACTIVE_SUCCESSOR"
        else:
            status = "ACTIVE_PATH_BYTES_MATCH_PATH_SEMANTICS_PENDING"
        original = read(BASE, unit["path"])
        preservation["relocations"].append({
            **unit,"successor":successor,"successor_sha256":actual,
            "successor_git_blob":current_paths.get(successor),
            "successor_bytes":len(data) if data is not None else None,
            "original_path_exists":original is not None,
            "original_current_text":original.decode("utf-8") if original is not None and len(original)<2048 else None,
            "disposition":status})
    preservation["counts"] = {
        "documents":len(preservation["documents"]),
        "distinct_receipts":len(preservation["receipts"]),
        "relocations":dict(collections.Counter(x["disposition"] for x in preservation["relocations"])),
        "affected_edges":dict(sum((collections.Counter({x["disposition"]:len(x["consumers"])}) for x in preservation["relocations"]),collections.Counter()))}
    save(out / "preservation-evidence.json", preservation)
    from delta_batch import run as run_delta_batch
    run_delta_batch(out, records, specs, state, unit_list, paths_by_blob)
    print(json.dumps(summary,ensure_ascii=False))

if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]))
