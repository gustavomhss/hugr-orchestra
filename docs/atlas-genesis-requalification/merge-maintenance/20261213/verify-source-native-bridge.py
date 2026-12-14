#!/usr/bin/env python3
"""Incremental source bridge and historical native identity recovery. No product execution."""
import base64
import collections
import copy
import gzip
import hashlib
import io
import json
import pathlib
import re
import subprocess
import sys
import zipfile

OLD = "7a32f2582a509f6507bf48c402d1bfb9f09e4410"
TARGET = "bb503fc413e8356a83b57f2595d553df0b8a9ebf"
CAPTURE = "3fa0d8b35037d26d1214837f288e48cad1520abb"
CAMPAIGN = "6c8c88ea45a138a17046f837ac2a70c44762e1e6"
ROOT_ACCEPTED = "4e56212ab38f875baa59a628cceccc870bdf85c4"
RUNTIME = "34da8aa2aa2685324894aa3f8c52cfcf6d525b12"
HISTORICAL_SOURCE = "1cde2ff7a71bcf7aecb5d030917b577165135d38"
ROOT = "docs/atlas-genesis-requalification/merge-maintenance/20261213/"
HIST = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/integration/"
OPERATOR = "4c8583bba268b08535e4ad4c205bbf2d4581ac567b532f2afd5504a14082d4ae"
INDEX = "85f06837b209ba35fde8f0d8161ed6938a9cc5fb572af9d5b9eeb11fc96169a3"
PREFLIGHT = "66ff7e93cba9cc1b032bc2c988b1eed6946a430c7ba26179c4cd26a661686792"
def git(*a):
    return subprocess.check_output(["git", "--no-replace-objects", *a])
def read(commit, path):
    return git("show", commit + ":" + path)
def obj(commit, path):
    return json.loads(read(commit, path))
def sha(data):
    return hashlib.sha256(data).hexdigest()
def need(condition, reason):
    if not condition:
        raise RuntimeError(reason)
def zip_verified(path, digest):
    data = pathlib.Path(path).read_bytes()
    need(sha(data) == digest, "archive digest mismatch: " + path)
    return zipfile.ZipFile(io.BytesIO(data))
def member(z, name):
    need(z.namelist().count(name) == 1, "member count: " + name)
    return z.read(name)
def blob(commit, path):
    return git("rev-parse", commit + ":" + path).decode().strip()
def tree(commit):
    out = {}
    for row in git("ls-tree", "-r", "-z", commit).split(b"\0"):
        if not row:
            continue
        a, p = row.split(b"\t", 1)
        mode, kind, ident = a.decode().split()
        out[p.decode("utf-8")] = (mode, kind, ident)
    return out
def canon(o):
    return json.dumps(o, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
def entry_map(entries):
    need(len({x["key"] for x in entries}) == len(entries), "duplicate binding entry")
    for x in entries:
        need(set(x) == {"key","result","inputs"}, "binding entry shape")
        need(re.fullmatch("[0-9a-f]{64}",x["result"]) and re.fullmatch("[0-9a-f]{64}",x["inputs"]), "binding entry identity shape")
    return {x["key"]:x for x in entries}

out = pathlib.Path(sys.argv[4]); out.mkdir(parents=True,exist_ok=True)
ledger = obj(CAMPAIGN, ROOT+"merge-2013/delta-ledger.json")
need(ledger["target"] == TARGET and ledger["first_parent"] == OLD, "merge overlay target")
parents = git("rev-list", "--parents", "-n", "1", TARGET).decode().split()
need(parents[1] == OLD and len(parents) == 3, "first-parent merge identity")
delta = set(git("diff", "--no-renames", "--name-only", "-z", OLD, TARGET).decode().rstrip("\0").split("\0"))
need(delta == {x["path"] for x in ledger["paths"]} and len(delta)==8, "merge population")
for row in ledger["paths"]:
    need(blob(TARGET,row["path"]) == row["git_blob"], "new source pin: "+row["path"])
with zip_verified(sys.argv[3], PREFLIGHT) as z:
    p = json.loads(member(z,"preflight-after.json"))
    need(p["sourceCommit"] == CAPTURE and p["runtimeBase"] == OLD and p["status"]=="ready", "preflight scope")
    need(p["providerCalls"] == 0 and p["credentialPresent"] is False and p["invariantsUnchanged"], "preflight boundary")
    need(len(p["stepOutcomes"])==10 and set(p["stepOutcomes"].values())=={"success"}, "preflight steps")
    need(set(p["captureDeltaPaths"]) == delta - {".github/workflows/site-task-proof.yml"}, "capture membership")
    for path in p["captureDeltaPaths"]:
        need(blob(CAPTURE,path) == blob(TARGET,path), "qualified capture differs: "+path)
    board = member(z,"board.log").decode()
    need("reads the exact issue number returned by board_issue and rejects a quoted number" in board and re.search(r"(?m)^\s*10 pass\s*$",board) and re.search(r"(?m)^\s*0 fail\s*$",board), "board receipt")
    need("omni positive control: pass" in board, "Omni positive control")
    need(CAPTURE in read(TARGET,".github/workflows/site-task-proof.yml").decode(), "launcher pin")
    preflight = {"artifact":16778867244,"archive_sha256":PREFLIGHT,"source":CAPTURE,"source_tree":p["sourceTree"],"exact_capture_paths":7,"separate_launcher":True,"provider_calls":0,"scope":p["scope"],"board_and_isolate_pass":10}

with zip_verified(sys.argv[2],INDEX) as z:
    original = json.loads(member(z,"successor-index-143.json"))
need(original["target"]==OLD and original["events"]==143 and len(original["documents"])==70, "frozen index scope")
docs = {x["id"]:copy.deepcopy(x) for x in original["documents"]}
for patch in ledger["patches"]:
    b=patch["base"]; latest=docs[patch["id"]]["latest"]
    need(latest == b, "previous successor mismatch")
    before=read(b["commit"],b["path"])
    after=read(CAMPAIGN,patch["output_path"])
    need(blob(b["commit"],b["path"])==b["git_blob"] and len(before)==b["bytes"], "previous body identity")
    need(after==before+patch["append_exact"].encode() and len(after)==patch["output_bytes"], "literal append reversal")
    docs[patch["id"]]["latest"]={"commit":CAMPAIGN,"path":patch["output_path"],"git_blob":blob(CAMPAIGN,patch["output_path"]),"bytes":len(after)}
index={"schema":"genesis.incremental-successor-overlay/v1","target":TARGET,"events":145,"documents":[docs[k] for k in sorted(docs)],"previous_index":{"artifact":16761200011,"target":OLD,"sha256":INDEX},"overlay":{"commit":CAMPAIGN,"path":ROOT+"merge-2013/delta-ledger.json","blob":blob(CAMPAIGN,ROOT+"merge-2013/delta-ledger.json")},"native_prepared":False,"native_binding":False}

# The shipping companion deliberately sources a pinned Atlas revision. Do not assume
# that its historic modules should exist in the current product tree.
runtime_path="apps/cli/script/genesis/"
meta=obj(TARGET,runtime_path+"runtime.json")
need(meta["revision"]==RUNTIME,"runtime revision")
for name in ("runtime.json","runtime.js.gz","generate.ts","build.ts"):
    need(blob(OLD,runtime_path+name)==blob(TARGET,runtime_path+name), "companion changed in merge")
runtime_bytes=gzip.decompress(read(TARGET,runtime_path+"runtime.js.gz"))
need(sha(runtime_bytes)==meta["sha256"],"bundled runtime digest")
implementation={}
for key,name in {"adapter":"genesis-native.ts","format":"genesis-native-format.ts","io":"genesis-native-io.ts","binding":"genesis-native-binding.ts"}.items():
    path="modules/atlas/packages/adapter-io/src/"+name
    actual=sha(read(RUNTIME,path))
    need(actual==meta["implementation"][key],"pinned implementation digest: "+key)
    implementation[key]={"path":path,"sha256":actual,"git_blob":blob(RUNTIME,path)}
companion={"revision":RUNTIME,"uncompressed_sha256":sha(runtime_bytes),"uncompressed_bytes":len(runtime_bytes),"compressed_git_blob":blob(TARGET,runtime_path+"runtime.js.gz"),"implementation":implementation,"unchanged_since":OLD,"scope":"Bundle and four pinned source digests verified, not native prepare/admission or installed executable execution."}

# Recover published historical per-entry IDs from original accepted ROOT artifacts.
# Only the named public S1 approval member is decoded; never read request/oracle/peer
# payloads or any private CAS archive.
a_root=HIST+"activation-20261129/"
d_root=HIST+"delta-20261129/"
result_root=HIST+"delta-results-20261129/"
custody=obj(ROOT_ACCEPTED,a_root+"donor-binding-custody.json")
chunks=[]
for part in custody["parts"]:
    filename=part["file"]
    need(pathlib.PurePosixPath(filename).name==filename,"part name")
    item=obj(ROOT_ACCEPTED,a_root+filename)
    raw=base64.b64decode(item["data"],validate=True)
    need(sha(raw)==part["sha256"]==item["sha256"] and len(raw)==part["bytes"]==item["bytes"],"custody part digest")
    chunks.append(raw)
compressed=b"".join(chunks)
need(sha(compressed)==custody["compressed_sha256"],"custody archive digest")
decoded=gzip.decompress(compressed)
need(sha(decoded)==custody["decoded_sha256"],"custody decoded digest")
payload=json.loads(decoded)
name="s1/root-donor-binding/approval.json"
raw=base64.b64decode(payload[name],validate=True)
need(sha(raw)==custody["members"][name]["sha256"] and len(raw)==custody["members"][name]["bytes"],"S1 approval member digest")
s1=json.loads(raw)
s1_prepared=obj(ROOT_ACCEPTED,a_root+"s1-bindings-prepared.json")
s1_publication=obj(ROOT_ACCEPTED,a_root+"s1-governed-publication.json")
readback=obj(ROOT_ACCEPTED,result_root+"isolated-root-readback.json")
need(readback["successor_generation"]=="efbd46f321ca0b5775186383c919070011b2a9ca8768a07af12211effc933cbf" and readback["exact_artifact_count"]==190 and readback["unchanged_result_count"]==190,"ROOT readback identity")
need(s1["schema"]=="genesis-native-binding-approval/v1" and s1["purpose"]=="runtime-import-binding","S1 binding scope")
need(s1["candidate_id"]==s1_prepared["candidate_id"]==s1_publication["candidate_id"],"S1 candidate chain")
need(s1_publication["ownership"]==next(x["manifest"] for x in readback["scopes"] if x["scope"]=="orchestra.s1"),"S1 selected manifest")
need(len(s1["decisions"])==2 and len(set(s1["reviewers"]))==2,"S1 pair")
for decision in s1["decisions"]:
    need(decision["candidate_id"]==s1["candidate_id"] and decision["contract"]==s1["contract"] and decision["purpose"]=="runtime-import-binding" and decision["verdict"]=="PASS","S1 original decision")
    need(all(c["verdict"]=="PASS" for c in decision["criteria"]),"S1 original criteria")
s1_entries=entry_map(s1["decisions"][0]["entries"])
need(len(s1_entries)==69 and s1_entries==entry_map(s1["decisions"][1]["entries"]),"S1 exact pair vector")
historical={"S1":{"candidate":s1["candidate_id"],"manifest":s1_publication["ownership"],"entries":s1_entries,"approval_sha256":sha(raw),"receipt_path":a_root+"donor-binding-custody.json","status":"ORIGINAL_HISTORICAL_PAIR_VECTOR"}}

# Reconstruct the final S4 and S5 disjoint-path vectors from the approved old base
# vectors and the one explicitly changed input identity. Verify both final decisions
# by their recorded full-vector digest; do not infer an approval from the proposal.
vectors=obj(ROOT_ACCEPTED,d_root+"native-binding-vectors.json")
approval=obj(ROOT_ACCEPTED,result_root+"native-binding-approval-proof.json")
need(sha(read(ROOT_ACCEPTED,d_root+"native-binding-vectors.json"))==approval["membership_vectors_sha256"],"base vector digest")
proposal=obj(ROOT_ACCEPTED,result_root+"union-rebind-proposal.json")
candidate=obj(ROOT_ACCEPTED,result_root+"union-binding-candidate.json")
need(candidate["proposal_sha256"]==sha(read(ROOT_ACCEPTED,result_root+"union-rebind-proposal.json")),"rebind proposal identity")
pair=[obj(ROOT_ACCEPTED,result_root+"union-binding-"+j+".json") for j in ("j1","j2")]
pair_meta=obj(ROOT_ACCEPTED,result_root+"union-binding-approval-proof.json")
need({j["role"] for j in pair}=={"J1","J2"},"final pair roles")
for j in pair:
    need(j["verdict"]=="PASS" and j["candidate_sha256"]==pair_meta["shared_candidate_sha256"] and j["packet_sha256"]==pair_meta["shared_packet_sha256"],"final pair scope")
for lane,count in (("S4",15),("S5",82)):
    p=proposal["proposals"][lane]
    old=next(x for x in vectors["candidates"] if x["id"]==lane+"-base")
    need(old["candidate_id"]==p["old_candidate"] and old["entry_count"]==count,"base identity "+lane)
    need(sha(canon(old["entries"]))==old["entry_vector_sha256"],"base vector hash "+lane)
    entries=copy.deepcopy(old["entries"])
    selected=next(x for x in entries if x["key"]==p["artifact"])
    need(selected["result"]==p["exact_result_identity"] and selected["inputs"]==p["old_selected_inputs_id"],"changed entry preimage "+lane)
    selected["inputs"]=p["new_selected_inputs_id"]
    vector_hash=sha(canon(entries))
    need(p["new_candidate"]==candidate["prepared_candidates"][lane]["new_candidate"]==readback["changed_donors"][lane]["candidate"],"final candidate chain "+lane)
    for j in pair:
        a=next(x for x in j["exact_binding_approvals"] if x["id"]==lane+"-base")
        need(a["candidate_id"]==p["new_candidate"] and a["contract"]==p["retained_contract"] and a["entry_count"]==count and a["entry_vector_sha256"]==vector_hash and a["verdict"]=="PASS","final approved vector "+lane)
    historical[lane]={"candidate":p["new_candidate"],"manifest":readback["changed_donors"][lane]["new_manifest"],"entries":entry_map(entries),"entry_vector_sha256":vector_hash,"receipt_path":result_root+"union-binding-approval-proof.json","status":"ORIGINAL_HISTORICAL_FINAL_PAIR_VECTOR"}

# Join only the fifty already-enumerated predecessors. Old and new trees are
# compared by exact Git identity; no historical approval becomes a current one.
with zip_verified(sys.argv[1],OPERATOR) as z:
    incoming=json.loads(member(z,"incoming-predecessors.json"))
need(incoming["target"]==OLD and len(incoming["rows"])==50,"incoming scope")
old_tree=tree(OLD)
new_tree=tree(TARGET)
hist_tree=tree(HISTORICAL_SOURCE)
rows=[]
selectors={}
def tracked(tree,selector):
    prefix=selector.removeprefix("members:").rstrip("/")+"/"
    return {k for k,v in tree.items() if k.startswith(prefix)}
for r in incoming["rows"]:
    lane,key=r["id"].split(":",1)
    h=historical[lane]
    need(key in h["entries"],"historical key missing: "+r["id"])
    e=h["entries"][key]
    direct=[]
    for source in r["sources"]:
        path=source["path"]
        if source["state"]=="HISTORICAL_CUSTODY_ONLY_NOT_CURRENT_TREE":
            continue
        a=old_tree.get(path); b=new_tree.get(path)
        need((a[2] if a else None)==source["current_blob"],"old current source identity: "+path)
        if a!=b:
            direct.append(path)
    memberships=[]
    for selector in r["membership_selectors"]:
        if selector not in selectors:
            before=tracked(old_tree,selector);after=tracked(new_tree,selector);original_members=tracked(hist_tree,selector)
            selectors[selector]={"selector":selector,"historical_tracked_count":len(original_members),"old_target_tracked_count":len(before),"new_target_tracked_count":len(after),"new_merge_added":sorted(after-before),"new_merge_removed":sorted(before-after),"historical_to_target_added":sorted(after-original_members),"historical_to_target_removed":sorted(original_members-after),"scope":"Tracked tree membership only; no native filesystem observation or approval."}
        memberships.append(selector)
    drift=r["source_states"].get("CURRENT_SOURCE_DRIFT_OR_MISSING_PIN",0)
    custody_only=r["source_states"].get("HISTORICAL_CUSTODY_ONLY_NOT_CURRENT_TREE",0)
    scope="DIRECT_SOURCE_DRIFT_ALREADY_OPEN" if drift else "HISTORICAL_CUSTODY_NOT_CURRENT" if custody_only else "EXACT_RECORDED_DIRECT_SOURCE_PINS_ONLY"
    rows.append({"id":r["id"],"required_by":r["required_by"],"historical_result":e["result"],"historical_inputs":e["inputs"],"historical_candidate":h["candidate"],"historical_manifest":h["manifest"],"historical_binding_state":h["status"],"historical_receipt_path":h["receipt_path"],"current_result":None,"current_inputs":None,"current_applicability":scope,"prior_source_states":r["source_states"],"new_merge_direct_drift":sorted(set(direct)),"membership_selectors":memberships,"new_merge_membership_drift":any(selectors[s]["new_merge_added"] or selectors[s]["new_merge_removed"] for s in memberships),"approval_reuse":"NOT_ASSERTED"})
need(len(rows)==50 and len({r["id"] for r in rows})==50,"predecessor join population")
summary={"target":TARGET,"first_parent":OLD,"merge_paths":len(delta),"qualified_capture_paths":7,"new_author_patches":2,"author_events":145,"documents":70,"historical_predecessors_recovered":len(rows),"historical_predecessors_by_lane":dict(collections.Counter(r["id"].split(":",1)[0] for r in rows)),"incoming_with_new_direct_drift":sum(bool(r["new_merge_direct_drift"]) for r in rows),"incoming_with_new_membership_drift":sum(r["new_merge_membership_drift"] for r in rows),"distinct_tracked_membership_selectors":len(selectors),"selectors_different_from_historical_tracked_tree":sum(bool(x["historical_to_target_added"] or x["historical_to_target_removed"]) for x in selectors.values()),"runtime_bundle_digest_verified":True,"runtime_implementation_pins_verified":len(implementation),"current_native_bindings":0,"semantic_votes":0,"provider_calls":0,"product_tests_repeated":0,"publication":False,"cursor_advanced":False}
record={"schema":"genesis.incremental-source-and-historical-native-bridge/v1","summary":summary,"preflight":preflight,"companion":companion,"historical_root":{"commit":ROOT_ACCEPTED,"generation":readback["successor_generation"]},"predecessors":rows,"membership":list(selectors.values()),"limits":["Historical native input/result IDs have original paired binding evidence; no current identity or approval is inferred.","Membership compares tracked tree names, not the runtime's host observation with historical materialized evidence and untracked paths.","Recorded direct sources are not the whole final native input vector; the 50 rows remain subject to material applicability, exact current package preparation and new binding.","No product execution, model call, reserved oracle read, production change, or publication."]}
for filename,data in (("successor-index-145.json",index),("native-predecessor-bridge.json",record),("summary.json",summary)):
    (out/filename).write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
print(json.dumps(summary,sort_keys=True))
