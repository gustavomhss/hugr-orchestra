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

# One reviewed historical transport transition, not a rule allowing bound tombstones.
S5_REVIEW = "transport-reviews/s5-omni-retirement.json"
S5_REVIEW_SHA = "ccb94c00774c94e542c8cb37b56a6fea3a5d80beceddf297600c1509b061d27a"
S5_PRIOR = "abeed35ffbc0472ad0e7f5d267fbf7809b21f8738bb08b7d4c95f2e9e9182399"
S5_SCOPE = "s5-isolated-20261129"
S5_OLD_SOURCE = "6f21a77a5039e73900bd5bca8b802cd7351b5008"
S5_REVIEW_TARGET = "91cf2f48f6843229a4533a83cfc37b2c3847e775"
S5_DELETION = "fade879b12b5fd96772608e2cd0cff0457316992"
S5_DELETION_PARENT = "50c344e102810fad6abf46a4b67cddba26eadf6d"
S5_RETIRED = {
    "platform200:manifest": frozenset((".github/workflows/omni-mirror.yml",
                                      "packages/script/test/omni-mirror.test.ts", "script/omni-mirror.sh")),
    "platform200:a-02": frozenset((".github/workflows/omni-mirror.yml",)),
    "platform200:b-04": frozenset(("packages/script/test/omni-mirror.test.ts", "script/omni-mirror.sh")),
}
# All six documented deletions; only three have the six reviewed live bindings.
S5_RETIRED_PATHS = frozenset((".github/workflows/omni-mirror.yml",
                             ".github/workflows/omni-release-linux.yml",
                             ".github/workflows/omni-service.yml",
                             ".github/workflows/omni-session.yml",
                             "packages/script/test/omni-mirror.test.ts", "script/omni-mirror.sh"))
S5_REPLACEMENT = frozenset((".github/workflows/fabric-sync.yml", "script/fabric-sync.sh",
                            "native/omni-source.json"))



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



def strict_fields(value, fields, reason):
    require(isinstance(value, dict) and set(value) == set(fields), reason)


def regular_source(revision, path):
    """Resolve bytes from a regular, literal committed source, not a worktree or a stub."""
    info = exact_source_entry(revision, path)
    require(info is not None and re.fullmatch(rb"100(?:644|755) blob [0-9a-f]{40}", info),
            "retirement proof is not a regular source " + path)
    mode, _, oid = info.decode().split()
    data = git("cat-file", "blob", oid)
    return dict(mode=mode, git_blob_sha=oid, sha256=digest(data))


def reviewed_s5_retirement(review, archive_sha, previous_id, prior, pack, files, report, rows):
    """Validate this exact reviewed transition completely before changing an artifact.

    The old bytes remain bound by the pinned prior transport and Git history. The
    retired paths are no longer current native inputs; never copy or recreate them.
    A reviewed successor is current context, not an assertion of replay equivalence.
    """
    identity = dict(schema="orchestra.genesis.transport-retirement/v1", archive_sha256=OPERATOR,
                    prior_candidate_id=S5_PRIOR, lane="S5", scope=S5_SCOPE,
                    source_revision=delta.ACTIVE, observed_head=CAPTURE,
                    review_target=S5_REVIEW_TARGET, deletion_commit=S5_DELETION,
                    deletion_parent=S5_DELETION_PARENT)
    strict_fields(review, identity.keys() | {"retirements", "replacement_context"}, "retirement review shape")
    require(all(review[key] == value for key, value in identity.items()), "retirement review identity")
    require(archive_sha == OPERATOR and previous_id == S5_PRIOR and
            prior.get("scope") == pack.get("scope") == S5_SCOPE and
            prior.get("source_revision") == pack.get("source_revision") == delta.ACTIVE and
            prior.get("observed_head") == CAPTURE, "retirement prior transport identity")
    target = report["target"]
    # The literal Git lookup below resolves the exact reviewed and target
    # revisions; ancestry alone is not a proof of a particular deletion.
    require(isinstance(target, str) and re.fullmatch(r"[0-9a-f]{40}", target),
            "retirement target identity")
    require(git("rev-parse", S5_DELETION + "^1") == (S5_DELETION_PARENT + "\n").encode(),
            "retirement deletion parent identity")
    git("merge-base", "--is-ancestor", S5_DELETION, S5_REVIEW_TARGET)
    git("merge-base", "--is-ancestor", S5_REVIEW_TARGET, target)
    git("merge-base", "--is-ancestor", S5_OLD_SOURCE, delta.ACTIVE)

    affected = {"S5:" + key for key in S5_RETIRED}
    changes = report["outstanding"]
    require(affected <= set(changes["direct"]), "retirement entries are not planned")
    # Verify that ordinary maintenance, not this exception, will add current
    # successor context (and the reviewed JSON) to all three affected artifacts.
    def disposition(path, stamp, keys):
        matches = [row for row in rows if path in row["sources"]]
        require(len(matches) == 1 and matches[0]["sources"][path] == stamp and
                keys <= set(matches[0]["documents"]) and
                path in changes["notes"], "retirement current disposition mismatch " + path)

    review_path = ROOT + S5_REVIEW
    require(isinstance(files.get(review_path), str) and files[review_path].startswith("100644:"),
            "retirement review is not a regular document")
    disposition(review_path, files[review_path], affected)

    require(isinstance(review["replacement_context"], list) and
            len(review["replacement_context"]) == len(S5_REPLACEMENT), "retirement replacement coverage")
    seen = set()
    for replacement in review["replacement_context"]:
        strict_fields(replacement, ("path", "commit", "mode", "git_blob_sha", "sha256"),
                      "retirement replacement shape")
        path = replacement["path"]
        require(isinstance(path, str) and path in S5_REPLACEMENT and path not in seen and
                replacement["commit"] == S5_REVIEW_TARGET, "retirement replacement identity")
        seen.add(path)
        reviewed = regular_source(S5_REVIEW_TARGET, path)
        require(reviewed == {key: replacement[key] for key in reviewed}, "retirement replacement proof " + path)
        current = regular_source(target, path)
        stamp = current["mode"] + ":" + current["git_blob_sha"]
        require(files.get(path) == stamp, "retirement replacement current source " + path)
        disposition(path, stamp, affected)
    require(seen == S5_REPLACEMENT, "retirement replacement coverage")

    artifacts = pack.get("artifacts")
    entries = prior.get("entries")
    observations = prior.get("observations")
    require(isinstance(artifacts, list) and isinstance(entries, list) and
            len(artifacts) == len(entries) == 82 and isinstance(observations, list),
            "retirement capture entry count")
    artifact_by_key = {}
    actual_pairs = set()
    for art, entry in zip(artifacts, entries, strict=True):
        key = art["key"]
        require(isinstance(key, str) and key == entry["key"] and key not in artifact_by_key,
                "retirement capture entry identity")
        require(isinstance(art["source_refs"], list) and isinstance(art["input_keys"], list) and
                isinstance(entry["inputs"], list), "retirement capture source shape")
        artifact_by_key[key] = (art, entry)
        for path in S5_RETIRED_PATHS:
            input_key = "file:" + path
            old_refs = [ref for ref in art["source_refs"] if ref["path"] == path]
            old_inputs = art["input_keys"].count(input_key)
            entry_inputs = [item for item in entry["inputs"] if item["key"] == input_key]
            if old_refs or old_inputs or entry_inputs:
                require(len(old_refs) == old_inputs == len(entry_inputs) == 1,
                        "retirement missing or duplicate captured pair " + key + " " + path)
                actual_pairs.add((key, path))
    expected_pairs = {(key, path) for key, paths in S5_RETIRED.items() for path in paths}
    require(actual_pairs == expected_pairs, "retirement captured pair coverage")

    require(isinstance(review["retirements"], list) and len(review["retirements"]) == len(expected_pairs),
            "retirement reviewed pair coverage")
    seen = set()
    evidence = {}
    for retirement in review["retirements"]:
        strict_fields(retirement, ("artifact_key", "source_ref", "input_key", "last_regular"),
                      "retirement pair shape")
        key, ref = retirement["artifact_key"], retirement["source_ref"]
        strict_fields(ref, ("path", "commit", "git_blob_sha", "sha256"), "retirement source shape")
        strict_fields(retirement["last_regular"], ("mode", "git_blob_sha", "sha256"),
                      "retirement last regular shape")
        path = ref["path"]
        require(isinstance(key, str) and isinstance(path, str) and (key, path) in expected_pairs and
                (key, path) not in seen and retirement["input_key"] == "file:" + path and
                ref["commit"] == S5_OLD_SOURCE, "retirement pair identity")
        seen.add((key, path))
        art, entry = artifact_by_key[key]
        require([item for item in art["source_refs"] if item["path"] == path] == [ref],
                "retirement captured source identity " + path)
        actual_input = next(item for item in entry["inputs"] if item["key"] == retirement["input_key"])
        observed = [item for item in observations if item["key"] == retirement["input_key"]]
        require(len(observed) == 1 and observed[0].get("sha256") == ref["sha256"] and
                observed[0].get("version") == actual_input.get("version") and
                isinstance(actual_input.get("version"), str) and actual_input["version"],
                "retirement prior observation identity " + path)
        old = regular_source(ref["commit"], path)
        require(old["git_blob_sha"] == ref["git_blob_sha"] and old["sha256"] == ref["sha256"],
                "retirement historical source proof " + path)
        last = regular_source(S5_DELETION_PARENT, path)
        require(last == retirement["last_regular"], "retirement last regular proof " + path)
        require(path not in files and exact_source_entry(S5_DELETION, path) is None and
                exact_source_entry(S5_REVIEW_TARGET, path) is None and exact_source_entry(target, path) is None,
                "retirement source is not absent " + path)
        disposition(path, "deleted", {"S5:" + owner for owner, paths in S5_RETIRED.items() if path in paths})
        evidence.setdefault(key, []).append(
            "Reviewed historical transport retirement: " + path + "; prior source " + ref["commit"] +
            " blob " + ref["git_blob_sha"] + " sha256 " + ref["sha256"] +
            "; last regular source " + S5_DELETION_PARENT + " " + last["mode"] + " blob " +
            last["git_blob_sha"] + " sha256 " + last["sha256"] + "; deleted at " + S5_DELETION +
            "; absent in reviewed target " + S5_REVIEW_TARGET + " and current target " + target +
            "; prior transport " + S5_PRIOR + " retained. " + review_path +
            " sha256 " + S5_REVIEW_SHA + " records retirement, not successor replay equivalence or approval.")
    require(seen == expected_pairs, "retirement pair coverage")

    # Stage every changed list and evidence payload before mutating any artifact.
    replacements = []
    for key, paths in S5_RETIRED.items():
        art, _ = artifact_by_key[key]
        refs = [ref for ref in art["source_refs"] if ref["path"] not in paths]
        inputs = [item for item in art["input_keys"] if item not in {"file:" + path for path in paths}]
        require(refs and inputs and isinstance(art["evidence"], list) and
                all(isinstance(item, str) for item in art["evidence"]), "retirement invalid remaining capture")
        replacements.append((art, refs, inputs, [*art["evidence"], *evidence[key]]))
    for art, refs, inputs, notes in replacements:
        art["source_refs"], art["input_keys"], art["evidence"] = refs, inputs, notes


def apply_reviewed_transport(lane, archive_sha, previous_id, prior, pack, files, report, rows):
    if lane != "S5" or ROOT + S5_REVIEW not in files:
        return
    # A different archive, even a valid historical installation, is not the
    # reviewed operator transport. Keep the old fail-closed path otherwise.
    require(archive_sha == OPERATOR, "retirement archive not reviewed")
    review = document(files, S5_REVIEW, S5_REVIEW_SHA)
    reviewed_s5_retirement(review, archive_sha, previous_id, prior, pack, files, report, rows)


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


def prepare(lane, archive, installed, scratch, files, report, archive_sha):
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
    apply_reviewed_transport(lane, archive_sha, previous_id, prior, pack, files, report, rows)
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
                requests[lane], summary = prepare(lane, archive, stamp == INSTALLED, scratch, files, report, stamp)
                report["candidates"][lane] = summary
                print(lane, summary, flush=True)
    # Publish only neutral requests, after the entire selected set was checked.
    for lane, request in requests.items():
        write(scratch / "review" / (lane + ".json"), request)
    write(scratch / "review" / "report.json", report)


if __name__ == "__main__":
    main()
