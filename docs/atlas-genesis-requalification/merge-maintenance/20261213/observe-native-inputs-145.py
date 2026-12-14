#!/usr/bin/env python3
"""Observe historical predecessor source keys using the exact pinned runtime on two clean checkouts.
No product tests, prepare/publish, model calls, reviewer evidence changes or serving state."""
import collections
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import tarfile
import zipfile

C = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
TARGET = "bb503fc413e8356a83b57f2595d553df0b8a9ebf"
R = "34da8aa2aa2685324894aa3f8c52cfcf6d525b12"
GRAPH = "5d4a59032551d099ff99211f67faa308fcab3bd9"
GP = "docs/atlas-genesis-requalification/merge-maintenance/20261213/native-dependency-preflight.json"
SOURCE = "modules/atlas/packages/adapter-io/src/ownership-input.ts"
DIGESTS = {
    "runtime.zip": "e462cbb86efbcf1f2c58de0c85bc779cf765c8a6590f047d8a03202b5a581b77",
    "operator.zip": "4c8583bba268b08535e4ad4c205bbf2d4581ac567b532f2afd5504a14082d4ae",
    "bridge.zip": "32afd5bcce0ca076f0cdf248f8dfa16a4d827597448d9c893bef61e1e333d4ba",
}

def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def digest(data):
    return hashlib.sha256(data).hexdigest()

def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args])

def data(commit, path):
    return git("show", commit + ":" + path)

def save(path, obj):
    path.write_text(json.dumps(obj, sort_keys=True, indent=2) + "\n")

def exact_member(z, name):
    need(z.namelist().count(name) == 1, "archive member count: " + name)
    return z.read(name)

def tree(commit):
    result = {}
    for row in git("ls-tree", "-r", "-z", commit).split(b"\0"):
        if row:
            meta, path = row.split(b"\t", 1)
            result[path.decode()] = meta.decode().split()[2]
    return result

def public_path(path):
    parts = pathlib.PurePosixPath(path).parts
    lower = path.lower()
    return (bool(parts) and not path.startswith("/") and ".." not in parts
            and all(x not in {".git", ".atlas"} for x in parts)
            and not any(s in lower for s in ("oracle", "reserved", "judgments/", "judge-", "genesis-chatgpt-results", "atlas-genesis-requalification", ".env", "credentials", "secrets/")))

def main():
    need(os.environ.get("GITHUB_ACTIONS") == "true" and sys.platform == "linux", "Linux CI only")
    root = pathlib.Path(sys.argv[1]).resolve()
    out = pathlib.Path(sys.argv[2]).resolve()
    out.mkdir(parents=True, exist_ok=False)
    for name, sha in DIGESTS.items():
        need(digest((root/name).read_bytes()) == sha, "artifact digest: " + name)
    with zipfile.ZipFile(root/"operator.zip") as z:
        previous = json.loads(exact_member(z, "incoming-predecessors.json"))
    with zipfile.ZipFile(root/"bridge.zip") as z:
        bridge = json.loads(exact_member(z, "native-predecessor-bridge.json"))
        index = json.loads(exact_member(z, "successor-index-145.json"))
    need(index["target"] == TARGET and index["events"] == 145, "index scope")
    need(len(previous["rows"]) == len(bridge["predecessors"]) == 50, "predecessor population")
    need(git("rev-parse", GRAPH+":"+GP).decode().strip() == "2ced6486ef8bb6ea56b873602f623dbfd3e80d76", "graph pin")
    graph = json.loads(data(GRAPH, GP))
    indexed = {x["id"]: x["latest"] for x in index["documents"]}
    need(len(indexed) == 70 and len(graph["nodes"]) == 74, "closure population")
    closure = []
    for n in graph["nodes"]:
        ident = n["id"]
        if ident in indexed:
            ref = indexed[ident]
            kind = "EXACT_AUTHOR_SUCCESSOR"
        elif "retention" in n:
            ref = n["retention"]["base"]
            kind = "RETAINED_BODY_NOT_NATIVE_REUSE"
        elif "overlay" in n:
            ref = n["overlay"]
            kind = "STRUCTURED_OVERLAY_NOT_REPLACEMENT_BODY"
        else:
            raise RuntimeError("unmapped closure node: " + ident)
        raw = data(ref["commit"], ref["path"])
        need(git("rev-parse", ref["commit"]+":"+ref["path"]).decode().strip() == ref["git_blob"], "closure body blob")
        need("bytes" not in ref or len(raw) == ref["bytes"], "closure body length")
        closure.append({"id": ident, "kind": kind, "sha256": digest(raw), "bytes": len(raw),
                        "git_blob": ref["git_blob"], "ref": ref,
                        "predecessors": [p["id"] for p in n["historical_build_predecessors"]],
                        "wave": n["wave"], "approval": "NOT_ASSERTED_FOR_CURRENT_CLOSURE"})
    save(out/"closure-74.json", closure)
    before, after = tree(C), tree(TARGET)
    hist = {x["id"]:x for x in bridge["predecessors"]}
    need(set(hist) == {x["id"] for x in previous["rows"]}, "predecessor join")
    keys = set()
    specs = []
    for row in previous["rows"]:
        refs = set()
        excluded = []
        for s in row["sources"]:
            p = s.get("path")
            if isinstance(p, str) and public_path(p) and (p in before or p in after) and s["state"] != "HISTORICAL_CUSTODY_ONLY_NOT_CURRENT_TREE":
                refs.add("file:"+p)
            else:
                excluded.append({"path": p, "state": s["state"]})
        for k in row["membership_selectors"]:
            need(k.startswith("members:") and public_path(k[8:]), "membership scope")
            refs.add(k)
        keys.update(refs)
        specs.append({"id": row["id"], "keys": sorted(refs), "excluded_historical_or_non_public": excluded})
    need(len({k for k in keys if k.startswith("members:")}) == 21, "selector population")
    save(root/"keys.json", sorted(keys))
    with zipfile.ZipFile(root/"runtime.zip") as z:
        names = {"genesis-evaluation-runtime.tar.gz","runtime-identity.json","runtime-metadata.json","checksums.sha256"}
        need(set(z.namelist()) == names and len(z.namelist()) == 4, "runtime member set")
        release = root/"release"
        release.mkdir()
        for name in names:
            (release/name).write_bytes(exact_member(z,name))
    meta = json.loads((release/"runtime-metadata.json").read_bytes())
    need(meta["source_revision"] == R, "runtime source pin")
    checks = {}
    for row in (release/"checksums.sha256").read_text().splitlines():
        sha, name = row.split()
        name = name.lstrip("*")
        need(name in names and name != "checksums.sha256" and re.fullmatch("[0-9a-f]{64}",sha), "release checksum entry")
        checks[name] = sha
    need(set(checks) == names-{"checksums.sha256"}, "release checksum population")
    for name, sha in checks.items():
        need(digest((release/name).read_bytes()) == sha, "runtime member digest")
    runtime = root/"runtime"
    runtime.mkdir()
    with tarfile.open(release/"genesis-evaluation-runtime.tar.gz") as t:
        t.extractall(runtime, filter="data")
    bun = runtime/"bin/bun"
    atlas = runtime/"modules/atlas"
    observer = runtime/SOURCE
    need(digest(bun.read_bytes()) == meta["bun_sha256"], "Bun identity")
    need(observer.read_bytes() == data(R,SOURCE), "observer not exact source")
    observer_sha = digest(observer.read_bytes())
    clean = {k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","TMPDIR") if k in os.environ}
    clean.update(GIT_OPTIONAL_LOCKS="0",GIT_TERMINAL_PROMPT="0")
    code = '''
import { observeOwnershipInput } from "./packages/adapter-io/src/ownership-input.ts";
const keys = JSON.parse(await Bun.file(process.env.GENESIS_KEYS).text());
const root = process.env.GENESIS_ROOT;
const rows = keys.map(key => ({key, observation: observeOwnershipInput(root, key)}));
await Bun.write(process.env.GENESIS_OUT, JSON.stringify(rows));
'''
    observed = {}
    for label, commit in (("baseline",C),("target",TARGET)):
        work = root/label
        git("worktree","add","--detach",str(work),commit)
        need(git("-C",str(work),"rev-parse","HEAD").decode().strip() == commit, "worktree pin")
        need(not git("-C",str(work),"status","--porcelain"), "worktree dirty before native observation")
        dest = root/(label+"-native.json")
        env = dict(clean, GENESIS_KEYS=str(root/"keys.json"), GENESIS_ROOT=str(work), GENESIS_OUT=str(dest))
        subprocess.run([str(bun),"-e",code],cwd=atlas,env=env,check=True,timeout=600)
        rows = json.loads(dest.read_text())
        need([r["key"] for r in rows] == sorted(keys), "observer key population")
        for r in rows:
            obs = r["observation"]
            need(obs["kind"] in ("present","absent","unavailable"), "observer kind")
            if obs["kind"] == "present":
                need(re.fullmatch("[0-9a-f]{64}",obs["version"]), "native version shape")
        observed[label] = {r["key"]:r["observation"] for r in rows}
        need(not git("-C",str(work),"status","--porcelain"), "worktree dirty after native observation")
    need(observer_sha == digest(observer.read_bytes()), "observer changed")
    rows = []
    for k in sorted(keys):
        a,b = observed["baseline"][k],observed["target"][k]
        if a["kind"] == b["kind"] == "present":
            state = "PRESENT_SAME_VERSION" if a["version"] == b["version"] else "PRESENT_CHANGED_VERSION"
        elif a["kind"] == b["kind"] == "absent":
            state = "BOTH_ABSENT"
        elif "unavailable" in (a["kind"],b["kind"]):
            state = "UNAVAILABLE"
        else:
            state = "PRESENCE_CHANGED"
        rows.append({"key":k,"baseline":a,"target":b,"disposition":state})
    save(out/"observations.json",rows)
    by = {x["key"]:x for x in rows}
    predecessors = []
    for s in specs:
        counts = collections.Counter(by[k]["disposition"] for k in s["keys"])
        h = hist[s["id"]]
        predecessors.append({**s,"observed_key_dispositions":dict(counts),
            "changed_keys":[k for k in s["keys"] if by[k]["disposition"] in ("PRESENT_CHANGED_VERSION","PRESENCE_CHANGED")],
            "historical_result":h["historical_result"],"historical_inputs":h["historical_inputs"],
            "current_result":None,"current_inputs_id":None,"binding":"NOT_RUN"})
    save(out/"predecessor-observations.json",predecessors)
    summary = {"schema":"genesis.actual-input-observation-145/v1","baseline":C,"target":TARGET,"runtime":R,
        "observer_sha256":observer_sha,"runtime_archive_sha256":DIGESTS["runtime.zip"],
        "keys":len(keys),"predecessors":50,"closure_nodes":len(closure),
        "closure_kinds":dict(collections.Counter(x["kind"] for x in closure)),
        "all_dispositions":dict(collections.Counter(x["disposition"] for x in rows)),
        "membership_dispositions":dict(collections.Counter(x["disposition"] for x in rows if x["key"].startswith("members:"))),
        "predecessors_with_observed_changed_keys":sum(bool(x["changed_keys"]) for x in predecessors),
        "limits":["Actual native observations in clean C and target worktrees, not historical restored materialization or complete candidate vectors.",
            "No reserved or historical-only evidence payloads opened; omitted keys remain explicitly listed.",
            "Closure body identity is not proof of applicable semantic approvals or native dependency result identities."],
        "candidate_prepared":False,"binding":False,"semantic_votes":0,"provider_calls":0,
        "product_tests_repeated":0,"publication":False,"cursor_advanced":False}
    save(out/"summary.json",summary)
    print(json.dumps(summary,sort_keys=True),flush=True)

if __name__ == "__main__":
    main()
