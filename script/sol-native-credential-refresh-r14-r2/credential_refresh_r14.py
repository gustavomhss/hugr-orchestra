#!/usr/bin/env python3
"""One qualified same-ID credential refresh at an explicitly observed idle boundary."""
import argparse
import base64
import copy
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import types

sys.dont_write_bytecode = True
ROOT = Path("/home/runner/work/_temp/sol-native-recovery")
OUT = ROOT / "operator/credential-refresh-r14"
COLD_MANIFEST = "c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523"
HANDOFF_MANIFEST = "5de7ab92cf0f59a8b438c0e0778d7b1d4cbb207ab55a477e5827ad0e11fe76be"
HANDOFF_ENTRY_SHA = "71dbf96f1794bbfd294b8faa24c30b9baf00250e5dc5976dbae32fee3814d9af"
BASE_SHA = "89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55"
ORIGINAL_NATIVE_SHA = "2076457e7f6b2db73e98c93db32116777a5204d70ef3accd3447f773579390ad"
OBSERVATION_SHA = "913da408ebf506890ed55ff76dec50dffee44a8f4c4727ca9e26d9909bd55317"
EXPECTED_HEAD = 7596
SID = "ses_ddcdd167effe1eV28PIu3oGtEJ"

def need(value, message):
    if not value:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def read(path, digest=None, limit=32 * 1024 * 1024):
    import stat
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, "physical-source-required")
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, "rb") as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1 and
             0 < before.st_size <= limit, "bounded-owner-file-required")
        raw = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
    keys = ("st_dev", "st_ino", "st_mode", "st_size", "st_mtime_ns", "st_ctime_ns")
    need(all(getattr(before, key) == getattr(after, key) == getattr(path.lstat(), key) for key in keys)
         and len(raw) == before.st_size and (digest is None or sha(raw) == digest), "source-bytes-or-metadata-changed")
    return raw

def module(name, raw, filename):
    value = types.ModuleType(name)
    value.__file__ = str(filename)
    sys.modules[name] = value
    exec(compile(raw, str(filename), "exec"), value.__dict__)
    return value

def bootstrap(directory, expected):
    raw = read(directory / "source-manifest.json", expected)
    manifest = json.loads(raw)
    need(manifest["schema"] == "sol-native-credential-refresh-source-r14-r2" and
         manifest["entrypoint"] == "credential_refresh_r14.py", "refresh-source-contract")
    files = {}
    for row in manifest["files"]:
        relative = Path(row["path"])
        need(not relative.is_absolute() and ".." not in relative.parts and row["path"] not in files,
             "source-roster-invalid")
        data = read(directory / row["path"], row["sha256"])
        need(len(data) == row["bytes"], "source-size-differs")
        files[row["path"]] = data
    need(sha(files["qualified/qualified_credential_r12.py"]) == BASE_SHA and
         sha(files["qualified/credential-native-v10.ts"]) == ORIGINAL_NATIVE_SHA, "qualified-base-source-differs")
    derivation = json.loads(files["native-source-derivation.json"])
    source = files["qualified/credential-native-v10.ts"].decode()
    for change in derivation["exactReplacements"]:
        need(source.count(change["old"]) == 1, "native-composition-anchor-differs")
        source = source.replace(change["old"], change["replacement"])
    need(source.encode() == files["native_refresh_r14.ts"] and
         source.count("yield* credentials.update(id, { value })") == 1 and
         derivation["originalSHA256"] == ORIGINAL_NATIVE_SHA and
         derivation["derivedSHA256"] == sha(files["native_refresh_r14.ts"]), "native-composition-proof-differs")
    base = module("qualified_refresh_credential_base", files["qualified/qualified_credential_r12.py"],
                  directory / "qualified/qualified_credential_r12.py")
    validator = module("refresh_receipt_r14", files["refresh_receipt_r14.py"], directory / "refresh_receipt_r14.py")
    full_boundary = module("full_boundary_r14", files["full_boundary_r14.py"], directory / "full_boundary_r14.py")
    return files, base, validator, full_boundary

def dependencies(handoff_dir, cold_dir):
    need(handoff_dir == ROOT / "operator/handoff-source-r13" and
         cold_dir == ROOT / "operator/credentials-source-r13", "actual-qualified-source-installations-required")
    entry = read(handoff_dir / "handoff_r13.py", HANDOFF_ENTRY_SHA)
    handoff = module("qualified_refresh_handoff_entry", entry, handoff_dir / "handoff_r13.py")
    files, own = handoff.bootstrap(handoff_dir, HANDOFF_MANIFEST)
    source, io = own["handoff_source_r13"], own["handoff_io_r13"]
    modules = source.load_qualified(files, handoff_dir)
    cold, cold_files, _ = io.cold_package(cold_dir, COLD_MANIFEST)
    return files, own, modules, cold, cold_files

def observed_binding(database, original_binding, expected_head, boundary_raw, expected_host, binding_sha, full_boundary):
    """Require the pinned full thirteen-session boundary and every original event prefix."""
    need(expected_head == EXPECTED_HEAD, "this-refresh-generation-requires-observed-head-7596")
    return full_boundary.observe(database, original_binding, boundary_raw, expected_host, binding_sha)

def current_snapshot(base, database, proof, current_binding):
    # The qualified function itself is unchanged. Its three historical display
    # labels are explicitly replaced with the current verified event projections.
    before_identity = database.stat()
    value = base.snapshot(database, proof, current_binding)
    after_identity = database.stat()
    attributes = ("st_dev", "st_ino", "st_mode", "st_uid", "st_gid", "st_nlink")
    need(all(getattr(before_identity, key) == getattr(after_identity, key) for key in attributes) and
         before_identity.st_uid == os.getuid() and before_identity.st_nlink == 1,
         "actual-database-identity-changed")
    need({key: value[key] for key in ("parentHead", "currentChildHead", "oldChildHead")} ==
         {"parentHead": 7447, "currentChildHead": 125, "oldChildHead": 38}, "historical-snapshot-label-contract-differs")
    result = {key: item for key, item in value.items() if key not in ("parentHead", "currentChildHead", "oldChildHead")}
    result["sessionHeads"] = {item["id"]: item["head"] for item in current_binding["boundary"]["sessions"]}
    result["databaseIdentity"] = {"path": str(database), "device": before_identity.st_dev,
        "inode": before_identity.st_ino, "mode": format(before_identity.st_mode & 0o777, "04o"),
        "uid": before_identity.st_uid, "gid": before_identity.st_gid, "nlink": before_identity.st_nlink}
    need(result["journalMode"] == "wal" and all(row["valueClass"] == "sealed" for row in result["credentials"]),
         "nine-existing-sealed-rows-required")
    return result

def stable_boundary(value):
    result = copy.deepcopy(value)
    result["guard"]["runtime"].pop("custody", None)
    return result

def guard_state(context, cold, modules, handoff_files, own, expected_head, base, current_binding):
    hg = own["handoff_guard_r13"]
    state_raw = modules["continuation_r11"].regular(hg.SOURCE_STATE / "preparation-state.json")[0]
    payload = {"state": json.loads(state_raw)}
    guarded = hg.guard(context, cold, modules, handoff_files, payload, post_task=False,
                       require_idle=True, require_terminal=True, expected_head=expected_head)
    process, binary, env = base.process_boundary(context["mapping"]["executionHost"])
    database = current_snapshot(base, ROOT / "orchestra.sqlite", context["proof"], current_binding)
    return {"guard": guarded, "process": process, "database": database}, binary, env

def native(base, mode, source, binary, env, ciphertext_sha, inspection_sha=None, key=None):
    request = {"mode": mode, "credentialID": base.CID, "providerID": "xai", "label": base.LABEL,
               "keyMetadata": {"type": "key"}, "metadataSHA256": base.META_SHA,
               "beforeCiphertextSHA256": ciphertext_sha}
    if inspection_sha is not None:
        request["inspectionSHA256"] = inspection_sha
    if key is not None:
        request["key"] = key
    result = subprocess.run([binary, "--eval", source.decode()], cwd=ROOT / "runtime/packages/core", env=env,
                            input=base.canonical(request), stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120)
    prefix = b"SOL_CREDENTIAL_REFRESH_R14="
    tagged = [line[len(prefix):] for line in result.stdout.splitlines() if line.startswith(prefix)]
    need(result.returncode == 0 and len(tagged) == 1, "native-refresh-uncertain-no-retry")
    value = json.loads(tagged[0])
    need(value.get("schema") == "sol-native-credential-refresh-api-r14" and value.get("mode") == mode and
         value.get("credentialID") == base.CID and value.get("providerID") == "xai" and
         value.get("label") == base.LABEL and value.get("metadataSHA256") == base.META_SHA and
         value.get("nativeUpdateCount") == (1 if mode == "apply" else 0) and
         value.get("rawCredentialCount") == 9 and value.get("otherEncryptedPlaceholderCount") == 8 and
         all(value.get(name) is True for name in ("targetBeforeDecodedKey", "targetAfterDecodedKey",
                                                "otherCredentialCiphertextsUnchanged", "identityPreserved")),
         "native-refresh-readback-differs")
    need(value.get("storedKeyMatchesCandidate") is (mode != "inspect"), "native-key-match-readback-differs")
    return value

def target_hash(base, snapshot):
    return next(row["valueSHA256"] for row in snapshot["database"]["credentials"] if row["id"] == base.CID)

def run(args, files, base, validator, full_boundary):
    need(sys.platform.startswith("linux"), "actual-linux-required")
    frame_raw = sys.stdin.buffer.read(65537)
    need(len(frame_raw) <= 65536, "bounded-frame-required")
    frame = json.loads(frame_raw)
    packet_raw = base64.b64decode(frame["packetB64"], validate=True)
    need(sha(packet_raw) == args.packet_sha256, "exact-public-packet-required")
    packet = json.loads(packet_raw)
    phase = packet["phase"]
    required = {"schema", "phase", "sourceManifestSHA256", "executionHost", "expectedParentHead",
                "priorObserverSHA256", "contextHashes", "boundarySHA256"} | ({"inspectionSHA256"} if phase == "apply" else set())
    need(set(packet) == required, "exact-public-packet-fields-required")
    need(set(frame) == ({"packetB64", "boundaryB64"} if phase == "inspect" else {"packetB64", "boundaryB64", "key", "expiresAtEpoch"}) and
         phase in ("inspect", "apply") and packet["schema"] == "sol-native-credential-refresh-packet-r14" and
         packet["sourceManifestSHA256"] == args.source_manifest_sha256 and
         packet["expectedParentHead"] == EXPECTED_HEAD and packet["priorObserverSHA256"] == OBSERVATION_SHA and
         packet["boundarySHA256"] == full_boundary.BOUNDARY_SHA256,
         "refresh-packet-contract-differs")
    boundary_raw = base64.b64decode(frame["boundaryB64"], validate=True)
    boundary_record = full_boundary.read_boundary(boundary_raw, packet["executionHost"])
    handoff_files, own, modules, cold, cold_files = dependencies(args.handoff_source_dir, args.cold_source_dir)
    context = cold.read_context(packet["contextHashes"], cold_files["source-proof-v9.json"])
    need(context["mapping"]["executionHost"] == packet["executionHost"], "actual-host-differs")
    evidence = cold.completed_evidence(context["binding"], context["mapping"], context["restoration"],
                                      source_manifest_sha=COLD_MANIFEST, hashes=context["hashes"])
    old_raw = read(cold.OUT / "cold-rehydration-readback-r13.json", evidence["gate"]["rehydrationReadbackSHA256"])
    old_receipt = json.loads(old_raw)
    context["coldGateSHA256"] = evidence["gateSHA256"]
    current_binding = observed_binding(ROOT / "orchestra.sqlite", context["binding"], EXPECTED_HEAD,
                                       boundary_raw, packet["executionHost"], context["hashes"]["bindingSHA256"],
                                       full_boundary)
    before, binary, env = guard_state(context, cold, modules, handoff_files, own, EXPECTED_HEAD, base, current_binding)
    need(before["database"]["credentials"] == old_receipt["after"]["database"]["credentials"],
         "current-nine-credentials-differ-from-actual-original-cold-receipt")
    if phase == "inspect":
        os.mkdir(OUT, 0o700)
    need(OUT.resolve(strict=True) == OUT and OUT.is_dir() and (OUT.stat().st_mode & 0o777) == 0o700,
         "new-refresh-namespace-required")
    lock = os.open(OUT / "operation.lock", os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    try:
        common = {"schema": "sol-native-credential-refresh-r14", "sourceManifestSHA256": args.source_manifest_sha256,
                  "executionHost": packet["executionHost"], "oldColdReceiptSHA256": sha(old_raw),
                  "credentialID": base.CID, "providerID": "xai", "label": base.LABEL,
                  "metadataSHA256": base.META_SHA, "expectedParentHead": EXPECTED_HEAD,
                  "priorObserverSHA256": OBSERVATION_SHA, "originalColdGateSHA256": evidence["gateSHA256"],
                  "sourcePins": {"qualifiedCredentialHelperSHA256": BASE_SHA,
                                 "originalNativeSourceSHA256": ORIGINAL_NATIVE_SHA,
                                 "nativeRefreshSourceSHA256": sha(files["native_refresh_r14.ts"]),
                                 "handoffManifestSHA256": HANDOFF_MANIFEST, "coldManifestSHA256": COLD_MANIFEST},
                  "packetSHA256": sha(packet_raw), "boundarySHA256": sha(boundary_raw),
                  "observedBoundary": full_boundary.projection(boundary_record), "observedAt": base.datetime.datetime.now(base.datetime.timezone.utc).isoformat()}
        base.save(OUT / (phase + "-attempt.json"), {**common, "phase": phase, "state": "attempted", "retryBudget": 0})
        try:
            if phase == "inspect":
                need(base.encoded(boundary_record) == boundary_raw, "canonical-boundary-input-required")
                need(base.save(OUT / "observed-boundary-readback.json", boundary_record) == boundary_raw,
                     "retained-full-boundary-bytes-differ")
                inspected = native(base, "inspect", files["native_refresh_r14.ts"], binary, env, target_hash(base, before))
                after, _, _ = guard_state(context, cold, modules, handoff_files, own, EXPECTED_HEAD, base, current_binding)
                need(stable_boundary(before) == stable_boundary(after), "native-inspection-changed-boundary")
                receipt = {**common, "state": "inspected-not-applied", "before": before, "after": after,
                           "nativeInspectionReadback": inspected, "nativeUpdateCount": 0, "nativeInputSubmitted": False,
                           "providerTurnSubmitted": False, "runtimeRestarted": False, "coldReceiptRewritten": False}
                filename = "inspection-readback.json"
            else:
                need(read(OUT / "observed-boundary-readback.json", full_boundary.BOUNDARY_SHA256) == boundary_raw,
                     "retained-full-boundary-input-changed")
                inspection_raw = read(OUT / "inspection-readback.json", packet["inspectionSHA256"])
                inspection = json.loads(inspection_raw)
                need(inspection["state"] == "inspected-not-applied" and
                     inspection["sourceManifestSHA256"] == args.source_manifest_sha256 and
                     inspection["oldColdReceiptSHA256"] == sha(old_raw) and
                     stable_boundary(inspection["after"]) == stable_boundary(before), "actual-inspection-boundary-differs")
                full_boundary.check_receipt(inspection, boundary_raw, packet["executionHost"])
                need(not os.path.lexists(OUT / "native-update-attempt.json") and
                     not os.path.lexists(OUT / "refresh-readback.json"), "refresh-already-attempted")
                expiry = frame["expiresAtEpoch"]
                need(type(expiry) in (int, float) and expiry > old_receipt["candidateExpiresAtEpoch"],
                     "new-credential-expiry-must-advance")
                provider = base.probe(frame["key"], expiry)
                again, _, _ = guard_state(context, cold, modules, handoff_files, own, EXPECTED_HEAD, base, current_binding)
                need(stable_boundary(before) == stable_boundary(again) and expiry - base.time.time() >= base.MIN_VALIDITY,
                     "boundary-or-validity-changed-before-refresh")
                changed = native(base, "apply", files["native_refresh_r14.ts"], binary, env,
                                 target_hash(base, before), sha(inspection_raw), frame["key"])
                intermediate = current_snapshot(base, ROOT / "orchestra.sqlite", context["proof"], current_binding)
                verified = native(base, "verify", files["native_refresh_r14.ts"], binary, env,
                                  target_hash(base, {"database": intermediate}), key=frame["key"])
                after, _, _ = guard_state(context, cold, modules, handoff_files, own, EXPECTED_HEAD, base, current_binding)
                need({key: value for key, value in stable_boundary(before).items() if key != "database"} ==
                     {key: value for key, value in stable_boundary(after).items() if key != "database"},
                     "host-or-guard-changed-during-refresh")
                columns = base.same_id_delta(before["database"], after["database"])
                need(expiry - base.time.time() >= base.MIN_VALIDITY, "fresh-credential-validity-insufficient")
                receipt = {**common, "state": "refreshed-existing-id", "inspectionSHA256": sha(inspection_raw),
                           "before": before, "after": after, "providerProbe": provider,
                           "nativeUpdateReadback": changed, "freshProcessReadback": verified,
                           "candidateExpiresAtEpoch": expiry, "previousCandidateExpiresAtEpoch": old_receipt["candidateExpiresAtEpoch"],
                           "minimumRemainingValiditySeconds": 3600, "changedCredentialColumns": columns,
                           "nativeUpdateCount": 1, "otherCredentialRowsUnchanged": True,
                           "unrelatedDatabaseTablesUnchanged": True, "nativeHistoryUnchanged": True,
                           "nativeInputSubmitted": False, "providerTurnSubmitted": False,
                           "runtimeRestarted": False, "coldReceiptRewritten": False}
                filename = "refresh-readback.json"
            receipt["completedAt"] = base.datetime.datetime.now(base.datetime.timezone.utc).isoformat()
            need(read(cold.OUT / "cold-rehydration-readback-r13.json") == old_raw, "original-cold-receipt-changed")
            if phase == "apply":
                validator.validate_receipt(receipt, old_receipt, args.source_manifest_sha256,
                                           packet["executionHost"], base.time.time(), require_valid=True)
            full_boundary.check_receipt(receipt, boundary_raw, packet["executionHost"])
            need(read(OUT / "observed-boundary-readback.json", full_boundary.BOUNDARY_SHA256) == boundary_raw,
                 "retained-full-boundary-input-changed")
            raw = base.save(OUT / filename, receipt)
            print(json.dumps({"state": receipt["state"], "receipt": receipt, "receiptSHA256": sha(raw)}))
            return 0
        except Exception:
            failure = {**common, "phase": phase, "state": "stopped-reconcile-without-retry",
                       "nativeUpdateMarkerExists": os.path.lexists(OUT / "native-update-attempt.json"),
                       "errorCode": "private-processing-failure"}
            base.save(OUT / (phase + "-failure.json"), failure)
            print(json.dumps(failure))
            return 2
    finally:
        os.close(lock)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-dir", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--source-manifest-sha256", required=True)
    parser.add_argument("--handoff-source-dir", type=Path, default=ROOT / "operator/handoff-source-r13")
    parser.add_argument("--cold-source-dir", type=Path, default=ROOT / "operator/credentials-source-r13")
    parser.add_argument("--packet-sha256", required=True)
    args = parser.parse_args()
    os.umask(0o077)
    need(args.source_dir == ROOT / "operator/credential-refresh-source-r14-r2", "canonical-refresh-source-installation-required")
    files, base, validator, full_boundary = bootstrap(args.source_dir, args.source_manifest_sha256)
    need(read(Path(__file__).resolve()) == files["credential_refresh_r14.py"], "actual-entrypoint-source-differs")
    return run(args, files, base, validator, full_boundary)

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception:
        print('{"state":"stopped-reconcile-without-retry","errorCode":"private-processing-failure"}')
        raise SystemExit(2)
