#!/usr/bin/env python3
"""Prepare an r13 binding from exact retained source facts and an observed new host."""
import argparse
import base64
import hashlib
import json
import os
import re
from pathlib import Path
import types

HERE = Path(__file__).resolve().parent


def checked_package(manifest_sha):
    raw = (HERE / "source-manifest.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != manifest_sha:
        raise ValueError("Qualified source manifest differs")
    manifest = json.loads(raw)
    if manifest["schema"] != "sol-v11-transport-restore-source-r13":
        raise ValueError("Source package schema differs")
    checked_sources = {}
    for entry in manifest["files"]:
        path = HERE / entry["file"]
        if path.resolve(strict=True) != path or path.is_symlink():
            raise ValueError("Source member is not canonical")
        content = path.read_bytes()
        if len(content) != entry["bytes"] or hashlib.sha256(content).hexdigest() != entry["sha256"]:
            raise ValueError("Source package member differs")
        checked_sources[entry["file"]] = content
    source = checked_sources["restore_helper_r13.py"]
    module = types.ModuleType("prepared_r13_restore_helper")
    module.__file__ = str(HERE / "restore_helper_r13.py")
    exec(compile(source, module.__file__, "exec"), module.__dict__)
    module.__verified_source_sha256 = hashlib.sha256(source).hexdigest()
    return module


def build_binding(H, host, materialization, readback, inventory, facts, old, source_manifest_sha, helper_sha):
    H.validate_host(host)
    H.need(readback["schema"] == "sol-v11-private-materialization-readback-r13"
           and readback["sourceHost"] == H.SOURCE_HOST and readback["executionHost"] is None
           and readback["checkpointID"] == H.CHECKPOINT_ID and readback["members"] == 104
           and readback["nativeEventsCreated"] is False and readback["nativeRecoveryInputSubmitted"] is False,
           "Actual source materialization readback differs")
    H.need(readback["manifest"] == {"file": "manifest.private.json", "bytes": 564037,
                                    "sha256": H.MATERIALIZATION_MANIFEST_SHA}
           and readback["archive"] == {"file": "supplement.private.zip", "bytes": 7740720,
                                       "sha256": H.SUPPLEMENT_SHA}, "Actual source materialization oracles differ")
    H.need(inventory["kind"] == "sol-r13-read-only-final-checkpoint-inventory"
           and inventory["databaseOpenedReadOnly"] is True and inventory["providerExecutionStarted"] is False
           and len(inventory["nonCredentialTables"]) == 75 and len(inventory["allSessionIDs"]) == 486
           and len(inventory["allAggregateHeads"]) == 487, "Complete actual source inventory is required")
    for name, field in (("orchestra.sqlite", "database"), ("authoring.sqlite3", "authoringDatabase")):
        H.need({key: inventory[field][key] for key in ("bytes", "sha256")} == H.PAIR[name],
               "Actual source database pair differs")
    binding = {
        "schema": "sol-transport-recovery-binding-r13", "version": 1,
        "sourceHost": H.SOURCE_HOST, "historicalDeltaHost": H.DELTA_HOST, "executionHost": host,
        "hostRoot": str(H.ROOT), "caseDirectory": str(H.CASE),
        "runtime": {"commit": H.REV, "tree": H.TREE},
        "case": {"head": H.CASE_HEAD, "tree": H.CASE_TREE},
        "parentSessionID": H.SID, "projectID": H.PROJECT,
        "sourceDatabaseInventorySHA256": H.INVENTORY_SHA, "sourceBoundaryFactsSHA256": H.FACTS_SHA,
        "boundary": facts["boundary"], "currentPolicy": facts["currentPolicy"],
        "nativeEvidence": facts["nativeEvidence"], "hostedReview": H.hosted_expected(),
        "custodyRecipient": H.custody_recipient_expected(),
        "pairedCheckpoint": {
            "sourceKind": "final-artifact", "checkpointID": H.CHECKPOINT_ID,
            "receiptSHA256": H.CHECKPOINT_RECEIPT_SHA, "ciphertextSHA256": H.CHECKPOINT_CIPHER_SHA,
            "ciphertextBytes": 958081426, "artifactZIP": H.CHECKPOINT_ZIP, "pairedFiles": H.PAIR,
            "decryptedSourceReadbackSHA256": H.CHECKPOINT_RESTORE_SHA, "credentialCount": 9,
            "transportMode": "private-copy-of-d327-verified-exact-database-bytes",
        },
        "legacy": {
            "bindingSHA256": H.LEGACY_BINDING_SHA, "cohortManifestSHA256": H.LEGACY_MANIFEST_SHA,
            "supplementManifestSHA256": old["supplement"]["manifestSHA256"],
            "archive": {"bytes": 813575105, "sha256": H.LEGACY_ARCHIVE_SHA},
            "encryptedArchive": {key: old["installationArchive"][key] for key in ("cipherBytes", "cipherSHA256")},
            "sourceHost": old["sourceHost"], "historicalCohortSourceHost": old["cohort"]["sourceHost"],
        },
        "materializedSupplement": {
            "sourceManifestSHA256": H.MATERIALIZER_SHA,
            "manifestSHA256": H.MATERIALIZATION_MANIFEST_SHA, "manifestBytes": 564037,
            "readbackSHA256": H.MATERIALIZATION_READBACK_SHA,
            "archive": {"bytes": 7740720, "sha256": H.SUPPLEMENT_SHA}, "entries": 104,
        },
        "configuration": old["configuration"], "gitSymbolicRefs": old["gitSymbolicRefs"],
        "runtimeObjects": old["runtimeObjects"], "historicalDiagnostic": old["candidate"],
        "currentCase": {"head": H.CASE_HEAD, "tree": H.CASE_TREE, "branch": "DETACHED",
                        "indexSHA256": H.INDEX_SHA, "refsSHA256": H.REFS_SHA,
                        "statusSHA256": H.sha(b""), "overlays": []},
        "preservedNativeIdentity": materialization["preservedNativeIdentity"],
        "sourcePins": {
            "sourceManifestSHA256": source_manifest_sha, "helperSHA256": helper_sha,
            "legacyHelperSHA256": H.LEGACY_HELPER_SHA, "legacyVendorSHA256": H.LEGACY_VENDOR_SHA,
            "checkpointOperatorSHA256": "9bf491fe5ab0038ee3826abda6df2332a884d86adada1e303d947529388e6986",
            "inventoryDigestAlgorithmSourceSHA256": "89f9afc7a02c6bffd8941c8d86d07f84f6f9732a75a56376f8495fdbb5197b55",
        },
        "materializerQualification": {
            "runID": 46933655586, "jobID": 143649231318, "attempt": 1,
            "sourceCommit": "1fa0d2efcd55b0a5e499cc58486f2f95aa06c984",
            "artifactID": 15636152329, "artifactBytes": 2250,
            "artifactSHA256": "1149fa6dbd1f61d1eb97ecd0ee1f080b1280f864710589a7a812e269c20de463",
            "syntheticTestsPassed": 29,
        },
        "nativeInputsCreated": False, "nativeVerdictCreated": False, "nativeReviewTerminal": False,
        "freshC6Claimed": False, "interruptedReviewMustRecoverNatively": True,
        "automaticRecoveryAdmission": False, "automaticRetryPermitted": False,
    }
    H.validate_binding(binding)
    H.validate_materialization(materialization, binding)
    H.need(facts["sourceHost"] == H.SOURCE_HOST and facts["sourceDatabaseInventorySHA256"] == H.INVENTORY_SHA,
           "Native facts provenance differs")
    H.need({row["id"]: row["head"] for row in facts["boundary"]["sessions"]}
           == {key: value["head"] for key, value in inventory["relevantSessionPrefixes"].items()},
           "Exact native Session boundary differs between real observations")
    return binding


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-manifest-sha256", required=True)
    parser.add_argument("--observed-host", required=True, type=Path)
    parser.add_argument("--observed-host-sha256", required=True)
    parser.add_argument("--materialization-directory", required=True, type=Path)
    parser.add_argument("--source-inventory", required=True, type=Path)
    parser.add_argument("--source-boundary-facts", required=True, type=Path)
    parser.add_argument("--operator-custody", required=True, type=Path)
    parser.add_argument("--checkpoint-receipt", required=True, type=Path)
    parser.add_argument("--checkpoint-source-restoration", required=True, type=Path)
    parser.add_argument("--custody-recipient", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    H = checked_package(args.source_manifest_sha256)
    recipient_raw = H.read_exact(args.custody_recipient,
                                {"bytes": H.CUSTODY_RECIPIENT_BYTES, "sha256": H.CUSTODY_RECIPIENT_SHA}, 1000)
    H.need(re.fullmatch(rb"age1[a-z0-9]{58}\n", recipient_raw) is not None,
           "Original public custody recipient format differs")
    host_raw = H.read_exact(args.observed_host, {"sha256": args.observed_host_sha256})
    host = H.parse(host_raw); H.validate_host(host)
    directory = args.materialization_directory
    readback_raw = H.read_exact(directory / "materialization-readback.json",
                                {"bytes": 738, "sha256": H.MATERIALIZATION_READBACK_SHA})
    manifest_raw = H.read_exact(directory / "manifest.private.json",
                                {"bytes": 564037, "sha256": H.MATERIALIZATION_MANIFEST_SHA})
    H.read_exact(directory / "supplement.private.zip", {"bytes": 7740720, "sha256": H.SUPPLEMENT_SHA})
    inventory_raw = H.read_exact(args.source_inventory, {"bytes": 412927, "sha256": H.INVENTORY_SHA})
    facts_raw = H.read_exact(args.source_boundary_facts, {"bytes": 16340, "sha256": H.FACTS_SHA})
    custody_raw = H.read_exact(args.operator_custody, {"bytes": 877401,
        "sha256": "5abcf8b85100b0aa9c0ed0aef516b1604ee70cf1b074111f6a062398ca6f8231"})
    source_receipt_raw = H.read_exact(args.checkpoint_receipt, {"bytes": 356, "sha256": H.CHECKPOINT_RECEIPT_SHA})
    source_restore_raw = H.read_exact(args.checkpoint_source_restoration, {"bytes": 437, "sha256": H.CHECKPOINT_RESTORE_SHA})
    source_restore = H.parse(source_restore_raw)
    H.need(source_restore["restored"] is True and source_restore["decryptedReadback"] is True
           and source_restore["providerExecutionStarted"] is False and source_restore["checkpointID"] == H.CHECKPOINT_ID,
           "Actual d327 source restoration proof differs")
    files = H.parse(custody_raw)["files"]
    matches = [v for v in files if v["relativePath"] == "operator/rehost-binding-r11.json"]
    H.need(len(matches) == 1 and matches[0]["sha256"] == H.LEGACY_BINDING_SHA,
           "Exact historical binding source is missing")
    old_raw = base64.b64decode(matches[0]["base64"], validate=True)
    H.need(H.sha(old_raw) == H.LEGACY_BINDING_SHA, "Historical binding bytes differ")
    old = H.parse(old_raw); H.load_legacy().validate_binding(old)
    binding = build_binding(H, host, H.parse(manifest_raw), H.parse(readback_raw), H.parse(inventory_raw),
                            H.parse(facts_raw), old, args.source_manifest_sha256, H.__verified_source_sha256)
    H.validate_facts(facts_raw, binding)
    out = args.out
    H.need(out.is_absolute() and out.parent.resolve(strict=True) == out.parent
           and not os.path.lexists(out), "Fresh private binding output directory required")
    out.mkdir(mode=0o700)
    outputs = {
        "binding.json": H.encoded(binding), "native-boundary-facts.json": facts_raw,
        "database-inventory.json": inventory_raw, "source-checkpoint-receipt.json": source_receipt_raw,
        "source-checkpoint-restoration.json": source_restore_raw, "execution-host-observation.json": host_raw,
        "recipient.agepub": recipient_raw,
    }
    for name, raw in outputs.items():
        H.write_new(out / name, raw, 0o400, out)
    readback = {
        "schema": "sol-r13-binding-preparation", "sourceHost": H.SOURCE_HOST, "executionHost": host,
        "files": {name: {"bytes": len(raw), "sha256": H.sha(raw), "mode": 0o400} for name, raw in outputs.items()},
        "custodyRecipient": H.custody_recipient_expected(),
        "sourceManifestSHA256": args.source_manifest_sha256,
        "nativeInputsCreated": False, "nativeVerdictCreated": False, "automaticRetryPermitted": False,
    }
    H.write_new(out / "preparation-readback.json", H.encoded(readback), 0o400, out)
    print(json.dumps(readback))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        raise SystemExit("R13 binding preparation refused; preserve source/output and reconcile without retry.")
