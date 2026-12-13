#!/usr/bin/env python3
"""One-shot merge inventory from an accepted ROOT to a pinned dev target.
Reuses existing native-package source references; never reauthors or judges bodies.
"""
import base64, collections, hashlib, io, json, pathlib, re, subprocess, sys, zipfile

ACCEPTED="4e56212ab38f875baa59a628cceccc870bdf85c4"
C="96f273df8a5896e6aef0343b60d5a424ba5e2f66"
TARGET="d373b3b5c59b17fafa49c4cc55e25a967c633052"
ROOT="modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh"
PINS={
 "S1":("6ebae221780d84218c9c3490207b31d4d4d9c745", ROOT+"/s1/native-package-final-o7.json",69),
 "S2":("d8420d53b4ad568b5e129ef47915fdef433fd3c5", ROOT+"/s2/native-package.json",13),
 "S3":("d854b8dbbe0ec90b1a323e8c88bc808fda19cbfb", ROOT+"/s3/resume-20261128/selected-v5r2-proposal/native-package.v5r2-reviewed.json",11),
 "S4":("1ac89da7b1c30ca4c36f803c0ea8bc65011aa9db", ROOT+"/s4/native-package.json",15),
}
S5_PIN="b9a94e462fe89d312be6c0a60cb444e922ae9745"
S5_MEMBER="corpus/"+ROOT+"/s5/resume-20261128/combined-partial/native-final-82-custody-verified.json"
OUT=pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True,exist_ok=True)
def git(*args):
 return subprocess.check_output(["git","--no-replace-objects",*args])
def read(pin,path):
 return git("show",pin+":"+path)
def sha(raw):
 return hashlib.sha256(raw).hexdigest()
def save(name,value):
 (OUT/name).write_text(json.dumps(value,indent=2,ensure_ascii=True,sort_keys=True)+"\n",encoding="utf-8")
def safe(p):
 return isinstance(p,str) and bool(p) and not p.startswith("/") and "\\" not in p and all(x not in ("",".","..") for x in p.split("/"))
def tree(pin):
 result={}
 for line in git("ls-tree","-r","-z",pin).split(b"\0"):
  if not line: continue
  left,path=line.split(b"\t",1); mode,typ,oid=left.decode("ascii").split()
  result[path.decode("utf-8","surrogateescape")]=(mode,typ,oid)
 return result
def first_parent(base,target):
 commits=git("rev-list","--first-parent","--reverse",base+".."+target).decode().splitlines()
 parent=base
 rows=[]
 for commit in commits:
  actual=git("rev-parse",commit+"^1").decode().strip()
  if actual!=parent: raise RuntimeError("first-parent discontinuity: "+parent+" -> "+commit)
  subject=git("show","-s","--format=%s",commit).decode("utf-8","replace").rstrip("\n")
  raw=git("diff","--name-status","-M","-z",parent,commit).split(b"\0")
  if raw[-1]!=b"": raise RuntimeError("unterminated diff")
  raw.pop(); i=0; changes=[]
  while i<len(raw):
   status=raw[i].decode("ascii"); i+=1
   if not status or status[0] not in "ACDMRTUXB": raise RuntimeError("unexpected diff status: "+status)
   paths=[raw[i].decode("utf-8","surrogateescape")]; i+=1
   if status[0] in "RC":
    paths.append(raw[i].decode("utf-8","surrogateescape")); i+=1
   changes.append({"status":status,"paths":paths})
  rows.append({"commit":commit,"first_parent":parent,"subject":subject,"changes":changes})
  parent=commit
 if parent!=target: raise RuntimeError("target not reached")
 return rows
# Capture the complete merge history first; preserve it even if an archived manifest is missing.
before=first_parent(ACCEPTED,C); after=first_parent(C,TARGET)
allrows=before+after
save("merge-ledger.json",{"schema":"genesis-merge-ledger/v1","accepted_root":ACCEPTED,"campaign_reference":C,"target":TARGET,"pre_C":before,"post_C":after})
trees={pin:tree(pin) for pin in (ACCEPTED,C,TARGET)}
def net(a,b):
 return {p for p in trees[a].keys()|trees[b].keys() if trees[a].get(p)!=trees[b].get(p)}
pre=net(ACCEPTED,C); post=net(C,TARGET); whole=net(ACCEPTED,TARGET)
touched={p for row in allrows for e in row["changes"] for p in e["paths"]}
if not whole<=touched or not pre<=touched or not post<=touched: raise RuntimeError("incomplete first-parent path coverage")
save("net-paths.json",{"accepted_to_C":sorted(pre),"C_to_target":sorted(post),"accepted_to_target":sorted(whole),"transient_or_reverted":sorted(touched-whole)})
packages={}; package_receipts={}; missing=[]
for lane,(pin,path,count) in PINS.items():
 try:
  raw=read(pin,path); p=json.loads(raw)
  if p.get("schema")!="genesis-native-package/v1" or len(p["artifacts"])!=count: raise RuntimeError("manifest population mismatch")
  packages[lane]=p;package_receipts[lane]={"pin":pin,"path":path,"sha256":sha(raw),"count":count}
 except Exception as ex: missing.append({"lane":lane,"reason":str(ex)})
# Same S5 archive/member pins already used by incremental-review.py. Only recover the manifest.
locations=[
 (S5_PIN,"s5-atlas-validation-20261129","status.json"),
 ("e672b857497582b1317efa6ee92141144b886ee1","requalification-delta-20261128","status.json"),
 ("072c86ba0f265729d7b17acd430872b40b25c8e7","requalification-20261128","status.json"),
 (S5_PIN,"closure-20261128","closure.json"),
]
errors=[]
for pin,folder,status in locations:
 path=ROOT+"/s5/resume-20261128/"+folder
 try:
  meta=json.loads(read(pin,path+"/"+status))["archive"]; chunks=[]
  for part in meta["parts"]:
   name=part.get("file",part.get("name"))
   if not safe(name) or "/" in name: raise RuntimeError("invalid archive part")
   encoded=read(pin,path+"/"+name)
   if part.get("encoded_sha256") and sha(encoded)!=part["encoded_sha256"]: raise RuntimeError("encoded part digest mismatch")
   row=json.loads(encoded); raw=base64.b64decode(row["data"],validate=True)
   if len(raw)!=row["bytes"] or sha(raw)!=row["sha256"]: raise RuntimeError("part mismatch")
   chunks.append(raw)
  zdata=b"".join(chunks)
  if len(zdata)!=meta["bytes"] or sha(zdata)!=meta["sha256"]: raise RuntimeError("archive mismatch")
  with zipfile.ZipFile(io.BytesIO(zdata)) as z:
   if S5_MEMBER not in z.namelist(): continue
   if z.namelist().count(S5_MEMBER)!=1: raise RuntimeError("duplicate manifest member")
   raw=z.read(S5_MEMBER)
  p=json.loads(raw)
  if p.get("schema")!="genesis-native-package/v1" or len(p["artifacts"])!=82: raise RuntimeError("S5 manifest population mismatch")
  packages["S5"]=p;package_receipts["S5"]={"pin":pin,"archive":path,"archive_sha256":sha(zdata),"member":S5_MEMBER,"sha256":sha(raw),"count":82}
  break
 except Exception as ex: errors.append({"pin":pin,"path":path,"error":str(ex)})
if "S5" not in packages: missing.append({"lane":"S5","reason":"exact archive member unavailable","attempts":errors})

documents={}; path_index=collections.defaultdict(set); source_gaps=[]
for lane,p in packages.items():
 for doc in p["artifacts"]:
  identity=lane+":"+doc["key"]
  if identity in documents: raise RuntimeError("duplicate key "+identity)
  refs=doc.get("source_refs",[]); paths=set(); unresolved=[]
  for r in refs:
   if isinstance(r,dict) and safe(r.get("path")): paths.add(r["path"])
   else: unresolved.append(r)
  members=[]
  for item in doc.get("input_keys",[]):
   if not isinstance(item,str): unresolved.append(item);continue
   if item.startswith("file:"):
    path=item[5:]
    if safe(path): paths.add(path)
    else: unresolved.append(item)
   elif item.startswith("members:"): members.append(item)
  local_deps=[]; external=[]
  for d in doc.get("build_dependencies",[]):
   if isinstance(d,dict) and d.get("same_package") is True and isinstance(d.get("key"),str): local_deps.append(lane+":"+d["key"])
   else: external.append(d)
  for path in paths: path_index[path].add(identity)
  if unresolved or not paths: source_gaps.append(identity)
  documents[identity]={"key":doc["key"],"lane":lane,"body_sha256":doc["body"]["sha256"],"paths":sorted(paths),"build_dependencies":local_deps,"external_dependencies":external,"membership_selectors":members,"unresolved_sources":unresolved}
# Keep exact rename ancestry as review candidates; do not infer that a rename preserves semantics.
alias={p:set(v) for p,v in path_index.items()}
for row in allrows:
 for e in row["changes"]:
  if e["status"].startswith("R") and len(e["paths"])==2:
   a,b=e["paths"]
   if a in alias: alias.setdefault(b,set()).update(alias[a])
path_commits=collections.defaultdict(list)
for row in allrows:
 for e in row["changes"]:
  for p in e["paths"]: path_commits[p].append(row["commit"])
def doc_hits(paths):
 result=collections.defaultdict(set)
 for p in paths:
  for ident in alias.get(p,()): result[ident].add(p)
 return result
direct=doc_hits(whole); direct_post=doc_hits(post)
# Include changed descendants as candidates, never a blanket required review.
reverse=collections.defaultdict(set)
for ident,d in documents.items():
 for dep in d["build_dependencies"]: reverse[dep].add(ident)
affected=set(direct); frontier=list(direct)
while frontier:
 dep=frontier.pop()
 for child in reverse.get(dep,()):
  if child not in affected: affected.add(child);frontier.append(child)
unknown_paths=sorted(p for p in whole if p not in alias)
for ident,d in documents.items():
 hits=sorted(direct.get(ident,()))
 d.update({"net_direct_paths":hits,"post_C_direct_paths":sorted(direct_post.get(ident,())),"commits":sorted({commit for p in hits for commit in path_commits[p]}),"route":"DIRECT_DELTA_CANDIDATE" if hits else "DEPENDENCY_IMPACT_CANDIDATE" if ident in affected else "NO_DIRECT_OR_RECORDED_BUILD_EDGE_DELTA","prior_approval":"PRESERVE_ORIGINAL_SCOPE_UNTIL_MATERIAL_CHANGE_DEMONSTRATED"})
save("document-impact.json",{"package_receipts":package_receipts,"missing_packages":missing,"documents":documents,"unmapped_net_paths":unknown_paths,"unresolved_source_documents":source_gaps,"limits":["Path intersection is a triage candidate, not evidence of material claim change.","Unmapped paths, new files, membership, external dependencies and protocol/runtime changes require explicit routing.","Historical accepted root and C are reference points, not declarations that every historical source pin was synchronized. Reuse existing pre-C deltas and receipts; no replay.","No new judgments, publication, native operations, or production changes."]})
summary={"schema":"genesis-merge-bridge-triage/v1","accepted_root":ACCEPTED,"campaign_reference":C,"target":TARGET,"first_parent_integrations_pre_C":len(before),"first_parent_integrations_post_C":len(after),"net_paths_pre_C":len(pre),"net_paths_post_C":len(post),"net_paths_total":len(whole),"transient_or_reverted_paths":len(touched-whole),"indexed_documents":len(documents),"indexed_paths":len(path_index),"routes":dict(collections.Counter(d["route"] for d in documents.values())),"post_C_direct_documents":len(direct_post),"unmapped_net_paths":len(unknown_paths),"documents_with_membership_selectors":sum(bool(d["membership_selectors"]) for d in documents.values()),"documents_with_external_dependencies":sum(bool(d["external_dependencies"]) for d in documents.values()),"unresolved_source_documents":len(source_gaps),"missing_packages":missing,"cursor_advanced":False,"publication":False,"status":"TRIAGE_COMPLETE_NO_ACCEPTANCE" if len(documents)==190 and not missing else "PARTIAL_INDEX_NO_ACCEPTANCE"}
save("summary.json",summary);print(json.dumps(summary,sort_keys=True))
if summary["status"]!="TRIAGE_COMPLETE_NO_ACCEPTANCE": sys.exit(2)
