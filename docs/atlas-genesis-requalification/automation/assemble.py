"""Build a release proposal from two completed reviews and the previous verified ZIP."""
import base64
import hashlib
import json
from pathlib import Path
import re
import sys
import zipfile


def need(ok, message):
    if not ok:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def get(path):
    return json.loads(path.read_bytes())


def bind(raw, votes, lane):
    req = json.loads(raw)
    need(req["purpose"] == "runtime-import-binding", "wrong purpose")
    need(len(votes) == 2 and len(set(votes)) == 2, "two different reports required")
    decisions = []
    payloads = {f"requests/{lane}.json": raw}
    for letter, data in zip("AB", votes, strict=True):
        v = json.loads(data)
        need(re.fullmatch("[a-zA-Z0-9_-]{2,64}", v["reviewer"]), "reviewer")
        need(v["request_sha256"] == digest(raw), "wrong request")
        need(v["verdict"] == "PASS" and v["blockers"] == [], "review held")
        need(v["reasoning"].strip() and isinstance(v["limits"], list), "missing rationale")
        for k in ("contract", "purpose", "scope", "candidate_id", "entries"):
            need(v[k] == req[k], "review mismatch: " + k)
        need(v["criteria"] == [{"id": k, "verdict": "PASS"} for k in req["criteria"]], "criteria")
        ref = f"responses/{letter}/{lane}.json"
        payloads[ref] = data
        decision = {k: v[k] for k in ("reviewer", "purpose", "candidate_id", "contract",
                                       "verdict", "criteria", "entries")}
        decisions.append(dict(decision, decision_id_kind="response-sha256",
                              decision_id="sha256:" + digest(data),
                              request_ref=dict(payload_path=f"genesis-bindings/requests/{lane}.json",
                                               sha256=digest(raw)),
                              response_ref=dict(payload_path="genesis-bindings/" + ref, sha256=digest(data))))
    reviewers = [d["reviewer"] for d in decisions]
    need(len(set(r.casefold() for r in reviewers)) == 2, "duplicate reviewer")
    approval = dict(schema="genesis-native-binding-approval/v1", purpose=req["purpose"],
                    contract=req["contract"], candidate_id=req["candidate_id"],
                    reviewers=reviewers, decisions=decisions)
    payloads[f"approvals/{lane}.json"] = encode(approval)
    return payloads, reviewers


def assemble(root):
    state = get(root / "current.json")
    review = root / "review"
    plan = get(review / "report.json")
    pins = get(review / "pins.json")
    target = plan["target"]
    need(re.fullmatch("[0-9a-f]{40}", target) and target != state["product"], "duplicate or invalid cut")
    need(plan["previous"] == state["product"], "stale predecessor")
    need(not plan["reverted"], "full revert needs explicit reconciliation")
    changed = plan["prepare"]
    need(changed and changed == sorted(pins) == sorted(plan["candidates"]), "incomplete preparation")
    need(plan["active_source"] == state["baseline"], "capture moved")
    prior = root / "previous.zip"
    need(digest(prior.read_bytes()) == state["archive"], "previous delivery digest")
    proposal = {k: state[k] for k in ("policies", "runtime", "baseline", "capture", "archive_sha256")}
    proposal.update(product=target, parent=state["generation"], previous=state["product"],
                    principal="/root", decision="RATIFY_EXACT_ISOLATED_SET", changed=changed,
                    statement="Coordinator authorization limited to these five verified bindings and one isolated Linux transition. No user installation or override.",
                    recipient=digest((root / "recipient.pem").read_bytes()), scopes=[])
    files = {}
    with zipfile.ZipFile(prior) as z:
        bundle = json.loads(z.read("bundle.json"))
        need(bundle["generation"] == state["generation"], "previous generation")
        pred = {k[8:]: base64.b64encode(z.read(k)).decode() for k in z.namelist()
                if (k.startswith("carrier/.atlas/") and not k.endswith("/")) or k == "carrier/ratification.json"}
        files["predecessor.json"] = encode(pred)
        proposal["predecessor_sha256"] = digest(files["predecessor.json"])
        for index, (old, mount) in enumerate(zip(state["scopes"], bundle["mounts"], strict=True), 1):
            lane = old["lane"]
            need(lane == "S" + str(index) and old["scope"] == mount["scope"], "lane order")
            need(old["candidate_id"] == mount["candidate"] and old["manifest"] == mount["manifest"], "prior manifest")
            item = dict(old, prior_manifest=mount["manifest"])
            del item["manifest"]
            if lane in changed:
                raw = (review / (lane + ".json")).read_bytes()
                req = json.loads(raw)
                need(req["source_revision"] == req["observed_head"] == target, "request target")
                need(req["scope"] == old["scope"] and req["candidate_id"] == plan["candidates"][lane]["candidate"], "candidate")
                need(re.fullmatch("[0-9a-f]{64}", pins[lane]), "invalid digest")
                votes = [(root / k / (lane + ".json")).read_bytes() for k in ("A", "B")]
                payloads, reviewers = bind(raw, votes, lane)
                item.update(source=target, head=target, incremental=True, reviewers=reviewers,
                            candidate_id=req["candidate_id"], candidate_sha256=pins[lane],
                            approval_sha256=digest(payloads[f"approvals/{lane}.json"]), request_sha256=digest(raw))
            else:
                prefix = "stores/" + mount["scope"] + "/genesis-bindings/"
                payloads = {f"{k}/{lane}.json": z.read(prefix + k + "/" + lane + ".json")
                            for k in ("requests", "approvals", "responses/A", "responses/B")}
                need(digest(payloads[f"approvals/{lane}.json"]) == item["approval_sha256"], "prior binding")
            for path, data in payloads.items():
                files["genesis-bindings/" + path] = data
            proposal["scopes"].append(item)
    need(len(proposal["scopes"]) == 5 and set(changed) <= {s["lane"] for s in proposal["scopes"]}, "scope set")
    files["ratification.json"] = encode(proposal)
    files["recipient.pem"] = (root / "recipient.pem").read_bytes()
    files["report.json"] = (review / "report.json").read_bytes()
    # No proposal is emitted until both decisions cover every changed candidate.
    out = root / "submission"
    out.mkdir()
    for path, data in files.items():
        (out / path).parent.mkdir(parents=True, exist_ok=True)
        (out / path).write_bytes(data)
    (out / "job.json").write_bytes(encode(dict(target=target, parent=state["generation"],
                                               ratification=digest(files["ratification.json"]),
                                               cursor=digest((root / "current.json").read_bytes()))))


if __name__ == "__main__":
    assemble(Path(sys.argv[1]))
