#!/usr/bin/env python3
"""Build a read-only, content-addressed S4 review transport; never execute source evidence."""
import difflib
import hashlib
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4/"
PACKAGE_PIN = "1ac89da7b1c30ca4c36f803c0ea8bc65011aa9db"
BASE = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
FROZEN = "34da8aa2aa2685324894aa3f8c52cfcf6d525b12"
CANDIDATE = "e66fdeec0cadfade90a4a99fba7eb27de59c5b68"
PREFIX = "docs/atlas-genesis-requalification/"
OUT = Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
errors = []
objects = {}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def git_bytes(ref, path):
    return subprocess.check_output(["git", "show", f"{ref}:{path}"], stderr=subprocess.PIPE)

def blob_id(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()

def write(path, data):
    p = OUT / path
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(data)

def js(path, data):
    write(path, (json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode())

def obj(data):
    key = digest(data)
    if key not in objects:
        write("objects/" + key, data)
        objects[key] = len(data)
    return key

def load(name):
    return json.loads(git_bytes(CANDIDATE, PREFIX + name))

def anchored(ref, path, expected_hash=None, expected_blob=None, expected_bytes=None):
    data = git_bytes(ref, path)
    require(expected_hash is None or digest(data) == expected_hash, "SHA256 mismatch: " + path)
    require(expected_blob is None or blob_id(data) == expected_blob, "Git blob mismatch: " + path)
    require(expected_bytes is None or len(data) == expected_bytes, "length mismatch: " + path)
    return data

def diff(path, before, after):
    try:
        a = before.decode("utf-8").splitlines(keepends=True)
        b = after.decode("utf-8").splitlines(keepends=True)
    except UnicodeDecodeError:
        return None
    data = "".join(difflib.unified_diff(a,b,fromfile="historical/" + path,tofile="comparison/" + path,n=3)).encode()
    return data

def evidence_row(ref, path, expected_hash=None, expected_blob=None):
    data = anchored(ref, path, expected_hash, expected_blob)
    return {"commit": ref, "path": path, "git_blob_sha": blob_id(data), "sha256": obj(data), "bytes": len(data)}

pkg_raw = anchored(PACKAGE_PIN, ROOT + "native-package.json", "443caac944c273a6066927caddc7b275ef66c037b3125e42c0fe5b620aa6d69b", "2eea97b78066ff4f535e588cb9248286bb38fe38")
idx_raw = anchored(CANDIDATE, PREFIX + "s4-candidate-set-16.json", "4cac62d41fef98dff8ad0d7a4eeffe386ef5ec77aaa76b7922633a51673d2f83", "38f512beb3989bdf41f147132814ea01a4048ef4")
pkg = json.loads(pkg_raw)
idx = json.loads(idx_raw)
request = json.loads((HERE / "s4-semantic-review-request-17.json").read_bytes())
require(len(pkg["artifacts"]) == len(idx["documents"]) == 15, "candidate population")
require(sum(len(x["build_dependencies"]) for x in idx["documents"]) == 37, "dependency population")
write("original-native-package.json", pkg_raw)
write("candidate-index.json", idx_raw)
js("review-request.json", request)
by_key = {x["key"]: x for x in idx["documents"]}
original_by_key = {x["key"]: x for x in pkg["artifacts"]}
source_objects = {}
review_rows = []
for layer in range(1, 5):
    for d in idx["documents"]:
        if not d["key"].startswith(f"S4:L{layer}:"):
            continue
        a = original_by_key[d["key"]]
        old = anchored(PACKAGE_PIN, ROOT + a["body"]["path"], a["body"]["sha256"], expected_bytes=a["body"]["byte_length"])
        c = d["candidate"]
        new = anchored(CANDIDATE, c["path"], c["sha256"], expected_bytes=c["byte_length"])
        require(len(new) <= c["preparation_ceiling"], "body cap")
        require(d["original_body_sha256"] == digest(old), "original digest anchor")
        name = d["key"].split(":")[-1]
        folder = f"waves/L{layer}/{name}/"
        write(folder+"original.md", old)
        write(folder+"candidate.md", new)
        write(folder+"body.diff", diff(name+".md", old, new) or b"")
        historic = []
        for r in a["semantic_review_refs"]:
            path = r["payload_path"]
            row = evidence_row(PACKAGE_PIN, path, r["sha256"])
            row["scope"] = "ORIGINAL_ONLY"
            historic.append(row)
        source_refs = []
        for s in a["source_refs"]:
            k = (s["commit"], s["path"], s["git_blob_sha"], s["sha256"])
            if k not in source_objects:
                try:
                    source_objects[k] = evidence_row(*k[:2], k[3], k[2])
                except (subprocess.CalledProcessError, ValueError) as e:
                    source_objects[k] = {"commit":k[0],"path":k[1],"git_blob_sha":k[2],"sha256":k[3],"state":"UNAVAILABLE_OR_MISMATCH"}
                    errors.append("historical source: "+ k[0] + ":" + k[1])
            source_refs.append(source_objects[k])
        edges = d["build_dependencies"]
        require([x["key"] for x in edges] == [x["key"] for x in a["build_dependencies"]], "dependency drift")
        for e in edges:
            require(e["candidate_body_sha256"] == by_key[e["key"]]["candidate"]["sha256"], "dependency digest")
        row = {"key":d["key"],"body_sha256":digest(new),"body_bytes":len(new),"original_body_sha256":digest(old),"original_metadata":a,"historical_reviews":historic,"sources":source_refs,"predecessors":edges,"holds":d["holds"],"semantic_admission":"PENDING"}
        js(folder+"evidence.json", row)
        review_rows.append(row)
# Preserve exact original review criteria/oracles without authoring a new oracle.
for wave in request["waves"]:
    for name in wave["oracles"]:
        row = evidence_row(PACKAGE_PIN, ROOT+"oracles/"+name)
        write("oracles/"+name, git_bytes(row["commit"], row["path"]))
# All existing routing notes are included; exact change evidence is deduplicated.
notes = [
  "s4-review-intake-03.json","s4-remaining-source-routing-04.json",
  "s4-current-source-delta-notes-05.json","s4-current-source-delta-notes-06.json",
  "s4-successor-review-intake-07.json","s4-hold-verification-receipt-09.json",
  "s4-build-dependency-impact-09.json","s4-new-source-routing-10.json",
  "s4-rag-documentation-deltas-11.json","s4-rag-core-deltas-12.json",
  "s4-host-rag-integration-deltas-13.json","s4-continuity-host-l1-intake-14.json",
  "s4-composed-flow-intake-15.json","s4-root-intake-16.json"
]
for name in notes:
    write("analysis/"+name, git_bytes(CANDIDATE,PREFIX+name))
groups = []
for name in ("s4-remaining-source-routing-04.json","s4-new-source-routing-10.json"):
    for g in load(name)["entries"]:
        if g["route"] != "CURRENT_SOURCE_DELTA_REVIEW":
            continue
        first = g["consumers"][0]
        ref = first.get("historical_commit") or first.get("commit")
        groups.append((g["id"],ref,g["path"],g["historical_sha256"],g["historical_git_blob"],BASE,g["current"]["git_blob_sha"],None,g["consumers"]))
for g in load("s4-review-intake-03.json")["source_groups"]:
    old,new = g["original"],g["frozen_evidence"]
    if old["git_blob_sha"] == new["git_blob_sha"]:
        continue
    groups.append((g["id"],old["commit"],old["path"],old["sha256"],old["git_blob_sha"],FROZEN,new["git_blob_sha"],new["sha256"],g["consumers"]))
require(len(groups)==70, "changed source population")
deltas=[]
for gid,oldref,path,oldhash,oldblob,newref,newblob,newhash,consumers in groups:
    try:
        before=anchored(oldref,path,oldhash,oldblob)
        after=anchored(newref,path,newhash,newblob)
        before_id,after_id=obj(before),obj(after)
        patch=diff(path,before,after)
        patch_path=None
        if patch is not None:
            patch_path="deltas/"+gid+".diff"
            write(patch_path,patch)
        deltas.append({"id":gid,"path":path,"historical_commit":oldref,"historical_sha256":before_id,"comparison_commit":newref,"comparison_sha256":after_id,"diff":patch_path,"consumers":consumers,"state":"EXACT_BYTES_VERIFIED"})
    except (subprocess.CalledProcessError, ValueError) as e:
        errors.append("delta " + gid + ": " + path)
        deltas.append({"id":gid,"path":path,"state":"UNAVAILABLE_OR_MISMATCH","consumers":consumers})
js("source-delta-index.json",deltas)
js("object-index.json",objects)
summary={"candidate_commit":CANDIDATE,"documents":len(review_rows),"body_bytes":sum(x["body_bytes"] for x in review_rows),"source_reference_occurrences":sum(len(x["sources"]) for x in review_rows),"distinct_original_source_identities":len(source_objects),"source_delta_groups":len(groups),"verified_delta_groups":sum(x["state"]=="EXACT_BYTES_VERIFIED" for x in deltas),"deduplicated_objects":len(objects),"errors":errors,"state":"TRANSPORT_VERIFIED_NOT_ADMITTED" if not errors else "HOLD_INCOMPLETE_EVIDENCE"}
js("summary.json",summary)
print(json.dumps(summary,ensure_ascii=False))
require(summary["documents"]==15 and summary["source_reference_occurrences"]==311 and not errors,"transport incomplete; see artifact summary")
