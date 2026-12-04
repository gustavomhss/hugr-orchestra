"""Derive a source-attributed C6 adapter for a newly checked Relay publication."""
import hashlib
import json
import re

RUNTIME_HEAD = "541ca9da4779a96a11eb6e0df36ec3c9aaf14127"
OLD_DOCUMENT_ID = "894f3fb3-d039-4286-95b0-bc612a133ea1"
OLD_VERSION_ID = "ccb17349-52dd-41a1-ab0b-a87e673b80c4"
OLD_LIVE_CHECKSUM = "88cf3683a770f2d90d7a3b85f10ca15e7244feddf2c02f59977b149fbcca0a56"
OLD_VERSION_CHECKSUM = "2dbd699ea7e0be4e7ff74732143dd271549a00fd2586aebbf5bbf73e685ebc6a"
OLD_AUTHORED_SPRINT = "059b18da01eafba3caec0d5d82606c0d9797aafbf8df0d773d277a086d32b402"
OLD_MATERIALIZATION = "a4638baede7d8abd5e4831edd96478ac6f85d2982f97e4936b7476dcf9d3c634"
OLD_BYTE_LENGTH = 25388
SOURCE_PINS = {
    "verify-sol-materialization-case.sh": "b77d34c80b4bbb77d56860ee8e7be9e0c253a86847908f00593c7b1abef44cca",
    "verify-sol-materialization.ts": "b0e728628af58761ca6b4ac00f650384e1a1695bc8ebefe8265c94f271f27557",
    "verify-sol-workflow-catalog.ts": "f00f47a5ee17eedebe074769c2d72841342f9cdf817efedb3fcbe47ba46d63bb",
    "verify-sol-materialization-artifact.py": "d8faae79aa2dc650de66dd09b2cc21cd27b70136f075e7c7c8c5410a70096883",
}
ID_OCCURRENCES = {
    "verify-sol-materialization.ts": (1, 1),
    "verify-sol-workflow-catalog.ts": (1, 1),
    "verify-sol-materialization-artifact.py": (0, 0),
    "verify-sol-materialization-case.sh": (1, 1),
}
OLD_CASE_GUARD = b'''script=$(realpath -- "${BASH_SOURCE[0]}")
verifier=${script%/*}/verify-sol-materialization.ts
catalog=${script%/*}/verify-sol-workflow-catalog.ts
handoff_verifier=${script%/*}/verify-sol-materialization-artifact.py
runtime=$(git -C "${script%/*}" rev-parse --show-toplevel)
runtime_head=$(git -C "$runtime" rev-parse HEAD)
for file in "$script" "$verifier" "$catalog" "$handoff_verifier"; do
  [[ $(git hash-object --no-filters -- "$file") == "$(git -C "$runtime" rev-parse "$runtime_head:${file#"$runtime/"}")" ]]
done'''


def _need(value, message):
    if not value:
        raise ValueError("C6 control addendum: " + message)


def _sha(raw):
    return hashlib.sha256(raw).hexdigest()


def _canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def _case_guard(transformed_hashes):
    lines = [
        'script=$(realpath -- "${BASH_SOURCE[0]}")',
        'verifier=${script%/*}/verify-sol-materialization.ts',
        'catalog=${script%/*}/verify-sol-workflow-catalog.ts',
        'handoff_verifier=${script%/*}/verify-sol-materialization-artifact.py',
        ': "${ORCHESTRA_SOL_C6_RUNTIME:?The exact pinned C6 runtime root is required}"',
        'runtime=$(realpath -e -- "$ORCHESTRA_SOL_C6_RUNTIME")',
        '[[ $(git -C "$runtime" rev-parse --show-toplevel) == "$runtime" ]]',
        'runtime_head=$(git -C "$runtime" rev-parse HEAD)',
        f'[[ $runtime_head == {RUNTIME_HEAD} ]]',
        'original_fixture="$runtime/modules/maestro/coordination/test/fixture"',
        'adapter_fixture=${script%/*}',
        "python3 - \"$original_fixture\" \"$adapter_fixture\" <<'PY'",
        'import hashlib,pathlib,sys',
        'original,adapter=map(pathlib.Path,sys.argv[1:])',
        'original_pins=' + repr(SOURCE_PINS),
        'adapter_pins=' + repr({name: transformed_hashes[name] for name in (
            "verify-sol-materialization.ts", "verify-sol-workflow-catalog.ts", "verify-sol-materialization-artifact.py")}),
        'for root,pins in ((original,original_pins),(adapter,adapter_pins)):',
        ' for name,wanted in pins.items():',
        '  if hashlib.sha256((root/name).read_bytes()).hexdigest()!=wanted:',
        "   raise SystemExit('C6 source pin or derived fixture hash mismatch: '+name)",
        'PY',
    ]
    return "\n".join(lines).encode()


def _check_proof(proof):
    _need(type(proof) is dict, "checked native publication proof required")
    document_id = proof.get("documentID")
    version_id = proof.get("publishedVersionID")
    _need(type(document_id) is str and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", document_id),
          "checked publication document ID must be a canonical UUID")
    _need(type(version_id) is str and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", version_id),
          "checked publication version ID must be a canonical UUID")
    _need(document_id != OLD_DOCUMENT_ID and version_id != OLD_VERSION_ID,
          "new C6 publication IDs must differ from the retained original")
    publication = proof.get("publication")
    _need(type(publication) is dict and publication.get("documentID") == document_id
          and publication.get("activeVersionID") == version_id,
          "checked publication object and IDs differ")
    materialization = proof.get("materialization")
    _need(type(materialization) is dict and set(materialization) == {"schemaIdentifier", "digest", "byteLength"}
          and materialization.get("schemaIdentifier") == "RelaySprint.Sprint"
          and type(materialization.get("byteLength")) is int and materialization["byteLength"] > 0,
          "actual native sprint materialization required")
    for value in (publication.get("livePublicationChecksum"), publication.get("immutableVersionBodyChecksum"),
                  proof.get("authoredSprintSHA256"), materialization.get("digest")):
        _need(type(value) is str and re.fullmatch(r"[a-f0-9]{64}", value), "checked sprint or publication digest missing")
    for key in ("sourceManifestSHA256", "proofSHA256"):
        _need(type(proof.get(key)) is str and re.fullmatch(r"[a-f0-9]{64}", proof[key]),
              "checked proof digest missing: " + key)
    for key in ("planRevisionID", "contextRecordID", "revisionHash", "contextHash"):
        _need(type(proof.get(key)) is str and proof[key], "checked proof binding missing: " + key)
    return document_id, version_id


def build_c6_adapter(runtime_head: str, original_files: dict[str, bytes], check_proof: dict) -> dict:
    """Return new fixture copies, proof binding, hashes and an exact reversal receipt."""
    _need(runtime_head == RUNTIME_HEAD, "runtime HEAD must match the C6 source fixture")
    _need(type(original_files) is dict and set(original_files) == set(SOURCE_PINS),
          "the exact four pinned runtime fixture files are required")
    for name, expected in SOURCE_PINS.items():
        raw = original_files[name]
        _need(type(raw) is bytes and _sha(raw) == expected,
              "runtime fixture source pin mismatch: " + name)

    document_id, version_id = _check_proof(check_proof)
    replacements = {
        OLD_DOCUMENT_ID.encode(): document_id.encode(),
        OLD_VERSION_ID.encode(): version_id.encode(),
    }
    value_replacements = {
        OLD_LIVE_CHECKSUM.encode(): check_proof['publication']['livePublicationChecksum'].encode(),
        OLD_VERSION_CHECKSUM.encode(): check_proof['publication']['immutableVersionBodyChecksum'].encode(),
        OLD_AUTHORED_SPRINT.encode(): check_proof['authoredSprintSHA256'].encode(),
        OLD_MATERIALIZATION.encode(): check_proof['materialization']['digest'].encode(),
        f"byteLength: {OLD_BYTE_LENGTH},".encode(): f"byteLength: {check_proof['materialization']['byteLength']},".encode(),
    }
    _need(all(old != new for old, new in value_replacements.items())
          and len(set(value_replacements.values())) == len(value_replacements),
          "new graph checksums and length must be independently reversible")
    transformed = {}
    counts = {}
    for name, original in original_files.items():
        expected_document, expected_version = ID_OCCURRENCES[name]
        document_count = original.count(OLD_DOCUMENT_ID.encode())
        version_count = original.count(OLD_VERSION_ID.encode())
        _need((document_count, version_count) == (expected_document, expected_version),
              "unexpected hardcoded publication ID occurrences: " + name)
        updated = original.replace(OLD_DOCUMENT_ID.encode(), replacements[OLD_DOCUMENT_ID.encode()])
        updated = updated.replace(OLD_VERSION_ID.encode(), replacements[OLD_VERSION_ID.encode()])
        if name == 'verify-sol-materialization.ts':
            for before, after in value_replacements.items():
                _need(updated.count(before) == 1 and after not in updated, "unique immutable graph assertion required")
                updated = updated.replace(before, after, 1)
        counts[name] = {"documentID": document_count, "publishedVersionID": version_count}
        transformed[name] = updated

    old_guard_count = transformed["verify-sol-materialization-case.sh"].count(OLD_CASE_GUARD)
    _need(old_guard_count == 1, "case-driver source and fixture pin seam must match exactly once")
    transformed_hashes = {name: _sha(raw) for name, raw in transformed.items()}
    transformed["verify-sol-materialization-case.sh"] = transformed["verify-sol-materialization-case.sh"].replace(
        OLD_CASE_GUARD, _case_guard(transformed_hashes), 1)
    hashes = {name: _sha(raw) for name, raw in transformed.items()}
    proof_binding = {key: check_proof[key] for key in (
        "documentID", "publishedVersionID", "publication", "planRevisionID", "contextRecordID",
        "revisionHash", "contextHash", "sourceManifestSHA256", "proofSHA256", "authoredSprintSHA256", "materialization")}
    metadata = {
        "schema": "sol-c6-control-addendum-adapter-r15",
        "sourceOnly": True,
        "nativeAuthorityCreated": False,
        "runtimeHead": runtime_head,
        "originalPins": dict(SOURCE_PINS),
        "originalSHA256": dict(SOURCE_PINS),
        "derivedSHA256": hashes,
        "publication": proof_binding,
        "idReplacementCounts": counts,
        "caseGuardOriginalSHA256": _sha(OLD_CASE_GUARD),
        "caseGuardDerivedSHA256": _sha(_case_guard(transformed_hashes)),
        "reversible": True,
    }
    adapter_sha = _sha(_canonical({"metadata": metadata, "files": hashes}))
    return {"files": transformed, "sha256": hashes, "metadata": metadata, "adapterSHA256": adapter_sha}


def reverse_c6_adapter(adapter: dict) -> dict[str, bytes]:
    """Reverse the two ID substitutions and the bounded driver seam exactly."""
    _need(type(adapter) is dict and set(adapter) == {"files", "sha256", "metadata", "adapterSHA256"},
          "C6 adapter receipt shape differs")
    files, hashes, metadata = adapter["files"], adapter["sha256"], adapter["metadata"]
    _need(type(files) is dict and set(files) == set(SOURCE_PINS)
          and metadata.get("schema") == "sol-c6-control-addendum-adapter-r15"
          and metadata.get("runtimeHead") == RUNTIME_HEAD
          and metadata.get("originalPins") == SOURCE_PINS
          and metadata.get("originalSHA256") == SOURCE_PINS
          and metadata.get("caseGuardOriginalSHA256") == _sha(OLD_CASE_GUARD)
          and metadata.get("reversible") is True,
          "C6 adapter receipt is not reversible")
    _need(_sha(_canonical({"metadata": metadata, "files": hashes})) == adapter["adapterSHA256"],
          "C6 adapter receipt digest differs")
    publication = metadata["publication"]
    document_id, version_id = publication["documentID"], publication["publishedVersionID"]
    reverse = {}
    for name, raw in files.items():
        _need(type(raw) is bytes and _sha(raw) == hashes[name] == metadata["derivedSHA256"][name],
              "derived fixture bytes changed: " + name)
        expected_document, expected_version = ID_OCCURRENCES[name]
        _need((raw.count(document_id.encode()), raw.count(version_id.encode())) ==
              (expected_document, expected_version), "derived publication ID occurrences changed: " + name)
        original = raw.replace(document_id.encode(), OLD_DOCUMENT_ID.encode())
        original = original.replace(version_id.encode(), OLD_VERSION_ID.encode())
        if name == 'verify-sol-materialization.ts':
            materialization = publication['materialization']; published = publication['publication']
            changes = {
                OLD_LIVE_CHECKSUM.encode(): published['livePublicationChecksum'].encode(),
                OLD_VERSION_CHECKSUM.encode(): published['immutableVersionBodyChecksum'].encode(),
                OLD_AUTHORED_SPRINT.encode(): publication['authoredSprintSHA256'].encode(),
                OLD_MATERIALIZATION.encode(): materialization['digest'].encode(),
                f"byteLength: {OLD_BYTE_LENGTH},".encode(): f"byteLength: {materialization['byteLength']},".encode(),
            }
            for before, after in changes.items():
                _need(before != after and original.count(after) == 1, "derived immutable graph assertion differs")
                original = original.replace(after, before, 1)
        if name == "verify-sol-materialization-case.sh":
            derived_guard = _case_guard({
                key: hashes[key] if key != name else _sha(original)
                for key in ("verify-sol-materialization.ts", "verify-sol-workflow-catalog.ts",
                            "verify-sol-materialization-artifact.py")
            })
            _need(_sha(derived_guard) == metadata["caseGuardDerivedSHA256"], "derived driver seam hash differs")
            _need(original.count(derived_guard) == 1, "derived driver seam changed")
            original = original.replace(derived_guard, OLD_CASE_GUARD, 1)
        _need(_sha(original) == metadata["originalSHA256"][name],
              "reversed fixture does not match its original pin: " + name)
        reverse[name] = original
    _need(_sha(_canonical({"metadata": metadata, "files": hashes})) == adapter["adapterSHA256"],
          "adapter metadata changed during reversal")
    return reverse
