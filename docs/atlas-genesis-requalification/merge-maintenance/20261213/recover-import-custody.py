#!/usr/bin/env python3
"""Recover exact original transport reference bytes into isolated custody, and classify absent live keys.
No candidate, vote, publication, or change to a source checkout is created."""
import base64, collections, hashlib, io, json, pathlib, re, subprocess, sys, zipfile

DRAFT_SHA="bd276c813c33f1a837a5774f55d697ade46a4d641081df633b1280f8cecaa30a"
SOURCE="6f21a77a5039e73900bd5bca8b802cd7351b5008"
OLD="1cde2ff7a71bcf7aecb5d030917b577165135d38"
RUNTIME="34da8aa2aa2685324894aa3f8c52cfcf6d525b12"
PROTOCOL="ee2521a5b966bd505cc95bd1c733e09e12f33531"
ROOT="modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh"
PINS={"S1":"6ebae221780d84218c9c3490207b31d4d4d9c745",
      "S2":"d8420d53b4ad568b5e129ef47915fdef433fd3c5",
      "S3":"d854b8dbbe0ec90b1a323e8c88bc808fda19cbfb",
      "S4":"1ac89da7b1c30ca4c36f803c0ea8bc65011aa9db",
      "S5":"b9a94e462fe89d312be6c0a60cb444e922ae9745"}
S5_ARCHIVES=[
 ("s5-atlas-validation-20261129","status.json",PINS["S5"]),
 ("requalification-delta-20261128","status.json","e672b857497582b1317efa6ee92141144b886ee1"),
 ("requalification-20261128","status.json","072c86ba0f265729d7b17acd430872b40b25c8e7"),
 ("closure-20261128","closure.json",PINS["S5"])]
MAX=64*1024*1024
def need(ok,label):
    if not ok: raise RuntimeError(label)
def sha(b): return hashlib.sha256(b).hexdigest()
def blob(b): return hashlib.sha1(b"blob "+str(len(b)).encode()+b"\0"+b).hexdigest()
def git(*args): return subprocess.check_output(["git","--no-replace-objects",*args])
def read(pin,path):
    x=subprocess.run(["git","--no-replace-objects","show",pin+":"+path],capture_output=True)
    return x.stdout if x.returncode==0 else None
def safe(p):
    a=pathlib.PurePosixPath(p)
    return bool(a.parts) and not a.is_absolute() and ".." not in a.parts and "\\" not in p
def save(root,p,x):
    (root/p).write_text(json.dumps(x,sort_keys=True,indent=2,ensure_ascii=False)+"\n")
def tree(pin):
    rows={}
    for row in git("ls-tree","-rz",pin).split(b"\0"):
        if row:
            meta,path=row.split(b"\t",1)
            mode,kind,oid=meta.decode().split()
            rows[path.decode()]=(mode,kind,oid)
    return rows

def parts_archive(folder,status,pin):
    prefix=ROOT+"/s5/resume-20261128/"+folder
    meta=json.loads(read(pin,prefix+"/"+status))["archive"]
    chunks=[]
    for part in meta["parts"]:
        name=part.get("file",part.get("name"))
        need(pathlib.PurePosixPath(name).name==name,"unsafe part")
        enc=read(pin,prefix+"/"+name)
        if part.get("encoded_sha256"): need(sha(enc)==part["encoded_sha256"],"archive part encoding")
        v=json.loads(enc); raw=base64.b64decode(v["data"],validate=True)
        need(len(raw)==v["bytes"] and sha(raw)==v["sha256"],"archive part")
        chunks.append(raw)
    raw=b"".join(chunks)
    need(len(raw)==meta["bytes"] and sha(raw)==meta["sha256"],"archive digest")
    return raw,{"pin":pin,"path":prefix,"sha256":sha(raw)}

def main():
    src=pathlib.Path(sys.argv[1]); root=pathlib.Path(sys.argv[2])
    need(sha(src.read_bytes())==DRAFT_SHA,"draft archive identity")
    root.mkdir(parents=True,exist_ok=False)
    private=root/"operator-custody"; private.mkdir()
    objects=private/"objects"; objects.mkdir()
    public=root/"summary"; public.mkdir()
    refs={}; historical_keys=collections.defaultdict(set); absent=collections.defaultdict(list)
    def ref_add(ref,lane,role,ident=None):
        path=ref.get("path",ref.get("payload_path")); digest=ref.get("sha256"); pin=ref.get("commit")
        need(isinstance(path,str) and safe(path) and re.fullmatch("[0-9a-f]{64}",digest or ""), "invalid reference")
        need(pin is None or re.fullmatch("[0-9a-f]{40}",pin),"invalid pin")
        k=(path,digest,pin)
        row=refs.setdefault(k,{"path":path,"sha256":digest,"commit":pin,"lanes":set(),"roles":set(),"entries":set(),"git_blobs":set()})
        row["lanes"].add(lane); row["roles"].add(role)
        if ident:row["entries"].add(ident)
        if ref.get("git_blob_sha"):row["git_blobs"].add(ref["git_blob_sha"])
    with zipfile.ZipFile(src) as z:
        need(z.testzip() is None,"draft archive CRC")
        for lane in PINS:
            stage=json.loads(z.read(lane+"/staging.json"))
            old=json.loads(z.read(lane+"/original-package.json"))
            ref_add(old["protocol_ref"],lane,"protocol")
            ref_add(old["contract"]["oracle_ref"],lane,"oracle")
            for e in stage["entries"]:
                for row in e["historical_reference_requirements"]:
                    if "reference" in row:ref_add(row["reference"],lane,"historical_reference",e["id"])
                    else:historical_keys[row["key"]].add(e["id"])
                for row in e["unresolved_current_input_keys"]:absent[row["key"]].append({"id":e["id"],**row})
    need(len(refs)==843 and len(absent)==70,"reference population")
    expected=set(k[1] for k in refs)
    recovered={}; provenance={}
    def preserve(raw,digest,origin):
        need(sha(raw)==digest,"custody object digest")
        p=objects/digest
        if not p.exists():p.write_bytes(raw)
        provenance.setdefault(digest,[]).append(origin)
        recovered[digest]=True
    # Explicit commit references are checked against the actual pinned path.
    pinned={}
    for (path,digest,pin),row in refs.items():
        if not pin:continue
        raw=read(pin,path)
        ok=raw is not None and sha(raw)==digest and (not row["git_blobs"] or row["git_blobs"]=={blob(raw)})
        pinned[(path,digest,pin)]=ok
        if ok:preserve(raw,digest,{"kind":"exact_commit_path","commit":pin,"path":path})
    # Payload references may be recovered from the exact lane root or the finite archive set.
    for (path,digest,pin),row in refs.items():
        if digest in recovered:continue
        pins=list(dict.fromkeys([*(PINS[x] for x in sorted(row["lanes"])),PROTOCOL,OLD,RUNTIME,SOURCE,*PINS.values()]))
        for candidate in pins:
            raw=read(candidate,path)
            if raw is not None and sha(raw)==digest and (not row["git_blobs"] or row["git_blobs"]=={blob(raw)}):
                preserve(raw,digest,{"kind":"digest_matched_path","commit":candidate,"path":path});break
    archives=[]
    s2path=ROOT+"/s2/archives/native-final-preparation-and-source-root.zip"
    s2=read(PINS["S2"],s2path)
    if s2 is not None:archives.append((s2,{"pin":PINS["S2"],"path":s2path,"sha256":sha(s2)}))
    for folder,status,pin in S5_ARCHIVES:archives.append(parts_archive(folder,status,pin))
    for raw,origin in archives:
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            for info in z.infolist():
                if info.is_dir() or not safe(info.filename) or info.file_size>MAX:continue
                data=z.read(info); digest=sha(data)
                if digest in expected and digest not in recovered:
                    preserve(data,digest,{"kind":"digest_matched_archive_member",**origin,"member":info.filename})
    rows=[]
    for k,row in sorted(refs.items(),key=lambda x:(x[0][0],x[0][1],x[0][2] or "")):
        d=row["sha256"]; status=("EXACT_PIN_VERIFIED" if pinned.get(k) else
            "BYTES_RECOVERED_PIN_NOT_ESTABLISHED" if row["commit"] and d in recovered else
            "PAYLOAD_DIGEST_VERIFIED" if d in recovered else "UNRECOVERED")
        # A recovered hash is custody evidence, not a current semantic or binding judgment.
        rows.append({**{key:sorted(value) if isinstance(value,set) else value for key,value in row.items()},
            "state":status,"object":d if d in recovered else None,
            "locations":provenance.get(d,[])})
    save(private,"reference-index.json",{"schema":"genesis.exact-reference-custody/v1","rows":rows})
    oldtree=tree(OLD); target=tree(SOURCE); rt=tree(RUNTIME)
    byblob=collections.defaultdict(list)
    for p,(_,kind,oid) in target.items():
        if kind=="blob":byblob[oid].append(p)
    # Actual Git rename classification across the full source interval.
    fields=git("diff","--name-status","-z","-M",OLD,SOURCE).decode().split("\0"); i=0; changes={}
    while i<len(fields) and fields[i]:
        st=fields[i];p=fields[i+1];i+=2
        if st.startswith(("R","C")):
            changes[p]={"status":st,"destination":fields[i]};i+=1
        else:changes[p]={"status":st}
    dispositions=[]
    for key,occ in sorted(absent.items()):
        path=key.split(":",1)[1]
        if key.startswith("members:"):
            n=sum(p.startswith(path.rstrip("/")+"/") for p in oldtree)
            c=sum(p.startswith(path.rstrip("/")+"/") for p in target)
            need(c==0,"membership state drift")
            dispositions.append({"key":key,"status":"ABSENT_MEMBERSHIP_SCOPE","historical_tracked_members":n,"current_tracked_members":c,"entries":sorted(set(r["id"] for r in occ)),"live_key_replacement":"NOT_AUTHORIZED_BY_GIT_IDENTITY_ALONE"});continue
        need(path not in target,"absence drift")
        before=oldtree.get(path); runtime=rt.get(path)
        original_refs={}
        for o in occ:
            if "original" not in o:continue
            ref=o["original"]; ident=(ref["commit"],ref["git_blob_sha"],ref["sha256"])
            original_refs[ident]=ref
        historic=[]
        for (pin,oid,digest),ref in original_refs.items():
            raw=read(pin,path)
            ok=raw is not None and blob(raw)==oid and sha(raw)==digest
            if ok:preserve(raw,digest,{"kind":"exact_removed_source","commit":pin,"path":path})
            historic.append({"commit":pin,"git_blob":oid,"sha256":digest,"verified":ok})
        candidates=sorted(set(p for _,oid,_ in original_refs for p in byblob.get(oid,[]))|set(byblob.get(before[2],[]) if before else []))
        change=changes.get(path)
        state=("GIT_RENAME_RECORDED" if change and change["status"].startswith("R") else
               "EXACT_CONTENT_ELSEWHERE" if candidates else
               "ABSENT_FROM_CURRENT_TREE")
        if runtime and path.startswith(("modules/atlas/","script/atlas-genesis/")):
            state="PINNED_RUNTIME_OR_HISTORICAL_PATH_NOT_LIVE"
        dispositions.append({"key":key,"state":state,"git_diff":change,"historical_git_blob":before[2] if before else None,
            "pinned_runtime_git_blob":runtime[2] if runtime else None,"same_blob_current_paths":candidates,"historical_sources":historic,
            "entries":sorted(set(r["id"] for r in occ)),"live_key_replacement":"NOT_AUTHORIZED_BY_GIT_IDENTITY_ALONE"})
    save(private,"missing-live-inputs.json",{"schema":"genesis.absent-live-key-disposition/v1","old":OLD,"source":SOURCE,"runtime":RUNTIME,"rows":dispositions})
    path_refs=collections.defaultdict(set)
    for row in rows:
        if row["object"]:path_refs[row["path"]].add(row["object"])
    save(private,"unbound-historical-keys.json",{"rows":[{"key":k,"entries":sorted(ids),
          "available_exact_reference_digests":sorted(path_refs.get(k[5:],set())),
          "historical_input_version":"NOT_ESTABLISHED"} for k,ids in sorted(historical_keys.items())]})
    summary={"schema":"genesis.transport-custody-summary/v1","source":SOURCE,"draft_sha256":DRAFT_SHA,
        "exact_reference_count":len(rows),"reference_states":dict(collections.Counter(r["state"] for r in rows)),
        "reference_bytes_recovered":sum(r["object"] is not None for r in rows),
        "distinct_recovered_objects":len(list(objects.iterdir())),"unbound_historical_keys":len(historical_keys),
        "unbound_keys_with_exact_reference_bytes":sum(bool(path_refs.get(k[5:])) for k in historical_keys),
        "absent_live_keys":len(dispositions),"absent_live_states":dict(collections.Counter(r.get("state",r.get("status")) for r in dispositions)),
        "removed_source_original_refs":sum(len(r.get("historical_sources",[])) for r in dispositions),
        "removed_source_original_refs_verified":sum(s["verified"] for r in dispositions for s in r.get("historical_sources",[])),
        "limits":["Recovered bytes are retained in operator-only custody. No historical oracle/reviewer content was rendered, evaluated, or exposed to a new reviewer.",
                  "No historical live key was silently removed or replaced. No archive-derived bytes were placed in the current product checkout.",
                  "The current native source vectors and actual binding decisions remain separate."],
        "candidate_prepared":False,"binding":False,"publication":False,"new_votes":0,"product_tests_repeated":0}
    save(public,"summary.json",summary)
    print(json.dumps(summary,sort_keys=True),flush=True)
if __name__=="__main__":main()
