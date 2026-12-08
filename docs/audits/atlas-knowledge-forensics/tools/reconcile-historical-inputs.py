#!/usr/bin/env python3
"""Read-only historical reference reconciliation. No donor code is executed."""
import base64
import collections
import hashlib
import io
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

STAGE = "start"
SHA40 = re.compile(r"^[0-9a-f]{40}$")
SHA64 = re.compile(r"^[0-9a-f]{64}$")
def need(ok, reason):
    if not ok:
        raise ValueError(reason)
def sha(raw): return hashlib.sha256(raw).hexdigest()
def blob(raw): return hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
def safe(p):
    return isinstance(p,str) and bool(p) and not any(c in p for c in ("\\",":","\x00","\r","\n")) and all(x not in ("",".","..",".git",".atlas") for x in p.split("/"))
def git(*args, check=True):
    return subprocess.run(["git",*args],stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=check)
def fetch(revs):
    for rev in revs:
        need(SHA40.fullmatch(rev),"invalid-pin")
    absent=[rev for rev in sorted(set(revs)) if git("cat-file","-e",rev+"^{commit}",check=False).returncode]
    unavailable=[]
    for offset in range(0,len(absent),6):
        batch=absent[offset:offset+6]
        if git("fetch","--no-tags","--depth=1","origin",*batch,check=False).returncode:
            for rev in batch:
                if git("cat-file","-e",rev+"^{commit}",check=False).returncode and git("fetch","--no-tags","--depth=1","origin",rev,check=False).returncode:
                    unavailable.append(rev)
    return unavailable
trees={}
def tree(rev):
    if rev in trees:return trees[rev]
    p=git("ls-tree","-rz","--full-tree",rev,check=False)
    if p.returncode:return None
    out={}
    for x in p.stdout.split(b"\0"):
        if not x:continue
        meta,path=x.split(b"\t",1)
        mode,kind,oid=meta.decode("ascii").split()
        out[path.decode("utf-8")]=(mode,kind,oid)
    trees[rev]=out
    return out
class Reader:
    def __init__(self):
        self.p=subprocess.Popen(["git","cat-file","--batch"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        self.hashes={}
    def read(self,oid):
        need(SHA40.fullmatch(oid),"invalid-object")
        self.p.stdin.write(oid.encode()+b"\n");self.p.stdin.flush()
        h=self.p.stdout.readline().decode("ascii").strip().split()
        need(len(h)==3 and h[0]==oid and h[1]=="blob","object-unavailable")
        n=int(h[2]);need(0<=n<=64*1024*1024,"object-size-bound")
        raw=self.p.stdout.read(n)
        need(len(raw)==n and self.p.stdout.read(1)==b"\n","object-frame")
        need(blob(raw)==oid,"git-blob-integrity")
        return raw
    def digest(self,oid):
        if oid not in self.hashes:
            r=self.read(oid);self.hashes[oid]=(sha(r),len(r))
        return self.hashes[oid]
    def close(self):
        self.p.stdin.close();need(self.p.wait(timeout=30)==0,"reader-exit")

def at(reader,rev,path):
    need(safe(path),"unsafe-path")
    t=tree(rev)
    if t is None:return None
    row=t.get(path)
    if row is None or row[1]!="blob" or row[0] not in ("100644","100755"):return None
    return reader.read(row[2])

def check_ref(reader,rev,path,want,gitblob=None):
    if not safe(path) or not SHA64.fullmatch(want):return {"state":"INVALID_REFERENCE"}
    t=tree(rev)
    if t is None:return {"state":"REVISION_UNAVAILABLE"}
    row=t.get(path)
    if row is None:return {"state":"PATH_ABSENT"}
    if row[1]!="blob" or row[0] not in ("100644","100755"):return {"state":"NONREGULAR_PATH"}
    if gitblob and row[2]!=gitblob:return {"state":"GIT_IDENTITY_MISMATCH","observedGitBlob":row[2]}
    digest,n=reader.digest(row[2])
    return {"state":"EXACT" if digest==want else "SHA256_MISMATCH","observedGitBlob":row[2],"observedSha256":digest,"bytes":n}

def s5(reader,plan,audit):
    inv=json.loads((audit/"inventory/s5-archive.json").read_bytes())
    rev=plan["s5"]
    status_raw=at(reader,rev,inv["statusPath"])
    need(status_raw and blob(status_raw)==inv["statusGitBlob"],"s5-status")
    status=json.loads(status_raw)
    chunks=[]
    for i,(p,q) in enumerate(zip(inv["parts"],status["archive"]["parts"]),1):
        need(p["ordinal"]==i and p["file"]==q["file"],"s5-order")
        raw=at(reader,rev,inv["archivePath"]+"/"+p["file"])
        need(raw and blob(raw)==p["gitBlob"] and sha(raw)==p["encoded_sha256"],"s5-wrapper")
        z=json.loads(raw);b=base64.b64decode(z["data"],validate=True)
        need(len(b)==p["decoded_bytes"] and sha(b)==p["decoded_sha256"],"s5-part")
        chunks.append(b)
    need(len(chunks)==112,"s5-part-count")
    packed=b"".join(chunks)
    need(sha(packed)==inv["summary"]["archiveSha256"],"s5-archive")
    with zipfile.ZipFile(io.BytesIO(packed)) as z:
        need(len(z.infolist())==300 and z.testzip() is None,"s5-zip")
        prepared_raw=z.read("validation/prepared-final-82-custody.json")
        need(sha(prepared_raw)==status["atlas"]["prepared_sha256"],"s5-prepared")
        prepared=json.loads(prepared_raw)
        cand=prepared["candidate"]
        path=cand["transport"]["path"]
        need(safe(path),"s5-transport-path")
        transport_raw=z.read("corpus/"+path)
        need(sha(transport_raw)==status["atlas"]["transport_sha256"],"s5-transport")
        lock_raw=z.read("validation/final-82-custody-restoration-lock.json")
        rec=json.loads(z.read("validation/receipt-final-82-custody.json"))
        need(sha(lock_raw)==rec["restoration_lock_sha256"],"s5-lock")
        lock=json.loads(lock_raw)
        return json.loads(transport_raw),cand,lock

def main():
    global STAGE
    need(len(sys.argv)==4,"usage")
    audit,planfile,out=map(Path,sys.argv[1:])
    plan=json.loads(planfile.read_bytes())
    STAGE="pinned-fetch"
    pins=[plan[k] for k in ("sourceBaseline","protocol","target","integration","s5")]
    pins += [x["ref"] for x in plan["domains"]]+plan["historicalRefs"]
    missing=fetch(pins)
    need(not set(missing)&{plan["sourceBaseline"],plan["s5"],*[x["ref"] for x in plan["domains"]]},"essential-pin-unavailable")
    reader=Reader()
    try:
        STAGE="manifest-census"
        packs={}
        for d in plan["domains"]:
            raw=at(reader,d["ref"],d["manifest"])
            need(raw and blob(raw)==d["manifestGitBlob"],"manifest-integrity")
            packs[d["domain"]]=json.loads(raw)
        packs["S5"],cand5,lock5=s5(reader,plan,audit)
        need({k:len(v["artifacts"]) for k,v in packs.items()}=={"S1":69,"S2":13,"S3":11,"S4":15,"S5":82},"artifact-count")
        # The additional S5 reference pins come only from the exact archived transport.
        source_pins={r["commit"] for p in packs.values() for a in p["artifacts"] for r in a["source_refs"]}
        missing=sorted(set(missing+fetch(source_pins)))
        # Credential is checkout-scoped read-only. Scrub before all audits, no external data transfer.
        for line in git("config","--local","--name-only","--get-regexp","^http\\..*\\.extraheader$",check=False).stdout.decode().splitlines():
            git("config","--local","--unset-all",line,check=False)
        STAGE="historical-reference-check"
        source_cache={};ref_cache={};source_rows=[];review_rows=[];input_rows=[];domain_counts={}
        donor={d["domain"]:d["ref"] for d in plan["domains"]}|{"S5":plan["s5"]}
        base=tree(plan["sourceBaseline"])
        lock={x["path"]:x for x in lock5["files"]}
        obs5={o["key"]:o for o in cand5["observations"]}
        # Prior custody witness verified the complete lock (including protocol transport).
        lockproof=json.loads((audit/"inventory/s5-complete-restoration-lock-proof.json").read_bytes())
        need(lockproof["summary"]["restorationLockCustody"]["EXACT_PATH"]==len(lock)==1279,"lockproof")
        # Preserve exact refs independently of the tree-drift judgment.
        for name,pack in packs.items():
            counters=collections.Counter()
            for a in pack["artifacts"]:
                ak=a["key"];pathrefs=collections.defaultdict(list)
                for r in a["source_refs"]:
                    key=(r["commit"],r["path"],r["git_blob_sha"],r["sha256"])
                    if key not in source_cache:
                        source_cache[key]=check_ref(reader,key[0],key[1],key[3],key[2])
                    checked=source_cache[key];counters["source_"+checked["state"]]+=1
                    row={"domain":name,"artifact":ak,"commit":key[0],"path":key[1],"gitBlob":key[2],"sha256":key[3],**checked}
                    source_rows.append(row);pathrefs[r["path"]].append(row)
                for role,rs in [("recipe",[a["recipe_ref"]]),("producer_request",[a["producer_request_ref"]]),("producer_response",[a["producer_response_ref"]]),("semantic_review",a["semantic_review_refs"]),("runtime_receipt",a["runtime_receipt_refs"])]:
                    for r in rs:
                        commit=r.get("commit");path=r.get("path",r.get("payload_path"))
                        key=(commit or donor[name],path,r["sha256"],bool(commit),name)
                        if key not in ref_cache:
                            if name=="S5" and not commit:
                                # All 608 declared payload occurrences were independently resolved in the S5 custody run.
                                item=lock.get(path)
                                state="EXACT_RESTORATION_LOCK" if item and item["sha256"]==r["sha256"] else "S5_PRIOR_CUSTODY_ONLY"
                                ref_cache[key]={"state":state}
                            else:
                                ref_cache[key]=check_ref(reader,key[0],path,r["sha256"])
                        checked=ref_cache[key];counters["payload_"+checked["state"]]+=1
                        review_rows.append({"domain":name,"artifact":ak,"role":role,"declaredCommit":commit,"path":path,"sha256":r["sha256"],"searchedRevision":key[0],**checked})
                for inputkey in a["input_keys"]:
                    kind,sep,p=inputkey.partition(":")
                    if not sep or kind!="file" or not safe(p):continue
                    row=base.get(p)
                    if row and row[0] in ("100644","100755"):continue
                    # This is the same missing-baseline occurrence census as the prior audit,
                    # excluding keys already identified as historical-only reference inputs.
                    matching=pathrefs[p]
                    if matching and all(r["commit"]!=plan["sourceBaseline"] for r in matching):continue
                    actual=tree(donor[name])
                    drow=actual.get(p) if actual else None
                    if name=="S5" and p in lock:
                        l=lock[p];o=obs5.get(inputkey)
                        state="EXACT_S5_LOCK_AND_CAPTURE_SHA" if o and o.get("sha256")==l["sha256"] else "EXACT_S5_LOCK_NO_MATCHED_CAPTURE_SHA"
                        disposition={"state":state,"sha256":l["sha256"],"recordedObservationVersion":o.get("version") if o else None}
                    elif matching and any(r["state"]=="EXACT" for r in matching):
                        disposition={"state":"EXACT_DECLARED_SOURCE_REFERENCE"}
                    elif drow and drow[1]=="blob" and drow[0] in ("100644","100755"):
                        dig,n=reader.digest(drow[2])
                        disposition={"state":"PRESENT_AT_DONOR_PIN_NO_NATIVE_VERSION_PROOF","gitBlob":drow[2],"sha256":dig,"bytes":n}
                    else:
                        disposition={"state":"NOT_RESOLVED_AT_DECLARED_DONOR_PIN"}
                    counters["input_"+disposition["state"]]+=1
                    input_rows.append({"domain":name,"artifact":ak,"key":inputkey,**disposition})
            domain_counts[name]=dict(counters)
        STAGE="final-census"
        nonbase=[r for r in source_rows if r["commit"] not in (plan["sourceBaseline"],plan["protocol"])]
        distinct={ (r["commit"],r["path"],r["gitBlob"],r["sha256"]):r for r in nonbase}
        need(len(source_rows)==7246 and len(nonbase)==530 and len(distinct)==288,"historical-population-disagrees")
        need(len(input_rows)==888,"missing-baseline-input-population-disagrees")
        need(len(review_rows)==1153,"review-payload-population-disagrees")
        def count(rows):return dict(collections.Counter(r["state"] for r in rows))
        summary={"status":"PASS_CENSUS_NOT_NATIVE_BINDING_OR_APPROVAL","sourceRefOccurrences":len(source_rows),"sourceRefStates":count(source_rows),"nonbaselineOccurrences":len(nonbase),"nonbaselineStates":count(nonbase),"nonbaselineUniqueIdentities":len(distinct),"nonbaselineUniqueStates":count(distinct.values()),"missingBaselineInputOccurrences":len(input_rows),"missingBaselineInputStates":count(input_rows),"reviewAndRecipeOccurrences":len(review_rows),"reviewAndRecipeStates":count(review_rows),"explicitCommitReviewOccurrences":sum(bool(r["declaredCommit"]) for r in review_rows),"explicitCommitReviewStates":count([r for r in review_rows if r["declaredCommit"]]),"unavailableCommits":missing,"domains":domain_counts,"gitBlobByteDigestsChecked":len(reader.hashes),"modelCalls":0,"activated":False,"limitations":["Source reference provenance is not semantic approval. Payload-path resolution uses the pinned documentary revision or prior verified S5 archive, not the final active donor overlay.","Missing baseline input observations are categorized, not marked as native version reconciled. Earlier root rebinding and final generation input versions require separate witnesses."]}
        result={"summary":summary,"historicalReferenceRows":list(distinct.values()),"sourceReferenceRows":source_rows,"reviewReferenceRows":review_rows,"missingBaselineInputRows":input_rows}
        out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
        print("ATLAS_HISTORICAL_RECONCILIATION="+json.dumps(summary,separators=(",",":")))
        for r in distinct.values():print("ATLAS_HISTORICAL_REF="+json.dumps(r,separators=(",",":")))
        for r in input_rows:
            if r["state"]=="NOT_RESOLVED_AT_DECLARED_DONOR_PIN":print("ATLAS_INPUT_UNRESOLVED="+json.dumps(r,separators=(",",":")))
    finally:
        reader.close()
if __name__=="__main__":
    try:main()
    except Exception as e:
        print("ATLAS_HISTORICAL_RECONCILIATION=FAIL stage="+STAGE+" type="+type(e).__name__+(" code="+str(e) if isinstance(e,ValueError) and len(str(e))<120 else ""),file=sys.stderr)
        sys.exit(1)
