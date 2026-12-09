#!/usr/bin/env python3
"""Assemble frozen S2 evidence. No product execution or judge dispatch."""
import difflib
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

PIN = "eb087a831c7fa381de61933a5fe6d9158aa9667d"
REQUEST = "ad414386e7eadfff6abb6f9381a1c51e375bc92b"
PACKAGE = "d8420d53b4ad568b5e129ef47915fdef433fd3c5"
BASE = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
HIST = "1cde2ff7a71bcf7aecb5d030917b577165135d38"
PROTOCOL = "ee2521a5b966bd505cc95bd1c733e09e12f33531"
PREFIX = "docs/atlas-genesis-requalification/"
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
objects, locations = {}, {}
summary = dict(state="HOLD_INCOMPLETE_TRANSPORT", candidate_index_commit=PIN,
               review_request_commit=REQUEST, product_comparison_commit=BASE,
               semantic_admission="PENDING", runtime_binding="NOT_RUN",
               publication="NOT_RUN", activation="NOT_RUN", new_judge_votes=0)

def require(ok, message):
    if not ok:
        raise ValueError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def git_blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()

def git_read(ref, path):
    return subprocess.check_output(["git", "show", f"{ref}:{path}"], stderr=subprocess.PIPE)

def write(path, data):
    target = OUT / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)

def dump(path, obj):
    write(path, (json.dumps(obj, ensure_ascii=False, indent=2) + "\n").encode())

def anchor(ref, path, digest=None, blob=None, size=None):
    key = (ref, path)
    if key not in locations:
        data = git_read(ref, path)
        h = sha(data)
        if h not in objects:
            write("objects/" + h, data)
            objects[h] = len(data)
        locations[key] = dict(commit=ref, path=path, sha256=h,
                              git_blob_sha=git_blob(data), bytes=len(data))
    row = locations[key]
    require(digest is None or digest == row["sha256"], "SHA256 mismatch: " + path)
    require(blob is None or blob == row["git_blob_sha"], "Git blob mismatch: " + path)
    require(size is None or size == row["bytes"], "length mismatch: " + path)
    return row

def raw(row):
    return (OUT / "objects" / row["sha256"]).read_bytes()

def manifest(path, blob=None, ref=PIN):
    row = anchor(ref, path, blob=blob)
    write("analysis/" + Path(path).name, raw(row))
    return json.loads(raw(row))

def patch(old, new):
    try:
        a = raw(old).decode("utf-8").splitlines(keepends=True)
        b = raw(new).decode("utf-8").splitlines(keepends=True)
    except UnicodeDecodeError:
        return None
    return "".join(difflib.unified_diff(a, b, fromfile="historical/" + old["path"],
                                       tofile="comparison/" + new["path"], n=3)).encode()

def evidence(ref, item):
    return anchor(item.get("commit", ref), item.get("payload_path") or item["path"],
                  item.get("sha256"), item.get("git_blob_sha"))

def read_receipt(data):
    text = data.decode("utf-8").strip()
    fence = chr(96) * 3
    if text.startswith(fence + "json"):
        require(text.endswith(fence), "unterminated historical JSON receipt")
        text = text[len(fence + "json"):-3].strip()
    return json.loads(text)

def build():
    idx = manifest(PREFIX + "s2-consolidated-candidate-set-51.json",
                   "63a8e9e935e367091adfefb990eaffa64af20a66")
    req = manifest(PREFIX + "s2-semantic-review-request-52.json",
                   "4cd3f118b927af0c6dc0552b1fb445e8dce9f179", REQUEST)
    route = manifest(PREFIX + "s2-shared-source-routing-32.json",
                     "02c42654f09020e0a027cb42af46cbe2511ff89a")
    cov = manifest(PREFIX + "s2-source-note-coverage-45.json",
                   "7561b96742afdfb443adec9529abc10a7a90b754")
    locator = manifest(PREFIX + "s2-locator-and-reuse-overlay-33.json",
                       "9ef44708e4ca150c7ba7d443c448cf5e36121aac")
    require(idx["baseline"] == req["baseline"] == route["baseline"] == cov["baseline"]
            == locator["baseline"] == BASE, "baseline mismatch")
    require(req["candidate_index"]["commit"] == PIN and
            req["candidate_index"]["git_blob_sha"] == "63a8e9e935e367091adfefb990eaffa64af20a66",
            "request/index identity")
    require(idx["routing_reconciliation"]["state"] == "VERIFIED", "unverified routing")
    package = idx["original_package"]
    require(package == req["original_package"] == route["original_package"] and
            package["commit"] == PACKAGE, "package identity")
    pkgrow = anchor(PACKAGE, package["path"], blob=package["git_blob_sha"])
    pkg = json.loads(raw(pkgrow))
    root = package["path"].rsplit("/", 1)[0] + "/"
    require(pkg["source_revision"] == HIST and pkg["protocol_ref"]["commit"] == PROTOCOL,
            "source/protocol pin")
    evidence(PROTOCOL, pkg["protocol_ref"])
    write("original-native-package.json", raw(pkgrow))
    dump("review-request.json", req)

    original = {x["key"]: x for x in pkg["artifacts"]}
    candidate = {x["key"]: x for x in idx["documents"]}
    covdocs = {x["key"]: x for x in cov["documents"]}
    require(len(original) == len(candidate) == len(covdocs) == len(pkg["artifacts"])
            == len(idx["documents"]) == 13 and set(original) == set(candidate) == set(covdocs),
            "document population")
    intakes = {}
    for ref in idx["intake_manifests"]:
        item = manifest(ref["path"], ref["git_blob_sha"])
        for d in item.get("documents", [item.get("document")]):
            require(d is not None and d["key"] not in intakes, "duplicate intake")
            intakes[d["key"]] = d
    require(set(intakes) == set(candidate), "intake population")
    notes = {}
    for ref in cov["inputs"]:
        notes[ref["path"]] = manifest(ref["path"], ref["git_blob_sha"])
    groups = {g["id"]: g for g in route["entries"]}
    scopes = {g["id"]: g for g in cov["groups"]}
    holds = {g["id"]: g for g in locator["holds"]}
    require(len(groups) == len(route["entries"]) == len(scopes) == 596 and
            set(groups) == set(scopes) and set(holds) == {"S2-R-109", "S2-R-242", "S2-R-336"},
            "source or hold population")
    reused = locator["reused_source_notes"]
    require(len(reused) == 1 and reused[0]["id"] == "S2-R-014", "cross-lane note")
    cross = reused[0]["source_note"]
    manifest(cross["path"], cross["git_blob_sha"])

    by_index, routed, changed = {}, [], []
    for gid, g in sorted(groups.items()):
        require(g["historical_commits"] == [HIST], "historical source pin: " + gid)
        old = anchor(HIST, g["path"], g["historical_sha256"], g["historical_git_blob"])
        scope = scopes[gid]
        require(scope["route"] == g["route"], "route scope mismatch: " + gid)
        disposition = scope["disposition"]
        if disposition.get("path"):
            require(disposition["path"] in notes, "unbound note: " + gid)
            anchor(PIN, disposition["path"], blob=disposition["git_blob_sha"])
        for consumer in g["consumers"]:
            key = (consumer["key"], consumer["index"])
            require(key not in by_index, "duplicate source occurrence")
            ref = original[key[0]]["source_refs"][key[1]]
            require(ref["commit"] == consumer["commit"] == HIST and ref["path"] == g["path"]
                    and ref["sha256"] == old["sha256"] and ref["git_blob_sha"] == old["git_blob_sha"],
                    "historical source edge mismatch: " + gid)
            by_index[key] = gid
        item = dict(id=gid, historical=old, current=None, route=g["route"],
                    disposition=disposition, consumers=g["consumers"], semantic_admission="PENDING")
        if gid in holds:
            hold = holds[gid]
            require(g["route"] == "CURRENT_PATH_MISSING_FOLLOWUP" and
                    hold["historical"]["sha256"] == old["sha256"] and
                    hold["historical"]["git_blob_sha"] == old["git_blob_sha"],
                    "historical hold identity: " + gid)
            require(not subprocess.check_output(["git", "ls-tree", BASE, "--", g["path"]]).strip(),
                    "held path present at baseline: " + gid)
            for inspected in hold["current_scope"]["inspected_evidence"]:
                anchor(BASE, inspected["path"], blob=inspected["git_blob_sha"])
            item["historical_only_hold"] = hold
        else:
            new = anchor(BASE, g["path"], blob=g["current"]["git_blob_sha"],
                         size=g["current"].get("byte_length"))
            item["current"] = new
            is_delta = g["route"] == "CURRENT_SOURCE_DELTA_REVIEW"
            require(g["route"] in ("CURRENT_SOURCE_DELTA_REVIEW", "CURRENT_EXACT_REUSE_CANDIDATE")
                    and (old["sha256"] != new["sha256"]) == is_delta,
                    "content delta mismatch: " + gid)
            if is_delta:
                diff = patch(old, new)
                item["diff"] = None
                if diff is not None:
                    item["diff"] = "deltas/" + gid + ".diff"
                    write(item["diff"], diff)
                changed.append(item)
        routed.append(item)
    require(len(by_index) == 756 and len(changed) == 193 and
            sum(x["current"] is not None for x in routed) == 593, "source route totals")

    request_units = {u["key"]: (w["layer"], w["dispatch_status"], u)
                     for w in req["waves"] for u in w["units"]}
    require(len(req["waves"]) == 4 and set(request_units) == set(candidate), "request population")
    rows, receipt_ids = [], set()
    for d in idx["documents"]:
        key = d["key"]
        a, intake, cdoc = original[key], intakes[key], covdocs[key]
        c = d["candidate"]
        require(a["layer"] == d["layer"] == cdoc["layer"] and
                a["body"]["sha256"] == d["original"]["sha256"] and
                a["body"]["path"] == d["original"]["path"] and
                a["body"]["byte_length"] == d["original"]["byte_length"], "historical body: " + key)
        old = anchor(PACKAGE, root + a["body"]["path"], a["body"]["sha256"],
                     intake["original_git_blob"], a["body"]["byte_length"])
        new = anchor(PIN, c["path"], c["sha256"], c["git_blob_sha"], c["byte_length"])
        text = raw(new).decode("utf-8")
        heads = [line[3:] for line in text.splitlines() if line.startswith("## ")]
        sections = re.split(r"\n(?=## )", text)
        require(heads == d["headings"] and len(heads) == len(set(heads)) and
                max(len(x.encode()) for x in sections) <= 16000 and new["bytes"] <= 64000,
                "body/section limits: " + key)
        oldlines, newlines = raw(old).decode("utf-8").split("\n"), text.split("\n")
        inserts = {p["original_line"]: p for p in intake["patches"]}
        require(len(inserts) == intake["counts"]["inserted_scoped_paragraphs"], "insertion count")
        j = 0
        for n, line in enumerate(oldlines, 1):
            require(j < len(newlines) and newlines[j] == line, "historical line changed: " + key)
            j += 1
            if n in inserts:
                p = inserts[n]
                require(j + 1 < len(newlines) and newlines[j] == "" and
                        sha(line.encode()) == p["original_line_sha256"] and
                        sha(newlines[j+1].encode()) == p["added_text_sha256"],
                        "insertion identity: " + key)
                j += 2
        require(j == len(newlines), "unaccounted body bytes: " + key)
        edges = d["build_dependencies"]
        require([x["key"] for x in edges] == [x["key"] for x in a["build_dependencies"]],
                "build graph mismatch: " + key)
        for e in edges:
            pred = candidate[e["key"]]
            require(pred["layer"] < d["layer"] and
                    pred["candidate"]["sha256"] == e["candidate_sha256"] and
                    pred["candidate"]["git_blob_sha"] == e["candidate_git_blob_sha"],
                    "predecessor identity: " + key)
        layer, status, unit = request_units[key]
        require(layer == d["layer"] and unit["sha256"] == new["sha256"] and
                unit["path"] == new["path"] and unit["byte_length"] == new["bytes"] and
                not unit["new_decisions"] and
                status == ("READY_FOR_TRANSPORT_PREPARATION" if layer == 1 else "WAIT_PREDECESSOR_ADMISSION"),
                "review request identity/sequence: " + key)
        require(unit["predecessors"] == [{"key": e["key"], "sha256": e["candidate_sha256"]} for e in edges],
                "request dependency mismatch")
        refs = [by_index[(key, i)] for i in range(len(a["source_refs"]))]
        require(len(refs) == d["source_reference_count"] and
                refs == [x["id"] for x in cdoc["references"]] ==
                [x["id"] for x in intake["source_references"]], "document source routing: " + key)

        reviews = []
        require(len(a["semantic_review_refs"]) == len(d["historical_review_refs"]) == 2,
                "historical review pair: " + key)
        for aref, iref in zip(a["semantic_review_refs"], d["historical_review_refs"]):
            require(aref["payload_path"] == iref["payload_path"] and aref["sha256"] == iref["sha256"],
                    "historical review identity: " + key)
            receipt = evidence(PACKAGE, iref)
            parsed = read_receipt(raw(receipt))
            require(any(x["key"] == key and x["body_sha256"] == old["sha256"] and
                        x["verdict"] == "PASS" for x in parsed["artifacts"]),
                    "original PASS body binding: " + key)
            receipt_ids.add(receipt["sha256"])
            reviews.append(dict(receipt, scope="ORIGINAL_ONLY"))
        payloads = []
        for role in ("recipe_ref", "producer_request_ref", "producer_response_ref"):
            ref = a.get(role)
            if ref and ref.get("sha256") and ref.get("payload_path"):
                payloads.append(dict(evidence(PACKAGE, ref), role=role))
        for entry in a.get("evidence", []):
            ref = json.loads(entry) if isinstance(entry, str) else entry
            if ref.get("sha256") and (ref.get("payload_path") or ref.get("path")):
                payloads.append(dict(evidence(PACKAGE, ref), role="historical_evidence"))
        folder = f"waves/L{layer}/{key}/"
        write(folder + "original.md", raw(old))
        write(folder + "candidate.md", raw(new))
        write(folder + "body.diff", patch(old, new) or b"")
        row = dict(key=key, layer=layer, original=old, candidate=new,
                   original_metadata=a, source_group_ids_in_original_order=refs,
                   historical_reviews=reviews, historical_payloads=payloads, predecessors=edges,
                   review_dispatch="L1_TRANSPORT_ONLY" if layer == 1 else "WAIT_PREDECESSOR_ADMISSION",
                   semantic_admission="PENDING", runtime_binding="NOT_RUN")
        dump(folder + "evidence.json", row)
        rows.append(row)
    require(len(receipt_ids) == 14 and sum(len(r["historical_reviews"]) for r in rows) == 26,
            "historical receipt population")
    require(sum(len(r["predecessors"]) for r in rows) == 32, "build edge total")

    # Check the judge-only oracle without including its content in the bundle.
    oracle_ref = pkg["contract"]["oracle_ref"]
    oracle_data = git_read(PACKAGE, oracle_ref["payload_path"])
    require(sha(oracle_data) == oracle_ref["sha256"], "reserved oracle identity")
    dump("reserved-oracle-custody.json", dict(commit=PACKAGE, path=oracle_ref["payload_path"],
         sha256=sha(oracle_data), git_blob_sha=git_blob(oracle_data), bytes=len(oracle_data),
         content_in_bundle=False, access="JUDGE_ONLY_SEPARATE_AUTHORIZED_CUSTODY"))
    entry = next(x for x in rows if x["key"] == "s2.l4.entry")
    destinations = []
    for line in raw(entry["candidate"]).decode().splitlines():
        m = re.match(r"^\| .*? \| \x60(s2\.l[1-4]\.[\w-]+)\x60 \| (.*?) \|$", line)
        if m:
            key, labels = m[1], re.findall("“([^”]+)”", m[2])
            require(key in candidate and labels and
                    all(h in candidate[key]["headings"] for h in labels), "entry target: " + key)
            destinations.append((key, labels))
    require(len(destinations) == len({k for k, _ in destinations}) == 12 and
            sum(len(h) for _, h in destinations) == 18, "navigation population")
    require([(x["key"], x["headings"]) for x in idx["entry_navigation"]] == destinations,
            "entry navigation drift")
    require(sum(r["candidate"]["bytes"] for r in rows) == 326029, "candidate byte population")
    dump("source-route-index.json", routed)
    dump("source-delta-index.json", changed)
    dump("candidate-index.json", idx)
    summary.update(state="TRANSPORT_VERIFIED_NOT_ADMITTED", documents=13,
                   candidate_body_bytes=326029, source_groups=596, source_reference_occurrences=756,
                   changed_source_groups=193, historical_only_current_equivalence_holds=3,
                   historical_review_receipts=14, historical_review_references=26, build_edges=32,
                   entry_destinations=12, entry_headings=18, reserved_oracle_identity_verified=True,
                   ready_for_independent_review=["L1"], later_waves="WAIT_PREDECESSOR_ADMISSION")

try:
    build()
except Exception as exc:
    summary["error"] = str(exc)
    raise
finally:
    summary["deduplicated_objects"] = len(objects)
    dump("object-index.json", objects)
    dump("summary.json", summary)
    print(json.dumps(summary, ensure_ascii=False))
