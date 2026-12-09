"""Prepare source-scoped evidence and authored record candidates, never approvals."""
from __future__ import annotations
import base64
import collections
import difflib
import hashlib
import io
import json
import pathlib
import re
import subprocess
import zipfile

ROOT = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh"
BASE = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"

def sha(data):
    return hashlib.sha256(data).hexdigest()

def git(*args):
    p = subprocess.run(["git","--no-replace-objects",*args],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    return p.stdout if p.returncode == 0 else None

def read(ref,path):
    return git("show",f"{ref}:{path}")

def save(path,value):
    path.write_text(json.dumps(value,indent=2,ensure_ascii=False,sort_keys=True)+"\n",encoding="utf-8")

def safe(path):
    return isinstance(path,str) and bool(path) and not path.startswith("/") and "\\" not in path and all(x not in ("",".","..") for x in path.split("/"))

def records_in(value, pointer=()):
    if isinstance(value,dict):
        if all(k in value for k in ("path","source_sha256","git_blob_sha","evidence")):
            yield pointer,value
            return
        for k,v in value.items():
            yield from records_in(v,pointer+(k,))
    elif isinstance(value,list):
        for i,v in enumerate(value):
            yield from records_in(v,pointer+(i,))

def current_blob(path):
    if not safe(path):
        return None
    v=git("rev-parse","--verify",f"{BASE}:{path}")
    return v.decode("ascii").strip() if v else None

def line_evidence(lines, start, end):
    if not (isinstance(start,int) and isinstance(end,int) and 1<=start<=end<=len(lines)):
        raise RuntimeError("invalid evidence range")
    return {"start_line":start,"end_line":end,"quote":"\n".join(lines[start-1:end])}

def matching_ranges(lines,quote):
    if not isinstance(quote,str) or not quote:
        return []
    q=quote.splitlines()
    if not q:
        return []
    return [(i+1,i+len(q)) for i in range(len(lines)-len(q)+1)
            if lines[i]==q[0] and lines[i:i+len(q)]==q]

def run(out, recovered, specs, state, units, paths_by_blob):
    # Read only already named immutable inputs. No history search or mutation.
    refs=collections.defaultdict(list)
    for (lane,key),item in specs.items():
        for typ in ("source_refs","semantic_review_refs"):
            for r in item.get(typ,[]):
                if isinstance(r,dict):
                    refs[(r.get("path",r.get("payload_path")),r.get("sha256"))].append((lane,key,typ,r))
    wanted=set()
    for (_,digest),entries in refs.items():
        if not isinstance(digest,str) or not re.fullmatch(r"[a-f0-9]{64}",digest):
            continue
        for lane,key,typ,r in entries:
            pin=r.get("commit")
            if isinstance(pin,str) and re.fullmatch(r"[a-f0-9]{40}",pin):
                wanted.add(pin)
    missing=sorted(pin for pin in wanted if git("cat-file","-e",pin+"^{commit}") is None)
    if len(missing)>40:
        raise RuntimeError("unexpected explicit source pin population")
    for pin in missing:
        # Individual failures do not erase other recoverable evidence.
        subprocess.run(["git","fetch","--no-tags","--depth","1","origin",pin],check=False,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    pins={pin:git("cat-file","-e",pin+"^{commit}") is not None for pin in sorted(wanted)}

    archive=dict(state["archive_bodies"])
    supplemental={"state":"UNAVAILABLE"}
    folder=ROOT+"/s5/resume-20261128/s5-atlas-validation-20261129/binding-observations"
    pin=state["PINS"]["S5"]
    status=read(pin,folder+"/status.json")
    if status is not None:
        meta=json.loads(status)["archive"]
        parts=[]
        for part in meta["parts"]:
            name=part["file"]
            if not safe(name) or "/" in name:
                raise RuntimeError("invalid supplemental member")
            encoded=read(pin,folder+"/"+name)
            if encoded is None:
                raise RuntimeError("missing named supplemental part")
            row=json.loads(encoded)
            raw=base64.b64decode(row["data"],validate=True)
            if sha(raw)!=part["sha256"] or sha(raw)!=row["sha256"] or len(raw)!=part["bytes"] or len(raw)!=row["bytes"]:
                raise RuntimeError("supplemental part identity mismatch")
            parts.append(raw)
        data=b"".join(parts)
        if sha(data)!=meta["sha256"] or len(data)!=meta["bytes"]:
            raise RuntimeError("supplemental archive mismatch")
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            n=0
            for member in z.infolist():
                if member.is_dir() or not safe(member.filename) or member.file_size>8*1024*1024:
                    continue
                raw=z.read(member)
                archive.setdefault(sha(raw),(raw,pin+":"+folder+"!"+member.filename))
                n+=1
        supplemental={"state":"VERIFIED","sha256":sha(data),"members":n}

    exact_cache={}
    def exact(path,digest,entries,blob=None):
        cache=(path,digest,blob)
        if cache in exact_cache:
            return exact_cache[cache]
        found=None
        if not isinstance(digest,str) or not re.fullmatch(r"[a-f0-9]{64}",digest):
            return None,None
        if safe(path):
            for lane,key,typ,r in entries:
                pin=r.get("commit",state["PINS"][lane])
                if not isinstance(pin,str) or not re.fullmatch(r"[a-f0-9]{40}",pin):
                    continue
                v=read(pin,path)
                if v is not None and sha(v)==digest:
                    found=(v,pin+":"+path)
                    break
        if found is None and digest in archive:
            found=archive[digest]
        if found is None and isinstance(blob,str) and re.fullmatch(r"[a-f0-9]{40}",blob):
            v=git("cat-file","blob",blob)
            if v is not None and sha(v)==digest:
                found=(v,"git-object:"+blob)
        if found is None and isinstance(blob,str):
            for p in paths_by_blob.get(blob,[]):
                v=read(BASE,p)
                if v is not None and sha(v)==digest:
                    found=(v,BASE+":"+p)
                    break
        exact_cache[cache]=found if found is not None else (None,None)
        return exact_cache[cache]

    custody=[]
    for u in units:
        if u["status"]!="HISTORICAL_RECORD_CUSTODY_PENDING":
            continue
        path,digest=u["path"],u["historical_sha256"]
        entries=refs[(path,digest)]
        blob=next((r.get("git_blob_sha") for _,_,_,r in entries if r.get("git_blob_sha")),None)
        raw,origin=exact(path,digest,entries,blob)
        custody.append({"id":u["id"],"path":path,"sha256":digest,"consumers":u["consumers"],
                        "state":"EXACT_BYTES_RECOVERED" if raw is not None else "STILL_UNRESOLVED","origin":origin})
    receipt_custody=[]
    for (lane,key),item in specs.items():
        for r in item.get("semantic_review_refs",[]):
            if not isinstance(r,dict):
                continue
            path,digest=r.get("path",r.get("payload_path")),r.get("sha256")
            raw,origin=exact(path,digest,refs[(path,digest)])
            receipt_custody.append({"lane":lane,"key":key,"path":path,"sha256":digest,
                                   "bytes_verified":raw is not None,"origin":origin})
    save(out/"custody-delta.json",{"schema":"genesis-custody-delta/v1","baseline":BASE,"explicit_pins":pins,
         "supplemental_archive":supplemental,"historical_records":custody,"receipt_refs":receipt_custody,
         "limits":["Exact receipt bytes do not establish a semantic verdict or reviewer independence.",
                   "Historical records remain historical; no claims about current implementation follow."]})

    # Omni is already authored at source-record granularity. Preserve each record
    # independently and supply one source delta to every affected consumer.
    source_cache={}
    record_rows=[]
    source_deltas={}
    original_bodies={}
    originals={}
    for key,doc in recovered["S5"].items():
        if not key.startswith("omni393."):
            continue
        raw=(out/"material"/doc["body"]).read_bytes()
        try:
            value=json.loads(raw)
        except ValueError:
            continue
        original_bodies[key]=raw
        for pointer,r in records_in(value):
            path=r["path"]
            if not safe(path):
                raise RuntimeError("invalid source-record path")
            digest=r["source_sha256"]
            blob=r["git_blob_sha"]
            ident=(path,digest)
            if path not in source_cache:
                source_cache[path]=read(BASE,path)
            new=source_cache[path]
            current=sha(new) if new is not None else None
            locator={"key":key,"body_sha256":doc["body_sha256"],"pointer":list(pointer)}
            originals[(key,pointer)]=r
            if current==digest:
                record_rows.append({**locator,"path":path,"source_sha256":digest,"state":"EXACT_SOURCE_PRESERVE_RECORDED_SCOPE"})
                continue
            if ident not in source_deltas:
                old,origin=exact(path,digest,refs[ident],blob)
                entry={"path":path,"old_sha256":digest,"current_sha256":current,
                       "historical_origin":origin,"current_blob":current_blob(path),"consumers":[]}
                if old is None or new is None:
                    entry["state"]="SOURCE_BYTES_UNAVAILABLE"
                else:
                    try:
                        before=old.decode("utf-8").splitlines()
                        after=new.decode("utf-8").splitlines()
                        diff="\n".join(difflib.unified_diff(before,after,fromfile="historical",tofile="current",n=3))
                        entry.update(state="DIFF_READY",old_line_count=len(before),current_line_count=len(after),
                                     diff=diff if len(diff.encode())<=65536 else None,
                                     diff_omitted=len(diff.encode())>65536)
                    except UnicodeDecodeError:
                        entry["state"]="NON_UTF8_SOURCE"
                source_deltas[ident]=entry
            entry=source_deltas[ident]
            checks=[]
            if new is not None:
                try:
                    lines=new.decode("utf-8").splitlines()
                except UnicodeDecodeError:
                    lines=None
                if lines is not None:
                    for e in r.get("evidence",[]):
                        if not isinstance(e,dict):
                            continue
                        matches=matching_ranges(lines,e.get("quote"))
                        old_range=(e.get("start_line"),e.get("end_line"))
                        checks.append({"historical_range":old_range,
                            "quote_sha256":sha(str(e.get("quote","")).encode()),
                            "current_ranges":matches,
                            "state":"SAME_RANGE" if old_range in matches else
                                "UNIQUE_RELOCATED" if len(matches)==1 else
                                "AMBIGUOUS" if matches else "QUOTE_CHANGED_OR_ABSENT"})
            coverage="ALL_EXACT_QUOTES_RELOCATABLE" if checks and all(e["state"] in ("SAME_RANGE","UNIQUE_RELOCATED") for e in checks) else "CLAIM_EVIDENCE_REVIEW_REQUIRED"
            # Exact quotes do not prove unaffected semantics outside the quoted regions.
            row={**locator,"path":path,"source_sha256":digest,"current_sha256":current,
                 "state":"REVIEW_SOURCE_RECORD_ONLY","quote_coverage":coverage,"quotes":checks}
            entry["consumers"].append({**locator,"record":r,"quote_checks":checks})
            record_rows.append(row)
    source_list=sorted(source_deltas.values(),key=lambda r:(r["path"],r["old_sha256"]))
    save(out/"omni-record-deltas.json",{"schema":"genesis-omni-record-delta/v1","baseline":BASE,"records":record_rows,"sources":source_list,
         "limits":["Exact-source records retain original recorded review scope only, including any historical context-only limits.",
                   "A matching excerpt is not proof of unchanged semantics; no source change is automatically approved.",
                   "No product tests or runtime binding executed."]})

    # Human-authored, source-scoped replacements: materialize them as review
    # candidates with fresh exact evidence. Never overwrite the recovered body.
    patchset=json.loads(pathlib.Path(__file__).with_name("record-patches-02.json").read_text())
    candidates=[]
    for patch in patchset["patches"]:
        key=patch["key"]
        pointer=tuple(patch["pointer"])
        before=originals[(key,pointer)]
        doc=recovered["S5"][key]
        if doc["body_sha256"]!=patch["body_sha256_before"] or before["source_sha256"]!=patch["source_sha256_before"] or before["path"]!=patch["path"]:
            raise RuntimeError("candidate anchor mismatch: "+key)
        current=source_cache[patch["path"]]
        if current is None or current_blob(patch["path"])!=patch["current_git_blob"]:
            raise RuntimeError("candidate source identity mismatch: "+key)
        lines=current.decode("utf-8").splitlines()
        candidate=dict(before)
        candidate.update(patch["fields"])
        for edit in patch.get("field_edits",[]):
            field=edit["field"]
            values=list(candidate[field])
            if values[edit["index"]]!=edit["before"]:
                raise RuntimeError("historical field mismatch: "+key+" "+field)
            values[edit["index"]]=edit["after"]
            candidate[field]=values
        for field, additions in patch.get("append_fields",{}).items():
            candidate[field]=list(candidate.get(field,[]))+additions
        if patch.get("evidence_mode") == "retain_exact_and_current_diff":
            historical, _ = exact(patch["path"], patch["source_sha256_before"],
                                  refs[(patch["path"],patch["source_sha256_before"])],
                                  before["git_blob_sha"])
            if historical is None or sha(historical) != patch["source_sha256_before"]:
                raise RuntimeError("historical source unavailable: "+key)
            old_lines=historical.decode("utf-8").splitlines()
            evidence={}
            for e in before.get("evidence",[]):
                if not isinstance(e,dict):
                    continue
                matches=matching_ranges(lines,e.get("quote"))
                old_range=(e.get("start_line"),e.get("end_line"))
                match=old_range if old_range in matches else matches[0] if len(matches)==1 else None
                if match is not None:
                    evidence[match]=line_evidence(lines,*match)
            # Include current context for every changed hunk. All excerpts are
            # taken from the pinned current bytes, never from the diff text.
            matcher=difflib.SequenceMatcher(None,old_lines,lines,autojunk=False)
            for group in matcher.get_grouped_opcodes(3):
                start,end=group[0][3],group[-1][4]
                if start<end:
                    evidence[(start+1,end)]=line_evidence(lines,start+1,end)
            if not evidence:
                raise RuntimeError("no current evidence: "+key)
            current_evidence=[evidence[r] for r in sorted(evidence)]
        else:
            current_evidence=[line_evidence(lines,*span) for span in patch["evidence_ranges"]]
        candidate.update(git_blob_sha=patch["current_git_blob"],source_sha256=sha(current),
                         source_bytes=len(current),line_count=len(lines),
                         evidence=current_evidence,runtime_status="NOT_RUN")
        candidates.append({"key":key,"pointer":list(pointer),"body_sha256_before":doc["body_sha256"],
                           "historical_record":before,"replacement":candidate,
                           "scope":"ONLY_THIS_RECORD","fresh_semantic_decision":"NOT_RUN"})
    # Verify the previously authored C33 replacement against exact source bytes.
    previous=json.loads(pathlib.Path(__file__).with_name("c33-01-record-delta.json").read_text())
    key=previous["key"]
    pointer=(previous["changed_record_index"],)
    before=originals[(key,pointer)]
    replacement=previous["replacement"]
    raw=source_cache[replacement["path"]]
    if sha(raw)!=replacement["source_sha256"] or current_blob(replacement["path"])!=replacement["git_blob_sha"]:
        raise RuntimeError("C33 candidate source mismatch")
    # Use current source lines rather than trusting previously transcribed quote text.
    lines=raw.decode("utf-8").splitlines()
    replacement=dict(replacement,evidence=[line_evidence(lines,i,i) for i in range(1,len(lines)+1)])
    candidates.insert(0,{"key":key,"pointer":list(pointer),"body_sha256_before":previous["body_sha256_before"],
                         "historical_record":before,"replacement":replacement,"scope":"ONLY_THIS_RECORD",
                         "fresh_semantic_decision":"NOT_RUN"})
    save(out/"record-candidates.json",{"schema":"genesis-record-candidates/v1","baseline":BASE,
                                      "candidates":candidates,"publication":"NOT_AUTHORIZED"})
    # Materialize complete top-level array drafts with exact unchanged record
    # text. Older differential envelopes stay scoped replacement packets.
    drafts=out/"body-candidates"
    drafts.mkdir(exist_ok=True)
    draft_index=[]
    by_key=collections.defaultdict(list)
    for candidate in candidates:
        by_key[candidate["key"]].append(candidate)
    decoder=json.JSONDecoder()
    for key,group in sorted(by_key.items()):
        raw=original_bodies[key]
        source=raw.decode("utf-8")
        parsed=json.loads(source)
        if not isinstance(parsed,list) or any(len(c["pointer"])!=1 or not isinstance(c["pointer"][0],int) for c in group):
            draft_index.append({"key":key,"state":"SCOPED_PACKET_ONLY","record_count":len(group)})
            continue
        if len({c["pointer"][0] for c in group})!=len(group):
            raise RuntimeError("duplicate body replacement")
        cursor=len(source)-len(source.lstrip())
        if source[cursor]!="[":
            raise RuntimeError("array draft start")
        cursor+=1
        spans=[]
        for idx,expected in enumerate(parsed):
            while source[cursor].isspace():
                cursor+=1
            start=cursor
            found,end=decoder.raw_decode(source,start)
            if found!=expected:
                raise RuntimeError("array record span mismatch")
            spans.append((start,end))
            cursor=end
            while source[cursor].isspace():
                cursor+=1
            if idx+1<len(parsed):
                if source[cursor]!=",":
                    raise RuntimeError("array separator")
                cursor+=1
        if source[cursor]!="]":
            raise RuntimeError("array end")
        changes={c["pointer"][0]:c for c in group}
        parts=[]
        cursor=0
        expected=list(parsed)
        for idx,(start,end) in enumerate(spans):
            parts.append(source[cursor:start])
            if idx in changes:
                c=changes[idx]
                if parsed[idx]!=c["historical_record"] or sha(raw)!=c["body_sha256_before"]:
                    raise RuntimeError("candidate body anchor mismatch")
                pad=source[source.rfind("\n",0,start)+1:start]
                if any(x not in " \t" for x in pad):
                    pad=""
                replacement=json.dumps(c["replacement"],ensure_ascii=False,indent=2)
                parts.append(replacement.replace("\n","\n"+pad))
                expected[idx]=c["replacement"]
            else:
                parts.append(source[start:end])
            cursor=end
        parts.append(source[cursor:])
        revised="".join(parts).encode("utf-8")
        if json.loads(revised)!=expected:
            raise RuntimeError("revised body equality failure")
        name=re.sub(r"[^A-Za-z0-9_.-]","_",key)+".json"
        (drafts/name).write_bytes(revised)
        draft_index.append({"key":key,"state":"DRAFT_PENDING_DELTA_REVIEW","file":name,
                            "body_sha256_before":sha(raw),"body_sha256_candidate":sha(revised),
                            "changed_indices":sorted(changes),"unchanged_records":len(parsed)-len(changes)})
    save(drafts/"index.json",{"schema":"genesis-body-candidates/v1","baseline":BASE,"documents":draft_index,
                              "publication":"NOT_AUTHORIZED","fresh_judgments":"NOT_RUN"})
    # Keep candidate deltas separate from older differential-body envelopes.
    # Verify untouched record occurrences and emit a scope-bound replacement map.
    summary={"schema":"genesis-delta-batch/v1","baseline":BASE,"source_records":len(record_rows),
             "record_states":dict(collections.Counter(r["state"] for r in record_rows)),
             "changed_source_units":len(source_list),
             "source_delta_states":dict(collections.Counter(r["state"] for r in source_list)),
             "changed_record_quote_coverage":dict(collections.Counter(r.get("quote_coverage") for r in record_rows if r["state"]=="REVIEW_SOURCE_RECORD_ONLY")),
             "historical_custody":dict(collections.Counter(r["state"] for r in custody)),
             "receipt_ref_counts":dict(collections.Counter("VERIFIED" if r["bytes_verified"] else "PENDING" for r in receipt_custody)),
             "documents_with_all_receipts":sum(all(r["bytes_verified"] for r in receipt_custody if r["lane"]==lane and r["key"]==key) and any(r["lane"]==lane and r["key"]==key for r in receipt_custody) for lane,key in specs),
             "candidate_records":len(candidates),"new_candidate_records":len(candidates)-1,
             "candidate_documents":len({c["key"] for c in candidates}),"publication":"NOT_AUTHORIZED"}
    save(out/"delta-batch-summary.json",summary)
    print(json.dumps(summary,ensure_ascii=False))
