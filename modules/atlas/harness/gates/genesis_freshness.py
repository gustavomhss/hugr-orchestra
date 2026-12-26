"""Git-side Genesis freshness. A disposition updates documentation, never native authority."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys

ROOT = "modules/atlas/docs/genesis-maintenance/"
BASE = "1e0e018be15078dc3e6a04ae7fa6021ed26ec2c2"
# Public selectors and graph only, from the five prepared scopes in Actions 49436640551.
PINS = {
    "S1": "157b42e784f68886672349bf0d47a3ef6dc1a615dd4195f8fb6f17b98d5e7138",
    "S2": "768f08bb13bb6168366aa52ae391609a189fbb5d5605f25aa6dcee7f93b4201b",
    "S3": "cd322b95310b3632552a32638d0c65bcd10ca3a2f6a490f4df9189fdaeb99837",
    "S4": "9ee6ff44ed4a6ca8c6dd0fc7d8bbc8540f73a3617117a8b1ee4aca5cae89e447",
    "S5": "5123a12f00ebc10b50753a2fb767ab75beece69f2ef32f916c7f2bccf46d7730",
    "absent": "2ab6209536fea761b21980428b7a3873179ec8d040eff04638e357bb401a9cb1",
}


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args])


def tree(rev):
    entries = git("ls-tree", "--full-tree", "-rz", rev)
    result = {}
    for row in entries.split(b"\0"):
        if not row:
            continue
        meta, name = row.split(b"\t", 1)
        mode, _, oid = meta.decode().split()
        result[name.decode()] = mode + ":" + oid
    return result


def document(files, name, pin=None):
    path = ROOT + name
    value = files.get(path, "")
    require(value.startswith("100644:"), "missing regular document " + path)
    raw = git("cat-file", "blob", value.split(":")[1])
    if pin:
        require(sha256(raw).hexdigest() == pin, "source map drift " + name)
    return json.loads(raw)


def routes(files):
    exact, members, dependents = defaultdict(set), defaultdict(set), defaultdict(set)
    keys = set()
    for lane, pin in PINS.items():
        data = document(files, "watch/" + lane + ".json", pin)
        if lane == "absent":
            for selector, targets in data.items():
                kind, path = selector.split(":", 1)
                (exact if kind == "file" else members)[path].update(targets)
            continue
        names = [lane + ":" + key for key, _ in data["entries"]]
        keys.update(names)
        for i, (_, deps) in enumerate(data["entries"]):
            for dep in deps:
                dependents[lane + ":" + dep].add(names[i])
        for directory, ids, leaves in data["files"]:
            for leaf in leaves:
                path = directory + "/" + leaf if directory else leaf
                exact[path].update(names[i] for i in ids)
        for path, ids in data["members"].items():
            members[path].update(names[i] for i in ids)
    require(len(keys) == 190 and dependents.keys() <= keys, "incomplete Genesis graph")
    # The CLI refresh operation and its guard were introduced after this capture.
    for path in ("apps/cli/src/commands/handlers/genesis-refresh.ts",
                 "apps/cli/src/commands/handlers/genesis.ts",
                 "apps/cli/test/genesis-refresh.test.ts",
                 ".github/workflows/atlas-genesis-bundle.yml"):
        exact[path].add("S5:s5.cli.source-l1.adopted")
    for path in (".github/workflows/atlas-freshness.yml",
                 ".github/workflows/genesis-retention.yml",
                 "modules/atlas/harness/gates/genesis_baseline.py",
                 "modules/atlas/harness/gates/test_genesis_baseline.py",
                 "modules/atlas/harness/gates/genesis_freshness.py",
                 "modules/atlas/harness/gates/test_genesis_freshness.py",
                 "modules/atlas/harness/gates/genesis_delta.py",
                 "modules/atlas/harness/gates/genesis_prepare.py",
                 "modules/atlas/harness/gates/test_genesis_delta.py"):
        exact[path].add("S4:S4:L1:coverage-governance")
    # Reviewed S5 transport successor bindings are explicit post-capture source routes.
    # The historical watch maps and retired source selectors stay pinned.
    for path in (ROOT + "transport-reviews/s5-omni-retirement.json",
                 ".github/workflows/fabric-sync.yml", "script/fabric-sync.sh",
                 "native/omni-source.json", "turbo.json"):
        exact[path].update(("S5:platform200:manifest", "S5:platform200:a-02",
                            "S5:platform200:b-04"))
    return keys, exact, members, dependents


def affected(old, new, exact, members, dependents):
    hits = {}
    for path in sorted(old.keys() | new.keys()):
        if old.get(path) == new.get(path):
            continue
        direct = set(exact.get(path, ()))
        # Membership is about names. Keep watching the contents of new members
        # until the next capture brings them into the explicit file map.
        if path not in old or path not in new:
            for parent in Path(path).parents:
                direct.update(members.get(parent.as_posix(), ()))
        if not direct:
            continue
        require(path not in new or new[path].split(":")[0] in ("100644", "100755"),
                "non-regular monitored source " + path)
        seen = set(direct)
        queue = list(direct)
        while queue:
            extra = set(dependents.get(queue.pop(), ())) - seen
            queue.extend(extra)
            seen.update(extra)
        hits[path] = {"observed": new.get(path, "deleted"), "direct": sorted(direct),
                      "downstream": sorted(seen - direct)}
    return hits


def pending(hits, updates):
    seen = set()
    resolved = set()
    for change in updates:
        require(change["decision"] in ("updated", "retained"), "invalid maintenance decision")
        require(isinstance(change["note"], str) and change["note"].strip(), "missing maintenance rationale")
        require(isinstance(change["sources"], dict) and change["sources"], "empty maintenance group")
        require(isinstance(change["documents"], list) and change["documents"], "missing documents")
        matched = set()
        for path, stamp in change["sources"].items():
            # A stale disposition is still a disposition. Native preparation
            # cannot reconcile two rows for the same source in either order.
            require(path not in seen, "duplicate source disposition " + path)
            seen.add(path)
            if path not in hits:
                raise ValueError("remove obsolete disposition for " + path)
            if stamp != hits[path]["observed"]:
                continue
            matched.update(hits[path]["direct"])
            resolved.add(path)
        require(matched <= set(change["documents"]), "maintenance misses " + str(sorted(matched - set(change["documents"]))))
    return {path: hit for path, hit in hits.items() if path not in resolved}


def check_index(files, keys, original):
    index = document(files, "index.json")
    rows = index["documents"]
    ids = {row["id"] for row in rows}
    require(index["schema"] == "orchestra.genesis.git-maintenance/v1" and index["historical_documents"] == len(keys),
            "invalid maintenance index")
    require(len(rows) == len(ids) == len({r["path"] for r in rows}) and ids <= keys, "invalid document identities")
    require({(r["id"], r["path"]) for r in original["documents"]} <= {(r["id"], r["path"]) for r in rows},
            "original indexed document missing or remapped")
    for row in rows:
        name = row["path"]
        require(name.startswith("documents/") and files.get(ROOT + name) == "100644:" + row["git_blob"],
                "refresh index blob for " + name)
    for entry in document(files, "documents/s5/platform200-manifest.json")["entries"]:
        path = entry["path"]
        require(entry["current"]["path"] == path and files.get(path) == "100644:" + entry["current"]["git_blob"],
                "refresh Platform200 locator for " + path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path)
    parser.add_argument("--staged", action="store_true", help="compare the staged Git tree before committing")
    args = parser.parse_args()
    git("merge-base", "--is-ancestor", BASE, "HEAD")
    target = (git("write-tree") if args.staged else git("rev-parse", "HEAD")).decode().strip()
    old, files = tree(BASE), tree(target)
    keys, exact, members, deps = routes(files)
    hits = affected(old, files, exact, members, deps)
    updates = document(files, "updates.json")
    require(all(set(row["documents"]) <= keys for row in updates), "unknown document in updates")
    stale = pending(hits, updates)
    report = {"baseline": BASE, "target": target, "tracked_entries": len(keys),
              "changes": hits, "pending": sorted(stale)}
    if args.out:
        args.out.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    for path, hit in stale.items():
        print(json.dumps({"source": path, **hit}, ensure_ascii=True))
    print(f"Genesis: {len(keys)} documents, {len(hits)} changed sources, {len(stale)} pending")
    check_index(files, keys, document(old, "index.json"))
    if stale:
        raise ValueError("record the listed source changes in " + ROOT + "updates.json")


if __name__ == "__main__":
    try:
        main()
    except (KeyError, TypeError, ValueError, OSError, subprocess.CalledProcessError) as error:
        sys.exit("Genesis freshness refused: " + str(error))
