#!/usr/bin/env python3
"""Reconcile current source locators separately from historical claims and approvals."""
from __future__ import annotations
import collections
import hashlib
import json
import pathlib
import posixpath
import subprocess
import sys

BASE="96f273df8a5896e6aef0343b60d5a424ba5e2f66"
COMPARISON="1cde2ff7a71bcf7aecb5d030917b577165135d38"
BODY_SET="21a6e37d3ca6c427405b77f012f4d2b35a557ac2cb8eb8b625ac848b282d3682"

def sha(raw): return hashlib.sha256(raw).hexdigest()
def git(*args):
    p=subprocess.run(["git","--no-replace-objects",*args],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
    return p.stdout if p.returncode==0 else None
def read(pin,path): return git("show",f"{pin}:{path}")
def oid(pin,path):
    v=git("rev-parse","--verify",f"{pin}:{path}")
    return v.decode().strip() if v else None
def require(pin,path):
    v=read(pin,path)
    if v is None: raise RuntimeError("missing source: "+pin+":"+path)
    return v
def exact(path,digest):
    raw=path.read_bytes()
    if sha(raw)!=digest: raise RuntimeError("input digest mismatch: "+str(path))
    return json.loads(raw)

# The old and new dependencies below are comparison witnesses, not proof of
# the historical approval scope of each consumer or a complete import graph.
DEPENDENCIES={
 "SRC-0955":[("packages/core/src/ripgrep/release.ts","packages/core/src/installation/ripgrep/release.ts")],
 "SRC-1048":[("packages/core/test/fixture/tmpdir.ts","packages/script/src/test/tmpdir.ts")],
 "SRC-1256":[("script/archive-inventory.ts","packages/script/src/archive-inventory.ts"),("script/recovery-publication.ts","packages/script/src/recovery-publication.ts")],
 "SRC-1260":[("script/test-ci-package.ts","packages/script/src/test-ci-package.ts")],
 "SRC-1264":[("script/test-ci-paths.ts","packages/script/src/test-ci-paths.ts")],
 "SRC-1102":[("packages/jimmy-specialist/"+p,"modules/specialists/jimmy/"+p) for p in ("HANDOFF.md","QUALIFICATION.md","IMPLEMENTATION.md")],
 "SRC-1103":[("packages/jimmy-specialist/"+p,"modules/specialists/jimmy/"+p) for p in ("HANDOFF.md","QUALIFICATION.md")],
 "SRC-1104":[("packages/jimmy-specialist/"+p,"modules/specialists/jimmy/"+p) for p in ("SWE-QA-PRO.md","QUALITY-PILOT-CLAUDE.md","STUDY-CONFIRMATION.md","QUALIFICATION.md","CHARTER.md","DELIVERY.md","IMPLEMENTATION.md","EPIC-CONFIRMATION.md","BASELINE-BENCHMARK.md")],
}
PACKAGE_EXPORTS={
 "SRC-0062":("apps/cli/package.json","./artifact-elf"),
 "SRC-1048":("packages/core/package.json","./test/monolith-inventory"),
 "SRC-1050":("packages/core/package.json","./test/tmpdir"),
}
PATH_SCOPE={
 "SRC-0062":"Local source statements; built CLI/runtime selection remains separate.",
 "SRC-0694":"Historical Platform200 assigned path retained. Canonical locator only.",
 "SRC-0955":"Facade resolves, but release dependency changed; cross-file behavior needs delta review.",
 "SRC-1048":"Fixture import and direct tmpdir target checked; no test execution.",
 "SRC-1050":"Fixture implementation and package export; no test execution.",
 "SRC-1102":"Dated charter and historical qualification, not live specialist acceptance.",
 "SRC-1103":"Dated delivery and preserved contradiction with installed skills; no release upgrade.",
 "SRC-1104":"Dated handoff; linked evidence changes do not become current qualification.",
 "SRC-1105":"Historical study-failure report, not live open-defect status.",
 "SRC-1106":"Historical study protocol, not live seat configuration.",
 "SRC-1107":"Exact skill text relocated; installed/discoverable skill ownership and binding still need proof.",
 "SRC-1256":"Two delegated dependencies changed; no carry-forward of combined recovery behavior from byte identity.",
 "SRC-1260":"Locator implementation exact; registry/package resolution dependency changed.",
 "SRC-1262":"Local normalization statements; caller behavior still separate.",
 "SRC-1264":"Helper and direct normalization dependency checked; caller and hosted execution still separate.",
 "SRC-1266":"Preload facade side effect retained; actual package preload and runtime gate reach not qualified."
}

def main(evidence_dir,corpus_dir,out):
    e=exact(evidence_dir/"preservation-evidence.json","aeebccec45677b80f436a48dd3fec3e65d4d2aeb56e99894a6d873ec57c493ba")
    inventory=exact(corpus_dir/"review-inventory.json","b96ddc4a02136a2a202f8b7a092cc2e3b575298c46ab112ab0ce7d56b1813b73")
    if e["baseline"]!=BASE or e["body_set_sha256"]!=BODY_SET:
        raise RuntimeError("preservation baseline mismatch")
    documents={lane+":"+d["key"]:d for lane,l in inventory["lanes"].items() for d in l["documents"]}
    if len(documents)!=190: raise RuntimeError("corpus size mismatch")
    rows=[]
    source_bodies={}
    for key,d in documents.items():
        rel=pathlib.PurePosixPath(d["body"])
        if rel.is_absolute() or ".." in rel.parts: raise RuntimeError("invalid body locator")
        raw=(corpus_dir/str(rel)).read_bytes()
        if sha(raw)!=d["body_sha256"] or len(raw)!=d["bytes"]: raise RuntimeError("corpus body mismatch: "+key)
        source_bodies[key]=raw.decode("utf-8").splitlines()
        lane,name=key.split(":",1)
        rows.append(f"{lane}\0{name}\0{d['body_sha256']}\0{d['bytes']}\n")
    if sha("".join(sorted(rows)).encode())!=BODY_SET: raise RuntimeError("body set mismatch")
    package=json.loads(require(BASE,"packages/script/package.json"))
    entries=[]
    for r in e["relocations"]:
        key=r["id"]
        new=r["successor"]
        raw=require(BASE,new)
        if sha(raw)!=r["historical_sha256"] or oid(BASE,new)!=r["successor_git_blob"]: raise RuntimeError("successor mismatch: "+key)
        old=read(BASE,r["path"])
        if (old is not None)!=r["original_path_exists"] or (sha(old) if old is not None else None)!=r["current_sha256"]:
            raise RuntimeError("old path mismatch: "+key)
        row={"id":key,"historical_path":r["path"],"historical_sha256":r["historical_sha256"],
             "candidate_path":new,"candidate_git_blob":r["successor_git_blob"],"consumers":[],
             "historical_citation_policy":"PRESERVE_EXACT_ORIGINAL","semantic_approval":"NOT_RUN","runtime_binding":"PENDING"}
        for identity in r["consumers"]:
            d=documents[identity]
            if not any(s["path"]==r["path"] and s["historical_sha256"]==r["historical_sha256"] for s in d["source_refs"]):
                raise RuntimeError("consumer source edge mismatch: "+identity+" "+key)
            lines=[i+1 for i,l in enumerate(source_bodies[identity]) if r["path"] in l]
            row["consumers"].append({"identity":identity,"body_sha256":d["body_sha256"],"literal_old_path_lines":lines})
        if r["disposition"]=="HISTORICAL_CAPTURE_NOT_ACTIVE_SUCCESSOR":
            if not new.startswith("modules/atlas/docs/design/genesis-chatgpt-results/"):
                raise RuntimeError("unexpected capture path")
            row.update(locator_status="HISTORICAL_CAPTURE_ONLY",current_locator=None)
            entries.append(row)
            continue
        if key not in PATH_SCOPE or r["disposition"]!="ACTIVE_PATH_BYTES_MATCH_PATH_SEMANTICS_PENDING":
            raise RuntimeError("unexpected active relocation")
        row.update(locator_status="CANONICAL_BYTES_VERIFIED",current_locator=new,
                   scope_limit=PATH_SCOPE[key],old_path_mode="REMOVED" if old is None else "COMPATIBILITY_FACADE",
                   dependency_witnesses=[])
        if old is not None:
            if old.decode()!=r["original_current_text"]: raise RuntimeError("facade text mismatch")
            if key in PACKAGE_EXPORTS:
                manifest,subpath=PACKAGE_EXPORTS[key]
                m=json.loads(require(BASE,manifest))
                dep=m.get("dependencies",{}).get("@orchestra/script") or m.get("devDependencies",{}).get("@orchestra/script")
                target=package["exports"][subpath]
                if dep!="workspace:*" or posixpath.normpath(posixpath.join("packages/script",target))!=new:
                    raise RuntimeError("workspace export mismatch: "+key)
                if '"@orchestra/script'+subpath[1:]+'"' not in old.decode(): raise RuntimeError("package facade mismatch")
                row["facade_proof"]={"kind":"WORKSPACE_EXPORT","consumer_manifest":manifest,"export":subpath}
            elif key=="SRC-0955":
                facade=require(BASE,"packages/core/src/installation/ripgrep.ts")
                if old!=b'export { RipgrepBundle } from "../installation/ripgrep"\n' or b'export { RipgrepBundle } from "./ripgrep/bundle"' not in facade:
                    raise RuntimeError("ripgrep facade mismatch")
                row["facade_proof"]={"kind":"TWO_HOP_REEXPORT","intermediate":"packages/core/src/installation/ripgrep.ts","intermediate_sha256":sha(facade)}
            else:
                expected=posixpath.relpath(new,posixpath.dirname(r["path"]))
                if not expected.startswith("."): expected="./"+expected
                want=('import "'+expected+'"\n') if key=="SRC-1266" else ('export * from "'+expected+'"\n')
                if old.decode()!=want: raise RuntimeError("relative facade mismatch: "+key)
                row["facade_proof"]={"kind":"SIDE_EFFECT_IMPORT" if key=="SRC-1266" else "RELATIVE_REEXPORT","target":expected}
        elif not new.startswith("modules/specialists/jimmy/"):
            raise RuntimeError("unexpected missing facade")
        else:
            row["facade_proof"]={"kind":"EXACT_DOCUMENT_MOVE","relative_layout_retained":r["path"].removeprefix("packages/jimmy-specialist/")==new.removeprefix("modules/specialists/jimmy/")}
            if not row["facade_proof"]["relative_layout_retained"]: raise RuntimeError("specialist layout changed")
        for a,b in DEPENDENCIES.get(key,[]):
            before=read(COMPARISON,a)
            after=read(BASE,b)
            if before is None or after is None: raise RuntimeError("missing comparison witness: "+a)
            row["dependency_witnesses"].append({"comparison_commit":COMPARISON,"comparison_path":a,"comparison_sha256":sha(before),
                                               "current_path":b,"current_sha256":sha(after),"state":"IDENTICAL_BYTES" if before==after else "CHANGED_BYTES"})
        row["dependent_claims"]="DELTA_REVIEW_REQUIRED" if any(x["state"]=="CHANGED_BYTES" for x in row["dependency_witnesses"]) else "RETAIN_RECORDED_SCOPE_ONLY"
        entries.append(row)
    # One previously missing file has a changed but explicitly inspected
    # successor. Keep it separate from the exact-byte relocation population.
    worklist=exact(evidence_dir/"source-worklist.json","bbad6db86d9a65d214fed39a2cfdd3328b23742651442daaa83cf0ca5c256112")
    unit=next(r for r in worklist if r["id"]=="SRC-1108")
    historical=require(COMPARISON,unit["path"])
    new_path="modules/specialists/jimmy/skills/jimmy-web-research/SKILL.md"
    current=require(BASE,new_path)
    if unit["status"]!="CURRENT_SOURCE_MISSING" or sha(historical)!=unit["historical_sha256"] or read(BASE,unit["path"]) is not None:
        raise RuntimeError("changed-move historical anchor mismatch")
    if oid(COMPARISON,unit["path"])!="250c39cf6a16f44713a37780aa9b21f7fd8682b3" or oid(BASE,new_path)!="e54e5b48c551b4e26283337de5e48d3f94c7ce5a":
        raise RuntimeError("changed-move blob mismatch")
    old_parts=historical.decode().split("\n\n")
    additions=[p for p in current.decode().split("\n\n") if p not in old_parts]
    if len(additions)!=1 or current.decode().replace(additions[0]+"\n\n","")!=historical.decode():
        raise RuntimeError("changed-move is not the inspected insertion-only delta")
    impacted=[]
    for identity in unit["consumers"]:
        d=documents[identity]
        if not any(r["path"]==unit["path"] and r["historical_sha256"]==unit["historical_sha256"] for r in d["source_refs"]):
            raise RuntimeError("changed-move consumer mismatch")
        impacted.append({"identity":identity,"body_sha256":d["body_sha256"]})
    if len(impacted)!=8: raise RuntimeError("unexpected changed-move edges")
    changed_move={"schema":"genesis-changed-relocation-delta/v1","baseline":BASE,"id":unit["id"],
        "historical_path":unit["path"],"historical_commit":COMPARISON,"historical_sha256":sha(historical),
        "current_path":new_path,"current_sha256":sha(current),"current_git_blob":oid(BASE,new_path),
        "added_paragraph":additions[0],"consumers":impacted,
        "proposed_current_claim":"The source adds guidance to use version-matched Microsoft Learn references for Microsoft technologies and an optional advertised Microsoft Learn MCP preset. Its use remains conditional on the host-advertised tools and does not extend permissions. The existing evidence-retention guidance remains.",
        "limits":["This establishes the authored skill text, not installed skill discovery or an active MCP connection.",
                  "Unchanged historical paragraphs retain only their original recorded scope.",
                  "The eight consumer edges share one source delta, not eight independent new approvals."],
        "state":"SCOPED_DELTA_REVIEW_PENDING","semantic_approval":"NOT_RUN","runtime_binding":"PENDING","publication":"NOT_AUTHORIZED"}
    counts=collections.Counter(r["locator_status"] for r in entries)
    active=[r for r in entries if r["current_locator"]]
    if len(entries)!=22 or len(active)!=16 or sum(len(r["consumers"]) for r in active)!=61 or counts["HISTORICAL_CAPTURE_ONLY"]!=6:
        raise RuntimeError("unexpected relocation population")
    result={"schema":"genesis-relocation-overlay/v1","baseline":BASE,"body_set_sha256":BODY_SET,
            "source_run":48210321914,"entries":entries,"counts":{
                "canonical_locators":len(active),"canonical_edges":sum(len(r["consumers"]) for r in active),
                "compatibility_facades":sum(r["old_path_mode"]=="COMPATIBILITY_FACADE" for r in active),
                "moved_document_locators":sum(r["old_path_mode"]=="REMOVED" for r in active),
                "historical_capture_exclusions":counts["HISTORICAL_CAPTURE_ONLY"],
                "historical_capture_edges":sum(len(r["consumers"]) for r in entries if r["current_locator"] is None),
                "active_locators_with_changed_dependency_witness":sum(r["dependent_claims"]=="DELTA_REVIEW_REQUIRED" for r in active),
                "literal_path_mentions":sum(len(c["literal_old_path_lines"]) for r in active for c in r["consumers"])},
            "limits":["Current locator proof only. Preserve old citations and accepted body bytes; do not rewrite or re-sign historical evidence.",
                      "Comparison witnesses are finite and do not constitute the complete historical dependency graph.",
                      "No test execution, current semantic approval, installed skill discovery, native binding, publication or activation."],
            "publication":"NOT_AUTHORIZED"}
    out.mkdir(parents=True,exist_ok=True)
    (out/"relocation-overlay-01.json").write_text(json.dumps(result,indent=2,ensure_ascii=False,sort_keys=True)+"\n",encoding="utf-8")
    (out/"changed-relocation-SRC-1108.json").write_text(json.dumps(changed_move,indent=2,ensure_ascii=False,sort_keys=True)+"\n",encoding="utf-8")
    print(json.dumps({**result["counts"],"changed_move_candidates":1,"changed_move_edges":len(impacted)}))
if __name__=="__main__": main(*map(pathlib.Path,sys.argv[1:]))
