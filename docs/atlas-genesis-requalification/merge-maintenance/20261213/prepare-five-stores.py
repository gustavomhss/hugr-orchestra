#!/usr/bin/env python3
"""Rehydrate the previous Git capture, apply indexed deltas and run the installed CLI.
No approvals, publication calls or generation selection for production documents."""
import hashlib, json, os, pathlib, subprocess, sys, tarfile, zipfile

SOURCE = "e9daeb27191678757a94a1a4ae026ef81b4e22e4"
PRIOR = "1b0892220d56990928d1991f0f61d0c41dd5ccc3"
PRIOR_DOCS = "1e0e018be15078dc3e6a04ae7fa6021ed26ec2c2"
ARCHIVE = "79178ba2d985b56884fcf4a740e61018030f58a42abba17034c31161bf47ca13"
P = "genesis-import-capture"
D = "modules/atlas/docs/genesis-maintenance/"
LANES = {"S1":69, "S2":13, "S3":11, "S4":15, "S5":82}
CHANGED = {"s1.core.boundaries", "s3-l1-maestro", "s5.cli.source-l1.adopted",
           "platform200:a-03", "platform200:relations", "platform200:maintenance",
           "platform200:entry", "platform200:ownership"}

def need(ok, msg):
    if not ok: raise RuntimeError(msg)

def git(*args, cwd=None):
    return subprocess.check_output(["git","--no-replace-objects",*args],cwd=cwd)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def blob(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()

def js(value):
    return (json.dumps(value,ensure_ascii=False,sort_keys=True,indent=2)+"\n").encode()

def files():
    return {m.split(b"\t",1)[1].decode():m.split(b"\t",1)[0].decode().split()
            for m in git("ls-tree","--full-tree","-rz",SOURCE).split(b"\0") if m}

def capture(z, scratch, output):
    need(git("rev-parse","HEAD").decode().strip()==SOURCE,"wrong Desktop source")
    need(not git("diff","--name-only",SOURCE),"tracked changes")
    bundle=scratch/"previous.bundle"
    bundle.write_bytes(z.read("isolated-capture.bundle"))
    git("bundle","verify",str(bundle))
    git("fetch","--no-tags",str(bundle),"HEAD")
    need(git("rev-parse","FETCH_HEAD").decode().strip()==PRIOR,"prior capture")
    need(git("rev-parse",PRIOR+"^1").decode().strip()==PRIOR_DOCS,"prior parent")
    tree=files()
    def source(path):
        need(path in tree and tree[path][0] in ["100644","100755"],"expected tracked regular file "+path)
        data=pathlib.Path(path).read_bytes()
        need(blob(data)==tree[path][2],"working source differs "+path)
        return data
    def ref(path):
        data=source(path)
        return dict(commit=SOURCE,path=path,git_blob_sha=blob(data),sha256=digest(data))
    index=json.loads(source(D+"index.json"))
    updates=json.loads(source(D+"updates.json"))
    docs={row["id"]:row for row in index["documents"]}
    need(len(docs)==75,"document inventory")
    for doc in docs.values():
        need(blob(source(D+doc["path"]))==doc["git_blob"],"indexed blob mismatch")
    work=scratch/"capture"
    git("worktree","add","--detach",str(work),SOURCE)
    git("restore","--source="+PRIOR,"--staged","--worktree","--",P,cwd=work)
    need((work/P/"platform200-source-overlay.json").read_bytes()==source(D+"documents/s5/platform200-manifest.json"),"overlay mismatch")
    changed=set()
    touched=set()
    packs={}
    for lane,count in LANES.items():
        pack=json.loads(z.read("transports/"+lane+".json"))
        need(len(pack["artifacts"])==count,"invalid inventory "+lane)
        pack["source_revision"]=SOURCE
        pack["known_limits"].append("Prior qualifications are historical. Git maintenance through "+SOURCE+
            " applies to the listed bodies and evidence only. No new binding has been issued.")
        for art in pack["artifacts"]:
            key=art["key"]
            ident=lane+":"+key
            body=work/P/lane/art["body"]["path"]
            need(body.resolve().is_relative_to((work/P/lane).resolve()) and not body.is_symlink(),"unsafe body")
            original=body.read_bytes()
            need(digest(original)==art["body"]["sha256"],"prior body "+key)
            refs={r["path"]:r for r in art["source_refs"]}
            keys=dict.fromkeys(art["input_keys"])
            if ident in docs and docs[ident]["disposition"]!="structured_overlay":
                path=D+docs[ident]["path"]
                data=source(path)
                if data!=original:
                    changed.add(key)
                    body.write_bytes(data)
                    art["body"].update(sha256=digest(data),byte_length=len(data))
                    refs[path]=ref(path)
                    keys["file:"+path]=None
                    art["evidence"].append("Reconciled with "+path+" at "+SOURCE+".")
            for change in updates:
                if ident not in change["documents"]: continue
                touched.add(ident)
                for path,oid in change["sources"].items():
                    need(oid==tree[path][0]+":"+tree[path][2],"maintenance stamp "+path)
                    refs[path]=ref(path)
                    keys["file:"+path]=None
                art["evidence"].append("Git maintenance at "+SOURCE+". "+change["note"])
            for path,r in refs.items():
                if path.startswith(P+"/"):
                    need(blob((work/path).read_bytes())==r["git_blob_sha"],"historical drift "+path)
                else:
                    need(tree[path][2]==r["git_blob_sha"],"unresolved live reference "+path)
            art["source_refs"]=list(refs.values())
            art["input_keys"]=list(keys)
        packs[lane]=pack
    need(changed==CHANGED and touched=={k for row in updates for k in row["documents"]},"incremental scope")
    git("add","-f","--",P,cwd=work)
    tree_id=git("write-tree",cwd=work).decode().strip()
    env=dict(os.environ)
    for role in ("AUTHOR","COMMITTER"):
        env["GIT_"+role+"_NAME"]="Genesis isolated capture"
        env["GIT_"+role+"_EMAIL"]="genesis-capture@example.invalid"
        env["GIT_"+role+"_DATE"]="2026-12-15T00:00:00Z"
    head=subprocess.check_output(["git","-c","commit.gpgsign=false","commit-tree",tree_id,"-p",SOURCE,"-p",PRIOR,
        "-m","Preserve the isolated five-store Desktop source delta"],cwd=work,env=env).decode().strip()
    paths=git("diff","--name-only",SOURCE,head).decode().splitlines()
    need(paths and all(x.startswith(P+"/") for x in paths),"product changed")
    git("checkout","--detach",head,cwd=work)
    git("bundle","create",str(output/"capture.bundle"),"HEAD","^"+SOURCE,cwd=work)
    git("worktree","remove",str(work))
    return head,packs

def prepare(z, scratch, out, cli, head, lane, pack):
    root=scratch/"stores"/pack["scope"]
    git("worktree","add","--detach",str(root),head)
    # Native Desktop requires each isolated donor to opt in separately.
    sidecar=root/".atlas"
    need(not sidecar.is_symlink(),"unexpected sidecar link")
    sidecar.mkdir(exist_ok=True)
    with (sidecar/"genesis-runtime").open("xb") as marker:
        marker.write(b"orchestra-atlas-genesis/v1\n")
    relative=P+"/"+lane+"/native-package.json"
    data=js(pack)
    (root/relative).write_bytes(data)
    (out/(lane+".package.json")).write_bytes(data)
    home=scratch/"home"
    home.mkdir(exist_ok=True)
    env=dict(HOME=str(home),PATH="/usr/bin:/bin",USER="orchestra-ci",XDG_CONFIG_HOME=str(home/"config"),
             XDG_DATA_HOME=str(home/"data"),XDG_CACHE_HOME=str(home/"cache"),XDG_STATE_HOME=str(home/"state"),
             ORCHESTRA_DISABLE_MODELS_FETCH="1")
    def run(*args):
        result=subprocess.run([str(cli),"genesis",*map(str,args)],env=env,cwd=home,capture_output=True,timeout=600)
        if result.returncode:
            print(lane,args[0],result.returncode,result.stderr.decode(errors="replace")[-1100:],flush=True)
            raise RuntimeError("installed CLI refused "+lane+" "+args[0])
        return result.stdout
    dest=out/(lane+".candidate.json")
    run("prepare",root,relative,dest)
    receipt=json.loads(dest.read_bytes())
    before=json.loads(z.read(lane+".candidate.json"))["candidate"]
    candidate=receipt["candidate"]
    need(candidate["repo_root"]==str(root) and candidate["observed_head"]==head and candidate["source_revision"]==SOURCE,"location")
    for key in ("implementation","scope","contract","criteria","roots","required_artifact_keys","references"):
        need(candidate[key]==before[key],"unexpected change "+lane+" "+key)
    need(candidate["transport"]["sha256"]==digest(data),"transport")
    def cas(key):
        return json.loads((root/".atlas/cas"/key[:2]/key).read_bytes())
    need(cas(receipt["candidate_id"])==candidate,"CAS candidate")
    entries=[]
    changed=[]
    need(len(candidate["entries"])==LANES[lane],"entry count")
    for a,e,old in zip(pack["artifacts"],candidate["entries"],before["entries"]):
        need(a["key"]==e["key"]==old["key"],"entry order")
        result=e["artifact"]["result"]
        body=bytes(cas(cas(result)["body"])["bytes"])
        need(digest(body)==a["body"]["sha256"],"body readback")
        if result!=old["artifact"]["result"]:changed.append(e["key"])
        entries.append(dict(key=e["key"],result=result,inputs=e["inputs_id"]))
    new=scratch/(lane+".refresh.json")
    report=json.loads(run("refresh",root,dest,new))
    need(report["kind"]=="unchanged" and report["changes"]==[] and report["identicalTuples"]==LANES[lane]
         and report["publication"]=="not-requested" and new.read_bytes()==dest.read_bytes(),"refresh drift")
    need(not (root/".atlas/projection.json").exists(),"unexpected projection")
    with tarfile.open(out/(lane+".cas.tar.gz"),"w:gz") as t:t.add(root/".atlas/cas",arcname="cas");t.add(sidecar/"genesis-runtime",arcname="genesis-runtime")
    req=dict(purpose="runtime-import-binding",candidate_id=receipt["candidate_id"],scope=candidate["scope"],
             contract=candidate["contract"],criteria=candidate["criteria"],entries=entries,observed_head=head,
             source_revision=SOURCE,root=str(root),transport_sha256=digest(data))
    (out/"review"/(lane+".json")).write_bytes(js(req))
    row=dict(lane=lane,root=str(root),scope=candidate["scope"],candidate_id=receipt["candidate_id"],
             entries=len(entries),changed_results=changed,refresh=report["kind"],candidate_sha256=digest(dest.read_bytes()))
    print(json.dumps(row),flush=True)
    # The temporary checkout belongs to this job. Retain the portable Git and CAS material.
    git("worktree","remove","--force",str(root))
    return row

def main():
    scratch=pathlib.Path(os.environ["RUNNER_TEMP"])/"atlas-five"
    out=scratch/"result"
    (out/"review").mkdir(parents=True)
    prior=scratch/"previous.zip"
    need(digest(prior.read_bytes())==ARCHIVE,"previous artifact")
    installed=json.loads((scratch/"desktop.json").read_bytes())
    with zipfile.ZipFile(prior) as z:
        need(z.testzip() is None and len(z.namelist())==len(set(z.namelist())),"archive")
        head,packs=capture(z,scratch,out)
        rows=[prepare(z,scratch,out,installed["cli"],head,lane,packs[lane]) for lane in LANES]
    need(len({x["root"] for x in rows})==5 and sum(x["entries"] for x in rows)==190,"stores")
    receipt=dict(source=SOURCE,head=head,installed=installed,results=rows,prior=PRIOR,publication=False,
                 bindings=0,active_generation=None,activation=False)
    (out/"summary.json").write_bytes(js(receipt))
    print("FIVE_STORES_PREPARED 190; no publication or activation",flush=True)

if __name__=="__main__":main()
