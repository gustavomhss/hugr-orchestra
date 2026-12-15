#!/usr/bin/env python3
"""Replay the previous capture, then apply only the #2018 source delta and #2020 bodies.
The generated review requests contain no decisions. No publication or activation.
"""
import gzip, hashlib, json, os, pathlib, subprocess, sys, tarfile, zipfile
from importlib.machinery import SourceFileLoader

base=SourceFileLoader("baseline",str(pathlib.Path(__file__).with_name("prepare-recovered-corpus.py"))).load_module()
h,need,sha,js,put,gitroot=base.h,base.need,base.sha,base.js,base.put,base.gitroot
P,LANES,RUNTIME=base.P,base.LANES,base.RUNTIME
SOURCE="a312e9b420305f52d4d2b3a55aec734091214a78"
MERGED="1e0e018be15078dc3e6a04ae7fa6021ed26ec2c2"
DOCS="modules/atlas/docs/genesis-maintenance/"
ZIP="4423d1ea2b8ea08fa1fd97f46a67df6fdda967361ccf6695e9f5ea847364d1bf"
AFFECTED={"platform200:a-02","platform200:a-03","platform200:manifest","s2.l1.desktop-web"}
BODIES={"platform200:a-02":"documents/s5/platform200-a-02.md","platform200:a-03":"documents/s5/platform200-a-03.md"}
OVERLAY="documents/s5/platform200-manifest.json"
PRODUCT={
    ".github/workflows/omni-artifacts.yml": "6fb6ae03f9d44d10d9b85e77f303399c84dd24d3",
    ".github/workflows/release-desktop.yml": "e18facd245a2f5d05546d4ac8c44b4a2b7831a5e",
    "packages/script/test/omni-cache-scope.test.ts": "3d76c4fbcb4f04860475e789941dac119b7c8e5e"
}

def paths(start,end):
    return set(h.git("diff","--no-renames","--name-only","-z",start,end).decode().split("\0"))-{""}

def restored(src,archive):
    work=src/"carrier"
    bundle=src/"previous.bundle"
    bundle.write_bytes(archive.read("isolated-capture.bundle"))
    h.git("bundle","verify",str(bundle))
    h.git("fetch","--no-tags",str(bundle),"HEAD")
    need(h.git("rev-parse","FETCH_HEAD").decode().strip()==base.PREVIOUS_CAPTURE,"capture head")
    need(h.git("rev-parse",base.PREVIOUS_CAPTURE+"^").decode().strip()==base.SOURCE,"capture parent")
    need(h.git("rev-parse",SOURCE+"^").decode().strip()==base.DELIVERY and paths(base.DELIVERY,SOURCE)==set(PRODUCT),"first parent")
    need(h.git("rev-parse",MERGED+"^").decode().strip()==SOURCE,"documentation parent")
    need(paths(SOURCE,MERGED)=={DOCS+p for p in [*BODIES.values(),OVERLAY,"README.md","index.json"]},"document paths")
    need(all(p.startswith(DOCS) for p in paths(base.SOURCE,MERGED)-set(PRODUCT)),"unexpected product delta")
    h.git("worktree","add","--detach",str(work),MERGED)
    old=base.PREVIOUS_CAPTURE
    gitroot(work,"restore","--source="+old,"--staged","--worktree","--",P)
    return work

def commit(work):
    gitroot(work,"add","-f","--",P)
    tree=gitroot(work,"write-tree").decode().strip()
    env=dict(os.environ)
    for role in ("AUTHOR","COMMITTER"):
        env["GIT_"+role+"_NAME"]="Genesis isolated capture"
        env["GIT_"+role+"_EMAIL"]="genesis-capture@example.invalid"
        env["GIT_"+role+"_DATE"]="2026-12-15T00:00:00Z"
    head=subprocess.check_output(["git","-C",str(work),"-c","commit.gpgsign=false","commit-tree",tree,
            "-p",MERGED,"-p",base.PREVIOUS_CAPTURE,"-m","Apply #2018 to isolated Genesis evidence"],env=env).decode().strip()
    gitroot(work,"checkout","--detach",head)
    need(all(p.startswith(P+"/") for p in paths(MERGED,head)),"carrier modified product")
    return head

def patch(work,archive):
    def read_doc(path):
        raw=(work/DOCS/path).read_bytes()
        need(h.blob(raw)==index[path],"document mismatch "+path)
        return raw
    index={r["path"]:r["git_blob"] for r in json.loads((work/DOCS/"index.json").read_bytes())["documents"]}
    need(len(index)==75,"index size")
    overlay=read_doc(OVERLAY)
    for r in json.loads(overlay)["entries"]:
        need(r["current"]["commit"]==SOURCE and h.blob((work/r["path"]).read_bytes())==r["current"]["git_blob"],"overlay locator")
    (work/P/"platform200-source-overlay.json").write_bytes(overlay)
    touched=set()
    packs={}
    for lane in LANES:
        pack=json.loads(archive.read("transports/"+lane+".json"))
        need(pack["source_revision"]==base.SOURCE,"baseline cut")
        pack["source_revision"]=SOURCE
        pack["known_limits"].append("Inherited authority and qualifications refer to the prior capture at "+base.SOURCE+
            ". Only #2018 product changes and #2020 documentation are applied. New exact binding is required.")
        for a in pack["artifacts"]:
            key=a["key"]
            selected={u[5:] for u in a["input_keys"] if u.startswith("file:") and u[5:] in PRODUCT}
            if not selected:continue
            touched.add(key)
            refs={r["path"]:r for r in a["source_refs"] if r["path"] in PRODUCT}
            need(set(refs)==selected,"reference coverage "+key)
            for path,r in refs.items():
                raw=(work/path).read_bytes()
                need(h.blob(raw)==PRODUCT[path] and r["commit"]==base.SOURCE,"source drift "+path)
                r.update(commit=SOURCE,git_blob_sha=PRODUCT[path],sha256=sha(raw))
            a["authority"]["basis"]=a["authority"]["basis"].replace("the current product source cut is "+base.SOURCE,
                  "the prior product source cut was "+base.SOURCE)
            a["evidence"].append("First-parent diff #2018 at "+SOURCE+" and maintenance #2020 at "+MERGED+
                ". Static guest matrix and consumer scope only. No new build, signing, semantic verdict or release authorization.")
            if key in BODIES:
                path=work/P/lane/a["body"]["path"]
                old=path.read_bytes()
                updated=read_doc(BODIES[key])
                need(sha(old)==a["body"]["sha256"] and updated.startswith(old.rstrip()+b"\n\n## "),"historical body drift "+key)
                path.write_bytes(updated)
                a["body"].update(byte_length=len(updated),sha256=sha(updated))
            if key=="platform200:manifest":
                need(a["body"]["sha256"]==json.loads(overlay)["historical_manifest"]["sha256"],"historical manifest")
                path=DOCS+OVERLAY
                a["input_keys"].append("file:"+path)
                a["source_refs"].append(dict(path=path,commit=MERGED,git_blob_sha=index[OVERLAY],sha256=sha(overlay)))
                a["evidence"].append("The preserved historical manifest is supplemented by "+path+" at "+MERGED+".")
        packs[lane]=pack
    need(touched==AFFECTED,"direct scope")
    return packs

def review(lane,prepared,prior,work,pkg,out):
    c=prepared["candidate"]
    old=prior["candidate"]
    for k in ("scope","criteria","contract","roots","required_artifact_keys","references","implementation","repo_root"):
        need(c[k]==old[k],"inherited field "+k)
    old_entries={e["key"]:e for e in old["entries"]}
    need(list(old_entries)==[e["key"] for e in c["entries"]],"entry order")
    old_obs={o["key"]:o for o in old["observations"]}
    new_obs={o["key"]:o for o in c["observations"]}
    changed={k for k in old_obs.keys()|new_obs.keys() if new_obs.get(k)!=old_obs.get(k)}
    allowed={"file:"+k for k in PRODUCT}|{"file:"+DOCS+OVERLAY}
    need(changed==set(new_obs)&allowed,"unexpected observed input delta "+lane)
    inputs=[];results=[];entries=[]
    for e,a in zip(c["entries"],pkg["artifacts"]):
        k=e["key"];prior_entry=old_entries[k]
        if e["inputs_id"]!=prior_entry["inputs_id"]:inputs.append(k)
        if e["artifact"]["result"]!=prior_entry["artifact"]["result"]:results.append(k)
        need((e["inputs"]!=prior_entry["inputs"])==(k in AFFECTED),"direct input delta "+k)
        if k not in AFFECTED:
            need(e["artifact"]==prior_entry["artifact"],"unexpected result "+k)
        row=dict(key=k,inputs=e["inputs_id"],result=e["artifact"]["result"])
        if k in AFFECTED:
            row["body_sha256"]=a["body"]["sha256"]
            row["sources"]=[r for r in a["source_refs"] if r["path"] in PRODUCT or r["path"]==DOCS+OVERLAY]
        entries.append(row)
    need(set(results)==AFFECTED.intersection(old_entries),"unexpected results")
    # Deliberately exclude prior votes, producer transcripts, oracle payloads and response templates.
    request=dict(purpose="runtime-import-binding",scope=c["scope"],candidate_id=prepared["candidate_id"],
        contract=c["contract"],criteria=c["criteria"],entries=entries,source_revision=SOURCE,
        delivery=MERGED,observed_head=c["observed_head"],transport_sha256=c["transport"]["sha256"],
        limitations=["Isolated carrier only. No production installation or activation.",
            "This index identifies exact tuples. Inspect the applicable source and contractual evidence separately.",
            "Return HOLD for missing evidence or unresolved authority. Prior votes do not bind this candidate."])
    put(out,"review/"+lane+".json",js(request))
    return dict(input_changes=inputs,result_changes=results,observations=sorted(changed))

def main():
    src=pathlib.Path(sys.argv[1]).resolve();out=pathlib.Path(sys.argv[2]).resolve()
    out.mkdir(parents=True,exist_ok=False)
    need(sha((src/"previous.zip").read_bytes())==ZIP and sha((src/"runtime.zip").read_bytes())==base.INPUTS["runtime.zip"],"archive pin")
    with zipfile.ZipFile(src/"previous.zip") as archive:
        need(archive.testzip() is None and len(archive.namelist())==len(set(archive.namelist())),"previous archive CRC")
        summary=json.loads(archive.read("summary.json"))
        work=restored(src,archive)
        need(str(work)==summary["carrier_path"] and summary["prepared_entries"]==190,"carrier path or count")
        packmap=patch(work,archive)
        prior={k:json.loads(archive.read(k+".candidate.json")) for k in LANES}
        for r in summary["results"]:
            need(sha(archive.read(r["lane"]+".candidate.json"))==r["candidate_sha256"],"prior candidate")
    capture_commit=commit(work)
    for lane,pkg in packmap.items():
        put(work,P+"/"+lane+"/native-package.json",js(pkg))
        put(out,"transports/"+lane+".json",js(pkg))
    gitroot(work,"bundle","create",str(out/"isolated-capture.bundle"),"HEAD","^"+MERGED)
    receipt=dict(source_revision=SOURCE,delivery=MERGED,previous_capture=base.PREVIOUS_CAPTURE,capture_commit=capture_commit,
        carrier_path=str(work),documents=190,approvals=0,publication=False,activation=False,previous_artifact=16823261429)
    put(out,"capture-receipt.json",js(receipt))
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
            row.update(review(lane,prepared,prior[lane],work,packmap[lane],out))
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
