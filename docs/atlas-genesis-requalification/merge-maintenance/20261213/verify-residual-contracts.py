#!/usr/bin/env python3
"""Reconcile the five residual contract patches without replaying either frozen packet."""
import hashlib, io, json, pathlib, subprocess, sys, zipfile, collections
ROOT="docs/atlas-genesis-requalification/merge-maintenance/20261213"
TARGET="7a32f2582a509f6507bf48c402d1bfb9f09e4410"
INDEX="5d4a59032551d099ff99211f67faa308fcab3bd9"
LATEST="4f089ae111d31ccb23edbe2d101e69b72d2baa6c"
OUT=pathlib.Path(sys.argv[3])
OUT.mkdir(parents=True,exist_ok=True)
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def sha(b): return hashlib.sha256(b).hexdigest()
def git(*a): return subprocess.check_output(["git","--no-replace-objects",*a])
def read(c,p): return git("show",c+":"+p)
def blob(c,p): return git("rev-parse",c+":"+p).decode().strip()
def put(p,b):
    f=OUT/p;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(b)
def write(p,x): put(p,(json.dumps(x,sort_keys=True,indent=2,ensure_ascii=True)+"\n").encode())
def archive(p,zip_sha,manifest_sha,count):
    b=pathlib.Path(p).read_bytes()
    need(sha(b)==zip_sha,"prior archive digest")
    z=zipfile.ZipFile(io.BytesIO(b))
    m=z.read("manifest.json")
    need(sha(m)==manifest_sha,"prior manifest digest")
    files=json.loads(m)["files"]
    need(len(files)==count,"prior manifest population")
    return z,{x["path"]:x for x in files}
prior,pm=archive(sys.argv[1],"3bc0516a00e201684dba63fa8f5e3d67d755270ca5d399f20cee6a48343e4e9f","47d11bc3df467940675f32246499d318683c8f1469bd32a2e20f75ba05aad634",414)
supp,sm=archive(sys.argv[2],"b189e925b62d4cc69eb14c7e2975d92c445d6d94b8da80c4736be7ddb373719e","34e90e01469dab04ea03cc2ce65a56c9d58d8706ceee7289d05b3eea6d672985",73)
index=json.loads(read(INDEX,ROOT+"/successor-index-115.json"))
route=json.loads(read(INDEX,ROOT+"/source-route-overlay-final.json"))
ledgers=[
("8566ea98d6d4a6455fd52ee234a68166a7c82405",ROOT+"/residual-api-01/delta-ledger.json","0ff24e9c6e0d10c0fb1d8ba911eadde4bfdeb182"),
("948f3864dd563f4abdc5db08640c0ca670170850",ROOT+"/residual-family-02/delta-ledger.json","545a686a7abc5a12ed2a45fb05272dc74472a4d2"),
(LATEST,ROOT+"/residual-governance-session-03/delta-ledger.json","68c40af7a975c5c47936a69257bbc402e24ef1ed")]
rows=[]
for c,p,oid in ledgers:
    need(blob(c,p)==oid,"ledger identity")
    l=json.loads(read(c,p))
    need(l["target"]==TARGET,"target mismatch")
    rows.append(l)
heads={x["id"]:x["latest"] for x in index["documents"]}
need(len(heads)==70,"original successor population")
for i,l in enumerate(rows):
    for p in l["patches"]:
        ident=p["id"];b=p["base"];o=p["output"]
        need(all(heads[ident][k]==b[k] for k in ("git_blob","path","bytes")),"broken successor chain "+ident)
        if i<2:
            member="documents/"+ident.replace(":","-")+"/successor.txt"
            v=supp.read(member)
            need(sha(v)==sm[member]["sha256"] and len(v)==o["bytes"],"accepted mechanical predecessor digest")
        heads[ident]=o
sources={}
events=[]
for p in rows[2]["patches"]:
    ident=p["id"];b=p["base"];o=p["output"]
    need(blob(b["commit"],b["path"])==b["git_blob"] and blob(o["commit"],o["path"])==o["git_blob"],"body pin")
    before=read(b["commit"],b["path"]);after=read(o["commit"],o["path"])
    member="documents/"+ident.replace(":","-")+"/successor.txt"
    z,m=(supp,sm) if member in sm else (prior,pm)
    v=z.read(member)
    need(sha(v)==m[member]["sha256"] and v==before,"base not exact predecessor "+ident)
    need(len(before)==b["bytes"] and len(after)==o["bytes"],"body length")
    patch=p["patch"].encode()
    need(after.count(patch)==1 and after.replace(patch,b"",1)==before,"non-reversible patch "+ident)
    for s in p["source_refs"]:
        f=s["path"]
        need(s["commit"]==TARGET and blob(TARGET,f)==s["git_blob"],"source pin "+f)
        data=read(TARGET,f);name="sources/"+sha(f.encode())+".txt"
        if f not in sources: put(name,data)
        sources[f]={"path":f,"git_blob":s["git_blob"],"sha256":sha(data),"bytes":len(data),"packet_path":name}
    dest="documents/"+ident.replace(":","-")
    put(dest+"/base.txt",before);put(dest+"/successor.txt",after)
    ev={"id":ident,"base_sha256":sha(before),"successor_sha256":sha(after),"source_refs":p["source_refs"],"patch":p["patch"],"decision":"NOT_ISSUED","native_binding":"NOT_RUN"}
    write(dest+"/lineage.json",ev);events.append(ev)
need(len(events)==5 and len(sources)==39,"new packet population")
seg={x["path"]:x for x in route["rows"] if x["disposition"]=="SEGREGATED_FAMILY_SCOPE"}
covered=set(s["path"] for p in rows[0]["patches"] for s in p["source_refs"])
covered.update(x["path"] for x in rows[1]["screened_paths"])
covered.update(x["path"] for x in rows[2]["dispositions"])
covered.intersection_update(seg)
remaining=[x for p,x in seg.items() if p not in covered]
need(len(seg)==474 and len(covered)==96 and len(remaining)==378,"residual population")
write("remaining-author-routing.json",{"scope":"UNINSPECTED_BY_THIS_SUPPLEMENT_CHAIN; not automatic requalification queue","rows":remaining,"by_family":dict(collections.Counter(x["family"] for x in remaining))})
write("source-locators.json",list(sources.values()))
write("successor-index-128.json",{"schema":"genesis.incremental-successor-index/v1","target":TARGET,"base_index":INDEX,"base_artifact":16708394899,"previous_supplement_artifact":16710606247,"ledger_pins":[{"commit":c,"path":p,"git_blob":oid} for c,p,oid in ledgers],"events":128,"documents":[{"id":k,"latest":v,"decision":"NOT_ISSUED_FOR_CURRENT_SUCCESSOR","native_binding":"NOT_RUN"} for k,v in sorted(heads.items())],"limits":"Author-side exact identities; does not change historical acceptance or admit a native candidate."})
summary={"prior_events":123,"new_events":5,"total_author_events":128,"documents":70,"new_exact_reversals":5,"new_source_pins":39,"segregated_paths":474,"scoped_dispositions":96,"remaining_author_routes":378,"remaining_by_family":dict(collections.Counter(x["family"] for x in remaining)),"product_tests_repeated":0,"semantic_votes":0,"native_prepared":False,"native_binding":False,"publication":False,"cursor_advanced":False}
write("summary.json",summary)
files=[]
for f in sorted(OUT.rglob("*")):
    if f.is_file():
        b=f.read_bytes();files.append({"path":str(f.relative_to(OUT)),"bytes":len(b),"sha256":sha(b)})
write("manifest.json",{"schema":"genesis.incremental-residual-contract-manifest/v1","target":TARGET,"reviewers":["/root/resume_j1","/root/resume_j2"],"scope":"Only author-side material; routing and successor index are not review decisions. No new claims from unchanged archives.","files":files,"self_excluded":True})
print(json.dumps({**summary,"public_files":len(files),"manifest_sha256":sha((OUT/"manifest.json").read_bytes())},sort_keys=True))
