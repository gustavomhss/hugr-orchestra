"""Plan native work relative to the last verified installed generation."""
import argparse
import json
from pathlib import Path

import genesis_freshness as guard

ACTIVE = "e9daeb27191678757a94a1a4ae026ef81b4e22e4"
GENERATION = "6bd63d878f21d8e27c9ba04826eeb3e95b5300039a7ed22ae0380bd0d5a6ca5d"


def notes(rows):
    """Grouping and narrative matter even if the underlying source did not move."""
    return {path: (stamp, row["decision"], row["note"], sorted(row["documents"]))
            for row in rows for path, stamp in row["sources"].items()}


def impact(old, new, routes, old_rows, new_rows, old_index, new_index):
    keys, exact, members, deps = routes
    hits = guard.affected(old, new, exact, members, deps)
    # Additions to a watched directory after the watch-map baseline remain
    # content-sensitive even when present on both sides of this push.
    before, after = notes(old_rows), notes(new_rows)
    direct = {key for hit in hits.values() for key in hit["direct"]}
    changed_notes = []
    for path in sorted(before.keys() | after.keys()):
        if before.get(path) == after.get(path):
            continue
        changed_notes.append(path)
        for table in (before, after):
            if path in table:
                direct.update(table[path][-1])
    bodies = sorted(key for key in old_index.keys() | new_index.keys()
                    if old_index.get(key) != new_index.get(key))
    direct.update(bodies)
    guard.require(direct <= keys, "unknown incremental entry")
    seen = set(direct)
    queue = list(direct)
    while queue:
        extra = set(deps.get(queue.pop(), ())) - seen
        seen.update(extra)
        queue.extend(extra)
    return {"direct": sorted(direct), "downstream": sorted(seen - direct),
            "sources": sorted(hits), "notes": changed_notes, "bodies": bodies,
            "scopes": sorted({k.split(":", 1)[0] for k in direct})}


def compare(old, new, routes):
    def index(files):
        return {r["id"]: (r["path"], r["git_blob"], r["disposition"])
                for r in guard.document(files, "index.json")["documents"]}

    return impact(old, new, routes, guard.document(old, "updates.json"),
                  guard.document(new, "updates.json"), index(old), index(new))


def selected(outstanding, push, bootstrap):
    if bootstrap:
        return outstanding["scopes"]
    return sorted(set(outstanding["scopes"]) & set(push["scopes"]))


def plan(previous=None):
    target = guard.git("rev-parse", "HEAD").decode().strip()
    guard.git("merge-base", "--is-ancestor", ACTIVE, target)
    files = guard.tree(target)
    routes = guard.routes(files)
    keys, exact, members, deps = routes
    baseline = guard.tree(guard.BASE)
    guard.check_index(files, keys, guard.document(baseline, "index.json"))
    stale = guard.pending(guard.affected(baseline, files, exact, members, deps),
                          guard.document(files, "updates.json"))
    guard.require(not stale, "unresolved documentary changes")
    outstanding = compare(guard.tree(ACTIVE), files, routes)
    delta = outstanding
    bootstrap = False
    if previous:
        guard.require(len(previous) == 40 and all(c in '0123456789abcdef' for c in previous),
                      "expected a full Git commit")
        guard.git("merge-base", "--is-ancestor", ACTIVE, previous)
        guard.git("merge-base", "--is-ancestor", previous, target)
        before = guard.tree(previous)
        bootstrap = "modules/atlas/harness/gates/genesis_prepare.py" not in before
        delta = compare(before, files, routes)
    prepare = selected(outstanding, delta, bootstrap)
    return {"schema": "genesis-incremental-plan/v1", "active_generation": GENERATION,
            "active_source": ACTIVE, "target": target, "previous": previous or ACTIVE,
            "outstanding": outstanding, "push": delta, "prepare": prepare, "bootstrap": bootstrap,
            "reverted": sorted(set(delta["scopes"]) - set(outstanding["scopes"])),
            "publication": "not-requested"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--previous")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--github-output", type=Path)
    args = parser.parse_args()
    report = plan(args.previous)
    args.out.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n")
    print("Outstanding scopes", report["outstanding"]["scopes"], "prepare", report["prepare"])
    if args.github_output:
        with args.github_output.open("a") as output:
            print("prepare=" + ("yes" if report["prepare"] else "no"), file=output)
