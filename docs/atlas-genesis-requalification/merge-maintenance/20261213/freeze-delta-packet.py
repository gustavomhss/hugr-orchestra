#!/usr/bin/env python3
"""Freeze the finite merge-delta packet; no product, model, semantic vote or native publish."""
import collections, hashlib, io, json, pathlib, subprocess, sys, zipfile

ROOT=pathlib.Path("docs/atlas-genesis-requalification/merge-maintenance/20261213")
TARGET="7a32f2582a509f6507bf48c402d1bfb9f09e4410"
PIN="7dac6e35ea297748c57f4e4cc9211b6650ed534c"
OUT=pathlib.Path(sys.argv[3])
OUT.mkdir(parents=True,exist_ok=True)
def require(ok,reason):
 if not ok: raise ValueError(reason)
def sha(raw): return hashlib.sha256(raw).hexdigest()
def git(*args): return subprocess.check_output(["git","--no-replace-objects",*args])
def read(ref,path): return git("show",ref+":"+str(path))
def blob(ref,path): return git("rev-parse",ref+":"+str(path)).decode().strip()
def maybe_blob(ref,path):
 r=subprocess.run(["git","--no-replace-objects","rev-parse","--verify",ref+":"+path],capture_output=True,text=True)
 return r.stdout.strip() if r.returncode==0 else None
def load(path): return json.loads(pathlib.Path(path).read_bytes())
def write(path,value):
 file=OUT/path; file.parent.mkdir(parents=True,exist_ok=True)
 file.write_text(json.dumps(value,indent=2,sort_keys=True,ensure_ascii=False)+"\n",encoding="utf8")
def put(path,content):
 file=OUT/path; file.parent.mkdir(parents=True,exist_ok=True);file.write_bytes(content)
def ptr(value,pointer):
 for part in pointer.split("/")[1:]:
  part=part.replace("~1","/").replace("~0","~")
  value=value[int(part)] if isinstance(value,list) else value[part]
 return value
def archive(path,digest):
 raw=pathlib.Path(path).read_bytes()
 require(sha(raw)==digest,"artifact digest mismatch "+path)
 return zipfile.ZipFile(io.BytesIO(raw))
bridge=archive(sys.argv[1],"38574e63452eea0bdb474853f3336a42b3561b5af6db5a36d63981294ba91d8b")
verified=archive(sys.argv[2],"2621aaf885bdc67e8b9d5258360b703c836d88a696cb77fb00a1b7eea96d86f6")
docs=json.loads(bridge.read("document-impact.json"))["documents"]
prior_chains=json.loads(verified.read("verified-successors.json"))["chains"]
prior_summary=json.loads(verified.read("remaining-summary.json"))
require(len(docs)==190 and len(prior_chains)==23,"unexpected original population")
by_key={d["key"]:key for key,d in docs.items()}
require(len(by_key)==190,"ambiguous keys")
intake=load(ROOT/"delta-intake.json")
chains=collections.defaultdict(list)
pins={}
latest_by_document={}
for round_no in range(1,6):
 path=ROOT/("delta-ledger.json" if round_no==1 else f"round-{round_no:02d}/delta-ledger.json")
 ledger=load(path)
 for i,p in enumerate(ledger["patches"]):
  k=p["key"]; require(k in by_key,"unknown document "+k)
  b=p["base"]; require(blob(b["commit"],b["path"])==b["git_blob"],"base blob drift "+k)
  before=read(b["commit"],b["path"])
  if b.get("json_pointer"): before=ptr(json.loads(before),b["json_pointer"]).encode("utf8")
  if b.get("body_sha256"): require(sha(before)==b["body_sha256"],"base body drift "+k)
  successor=path.parent/p["output"]; after=read(PIN,successor)
  patch=p["patch"].encode("utf8")
  require(after.count(patch)==1 and after.replace(patch,b"",1)==before,"patch reversal "+k)
  if chains[k]: require(chains[k][-1]["body_sha256"]==sha(before),"discontinuous chain "+k)
  if round_no<=3:
   old=prior_chains[k][len(chains[k])]
   require(old["base_sha256"]==sha(before) and old["body_sha256"]==sha(after),"previous verified receipt mismatch "+k)
  refs=[]
  for s in p["source_refs"]:
   ref=s["commit"]; file=s["path"]
   require(blob(ref,file)==s["git_blob"],"source pin mismatch "+file)
   identity=(ref,file)
   if identity not in pins:
    content=read(ref,file)
    pins[identity]={"commit":ref,"path":file,"git_blob":s["git_blob"],"sha256":sha(content),"byte_length":len(content)}
   refs.append(pins[identity])
   latest_by_document[(k,file)]=pins[identity]
  chains[k].append({"round":round_no,"ledger":str(path),"pointer":f"/patches/{i}","base":b,"base_body_sha256":sha(before),"successor_path":str(successor),"body_sha256":sha(after),"byte_length":len(after),"source_refs":refs,"prs":p["prs"],"patch":p["patch"],"semantic_decision":"NOT_ISSUED"})
  # Only the finite patch, exact prepared base and final successor are provided to reviewers.
  if len(chains[k])==1: put("documents/"+by_key[k].replace(":","-")+"/base.txt",before)
  put("documents/"+by_key[k].replace(":","-")+"/successor.txt",after)
require(sum(map(len,chains.values()))==42 and len(chains)==31,"patch population changed")
for d in intake["documents"]:
 k=d["key"]; old=[p for p in chains[k] if p["round"]<=4]
 require(old[-1]["body_sha256"]==d["successor_sha256"],"frozen round04 intake mismatch "+k)
 require(docs[by_key[k]]["body_sha256"]==d["historical_sha256"],"historical digest mismatch "+k)
# Verify the four newly introduced structured/historical keys without editing their original manifests.
overlay=load(ROOT/"round-04/platform200-source-overlay.json")
hist=overlay["historical_manifest"]
require(blob(hist["commit"],hist["path"])==hist["git_blob"],"historical manifest blob mismatch")
old_manifest_bytes=read(hist["commit"],hist["path"])
require(sha(old_manifest_bytes)==hist["sha256"],"historical manifest digest mismatch")
old_manifest=json.loads(old_manifest_bytes)
require(len(old_manifest["entries"])==200,"historical manifest population")
for e in overlay["entries"]:
 if e["historical_pointer"]: require(ptr(old_manifest,e["historical_pointer"])==e["historical_record"],"historical pointer mismatch")
 else: require(not any(x["path"]==e["path"] for x in old_manifest["entries"]),"new evidence already historical")
 ref=e["current"]
 require(blob(ref["commit"],ref["path"])==ref["git_blob"],"overlay source drift")
put("platform200-source-overlay.json",read(PIN,ROOT/"round-04/platform200-source-overlay.json"))
seeds={by_key[k] for k in chains}|{"S5:platform200:manifest"}
require(len(seeds)==32,"seed population")
closure=set(seeds)
while True:
 new={key for key,d in docs.items() if set(d["build_dependencies"])&closure}
 if new<=closure: break
 closure|=new
require(len(closure)==74,"dependency closure changed")
# Do not claim semantic closure from a Git path or from a dependency's changed result identity.
dependency=[{"id":k,"historical_body_sha256":docs[k]["body_sha256"],"direct_predecessors_in_closure":sorted(set(docs[k]["build_dependencies"])&closure),"status":"CLAIM_APPLICABILITY_AND_NATIVE_DEPENDENCY_IDENTITY_OPEN"} for k in sorted(closure-seeds)]
write("dependency-impact.json",{"seeds":sorted(seeds),"candidates":dependency,"outside_this_closure":190-len(closure),"limit":"No re-review solely for reachability. No assertion of no other source impact."})
# Pin the exact source drift since the last cited version of each authored claim.
drift=[]
for (key,path),ref in sorted(latest_by_document.items()):
 actual=maybe_blob(TARGET,path)
 if actual!=ref["git_blob"]:
  diff=git("diff","--no-ext-diff","--no-textconv",ref["commit"],TARGET,"--",path)
  path_id=sha((key+"\0"+path).encode())
  put("source-diffs/"+path_id+".diff",diff)
  drift.append({"key":key,"path":path,"last_pin":ref,"current_blob":actual,"diff":"source-diffs/"+path_id+".diff","state":"MATERIALITY_RECHECK_REQUIRED"})
write("post-pin-drift.json",{"target":TARGET,"rows":drift,"distinct_paths":len({x["path"] for x in drift}),"limits":"Changed Git identity does not automatically invalidate the claim; review these exact deltas."})
for key,chain in chains.items():
 ident=by_key[key].replace(":","-")
 # Earlier C draft bytes are not deemed accepted. Historical body and previous proof identities remain distinct.
 write("documents/"+ident+"/lineage.json",{"id":by_key[key],"historical_body_sha256":docs[by_key[key]]["body_sha256"],"prior_approval_scope":docs[by_key[key]]["prior_approval"],"base_status":"PREPARED_BODY_OR_HISTORICAL_BODY_EXACT_IDENTITY_ONLY","chain":chain,"final_body_sha256":chain[-1]["body_sha256"],"decision":"NOT_ISSUED"})
# Source routing is not a hidden review oracle; keep only the public path/impact evidence.
put("merge-2008-source-routing.json",read(PIN,ROOT/"round-05/merge-2008-source-routing.json"))
previous=json.loads(verified.read("merge-worklist.json"))
write("remaining-merge-routes.json",previous)
put("REVIEW.md",b"""# Frozen merge-delta review intake

This packet is a proposed incremental documentary review, NOT a native candidate or approval.
Only the authorized persistent pair may independently review the enumerated files.
Do not rerun accepted cases or review unchanged historical claims. Review the literal inserted
claims and source-pin drift; preserve historical decisions in their exact scope. The first
prepared base may contain unadmitted C deltas: verify actual pre-existing receipts before
reusing them. Do not infer acceptance from this mechanical verification.
For each changed claim, record PASS / HOLD / NOT_APPLICABLE, exact document/patch/source
identity, factual correction if needed, and any genuinely affected predecessor/consumer.
An unknown or unsupported claim stays HOLD. Do not fabricate native result/input hashes,
binding decisions, a peer response, or access reserved oracles. Do not edit or execute product.
Native import binding is a separate exact-candidate decision after actual native preparation.
The scope of this packet does not discharge the remaining source routes or authorize publication.
""")
summary={"schema":"genesis.incremental-review-packet/v1","target":TARGET,"campaign":PIN,"mechanical_patch_events":42,"distinct_text_successors":31,"structured_overlay":1,"source_pins_verified":len(pins),"historical_documents":190,"dependency_candidates":len(dependency),"other_outside_this_dependency_closure":190-len(closure),"changed_source_document_edges_after_last_pin":len(drift),"distinct_changed_source_paths_after_last_pin":len({x["path"] for x in drift}),"prior_receipts_verified":prior_summary["prior_receipts_verified"],"prior_receipt_refs_pending":prior_summary["prior_receipt_refs_pending"],"prior_candidate_records":prior_summary["prior_candidate_records"],"remaining_old_path_routing":prior_summary["routes"],"new_merge_paths":228,"semantic_votes":0,"native_prepared":False,"native_binding":False,"publication":False,"cursor_advanced":False,"state":"MECHANICAL_DELTA_PACKET_FROZEN_PENDING_ACTUAL_INDEPENDENT_DECISIONS"}
write("summary.json",summary)
files=[]
for file in sorted(OUT.rglob("*")):
 if file.is_file():
  content=file.read_bytes();files.append({"path":str(file.relative_to(OUT)),"sha256":sha(content),"bytes":len(content)})
write("manifest.json",{"schema":"genesis.merge-delta-review-public-manifest/v1","reviewers":["/root/resume_j1","/root/resume_j2"],"scope":"Public review material only; no private oracle, execution, new vote, or publication.","target":TARGET,"campaign":PIN,"files":files,"manifest_self_excluded":True})
print(json.dumps({**summary,"public_files":len(files),"manifest_sha256":sha((OUT/"manifest.json").read_bytes())},sort_keys=True))
