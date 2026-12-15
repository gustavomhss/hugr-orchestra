"""Validate the sealed Desktop output before proposing a new operator cursor."""
import json
from pathlib import Path
import re
import subprocess
import sys
import zipfile
from assemble import digest, encode, get, need


def read_archive(path, expected):
    need(digest(path.read_bytes()) == expected.removeprefix("sha256:"), "Actions artifact digest")
    archive = zipfile.ZipFile(path)
    names = archive.namelist()
    need(len(set(names)) == len(names) and archive.testzip() is None, "zip integrity")
    need(all(not Path(k).is_absolute() and ".." not in Path(k).parts for k in names), "zip paths")
    return archive


def finish(root, run, proof_sha, sealed_sha):
    rat = get(root / "submission/ratification.json")
    state = get(root / "current.json")
    job = get(root / "submission/job.json")
    need(job["cursor"] == digest((root / "current.json").read_bytes()), "cursor changed")
    need(digest((root / "submission/ratification.json").read_bytes()) == job["ratification"], "proposal drift")
    need(job["target"] == rat["product"] and job["parent"] == state["generation"] == rat["parent"], "parent")
    with read_archive(root / "proof.zip", proof_sha) as proof:
        names = ["active.json", "staged.json", "readback.json", "archive.sha256", "transport.sha256"]
        names += [f"S{i}.json" for i in range(1, 6)]
        receipts = {k: proof.read(k) for k in names}
    active = json.loads(receipts["active.json"])
    stage = json.loads(receipts["staged.json"])
    rb = json.loads(receipts["readback.json"])
    generation = active["generation"]
    need(re.fullmatch("[a-f0-9]{64}", generation) and generation != rat["parent"], "generation")
    need(active["ratification"] == job["ratification"] and active["source"] == rat["product"], "release")
    need(active["activated"] and active["emitted"] and active["parent"] == stage["current"] == rat["parent"], "activation")
    need(stage["kind"] == "staged" and stage["generation"] == generation == rb["generation"], "stage")
    need(stage["scopes"] == active["scopes"] and rb["unrelated"] == "not-configured", "project isolation")
    need([s["artifacts"] for s in active["scopes"]] == [69, 13, 11, 15, 82], "scope counts")
    bodies = {(r["scope"], r["key"]): r["sha256"] for r in rb["rows"]}
    need(len(bodies) == len(rb["rows"]) == rb["documents"] == 190, "incomplete readback")
    with read_archive(root / "sealed.zip", sealed_sha) as archive:
        names = sorted(archive.namelist())
        need(names == [f"part-{i:03}" for i in range(len(names))], "sealed parts")
        sealed = b"".join(archive.read(k) for k in names)
    need(digest(sealed) == receipts["transport.sha256"].decode().split()[0], "sealed digest")
    need(digest((root / "recipient.pem").read_bytes()) == rat["recipient"], "delivery recipient")
    name = "atlas-genesis-" + rat["product"][:12] + ".zip"
    target = root / name
    with target.open("xb") as out:
        subprocess.run(["openssl","cms","-decrypt","-binary","-inform","DER","-inkey",str(root / "operator.key"),
                        "-recip",str(root / "recipient.pem")], input=sealed, stdout=out, check=True, timeout=180)
    sha = receipts["archive.sha256"].decode().split()[0]
    with read_archive(target, sha) as z:
        bundle = json.loads(z.read("bundle.json"))
        need(bundle["generation"] == generation, "delivery mismatch")
        selection = json.loads(z.read(f"carrier/.atlas/cas/{generation[:2]}/{generation}"))
        need(selection["domains"] == bundle["mounts"] and selection["parent"] == rat["parent"], "selection")
        for i, mount, scope in zip(rat["scopes"], bundle["mounts"], active["scopes"], strict=True):
            lane, s = i["lane"], i["scope"]
            pub = json.loads(receipts[lane + ".json"])
            need(pub["emitted"] and all(pub["mount"][k] == v for k, v in mount.items()), "publication")
            need(s == mount["scope"] == scope["scope"] and mount["candidate"] == i["candidate_id"], "scope identity")
            need(mount["manifest"] == scope["manifest"], "manifest")
            if lane not in rat["changed"]:
                need(i["prior_manifest"] == mount["manifest"], "untouched scope changed")
            prefix = "stores/" + s + "/"

            def cas(key):
                return json.loads(z.read(prefix + ".atlas/cas/" + key[:2] + "/" + key))

            c = cas(mount["candidate"])
            need(c["source_revision"] == i["source"] and c["observed_head"] == i["head"], "candidate source")
            approval = z.read(prefix + "genesis-bindings/approvals/" + lane + ".json")
            need(digest(approval) == i["approval_sha256"], "approval drift")
            for decision in json.loads(approval)["decisions"]:
                for ref in [decision["request_ref"], decision["response_ref"]]:
                    need(digest(z.read(prefix + ref["payload_path"])) == ref["sha256"], "evidence drift")
            need(len(c["entries"]) == scope["artifacts"], "candidate count")
            for entry, prior in zip(cas(mount["manifest"])["entries"], c["entries"], strict=True):
                a = cas(entry["artifact"])
                need(entry["key"] == prior["key"] == a["key"] and a["result"] == prior["artifact"]["result"], "result")
                body = bytes(cas(cas(a["result"])["body"])["bytes"])
                need(digest(body) == bodies.pop((s, a["key"])), "HTTP body mismatch")
                reviews = [cas(h) for h in cas(a["receipt"])["reviews"]]
                need(sorted(v["reviewer"] for v in reviews) == sorted(i["reviewers"]) and len(reviews) == 2, "reviewers")
                for v in reviews:
                    need(v["contract"] == c["contract"] and v["inputs"] == prior["inputs_id"]
                         and v["result"] == a["result"] and v["criteria"] == c["criteria"], "review tuple")
            i["manifest"] = mount["manifest"]
    need(not bodies, "unread documents")
    cursor = {k: rat[k] for k in ["policies","runtime","capture","archive_sha256","scopes","baseline","product"]}
    cursor.update(archive=sha, filename=name, run=run, generation=generation)
    dest = root / "verified" / "releases" / rat["product"]
    dest.mkdir(parents=True)
    for k, data in receipts.items():
        (dest / k).write_bytes(data)
    (dest / "cursor.json").write_bytes(encode(cursor))
    (root / "verified/current.json").write_bytes(encode(cursor))
    print(name, sha, generation, "190 texts, 380 bindings verified")


if __name__ == "__main__":
    finish(Path(sys.argv[1]), int(sys.argv[2]), *sys.argv[3:])
