#!/usr/bin/env python3
"""Frozen-tree requalification worklist. Does not activate or import any knowledge."""
import collections
import hashlib
import json
import subprocess
import sys
from pathlib import Path

BASELINE="1cde2ff7a71bcf7aecb5d030917b577165135d38"
TARGET="df35be4d8466db9eca2dec566b91456891145d2f"
PROTOCOL="ee2521a5b966bd505cc95bd1c733e09e12f33531"
EXPECTED={"S1":69,"S2":13,"S3":11,"S4":15,"S5":82}
stage="arguments"

def need(cond,code):
    if not cond:
        raise ValueError(code)

def git(root,*args):
    return subprocess.check_output(["git","-C",str(root),*args])

def head(root):
    return git(root,"rev-parse","HEAD").decode().strip()

def blob(raw):
    return hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def safe(path):
    return isinstance(path,str) and bool(path) and not any(c in path for c in ("\\",":","\0")) and all(p not in ("",".","..",".git",".atlas") for p in path.split("/"))

def tree(root):
    out={}
    for rec in git(root,"ls-tree","-r","-t","-z","HEAD").split(b"\0"):
        if not rec:
            continue
        meta,path=rec.split(b"\t",1)
        mode,kind,oid=meta.decode("ascii").split()
        name=path.decode("utf-8")
        need(name not in out,"duplicate-git-tree-path")
        out[name]=(mode,kind,oid)
    return out

def regular(row):
    return row is not None and row[0] in ("100644","100755") and row[1]=="blob"

def classify_file(old,new):
    if old is None:
        return "ABSENT_AT_BOTH_TREES" if new is None else "ADDED_SINCE_BASELINE"
    if not regular(old):
        return "ORIGINAL_NONREGULAR"
    if new is None:
        return "REMOVED_FROM_ORIGINAL_PATH"
    if not regular(new):
        return "TARGET_NONREGULAR"
    if old[2]!=new[2]:
        return "CONTENT_CHANGED"
    if old[0]!=new[0]:
        return "MODE_CHANGED"
    return "UNCHANGED"

def membership(t,dir):
    row=t.get(dir)
    if row is None:
        return None,"DIRECTORY_ABSENT"
    if row[1]!="tree":
        return None,"DIRECTORY_NONREGULAR"
    entries={p:r for p,r in t.items() if p.startswith(dir+"/") and r[1]!="tree"}
    if any(not regular(r) or not safe(p) or "\r" in p or "\n" in p for p,r in entries.items()):
        return None,"NONREGULAR_MEMBER"
    return set(entries),"AVAILABLE"

def compare_members(old,new,path):
    a,sa=membership(old,path)
    b,sb=membership(new,path)
    if a is None or b is None:
        return {"state":"MEMBERSHIP_UNAVAILABLE","baselineState":sa,"targetState":sb}
    return {"state":"MEMBERSHIP_CHANGED" if a!=b else "MEMBERSHIP_UNCHANGED",
            "baselineCount":len(a),"targetCount":len(b),"added":sorted(b-a),"removed":sorted(a-b)}

def check_cycle(edges):
    indeg={k:0 for k in edges}
    rev=collections.defaultdict(set)
    for k,ds in edges.items():
        for d in ds:
            indeg[k]+=1
            rev[d].add(k)
    queue=collections.deque(k for k,n in indeg.items() if n==0)
    done=0
    while queue:
        k=queue.popleft();done+=1
        for child in rev[k]:
            indeg[child]-=1
            if indeg[child]==0:
                queue.append(child)
    need(done==len(edges),"declared-build-cycle")

def closure(edges,seeds):
    result=set(seeds)
    while True:
        more={k for k,ds in edges.items() if ds&result}-result
        if not more:
            return result
        result|=more

def selftest():
    a={"d":("040000","tree","x"),"d/a":("100644","blob","a")}
    b={**a,"d/b":("100644","blob","b")}
    need(classify_file(a["d/a"],b["d/a"])=="UNCHANGED","selftest-file")
    need(compare_members(a,b,"d")["added"]==["d/b"],"selftest-membership-add")
    need(compare_members(b,a,"d")["removed"]==["d/b"],"selftest-membership-delete")
    c={**a,"d/link":("120000","blob","c")}
    need(compare_members(a,c,"d")["state"]=="MEMBERSHIP_UNAVAILABLE","selftest-symlink")
    e={"x":set(),"y":{"x"},"z":{"y"},"w":set()}
    check_cycle(e)
    need(closure(e,{"x"})=={"x","y","z"},"selftest-closure")
    try:
        check_cycle({"x":{"y"},"y":{"x"}})
    except ValueError:
        pass
    else:
        raise ValueError("selftest-cycle-rejection")
    return 6

class BlobReader:
    def __init__(self,root):
        self.proc=subprocess.Popen(["git","-C",str(root),"cat-file","--batch"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        self.cache={}
    def digest(self,oid):
        if oid in self.cache:
            return self.cache[oid]
        p=self.proc
        p.stdin.write(oid.encode()+b"\n");p.stdin.flush()
        row=p.stdout.readline().decode("ascii").strip().split()
        need(len(row)==3 and row[0]==oid and row[1]=="blob","original-blob-unavailable")
        size=int(row[2])
        need(0<=size<=64*1024*1024,"original-blob-size-bound")
        digest=hashlib.sha256()
        remaining=size
        while remaining:
            b=p.stdout.read(min(remaining,1024*1024))
            need(bool(b),"original-blob-truncated")
            digest.update(b);remaining-=len(b)
        need(p.stdout.read(1)==b"\n","original-blob-framing")
        self.cache[oid]=digest.hexdigest()
        return self.cache[oid]
    def close(self):
        self.proc.stdin.close()
        need(self.proc.wait(timeout=30)==0,"original-blob-reader-exit")

def main():
    global stage
    need(len(sys.argv)==11,"argument-count")
    audit,base,target,s5file,out,*rest=map(Path,sys.argv[1:])
    manifests=rest[:4];protocol=rest[4]
    stage="selftest"; tests=selftest()
    stage="pins-and-trees"
    need(head(base)==BASELINE and head(target)==TARGET and head(protocol)==PROTOCOL,"source-pin")
    old,new=tree(base),tree(target)
    prot=tree(protocol)
    reverse=collections.defaultdict(list)
    for p,r in new.items():
        if regular(r):
            reverse[r[2]].append(p)
    legacy=json.loads((audit/"inventory/source-drift-s1-s4.json").read_bytes())
    s5=json.loads(s5file.read_bytes())
    need(s5["status"]=="PASS_HISTORICAL_ARCHIVE_AND_BODY_CUSTODY" and s5["selectedBodyCustody"]["EXACT_PATH"]==82,"s5-custody")
    records=[]
    domain_manifests={}
    stage="manifest-census"
    for domain,root in zip(legacy["domains"],manifests):
        name=domain["domain"];need(head(root)==domain["ref"],"manifest-pin")
        raw=(root/domain["manifest"]).read_bytes()
        need(blob(raw)==domain["manifestGitBlob"],"manifest-blob")
        pack=json.loads(raw)
        arts=pack["artifacts"]
        need(len(arts)==EXPECTED[name] and pack["source_revision"]==BASELINE,"manifest-count-or-baseline")
        need(len({a["key"] for a in arts})==len(arts) and {a["key"] for a in arts}==set(pack["required_artifact_keys"]),"manifest-key-population")
        historical={a["key"]:a for a in domain["artifacts"]}
        need(all(a["body"]["sha256"]==historical[a["key"]]["body"]["sha256"] for a in arts),"manifest-selected-body-drift")
        domain_manifests[name]={"scope":pack["scope"],"ref":domain["ref"],"gitBlob":blob(raw)}
        for a in arts:
            records.append({"domain":name,"scope":pack["scope"],"key":a["key"],"layer":a["layer"],"title":a.get("title"),"bodySha256":a["body"]["sha256"],"bodyBytes":a["body"]["byte_length"],"refs":[{"path":r["path"],"commit":r["commit"],"gitBlob":r["git_blob_sha"],"sha256":r["sha256"]} for r in a["source_refs"]],"inputs":a["input_keys"],"deps":a["build_dependencies"],"navigation":a["navigation"]})
    refs5=collections.defaultdict(list)
    for r in s5["sourceReferences"]:
        refs5[r["artifact"]].append({k:r[k] for k in ("path","commit","gitBlob","sha256")})
    need(s5["sourceRevision"]==BASELINE and len(s5["bodyReceipts"])==82 and set(refs5)=={a["key"] for a in s5["bodyReceipts"]},"s5-selected-population")
    domain_manifests["S5"]={"scope":s5["sourceScope"],"transportSha256":s5["transportSha256"],"preparedSha256":s5["preparedSha256"]}
    for a in s5["bodyReceipts"]:
        records.append({"domain":"S5","scope":a["scope"],"key":a["key"],"layer":a["layer"],"title":a["title"],"bodySha256":a["sha256"],"bodyBytes":a["bytes"],"refs":refs5[a["key"]],"inputs":a["inputKeys"],"deps":a["buildDependencies"],"navigation":a["navigation"]})
    need(collections.Counter(a["domain"] for a in records)==EXPECTED and sum(a["bodyBytes"] for a in records)==3807453,"whole-corpus-population")
    by_id={(a["domain"],a["key"]):a for a in records}
    need(len(by_id)==190,"duplicate-artifact-id")
    key_index=collections.defaultdict(list)
    for k in by_id:
        key_index[k[1]].append(k)
    edges={k:set() for k in by_id}; unresolved_edges=[];cross_edges=[];nav_count=0
    for k,a in by_id.items():
        for d in a["deps"]:
            choices=[(k[0],d["key"])] if d["same_package"] else key_index[d["key"]]
            if len(choices)!=1 or choices[0] not in by_id:
                unresolved_edges.append({"artifact":k,"declared":d});continue
            other=choices[0];edges[k].add(other)
            if other[0]!=k[0]:
                cross_edges.append({"from":k,"to":other})
        nav_count+=len(a["navigation"])
    check_cycle(edges)
    stage="reference-and-input-analysis"
    reader=BlobReader(base);proto_reader=BlobReader(protocol)
    ref_cache={};input_cache={};path_domains=collections.defaultdict(set);input_domains=collections.defaultdict(set)
    detail={};direct=set();uncertain=set()
    changed_states={"CONTENT_CHANGED","REMOVED_FROM_ORIGINAL_PATH","MODE_CHANGED","ADDED_SINCE_BASELINE","TARGET_NONREGULAR"}
    try:
        for k,a in by_id.items():
            rows=[];inputs=[];reasons=set();unknown=set()
            ref_by_path=collections.defaultdict(list)
            for ref in a["refs"]:
                p=ref["path"];ref_by_path[p].append(ref)
                identity=(ref["commit"],p,ref["gitBlob"],ref["sha256"])
                if identity not in ref_cache:
                    if not safe(p):
                        r={"state":"INVALID_REFERENCE_PATH"}
                    elif ref["commit"]==BASELINE:
                        o=old.get(p);n=new.get(p)
                        if not regular(o) or o[2]!=ref["gitBlob"]:
                            r={"state":"ORIGINAL_GIT_IDENTITY_MISMATCH","baselineBlob":o[2] if o else None}
                        elif reader.digest(o[2])!=ref["sha256"]:
                            r={"state":"ORIGINAL_SHA256_MISMATCH","baselineBlob":o[2]}
                        else:
                            state=classify_file(o,n)
                            r={"state":state,"originalBytesVerified":True,"targetBlob":n[2] if n else None}
                            if state=="REMOVED_FROM_ORIGINAL_PATH":
                                r["sameBlobElsewhere"]=sorted(reverse[o[2]])
                    else:
                        # Historical evidence/protocol is not silently treated as a current source reference.
                        o=prot.get(p) if ref["commit"]==PROTOCOL else None
                        exact=regular(o) and o[2]==ref["gitBlob"] and proto_reader.digest(o[2])==ref["sha256"]
                        r={"state":"HISTORICAL_PIN_VERIFIED" if exact else "HISTORICAL_PIN_NOT_VERIFIED_HERE","originalBytesVerified":bool(exact)}
                    ref_cache[identity]=r
                row={**ref,**ref_cache[identity]};rows.append(row)
                st=row["state"]
                if ref["commit"]==BASELINE:
                    path_domains[p].add(k[0])
                    if st in changed_states:reasons.add("SOURCE_REF_DRIFT")
                    if st not in changed_states|{"UNCHANGED"}:unknown.add("SOURCE_REF_IDENTITY")
                elif st!="HISTORICAL_PIN_VERIFIED":
                    unknown.add("HISTORICAL_REF_CUSTODY")
            for input_key in a["inputs"]:
                need(isinstance(input_key,str),"input-key-type")
                kind,sep,path=input_key.partition(":")
                if not sep or kind not in ("file","members") or not safe(path):
                    ir={"state":"UNSUPPORTED_INPUT_KEY"}
                else:
                    if (kind,path) not in input_cache:
                        if kind=="members":
                            input_cache[(kind,path)]=compare_members(old,new,path)
                        else:
                            o=old.get(path);n=new.get(path)
                            input_cache[(kind,path)]={"state":classify_file(o,n),"baselineBlob":o[2] if o else None,"targetBlob":n[2] if n else None}
                    ir=dict(input_cache[(kind,path)])
                    if kind=="file" and ref_by_path[path] and all(r["commit"]!=BASELINE for r in ref_by_path[path]):
                        ir={"state":"HISTORICAL_ONLY_INPUT","treeComparison":ir}
                    elif kind=="file" and not regular(old.get(path)):
                        ir={"state":"BASELINE_INPUT_UNBOUND","treeComparison":ir}
                    else:
                        input_domains[input_key].add(k[0])
                st=ir["state"]
                inputs.append({"key":input_key,**ir})
                if st in changed_states:reasons.add("FILE_INPUT_DRIFT")
                elif st=="MEMBERSHIP_CHANGED":reasons.add("MEMBERSHIP_INPUT_DRIFT")
                elif st not in {"UNCHANGED","MEMBERSHIP_UNCHANGED","HISTORICAL_ONLY_INPUT"}:unknown.add("INPUT_IDENTITY")
            if reasons:direct.add(k)
            if unknown:uncertain.add(k)
            detail[k]={"domain":k[0],"key":k[1],"layer":a["layer"],"title":a["title"],"bodySha256":a["bodySha256"],"bodyBytes":a["bodyBytes"],"sourceRefs":rows,"inputs":inputs,"directReasons":sorted(reasons),"uncertainReasons":sorted(unknown),"buildDependencies":[list(x) for x in sorted(edges[k])]}
    finally:
        reader.close();proto_reader.close()
    for x in unresolved_edges:
        uncertain.add(tuple(x["artifact"]))
    affected=closure(edges,direct)
    held=closure(edges,uncertain)
    summaries=[]
    for k,a in detail.items():
        rs=collections.Counter(r["state"] for r in a["sourceRefs"])
        ins=collections.Counter(r["state"] for r in a["inputs"])
        a["directDrift"]=k in direct;a["declaredBuildClosureDrift"]=k in affected;a["uncertaintyClosure"]=k in held
        a["disposition"]="REQUALIFICATION_REQUIRED" if k in affected else "UNRESOLVED_INPUT_OR_PROVENANCE" if k in held else "NO_DRIFT_ON_AUDITED_TRACKED_INPUTS"
        summaries.append({key:a[key] for key in ("domain","key","layer","bodySha256","bodyBytes","directReasons","uncertainReasons","directDrift","declaredBuildClosureDrift","uncertaintyClosure","disposition","buildDependencies")}|{"referenceStates":dict(rs),"inputStates":dict(ins)})
    stage="cross-domain-analysis"
    shared_sources={p:sorted(ds) for p,ds in path_domains.items() if len(ds)>1}
    shared_inputs={p:sorted(ds) for p,ds in input_domains.items() if len(ds)>1}
    pairs=[]
    names=sorted(EXPECTED)
    for i,d1 in enumerate(names):
        for d2 in names[i+1:]:
            sp=[p for p,ds in shared_sources.items() if d1 in ds and d2 in ds]
            si=[p for p,ds in shared_inputs.items() if d1 in ds and d2 in ds]
            pairs.append({"domains":[d1,d2],"sharedBaselineSourcePaths":len(sp),"sharedChangedBaselineSourcePaths":sum(classify_file(old.get(p),new.get(p)) in changed_states for p in sp),"sharedTrackedInputKeys":len(si)})
    by_domain={}
    for name in names:
        rr=[a for a in summaries if a["domain"]==name]
        by_domain[name]={"artifacts":len(rr),"directDrift":sum(a["directDrift"] for a in rr),"declaredBuildClosureDrift":sum(a["declaredBuildClosureDrift"] for a in rr),"uncertaintyClosure":sum(a["uncertaintyClosure"] for a in rr),"dispositions":dict(collections.Counter(a["disposition"] for a in rr))}
    # Count all occurrences and unique declared source identities separately; membership is a path-set check, not native input version revalidation.
    all_ref_states=collections.Counter(r["state"] for a in detail.values() for r in a["sourceRefs"])
    all_input_states=collections.Counter(r["state"] for a in detail.values() for r in a["inputs"])
    summary={"status":"PASS_FROZEN_TREE_WORKLIST_NOT_QUALIFICATION","baseline":BASELINE,"target":TARGET,"baselineTree":git(base,"rev-parse","HEAD^{tree}").decode().strip(),"targetTree":git(target,"rev-parse","HEAD^{tree}").decode().strip(),"artifacts":len(records),"bodyBytes":sum(a["bodyBytes"] for a in records),"sourceReferenceOccurrences":sum(all_ref_states.values()),"uniqueSourceReferenceIdentities":len(ref_cache),"sourceReferenceStates":dict(all_ref_states),"uniqueSourceReferenceStates":dict(collections.Counter(r["state"] for r in ref_cache.values())),"inputOccurrences":sum(all_input_states.values()),"inputStates":dict(all_input_states),"distinctTrackedFileInputs":sum(k[0]=="file" for k in input_cache),"distinctTrackedMembershipInputs":sum(k[0]=="members" for k in input_cache),"originalBaselineBlobsSha256Checked":len(reader.cache),"protocolBlobsSha256Checked":len(proto_reader.cache),"directDrift":len(direct),"declaredBuildClosureDrift":len(affected),"uncertaintyClosure":len(held),"remainingNoDriftOnTrackedInputs":sum(a["disposition"]=="NO_DRIFT_ON_AUDITED_TRACKED_INPUTS" for a in summaries),"declaredBuildEdges":sum(map(len,edges.values())),"crossDomainBuildEdges":len(cross_edges),"unresolvedBuildEdges":len(unresolved_edges),"navigationOccurrencesNotTreatedAsBuild":nav_count,"sharedBaselineSourcePaths":len(shared_sources),"sharedChangedBaselineSourcePaths":sum(classify_file(old.get(p),new.get(p)) in changed_states for p in shared_sources),"sharedTrackedInputKeys":len(shared_inputs),"domains":by_domain,"crossDomainPairs":pairs,"negativeAndPositiveSelftests":tests,"modelCalls":0,"activated":False}
    result={"summary":summary,"manifests":domain_manifests,"artifactRows":list(detail.values()),"artifactSummaries":summaries,"unresolvedBuildEdges":unresolved_edges,"crossDomainBuildEdges":cross_edges,"sharedSourcePaths":shared_sources,"sharedInputKeys":shared_inputs,"limitations":["Clean tracked Git tree comparison only; not native observation versions, actual installed store, untracked files, symlink resolution, or semantic freshness.","Historical nonbaseline reference custody not verified except available pinned protocol. No inferred cross-domain dependency from navigation or shared file alone.","Missing-path same-blob alternatives are candidates, not rename proof.","No model reviews, original approval binding, publication or activation."]}
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print("ATLAS_GENESIS_IMPACT="+json.dumps(summary,separators=(",",":")))
    for a in summaries:
        print("ATLAS_GENESIS_ARTIFACT="+json.dumps(a,separators=(",",":")))

if __name__=="__main__":
    try: main()
    except Exception as exc:
        print("ATLAS_GENESIS_IMPACT=FAIL stage="+stage+" error="+type(exc).__name__+(" code="+str(exc) if isinstance(exc,ValueError) and len(str(exc))<120 else ""),file=sys.stderr)
        sys.exit(1)
