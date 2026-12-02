"""Offline evidence for the separately qualified historical-map readonly view.

This validates retained reports only. It never creates a view, changes a file mode,
calls a native endpoint, retries an admission, or promotes the failed inspection.
"""
HISTORICAL_NATIVE_MANIFEST_SHA = "a0bb18a05e7b6b2dc9c0e2b8cb276764099a71b875c5c302444b72b9a8f92f53"
CONTRACT_SHA = "1926983315adc13ab57f560c82601070de4b440d935a2a3d2c2d43b0e19983f3"
REMOTE_SHA = "8a449a9897716133670d0704a84b078e50b6f5a381d4e28ddae6aa60d51a8035"
INSPECTION_FAILURE_SHA = "4528cd7179019ab1dfbd1e7f5b1eee752878da20447ecce2e05192a3910d51e0"
DIAGNOSTIC_SHA = "141516792aefd21ab4f957fcf6e97ac52bf1a636c57254ae9d093b95388f1195"
ROOT = "/home/runner/work/_temp/sol-native-recovery"
ORIGINAL_DIRECTORY = ROOT + "/operator/native-v11-historical"
VIEW_DIRECTORY = ROOT + "/operator/native-v11-historical-readonly-r13"
VIEW_HELPER = "historical_readonly_view_r13.py"
MAPS = {
    "transport-map.json": {"bytes": 7232, "sha256": "8845a7a38dea9776c7f8f7190aa97eb7f9eee249ac9cb2853f191384c930505f"},
    "historical-transport-map-v9.json": {"bytes": 4457, "sha256": "0add8aa8a402d7ab11e139e9f835ba19790bc66df3bb7c482144a63ab0760b5d"},
}


def required_modules(V, rows):
    by_name = {row["path"]: row for row in rows}
    fixed = {"native_recovery_contract_r13.py": CONTRACT_SHA, "native_recovery_remote_r13.py": REMOTE_SHA}
    V.need(all(by_name.get(name, {}).get("sha256") == digest for name, digest in fixed.items())
           and VIEW_HELPER in by_name, "Native adapter replaced the unchanged recovery contract/remote")
    return {**fixed, VIEW_HELPER: by_name[VIEW_HELPER]["sha256"]}


def failed_inspection(V, refs, evidence, host, request_sha):
    V.need(evidence.hash(refs["historicalInspectionFailure"]) == INSPECTION_FAILURE_SHA,
           "Preserve the exact failed pre-POST inspection separately")
    value = evidence.json(refs["historicalInspectionFailure"])
    V.need(value.get("schema") == "sol-native-review-recovery-inspection-failure-r13"
           and value.get("executionHost") == host and value.get("phase") == "inspect"
           and value.get("sourceManifestSHA256") == HISTORICAL_NATIVE_MANIFEST_SHA
           and value.get("sourceContractSHA256") == CONTRACT_SHA
           and value.get("failureCode") == "historical-map-reader-mode-mismatch"
           and value.get("expectedReaderMode") == 0o400 and value.get("retainedActualMode") == 0o600
           and value.get("diagnosticReadbackSHA256") == DIAGNOSTIC_SHA
           and value.get("readOnlyInspectionFailedBeforeNativeExecute") is True
           and value.get("recoveryAttemptMarkerPresent") is False
           and value.get("nativeInputSubmitted") is False
           and value.get("qualifiedHistoricalSourceRemainsPreserved") is True,
           "The historical failed inspection was relabeled or submitted native input")
    rows = value.get("actualMaps")
    V.need(isinstance(rows, list) and len(rows) == len(MAPS), "Failed inspection map roster differs")
    actual = {}
    for row in rows:
        name = row.get("relativePath", "").removeprefix("operator/native-v11-historical/")
        V.need(name in MAPS and name not in actual
               and row.get("relativePath") == "operator/native-v11-historical/" + name,
               "Failed inspection map path differs")
        actual[name] = row
        V.need(all(row.get(key) == expected for key, expected in MAPS[name].items())
               and row.get("mode") == 0o600 and row.get("nlink") == 1
               and type(row.get("uid")) is int and row["uid"] >= 0,
               "Failed inspection original map bytes or mode changed")
    artifacts = value.get("sourceArtifacts")
    V.need(isinstance(artifacts, list), "Historical failed inspection source descriptors absent")
    matching = [row for row in artifacts if row.get("path") == "recovery-request.json"]
    V.need(len(matching) == 1 and matching[0].get("sha256") == request_sha,
           "The new native recovery changed the failed inspection's original request")
    return value


def descriptor(V, value, path, oracle, mode):
    V.need(isinstance(value, dict) and value.get("path") == path
           and value.get("bytes") == oracle["bytes"] and value.get("sha256") == oracle["sha256"]
           and value.get("mode") == mode and value.get("nlink") == 1,
           "Readonly view source/copy bytes, path, mode, or link count differs")
    V.need(all(type(value.get(key)) is int and value[key] >= 0
               for key in ("uid", "gid", "device", "inode", "mtimeNS", "ctimeNS")),
           "Readonly view physical file metadata is incomplete")


def check(support, links, evidence, host, pins, policy, operator_sha):
    V = support.base
    refs = links["r13"]["recovery"]
    V.need(set(refs) == {"request", "reviewInput", "preparation", "observation",
                         "historicalInspectionFailure", "historicalMapsView"},
           "Native recovery must retain its failed inspection and separate readonly view")
    request_sha = evidence.hash(refs["request"])
    failed = failed_inspection(V, refs, evidence, host, request_sha)
    view = evidence.json(refs["historicalMapsView"])
    view_sha = evidence.hash(refs["historicalMapsView"])
    expected = {key: pins[key] for key in ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256")}
    V.need(view.get("schema") == "sol-native-historical-readonly-view-r13"
           and view.get("executionHost") == host and view.get("transportPins") == expected
           and view.get("nativeSourceManifestSHA256") == policy["manifest"]
           and view.get("historicalSourceManifestSHA256") == HISTORICAL_NATIVE_MANIFEST_SHA
           and view.get("originalDirectory") == ORIGINAL_DIRECTORY
           and view.get("viewDirectory") == VIEW_DIRECTORY
           and view.get("originalsUnchanged") is True and view.get("nativeInputSubmitted") is False,
           "Readonly view attribution changed or original maps were modified")
    V.need("readbackSHA256" not in view, "Readonly view readback cannot hash itself")
    rows = view.get("files")
    V.need(isinstance(rows, list) and len(rows) == len(MAPS), "Readonly view map roster differs")
    names = set()
    for row in rows:
        name = row.get("name")
        V.need(name in MAPS and name not in names, "Readonly view has duplicate or unknown map")
        names.add(name)
        source, copied = row.get("source"), row.get("view")
        descriptor(V, source, ORIGINAL_DIRECTORY + "/" + name, MAPS[name], 0o600)
        descriptor(V, copied, VIEW_DIRECTORY + "/" + name, MAPS[name], 0o400)
        V.need((source["device"], source["inode"]) != (copied["device"], copied["inode"])
               and source["uid"] == copied["uid"] and source["gid"] == copied["gid"],
               "Readonly view is not a separately owned physical copy")
    observed = evidence.json(refs["observation"])
    retained = observed.get("r13HistoricalReadonlyView", {})
    V.need(retained.get("readbackSHA256") == view_sha and retained.get("receipt") == view
           and retained.get("readbackBytes") == len(evidence.raw[evidence.require(refs["historicalMapsView"])])
           and retained.get("readbackPath") == VIEW_DIRECTORY + "/readback.json",
           "Native observation does not preserve the exact readonly view receipt")
    adapter = observed.get("r13NativeRecoveryAdapter", {})
    V.need(adapter.get("schema") == "sol-native-review-recovery-adapter-r13-r2"
           and adapter.get("sourceManifestSHA256") == policy["manifest"]
           and adapter.get("historicalSourceManifestSHA256") == HISTORICAL_NATIVE_MANIFEST_SHA
           and adapter.get("contractSHA256") == CONTRACT_SHA and adapter.get("remoteSHA256") == REMOTE_SHA
           and adapter.get("viewHelperSHA256") == policy["modules"][VIEW_HELPER]
           and adapter.get("sourceAnchorCount") == 1
           and V.digest(adapter.get("compositionBeforeSHA256")) and V.digest(adapter.get("compositionAfterSHA256"))
           and adapter["compositionBeforeSHA256"] != adapter["compositionAfterSHA256"],
           "Native adapter source composition was not the qualified single-anchor view adaptation")
    prepared = evidence.json(refs["preparation"])
    V.need(prepared.get("r13NativeRecoveryAdapter") == adapter,
           "Prepared native adapter composition differs from the observed qualified composition")
    V.need(policy["modules"].get("native_recovery_r13.py") == operator_sha,
           "Native adapter entrypoint source differs from qualification")
    expected_handoff_adapter = {
        "sourceManifestSHA256": policy["manifest"],
        "historicalSourceManifestSHA256": HISTORICAL_NATIVE_MANIFEST_SHA,
        "entrypoint": "native_recovery_r13.py", "contractSHA256": CONTRACT_SHA, "remoteSHA256": REMOTE_SHA,
        "viewHelperSHA256": policy["modules"][VIEW_HELPER], "testCount": policy["tests"]}
    handoff_refs = (links["v11"]["ownerPreparation"], links["v11"]["firstDispatch"], links["r13"]["heldObservation"])
    for position, identity in enumerate(handoff_refs):
        value = evidence.json(identity)
        V.need(value.get("r13Provenance", {}).get("nativeRecoveryAdapter") == expected_handoff_adapter,
               "Handoff lost the separately qualified native adapter provenance")
        if position == 0:
            V.need("r13HistoricalReadonlyView" not in value,
                   "Data-only owner preparation claims an executed readonly view")
        else:
            V.need(value.get("r13HistoricalReadonlyView") == retained,
                   "Handoff no longer observes the exact native readonly view")
    return {"historicalSourceManifestSHA256": HISTORICAL_NATIVE_MANIFEST_SHA,
            "sourceManifestSHA256": policy["manifest"], "operatorSourceSHA256": operator_sha,
            "contractSHA256": CONTRACT_SHA, "remoteSHA256": REMOTE_SHA,
            "historicalInspectionFailureSHA256": evidence.hash(refs["historicalInspectionFailure"]),
            "historicalFailureNativeInputSubmitted": failed["nativeInputSubmitted"],
            "historicalMapsViewSHA256": view_sha, "originalMapsUnchanged": True,
            "newNativeAdmissionCreated": False}
