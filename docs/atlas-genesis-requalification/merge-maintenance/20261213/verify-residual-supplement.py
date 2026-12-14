#!/usr/bin/env python3
"""Verify only the eight new author-side supplements against the frozen review packet."""
import hashlib, io, json, pathlib, subprocess, sys, zipfile, re, collections
ROOT="docs/atlas-genesis-requalification/merge-maintenance/20261213"
TARGET="7a32f2582a509f6507bf48c402d1bfb9f09e4410"
OUT=pathlib.Path(sys.argv[2])
OUT.mkdir(parents=True,exist_ok=True)
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def sha(x): return hashlib.sha256(x).hexdigest()
def git(*a): return subprocess.check_output(["git","--no-replace-objects",*a])
def read(c,p): return git("show",c+":"+p)
def blob(c,p): return git("rev-parse",c+":"+p).decode().strip()
def put(p,b):
    f=OUT/p;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(b)
def write(p,x): put(p,(json.dumps(x,sort_keys=True,indent=2,ensure_ascii=True)+"\n").encode())
original=pathlib.Path(sys.argv[1]).read_bytes()
need(sha(original)=="3bc0516a00e201684dba63fa8f5e3d67d755270ca5d399f20cee6a48343e4e9f","old archive identity")
z=zipfile.ZipFile(io.BytesIO(original))
need(sha(z.read("manifest.json"))=="47d11bc3df467940675f32246499d318683c8f1469bd32a2e20f75ba05aad634","old manifest identity")
manifest=json.loads(z.read("manifest.json"))
need(len(manifest["files"])==414,"old manifest population")
old_files={x["path"]:x for x in manifest["files"]}
ledgers=[
("8566ea98d6d4a6455fd52ee234a68166a7c82405",ROOT+"/residual-api-01/delta-ledger.json","0ff24e9c6e0d10c0fb1d8ba911eadde4bfdeb182"),
("948f3864dd563f4abdc5db08640c0ca670170850",ROOT+"/residual-family-02/delta-ledger.json","545a686a7abc5a12ed2a45fb05272dc74472a4d2")]
records=[]
sources={}
corrections=[]
for c,path,oid in ledgers:
    need(blob(c,path)==oid,"ledger identity")
    l=json.loads(read(c,path))
    need(l["target"]==TARGET,"target mismatch")
    for p in l["patches"]:
        b=p["base"];o=p["output"]
        need(blob(b["commit"],b["path"])==b["git_blob"],"base pin")
        need(blob(o["commit"],o["path"])==o["git_blob"],"output pin")
        before=read(b["commit"],b["path"]);after=read(o["commit"],o["path"])
        need(len(before)==b["bytes"] and len(after)==o["bytes"],"length mismatch")
        ident=p["id"]
        old_member="documents/"+ident.replace(":","-")+"/successor.txt"
        prior=z.read(old_member)
        need(sha(prior)==old_files[old_member]["sha256"] and before==prior,"base is not frozen predecessor")
        patch=p["patch"].encode()
        need(after.count(patch)==1 and after.replace(patch,b"",1)==before,"reversal failed")
        for ref in p["source_refs"]:
            f=ref["path"]
            # Preserve the original failed ledger and admit exactly one evidenced metadata correction.
            if (c,path,ref["commit"],f,ref["git_blob"])==(
                "8566ea98d6d4a6455fd52ee234a68166a7c82405",
                ROOT+"/residual-api-01/delta-ledger.json",TARGET,"schema/config.json",
                "0b72c5aa56e0f505114a375b31cfd0b5f19ec708"):
                actual=blob(TARGET,f)
                need(actual=="0b72c5aa56e0f505114a375b31fcd0b5f19ec708","correction source identity")
                ref["git_blob"]=actual
                corrections.append({"path":f,"target":TARGET,"original_ledger":c,"original_blob":"0b72c5aa56e0f505114a375b31cfd0b5f19ec708","corrected_blob":actual,"failed_run":49194695503,"scope":"transposed Git blob characters only; body bytes and claim unchanged"})
            need(ref["commit"]==TARGET and blob(TARGET,f)==ref["git_blob"],"source pin "+f)
            raw=read(TARGET,f)
            name="sources/"+sha(f.encode())+".txt"
            if f not in sources:put(name,raw)
            sources[f]={"path":f,"git_blob":ref["git_blob"],"sha256":sha(raw),"bytes":len(raw),"packet_path":name}
        dest="documents/"+ident.replace(":","-")
        put(dest+"/base.txt",before);put(dest+"/successor.txt",after)
        record={"id":ident,"ledger":path,"ledger_git_blob":oid,"base_sha256":sha(before),"successor_sha256":sha(after),"base_bytes":len(before),"successor_bytes":len(after),"patch":p["patch"],"source_refs":p["source_refs"],"decision":"NOT_ISSUED"}
        write(dest+"/lineage.json",record)
        records.append(record)
need(len(records)==8 and len({x["id"] for x in records})==8,"supplement population")
need(len(corrections)==1,"expected exact source metadata correction")
write("source-pin-correction.json",corrections)
family=json.loads(read(*ledgers[1][:2]))
route=json.loads(read("5d4a59032551d099ff99211f67faa308fcab3bd9",ROOT+"/source-route-overlay-final.json"))
by_path={x["path"]:x for x in route["rows"]}
need(len(family["screened_paths"])==44 and len({x["path"] for x in family["screened_paths"]})==44,"path count")
for x in family["screened_paths"]:
    y=by_path[x["path"]]
    need(x["current"]==y["current"] and x["before"]==y["baseline"],"route mismatch "+x["path"])
    if x["current"]:
        need(blob(TARGET,x["path"])==x["current"].split(":")[-1],"target route drift")
    else:
        need(subprocess.run(["git","cat-file","-e",TARGET+":"+x["path"]],capture_output=True).returncode!=0,"deleted route exists")
write("source-locators.json",list(sources.values()))
write("route-dispositions.json",family["screened_paths"])
host=next(x for x in records if x["id"]=="S4:S4:L1:host-boundaries")
dest=OUT/"documents/S4-S4-L1-host-boundaries"
def rag(b):
    s=b.decode();h="## 2. HTTP RAG → Store por requisição → SQLite"
    start=s.index(h);rest=s[start:];end=rest.find("\n## ",1)
    return (rest[:end].rstrip()+"\n").encode() if end>=0 else (rest.rstrip()+"\n").encode()
before_rag=rag((dest/"base.txt").read_bytes());after_rag=rag((dest/"successor.txt").read_bytes())
need(before_rag==after_rag and len(after_rag)==2748,"RAG selection drift")
app=next(x for x in records if x["id"]=="S2:s2.l1.app-session")
summary={"schema":"genesis.incremental-supplement-receipt/v1","target":TARGET,"prior_artifact":16708394899,"prior_patch_events":115,"additional_events":8,"total_author_events":123,"distinct_successors":70,"exact_reversals":8,"source_pins":len(sources),"screened_paths_this_batch":44,"route_dispositions":dict(collections.Counter(x["disposition"] for x in family["screened_paths"])),"size_observation":{"s4_rag_selected_bytes":len(after_rag),"s4_prior_route_static_max_unchanged":56879,"s4_prior_route_budget":62000,"s2_app_session_body_bytes":app["successor_bytes"],"s2_l1_native_limit":"NOT_ESTABLISHED_BY_THIS_CHECK"},"semantic_votes":0,"native_prepared":False,"native_binding":False,"product_tests_repeated":0,"publication":False,"cursor_advanced":False}
write("summary.json",summary)
files=[]
for f in sorted(OUT.rglob("*")):
    if f.is_file():
        b=f.read_bytes();files.append({"path":str(f.relative_to(OUT)),"bytes":len(b),"sha256":sha(b)})
write("manifest.json",{"schema":"genesis.incremental-supplement-public-manifest/v1","target":TARGET,"previous_manifest_sha256":"47d11bc3df467940675f32246499d318683c8f1469bd32a2e20f75ba05aad634","reviewers":["/root/resume_j1","/root/resume_j2"],"scope":"Only changed author claims and the enumerated source evidence; no peer decisions, reserved oracles, native admission or test execution.","files":files,"self_excluded":True})
print(json.dumps({**summary,"public_files":len(files),"manifest_sha256":sha((OUT/"manifest.json").read_bytes())},sort_keys=True))
