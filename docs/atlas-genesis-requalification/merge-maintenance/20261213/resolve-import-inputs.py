#!/usr/bin/env python3
"""Apply byte-identical Git relocations and collect remaining historical input material.
No admission, review creation, guard modification, or publication."""
import collections
import gzip
import hashlib
import io
import json
import pathlib
import re
import sys
import zipfile
from importlib.machinery import SourceFileLoader

base=pathlib.Path(__file__).parent
h=SourceFileLoader("custody",str(base/"recover-import-custody.py")).load_module()
SOURCE=h.SOURCE
OLD=h.OLD
RUNTIME=h.RUNTIME
DRAFT="bd276c813c33f1a837a5774f55d697ade46a4d641081df633b1280f8cecaa30a"
CUSTODY="1a30aa3656e49bb69b45168929cdda90fb3df19c7026c41644af28893e96ed5a"
LANES=["S1","S2","S3","S4","S5"]
def need(ok,msg):
    if not ok: raise RuntimeError(msg)
def sha(b): return hashlib.sha256(b).hexdigest()
def write(root,path,value):
    dst=root/path
    dst.parent.mkdir(parents=True,exist_ok=True)
    dst.write_text(json.dumps(value,sort_keys=True,indent=2,ensure_ascii=False)+"\n")
def bytes_write(root,path,b):
    need(h.safe(path),"unsafe output path")
    dst=root/path;dst.parent.mkdir(parents=True,exist_ok=True)
    if dst.exists(): need(dst.read_bytes()==b,"conflicting output bytes")
    else: dst.write_bytes(b)
def loadz(z,p):return json.loads(z.read(p))

def main():
    draft_path=pathlib.Path(sys.argv[1]); custody_path=pathlib.Path(sys.argv[2]); out=pathlib.Path(sys.argv[3])
    need(sha(draft_path.read_bytes())==DRAFT and sha(custody_path.read_bytes())==CUSTODY,"fixed input archive hashes")
    out.mkdir(parents=True,exist_ok=False)
    transport=out/"transports";transport.mkdir()
    operator=out/"operator-input-material";operator.mkdir()
    summarydir=out/"summary";summarydir.mkdir()
    objects=operator/"objects";objects.mkdir()
    with zipfile.ZipFile(draft_path) as d, zipfile.ZipFile(custody_path) as c:
        need(d.testzip() is None and c.testzip() is None,"archive CRC")
        need(len(d.namelist())==len(set(d.namelist())) and len(c.namelist())==len(set(c.namelist())),"archive names")
        refs=loadz(c,"reference-index.json")["rows"]
        missing=loadz(c,"missing-live-inputs.json")["rows"]
        keys=loadz(c,"unbound-historical-keys.json")["rows"]
        need(len(refs)==843 and all(r["object"] for r in refs) and len(missing)==70 and len(keys)==266,"input populations")
        packs={lane:loadz(d,lane+"/native-package.draft.json") for lane in LANES}
        orig={lane:loadz(d,lane+"/original-package.json") for lane in LANES}
        target=h.tree(SOURCE); old=h.tree(OLD); runtime=h.tree(RUNTIME)
        relocations={}
        other=[]
        runtime_pin=h.read(SOURCE,"apps/cli/script/genesis/runtime.json")
        bundle=h.read(SOURCE,"apps/cli/script/genesis/runtime.js.gz")
        rp=json.loads(runtime_pin)
        need(rp["revision"]==RUNTIME and sha(gzip.decompress(bundle))==rp["sha256"],"installed companion pin")
        for row in missing:
            key=row["key"]; path=key.split(":",1)[1]; change=row.get("git_diff") or {}
            if change.get("status")=="R100":
                dst=change["destination"]
                need(path in old and dst in target and old[path][2]==target[dst][2],"rename blob mismatch "+path)
                raw=h.read(SOURCE,dst); before=h.read(OLD,path)
                need(raw is not None and raw==before and h.blob(raw)==target[dst][2],"rename bytes")
                relocations[key]={"new_key":"file:"+dst,"path":dst,"git_blob":target[dst][2],"sha256":sha(raw),"bytes":len(raw)}
            else:
                proposal={"key":key,"state":row.get("state",row.get("status")),"git_diff":change,
                    "entries":row["entries"],"resolution":"REQUIRES_MATERIAL_DISPOSITION"}
                if change.get("status","").startswith("R"):
                    dst=change["destination"];raw=h.read(SOURCE,dst)
                    need(raw is not None and h.blob(raw)==target[dst][2],"changed rename bytes")
                    proposal["current_destination"]={"path":dst,"blob":target[dst][2],"sha256":sha(raw),"bytes":len(raw)}
                if proposal["state"]=="PINNED_RUNTIME_OR_HISTORICAL_PATH_NOT_LIVE":
                    need(path in runtime,"pinned runtime path")
                    raw=h.read(RUNTIME,path)
                    need(raw is not None and h.blob(raw)==runtime[path][2],"pinned runtime bytes")
                    digest=sha(raw);bytes_write(operator,"objects/"+digest,raw)
                    proposal["historical_runtime_source"]={"revision":RUNTIME,"path":path,"blob":runtime[path][2],"sha256":digest}
                    proposal["current_runtime_pin"]={"path":"apps/cli/script/genesis/runtime.json","sha256":sha(runtime_pin),
                        "bundle_sha256":rp["sha256"],"revision":rp["revision"]}
                    proposal["resolution"]="PINNED_RUNTIME_EVIDENCE_AVAILABLE_NOT_LIVE_KEY_REPLACEMENT"
                if key=="members:packages/jimmy-specialist":
                    a={p[len(path)+1:] for p in old if p.startswith(path+"/")}
                    b={p[len("modules/specialists/jimmy")+1:] for p in target if p.startswith("modules/specialists/jimmy/")}
                    proposal["successor_membership"]={"prefix":"modules/specialists/jimmy","old_count":len(a),"new_count":len(b),
                         "added":sorted(b-a),"removed":sorted(a-b)}
                other.append(proposal)
        need(len(relocations)==13 and len(other)==57,"relocation count")
        applied=[]; retained=[]
        for lane,pack in packs.items():
            for a in pack["artifacts"]:
                ident=lane+":"+a["key"]
                for oldkey,new in relocations.items():
                    if oldkey not in a["input_keys"]:continue
                    oldpath=oldkey[5:]; newpath=new["path"]
                    srefs=[r for r in a["source_refs"] if r["path"]==oldpath]
                    existing=[r for r in a["source_refs"] if r["path"]==newpath]
                    if any(r["sha256"]!=new["sha256"] or r["git_blob_sha"]!=new["git_blob"] for r in srefs+existing):
                        retained.append({"id":ident,"old_key":oldkey,"reason":"historical_pin_differs_from_rename_bytes"})
                        continue
                    # No removal of recipe/protocol/other historical references, and no change to body or graph.
                    a["input_keys"]=list(dict.fromkeys(new["new_key"] if k==oldkey else k for k in a["input_keys"]))
                    if srefs:
                        a["source_refs"]=[r for r in a["source_refs"] if r["path"]!=oldpath]
                        if not existing:
                            a["source_refs"].append({"commit":SOURCE,"path":newpath,"git_blob_sha":new["git_blob"],"sha256":new["sha256"]})
                    applied.append({"id":ident,"old_key":oldkey,"new_key":new["new_key"],"git_blob":new["git_blob"],"sha256":new["sha256"]})
            pack["known_limits"]+=["Byte-identical Git relocations have been applied only where exact original pins, if any, agree. The source-cut and binding authority remain pending; no current semantic approval inferred."]
            for a,b in zip(pack["artifacts"],orig[lane]["artifacts"]):
                need(a["key"]==b["key"] and a["build_dependencies"]==b["build_dependencies"] and a["navigation"]==b["navigation"],"graph changed")
                need(a["semantic_review_refs"]==b["semantic_review_refs"],"review refs changed")
            write(transport,lane+"/native-package.draft.json",pack)
            for a in pack["artifacts"]:
                p=lane+"/"+a["body"]["path"];raw=d.read(p)
                need(sha(raw)==a["body"]["sha256"] and len(raw)==a["body"]["byte_length"],"body digest")
                bytes_write(transport,p,raw)
        bytes_write(transport,"platform200-source-overlay.json",d.read("platform200-source-overlay.json"))
        resolved=sorted(set(relocations)-{x["old_key"] for x in retained})
        write(transport,"relocation-delta.json",{"source":SOURCE,"original_draft_sha256":DRAFT,"applied":applied,
            "fully_relocated_keys":resolved,"retained_occurrences":retained,"other_live_keys":other,
            "binding":"NOT_RUN","authority":"TRANSPORT_DRAFT_ONLY"})
        # Collect exact input material from the finite pinned lane lineage. It is not an historical native
        # input version unless an applicable full original input vector actually establishes it.
        bypath=collections.defaultdict(set)
        for r in refs:
            bypath[r["path"]].add(r["object"])
        candidates=collections.defaultdict(dict)
        wanted={row["key"][5:] for row in keys}
        for row in keys:
            path=row["key"][5:]; lanes=sorted(set(x.split(":",1)[0] for x in row["entries"]))
            for digest in sorted(bypath[path]):
                raw=c.read("objects/"+digest)
                need(sha(raw)==digest,"exact reference object")
                bytes_write(operator,"objects/"+digest,raw)
                candidates[path].setdefault(digest,[]).append({"kind":"existing_exact_reference_custody","sha256":digest})
            pins=list(dict.fromkeys([*(h.PINS[l] for l in lanes),h.PROTOCOL,OLD,RUNTIME,*h.PINS.values()]))
            for pin in pins:
                raw=h.read(pin,path)
                if raw is None:continue
                digest=sha(raw)
                need(len(raw)<=h.MAX,"oversize historical input")
                bytes_write(operator,"objects/"+digest,raw)
                candidates[path].setdefault(digest,[]).append({"kind":"pinned_git_path","commit":pin,"path":path,"git_blob":h.blob(raw)})
        archives=[]
        p=h.ROOT+"/s2/archives/native-final-preparation-and-source-root.zip";raw=h.read(h.PINS["S2"],p)
        if raw is not None:archives.append((raw,{"pin":h.PINS["S2"],"path":p,"sha256":sha(raw)}))
        for folder,status,pin in h.S5_ARCHIVES:archives.append(h.parts_archive(folder,status,pin))
        # Full path match only, including the explicit corpus/source prefixes. No basename matching.
        suffixes={x:x for x in wanted}
        for raw,origin in archives:
            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                for info in z.infolist():
                    if info.is_dir() or not h.safe(info.filename) or info.file_size>h.MAX:continue
                    name=info.filename
                    # Historical zip layouts sometimes include a root directory before the full repo path.
                    tail=name[name.find("modules/atlas/docs/design/genesis-chatgpt-results/"):] if "modules/atlas/docs/design/genesis-chatgpt-results/" in name else name
                    if tail not in suffixes:continue
                    b=z.read(info);digest=sha(b)
                    bytes_write(operator,"objects/"+digest,b)
                    candidates[tail].setdefault(digest,[]).append({"kind":"pinned_archive_exact_path",**origin,"member":name})
        found=[]
        for row in keys:
            path=row["key"][5:]
            choices=candidates[path]
            state="NO_BYTES_LOCATED" if not choices else "UNIQUE_BYTES_LOCATED" if len(choices)==1 else "MULTIPLE_BYTE_VERSIONS_LOCATED"
            found.append({"key":row["key"],"entries":row["entries"],"state":state,
                "candidates":[{"sha256":d,"bytes":(objects/d).stat().st_size,"locations":loc} for d,loc in sorted(choices.items())],
                "original_native_input_version":"NOT_ESTABLISHED"})
        write(operator,"historical-input-material.json",{"schema":"genesis.historical-input-material/v1","source":SOURCE,"rows":found})
        summary={"schema":"genesis.import-input-resolution/v1","source":SOURCE,"docs":190,
            "exact_relocation_keys":len(relocations),"fully_relocated_keys":len(resolved),"relocated_occurrences":len(applied),
            "retained_rename_occurrences":len(retained),"remaining_absent_live_keys":70-len(resolved),
            "historical_input_keys":len(found),"historical_input_material":dict(collections.Counter(r["state"] for r in found)),
            "newly_located_keys":sum(r["state"]!="NO_BYTES_LOCATED" and not oldrow["available_exact_reference_digests"] for r,oldrow in zip(found,keys)),
            "runtime_paths_with_pinned_evidence":sum("historical_runtime_source" in r for r in other),
            "historical_native_input_versions_established":0,
            "candidate_prepared":False,"binding":False,"publication":False,"new_votes":0,"product_tests_repeated":0}
        write(summarydir,"summary.json",summary)
        print(json.dumps(summary,sort_keys=True),flush=True)
if __name__=="__main__":main()
