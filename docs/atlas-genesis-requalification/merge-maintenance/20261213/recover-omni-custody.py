#!/usr/bin/env python3
"""Recover only the 44 outstanding Omni references from the original Git lineage."""
import collections
import hashlib
import json
import pathlib
import re
import subprocess
import sys
import zipfile

ARCHIVE_SHA = "93f038115b41cf0ccd57c6c328134e65849cb15ea3950af2e3deacd98d52d00b"
SOURCE = "6f21a77a5039e73900bd5bca8b802cd7351b5008"
PREFIX = "modules/atlas/docs/design/genesis-chatgpt-results/20261113-external-omni-393/"
PINS = [
    "bdfebdb9fe6b5f2a921aef207cebe33b65cd6d20",
    "4dfbd1f9226effb0f95f4252135d6836a644ad61",
    "c9c14b41802348022d9c39cd4ab9a377fa8dfc5a",
    "436edb688f18923f160a09939869652f9ee3f286",
    "b3fe7f8e46791ed7cbcd841e2bf3ae99b7c4b62d",
    "a0b79b78bb573d232e37143ab6d64319321c4a4b",
    "9ad9f016d7d0817e62c99196874db943574f92ea",
    "343d056ffef7f4a0052da8e2e55559c95169f462",
]
def need(ok, msg):
    if not ok:
        raise RuntimeError(msg)
def sha(raw): return hashlib.sha256(raw).hexdigest()
def git(*args):
    return subprocess.check_output(["git","--no-replace-objects",*args])
def read(commit,path):
    p=subprocess.run(["git","--no-replace-objects","show",commit+":"+path],capture_output=True)
    return p.stdout if p.returncode==0 else None
def write(root,p,obj):
    (root/p).write_text(json.dumps(obj,indent=2,sort_keys=True,ensure_ascii=False)+"\n")
def safe(path):
    p=pathlib.PurePosixPath(path)
    return bool(p.parts) and not p.is_absolute() and ".." not in p.parts and "\\" not in path
def main():
    archive=pathlib.Path(sys.argv[1]); out=pathlib.Path(sys.argv[2])
    need(sha(archive.read_bytes())==ARCHIVE_SHA,"previous custody digest")
    for pin in PINS:git("cat-file","-e",pin+"^{commit}")
    out.mkdir(parents=True,exist_ok=False)
    private=out/"operator"; private.mkdir()
    objects=private/"objects"; objects.mkdir()
    summary_dir=out/"summary"; summary_dir.mkdir()
    with zipfile.ZipFile(archive) as z:
        need(z.testzip() is None and len(z.namelist())==len(set(z.namelist())),"custody archive integrity")
        index=json.loads(z.read("reference-index.json"))
        rows=index["rows"]
        missing=[r for r in rows if r["state"]=="UNRECOVERED"]
        need(len(rows)==843 and len(missing)==44,"reference count")
        need(all(r["path"].startswith(PREFIX) and r["commit"] is None and safe(r["path"]) for r in missing),"bounded Omni scope")
        for name in z.namelist():
            if name.startswith("objects/"):
                digest=name.removeprefix("objects/")
                need(re.fullmatch("[0-9a-f]{64}",digest) is not None,"object name")
                raw=z.read(name); need(sha(raw)==digest,"previous object digest")
                (objects/digest).write_bytes(raw)
        for name in ("missing-live-inputs.json","unbound-historical-keys.json"):
            (private/name).write_bytes(z.read(name))
    recovered=[]; pending=[]; examined=0; historical_log_paths=0
    for row in missing:
        path=row["path"]; digest=row["sha256"]
        match=None; visited=set()
        def find(pins):
            nonlocal examined
            for pin in pins:
                if pin in visited:continue
                visited.add(pin)
                data=read(pin,path)
                examined+=1
                if data is not None and sha(data)==digest:
                    return pin,data
            return None
        match=find(PINS)
        if match is None:
            historical_log_paths+=1
            history=git("log","--full-history","--format=%H",*PINS,"--",path).decode().splitlines()
            match=find(history)
        if match is None:
            pending.append({"path":path,"sha256":digest,"examined_commits":len(visited)})
            continue
        pin,raw=match
        oid=git("rev-parse",pin+":"+path).decode().strip()
        need(hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()==oid,"Git blob identity")
        dest=objects/digest
        if dest.exists():need(sha(dest.read_bytes())==digest,"existing object")
        else:dest.write_bytes(raw)
        locator={"kind":"digest_matched_original_omni_git_path","commit":pin,"path":path,"git_blob":oid,"bytes":len(raw)}
        row["state"]="PAYLOAD_DIGEST_VERIFIED"
        row["object"]=digest
        row["locations"].append(locator)
        recovered.append({"sha256":digest,**locator})
    for row in rows:
        if row["object"] is not None:
            need(sha((objects/row["object"]).read_bytes())==row["sha256"],"recovered reference integrity")
    write(private,"reference-index.json",index)
    write(private,"omni-recovery.json",{"schema":"genesis.omni-targeted-reference-recovery/v1","original_archive_sha256":ARCHIVE_SHA,
        "branch_pins":PINS,"recovered":recovered,"pending":pending,"new_approvals":0})
    bypath=collections.defaultdict(set)
    for row in rows:
        if row["object"]:bypath[row["path"]].add(row["object"])
    keydoc=json.loads((private/"unbound-historical-keys.json").read_text())
    for row in keydoc["rows"]:
        path=row["key"].removeprefix("file:")
        row["available_exact_reference_digests"]=sorted(bypath.get(path,set()))
    write(private,"unbound-historical-keys.json",keydoc)
    summary={"schema":"genesis.omni-custody-recovery-summary/v1","source_revision":SOURCE,
        "prior_missing":44,"newly_recovered":len(recovered),"remaining_missing":len(pending),
        "total_reference_count":len(rows),"reference_states":dict(collections.Counter(r["state"] for r in rows)),
        "recovered_reference_count":sum(r["object"] is not None for r in rows),
        "distinct_objects":len(list(objects.iterdir())),"git_path_reads":examined,"historical_log_paths":historical_log_paths,
        "unbound_historical_keys":len(keydoc["rows"]),
        "unbound_keys_with_reference_bytes":sum(bool(r["available_exact_reference_digests"]) for r in keydoc["rows"]),
        "absent_live_keys":70,"candidate_prepared":False,"binding":False,"activation":False,
        "new_votes":0,"product_tests_repeated":0}
    write(summary_dir,"summary.json",summary)
    print(json.dumps(summary,sort_keys=True),flush=True)
if __name__=="__main__":main()
