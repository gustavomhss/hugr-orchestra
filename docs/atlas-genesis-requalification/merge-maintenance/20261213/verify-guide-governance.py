#!/usr/bin/env python3
"""Verify new guide/governance deltas, reuse frozen predecessors and reconcile remaining routes."""
import collections, hashlib, io, json, pathlib, subprocess, sys, zipfile

ROOT="docs/atlas-genesis-requalification/merge-maintenance/20261213"
TARGET="7a32f2582a509f6507bf48c402d1bfb9f09e4410"
PIN="5d4a59032551d099ff99211f67faa308fcab3bd9"
NEW="e20fdae370a8f1fadf704269d9ee36aa2b231064"
PUB=pathlib.Path(sys.argv[4])/"review"
OP=pathlib.Path(sys.argv[4])/"operator"
PUB.mkdir(parents=True,exist_ok=True)
OP.mkdir(parents=True,exist_ok=True)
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
def frozen(path,zip_sha,manifest_sha,count):
    raw=pathlib.Path(path).read_bytes();need(sha(raw)==zip_sha,"archive mismatch")
    z=zipfile.ZipFile(io.BytesIO(raw));m=z.read("manifest.json")
    need(sha(m)==manifest_sha,"manifest mismatch")
    files=json.loads(m)["files"];need(len(files)==count,"file count drift")
    return z,{x["path"]:x for x in files}
base,bm=frozen(sys.argv[1],"3bc0516a00e201684dba63fa8f5e3d67d755270ca5d399f20cee6a48343e4e9f","47d11bc3df467940675f32246499d318683c8f1469bd32a2e20f75ba05aad634",414)
prev,pm=frozen(sys.argv[2],"b189e925b62d4cc69eb14c7e2975d92c445d6d94b8da80c4736be7ddb373719e","34e90e01469dab04ea03cc2ce65a56c9d58d8706ceee7289d05b3eea6d672985",73)
contract,cm=frozen(sys.argv[3],"2d80bd8ecbb1f84949c3dc370cb3bd48c11a16280d16974cef5e3f4b6e151b00","9d938b12a33ef99ea8993490f0cbfe47a499539eae6b5f61ae0d7bba2a346574",58)
idx=contract.read("successor-index-128.json")
need(sha(idx)==cm["successor-index-128.json"]["sha256"],"predecessor index mismatch")
idx=json.loads(idx);need(idx["events"]==128 and idx["target"]==TARGET,"predecessor index drift")
heads={x["id"]:x["latest"] for x in idx["documents"]}
need(len(heads)==70,"predecessor document count")
ledger_path=ROOT+"/residual-governance-guides-04/delta-ledger.json"
need(blob(NEW,ledger_path)=="8487efe44054b803127a60c533b5234f0c35407b","ledger blob drift")
ledger=json.loads(read(NEW,ledger_path))
need(ledger["target"]==TARGET,"target mismatch")
source={}
for p in ledger["patches"]:
    ident=p["id"];b=p["base"];o=p["output"]
    need(all(heads[ident][k]==b[k] for k in ("path","git_blob","bytes")),"predecessor chain "+ident)
    need(blob(b["commit"],b["path"])==b["git_blob"] and blob(o["commit"],o["path"])==o["git_blob"],"body identity")
    before=read(b["commit"],b["path"]);after=read(o["commit"],o["path"])
    member="documents/"+ident.replace(":","-")+"/successor.txt"
    for z,m in ((contract,cm),(prev,pm),(base,bm)):
        if member in m:
            old=z.read(member)
            need(sha(old)==m[member]["sha256"] and old==before,"frozen predecessor mismatch "+ident)
            break
    else: raise RuntimeError("missing frozen predecessor "+ident)
    need(len(before)==b["bytes"] and len(after)==o["bytes"],"body length")
    patch=p["patch"].encode()
    need(after.count(patch)==1 and after.replace(patch,b"",1)==before,"literal reversal "+ident)
    for s in p["source_refs"]:
        f=s["path"]
        need(s["commit"]==TARGET and blob(TARGET,f)==s["git_blob"],"source pin "+f)
        raw=read(TARGET,f);name="sources/"+sha(f.encode())+".txt"
        if f not in source:put(PUB,name,raw)
        source[f]={"path":f,"git_blob":s["git_blob"],"sha256":sha(raw),"bytes":len(raw),"packet_path":name}
    dest="documents/"+ident.replace(":","-")
    put(PUB,dest+"/base.txt",before);put(PUB,dest+"/successor.txt",after)
    write(PUB,dest+"/lineage.json",{"id":ident,"base_sha256":sha(before),"successor_sha256":sha(after),"patch":p["patch"],"source_refs":p["source_refs"],"decision":"NOT_ISSUED","native_binding":"NOT_RUN"})
    heads[ident]=o
need(len(ledger["patches"])==4 and len(source)==53,"new population")
route=json.loads(read(PIN,ROOT+"/source-route-overlay-final.json"))
old_remaining=contract.read("remaining-author-routing.json")
need(sha(old_remaining)==cm["remaining-author-routing.json"]["sha256"],"prior remaining identity")
old_remaining=json.loads(old_remaining)["rows"]
old_map={x["path"]:x for x in old_remaining}
new={x["path"]:x for x in ledger["dispositions"]}
need(len(old_map)==378 and len(new)==53 and set(new)<=set(old_map),"routing populations")
for p,x in new.items():
    old=old_map[p]
    need(x["current"]==old["current"] and x["before"]==old["baseline"] and p in source,"new disposition mismatch")
remaining=[x for p,x in old_map.items() if p not in new]
need(len(remaining)==325,"remaining population")
# Make one exact operator-only inventory. Do not conflate test source with test result.
def tree(c):
    out={}
    for entry in git("ls-tree","-r","-z",c).split(b"\0"):
        if entry:
            left,path=entry.split(b"\t",1)
            out[path.decode("utf-8","surrogateescape")]=":".join(left.decode().split())
    return out
old_tree=tree(route["baseline"]);new_tree=tree(TARGET)
by_role=collections.Counter()
by_family=collections.defaultdict(collections.Counter)
by_top=collections.defaultdict(list)
for row in remaining:
    p=row["path"]
    need(old_tree.get(p)==row["baseline"] and new_tree.get(p)==row["current"],"remaining identity mismatch "+p)
    by_role[row["role"]]+=1;by_family[row["family"]][row["role"]]+=1
    group="/".join(p.split("/")[:3]) if p.startswith(("modules/","packages/","apps/")) else "/".join(p.split("/")[:2])
    by_top[(row["family"],group)].append(p)
write(OP,"remaining-route-groups.json",{"target":TARGET,"scope":"Exact unresolved author routes; not a new test or requalification queue","remaining_count":325,"by_role":dict(by_role),"by_family":{k:dict(v) for k,v in sorted(by_family.items())},"groups":[{"family":fam,"path_prefix":prefix,"paths":sorted(paths)} for (fam,prefix),paths in sorted(by_top.items())],"rows":remaining,"limits":["Classify changed claims before producing successors. Tests and fixtures are potential corroboration, not new runs.","Preserve historic scopes and native membership obligations. No claim of full materiality closure."]})
write(PUB,"source-locators.json",list(source.values()))
write(PUB,"new-dispositions.json",ledger["dispositions"])
write(OP,"successor-index-132.json",{"schema":"genesis.incremental-successor-index/v1","target":TARGET,"events":132,"prior_index_artifact":16709863438,"new_ledger":{"commit":NEW,"path":ledger_path,"git_blob":"8487efe44054b803127a60c533b5234f0c35407b"},"documents":[{"id":k,"latest":v,"decision":"NOT_ISSUED_FOR_CURRENT_SUCCESSOR","native_binding":"NOT_RUN"} for k,v in sorted(heads.items())]})
summary={"previous_events":128,"new_events":4,"total_author_events":132,"documents":70,"new_exact_reversals":4,"new_source_pins":53,"scoped_dispositions":149,"segregated_paths":474,"remaining_author_routes":325,"remaining_by_family":{k:sum(v.values()) for k,v in sorted(by_family.items())},"remaining_by_role":dict(by_role),"historical_product_tests_repeated":0,"semantic_votes":0,"native_prepared":False,"native_binding":False,"publication":False,"cursor_advanced":False}
write(PUB,"review-scope.json",{"target":TARGET,"prior_artifacts":[16708394899,16710606247,16709863438],"reviewers":["/root/resume_j1","/root/resume_j2"],"scope":"Only four new changed claims and enumerated sources. Preserve historical approvals and holds; no execution, peer decisions or reserved oracle access."})
files=[]
for f in sorted(PUB.rglob("*")):
    if f.is_file():
        b=f.read_bytes();files.append({"path":str(f.relative_to(PUB)),"bytes":len(b),"sha256":sha(b)})
write(PUB,"manifest.json",{"schema":"genesis.incremental-guide-governance-manifest/v1","target":TARGET,"files":files,"self_excluded":True})
summary["public_files"]=len(files);summary["manifest_sha256"]=sha((PUB/"manifest.json").read_bytes())
write(OP,"summary.json",summary)
print(json.dumps(summary,sort_keys=True))
