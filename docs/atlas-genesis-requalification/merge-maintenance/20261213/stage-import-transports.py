#!/usr/bin/env python3
"""Stage five source-aware import transports without claiming current approval or publication."""
import base64
import collections
import copy
import hashlib
import io
import json
import pathlib
import re
import subprocess
import sys
import urllib.parse
import zipfile

SOURCE = "6f21a77a5039e73900bd5bca8b802cd7351b5008"
DELIVERY = "ea3e3d732a793d7fa0662f59844a4b0996c57851"
CORPUS_SHA = "e01ca59d2ee5474eb5d448f2e6390b004411737daf7dbb26850b6c0849777768"
COUNTS = {"S1":69,"S2":13,"S3":11,"S4":15,"S5":82}
CAP = 2*1024*1024
HISTORICAL_PREFIX = "modules/atlas/docs/design/genesis-chatgpt-results/"
MAINTENANCE_PREFIX = "modules/atlas/docs/genesis-maintenance/"
LINK = re.compile(r"https://github\.com/gustavomhss/hugr-orchestra/blob/([0-9a-f]{40})/([^)\s<>]+)")

def require(ok, label):
    if not ok: raise RuntimeError(label)

def sha(b): return hashlib.sha256(b).hexdigest()

def git(*args):
    return subprocess.check_output(["git","--no-replace-objects",*args])

def read(pin,path): return git("show",pin+":"+path)

def safe(path):
    p=pathlib.PurePosixPath(path)
    require(p.parts and not p.is_absolute() and ".." not in p.parts and "\\" not in path, "invalid path")
    return p

def save(root,p,value):
    dst=root/safe(p)
    dst.parent.mkdir(parents=True,exist_ok=True)
    with dst.open("xb") as f:
        f.write((json.dumps(value,sort_keys=True,indent=2,ensure_ascii=False)+"\n").encode())

def member(z,p):
    safe(p)
    require(z.namelist().count(p)==1,"ambiguous member")
    return z.read(p)

def historical(path):
    return path.startswith((HISTORICAL_PREFIX,"docs/atlas-genesis-requalification/",".orchestra/skills/execute-genesis/"))

def tree(ref):
    out={}
    for row in git("ls-tree","-r","-z",ref).split(b"\0"):
        if row:
            meta,path=row.split(b"\t",1)
            mode,typ,oid=meta.decode().split()
            out[path.decode("utf-8")]=(mode,typ,oid)
    return out

def package(lane,receipt):
    if lane!="S5":
        raw=read(receipt["pin"],receipt["path"])
    else:
        prefix=receipt["archive"]
        meta=json.loads(read(receipt["pin"],prefix+"/status.json"))["archive"]
        chunks=[]
        for part in meta["parts"]:
            name=part.get("file",part.get("name"))
            require(pathlib.PurePosixPath(name).name==name,"invalid archive part")
            enc=read(receipt["pin"],prefix+"/"+name)
            if part.get("encoded_sha256"): require(sha(enc)==part["encoded_sha256"],"encoded part drift")
            row=json.loads(enc)
            raw_part=base64.b64decode(row["data"],validate=True)
            require(len(raw_part)==row["bytes"] and sha(raw_part)==row["sha256"],"part drift")
            chunks.append(raw_part)
        raw_zip=b"".join(chunks)
        require(sha(raw_zip)==receipt["archive_sha256"],"S5 archive drift")
        with zipfile.ZipFile(io.BytesIO(raw_zip)) as z: raw=member(z,receipt["member"])
    require(sha(raw)==receipt["sha256"],"historical package digest "+lane)
    p=json.loads(raw)
    require(p["schema"]=="genesis-native-package/v1" and p["session"]==lane and len(p["artifacts"])==COUNTS[lane],"historical package identity "+lane)
    return raw,p

def main():
    archive=pathlib.Path(sys.argv[1]); out=pathlib.Path(sys.argv[2])
    require(sha(archive.read_bytes())==CORPUS_SHA,"corpus digest")
    out.mkdir(parents=True,exist_ok=False)
    with zipfile.ZipFile(archive) as z:
        m=json.loads(member(z,"manifest.json"))
        for row in m["files"]:
            b=member(z,row["path"])
            require(len(b)==row["bytes"] and sha(b)==row["sha256"],"manifest member drift")
        corpus=json.loads(member(z,"corpus.json"))
        require(corpus["source_revision"]==SOURCE and corpus["delivery"]==DELIVERY and not corpus["activation"],"source cut")
        docs={d["id"]:d for d in corpus["documents"]}
        require(len(docs)==190,"document count")
        packages={k:package(k,corpus["original_package_receipts"][k]) for k in COUNTS}
        target=tree(SOURCE)
        delivery=tree(DELIVERY)
        require(set(target)<=set(delivery),"delivery removed tracked source")
        observations={}
        def current(path):
            if path in observations: return observations[path]
            obj=target.get(path)
            if obj is None:
                v={"state":"ABSENT_FROM_CURRENT_TREE"}
            elif obj[0] not in ("100644","100755") or obj[1]!="blob":
                v={"state":"NON_REGULAR_SOURCE","git_blob":obj[2]}
            else:
                # No historical reviewer/oracle payloads are opened by this staging operation.
                if historical(path):
                    v={"state":"HISTORICAL_CUSTODY_REQUIRED","git_blob":obj[2]}
                else:
                    size=int(git("cat-file","-s",obj[2]))
                    if size>CAP: v={"state":"OVER_NATIVE_INPUT_CAP","git_blob":obj[2],"bytes":size}
                    else:
                        raw=git("cat-file","blob",obj[2])
                        require(len(raw)==size,"source read drift")
                        v={"state":"CURRENT_REGULAR_SOURCE","commit":SOURCE,"path":path,"git_blob_sha":obj[2],"sha256":sha(raw),"bytes":size}
            observations[path]=v
            return v
        def reference_state(ref):
            path=ref.get("payload_path",ref.get("path"))
            require(isinstance(path,str),"missing reference path")
            return {"reference":ref,"current_git_blob":target.get(path,[None,None,None])[2],"state":"HISTORICAL_REFERENCE_NOT_MATERIALIZED"}
        report=[]
        global_changed=set()
        all_blockers=collections.Counter()
        for lane,(raw,old) in packages.items():
            draft=copy.deepcopy(old)
            draft["source_revision"]=SOURCE
            draft["package_state"]="GIT_MAINTENANCE_DRAFT_NOT_ADMITTED"
            draft["known_limits"]+=["Draft assembled from Git-maintained bodies. Original producer, semantic review, runtime and oracle references remain historical; no new approval inferred. Missing/nonregular source and historical custody requirements are listed in staging.json. No prepare or publication is authorized by this draft."]
            lane_out=out/lane
            lane_out.mkdir()
            (lane_out/"original-package.json").write_bytes(raw)
            entries=[]
            for artifact in draft["artifacts"]:
                ident=lane+":"+artifact["key"]
                d=docs[ident]
                require(d["historical_sha256"]==artifact["body"]["sha256"],"historical body mismatch "+ident)
                b=member(z,d["path"])
                require(sha(b)==d["sha256"] and len(b)==d["bytes"],"current body mismatch")
                p=str(pathlib.PurePosixPath("bodies",pathlib.PurePosixPath(d["path"]).name))
                dest=lane_out/p
                dest.parent.mkdir(exist_ok=True)
                with dest.open("xb") as f: f.write(b)
                artifact["body"]={"path":p,"encoding":"utf-8","byte_length":len(b),"sha256":sha(b)}
                if d["body_changed_from_historical"]:
                    global_changed.add(ident)
                    artifact["authority"]["basis"]+="; Git-maintained body supersedes historical text at "+DELIVERY+". The prior reviews are historical evidence only; current binding and applicability are not asserted."
                historical_refs=[]
                proposed=[]
                blockers=[]
                for i,ref in enumerate(artifact["source_refs"]):
                    path=ref["path"]
                    if historical(path):
                        historical_refs.append(reference_state(ref))
                        continue
                    c=current(path)
                    if c["state"]!="CURRENT_REGULAR_SOURCE":
                        blockers.append({"key":"file:"+path,"reason":c["state"],"original":ref,"observation":c})
                        continue
                    new={k:c[k] for k in ("commit","path","git_blob_sha","sha256")}
                    artifact["source_refs"][i]=new
                    proposed.append({"old":ref,"new":new,"same_bytes":new["sha256"]==ref["sha256"]})
                # Preserve every historical input key; do not silently remove missing sources or memberships.
                direct={x["path"] for x in artifact["source_refs"]}
                for key in artifact["input_keys"]:
                    if key.startswith("members:"):
                        prefix=key[8:].rstrip("/")+"/"
                        names=[p for p in target if p.startswith(prefix)]
                        if not names: blockers.append({"key":key,"reason":"NO_TRACKED_MEMBERS_AT_SOURCE"})
                    elif key.startswith("file:"):
                        path=key[5:]
                        if historical(path):
                            if path not in direct: historical_refs.append({"key":key,"state":"HISTORICAL_INPUT_NOT_MATERIALIZED"})
                        elif path not in direct:
                            c=current(path)
                            if c["state"]!="CURRENT_REGULAR_SOURCE": blockers.append({"key":key,"reason":c["state"],"observation":c})
                    else: blockers.append({"key":key,"reason":"UNKNOWN_INPUT_KIND"})
                # Literal current-source locators in authored bodies: attach only if the exact cited Git blob still matches.
                # No speculative graph-wide source additions and no historical evidence rewriting.
                added=[]
                stale_citations=[]
                for commit,urlpath in sorted(set(LINK.findall(b.decode("utf-8")))):
                    path=urllib.parse.unquote(urlpath.split("#",1)[0])
                    if path in direct or historical(path) or path.startswith(MAINTENANCE_PREFIX): continue
                    c=current(path)
                    if c["state"]!="CURRENT_REGULAR_SOURCE": continue
                    try: cited=git("rev-parse",commit+":"+path).decode().strip()
                    except subprocess.CalledProcessError:
                        stale_citations.append({"commit":commit,"path":path,"reason":"CITED_OBJECT_UNAVAILABLE"})
                        continue
                    if cited!=c["git_blob_sha"]:
                        stale_citations.append({"commit":commit,"path":path,"reason":"CITATION_NOT_CURRENT_BLOB"})
                        continue
                    new={k:c[k] for k in ("commit","path","git_blob_sha","sha256")}
                    artifact["source_refs"].append(new)
                    if "file:"+path not in artifact["input_keys"]: artifact["input_keys"].append("file:"+path)
                    direct.add(path)
                    added.append(new)
                for field in ("recipe_ref","producer_request_ref","producer_response_ref"):
                    historical_refs.append(reference_state(artifact[field]))
                for field in ("semantic_review_refs","runtime_receipt_refs"):
                    historical_refs.extend(reference_state(ref) for ref in artifact[field])
                reasons=collections.Counter(x["reason"] for x in blockers)
                all_blockers.update(reasons)
                entries.append({"id":ident,"body":artifact["body"],"body_changed":d["body_changed_from_historical"],
                    "source_pins_proposed":proposed,"new_exact_citations":added,"noncurrent_citations":stale_citations,
                    "unresolved_current_input_keys":blockers,"historical_reference_requirements":historical_refs,
                    "binding":"NOT_RUN","semantic_approval":"NOT_ISSUED"})
            require(len(entries)==COUNTS[lane],"entry population")
            keys=[a["key"] for a in draft["artifacts"]]
            require(len(keys)==len(set(keys)) and set(draft["required_artifact_keys"])<=set(keys),"required keys")
            for a in draft["artifacts"]:
                require(set(a["navigation"])<=set(keys) and all(e["key"] in keys for e in a["build_dependencies"]),"dangling graph edge")
                require(len(a["input_keys"])==len(set(a["input_keys"])),"duplicate input key")
            save(lane_out,"native-package.draft.json",draft)
            save(lane_out,"staging.json",{"schema":"genesis.native-transport-staging/v1","scope":old["scope"],"source_revision":SOURCE,
                "package_original_sha256":sha(raw),"protocol":reference_state(old["protocol_ref"]),"oracle":reference_state(old["contract"]["oracle_ref"]),
                "entries":entries,"limits":["Draft retains original mandatory keys, historical references and graph; no custody restoration or approval performed.",
                    "Proposed current pins establish byte identity only, not semantic applicability.",
                    "Current locator additions require exact Git blob match. Other citation changes remain separate."],
                "native_prepared":False,"binding":False,"publication":False})
            report.append({"lane":lane,"scope":old["scope"],"documents":len(entries),"changed_bodies":sum(e["body_changed"] for e in entries),
                "proposed_current_source_refs":sum(len(e["source_pins_proposed"]) for e in entries),
                "changed_source_refs":sum(not p["same_bytes"] for e in entries for p in e["source_pins_proposed"]),
                "added_exact_citations":sum(len(e["new_exact_citations"]) for e in entries),
                "unresolved_current_input_occurrences":sum(len(e["unresolved_current_input_keys"]) for e in entries),
                "historical_reference_occurrences":sum(len(e["historical_reference_requirements"]) for e in entries),
                "prepare":"BLOCKED_PENDING_EXACT_MATERIALIZATION_AND_REVIEW_AUTHORITY"})
        require(sum(x["documents"] for x in report)==190 and len(global_changed)==72,"document scope")
        overlay=member(z,"overlays/platform200-source-overlay.json")
        (out/"platform200-source-overlay.json").write_bytes(overlay)
    summary={"schema":"genesis.native-transport-staging-summary/v1","source_revision":SOURCE,"delivery":DELIVERY,
        "corpus_sha256":CORPUS_SHA,"documents":190,"transports":5,"changed_bodies":72,"lanes":report,
        "distinct_current_source_paths":len(observations),"unresolved_current_input_reasons":dict(all_blockers),
        "native_prepared":False,"binding":False,"activation":False,"new_votes":0,"product_tests_repeated":0}
    save(out,"summary.json",summary)
    print(json.dumps(summary,sort_keys=True),flush=True)

if __name__=="__main__":
    main()
