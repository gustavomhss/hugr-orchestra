#!/usr/bin/env python3
"""Apply source-verified renames and complete historical input byte custody.

Historical bytes stay in custody. No fabricated native vector, new review,
candidate preparation, publication, or modification of product sources.
"""
import collections
import hashlib
import io
import json
import pathlib
import re
import sys
import zipfile
from importlib.machinery import SourceFileLoader

h=SourceFileLoader("custody",str(pathlib.Path(__file__).parent/"recover-import-custody.py")).load_module()
SOURCE=h.SOURCE
OLD=h.OLD
RELOCATED="493d4bf21029c1456a7a3e89d6f620bad82bf8e3d9b848cedf6e46834bd6ba75"
MATERIAL="d0c001f59396c7250a1ca5d468a8985bd9f734fb28c6a598c7b7300d9bed1834"
CORPUS="e01ca59d2ee5474eb5d448f2e6390b004411737daf7dbb26850b6c0849777768"
LANES=("S1","S2","S3","S4","S5")
SESSIONS="9fd024a34e76d2e9328e1f793ef1f69fbf606e51"
API="d81a973d98ebe9b1f6db779bfc78af5152f14041"
MISSING={
"s1/delegation-20261114/01-sessions/sources.jsonl":(SESSIONS,"aeb3e47aebf2551d4927af484383b98a0344141e"),
"s1/subslices/01-sessions/judgments/acceptance-index.json":(SESSIONS,"6513c3d0f01923e5512fc910a4d5809ef1bf11c7"),
"s1/subslices/01-sessions/producers/config-project/public-contract-v1.json":(SESSIONS,"b1168c4f833f870cc58d5d690024a5580ae2062d"),
"s1/subslices/01-sessions/producers/config-project/recipe.json":(SESSIONS,"f93799ea8ddc8b1c4835a5c6dcca9a6c01ad3690"),
"s1/subslices/01-sessions/producers/runtime-completion/recipe.json":(SESSIONS,"b38fef5c1659f8410b2caf44c3fb498b41eaa5c7"),
"s1/subslices/04-api/contracts/public.json":(API,"c4a2b3b359be69ffe54ae6a4ecf8c9b04a859b8d"),
"s1/subslices/04-api/receipts/historical-frame.json":(API,"78ed5e3ba1341e27761ad430dfd9383c913c9b7c")}
NOTE=b"> Path note: references to the removed \x60packages/orchestra\x60 monolith retain their historical source context. For current implementation, use the [source path map](../../../docs/architecture/source-paths.md); old line numbers do not identify current code."
JIMMY_FILES={"BASELINE-BENCHMARK.md","EPIC-CONFIRMATION.md","EVALUATION.md","FIXTURE-SETUP.md","MUTATIONS.md","QUALIFICATION-MUTATIONS.md","QUALITY-PILOT-CLAUDE.md"}
def need(ok,msg):
    if not ok:raise RuntimeError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def put(root,p,b):
    need(h.safe(p),"unsafe path")
    dst=root/p;dst.parent.mkdir(parents=True,exist_ok=True)
    if dst.exists():need(dst.read_bytes()==b,"output conflict")
    else:dst.write_bytes(b)
def save(root,p,obj):put(root,p,(json.dumps(obj,sort_keys=True,indent=2,ensure_ascii=False)+"\n").encode())
def readz(z,p):return json.loads(z.read(p))

def main():
    a,b,c=map(pathlib.Path,sys.argv[1:4]);out=pathlib.Path(sys.argv[4])
    for p,digest in ((a,RELOCATED),(b,MATERIAL),(c,CORPUS)):
        need(sha(p.read_bytes())==digest,"input archive identity")
    out.mkdir(parents=True,exist_ok=False)
    tr=out/"transports";tr.mkdir()
    op=out/"operator";op.mkdir()
    summarydir=out/"summary";summarydir.mkdir()
    old=h.tree(OLD);target=h.tree(SOURCE)
    map_path="docs/architecture/source-paths.md"
    pathmap=h.read(SOURCE,map_path)
    need(b"packages/jimmy-specialist/" in pathmap and b"modules/specialists/jimmy" in pathmap,"explicit owner mapping")
    with zipfile.ZipFile(a) as za,zipfile.ZipFile(b) as zb,zipfile.ZipFile(c) as zc:
        for z in (za,zb,zc):
            need(z.testzip() is None and len(z.namelist())==len(set(z.namelist())),"archive integrity")
        delta=readz(za,"relocation-delta.json")
        corpus=readz(zc,"corpus.json")
        need(delta["source"]==SOURCE and corpus["source_revision"]==SOURCE,"source cut")
        remain=delta["other_live_keys"]
        need(len(remain)==57,"remaining key count")
        changes={}
        for row in remain:
            key=row["key"]
            if row["state"]!="GIT_RENAME_RECORDED":continue
            before=key[5:];after=row["git_diff"]["destination"]
            lhs=h.read(OLD,before);rhs=h.read(SOURCE,after)
            need(lhs is not None and rhs is not None,"rename source bytes")
            if before.startswith("packages/jimmy-specialist/"):
                n=pathlib.PurePosixPath(before).name
                need(n in JIMMY_FILES and after=="modules/specialists/jimmy/"+n,"Jimmy mapping")
                # Every prior line remains ordered; only the exact new historical path note and blank line(s) were inserted.
                require_note=[x for x in rhs.splitlines() if x==NOTE]
                need(len(require_note)==1,"path note missing")
                need([x for x in lhs.splitlines() if x.strip()]==[x for x in rhs.splitlines() if x.strip() and x!=NOTE],"unexpected material Jimmy delta")
                basis="HISTORICAL_PATH_NOTE_ONLY"
            else:
                need(before=="packages/script/test/resource-paths.test.ts" and after=="apps/desktop/scripts/resource-paths.test.ts","resource test mapping")
                needle=b'import { ResourcePaths } from "../../../apps/desktop/scripts/resource-paths.ts"'
                repl=b'import { ResourcePaths } from "./resource-paths.ts"'
                need(lhs.count(needle)==1 and lhs.replace(needle,repl)==rhs,"unexpected resource test delta")
                basis="RELATIVE_IMPORT_RELOCATION_ONLY"
            need(h.blob(lhs)==old[before][2] and h.blob(rhs)==target[after][2],"source blobs")
            changes[key]={"new_key":"file:"+after,"old_blob":h.blob(lhs),"old_sha256":sha(lhs),"new_blob":h.blob(rhs),"new_sha256":sha(rhs),"path":after,"basis":basis}
        need(len(changes)==8,"eight changed renames")
        membership=next(x for x in remain if x["key"]=="members:packages/jimmy-specialist")
        old_prefix="packages/jimmy-specialist";new_prefix="modules/specialists/jimmy"
        old_members={p[len(old_prefix)+1:] for p in old if p.startswith(old_prefix+"/")}
        new_members={p[len(new_prefix)+1:] for p in target if p.startswith(new_prefix+"/")}
        # The earlier summary claimed identical counts. Check the actual sets; if they differ, preserve both and do not treat as identity.
        membership_identical=old_members==new_members and bool(new_members)
        membership_proposal={"old_key":"members:"+old_prefix,"new_key":"members:"+new_prefix,
            "old_count":len(old_members),"new_count":len(new_members),"added":sorted(new_members-old_members),"removed":sorted(old_members-new_members),
            "path_map":{"commit":SOURCE,"path":map_path,"blob":h.blob(pathmap),"sha256":sha(pathmap)},
            "disposition":"EXACT_RELATIVE_MEMBERSHIP_RELOCATION" if membership_identical else "MEMBERSHIP_MATERIAL_CHANGE"}
        applied=[];held=[];member_count=0
        for lane in LANES:
            pack=readz(za,lane+"/native-package.draft.json")
            prior_graph=[(x["key"],x["build_dependencies"],x["navigation"],x["semantic_review_refs"],x["body"]) for x in pack["artifacts"]]
            for art in pack["artifacts"]:
                ident=lane+":"+art["key"]
                for key,x in changes.items():
                    if key not in art["input_keys"]:continue
                    before=key[5:];after=x["path"]
                    oldrefs=[r for r in art["source_refs"] if r["path"]==before]
                    newrefs=[r for r in art["source_refs"] if r["path"]==after]
                    if any(r["git_blob_sha"]!=x["old_blob"] or r["sha256"]!=x["old_sha256"] for r in oldrefs) or any(r["git_blob_sha"]!=x["new_blob"] or r["sha256"]!=x["new_sha256"] for r in newrefs):
                        held.append({"id":ident,"key":key,"reason":"reference differs from proven preimage"})
                        continue
                    art["input_keys"]=list(dict.fromkeys(x["new_key"] if k==key else k for k in art["input_keys"]))
                    if oldrefs:
                        art["source_refs"]=[r for r in art["source_refs"] if r["path"]!=before]
                        if not newrefs:
                            art["source_refs"].append({"commit":SOURCE,"path":after,"git_blob_sha":x["new_blob"],"sha256":x["new_sha256"]})
                    applied.append({"id":ident,"old_key":key,**x})
                if membership_identical and membership_proposal["old_key"] in art["input_keys"]:
                    art["input_keys"]=list(dict.fromkeys(membership_proposal["new_key"] if k==membership_proposal["old_key"] else k for k in art["input_keys"]))
                    member_count+=1
            need(prior_graph==[(x["key"],x["build_dependencies"],x["navigation"],x["semantic_review_refs"],x["body"]) for x in pack["artifacts"]],"immutable body/graph/history")
            pack["known_limits"]+=["Source-verified note-only and relative-import-only relocations update live input paths; original historical citations remain historical. No new binding is implied."]
            save(tr,lane+"/native-package.draft.json",pack)
            for art in pack["artifacts"]:
                p=lane+"/"+art["body"]["path"];raw=za.read(p)
                need(sha(raw)==art["body"]["sha256"] and len(raw)==art["body"]["byte_length"],"body identity")
                put(tr,p,raw)
        put(tr,"platform200-source-overlay.json",za.read("platform200-source-overlay.json"))
        # Cross-check each edited key against its actual affected entries and preserve all unresolved keys.
        resolved=sorted(set(changes)-{x["key"] for x in held})
        if membership_identical and member_count:resolved.append(membership_proposal["old_key"])
        unresolved=[x for x in remain if x["key"] not in resolved]
        need(len(unresolved)+len(resolved)==57,"disposition completeness")
        save(tr,"input-delta.json",{"source":SOURCE,"prior":RELOCATED,"applied":applied,"resolved":resolved,
            "held":held,"membership":membership_proposal,"unresolved":unresolved,"native_binding":False})
        # Complete the seven remaining inputs with bytes from their original named branch commits.
        hist=readz(zb,"historical-input-material.json")
        rows=hist["rows"];need(len(rows)==266,"historical key count")
        for name in zb.namelist():
            if not name.startswith("objects/"):continue
            digest=name.removeprefix("objects/")
            need(re.fullmatch("[0-9a-f]{64}",digest) is not None,"object path")
            raw=zb.read(name);need(sha(raw)==digest,"prior material digest")
            put(op,name,raw)
        added=[]
        for row in rows:
            if row["state"]!="NO_BYTES_LOCATED":continue
            path=row["key"][5:]; rel=path.removeprefix(h.ROOT+"/")
            need(rel in MISSING,"unexpected missing input")
            pin,oid=MISSING[rel];raw=h.read(pin,path)
            need(raw is not None and h.blob(raw)==oid,"original branch bytes")
            digest=sha(raw);put(op,"objects/"+digest,raw)
            row["candidates"]=[{"sha256":digest,"bytes":len(raw),"locations":[{"kind":"original_branch_commit_path","commit":pin,"path":path,"git_blob":oid}]}]
            row["state"]="UNIQUE_BYTES_LOCATED"
            added.append({"key":row["key"],"commit":pin,"blob":oid,"sha256":digest})
        need(len(added)==7 and all(x["candidates"] for x in rows),"all input material located")
        # Resolve the S5 material choice only to the exact source archive of its selected transport.
        # The old S4 object remains in custody, and neither choice is an asserted native inputs_id.
        ambiguity=[x for x in rows if x["state"]=="MULTIPLE_BYTE_VERSIONS_LOCATED"]
        need(len(ambiguity)==1 and all(x.startswith("S5:") for x in ambiguity[0]["entries"]),"one S5 material ambiguity")
        rec=corpus["original_package_receipts"]["S5"]
        raw,origin=h.parts_archive("s5-atlas-validation-20261129","status.json",rec["pin"])
        need(sha(raw)==rec["archive_sha256"],"selected S5 original archive")
        path=ambiguity[0]["key"][5:];member="corpus/"+path
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            need(z.namelist().count(member)==1 and z.namelist().count(rec["member"])==1,"original archive members")
            old_pack=z.read(rec["member"]);need(sha(old_pack)==rec["sha256"],"original selected S5 package")
            p=json.loads(old_pack);by_key={a["key"]:a for a in p["artifacts"]}
            need(all(ambiguity[0]["key"] in by_key[x.split(":",1)[1]]["input_keys"] for x in ambiguity[0]["entries"]),"S5 selected input presence")
            selected=z.read(member)
        digest=sha(selected)
        need(digest in {x["sha256"] for x in ambiguity[0]["candidates"]},"selected archive object")
        need((op/"objects"/digest).read_bytes()==selected,"exact archive material")
        ambiguity[0]["material_selection"]={"sha256":digest,"basis":"EXACT_SELECTED_S5_PACKAGE_ARCHIVE_MEMBER","member":member,"archive_sha256":rec["archive_sha256"],"package_sha256":rec["sha256"],"original_native_input_version":"NOT_ESTABLISHED"}
        save(op,"historical-input-material.json",hist)
        save(op,"completion.json",{"additional_original_sources":added,"selected_s5_material":ambiguity[0]["material_selection"],"new_approvals":0})
        summary={"schema":"genesis.finish-input-material/v1","source":SOURCE,"documents":190,
            "historical_input_keys_with_bytes":len(rows),"newly_materialized_keys":len(added),"historical_input_versions_proven":0,
            "selected_s5_archive_material":digest,"remaining_material_choice_ambiguities":0,
            "newly_relocated_live_keys":len(resolved),"newly_relocated_file_occurrences":len(applied),"newly_relocated_membership_occurrences":member_count,
            "remaining_absent_live_keys":len(unresolved),"held_rename_occurrences":len(held),
            "candidate_prepared":False,"binding":False,"activation":False,"new_votes":0,"product_tests_repeated":0}
        save(summarydir,"summary.json",summary)
        print(json.dumps(summary,sort_keys=True),flush=True)
if __name__=="__main__":main()
