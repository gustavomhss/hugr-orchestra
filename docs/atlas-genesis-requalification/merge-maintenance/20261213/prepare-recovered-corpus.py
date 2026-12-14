#!/usr/bin/env python3
"""Prepare-only, isolated recovery carrier. No approval, publication, or activation.

Archived evidence is rehomed by exact bytes into a local Git capture commit, never
restored over a current source path. A removed live input is represented explicitly
as historical material plus an absence witness and a current membership. The S3
research skill uses its verified current owner and its changed live file.
This is a proposed transport representation, not an acceptance of its applicability.
"""
import collections, gzip, hashlib, json, os, pathlib, re, subprocess, sys, tarfile, zipfile
from importlib.machinery import SourceFileLoader

h=SourceFileLoader("custody",str(pathlib.Path(__file__).parent/"recover-import-custody.py")).load_module()
SOURCE=h.SOURCE
DELIVERY="ea3e3d732a793d7fa0662f59844a4b0996c57851"
RUNTIME=h.RUNTIME
P="genesis-import-capture"
LANES=("S1","S2","S3","S4","S5")
INPUTS={
 "transports.zip":"60c79a10b904b67a543e6f00a1f30d0375db601278dcabac634d17bb0a7683cb",
 "historical.zip":"b1a75432e2bba53d71b1abc79d173b01caf558150b41fc131766fe2e4f8e5df0",
 "custody.zip":"1a30aa3656e49bb69b45168929cdda90fb3df19c7026c41644af28893e96ed5a",
 "runtime.zip":"e462cbb86efbcf1f2c58de0c85bc779cf765c8a6590f047d8a03202b5a581b77"}
CAP=2*1024*1024
def need(ok,msg):
    if not ok:raise RuntimeError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def put(root,path,b):
    need(h.safe(path),"unsafe relative path")
    p=root/path;p.parent.mkdir(parents=True,exist_ok=True)
    if p.exists():need(p.read_bytes()==b,"capture path collision "+path)
    else:p.write_bytes(b)
def js(obj):return (json.dumps(obj,sort_keys=True,indent=2,ensure_ascii=False)+"\n").encode()
def gitroot(root,*args):return h.git("-C",str(root),*args)
def is_history(path):
    return path.startswith(("modules/atlas/docs/design/genesis-chatgpt-results/","docs/atlas-genesis-requalification/",".orchestra/skills/execute-genesis/"))
def refpath(ref):return ref.get("path",ref.get("payload_path"))
def keypath(key):return key.split(":",1)[1]

# Reproduce the original evidence commit exactly. Only the S3 transport supersedes
# its generated fallback selector, keeping the failed proposal auditable.
PREVIOUS_CAPTURE="04b15c7f068e1aad760436288e1e6912228e000d"
PREVIOUS_FILES={
    "S1":"1fe746af9ef21b0848a760b68924cc2a8b701568476b677fe819d35122348292",
    "S2":"78dad8cbf15dd03933dd14b3d0bd807d9f9e41e318d52c4ab02ef809ab2e6f0a",
    "S4":"b7417504cdeb2f3ebcba6e7fad8af0e61a81b930193f6d9038702d16f92fde76",
    "S5":"b92199899fe2dbe95abcd8e71149e73a6840579a6bcf028ae00edd111e07684e",
}

def scope_relocated_skill(packmap,records,original,current_ref,work):
    old="packages/jimmy-specialist/skills/jimmy-web-research/SKILL.md"
    current="modules/specialists/jimmy/skills/jimmy-web-research/SKILL.md"
    mapping="docs/architecture/source-paths.md"
    owner="members:modules/specialists/jimmy"
    fallback="members:packages"
    targets={"s3-l1-integrations","s3-l2-integrations","s3-l2-maestro","s3-l3-flows",
             "s3-l4-entry","s3-l4-maintenance","s3-l4-operational","s3-l4-ownership"}
    previous=h.read(h.OLD,old)
    refs=[current_ref(current),current_ref(mapping)]
    need(previous and h.blob(previous)=="250c39cf6a16f44713a37780aa9b21f7fd8682b3","prior skill")
    need([r["git_blob_sha"] for r in refs]==["e54e5b48c551b4e26283337de5e48d3f94c7ce5a",
         "741b975c81e27684404caca417c78862a5ea9304"],"skill or relocation map drift")
    heading=b"## Read the actual object"
    guidance=b"For .NET, C#, Azure and Microsoft SDKs, prefer Microsoft Learn reference pages for the exact framework/package version. Maestro can connect the optional `microsoft-learn` MCP preset and provide a narrow cited excerpt. Use that server only if its tools are actually advertised to you; otherwise keep the native research/capture path and search the official source. A connected server never expands this seat's tool or evidence-retention permissions. Keep source URL, applicable version and retrieval date with the evidence."
    need(previous.replace(heading,guidance+b"\n\n"+heading,1)==(work/current).read_bytes(),"unexpected skill delta")
    rows=[(r["id"],x) for r in records for x in r["absent_inputs"] if x["current_selector"]==fallback]
    need(len(rows)==len(targets) and {k for k,x in rows}=={"S3:"+k for k in targets}
         and all(x["old_key"]=="file:"+old for k,x in rows),"unrelated fallback selector")
    draft={a["key"]:a for a in original["artifacts"]}
    pack=packmap["S3"]
    limitation=("The archived members:packages proposal for "+old+" is superseded by "+owner+
                ". The old path's absence is pinned to the Git cut. Check later merges for its reintroduction outside this live selector.")
    pack["known_limits"].append(limitation)
    changed=set()
    for art in pack["artifacts"]:
        key=art["key"]
        if key not in targets:continue
        inputs=art["input_keys"]
        need(fallback not in draft[key]["input_keys"] and inputs.count(fallback)==1,"original selector protected")
        need(any(r["path"]==old and r["git_blob_sha"]==h.blob(previous) for r in draft[key]["source_refs"])
             and "file:"+P+"/objects/"+sha(previous) in inputs,"archived skill missing")
        inputs.remove(fallback)
        if owner not in inputs:inputs.append(owner)
        for ref in refs:
            matches=[r for r in art["source_refs"] if r["path"]==ref["path"]]
            need(not matches or matches==[ref],"source collision")
            if not matches:art["source_refs"].append(ref)
            live="file:"+ref["path"]
            if live not in inputs:inputs.append(live)
        art["evidence"].append(mapping+" maps the specialist directory to its current owner. "+current+
                               " adds only conditional Microsoft Learn guidance to the captured prior skill.")
        art["gaps"].append(limitation)
        changed.add(key)
    need(changed==targets and all(fallback not in a["input_keys"] for p in packmap.values() for a in p["artifacts"]),"relocation scope")
    return {"prior_path":old,"live_path":current,"live_owner":owner,"entries":sorted(changed),"map":mapping}

def main():
    src=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(sys.argv[2]).resolve()
    out.mkdir(parents=True,exist_ok=False)
    for f,d in INPUTS.items():need(sha((src/f).read_bytes())==d,"archive identity "+f)
    work=src/"carrier"
    h.git("worktree","add","--detach",str(work),SOURCE)
    need(gitroot(work,"rev-parse","HEAD").decode().strip()==SOURCE and not gitroot(work,"status","--porcelain"),"clean product cut")
    tree=h.tree(SOURCE);oldtree=h.tree(h.OLD)
    # Archive exact reference bytes; no reference content is sent to a model or executed.
    with zipfile.ZipFile(src/"transports.zip") as z,zipfile.ZipFile(src/"historical.zip") as hist,zipfile.ZipFile(src/"custody.zip") as cust:
        for f in (z,hist,cust):
            need(f.testzip() is None and len(f.namelist())==len(set(f.namelist())),"archive CRC or duplicate")
        delta=json.loads(z.read("input-delta.json"));missing={r["key"]:r for r in delta["unresolved"]}
        need(len(missing)==48 and delta["source"]==SOURCE,"remaining-key population")
        refs=json.loads(cust.read("reference-index.json"))["rows"]
        material={r["key"]:r for r in json.loads(hist.read("historical-input-material.json"))["rows"]}
        need(len(refs)==843 and all(r["object"] for r in refs) and len(material)==266,"historical custody population")
        indexed={(r["path"],r["sha256"],r["commit"]):r for r in refs}
        objectsets={archive:{n for n in archive.namelist() if n.startswith("objects/")} for archive in (hist,cust)}
        def object_bytes(d):
            need(re.fullmatch("[0-9a-f]{64}",d) is not None,"object digest")
            name="objects/"+d
            for archive in (cust,hist):
                if name in objectsets[archive]:
                    raw=archive.read(name);need(sha(raw)==d,"historical bytes")
                    return raw
            raise RuntimeError("missing historical object "+d)
        provenance=[]; capture_sources={}
        def capture(raw,origin,source=False):
            digest=sha(raw)
            path=P+"/objects/"+digest
            need(len(raw)<=CAP,"historical input exceeds native input cap")
            put(work,path,raw)
            provenance.append({"capture_path":path,"sha256":digest,"bytes":len(raw),"git_blob":h.blob(raw),"origin":origin})
            if source:capture_sources[path]=(h.blob(raw),digest)
            return path
        def historical_ref(ref):
            path=refpath(ref);digest=ref["sha256"];pin=ref.get("commit")
            row=indexed.get((path,digest,pin))
            need(row is not None and row["object"]==digest,"reference custody unavailable "+path)
            if pin:need(row["state"]=="EXACT_PIN_VERIFIED","original pin unproven "+path)
            dest=capture(object_bytes(digest),{"kind":"original_exact_reference","reference":ref},False)
            return {"payload_path":dest,"sha256":digest}
        def current_ref(path):
            need(path in tree and tree[path][0] in ("100644","100755") and tree[path][1]=="blob","current source not regular "+path)
            raw=(work/path).read_bytes()
            need(len(raw)<=CAP and h.blob(raw)==tree[path][2],"current source identity "+path)
            return {"commit":SOURCE,"path":path,"git_blob_sha":tree[path][2],"sha256":sha(raw)}
        def parent_for(path):
            p=pathlib.PurePosixPath(path).parent
            while p.parts:
                rel=p.as_posix()
                if (work/rel).is_dir() and any(x.startswith(rel+"/") for x in tree):return rel
                p=p.parent
            raise RuntimeError("no existing tracked parent "+path)
        def absent_witness(key):
            path=keypath(key)
            need(key in missing and not (work/path).exists() and path not in tree,"not absent at source "+key)
            parent=parent_for(path)
            need(not any(x==path or (key.startswith("members:") and x.startswith(path+"/")) for x in tree),"tracked key not absent")
            datum={"schema":"genesis.recovered-transport-absence-witness/v1","source_revision":SOURCE,"prior_source_revision":h.OLD,
                   "key":key,"current_tracked_absence":True,"current_membership_selector":"members:"+parent,
                   "old_git_blob":oldtree[path][2] if path in oldtree else None,
                   "original_disposition":missing[key],"limits":["Historical path is not live implementation.","No semantic replacement is inferred.","Membership detects changes in the containing tracked/nonignored directory; the witness records the pinned Git absence, not arbitrary filesystem state."]}
            if key.startswith("members:"):
                datum["old_tracked_members"]=[p for p in sorted(oldtree) if p.startswith(path+"/")]
            p=capture(js(datum),{"kind":"new_pinned_absence_witness","key":key,"source":SOURCE},True)
            return p,"members:"+parent
        packmap={}; transformations=[]
        for lane in LANES:
            pack=json.loads(z.read(lane+"/native-package.draft.json"));original_protocol=pack["protocol_ref"]
            pack["protocol_ref"]=historical_ref(original_protocol)
            pack["contract"]["oracle_ref"]=historical_ref(pack["contract"]["oracle_ref"])
            pack["package_state"]="RECOVERED_CAPTURE_PREPARE_ONLY"
            pack["known_limits"]+=["This is a proposed isolated transport, not an approved or active generation. Historical evidence has its own capture paths. Removed product paths are explicitly historical, with pinned Git absence witnesses and containing memberships, not re-created live files. Historical review references do not approve updated results."]
            for art in pack["artifacts"]:
                ident=lane+":"+art["key"]; old_inputs=list(art["input_keys"]); old_refs=list(art["source_refs"])
                exact=collections.defaultdict(set); new_refs=[]; newkeys=[]; record={"id":ident,"historical_source_refs":[],"historical_inputs":[],"absent_inputs":[]}
                # Rehome historical producer/recipe/review/oracle bytes without claiming new decisions.
                for field in ("recipe_ref","producer_request_ref","producer_response_ref"):
                    old=art[field];new=historical_ref(old);art[field]=new;exact[refpath(old)].add(refpath(new))
                for field in ("semantic_review_refs","runtime_receipt_refs"):
                    newlist=[]
                    for old in art[field]:
                        new=historical_ref(old);newlist.append(new);exact[refpath(old)].add(refpath(new))
                    art[field]=list({(refpath(x),x["sha256"]):x for x in newlist}.values())
                exact[refpath(original_protocol)].add(refpath(pack["protocol_ref"]))
                for old in old_refs:
                    p=old["path"]; k="file:"+p
                    if not is_history(p) and k not in missing:
                        current=current_ref(p)
                        need(current["sha256"]==old["sha256"] and current["git_blob_sha"]==old["git_blob_sha"],"current source drift "+ident+":"+p)
                        new_refs.append(current);continue
                    raw=h.read(old["commit"],p)
                    if raw is None or sha(raw)!=old["sha256"]:
                        row=indexed.get((p,old["sha256"],old["commit"]))
                        need(row is not None or k in missing,"source custody missing "+p)
                        raw=object_bytes(old["sha256"])
                    need(sha(raw)==old["sha256"] and h.blob(raw)==old["git_blob_sha"],"historical source identity "+p)
                    dest=capture(raw,{"kind":"original_source_ref","reference":old,"entry":ident},True)
                    exact[p].add(dest)
                    new_refs.append({"commit":"CAPTURE","path":dest,"git_blob_sha":h.blob(raw),"sha256":sha(raw)})
                    record["historical_source_refs"].append({"original":old,"capture":dest})
                for key in old_inputs:
                    p=keypath(key)
                    if key in missing:
                        witness,selector=absent_witness(key);newkeys.extend(("file:"+witness,selector))
                        oid,digest=capture_sources[witness]
                        new_refs.append({"commit":"CAPTURE","path":witness,"git_blob_sha":oid,"sha256":digest})
                        paths=sorted(exact[p])
                        if key.startswith("file:") and not paths:
                            raw=h.read(h.OLD,p)
                            need(raw is not None and p in oldtree and h.blob(raw)==oldtree[p][2],"removed input original bytes unavailable "+p)
                            paths=[capture(raw,{"kind":"old_tree_input_material","commit":h.OLD,"path":p,"native_original_version":"NOT_ESTABLISHED"})]
                        newkeys.extend("file:"+x for x in paths)
                        if missing[key].get("state")=="PINNED_RUNTIME_OR_HISTORICAL_PATH_NOT_LIVE":
                            # The shipped runtime is present and separately pinned; historical source/tests are not asserted to be current source.
                            for f in ("apps/cli/script/genesis/runtime.json","apps/cli/script/genesis/runtime.js.gz"):
                                new_refs.append(current_ref(f));newkeys.append("file:"+f)
                        record["absent_inputs"].append({"old_key":key,"witness":witness,"current_selector":selector,"historical_payloads":paths})
                        continue
                    if key.startswith("file:") and (is_history(p) or p in exact):
                        paths=sorted(exact[p])
                        if not paths:
                            row=material.get(key)
                            need(row is not None and row["candidates"],"historical input material missing "+key)
                            if len(row["candidates"])==1:digest=row["candidates"][0]["sha256"]
                            else:digest=row["material_selection"]["sha256"]
                            paths=[capture(object_bytes(digest),{"kind":"historical_input_material","old_key":key,"entry":ident,"original_native_version":"NOT_ESTABLISHED"})]
                        newkeys.extend("file:"+x for x in paths)
                        record["historical_inputs"].append({"old_key":key,"payloads":paths})
                        continue
                    newkeys.append(key)
                newkeys.append("file:"+refpath(art["recipe_ref"]))
                newkeys.extend("file:"+x["path"] for x in new_refs)
                # Retain the precise original lineage per artifact; the newly created capture record is a source
                # of the transport transformation, not evidence that the body is semantically current.
                if record["absent_inputs"] or record["historical_inputs"] or record["historical_source_refs"]:
                    recbytes=js(record);recpath=capture(recbytes,{"kind":"recovered_transport_lineage","entry":ident},True)
                    oid,digest=capture_sources[recpath]
                    new_refs.append({"commit":"CAPTURE","path":recpath,"git_blob_sha":oid,"sha256":digest})
                    newkeys.append("file:"+recpath)
                    art["evidence"].append("Recovery lineage payload "+recpath+" SHA-256 "+digest+". Exact historical references are retained; no new semantic verdict is implied.")
                    art["authority"]["basis"]+="; Recovered isolated transport; the current product source cut is "+SOURCE+". Historical source captures are bounded historical evidence, not live code. Prior approvals are not approvals of this new candidate."
                if record["absent_inputs"]:
                    art["gaps"].append("At the pinned product source cut these original live paths are absent: "+", ".join(x["old_key"] for x in record["absent_inputs"])+". The corresponding prior claims are historical; no successor implementation equivalence is asserted. Current applicability and binding require real evaluation.")
                # Every original body/graph remains byte-identical. Do not create synthetic review refs.
                art["input_keys"]=list(dict.fromkeys(newkeys))
                art["source_refs"]=list({x["path"]:x for x in new_refs}.values())
                need(art["source_refs"],"empty source list after transformation "+ident)
                body=z.read(lane+"/"+art["body"]["path"])
                need(sha(body)==art["body"]["sha256"] and len(body)==art["body"]["byte_length"],"body drift")
                put(work,P+"/"+lane+"/"+art["body"]["path"],body)
                transformations.append(record)
            packmap[lane]=pack
        overlay=z.read("platform200-source-overlay.json")
        put(work,P+"/platform200-source-overlay.json",overlay)
        # Capture the exact archive-origin ledger (operator only) in a real, unpushed Git commit.
        # No product file is added, removed, or overwritten.
        capture_manifest={"schema":"genesis.recovered-transport-capture/v1","source_revision":SOURCE,"delivery":DELIVERY,
            "source_archives":INPUTS,"objects":provenance,"transformations":transformations,
            "semantic_authority":"NOT_ISSUED","native_binding":"NOT_ISSUED","publication":False}
        put(work,P+"/capture-provenance.json",js(capture_manifest))
        gitroot(work,"add","-f","--",P)
        env=dict(os.environ,GIT_AUTHOR_NAME="Genesis import capture",GIT_AUTHOR_EMAIL="genesis-capture@example.invalid",
                 GIT_COMMITTER_NAME="Genesis import capture",GIT_COMMITTER_EMAIL="genesis-capture@example.invalid",
                 GIT_AUTHOR_DATE="2026-12-14T00:00:00Z",GIT_COMMITTER_DATE="2026-12-14T00:00:00Z")
        subprocess.run(["git","-C",str(work),"-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null","commit","--no-verify","-m","Record isolated recovered evidence capture; no approvals"],env=env,check=True,stdout=subprocess.DEVNULL)
        capture_commit=gitroot(work,"rev-parse","HEAD").decode().strip()
        changed=gitroot(work,"diff","--name-only","-z",SOURCE,capture_commit).decode().split("\0")
        need(all(not x or x.startswith(P+"/") for x in changed),"product tree modified")
        need(gitroot(work,"rev-parse","HEAD^").decode().strip()==SOURCE,"unexpected capture parent")
        need(capture_commit==PREVIOUS_CAPTURE,"original evidence capture drift")
        relocation=scope_relocated_skill(packmap,transformations,json.loads(z.read("S3/native-package.draft.json")),current_ref,work)
        # Source refs to capture objects point to the actual local Git commit, not invented locators.
        for lane,pack in packmap.items():
            for art in pack["artifacts"]:
                for ref in art["source_refs"]:
                    if ref["commit"]=="CAPTURE":
                        ref["commit"]=capture_commit
                        need(gitroot(work,"rev-parse",capture_commit+":"+ref["path"]).decode().strip()==ref["git_blob_sha"],"capture source Git identity")
            put(work,P+"/"+lane+"/native-package.json",js(pack))
        # All five transports are supplied as untracked prepared payloads in the isolated carrier.
        # They are not included in the capture commit to avoid self-referential source references.
        receipt={"schema":"genesis.recovered-prepare-receipt/v1","source_revision":SOURCE,"capture_commit":capture_commit,
            "s3_relocation":relocation,"carrier_path":str(work),"documents":sum(len(x["artifacts"]) for x in packmap.values()),
            "removal_witness_keys":len(missing),"affected_removed_input_entries":sum(bool(r["absent_inputs"]) for r in transformations),
            "historical_material_transformations":sum(bool(r["historical_inputs"] or r["historical_source_refs"]) for r in transformations),
            "approvals":0,"publication":False,"activation":False}
        need(receipt["documents"]==190 and receipt["affected_removed_input_entries"]==28,"scope")
        put(out,"capture-receipt.json",js(receipt))
        # Keep a portable exact capture commit; all original objects are in Git, no new reviews.
        gitroot(work,"bundle","create",str(out/"isolated-capture.bundle"),"HEAD","^"+SOURCE)
        for lane in LANES:put(out,"transports/"+lane+".json",js(packmap[lane]))
    # Exact runtime release, verified against shipped implementation hashes.
    release=src/"runtime-release";release.mkdir()
    with zipfile.ZipFile(src/"runtime.zip") as z:
        need(set(z.namelist())=={"genesis-evaluation-runtime.tar.gz","runtime-identity.json","runtime-metadata.json","checksums.sha256"},"runtime archive members")
        for n in z.namelist():put(release,n,z.read(n))
    meta=json.loads((release/"runtime-metadata.json").read_bytes())
    need(meta["source_revision"]==RUNTIME,"runtime revision")
    for row in (release/"checksums.sha256").read_text().splitlines():
        digest,name=row.split(None,1);name=name.strip().lstrip("*")
        need(h.safe(name) and sha((release/name).read_bytes())==digest,"runtime member digest")
    rt=src/"runtime";rt.mkdir()
    with tarfile.open(release/"genesis-evaluation-runtime.tar.gz") as t:t.extractall(rt,filter="data")
    bun=rt/"bin/bun";atlas=rt/"modules/atlas"
    need(sha(bun.read_bytes())==meta["bun_sha256"],"Bun pin")
    pin=json.loads((work/"apps/cli/script/genesis/runtime.json").read_bytes())
    need(pin["revision"]==RUNTIME and sha(gzip.decompress((work/"apps/cli/script/genesis/runtime.js.gz").read_bytes()))==pin["sha256"],"shipped bundle identity")
    for field in ("adapter","format","io","binding"):
        name="genesis-native"+("" if field=="adapter" else "-"+field)+".ts"
        p=atlas/"packages/adapter-io/src"/name
        need(sha(p.read_bytes())==pin["implementation"][field],"native implementation pin "+name)
    guard_env=dict(os.environ,PATH=str(bun.parent)+os.pathsep+os.environ["PATH"])
    subprocess.run([str(bun),"run","check:guards","--base","origin/dev"],env=guard_env,check=True)
    results=[]
    # Execute the original, unmodified prepareNativePackage function. It writes CAS only.
    code="""import { prepareNativePackage } from "./packages/adapter-io/src/genesis-native.ts";
const p=prepareNativePackage(process.env.GENESIS_ROOT!,process.env.GENESIS_PACKAGE!);
await Bun.write(process.env.GENESIS_OUTPUT!,JSON.stringify(p));
console.log(JSON.stringify({candidate_id:p.candidate_id,entries:p.candidate.entries.length,scope:p.candidate.scope}));
"""
    for lane in LANES:
        dest=out/(lane+".candidate.json")
        env=dict(os.environ,GENESIS_ROOT=str(work),GENESIS_PACKAGE=P+"/"+lane+"/native-package.json",GENESIS_OUTPUT=str(dest))
        p=subprocess.run([str(bun),"-e",code],cwd=atlas,env=env,capture_output=True,text=True,timeout=600)
        if p.returncode==0:
            row=json.loads(p.stdout.strip().splitlines()[-1]);row.update({"lane":lane,"status":"PREPARED","candidate_sha256":sha(dest.read_bytes())})
            prepared=json.loads(dest.read_bytes())
            candidate=prepared["candidate"]
            need(candidate["observed_head"]==capture_commit and candidate["source_revision"]==SOURCE
                 and candidate["scope"]==packmap[lane]["scope"] and candidate["transport"]["sha256"]==sha(js(packmap[lane]))
                 and [x["key"] for x in candidate["entries"]]==[x["key"] for x in packmap[lane]["artifacts"]],"native candidate mismatch "+lane)
            if lane in PREVIOUS_FILES:need(row["candidate_sha256"]==PREVIOUS_FILES[lane],"previous candidate drift "+lane)
        else:
            row={"lane":lane,"status":"NATIVE_PREPARE_REFUSED","exit_code":p.returncode,"error":p.stderr[-3000:]}
        results.append(row)
        print(json.dumps({"lane":lane,"status":row["status"],"candidate_id":row.get("candidate_id"),"error":row.get("error")},ensure_ascii=False),flush=True)
    # Never call publish, activate, or create approval documents. The store is isolated and CAS-only.
    summary={**receipt,"native_runtime":RUNTIME,"results":results,"prepared_scopes":sum(x["status"]=="PREPARED" for x in results),
         "prepared_entries":sum(x.get("entries",0) for x in results),"binding":False,"new_votes":0,"product_tests_repeated":0}
    put(out,"summary.json",js(summary));print(json.dumps(summary,sort_keys=True),flush=True)
    # Store/candidates need exact carrier identity; preserve CAS separately, no claim of production installation.
    cas=work/".atlas/cas"
    if cas.is_dir():
        with tarfile.open(out/"isolated-cas.tar.gz","w:gz") as t:t.add(cas,arcname="cas",recursive=True)
    if summary["prepared_scopes"]!=5 or summary["prepared_entries"]!=190:raise RuntimeError("one or more original native prepare operations refused")
if __name__=="__main__":main()
