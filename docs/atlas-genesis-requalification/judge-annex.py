#!/usr/bin/env python3
"""Collect exact historical judge receipts only, for the mechanically verified Omni delta cut."""
import base64, collections, hashlib, io, json, pathlib, re, subprocess, sys, zipfile

BASE="96f273df8a5896e6aef0343b60d5a424ba5e2f66"
ROOT="modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s5/resume-20261128"
PINS={
    "requalification-20261128":"072c86ba0f265729d7b17acd430872b40b25c8e7",
    "requalification-delta-20261128":"e672b857497582b1317efa6ee92141144b886ee1",
    "s5-atlas-validation-20261129":"b9a94e462fe89d312be6c0a60cb444e922ae9745",
}
def sha(raw): return hashlib.sha256(raw).hexdigest()
def read(pin,path): return subprocess.check_output(["git","--no-replace-objects","show",f"{pin}:{path}"])
def save(path,obj): path.write_text(json.dumps(obj,indent=2,ensure_ascii=False,sort_keys=True)+"\n",encoding="utf-8")
def safe(path):
    return isinstance(path,str) and bool(path) and not path.startswith("/") and "\\" not in path and all(x not in ("",".","..") for x in path.split("/"))
def exact(path,digest):
    raw=path.read_bytes()
    if sha(raw)!=digest: raise RuntimeError("artifact file digest mismatch: "+str(path))
    return json.loads(raw)

def main(input_dir,out):
    candidates=exact(input_dir/"record-candidates.json","07b350ca571495057b20f6d67d5ef4e26283f9748f7bd739ab9dc59fce3a6de4")
    custody=exact(input_dir/"custody-delta.json","0fc501021810b72487b037e8b0d2cd25049d7b53bc76d82612cd559859fbcc57")
    if candidates["baseline"]!=BASE or custody["baseline"]!=BASE: raise RuntimeError("baseline mismatch")
    keys={c["key"] for c in candidates["candidates"]}
    refs=[r for r in custody["receipt_refs"] if r["lane"]=="S5" and r["key"] in keys]
    if len(keys)!=32 or len(candidates["candidates"])!=124 or len(refs)!=78 or sum(r["bytes_verified"] for r in refs)!=60: raise RuntimeError("unexpected queue")
    out.mkdir(parents=True,exist_ok=True)
    (out/"receipts").mkdir(exist_ok=True)
    archives={}
    archive_receipts=[]
    def open_archive(pin,folder):
        cache=(pin,folder)
        if cache in archives: return archives[cache]
        if not folder.startswith(ROOT+"/"): raise RuntimeError("unexpected archive root")
        name=folder.removeprefix(ROOT+"/")
        if PINS.get(name)!=pin: raise RuntimeError("unapproved archive pin")
        meta=json.loads(read(pin,folder+"/status.json"))["archive"]
        chunks=[]
        for part in meta["parts"]:
            name=part.get("file",part.get("name"))
            if not safe(name) or "/" in name: raise RuntimeError("invalid part name")
            raw=read(pin,folder+"/"+name)
            if part.get("encoded_sha256") and sha(raw)!=part["encoded_sha256"]: raise RuntimeError("encoded part mismatch")
            row=json.loads(raw)
            data=base64.b64decode(row["data"],validate=True)
            if sha(data)!=row["sha256"] or len(data)!=row["bytes"]: raise RuntimeError("decoded part mismatch")
            if part.get("decoded_sha256") and sha(data)!=part["decoded_sha256"]: raise RuntimeError("status part digest mismatch")
            if part.get("decoded_bytes") is not None and len(data)!=part["decoded_bytes"]: raise RuntimeError("status part length mismatch")
            chunks.append(data)
        raw=b"".join(chunks)
        if sha(raw)!=meta["sha256"] or len(raw)!=meta["bytes"]: raise RuntimeError("archive digest mismatch")
        z=zipfile.ZipFile(io.BytesIO(raw))
        archives[cache]=z
        archive_receipts.append({"pin":pin,"folder":folder,"sha256":sha(raw),"bytes":len(raw)})
        return z
    result=[]
    for r in refs:
        if not r["bytes_verified"]:
            result.append({**r,"state":"HOLD_HISTORICAL_RECEIPT_UNAVAILABLE","file":None})
            continue
        origin=r["origin"]
        if not isinstance(origin,str) or origin.count("!")!=1: raise RuntimeError("unexpected verified origin")
        archive,member=origin.split("!",1)
        pin,folder=archive.split(":",1)
        if not re.fullmatch(r"[a-f0-9]{40}",pin) or not safe(folder) or not safe(member): raise RuntimeError("invalid origin")
        z=open_archive(pin,folder)
        info=z.getinfo(member)
        if info.is_dir() or info.file_size>8*1024*1024: raise RuntimeError("unexpected receipt member")
        raw=z.read(info)
        if sha(raw)!=r["sha256"]: raise RuntimeError("receipt SHA mismatch")
        dest=out/"receipts"/(r["sha256"]+".receipt")
        dest.write_bytes(raw)
        result.append({**r,"state":"EXACT_HISTORICAL_RECEIPT_BYTES_ATTACHED","file":str(dest.relative_to(out)),"bytes":len(raw)})
    verified=sum(r["state"]=="EXACT_HISTORICAL_RECEIPT_BYTES_ATTACHED" for r in result)
    if verified!=60 or len(list((out/"receipts").iterdir()))!=60: raise RuntimeError("incomplete distinct receipt annex")
    missing_docs={r["key"] for r in result if r["state"]!="EXACT_HISTORICAL_RECEIPT_BYTES_ATTACHED"}
    if len(missing_docs)!=9: raise RuntimeError("unexpected held population")
    manifest={"schema":"genesis-omni-historical-judge-annex/v1","baseline":BASE,"source_run":48210321914,"source_artifact":16240166539,
              "archives":archive_receipts,"receipts":result,"counts":{"verified_receipt_bytes":verified,"missing_receipt_refs":len(result)-verified,
              "documents":len(keys),"documents_with_missing_receipt":len(missing_docs),"delta_records_with_missing_receipt":sum(c["key"] in missing_docs for c in candidates["candidates"])},
              "limits":["Exact raw historical receipts, not newly issued opinions or inferred reviewer scope.","Read and interpret original decisions before reuse.","No model call, runtime binding, publication or activation performed."],
              "admission":"NOT_AUTHORIZED"}
    save(out/"manifest.json",manifest)
    print(json.dumps(manifest["counts"]))
if __name__=="__main__": main(*map(pathlib.Path,sys.argv[1:]))
