#!/usr/bin/env python3
"""Read-only tracked-tree topology and seat/ownership call-site census. No semantic coverage claim."""
import collections, fnmatch, hashlib, json, pathlib, re, subprocess, sys
root=pathlib.Path(sys.argv[1]).resolve()
output=pathlib.Path(sys.argv[2]).resolve()
PIN="df35be4d8466db9eca2dec566b91456891145d2f"
def git(*args):
    return subprocess.check_output(["git","-C",str(root),*args])
assert git("rev-parse","HEAD").decode().strip()==PIN
tree={}
for entry in git("ls-tree","-r","-z",PIN).split(b"\0"):
    if not entry: continue
    meta,path=entry.split(b"\t",1)
    mode,kind,blob=meta.decode().split()
    tree[path.decode()]={"mode":mode,"kind":kind,"blob":blob}
def read(path):
    return git("show",f"{PIN}:{path}")
def load(path):
    return json.loads(read(path))
def workspace(rootdir):
    manifest=load((rootdir+"/" if rootdir else "")+"package.json")
    globs=manifest["workspaces"]
    if isinstance(globs,dict): globs=globs["packages"]
    prefix=rootdir+"/" if rootdir else ""
    # Match a single path segment for a star, not arbitrary recursive fnmatch.
    def matches(path,pattern):
        a,b=path.split("/"),pattern.split("/")
        return len(a)==len(b) and all(fnmatch.fnmatchcase(x,y) for x,y in zip(a,b))
    rows=[]
    for path in sorted(tree):
        if not path.startswith(prefix) or not path.endswith("/package.json"): continue
        d=path[len(prefix):-len("/package.json")]
        if not any(matches(d,g) for g in globs): continue
        name=load(path).get("name")
        full=prefix+d
        rows.append({"path":full,"name":name,"manifest":tree[path]["blob"]})
    return {"globs":globs,"packages":rows}
main=workspace("")
atlas=workspace("modules/atlas")
snapshots=[]
for path in sorted(tree):
    if path.rsplit("/",1)[-1]!="OWN-SNAPSHOT.json": continue
    # Historical fixtures/documents are reported separately from actual root/module publications.
    base=path[:-len("OWN-SNAPSHOT.json")].rstrip("/")
    scope="root" if not base else "atlas-module" if base=="modules/atlas" else "other"
    s=load(path)
    units=[]
    for entry in s.get("units",[]):
        unit=entry["unit"]["id"]
        expected=entry.get("sourceBlobs",{})
        anchor=[]
        for k,v in sorted(expected.items()):
            actual=tree.get((base+"/" if base else "")+k,{}).get("blob")
            anchor.append({"path":k,"expected":v,"actual":actual,"match":v==actual})
        pack=entry["pack"]
        unit_path=(base+"/" if base else "")+unit
        actual_regular={p[len(base)+1:] if base else p for p,m in tree.items() if (p==unit_path or p.startswith(unit_path+"/")) and m["kind"]=="blob" and m["mode"]!="120000" and ".atlas" not in p.split("/")}
        units.append({"id":unit,"anchors":anchor,"regular_tracked_under_unit":len(actual_regular),"not_declared_in_anchor_count":len(actual_regular-set(expected)),"not_declared_in_anchor_paths":sorted(actual_regular-set(expected)),"invariants":len(pack.get("invariants",[])),"gotchas":len(pack.get("gotchas",[])),"advisory":len(pack.get("advisory",[])),"drill":len(pack.get("drill",{}).get("finer",[]))})
    prefix=base+"/" if base else ""
    snapshots.append({"path":path,"scope":scope,"revision":s.get("sourceRevision"),"catalog":prefix+"TERRITORY-CATALOG.json" in tree,"skills":[k for k in sorted(tree) if k.startswith(prefix+".orchestra/skills/own/") and k.endswith("/SKILL.md")],"units":units})
seatroot="modules/maestro/coordination/src/seats/"
index=read(seatroot+"index.ts").decode()
seat_ids=re.findall(r"\[([a-z]+)\.id\]:\s*\1,",index)
seats=[]
for seat in seat_ids:
    path=seatroot+seat+".ts"
    src=read(path).decode()
    vals=re.findall(r"\batlasMemory:\s*(true|false)",src)
    assert len(vals)==1,(seat,vals)
    seats.append({"id":seat,"atlasMemory":vals[0]=="true","review":bool(re.search(r"\breview:\s*true",src)),"blob":tree[path]["blob"]})
# Use actual immutable tracked code, not docs/claims; include tests separately. Record exact
# matched identifier and line numbers only, not arbitrary source content.
terms=["atlas_context","atlas_memory_recall","atlas_memory_emit","MaestroAtlasSourceV2","MaestroAtlasToolV2","MaestroAtlasHeaderV2","MaestroAtlasRestoreV2","AtlasKnowledge","prepareWorkspaceOwn","verifyHostContext","readBoundHeader","availableOwnUnits","buildOwnExport","atlasResume","atlasContext","atlasMemory","atlasKnowledge","OWN-SNAPSHOT.json","TERRITORY-CATALOG.json","atlas-genesis"]
pattern=re.compile("|".join(re.escape(t) for t in sorted(terms,key=len,reverse=True)))
suffixes=(".ts",".tsx",".js",".mjs",".cjs",".rs",".yml",".yaml")
prefixes=("packages/","apps/","modules/","script/","native/","tooling/",".github/workflows/")
cmd=["git","-C",str(root),"grep","-n","-I","-E","-e","|".join(re.escape(t) for t in terms),PIN,"--",*prefixes]
res=subprocess.run(cmd,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=False)
assert res.returncode in (0,1),res.returncode
hits={}
for raw in res.stdout.decode("utf-8","replace").splitlines():
    row=re.match(r"^"+PIN+r":(.+?):([0-9]+):(.*)$",raw)
    if not row: continue
    path,lineno,line=row.groups()
    if not path.endswith(suffixes) or any(x in path.split("/") for x in ("docs","fixtures","node_modules","dist","vendor","harness")): continue
    group="test" if re.search(r"(^|/)(test|tests|__tests__|e2e)(/|$)|\.(test|spec)\.[^.]+$",path) else "source"
    record=hits.setdefault(path,{"group":group,"blob":tree[path]["blob"],"hits":[]})
    record["hits"].append([int(lineno),sorted(set(pattern.findall(line)))])
totals=collections.Counter(x["group"] for x in hits.values())
termfiles={t:sorted(p for p,x in hits.items() if x["group"]=="source" and any(t in h[1] for h in x["hits"])) for t in terms}
root_assets={"snapshot":"OWN-SNAPSHOT.json" in tree,"catalog":"TERRITORY-CATALOG.json" in tree,"skills":[p for p in sorted(tree) if p.startswith(".orchestra/skills/own/") and p.endswith("/SKILL.md")],"native_store_files":sum(p.startswith(".atlas/") for p in tree)}
result={"status":"PASS_TRACKED_TOPOLOGY_NOT_INSTALLED_COVERAGE","pin":PIN,"tree":git("rev-parse",PIN+"^{tree}").decode().strip(),"tracked_entries":len(tree),"root_assets":root_assets,"main_workspace":main,"atlas_workspace":atlas,"snapshots":snapshots,"seats":seats,"reference_files":dict(sorted(totals.items())),"source_term_paths":termfiles,"call_sites":hits,"production_changed":False,"model_calls":0}
output.parent.mkdir(parents=True,exist_ok=True)
output.write_text(json.dumps(result,indent=2,sort_keys=True)+"\n",encoding="utf-8")
summary={k:result[k] for k in ("status","pin","tree","tracked_entries","root_assets","seats","reference_files")}
summary.update({"main_workspace_packages":len(main["packages"]),"atlas_workspace_packages":len(atlas["packages"]),"snapshot_count":len(snapshots),"snapshots":[{"path":s["path"],"scope":s["scope"],"catalog":s["catalog"],"skill_count":len(s["skills"]),"units":[{"id":u["id"],"declared":len(u["anchors"]),"matching":sum(a["match"] for a in u["anchors"]),"regular_under_unit":u["regular_tracked_under_unit"],"not_declared":u["not_declared_in_anchor_count"]} for u in s["units"]]} for s in snapshots],"source_term_counts":{t:len(p) for t,p in termfiles.items()}})
print("ATLAS_OWN_CENSUS="+json.dumps(summary,separators=(",",":")))
# Paths only, to identify the real host handoff and its test suite for follow-up.
for term in ("AtlasKnowledge","atlasContext","atlasKnowledge","atlas_context","MaestroAtlasToolV2","atlasResume","prepareWorkspaceOwn"):
    print("ATLAS_CALL_PATHS="+json.dumps({"term":term,"paths":termfiles[term]},separators=(",",":")))
