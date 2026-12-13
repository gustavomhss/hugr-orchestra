#!/usr/bin/env python3
"""Reconcile existing receipts and successor chains. No model/product execution or publication."""
import base64, collections, hashlib, io, json, pathlib, subprocess, sys, zipfile

ROOT=pathlib.Path("docs/atlas-genesis-requalification/merge-maintenance/20261213")
TARGET="d373b3b5c59b17fafa49c4cc55e25a967c633052"
C="96f273df8a5896e6aef0343b60d5a424ba5e2f66"
S5="b9a94e462fe89d312be6c0a60cb444e922ae9745"
OUT=pathlib.Path(sys.argv[3]); OUT.mkdir(parents=True,exist_ok=True)
def sha(b): return hashlib.sha256(b).hexdigest()
def git(*a): return subprocess.check_output(["git","--no-replace-objects",*a])
def read(c,p): return git("show",c+":"+str(p))
def save(p,o): (OUT/p).write_text(json.dumps(o,indent=2,ensure_ascii=True,sort_keys=True)+"\n")
def require(ok,msg):
 if not ok: raise ValueError(msg)
def load(path): return json.loads(path.read_bytes())
def archive(path,digest):
 raw=pathlib.Path(path).read_bytes()
 require(sha(raw)==digest,"artifact SHA256 mismatch")
 return zipfile.ZipFile(io.BytesIO(raw))
def pointer(v,p):
 for k in p.split("/")[1:]:
  k=k.replace("~1","/").replace("~0","~")
  v=v[int(k)] if isinstance(v,list) else v[k]
 return v
def blob(c,p): return git("rev-parse",c+":"+str(p)).decode().strip()
bridge=archive(sys.argv[1],"38574e63452eea0bdb474853f3336a42b3561b5af6db5a36d63981294ba91d8b")
prior=archive(sys.argv[2],"f70f262980d38104fddc78bd369a1dc400130713dca44dc83efeef5cd6fd6f2e")
impact=json.loads(bridge.read("document-impact.json"))
merge=json.loads(bridge.read("merge-ledger.json"))
net=json.loads(bridge.read("net-paths.json"))
prior_docs=json.loads(prior.read("document-worklist.json"))
prior_sources=json.loads(prior.read("source-worklist.json"))
prior_delta=json.loads(prior.read("delta-batch-summary.json"))
require(merge["target"]==TARGET and merge["campaign_reference"]==C,"incorrect bridge target")
docs=impact["documents"]; require(len(docs)==len(prior_docs)==190,"document population")
prior_by_key={d["lane"]+":"+d["key"]:d for d in prior_docs}
require(set(docs)==set(prior_by_key),"historical key population differs")
for k,d in docs.items(): require(d["body_sha256"]==prior_by_key[k]["body_sha256"],"original digest mismatch: "+k)
by_key={d["key"]:k for k,d in docs.items()}
require(len(by_key)==190,"duplicate unqualified keys")
chains=collections.defaultdict(list)
verified_sources=set()
rounds=[ROOT/"delta-ledger.json",ROOT/"round-02/delta-ledger.json",ROOT/"round-03/delta-ledger.json"]
for path in rounds:
 data=load(path); require(data["target"]==TARGET,"ledger target mismatch")
 for p in data["patches"]:
  k=p["key"]; require(k in by_key,"unknown patch key")
  b=p["base"]; before=read(b["commit"],b["path"])
  require(blob(b["commit"],b["path"])==b["git_blob"],"base blob mismatch "+k)
  if b.get("json_pointer"):
   before=pointer(json.loads(before),b["json_pointer"]).encode()
  if b.get("body_sha256"): require(sha(before)==b["body_sha256"],"base body digest "+k)
  successor=path.parent/p["output"]; after=successor.read_bytes()
  patch=p["patch"].encode(); require(after.count(patch)==1,"patch count "+k)
  require(after.replace(patch,b"",1)==before,"non-reversible body "+k)
  if chains[k]: require(chains[k][-1]["body_sha256"]==sha(before),"discontinuous successor chain "+k)
  for s in p["source_refs"]:
   require(s["commit"]==TARGET and blob(TARGET,s["path"])==s["git_blob"],"source pin mismatch "+s["path"])
   verified_sources.add(s["path"])
  chains[k].append({"ledger":str(path),"successor":str(successor),"base_sha256":sha(before),"body_sha256":sha(after),"source_refs":p["source_refs"],"prs":p["prs"],"semantic_review":p["semantic_review"],"native_binding":p["native_binding"]})
require(sum(map(len,chains.values()))==25 and len(chains)==23,"expected 25 patches / 23 documents")
save("verified-successors.json",{"target":TARGET,"chains":dict(chains),"distinct_source_pins":len(verified_sources),"publication":False})

# Recover only the four requested historical S5 bodies from the already-qualified archive.
r=impact["package_receipts"]["S5"]
require(r["pin"]==S5,"S5 pin mismatch")
meta=json.loads(read(S5,r["archive"]+"/status.json"))["archive"]
chunks=[]
for part in meta["parts"]:
 name=part.get("file",part.get("name"))
 require(name and pathlib.PurePosixPath(name).name==name,"unsafe archive part")
 encoded=read(S5,r["archive"]+"/"+name)
 if part.get("encoded_sha256"): require(sha(encoded)==part["encoded_sha256"],"part encoded digest")
 row=json.loads(encoded); raw=base64.b64decode(row["data"],validate=True)
 require(sha(raw)==row["sha256"] and len(raw)==row["bytes"],"archive part mismatch")
 chunks.append(raw)
raw=b"".join(chunks); require(sha(raw)==r["archive_sha256"]==meta["sha256"] and len(raw)==meta["bytes"],"S5 archive mismatch")
z=zipfile.ZipFile(io.BytesIO(raw))
manifest=z.read(r["member"]);require(sha(manifest)==r["sha256"],"S5 manifest mismatch")
p=json.loads(manifest); artifacts={a["key"]:a for a in p["artifacts"]}; require(len(artifacts)==82,"S5 artifacts mismatch")
overlays=load(ROOT/"round-03/structured-deltas-s5.json")["rows"]
wanted={row["original_body_sha256"] for row in overlays}
matches=collections.defaultdict(list)
for i in z.infolist():
 if i.is_dir() or i.file_size>8*1024*1024: continue
 data=z.read(i)
 if sha(data) in wanted: matches[sha(data)].append((i.filename,data))
# The archived package binds the bodies, but the adopted source-tier bodies also
# have exact independent custody in the original reuse catalog. Do not demand a
# redundant ZIP member when the original Git bytes satisfy the same identity.
catalog=json.loads(read(S5,"modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s5/resume-20261128/transport-reuse-catalog.json"))
locators={"s5.cli.source-l1.adopted":catalog["cli"]["body"],"platform200:manifest":catalog["platform"]["manifest"]}
for unit in catalog["platform"]["verified_documentary_units"]:
 locators["platform200:"+unit["id"].lower()]=unit["body"]
for row in overlays:
 key=row["key"]; digest=row["original_body_sha256"]
 if not matches[digest]:
  source=locators[key]
  require(source["sha256"]==digest,"reuse catalog digest mismatch "+key)
  raw=read(source["commit"],source["path"])
  require(sha(raw)==digest,"original source body SHA256 mismatch "+key)
  matches[digest].append(("git:"+source["commit"]+":"+source["path"],raw))
def walk(obj,parts=()):
 if isinstance(obj,dict):
  yield parts,obj
  for k,v in obj.items(): yield from walk(v,parts+(str(k),))
 elif isinstance(obj,list):
  for i,v in enumerate(obj): yield from walk(v,parts+(str(i),))
def ptr(parts): return "/"+"/".join(x.replace("~","~0").replace("/","~1") for x in parts) if parts else ""
def paths_in(value):
 return {v for k,v in value.items() if k in ("path","source_path","sourcePath","source_file","file") and isinstance(v,str)}
s5_rows=[]
for row in overlays:
 key=row["key"]; a=artifacts[key]; digest=a["body"]["sha256"]
 require(digest==row["original_body_sha256"]==docs["S5:"+key]["body_sha256"],"S5 body identity "+key)
 m=matches[digest];require(bool(m),"S5 body absent "+key)
 body=m[0][1];require(len(body)==a["body"]["byte_length"],"S5 body length")
 for s in row["source_refs"]:
  require(s["commit"]==TARGET and blob(TARGET,s["path"])==s["git_blob"],"S5 source pin mismatch")
 targetpaths={s["path"] for s in row["source_refs"]}
 try: parsed=json.loads(body)
 except (ValueError,UnicodeError): parsed=None
 loc=[]
 if parsed is not None:
  for parts,obj in walk(parsed):
   hit=paths_in(obj)&targetpaths
   if hit: loc.append({"pointer":ptr(parts),"paths":sorted(hit),"original_record":obj})
 else:
  lines=body.decode().splitlines()
  for n,line in enumerate(lines,1):
   hit={path for path in targetpaths if path in line}
   if hit: loc.append({"line":n,"paths":sorted(hit),"original_line":line})
 found=set(path for x in loc for path in x["paths"])
 s5_rows.append({"key":key,"original_manifest_entry":a["body"],"original_body_sha256":digest,"archive_members":[n for n,_ in m],"body_kind":"JSON" if parsed is not None else "TEXT","matched_record_locators":loc,"unmatched_source_paths":sorted(targetpaths-found),"proposed_delta":row["claim_delta"],"source_refs":row["source_refs"],"status":"EXACT_LOCATORS_REVIEW_REQUIRED" if loc else "NEW_SOURCE_OR_CLAIM_LOCATION_REQUIRED","native_binding":"NOT_RUN"})
save("s5-exact-locators.json",{"manifest_sha256":r["sha256"],"archive_sha256":r["archive_sha256"],"rows":s5_rows,"limits":"Exact original record locations, not an applied semantic patch; new source references cannot be silently added to historical records."})

# Build a finite per-merge path queue. Existing evidence and candidates are reused; path intersection is not acceptance.
path_to_docs=collections.defaultdict(set); membership=collections.defaultdict(set)
for key,d in docs.items():
 for path in d["paths"]: path_to_docs[path].add(key)
 for selector in d["membership_selectors"]:
  if selector.startswith("members:"): membership[selector[len("members:"):].rstrip("/")].add(key)
latest_paths=set(net["C_to_target"]); last={}
for row in merge["post_C"]:
 for e in row["changes"]:
  for path in e["paths"]:
   if path in latest_paths: last[path]=row["commit"]
require(set(last)==latest_paths,"incomplete latest path attribution")
direct_deltas=collections.defaultdict(set)
for key,chain in chains.items():
 for patch in chain:
  for ref in patch["source_refs"]: direct_deltas[ref["path"]].add(by_key[key])
for row in overlays:
 for ref in row["source_refs"]: direct_deltas[ref["path"]].add("S5:"+row["key"])
prior_by_path=collections.defaultdict(set)
for unit in prior_sources:
 prior_by_path[unit["path"]].update(unit["consumers"])
# Include rename targets already routed by the bridge.
for key,d in docs.items():
 for path in d["post_C_direct_paths"]: path_to_docs[path].add(key)
def area(path):
 bits=path.split("/")
 if bits[0] in ("apps","packages","modules","native","tooling"): return "/".join(bits[:2])
 if bits[0]==".github": return "/".join(bits[:2])
 if bits[0]==".orchestra": return "/".join(bits[:2])
 if bits[0]=="docs": return "/".join(bits[:2])
 return bits[0]
queue=collections.defaultdict(list)
for path in sorted(latest_paths):
 keys=path_to_docs[path]
 members=set()
 for prefix,v in membership.items():
  if path==prefix or path.startswith(prefix+"/"): members.update(v)
 routed=direct_deltas[path]
 if routed: state="DELTA_AUTHORED_SOURCE_SCOPE_CHECK_REMAINS"
 elif keys: state="DIRECT_CLAIM_MATERIALITY_CHECK"
 elif members: state="MEMBERSHIP_OR_NEW_SOURCE_CHECK"
 else: state="OWNER_ROUTING_REQUIRED"
 queue[last[path]].append({"path":path,"owner_area_candidate":area(path),"direct_documents":sorted(keys),"membership_documents":sorted(members),"delta_document_refs":sorted(routed),"previous_C_evidence_docs":sorted(prior_by_path[path]),"state":state})
allrows=[]; row_summary=[]
for row in merge["post_C"]:
 changes=queue[row["commit"]]
 allrows.append({"commit":row["commit"],"subject":row["subject"],"paths":changes})
 row_summary.append({"commit":row["commit"],"subject":row["subject"],"net_paths_last_touch":len(changes),"routes":dict(collections.Counter(p["state"] for p in changes))})
save("merge-worklist.json",{"target":TARGET,"merges":allrows,"historical_source_worklist_sha256":sha(prior.read("source-worklist.json")),"limits":"Owner-area candidates are path prefixes; not verified semantic ownership. No changed path is silently dropped."})
save("remaining-summary.json",{"target":TARGET,"historical_documents":190,"verified_patch_events":25,"distinct_text_successors":23,"verified_source_pins":len(verified_sources),"s5_exact_bodies_recovered":len(s5_rows),"s5_matched_locators":sum(len(x["matched_record_locators"]) for x in s5_rows),"s5_documents_with_unmatched_sources":sum(bool(x["unmatched_source_paths"]) for x in s5_rows),"latest_merges":len(allrows),"latest_paths":len(last),"routes":dict(collections.Counter(p["state"] for v in queue.values() for p in v)),"prior_C_artifact_reused":True,"prior_candidate_records":prior_delta["candidate_records"],"prior_receipts_verified":prior_delta["receipt_ref_counts"]["VERIFIED"],"prior_receipt_refs_pending":prior_delta["receipt_ref_counts"]["PENDING"],"by_merge":row_summary,"cursor_advanced":False,"publication":False})
print((OUT/"remaining-summary.json").read_text())
