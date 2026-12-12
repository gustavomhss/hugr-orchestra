from pathlib import Path
import base64
import datetime
import hashlib
import json

ROOT = Path(__file__).parent
PREPARED = Path("/workspace/scratch/c9b200e3f6e3/review121-evaluation/prepared.json")
C = "96f273df8a5896e6aef0343b60d5a424ba5e2f66"
E = "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"
EXPECTED = [
    ("AGENTS.md", 3),
    ("packages/core/src/host.ts", 12),
    ("packages/core/vendor/README.md", 401),
    ("packages/core/src/session.ts", 497),
    ("packages/core/src/session/store.ts", 498),
]
def digest(data):
    return hashlib.sha256(data).hexdigest()
def write_json(name, value):
    raw = (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    (ROOT / name).write_bytes(raw)
    return raw

prepared_bytes = PREPARED.read_bytes()
prepared = json.loads(prepared_bytes)
assert prepared["candidate_id"] == E
candidate = prepared["candidate"]
source = json.loads((ROOT / "source-responses.json").read_bytes())
assert [(f["path"], i) for f, (_, i) in zip(source["files"], EXPECTED)] == EXPECTED
assert len(source["files"]) == len(EXPECTED)
rows = []
for response, (path, ordinal) in zip(source["files"], EXPECTED):
    assert response["path"] == path and response["source_revision"] == C
    assert response["encoding"] == "base64"
    assert not response.get("git_lfs_pointer", False)
    raw = base64.b64decode(response["content"])
    sha256 = digest(raw)
    git_blob = hashlib.sha1(b"blob " + str(len(raw)).encode("ascii") + b"\0" + raw).hexdigest()
    assert git_blob == response["sha"]
    observation = candidate["observations"][ordinal]
    assert observation["key"] == "file:" + path and observation["sha256"] == sha256
    uses = []
    for entry in candidate["entries"]:
        positions = [i for i, item in enumerate(entry["inputs"]) if item["key"] == observation["key"]]
        if positions:
            for position in positions:
                assert entry["inputs"][position]["version"] == observation["version"]
            uses.append({"key": entry["key"], "input_positions_zero_based": positions})
    carrier_file = Path(candidate["repo_root"]) / path
    carrier = {"path": str(carrier_file), "exists": carrier_file.is_file()}
    if carrier["exists"]:
        local = carrier_file.read_bytes()
        carrier.update({"bytes": len(local), "sha256": digest(local), "equal_to_source_C_bytes": local == raw})
        assert local == raw
    rows.append({
        "source_path": path,
        "source_revision": C,
        "fetch_tool": "mcp__codex_apps__github_fetch_file",
        "fetch_arguments": {"repository_full_name": "gustavomhss/hugr-orchestra", "path": path, "ref": C, "encoding": "base64"},
        "remote_display_url": response["display_url"],
        "source_bytes": len(raw),
        "reported_git_blob_sha": response["sha"],
        "computed_git_blob_sha": git_blob,
        "computed_source_sha256": sha256,
        "reported_blob_matches_computed": git_blob == response["sha"],
        "candidate_observation_selector": "/candidate/observations/" + str(ordinal),
        "candidate_observation": observation,
        "source_sha256_equals_candidate_sha256": sha256 == observation["sha256"],
        "entries_and_positions": uses,
        "current_carrier_readback": carrier,
    })
receipt = {
    "schema": "genesis.public-source-c-five-inputs-readback/v1",
    "recorded_at_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "candidate_id": E,
    "source_revision": C,
    "prepared": {"path": str(PREPARED), "bytes": len(prepared_bytes), "sha256": digest(prepared_bytes)},
    "method": "Five GitHub file reads at explicit immutable source C with base64 content. Decode exact bytes, compute SHA256 and Git blob SHA1 over blob <byte-length> NUL <raw>, compare with GitHub-reported blob and already frozen candidate observations; compare the five current carrier files without mutation.",
    "provenance": {
        "source_responses_file": "source-responses.json",
        "source_responses_bytes": (ROOT / "source-responses.json").stat().st_size,
        "source_responses_sha256": digest((ROOT / "source-responses.json").read_bytes()),
        "raw_response_body_in_packet": False,
        "call_scope": "Exactly the five explicit paths listed below; no broader Core capture.",
        "kind": "New external readback on the pinned historical source C; not a retroactive claim about the older 631-path capture.",
    },
    "rows": rows,
    "checks": {
        "files": len(rows),
        "reported_git_blob_equal_computed": all(r["reported_blob_matches_computed"] for r in rows),
        "source_sha256_equal_frozen_candidate": all(r["source_sha256_equals_candidate_sha256"] for r in rows),
        "source_bytes_equal_existing_carrier": all(r["current_carrier_readback"].get("equal_to_source_C_bytes") is True for r in rows),
    },
    "limits": [
        "This packet supplies public correlation evidence, not a new semantic judgment or a claim that the reviewers read the five full source bodies.",
        "The 631-path historical capture remains unchanged; these five records are a separate bounded supplement.",
        "The original observation versions are copied unchanged, not recalculated by executing product code.",
        "The GitHub connector's exact-ref file response and reported blob provide the path-to-C link; no independent signature authentication or replay of every intermediate Git tree is claimed.",
        "Candidate, source, runtime, plan, contract, schema and criteria are unchanged.",
        "No product or tests executed; no carrier files changed; no private oracle or CAS body read; no current reviewer opinions used as evidence.",
        "The approved 47-file direct-read list remains unchanged. This new packet is prepared for literal delivery to both reviewers.",
    ],
}
receipt_raw = write_json("source-readback.json", receipt)
identifier = "G11-SOURCE-C-FIVE-INPUTS"
header = (
    "# gene11-continuation / B2.SOURCE-C-FIVE-INPUTS\n\n"
    "Bounded public source-correlation supplement for ADMIT-SOURCE-BINDINGS. "
    "The same five rows apply to every listed entry that binds the input. "
    "The receipt below preserves exact file paths, source C, GitHub blob identities, SHA256 comparisons, "
    "candidate observation positions and carrier readback. It does not replace the original 631-path capture "
    "or add a semantic decision. PREPARED, NOT YET FROZEN OR DISPATCHED.\n\n"
)
metadata = {
    "id": identifier,
    "byte_length": len(receipt_raw),
    "sha256": digest(receipt_raw),
    "representation": "Complete newly recorded public source readback receipt, no source code execution.",
}
prefix = (header + "BEGIN_LITERAL " + identifier + "\n" + json.dumps(metadata, ensure_ascii=False, separators=(",", ":")) + "\n\n").encode("utf-8")
suffix = ("\nEND_LITERAL " + identifier + "\n\nEND_PACKET B2.SOURCE-C-FIVE-INPUTS\n").encode("utf-8")
packet = prefix + receipt_raw + suffix
(ROOT / "packet.md").write_bytes(packet)
write_json("manifest.json", {
    "schema": "genesis.finite-public-evidence-unit/v1",
    "execution_id": "gene11-continuation",
    "unit_id": "B2.SOURCE-C-FIVE-INPUTS",
    "state": "PREPARED_NOT_FROZEN_NOT_DISPATCHED",
    "candidate_id": E,
    "source_archive": C,
    "packet_bytes": len(packet),
    "packet_sha256": digest(packet),
    "sections": [{"id": identifier, "bytes": len(receipt_raw), "sha256": digest(receipt_raw), "packet_literal_span": [len(prefix), len(prefix)+len(receipt_raw)]}],
    "direct_read_allowlist_changed": False,
    "reviewer_decision_created": False,
})
print(json.dumps({"packet_bytes": len(packet), "packet_sha256": digest(packet), "rows": len(rows), "checks": receipt["checks"]}, indent=2))

