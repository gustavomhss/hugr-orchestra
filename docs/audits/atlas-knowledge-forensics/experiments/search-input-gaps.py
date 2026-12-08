import hashlib, importlib.util, json, sys
from pathlib import Path
audit=Path(sys.argv[1]); output=Path(sys.argv[2])
spec=importlib.util.spec_from_file_location("reconcile",audit/"tools/reconcile-historical-inputs.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
proof=json.loads((audit/"inventory/historical-input-reconciliation-proof.json").read_bytes())
plan=json.loads((audit/"inventory/historical-input-reconciliation-plan.json").read_bytes())
pins=sorted(set(plan["historicalRefs"]+[d["ref"] for d in plan["domains"]]+[plan["integration"],plan["target"],"882752dea940817edbc261d8b5763bde32872e7e","7d061680066042ab106e7682985b20842c5d1bd8"]))
missing=m.fetch(pins)
r=m.Reader()
try:
    p=plan["domains"][0]
    pack=json.loads(m.at(r,p["ref"],p["manifest"]))
    expected={}
    for a in pack["artifacts"]:
        for ref in [*a["source_refs"],a["recipe_ref"],a["producer_request_ref"],a["producer_response_ref"],*a["semantic_review_refs"],*a["runtime_receipt_refs"]]:
            k=ref.get("path",ref.get("payload_path"))
            expected.setdefault(k,set()).add(ref["sha256"])
    for line in m.git("config","--local","--name-only","--get-regexp","^http\\..*\\.extraheader$",check=False).stdout.decode().splitlines():
        m.git("config","--local","--unset-all",line,check=False)
    rows=[]
    for entry in proof["unresolvedDistinctKeys"]:
        path=entry["key"].removeprefix("file:")
        m.need(m.safe(path),"unsafe-key")
        candidates={}
        for pin in pins:
            t=m.tree(pin)
            item=t.get(path) if t else None
            if item and item[1]=="blob" and item[0] in ("100644","100755"):
                digest,n=r.digest(item[2])
                c=candidates.setdefault(item[2],{"gitBlob":item[2],"sha256":digest,"bytes":n,"revisions":[]})
                c["revisions"].append(pin)
        e=expected.get(path,set()); matches=[c for c in candidates.values() if c["sha256"] in e]
        status="DECLARED_DIGEST_MATCH" if matches else "CANDIDATE_BYTES_NO_EXPECTED_VERSION" if len(candidates)==1 else "MULTIPLE_CANDIDATE_VERSIONS" if candidates else "NOT_LOCATED_IN_SCOPED_PINS"
        rows.append({"key":entry["key"],"occurrences":entry["occurrences"],"artifacts":entry["artifacts"],"declaredDigests":sorted(e),"candidates":list(candidates.values()),"state":status})
    m.need(len(rows)==17 and sum(x["occurrences"] for x in rows)==40,"gap-census")
    from collections import Counter
    summary={"status":"PASS_SCOPED_HISTORICAL_SEARCH_NOT_NATIVE_BINDING","pins":len(pins),"unavailablePins":missing,"distinctKeys":len(rows),"occurrences":40,"keyStates":dict(Counter(x["state"] for x in rows)),"occurrenceStates":{s:sum(x["occurrences"] for x in rows if x["state"]==s) for s in sorted({x["state"] for x in rows})},"nativeVersionProof":0,"modelCalls":0,"activated":False}
    output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps({"summary":summary,"rows":rows},indent=2)+"\n")
    print("ATLAS_INPUT_GAP_SEARCH="+json.dumps(summary,separators=(",",":")))
    for row in rows:print("ATLAS_INPUT_GAP_ROW="+json.dumps(row,separators=(",",":")))
finally:r.close()
