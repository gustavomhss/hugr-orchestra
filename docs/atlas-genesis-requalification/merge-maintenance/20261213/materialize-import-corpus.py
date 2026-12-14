#!/usr/bin/env python3
"""Materialize the recovered 190-document corpus with the merged Git delta.
This is native import input material, not a prepared/admitted Atlas candidate."""
import collections
import hashlib
import json
import pathlib
import re
import subprocess
import sys
import zipfile

DELIVERY = "ea3e3d732a793d7fa0662f59844a4b0996c57851"
SOURCE = "6f21a77a5039e73900bd5bca8b802cd7351b5008"
ROOT = "modules/atlas/docs/genesis-maintenance/"
COUNTS = {"S1":69,"S2":13,"S3":11,"S4":15,"S5":82}
ARCHIVES = {
    "historical.zip": "942a8ffb940032cb2ba69b96d153b6784a3e521b9ef6ac1f78862ba656d2d904",
    "bridge.zip": "38574e63452eea0bdb474853f3336a42b3561b5af6db5a36d63981294ba91d8b",
}

def need(ok, message):
    if not ok:
        raise RuntimeError(message)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def git(*args):
    return subprocess.check_output(["git","--no-replace-objects",*args])

def safe(path):
    p = pathlib.PurePosixPath(path)
    need(bool(p.parts) and not p.is_absolute() and ".." not in p.parts and "\\" not in path, "unsafe path")
    return p

def put(out, path, raw):
    p = out / safe(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    with p.open("xb") as f:
        f.write(raw)

def save(out, path, obj):
    put(out, path, (json.dumps(obj, sort_keys=True, indent=2, ensure_ascii=False) + "\n").encode())

def member(z, path):
    safe(path)
    need(z.namelist().count(path) == 1, "ambiguous archive member "+path)
    info=z.getinfo(path)
    need(not info.is_dir() and info.file_size <= 16*1024*1024, "invalid archive member "+path)
    return z.read(info)

def main():
    source_dir = pathlib.Path(sys.argv[1])
    out = pathlib.Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=False)
    for n,d in ARCHIVES.items():
        need(sha((source_dir/n).read_bytes()) == d, "archive digest "+n)
    need(git("merge-base",SOURCE,DELIVERY).decode().strip()==SOURCE, "source cut not ancestor")
    paths=git("diff","--name-only","-z",SOURCE,DELIVERY).split(b"\0")
    paths=[p.decode() for p in paths if p]
    need(len(paths)==76 and all(p.startswith(ROOT) for p in paths), "non-documentary change or delivery scope mismatch")
    index_raw=git("show",DELIVERY+":"+ROOT+"index.json")
    index=json.loads(index_raw)
    need(index["source_revision"]==SOURCE and index["author_events"]==152 and index["native_activation"]=="NOT_PERFORMED", "index identity")
    current={d["id"]:d for d in index["documents"]}
    need(len(current)==len(index["documents"])==74, "Git index population")
    need(collections.Counter(d["disposition"] for d in current.values())=={"updated_body":70,"retained_body":3,"structured_overlay":1}, "Git dispositions")
    with zipfile.ZipFile(source_dir/"bridge.zip") as b:
        bridge=json.loads(member(b,"document-impact.json"))
    old=bridge["documents"]
    need(len(old)==190 and not bridge["missing_packages"], "historical graph population")
    with zipfile.ZipFile(source_dir/"historical.zip") as z:
        inv=json.loads(member(z,"review-inventory.json"))
        need(inv["collection_gate"]=="PASS" and inv["available_total"]==190 and not inv["problems"], "historical recovery gate")
        need({k:v["available"] for k,v in inv["lanes"].items()}==COUNTS, "lane population")
        originals={lane+":"+d["key"]:d for lane,v in inv["lanes"].items() for d in v["documents"]}
        need(len(originals)==190 and set(originals)==set(old) and set(current)<=set(old), "historical/current key join")
        records=[]
        overlays=[]
        for ident in sorted(originals):
            d=originals[ident]
            h=old[ident]
            raw=member(z,d["body"])
            need(d["material_kind"]=="PACKAGE_BODY" and len(raw)==d["bytes"] and sha(raw)==d["body_sha256"]==h["body_sha256"], "historical body identity "+ident)
            raw.decode("utf-8",errors="strict")
            c=current.get(ident)
            final=raw
            origin={"kind":"historical_package_body","artifact":16219673792,"member":d["body"]}
            disposition="historical_body_preserved"
            if c is not None:
                p=ROOT+str(safe(c["path"]))
                need(re.fullmatch(r"[0-9a-f]{40}",c["git_blob"]) is not None,"invalid Git blob "+ident)
                need(git("rev-parse",DELIVERY+":"+p).decode().strip()==c["git_blob"],"Git blob drift "+ident)
                selected=git("show",DELIVERY+":"+p)
                if c["disposition"]=="structured_overlay":
                    json.loads(selected)
                    overlay_path="overlays/platform200-source-overlay.json"
                    put(out,overlay_path,selected)
                    overlays.append({"id":ident,"path":overlay_path,"sha256":sha(selected),"bytes":len(selected),"git_path":p,"git_blob":c["git_blob"],"original_body_sha256":sha(raw),"disposition":"supplement_not_replacement"})
                else:
                    selected.decode("utf-8",errors="strict")
                    final=selected
                    origin={"kind":"git_maintenance_body","commit":DELIVERY,"path":p,"blob":c["git_blob"]}
                    disposition=c["disposition"]
            put(out,d["body"],final)
            records.append({"id":ident,"lane":d["lane"],"key":d["key"],"title":d["title"],"layer":d["layer"],
                "path":d["body"],"bytes":len(final),"sha256":sha(final),"historical_sha256":sha(raw),
                "body_changed_from_historical":final!=raw,"origin":origin,"disposition":disposition,
                "historical_build_dependencies":h["build_dependencies"],
                "historical_membership_selectors":h["membership_selectors"],
                "current_native_result":None,"current_native_inputs":None,"new_approval":"NOT_ISSUED"})
    need(len(records)==190 and len(overlays)==1,"corpus population")
    need(collections.Counter(r["lane"] for r in records)==COUNTS,"corpus lanes")
    need(collections.Counter(r["disposition"] for r in records)=={"updated_body":70,"retained_body":3,"historical_body_preserved":117},"body disposition population")
    put(out,"source-index.json",index_raw)
    save(out,"corpus.json",{"schema":"genesis.git-maintained-import-material/v1","delivery":DELIVERY,"source_revision":SOURCE,
         "historical_generation":index["historical_generation"],"archive_digests":ARCHIVES,
         "original_package_receipts":bridge["package_receipts"],"documents":records,"overlays":overlays,
         "limits":["Historical graph and approval provenance are not current candidate identity.",
                   "The structured overlay is not substituted for the historical manifest body.",
                   "This artifact is input for native transport authoring; it is not a genesis-native-package/v1 or publication approval."],
         "native_prepared":False,"native_binding":False,"publication":False,"activation":False})
    manifest=[]
    for p in sorted(out.rglob("*")):
        if p.is_file():
            raw=p.read_bytes()
            manifest.append({"path":p.relative_to(out).as_posix(),"bytes":len(raw),"sha256":sha(raw)})
    save(out,"manifest.json",{"schema":"genesis.import-material-manifest/v1","files":manifest})
    summary={"schema":"genesis.git-maintained-import-material-summary/v1","source_revision":SOURCE,"delivery":DELIVERY,
         "documents":190,"lanes":COUNTS,"updated_bodies":70,"retained_bodies":3,"historical_bodies_preserved":117,
         "bodies_different_from_historical":sum(r["body_changed_from_historical"] for r in records),
         "body_bytes":sum(r["bytes"] for r in records),"overlays":1,"author_events":152,"manifest_entries":len(manifest),
         "manifest_sha256":sha((out/"manifest.json").read_bytes()),"product_tests_repeated":0,
         "provider_calls":0,"native_prepared":False,"native_binding":False,"activation":False}
    save(out,"summary.json",summary)
    print(json.dumps(summary,sort_keys=True),flush=True)

if __name__=="__main__":
    main()
