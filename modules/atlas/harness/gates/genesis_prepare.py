"""Prepare only the affected stores. This process cannot publish a generation."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import zipfile

import genesis_delta as delta
from genesis_freshness import BASE, ROOT, document, git, require, tree

CAPTURE = "c48b2807247707222e9e9854f43a08d7655b12fe"
OPERATOR = "626cf549fe05d445e4d17523f65a8bd0a4f6f81fa089fe1ca9b559a7b787f7b1"
INSTALLED = "618efb53d6821acdb01a4236c63a01160e3382c0364190b3d2e33e85fc99d6f3"
PREFIX = "genesis-import-capture"
RUNTIME = "apps/cli/script/genesis/runtime.js.gz"
RUNTIME_SHA = "a50c7acae33c01ba9eab5dfe95f847fcaa5501d0d3a73857171f398dd2529675"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as stream:
        stream.write((json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode())


def restore_operator(archive, scratch):
    path = scratch / "baseline.bundle"
    path.write_bytes(archive.read("capture.bundle"))
    git("bundle", "verify", str(path))
    git("fetch", "--quiet", "--no-tags", str(path), "HEAD")
    require(git("rev-parse", "FETCH_HEAD").decode().strip() == CAPTURE, "capture identity")
    require(git("rev-parse", CAPTURE + "^1").decode().strip() == delta.ACTIVE, "capture parent")


def restore_installed(archive, lane, scratch):
    """Rehydrate from the private installed ZIP when the original CI archive expires."""
    bundle = json.loads(archive.read("bundle.json"))
    require(bundle["generation"] == delta.GENERATION, "installed generation")
    mount = bundle["mounts"][int(lane[1:])-1]
    prefix = "stores/" + mount["scope"] + "/"

    def cas(key):
        return json.loads(archive.read(prefix + ".atlas/cas/" + key[:2] + "/" + key))

    def body(key):
        obj = cas(key)
        require(obj["kind"] == "ownership-body", "invalid stored body")
        return bytes(obj["bytes"])

    prior = cas(mount["candidate"])
    pack = json.loads(body(prior["transport"]["body"]))
    root = scratch / "stores" / prior["scope"]
    objects = {r["reference"]["payload_path"]: body(r["body"]) for r in prior["references"]}
    for obs in prior["observations"]:
        if obs["key"].startswith("file:" + PREFIX + "/"):
            path = obs["key"][5:]
            objects[path] = archive.read(prefix + path)
            require(digest(objects[path]) == obs["sha256"], "installed input drift")
    for path, data in objects.items():
        require(path == PREFIX + "/objects/" + digest(data), "capture object mismatch")
        (root / path).parent.mkdir(parents=True, exist_ok=True)
        (root / path).write_bytes(data)
    for art, entry in zip(pack["artifacts"], prior["entries"], strict=True):
        target = root / PREFIX / lane / art["body"]["path"]
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body(cas(entry["artifact"]["result"])["body"]))
    return mount["candidate"], prior, pack


def exact_source_entry(revision, name):
    """Read one literal Git entry. Only successful empty output proves absence."""
    require(isinstance(revision, str) and re.fullmatch(r"[0-9a-f]{40}", revision),
            "expected a full source commit")
    require(isinstance(name, str) and "\0" not in name
            and all(part not in ("", ".", "..") for part in name.split("/")),
            "invalid source path for deletion proof")
    resolved = git("rev-parse", "--verify", "--end-of-options", revision + "^{commit}")
    require(resolved == (revision + "\n").encode(), "source commit identity mismatch")
    listed = git("--literal-pathspecs", "ls-tree", "--full-tree", "-z", revision, "--", name)
    if not listed:
        return None
    require(listed.endswith(b"\0") and listed.count(b"\0") == 1, "ambiguous deletion evidence " + name)
    info, separator, matched = listed[:-1].partition(b"\t")
    require(separator and matched == name.encode("utf-8"), "nonliteral deletion evidence " + name)
    return info


def assert_deleted_note(name, files, target, refs, inputs):
    # A tombstone is documentary evidence, not consent to remove an existing
    # source binding or to refresh a missing/nonregular runtime input.
    require(name not in refs and "file:" + name not in inputs,
            "removed or non-regular source requires transport review " + name)
    require(name not in files and exact_source_entry(target, name) is None,
            "source disposition mismatch " + name)
    prior = exact_source_entry(BASE, name)
    require(prior is not None and re.fullmatch(rb"100(?:644|755) blob [0-9a-f]{40}", prior),
            "deletion has no regular baseline source " + name)
    require(git("cat-file", "-t", prior.split()[-1].decode()) == b"blob\n",
            "deletion baseline blob unavailable " + name)


def maintain(art, lane, root, files, report, index, rows):
    key = lane + ":" + art["key"]
    body = art["body"]
    path = root / PREFIX / lane / body["path"]
    original = path.read_bytes()
    require(digest(original) == body["sha256"], "capture body drift " + key)
    changes = report["outstanding"]
    if key not in changes["direct"]:
        return
    refs = {r["path"]: r for r in art["source_refs"]}
    inputs = dict.fromkeys(art["input_keys"])
    target = report["target"]

    def refresh(name):
        require(name in files and files[name].split(":")[0] in ("100644", "100755"),
                "removed or non-regular source requires transport review " + name)
        oid = files[name].split(":")[1]
        data = git("cat-file", "blob", oid)
        refs[name] = dict(path=name, commit=target, git_blob_sha=oid, sha256=digest(data))
        inputs["file:" + name] = None
        return data

    for name in changes["sources"]:
        if name in refs or "file:" + name in inputs:
            refresh(name)
    if key in changes["bodies"]:
        row = index[key]
        name = ROOT + row["path"]
        data = refresh(name)
        if row["disposition"] == "structured_overlay":
            art["evidence"].append("Updated structured overlay at " + target + " for " + name)
        else:
            path.write_bytes(data)
            body.update(sha256=digest(data), byte_length=len(data))
            art["evidence"].append("Updated body from " + name + " at " + target)
    for row in rows:
        if key not in row["documents"] or not set(row["sources"]).intersection(changes["notes"]):
            continue
        for name, stamp in sorted(row["sources"].items()):
            if stamp == "deleted":
                assert_deleted_note(name, files, target, refs, inputs)
                continue
            require(files.get(name) == stamp, "source disposition mismatch " + name)
            refresh(name)
        art["evidence"].append("Git maintenance at " + target + ". " + row["note"])
    art["source_refs"] = list(refs.values())
    art["input_keys"] = list(inputs)


def compare(lane, prior, current, report):
    for k in ("implementation", "scope", "contract", "criteria", "roots", "required_artifact_keys", "references"):
        require(prior[k] == current[k], "changed native contract or history " + k)
    changes = {"result": [], "input": [], "dependency": []}
    entries = []
    allowed = set(report["outstanding"]["direct"] + report["outstanding"]["downstream"])
    for old, new in zip(prior["entries"], current["entries"], strict=True):
        k = new["key"]
        require(k == old["key"], "unexpected entry set")
        result = new["artifact"]["result"]
        entries.append(dict(key=k, result=result, inputs=new["inputs_id"]))
        if result != old["artifact"]["result"]:
            changes["result"].append(k)
        elif old["inputs_id"] != new["inputs_id"]:
            changes["input" if old["inputs"] != new["inputs"] else "dependency"].append(k)
        else:
            continue
        require(lane + ":" + k in allowed, "unplanned native delta " + k)
    return changes, entries


def prepare(lane, archive, installed, scratch, files, report):
    if installed:
        bundle = json.loads(archive.read("bundle.json"))
        scope = bundle["mounts"][int(lane[1:])-1]["scope"]
    else:
        record = json.loads(archive.read(lane + ".candidate.json"))
        scope = record["candidate"]["scope"]
    root = scratch / "stores" / scope
    git("worktree", "add", "--quiet", "--detach", str(root), report["target"])
    require(not (root / PREFIX).exists() and not (root / PREFIX).is_symlink(), "capture namespace occupied")
    if installed:
        previous_id, prior, pack = restore_installed(archive, lane, scratch)
    else:
        previous_id, prior = record["candidate_id"], record["candidate"]
        pack = json.loads(archive.read(lane + ".package.json"))
        git("-C", str(root), "restore", "--source=" + CAPTURE, "--worktree", "--", PREFIX)
    require(prior["observed_head"] == CAPTURE and prior["source_revision"] == delta.ACTIVE, "baseline")
    require(pack["scope"] == scope == prior["scope"], "scope mismatch")
    side = root / ".atlas"
    require(not side.is_symlink() and not (side / "cas").exists(), "unexpected native store")
    side.mkdir(exist_ok=True)
    with (side / "genesis-runtime").open("xb") as marker:
        marker.write(b"orchestra-atlas-genesis/v1\n")
    index = {row["id"]: row for row in document(files, "index.json")["documents"]}
    rows = document(files, "updates.json")
    pack["source_revision"] = report["target"]
    for art in pack["artifacts"]:
        maintain(art, lane, root, files, report, index, rows)
    relative = prior["transport"]["path"]
    require(relative == PREFIX + "/" + lane + "/native-package.json", "transport path")
    write(root / relative, pack)
    env = {"PATH": os.environ["PATH"], "HOME": str(scratch), "GIT_CONFIG_NOSYSTEM": "1",
           "GIT_CONFIG_GLOBAL": os.devnull}
    dest = scratch / (lane + ".candidate.json")
    command = ["node", str(scratch / "runtime.mjs"), "prepare", str(root), relative]
    subprocess.run([*command, str(dest)], env=env, check=True, timeout=480, stdout=subprocess.DEVNULL)
    repeat = scratch / (lane + ".repeat.json")
    subprocess.run([*command, str(repeat)], env=env, check=True, timeout=480, stdout=subprocess.DEVNULL)
    require(dest.read_bytes() == repeat.read_bytes(), "unstable native identity")
    require(not (side / "projection.json").exists(), "unexpected publication")
    record = json.loads(dest.read_bytes())
    candidate = record["candidate"]
    require(candidate["source_revision"] == candidate["observed_head"] == report["target"], "target drift")
    require(candidate["repo_root"] == str(root), "carrier drift")
    changes, entries = compare(lane, prior, candidate, report)
    request = dict(purpose="runtime-import-binding", candidate_id=record["candidate_id"], scope=scope,
                   contract=candidate["contract"], criteria=candidate["criteria"], entries=entries,
                   root=str(root), source_revision=report["target"], observed_head=candidate["observed_head"],
                   transport_sha256=candidate["transport"]["sha256"])
    return request, dict(previous=previous_id, candidate=record["candidate_id"], changes=changes,
                         unchanged=len(entries) - sum(map(len, changes.values())))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--work", required=True, type=Path)
    parser.add_argument("--previous")
    args = parser.parse_args()
    report = delta.plan(args.previous)
    scratch = args.work.resolve()
    scratch.mkdir(parents=True, exist_ok=False)
    requests = {}
    report["candidates"] = {}
    if report["prepare"]:
        stamp = digest(args.archive.read_bytes())
        require(stamp in (OPERATOR, INSTALLED), "unrecognized baseline archive")
        runtime = gzip.decompress(git("show", report["target"] + ":" + RUNTIME))
        require(digest(runtime) == RUNTIME_SHA, "reconcile changed runtime before preparing")
        (scratch / "runtime.mjs").write_bytes(runtime)
        files = tree(report["target"])
        with zipfile.ZipFile(args.archive) as archive:
            if stamp == OPERATOR:
                restore_operator(archive, scratch)
            for lane in report["prepare"]:
                requests[lane], summary = prepare(lane, archive, stamp == INSTALLED, scratch, files, report)
                report["candidates"][lane] = summary
                print(lane, summary, flush=True)
    # Publish only neutral requests, after the entire selected set was checked.
    for lane, request in requests.items():
        write(scratch / "review" / (lane + ".json"), request)
    write(scratch / "review" / "report.json", report)


if __name__ == "__main__":
    main()
