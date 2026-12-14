#!/usr/bin/env python3
"""Final incremental evidence freeze; never create votes, runtime identities or a generation."""
import base64, collections, hashlib, io, json, pathlib, re, subprocess, sys, zipfile

PIN = "5d4a59032551d099ff99211f67faa308fcab3bd9"
TARGET = "7a32f2582a509f6507bf48c402d1bfb9f09e4410"
ROOT = "docs/atlas-genesis-requalification/merge-maintenance/20261213"
OP = pathlib.Path(sys.argv[3]) / "operator"
PUB = pathlib.Path(sys.argv[3]) / "review"
OP.mkdir(parents=True, exist_ok=True)
PUB.mkdir(parents=True, exist_ok=True)
def need(ok, message):
    if not ok:
        raise RuntimeError(message)
def digest(data):
    return hashlib.sha256(data).hexdigest()
def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args])
fetched = set()
def ensure(ref):
    need(bool(re.fullmatch("[0-9a-f]{40}", ref)), "not a fixed commit")
    if ref not in fetched:
        if subprocess.run(["git", "cat-file", "-e", ref+"^{commit}"], capture_output=True).returncode:
            git("fetch", "--no-tags", "--depth=1", "origin", ref)
        fetched.add(ref)
def read(ref, path):
    ensure(ref)
    return git("show", ref+":"+path)
def blob(ref, path):
    ensure(ref)
    return git("rev-parse", ref+":"+path).decode().strip()
def put(root, path, content):
    p = root/path
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(content)
def save(root, path, value):
    put(root, path, (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=True)+"\n").encode())
def fixed(path, oid):
    p = ROOT+"/"+path
    need(blob(PIN,p)==oid, "control input changed: "+p)
    return json.loads(read(PIN,p))
def archive(path, sha):
    raw = pathlib.Path(path).read_bytes()
    need(digest(raw)==sha, "original artifact digest differs")
    return zipfile.ZipFile(io.BytesIO(raw))
def pointer(obj, path):
    for item in path.split("/")[1:]:
        item=item.replace("~1","/").replace("~0","~")
        obj=obj[int(item)] if isinstance(obj,list) else obj[item]
    return obj
def tree(ref):
    ensure(ref)
    out={}
    for item in git("ls-tree","-r","-z",ref).split(b"\0"):
        if item:
            meta,path=item.split(b"\t",1)
            out[path.decode("utf-8","surrogateescape")]=":".join(meta.decode().split())
    return out
def body(loc):
    ref=loc["commit"]
    if "archive_path" in loc:
        p=loc["archive_path"]
        need(blob(ref,p)==loc["archive_git_blob"], "public archive blob drift")
        raw=read(ref,p)
        need(digest(raw)==loc["archive_sha256"], "public archive bytes drift")
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            need(z.namelist().count(loc["archive_member"])==1,"ambiguous public member")
            data=z.read(loc["archive_member"])
    else:
        p=loc["path"]
        need(blob(ref,p)==loc["git_blob"], "body blob drift "+p)
        data=read(ref,p)
        if loc.get("json_pointer"):
            data=pointer(json.loads(data),loc["json_pointer"]).encode("utf-8")
    if "body_sha256" in loc:
        need(digest(data)==loc["body_sha256"],"body digest drift")
    if "bytes" in loc:
        need(len(data)==loc["bytes"],"body size drift")
    return data

index=fixed("successor-index-115.json","e7e20a17c7c963f6b6b9c94f0e5a2c6186455081")
intake=fixed("final-review-intake.json","b5bac6ea4d92c69f0ac36fc903ded42324ffd130")
routes=fixed("source-route-overlay-final.json","c6981a1d7858d45db5e43717efbee4d30840d8d8")
pre=fixed("native-dependency-preflight.json","2ced6486ef8bb6ea56b873602f623dbfd3e80d76")
recovery=fixed("historical-receipt-recovery.json","c3ecbf5902db3db56c15841ef103fdf7ad26d8aa")
need(all(x["target"]==TARGET for x in [index,intake,routes,pre]),"mixed targets")
need(recovery["summary"]["verified_after"]==580 and recovery["summary"]["pending_after"]==0,"custody population drift")
bridge=archive(sys.argv[1],"38574e63452eea0bdb474853f3336a42b3561b5af6db5a36d63981294ba91d8b")
prior=archive(sys.argv[2],"f70f262980d38104fddc78bd369a1dc400130713dca44dc83efeef5cd6fd6f2e")
history=json.loads(bridge.read("document-impact.json"))
hist=history["documents"]
need(len(hist)==190 and not history["missing_packages"],"historical manifest population")
old_work={x["lane"]+":"+x["key"]:x for x in json.loads(prior.read("document-worklist.json"))}
need(set(old_work)==set(hist),"old custody worklist population")
now=tree(TARGET)
before=tree(routes["baseline"])
delta={p for p in now.keys()|before.keys() if now.get(p)!=before.get(p)}
by_path={x["path"]:x for x in routes["rows"]}
need(len(delta)==1032 and delta==set(by_path),"complete net diff drift")
for path,row in by_path.items():
    need(now.get(path)==row["current"] and before.get(path)==row["baseline"],"route blob drift "+path)

# First preserve the final successor and author-side literal patches as one enumerated review packet.
ledgers={}
for entry in index["ledgers"]:
    p=entry["path"]
    need(blob(PIN,p)==entry["git_blob"],"ledger identity drift")
    ledgers[p]=json.loads(read(PIN,p))
need(len(ledgers)==19,"ledger count")
document_ids={d["id"] for d in index["documents"]}
need(len(document_ids)==70 and document_ids<=hist.keys(),"successor population")
intake_keys={d["key"]:d for d in intake["documents"]}
all_events=set()
pin_rows=[]
for d in index["documents"]:
    ident=d["id"]
    dest="documents/"+ident.replace(":","-")
    initial=body(d["original_prepared_base"])
    final=body(d["latest"])
    need(intake_keys[d["key"]]["git_blob"]==d["latest"]["git_blob"],"intake identity drift "+ident)
    put(PUB,dest+"/base.txt",initial)
    put(PUB,dest+"/successor.txt",final)
    events=[]
    previous=None
    for e in d["events"]:
        event=e["event"]
        need(event not in all_events,"duplicate event")
        all_events.add(event)
        p=e["ledger"]
        patch=pointer(ledgers[p],e["pointer"])
        need(patch["key"]==d["key"],"wrong patch target")
        b=body(e["base"])
        if previous is not None:
            need(digest(b)==previous,"discontinuous exact body chain")
        else:
            need(b==initial,"first base drift")
        o=e["output"]
        need(blob(PIN,o["path"])==o["git_blob"],"output blob drift")
        successor=read(PIN,o["path"])
        need(len(successor)==o["bytes"],"output size drift")
        previous=digest(successor)
        # Retain the original author delta fields, not a peer's decision or an oracle.
        public_fields={k:patch[k] for k in ("key","anchor","patch","insert_after","insert_text","remove_text","move","source_refs","prs","target","output","old_bytes_preserved","reversal_exact") if k in patch}
        events.append({"identity":e,"author_delta":public_fields,"base_sha256":digest(b),"successor_sha256":previous,"new_decision":"NOT_ISSUED"})
    need(previous==digest(final),"final successor not last chain result")
    save(PUB,dest+"/lineage.json",{"id":ident,"historical_body_sha256":hist[ident]["body_sha256"],"base_sha256":digest(initial),"successor_sha256":digest(final),"events":events,"decision":"NOT_ISSUED"})
need(len(all_events)==115,"event count drift")

# Enumerate exact source bytes from author-cited pins only; do not collect unrelated corpus.
seen=set()
for row in index["source_pin_index"]:
    p=row["path"]
    need("oracle" not in p.lower() and not p.startswith("modules/atlas/docs/design/genesis-chatgpt-results/"),"unexpected reserved/corpus source pin")
    need(now.get(p,"").split(":")[-1]==row["current"]["git_blob"],"current pin drift "+p)
    for ref in [row["current"],*row["recorded_pins"]]:
        key=(ref["commit"],p)
        if key in seen:
            continue
        seen.add(key)
        need(blob(ref["commit"],p)==ref["git_blob"],"source object drift")
        data=read(ref["commit"],p)
        name="sources/"+digest((ref["commit"]+"\0"+p).encode())+".txt"
        put(PUB,name,data)
        pin_rows.append({"commit":ref["commit"],"path":p,"git_blob":ref["git_blob"],"sha256":digest(data),"bytes":len(data),"packet_path":name})
save(PUB,"source-locators.json",pin_rows)
s=index["structured_overlay"]
need(blob(s["commit"],s["path"])==s["git_blob"],"overlay drift")
put(PUB,"structured-overlay.json",read(s["commit"],s["path"]))

# Cross the complete 1,032-path net diff with actual historical explicit paths and membership selectors.
direct=collections.defaultdict(set)
membership=collections.defaultdict(set)
for ident,d in hist.items():
    for p in set(d["paths"])|set(d.get("post_C_direct_paths",[])):
        direct[p].add(ident)
    for selector in d["membership_selectors"]:
        if selector.startswith("members:"):
            membership[selector[8:].rstrip("/")].add(ident)
paths_by_doc=collections.defaultdict(list)
rows=[]
for p in sorted(delta):
    row=by_path[p]
    hit=set(direct[p])
    members={ident for prefix,ids in membership.items() if p==prefix or p.startswith(prefix+"/") for ident in ids}
    for ident in hit|members:
        paths_by_doc[ident].append(p)
    category=("DIRECT_AND_MEMBERSHIP" if hit and members else "DIRECT" if hit else "MEMBERSHIP_PREFIX_CANDIDATE" if members else "NO_EXACT_HISTORICAL_ROUTE")
    rows.append({"path":p,"before":before.get(p),"current":now.get(p),"family":row["family"],"role":row["role"],"previous_disposition":row["disposition"],"exact_document_routes":sorted(hit),"membership_prefix_candidates":sorted(members),"route_class":category,"materiality":"OPEN_UNLESS_EXACT_CLAIM_DISPOSITION_ALREADY_RECORDED"})
residual=[x for x in rows if x["previous_disposition"]=="SEGREGATED_FAMILY_SCOPE"]
need(len(residual)==474,"residual population drift")
save(OP,"source-impact-reconciliation.json",{"target":TARGET,"rows":rows,"summary":{"paths":len(rows),"segregated_paths":len(residual),"segregated_by_exact_route":dict(collections.Counter(x["route_class"] for x in residual)),"segregated_by_family":dict(collections.Counter(x["family"] for x in residual))},"limits":["Git path and prefix hits are candidate input impact, not semantic or native membership equality.","No historical approval is invalidated or extended by path intersection alone."]})
# Retrieve exact original manifest entries, preserving historical scope and receipt locators only.
packages={}
for lane,receipt in history["package_receipts"].items():
    if lane!="S5":
        raw=read(receipt["pin"],receipt["path"])
    else:
        root=receipt["archive"]
        meta=json.loads(read(receipt["pin"],root+"/status.json"))["archive"]
        chunks=[]
        for part in meta["parts"]:
            name=part.get("file",part.get("name"))
            need(pathlib.PurePosixPath(name).name==name,"unsafe archive part")
            encoded=read(receipt["pin"],root+"/"+name)
            if part.get("encoded_sha256"):
                need(digest(encoded)==part["encoded_sha256"],"archive part encoding drift")
            obj=json.loads(encoded)
            chunk=base64.b64decode(obj["data"],validate=True)
            need(digest(chunk)==obj["sha256"] and len(chunk)==obj["bytes"],"archive part drift")
            chunks.append(chunk)
        raw_archive=b"".join(chunks)
        need(digest(raw_archive)==receipt["archive_sha256"],"S5 archive drift")
        with zipfile.ZipFile(io.BytesIO(raw_archive)) as z:
            need(z.namelist().count(receipt["member"])==1,"S5 manifest ambiguity")
            raw=z.read(receipt["member"])
    need(digest(raw)==receipt["sha256"],"historical manifest identity differs")
    package=json.loads(raw)
    need(len(package["artifacts"])==receipt["count"],"historical package count differs")
    for item in package["artifacts"]:
        packages[lane+":"+item["key"]]=item
need(set(packages)==set(hist),"historical package keys differ")
incoming=[]
for row in pre["incoming_predecessors"]:
    ident=row["id"]
    item=packages[ident]
    need(item["body"]["sha256"]==hist[ident]["body_sha256"],"historical body identity differs")
    statuses=[]
    for ref in item.get("source_refs",[]):
        if not isinstance(ref,dict) or not isinstance(ref.get("path"),str):
            statuses.append({"state":"UNRESOLVED_OR_NON_FILE_REFERENCE"})
            continue
        p=ref["path"]
        oid=ref.get("git_blob_sha",ref.get("git_blob"))
        actual=now.get(p,"").split(":")[-1] or None
        historical_only=p not in before and p not in now
        state=("HISTORICAL_CUSTODY_ONLY_NOT_CURRENT_TREE" if historical_only else "EXACT_CURRENT_GIT_BLOB_MATCH" if oid and oid==actual else "CURRENT_SOURCE_DRIFT_OR_MISSING_PIN")
        statuses.append({"path":p,"historical_commit":ref.get("commit"),"historical_blob":oid,"current_blob":actual,"state":state})
    work=old_work[ident]
    incoming.append({"id":ident,"required_by":row["required_by"],"historical_body":item["body"],"historical_manifest_receipt":history["package_receipts"][hist[ident]["lane"]],"historical_receipt_reference_count":len(work.get("historical_receipts",[])),"source_states":dict(collections.Counter(x["state"] for x in statuses)),"sources":statuses,"net_paths_candidate":sorted(paths_by_doc[ident]),"membership_selectors":hist[ident]["membership_selectors"],"historical_build_dependencies":hist[ident]["build_dependencies"],"native_result_identity":None,"native_input_identity":None,"state":"EXACT_HISTORICAL_MANIFEST_LOCATED_CURRENT_APPLICABILITY_OPEN"})
need(len(incoming)==50,"incoming predecessor population")
save(OP,"incoming-predecessors.json",{"target":TARGET,"rows":incoming,"summary":{"count":50,"with_net_path_candidates":sum(bool(x["net_paths_candidate"]) for x in incoming),"with_direct_source_drift":sum(x["source_states"].get("CURRENT_SOURCE_DRIFT_OR_MISSING_PIN",0)>0 for x in incoming),"with_membership_selectors":sum(bool(x["membership_selectors"]) for x in incoming),"native_identities_assigned":0},"limits":["Historical manifests are exact original locators, not current runtime result/input identities. No oracle member opened.","Receipt custody already recovered; do not rejudge unchanged claims."]})
save(PUB,"review-scope.json",{"target":TARGET,"campaign":PIN,"reviewers":["/root/resume_j1","/root/resume_j2"],"instructions":["Review only changed claims in the enumerated packet and their actual applicability. Preserve original scoped decisions, holds and gaps.","Independently report PASS/HOLD/NOT_APPLICABLE per delta with exact identity, supporting source locator and affected predecessors. No edits, product execution, reserved oracle, peer decisions or invented runtime binding.","Prepared bases are not newly accepted. The operator-only routing and predecessor inventory do not grant admission."],"native_binding":"NOT_RUN","semantic_votes":0})
summary={"schema":"genesis.incremental-final-preflight/v1","target":TARGET,"campaign":PIN,"successors":len(document_ids),"patch_events":len(all_events),"source_pin_tuples":len(seen),"route_paths":len(rows),"segregated_paths":len(residual),"segregated_by_exact_route":dict(collections.Counter(x["route_class"] for x in residual)),"historical_receipt_refs":580,"incoming_predecessors":len(incoming),"incoming_with_net_path_candidates":sum(bool(x["net_paths_candidate"]) for x in incoming),"incoming_with_direct_source_drift":sum(x["source_states"].get("CURRENT_SOURCE_DRIFT_OR_MISSING_PIN",0)>0 for x in incoming),"native_prepared":False,"native_binding":False,"semantic_votes":0,"publication":False,"cursor_advanced":False,"product_tests_repeated":0}
manifest=[]
for p in sorted(PUB.rglob("*")):
    if p.is_file():
        data=p.read_bytes()
        manifest.append({"path":str(p.relative_to(PUB)),"bytes":len(data),"sha256":digest(data)})
save(PUB,"manifest.json",{"schema":"genesis.final-public-review-manifest/v1","target":TARGET,"campaign":PIN,"reviewers":["/root/resume_j1","/root/resume_j2"],"files":manifest,"self_excluded":True})
summary["public_files"]=len(manifest)
summary["public_manifest_sha256"]=digest((PUB/"manifest.json").read_bytes())
save(OP,"summary.json",summary)
print(json.dumps(summary,sort_keys=True))
