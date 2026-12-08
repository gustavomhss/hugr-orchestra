#!/usr/bin/env python3
"""Bounded review corpus collection. No historical CAS identity reconstruction."""
from __future__ import annotations
import base64, hashlib, io, json, pathlib, re, subprocess, sys, zipfile
from collections import Counter

ROOT = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh"
DEV = "40f57470e8e11c831d47afe42ebfbfceb477e501"
PINS = {
    "S1": "6ebae221780d84218c9c3490207b31d4d4d9c745",
    "S2": "d8420d53b4ad568b5e129ef47915fdef433fd3c5",
    "S3": "d854b8dbbe0ec90b1a323e8c88bc808fda19cbfb",
    "S4": "1ac89da7b1c30ca4c36f803c0ea8bc65011aa9db",
    "S5": "b9a94e462fe89d312be6c0a60cb444e922ae9745",
}
COUNTS = {"S1":69,"S2":13,"S3":11,"S4":15,"S5":82}
OUT = pathlib.Path(sys.argv[1])
OUT.mkdir(parents=True, exist_ok=True)
def sha(raw): return hashlib.sha256(raw).hexdigest()
def read(ref, path):
    p = subprocess.run(["git","show",f"{ref}:{path}"],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    return p.stdout if p.returncode == 0 else None
def required(ref,path):
    raw=read(ref,path)
    if raw is None: raise RuntimeError(f"missing pinned source {ref}:{path}")
    return raw
def load(ref,path): return json.loads(required(ref,path))
def save(path,value): path.write_text(json.dumps(value,indent=2,ensure_ascii=False,sort_keys=True)+"\n",encoding="utf8")
def valid_path(path):
    p=pathlib.PurePosixPath(path)
    return bool(path) and not p.is_absolute() and ".." not in p.parts and "\\" not in path
vectors=load(DEV,ROOT+"/integration/delta-20261129/native-binding-vectors.json")
expected={lane:{e["key"]:e["result"] for e in next(r for r in vectors["candidates"] if r["id"]==lane+"-base")["entries"]} for lane in ("S2","S4","S5")}
records={lane:{} for lane in COUNTS}
problems=[]
s5_archives=[]
archive_bodies={}
archive_inventory=[]
def current_refs(refs):
    result=[]
    for r in refs:
        if not isinstance(r,dict) or not isinstance(r.get("path"),str): continue
        path=r["path"]
        if not valid_path(path): continue
        actual=read(DEV,path)
        declared=r.get("sha256")
        result.append({"path":path,"historical_sha256":declared,"current_sha256":sha(actual) if actual is not None else None,"status":"MISSING" if actual is None else "UNCHANGED" if declared and sha(actual)==declared else "CHANGED_OR_UNBOUND"})
    return result
def add(lane, spec, raw, provenance, kind="PACKAGE_BODY"):
    key=spec["key"]
    if lane in expected and key not in expected[lane]: return
    if not raw or len(raw)>8*1024*1024: return
    try: raw.decode("utf8",errors="strict")
    except UnicodeDecodeError: return
    body=spec.get("body",{})
    if kind=="PACKAGE_BODY" and (body.get("sha256")!=sha(raw) or body.get("byte_length")!=len(raw)): return
    old=records[lane].get(key)
    if old:
        if old["body_sha256"]!=sha(raw):
            problems.append({"lane":lane,"key":key,"reason":"different candidate body versions","kept":old["provenance"],"alternate":provenance})
        return
    dest=OUT/"bodies"/lane
    dest.mkdir(parents=True,exist_ok=True)
    filename=re.sub(r"[^A-Za-z0-9_.-]","_",key)+"-"+sha(key.encode())[:12]+".md"
    (dest/filename).write_bytes(raw)
    refs=current_refs(spec.get("source_refs",[]))
    records[lane][key]={"key":key,"lane":lane,"title":spec.get("title",key),"layer":spec.get("layer"),"body":str(pathlib.PurePosixPath("bodies",lane,filename)),"body_sha256":sha(raw),"bytes":len(raw),"provenance":provenance,"material_kind":kind,"historical_result":expected.get(lane,{}).get(key),"source_refs":refs,"status":"PENDING_FRESH_REVIEW"}
def package(lane,path,raw,reader,provenance):
    try: p=json.loads(raw)
    except (ValueError,TypeError): return
    if not isinstance(p,dict) or p.get("schema")!="genesis-native-package/v1" or not isinstance(p.get("artifacts"),list): return
    if lane not in expected and len(p["artifacts"])!=COUNTS[lane]: return
    parent=str(pathlib.PurePosixPath(path).parent)
    for spec in p["artifacts"]:
        body=spec.get("body",{})
        rel=body.get("path")
        if not isinstance(rel,str) or not valid_path(rel): continue
        rawbody=reader(str(pathlib.PurePosixPath(parent,rel)))
        if rawbody is not None and sha(rawbody)==body.get("sha256"):
            add(lane,spec,rawbody,provenance+"#"+rel)
        elif lane=="S5" and body.get("sha256") in archive_bodies:
            rawbody, origin=archive_bodies[body["sha256"]]
            add(lane,spec,rawbody,provenance+"#"+rel+"; body="+origin)
def archive(lane, raw, provenance):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names={x.filename for x in z.infolist() if not x.is_dir() and valid_path(x.filename) and x.file_size<=8*1024*1024}
        def reader(path): return z.read(path) if path in names else None
        for name in sorted(names):
            if not name.endswith(".json") or "native-package" not in pathlib.PurePosixPath(name).name: continue
            package(lane,name,z.read(name),reader,provenance+"!"+name)
        # A successful complete native read supplies body text, but it is still only a fresh-review candidate.
        for name in sorted(names):
            if not name.endswith(".stdout.json"): continue
            try: d=json.loads(z.read(name))
            except (ValueError,TypeError): continue
            if not isinstance(d,dict) or d.get("kind")!="ready" or not isinstance(d.get("body"),str) or not isinstance(d.get("key"),str): continue
            if d.get("result")!=expected.get(lane,{}).get(d["key"]): continue
            add(lane,d,d["body"].encode("utf8"),provenance+"!"+name,"HISTORICAL_READBACK_BODY_PENDING_REVIEW")
def parts_archive(lane,ref,folder,status):
    meta=load(ref,folder+"/"+status)["archive"]
    chunks=[]
    for part in meta["parts"]:
        name=part.get("file",part.get("name"))
        enc=required(ref,folder+"/"+name)
        if part.get("encoded_sha256") and sha(enc)!=part["encoded_sha256"]: raise RuntimeError("encoded part mismatch "+name)
        row=json.loads(enc)
        raw=base64.b64decode(row["data"],validate=True)
        if len(raw)!=row["bytes"] or sha(raw)!=row["sha256"]: raise RuntimeError("part mismatch "+name)
        chunks.append(raw)
    raw=b"".join(chunks)
    if sha(raw)!=meta["sha256"] or len(raw)!=meta["bytes"]: raise RuntimeError("archive mismatch "+folder)
    if lane=="S5":
        s5_archives.append((raw,ref+":"+folder))
    else:
        archive(lane,raw,ref+":"+folder)
# Finite known source set, no Git history search.
sources={
    "S1":ROOT+"/s1/native-package-final-o7.json",
    "S2":ROOT+"/s2/native-package.json",
    "S3":ROOT+"/s3/resume-20261128/selected-v5r2-proposal/native-package.v5r2-reviewed.json",
    "S4":ROOT+"/s4/native-package.json",
}
for lane,path in sources.items():
    try: package(lane,path,required(PINS[lane],path),lambda p,ref=PINS[lane]:read(ref,p),PINS[lane]+":"+path)
    except Exception as e: problems.append({"lane":lane,"source":path,"error":str(e)})
try: archive("S2",required(PINS["S2"],ROOT+"/s2/archives/native-final-preparation-and-source-root.zip"),PINS["S2"]+":S2 source archive")
except Exception as e: problems.append({"lane":"S2","error":str(e)})
for folder, status, ref in [
    ("s5-atlas-validation-20261129","status.json",PINS["S5"]),
    ("requalification-delta-20261128","status.json","e672b857497582b1317efa6ee92141144b886ee1"),
    ("requalification-20261128","status.json","072c86ba0f265729d7b17acd430872b40b25c8e7"),
    ("closure-20261128","closure.json",PINS["S5"]),
]:
    try: parts_archive("S5",ref,ROOT+"/s5/resume-20261128/"+folder,status)
    except Exception as e: problems.append({"lane":"S5","source":folder,"error":str(e)})
# Resolve document bodies across the four named, verified ZIPs. No CAS reconstruction:
# the native package's declared body digest and byte count bind the recovered bytes.
for raw, origin in s5_archives:
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        for item in z.infolist():
            if item.is_dir() or not valid_path(item.filename) or item.file_size>8*1024*1024: continue
            content=z.read(item)
            archive_bodies.setdefault(sha(content),(content,origin+"!"+item.filename))
        archive_inventory.append({"archive":origin,"files":len(z.infolist())})
for raw, origin in s5_archives:
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names={item.filename for item in z.infolist() if not item.is_dir() and valid_path(item.filename) and item.file_size<=8*1024*1024}
        for name in sorted(names):
            if not name.endswith(".json"): continue
            content=z.read(name)
            # Read only explicitly supplied package documents; names can be native-final-*.
            try: value=json.loads(content)
            except (ValueError,TypeError): continue
            if not isinstance(value,dict) or value.get("schema")!="genesis-native-package/v1": continue
            archive_inventory.append({"archive":origin,"package":name,"artifacts":len(value.get("artifacts",[]))})
            package("S5",name,content,lambda path:z.read(path) if path in names else read(PINS["S5"],path.removeprefix("corpus/")),origin+"!"+name)
    archive("S5",raw,origin)
# Known source-tier catalog supplies individually SHA-bound body files, not inherited runtime approvals.
catalog=load(PINS["S5"],ROOT+"/s5/resume-20261128/transport-reuse-catalog.json")
platform=catalog.get("platform",{}).get("verified_documentary_units",[])
for unit in platform:
    source=unit.get("body",{})
    key="platform200:"+unit["id"].lower()
    raw=read(source["commit"],source["path"])
    if raw and sha(raw)==source.get("sha256") and len(raw)==unit.get("byte_length"):
        add("S5",{"key":key,"title":key,"layer":unit.get("layer"),"body":{"sha256":sha(raw),"byte_length":len(raw)}},raw,source["commit"]+":"+source["path"])
cli=catalog["cli"]["body"]
raw=read(cli["commit"],cli["path"])
if raw and sha(raw)==cli["sha256"]:
    add("S5",{"key":"s5.cli.source-l1.adopted","layer":1,"body":{"sha256":sha(raw),"byte_length":len(raw)}},raw,cli["commit"]+":"+cli["path"])
report={"schema":"genesis-requalification-material/v1","status":"PENDING_FRESH_REVIEW","source_revision":DEV,"pins":PINS,"expected_total":190,"available_total":sum(len(v) for v in records.values()),"lanes":{},"problems":problems,"archive_inventory":archive_inventory,"published":False,"activated":False}
for lane,rows in records.items():
    report["lanes"][lane]={"expected":COUNTS[lane],"available":len(rows),"missing_keys":sorted(set(expected.get(lane,{}))-set(rows)) if lane in expected else None,"documents":list(rows.values())}
# Coverage and reference comparison are mechanical gates, not semantic approval.
review_dir=OUT/"review-packets"
review_dir.mkdir(exist_ok=True)
all_docs=[document for row in report["lanes"].values() for document in row["documents"]]
for document in all_docs:
    raw=(OUT/document["body"]).read_bytes()
    if sha(raw)!=document["body_sha256"] or len(raw)!=document["bytes"]:
        raise RuntimeError("collected body integrity failure: "+document["key"])
    if document["material_kind"]!="PACKAGE_BODY":
        raise RuntimeError("non-package body cannot satisfy complete corpus recovery: "+document["key"])
    document["source_reference_summary"]=dict(Counter(ref["status"] for ref in document["source_refs"]))
    document["review_priority"]="RECHECK_CHANGED_REFERENCES" if not document["source_refs"] or any(ref["status"]!="UNCHANGED" for ref in document["source_refs"]) else "RECHECK_UNCHANGED_REFERENCES"
    document["required_reviews"]=["J1","J2"]
    document["new_approvals"]=[]
report["reference_summary"]=dict(Counter(ref["status"] for document in all_docs for ref in document["source_refs"]))
report["review_priorities"]=dict(Counter(document["review_priority"] for document in all_docs))
report["distinct_reference_paths"]=len({ref["path"] for document in all_docs for ref in document["source_refs"]})
report["body_bytes"]=sum(document["bytes"] for document in all_docs)
complete=report["available_total"]==190 and not problems and all(row["available"]==row["expected"] and not row["missing_keys"] for row in report["lanes"].values())
report["collection_gate"]="PASS" if complete else "FAIL"
for lane,row in report["lanes"].items():
    save(review_dir/(lane+".json"),{
        "schema":"genesis-fresh-review-packet/v1","lane":lane,"source_revision":DEV,
        "expected_documents":row["expected"],"status":"PENDING_FRESH_REVIEW",
        "instructions":"Verify each original body against current source at source_revision. Review changed and missing references first. Do not infer new approval from historical body provenance or matching reference digests. Return independently signed per-document decisions for J1/J2; no publication is authorized by this packet.",
        "documents":row["documents"],
    })
save(OUT/"review-inventory.json",report)
print(json.dumps({"collection_gate":report["collection_gate"],"body_bytes":report["body_bytes"],"distinct_reference_paths":report["distinct_reference_paths"],"reference_summary":report["reference_summary"],"review_priorities":report["review_priorities"],"approved":0,"published":False},ensure_ascii=False))
if not complete:
    raise RuntimeError("incomplete or conflicting review corpus")
print(json.dumps({"expected":190,"available":report["available_total"],"lanes":{k:{x:v[x] for x in ("expected","available")} for k,v in report["lanes"].items()},"errors":problems[:20],"archive_inventory":archive_inventory},ensure_ascii=False))
