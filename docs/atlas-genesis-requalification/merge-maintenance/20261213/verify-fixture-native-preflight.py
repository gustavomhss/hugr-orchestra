#!/usr/bin/env python3
"""Read-only proof: literal fixture consumers and frozen successor CAS size scope.
No application code, model, admission, publication, or historical test is executed.
"""
import collections
import hashlib
import json
import pathlib
import posixpath
import re
import subprocess
import sys
import zipfile

TARGET = "7a32f2582a509f6507bf48c402d1bfb9f09e4410"
RECEIPT = "8eb1e2e2ca0ac6235c1989966cc0d33cbebdb80f"
ROOT = "docs/atlas-genesis-requalification/merge-maintenance/20261213/"
OPERATOR_HASH = "85f06837b209ba35fde8f0d8161ed6938a9cc5fb572af9d5b9eeb11fc96169a3"
def git(*args):
    return subprocess.check_output(["git", "--no-replace-objects", *args])
def body(commit, path):
    return git("show", commit + ":" + path)
def identity(commit, path):
    return git("rev-parse", commit + ":" + path).decode().strip()
def sha(data):
    return hashlib.sha256(data).hexdigest()
def need(condition, message):
    if not condition:
        raise RuntimeError(message)

receipt = json.loads(body(RECEIPT, ROOT + "receipt-applicability-01.json"))
supplement = json.loads(body(RECEIPT, ROOT + "receipt-applicability-02.json"))
preflight = json.loads(body(RECEIPT, ROOT + "native-dependency-preflight.json"))
need(receipt["target"] == supplement["target"] == preflight["target"] == TARGET, "target mismatch")
need(len(receipt["rows"]) == 215, "receipt population")
routes = {r["path"]: r for r in receipt["rows"]}
helpers = {r["path"]: r for r in receipt["rows"] if r["status"] == "SUPPORT_FIXTURE_DEPENDENCY_NOT_STANDALONE_EXECUTION"}
need(len(helpers) == 59, "helper population")
need(len(supplement["rows"]) == 10, "supplement population")
for path, row in routes.items():
    need(identity(TARGET, path) == row["source_identity"].split(":")[-1], "fixture blob mismatch: " + path)

# Search only the relevant package/host/test trees and workflow/script definitions.
# Resolve literal relative strings against their own file path; do not infer imports from a basename.
roots = ["apps/cli", "apps/desktop", "packages/app-shell", "packages/core",
         "modules/engine-adapters", "modules/maestro/coordination", ".github", "script"]
tokens = set()
for path in helpers:
    name = posixpath.basename(path)
    stem = posixpath.splitext(name)[0]
    tokens.update([path, name, "/" + stem, "/" + name])
    if path.endswith(".ts"):
        tokens.add("/" + stem + ".js")
    if path.endswith(".tsx"):
        tokens.add("/" + stem + ".jsx")
args = ["git", "--no-replace-objects", "grep", "-I", "-l", "-z", "-F"]
for token in sorted(tokens):
    args += ["-e", token]
args += [TARGET, "--", *roots]
result = subprocess.run(args, capture_output=True, check=False)
need(result.returncode in (0, 1), "git grep failure")
candidates = sorted(set(p.split(":", 1)[-1] for p in result.stdout.decode().split("\0") if p))
relative = re.compile(r"""(?P<q>["'])(?P<spec>\.{1,2}/[^"'\\\r\n]+)(?P=q)""")
repo_literals = re.compile(r"""(?P<q>["'])(?P<spec>(?:apps|packages|modules)/[^"'\\\r\n]+)(?P=q)""")
edges = collections.defaultdict(dict)
def record(helper, consumer, n, kind):
    if helper == consumer:
        return
    edges[helper][(consumer, n, kind)] = {
        "consumer_path": consumer, "consumer_blob": identity(TARGET, consumer),
        "line": n, "kind": kind,
        "prior_fixture_log_status": routes.get(consumer, {}).get("status"),
    }
for consumer in candidates:
    data = body(TARGET, consumer)
    if b"\0" in data:
        continue
    try:
        source = data.decode("utf-8")
    except UnicodeDecodeError:
        continue
    for n, line in enumerate(source.splitlines(), 1):
        for match in relative.finditer(line):
            p = posixpath.normpath(posixpath.join(posixpath.dirname(consumer), match.group("spec")))
            variants = {p}
            if not posixpath.splitext(p)[1] or p not in helpers:
                variants.update(p + ext for ext in (".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".ps1"))
            if p.endswith((".js", ".jsx")):
                variants.update(posixpath.splitext(p)[0] + ext for ext in (".ts", ".tsx"))
            hits = variants & helpers.keys()
            if len(hits) == 1:
                record(next(iter(hits)), consumer, n, "EXACT_RESOLVED_RELATIVE_LITERAL")
        for match in repo_literals.finditer(line):
            p = match.group("spec")
            if p in helpers:
                record(p, consumer, n, "EXACT_REPOSITORY_PATH_LITERAL")
helper_rows = []
for path, row in sorted(helpers.items()):
    found = sorted(edges[path].values(), key=lambda x: (x["consumer_path"], x["line"], x["kind"]))
    helper_rows.append({"path": path, "blob": row["source_identity"].split(":")[-1],
                        "literal_edges": found,
                        "state": "LITERAL_CONSUMER_LOCATED" if found else "NO_LITERAL_CONSUMER_IN_SCOPED_SEARCH",
                        "limit": "A source literal is a locator, not proof of import reachability, execution, or material claim approval."})

archive = pathlib.Path(sys.argv[1]).read_bytes()
need(sha(archive) == OPERATOR_HASH, "frozen operator digest mismatch")
with zipfile.ZipFile(sys.argv[1]) as z:
    need(z.namelist().count("successor-index-143.json") == 1, "operator index member")
    index = json.loads(z.read("successor-index-143.json"))
need(index["target"] == TARGET and index["events"] == 143 and len(index["documents"]) == 70, "index scope")
store_path = "modules/atlas/packages/adapter-io/src/store.ts"
reader_path = "modules/atlas/packages/adapter-io/src/genesis-knowledge.ts"
store = body(TARGET, store_path).decode()
reader = body(TARGET, reader_path).decode()
need(re.search(r"const MAX_CAS_BYTES\s*=\s*64\s*\*\s*1024\s*\*\s*1024", store), "store read cap changed")
need(re.search(r"const maxCasBytes\s*=\s*64\s*\*\s*1024\s*\*\s*1024", reader), "knowledge read cap changed")
cap = 64 * 1024 * 1024
prepared = {n["id"] for n in preflight["nodes"] if n["kind"] == "PREPARED_TEXT_SUCCESSOR"}
documents = []
for entry in index["documents"]:
    d = entry["latest"]
    data = body(d["commit"], d["path"])
    need(identity(d["commit"], d["path"]) == d["git_blob"] and len(data) == d["bytes"], "successor identity mismatch: " + entry["id"])
    # This is a deterministic size measurement of the observed ownership-body
    # object shape, not a native CAS identity or evaluation/admission receipt.
    size = len(json.dumps({"kind": "ownership-body", "bytes": list(data)}, separators=(",", ":")).encode())
    documents.append({"id": entry["id"], "source": d, "body_bytes": len(data),
                      "serialized_ownership_body_shape_bytes": size, "below_observed_cas_read_cap": size <= cap})
need(len({d["id"] for d in documents}) == 70, "duplicate successor")
need({d["id"] for d in documents} == prepared, "prepared graph membership differs from frozen successor IDs")
native_paths = [
    "modules/atlas/packages/adapter-io/src/ownership-evaluation-policy.ts",
    "modules/atlas/packages/adapter-io/src/genesis-native-io.ts",
    "modules/atlas/packages/adapter-io/src/genesis-native-format.ts",
    "modules/atlas/packages/adapter-io/src/ownership-input.ts",
    "modules/atlas/packages/knowledge/src/ownership/shape.ts",
    "modules/atlas/scripts/genesis-generation.ts",
]
native_locators = []
for p in native_paths:
    r = subprocess.run(["git", "--no-replace-objects", "cat-file", "-e", TARGET + ":" + p], capture_output=True)
    native_locators.append({"path": p, "blob": identity(TARGET,p) if r.returncode == 0 else None})
# Locate potentially relevant body-size policies at the pinned target without
# assuming the storage read limit is a prepare, generation, or selection ceiling.
grep = subprocess.run(["git", "--no-replace-objects", "grep", "-n", "-I", "-E",
    r"(maxBodyBytes|MAX_BODY_BYTES|max[A-Za-z]*Body[A-Za-z]*Bytes|[Bb]ody.{0,50}[Bb]yte.{0,40}[Ll]imit|[Bb]ody.{0,50}[Cc]eiling|L1.{0,40}[Bb]ytes)",
    TARGET, "--", "modules/atlas/packages", "modules/atlas/scripts"], capture_output=True)
need(grep.returncode in (0,1), "native policy lookup failed")
policy_lines = grep.stdout.decode("utf-8", errors="replace").splitlines()
count = sum(bool(r["literal_edges"]) for r in helper_rows)
app = next(d for d in documents if d["id"] == "S2:s2.l1.app-session")
summary = {"routes_identity_verified": len(routes), "helpers": len(helper_rows), "helpers_with_literal_consumers": count,
           "helpers_without_literal_consumers": len(helper_rows)-count,
           "literal_consumer_edges": sum(len(r["literal_edges"]) for r in helper_rows),
           "candidate_files_examined": len(candidates), "frozen_successors_verified": len(documents),
           "historical_graph_nodes": preflight["summary"]["historical_reachable_nodes"],
           "external_predecessors_still_unbound": preflight["summary"]["distinct_incoming_predecessors"],
           "ownership_body_shapes_within_cas_read_cap": sum(d["below_observed_cas_read_cap"] for d in documents),
           "largest_raw_body_bytes": max(d["body_bytes"] for d in documents),
           "app_session_l1_body_bytes": app["body_bytes"],
           "app_session_l1_serialized_shape_bytes": app["serialized_ownership_body_shape_bytes"],
           "observed_cas_read_cap_bytes": cap, "native_policy_locator_count": len(policy_lines),
           "product_tests_repeated": 0, "semantic_votes": 0, "native_binding": False,
           "publication": False, "cursor_advanced": False}
record = {"schema": "genesis.fixture-consumer-native-size-preflight/v1",
          "target": TARGET, "receipt_commit": RECEIPT, "operator_artifact": 16761200011,
          "operator_zip_sha256": OPERATOR_HASH, "summary": summary, "helper_rows": helper_rows,
          "successors": documents, "native_source_locators": native_locators,
          "read_cap_sources": [{"path": p,"blob": identity(TARGET,p)} for p in (store_path,reader_path)],
          "possible_policy_source_lines": policy_lines[:150],
          "limits": ["Literal edges are source locators only; not claims of dynamic execution or exhaustive import reachability.",
                     "CAS read cap applies to stored JSON. The measured serialization shape does not establish candidate admission, model context, selection budget, or native binding.",
                     "The frozen historical graph IDs are reconciled against successor IDs, not native result identities or predecessor approval applicability.",
                     "No original artifact relabeled and no reviewer decision generated."]}
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True,exist_ok=True)
(out / "fixture-consumer-native-size.json").write_text(json.dumps(record,indent=2,ensure_ascii=False)+"\n")
print(json.dumps(summary,sort_keys=True))
