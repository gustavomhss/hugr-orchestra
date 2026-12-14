#!/usr/bin/env python3
"""Reusable, read-only verifier for new author deltas against frozen predecessor receipts."""
import collections, hashlib, io, json, pathlib, subprocess, sys, zipfile

cfg=json.loads(pathlib.Path(sys.argv[1]).read_bytes())
downloads=pathlib.Path(sys.argv[2])
out=pathlib.Path(sys.argv[3]); pub=out/"review"; op=out/"operator"
pub.mkdir(parents=True,exist_ok=True); op.mkdir(parents=True,exist_ok=True)
def need(ok,why):
    if not ok: raise RuntimeError(why)
def sha(b): return hashlib.sha256(b).hexdigest()
def git(*a): return subprocess.check_output(["git","--no-replace-objects",*a])
def read(c,p): return git("show",c+":"+p)
def blob(c,p): return git("rev-parse",c+":"+p).decode().strip()
def put(root,p,b):
    f=root/p;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(b)
def write(root,p,x):
    put(root,p,(json.dumps(x,sort_keys=True,indent=2,ensure_ascii=True)+"\n").encode())
def frozen(spec):
    raw=(downloads/(str(spec["id"])+".zip")).read_bytes()
    need(sha(raw)==spec["sha256"],"archive digest "+str(spec["id"]))
    z=zipfile.ZipFile(io.BytesIO(raw))
    if "manifest_sha256" not in spec: return z,{}
    m=z.read("manifest.json")
    need(sha(m)==spec["manifest_sha256"],"manifest digest "+str(spec["id"]))
    files=json.loads(m)["files"]
    need(len(files)==spec["files"],"manifest population")
    return z,{x["path"]:x for x in files}
old,_=frozen(cfg["operator"])
idx=json.loads(old.read(cfg["operator"]["index_member"]))
remaining_data=json.loads(old.read(cfg["operator"]["remaining_member"]))
remaining={x["path"]:x for x in remaining_data["rows"]}
target=cfg["target"]
need(idx["events"]==cfg["prior_events"] and idx["target"]==target,"predecessor index")
need(len(remaining)==cfg["prior_remaining"],"remaining population")
heads={x["id"]:x["latest"] for x in idx["documents"]}
need(len(heads)==cfg["documents"],"document population")
archives=[frozen(x) for x in cfg["review_predecessors_latest_first"]]
loc=cfg["ledger"];need(blob(loc["commit"],loc["path"])==loc["git_blob"],"new ledger identity")
ledger=json.loads(read(loc["commit"],loc["path"]));need(ledger["target"]==target,"target mismatch")
source={};events=[];changed=set()
for p in ledger["patches"]:
    ident=p["id"];b=p["base"];o=p["output"]
    need(ident not in changed,"one patch per body in this batch")
    changed.add(ident)
    need(all(heads[ident][k]==b[k] for k in ("path","git_blob","bytes")),"predecessor chain "+ident)
    need(blob(b["commit"],b["path"])==b["git_blob"] and blob(o["commit"],o["path"])==o["git_blob"],"body identity "+ident)
    before=read(b["commit"],b["path"]);after=read(o["commit"],o["path"])
    member="documents/"+ident.replace(":","-")+"/successor.txt"
    for z,m in archives:
        if member in m:
            old_body=z.read(member)
            need(sha(old_body)==m[member]["sha256"] and old_body==before,"frozen predecessor mismatch "+ident)
            break
    else: raise RuntimeError("missing frozen predecessor "+ident)
    need(len(before)==b["bytes"] and len(after)==o["bytes"],"body length")
    patch=p["patch"].encode()
    need(after.count(patch)==1 and after.replace(patch,b"",1)==before,"literal reversal "+ident)
    for s in p["source_refs"]:
        f=s["path"]
        need(s["commit"]==target and blob(target,f)==s["git_blob"],"source identity "+f)
        if f not in source:
            raw=read(target,f);name="sources/"+sha(f.encode())+".txt"
            put(pub,name,raw)
            source[f]={"path":f,"git_blob":s["git_blob"],"sha256":sha(raw),"bytes":len(raw),"packet_path":name}
        else: need(source[f]["git_blob"]==s["git_blob"],"duplicate source conflict")
    dest="documents/"+ident.replace(":","-")
    put(pub,dest+"/base.txt",before);put(pub,dest+"/successor.txt",after)
    event={"id":ident,"base_sha256":sha(before),"successor_sha256":sha(after),"patch":p["patch"],"source_refs":p["source_refs"],"decision":"NOT_ISSUED","native_binding":"NOT_RUN"}
    write(pub,dest+"/lineage.json",event);events.append(event);heads[ident]=o
need(len(events)==cfg["new_events"] and len(source)==cfg["new_source_pins"],"new population")
new={x["path"]:x for x in ledger["dispositions"]}
need(len(new)==cfg["new_routes"] and set(new)<=set(remaining),"new route population")
for p,x in new.items():
    old_row=remaining[p]
    need(x["current"]==old_row["current"] and x["before"]==old_row["baseline"],"route identity "+p)
    need(p in source and x["current"].split(":")[-1]==source[p]["git_blob"],"route source "+p)
    need(set(x["successors"])<=changed and x["successors"],"unbound route "+p)
rest=[x for p,x in remaining.items() if p not in new]
need(len(rest)==cfg["prior_remaining"]-cfg["new_routes"],"remaining arithmetic")
total=cfg["prior_events"]+len(events)
by_family=collections.Counter(x["family"] for x in rest)
by_role=collections.Counter(x["role"] for x in rest)
write(op,"remaining-author-routing.json",{"target":target,"scope":"Unassigned author routes only; prior routed claims and fixture receipt applicability remain separate obligations","rows":rest,"by_family":dict(by_family),"by_role":dict(by_role)})
write(op,f"successor-index-{total}.json",{"schema":"genesis.incremental-successor-index/v1","target":target,"events":total,"prior_operator_artifact":cfg["operator"]["id"],"new_ledger":loc,"documents":[{"id":k,"latest":v,"decision":"NOT_ISSUED_FOR_CURRENT_SUCCESSOR","native_binding":"NOT_RUN"} for k,v in sorted(heads.items())]})
write(pub,"source-locators.json",list(source.values()))
write(pub,"route-dispositions.json",ledger["dispositions"])
write(pub,"review-scope.json",{"target":target,"reviewers":["/root/resume_j1","/root/resume_j2"],"scope":"Changed author claims and enumerated source material only. Fixture declarations are not run receipts, and generated identity is not equivalence. No reserved oracle or peer decision access.","predecessor_artifacts":[x["id"] for x in cfg["review_predecessors_latest_first"]]})
files=[]
for f in sorted(pub.rglob("*")):
    if f.is_file():
        data=f.read_bytes();files.append({"path":str(f.relative_to(pub)),"bytes":len(data),"sha256":sha(data)})
write(pub,"manifest.json",{"schema":"genesis.incremental-public-review-manifest/v1","target":target,"files":files,"self_excluded":True})
summary={"prior_events":cfg["prior_events"],"new_events":len(events),"total_author_events":total,"documents":len(heads),"new_exact_reversals":len(events),"new_source_pins":len(source),"new_routes":len(new),"cumulative_scoped_routes":cfg["segregated_paths"]-len(rest),"remaining_unassigned_routes":len(rest),"remaining_by_family":dict(by_family),"remaining_by_role":dict(by_role),"route_dispositions":dict(collections.Counter(x["disposition"] for x in new.values())),"public_files":len(files),"manifest_sha256":sha((pub/"manifest.json").read_bytes()),"product_tests_repeated":0,"semantic_votes":0,"native_prepared":False,"native_binding":False,"publication":False,"cursor_advanced":False}
write(op,"summary.json",summary)
print(json.dumps(summary,sort_keys=True))
