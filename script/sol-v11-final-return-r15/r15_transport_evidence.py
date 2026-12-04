"""Offline current R15 restoration/COLD, separately retained predecessor provenance."""
import json


def check(package, index, links, evidence, host, expected):
    V = package.historical.support.base
    H, env = package.handoff, package.nativeEnv
    refs = links["r15"]; transport = links["transport"]
    bundle = package.r15_authority_evidence.retained_bundle(package, refs, evidence)
    pin = package.external["nativeBridge"]["manifestSHA256"]
    bound = H.reconstruct(bundle, env, pin)
    campaign, current = bound["campaign"], bound["authority"]
    proof, cold = campaign["restoration"], campaign["cold"]
    need = V.need
    need(proof["executionHost"] == current["executionHost"] == cold["executionHost"] == host
         and proof["checkpointSourceHost"] == proof["nativeProofHost"] == env["common"].SOURCE_HOST
         and host not in (proof["nativeProofHost"], proof["historicalExecutionCheckpoint"]["checkpointSourceHost"]),
         "Current executor must differ from both archived executors")
    need(expected == dict(proof["transportPins"], coldGateSHA256=cold["gateSHA256"],
        restorationHelperSHA256=V.sha(package.external["restorer"]["files"]["restore_r15.py"])),
        "All seven current transport/helper/COLD digests must match actual source and evidence")
    restoration_raw = env["common"].unpack(campaign["bundle"]["restoration"])
    cold_raw = env["common"].unpack(campaign["bundle"]["cold"])
    need(evidence.raw[evidence.require(refs["restorationBundle"])] == restoration_raw
         and evidence.raw[evidence.require(refs["coldBundle"])] == cold_raw,
         "Current restoration/COLD bundles differ from the native campaign")
    restored = env["common"].parsed(restoration_raw)
    fresh_cold = env["common"].parsed(cold_raw)
    actual_binding = env["common"].parsed(env["common"].unpack(restored["assets"]["binding"]))
    env["restore"].validate_binding(actual_binding)
    need(proof["sourceManifestSHA256"] == package.external["restorer"]["manifestSHA256"]
         and actual_binding["sourcePins"]["helperSHA256"] == expected["restorationHelperSHA256"],
         "Actual restorer composition is not the qualified current source")
    for ref, asset in (("restorationBinding", "binding"), ("mapping", "mapping"), ("bootstrap", "restoration"),
                       ("sourceInventory", "inventory"), ("sourceBoundaryFacts", "facts"),
                       ("checkpointReceipt", "checkpointReceipt"), ("filesystemManifest", "filesystemManifest"),
                       ("pairedInstallation", "pairedInstallation")):
        need(evidence.raw[evidence.require(transport[ref])] == env["common"].unpack(restored["assets"][asset]),
             "Current transport raw evidence changed: " + ref)
    for ref, asset in (("coldGate", "gate"), ("coldInspection", "inspection"), ("coldRehydration", "receipt")):
        need(evidence.raw[evidence.require(transport[ref])] == env["credentials"].unpack(fresh_cold[asset]),
             "Current COLD raw evidence changed: " + ref)
    need(evidence.raw[evidence.require(transport["restorationHelper"])] ==
         package.external["restorer"]["files"]["restore_r15.py"], "Current helper bytes differ")
    for key, ref in (("bindingSHA256", "restorationBinding"), ("transportMapSHA256", "mapping"),
                     ("restorationReadbackSHA256", "bootstrap"), ("coldGateSHA256", "coldGate"),
                     ("sourceDatabaseInventorySHA256", "sourceInventory"), ("nativeBoundaryFactsSHA256", "sourceBoundaryFacts"),
                     ("restorationHelperSHA256", "restorationHelper")):
        need(evidence.hash(transport[ref]) == expected[key], "Current transport digest differs: " + key)
    source, environment = index["source"], index["environment"]
    need(source.get("runtime_build_sha") == V.RUNTIME and source.get("repository") == "gustavomhss/hugr-orchestra",
         "Current final index runtime/repository differs")
    need(environment.get("github_actions_run_url") ==
             "https://github.com/gustavomhss/hugr-orchestra/actions/runs/" + str(host["runID"])
         and str(environment.get("github_actions_job_id")) == str(host["jobID"])
         and type(environment.get("run_attempt")) is int and environment["run_attempt"] == host["attempt"],
         "Current final index executor differs")
    history = package.r15_history_evidence.transport(package, links, evidence)
    need(history["executionHost"] == env["common"].HISTORICAL_VALIDATION_HOST
         == proof["historicalLineage"]["historicalValidationProofHost"]
         and history["executionHost"] != proof["checkpointSourceHost"],
         "The R13 transport and current source checkpoint must retain their own executors")
    return {"schema": "sol-final-current-and-historical-transport-r15", "executionHost": host,
            **expected, "currentRestoration": proof, "currentCold": cold, "historicalR13": history["proof"],
            "historicalCompositionSHA256": history["offlineCompositionSHA256"],
            "historicalEvidenceRelabeled": False, "liveObservationPerformedByFinal": False}


def retry_evidence(package, refs, evidence, bound):
    """Bind both attempts to the validated retry authority and retained raw evidence."""
    V, b = package.historical.support.base, package.nativeEnv["common"]
    authority = bound["authority"]
    if authority.get("schema") != "sol-native-review-retry-authority-r15":
        return None
    V.need(authority.get("sourceManifestSHA256") == package.external["nativeBridge"]["manifestSHA256"]
           and authority.get("policySourceManifestSHA256") == authority.get("originalValidationSourceManifestSHA256")
           == "aede72be56cab2948c662caa840ff0989ed7272508426425f8428810f43195a5"
           and authority.get("retryOrdinal") == 1 and authority.get("readyForPresentation") is True
           and authority.get("originalPolicyResult", {}).get("policyOnly") is True
           and authority.get("retryPolicyResult", {}).get("policyOnly") is True,
           "Retry executor and original validation policy provenance differ")
    source = authority["sources"]
    preparation_raw = b.unpack(source["retryPreparation"])
    observation_raw = b.unpack(source["retryObservation"])
    preparation, observation = b.parsed(preparation_raw), b.parsed(observation_raw)
    pairs = {"retryPreparation": preparation_raw, "retryObservation": observation_raw,
             "retryInspection": b.unpack(observation["inspection"]),
             "retryAttempt": b.unpack(observation["attempt"]),
             "firstReviewPreparation": b.unpack(preparation["previousPreparation"]),
             "firstReviewObservation": b.unpack(preparation["terminalObservation"]),
             "firstReviewAttempt": b.unpack(preparation["previousAttempt"]),
             "firstReviewResponse": b.unpack(preparation["previousResponse"]),
             "originalValidationPreparation": b.unpack(preparation["originalValidationPreparation"]),
             "originalValidationObservation": b.unpack(preparation["originalValidationObservation"]),
             "originalC6": b.unpack(preparation["originalC6"]),
             "priorNativeQualification": b.unpack(preparation["priorQualification"])}
    for name, raw in pairs.items():
        V.need(evidence.raw[evidence.require(refs[name])] == raw,
               "Retained retry evidence differs: " + name)
    marker = evidence.raw[evidence.require(refs["originalMarker"])]
    attempt = evidence.raw[evidence.require(refs["retryAttempt"])]
    inspection = b.parsed(pairs["retryInspection"])
    V.need(b.unpack(inspection["sourceUpgrade"]) == evidence.raw[evidence.require(refs["sourceUpgrade"])]
           and preparation["sourceUpgradeSHA256"] == authority["sourceUpgradeSHA256"]
           == evidence.hash(refs["sourceUpgrade"]), "Retry must bind the indexed source upgrade")
    V.need(marker == pairs["firstReviewAttempt"] and V.sha(marker) == authority["originalMarkerSHA256"]
           and attempt == pairs["retryAttempt"] and V.sha(attempt) == observation["attemptSHA256"]
           and preparation["expectedSequence"] == 7798
           and authority["result"]["review"]["data"]["verdict"] == "APPROVE",
           "Original marker, actual retry attempt or native verdict differs")
    return {"originalMarkerSHA256": V.sha(marker), "retryAttemptSHA256": V.sha(attempt),
            "executionSourceManifestSHA256": authority["sourceManifestSHA256"],
            "policySourceManifestSHA256": authority["policySourceManifestSHA256"],
            "retryOrdinal": 1, "originalEvidenceRelabeled": False}


def source_upgrade(package, refs, evidence, host, current_qualifications, bound):
    """Verify the separately qualified upgrade without rewriting the original publication."""
    V, b = package.historical.support.base, package.nativeEnv["common"]
    raw = evidence.raw[evidence.require(refs["sourceUpgrade"])]
    upgrade = b.parsed(raw)
    V.need(raw == package.handoff.encoded(upgrade)
           and upgrade.get("schema") == "sol-native-operator-upgrade-r15"
           and upgrade.get("executionHost") == host
           and upgrade.get("runtimeRevision") == "541ca9da4779a96a11eb6e0df36ec3c9aaf14127"
           and V.oid(upgrade.get("sourceCommit")) and upgrade.get("branch") == "sol-v11-operators"
           and upgrade.get("nativeInputSubmitted") is False and upgrade.get("runtimeRestarted") is False
           and upgrade.get("originalMarkersPreserved") is True,
           "Canonical same-host qualified operator upgrade required")
    publication_raw = b.unpack(upgrade["originalPublication"])
    publication = json.loads(publication_raw)
    old = {"restore": "aedac973dae314fb79fe9ea9f6cba10b746d36ab5555240503ca6c26204217fc",
           "credentials": "26f5b9c8c4fc507a9c37541f1457d6a0383ab22dda31a7732c275c1aac569e29",
           "native-bridge": "aede72be56cab2948c662caa840ff0989ed7272508426425f8428810f43195a5",
           "tail": "d7019af6a6f1f796cb745c5438c95e324f24609bd66a8c01f0efc7d0ebdcd4ea",
           "final": "1a09ba0f3c0428473f5e145d609fdf65bba1e117081e0c0dc5f6038c72cd505b",
           "getter": "d65770b50b2975067a2a8d4a634a70e5a96a47b0d4163d70534cc67016ba1c82"}
    V.need(publication_raw == evidence.raw[evidence.require(refs["originalHostPublication"])]
           and publication.get("schema") == "sol-host-workflow-publication-readback-r15"
           and publication.get("workflowSource") == host["workflowSource"] == "ac12608c3c041e13e913d0878d21dc875b2f51aa"
           and publication.get("branch") == host["branch"] == "sol-v10-transport"
           and publication.get("operatorSource") == publication.get("operatorHead")
           == "6465a0241d1ea7c1fba6343dac84466c52cc6a37"
           and publication.get("sourceManifests") == upgrade.get("originalSourceManifests") == old
           and publication.get("pushed") is True and publication.get("nativeInputSubmitted") is False
           and upgrade.get("originalPolicySourceManifestSHA256") == old["native-bridge"],
           "Original workflow publication or original graph differs")
    pins = {"restore": package.external["restorer"]["manifestSHA256"],
            "credentials": package.external["credentials"]["manifestSHA256"],
            "native-bridge": package.external["nativeBridge"]["manifestSHA256"],
            "tail": package.external["tail"]["manifestSHA256"],
            "final": package.sourceManifestSHA256,
            "getter": package.external["getterC2"]["manifestSHA256"]}
    V.need(upgrade.get("sourceManifests") == pins and all(pins[k] == old[k] for k in
           ("restore", "credentials", "getter")) and all(pins[k] != old[k] for k in
           ("native-bridge", "tail", "final")), "Qualified revision graph differs")
    names = {"nativeBridge": "native-bridge", "tail": "tail", "finalValidator": "final"}
    V.need(set(upgrade["qualifications"]) == set(names) and set(upgrade["installed"]) == set(names),
           "Three separately qualified upgraded packages required")
    V.need(set(refs["sourceUpgradeArtifacts"]) == set(upgrade["artifactAcquisitions"]) == set(names),
           "Exact acquisition evidence roster required")
    for name, key in names.items():
        q, actual = upgrade["qualifications"][name], current_qualifications[name]
        V.need(all(q.get(k) == actual[k] for k in ("runID", "jobID", "attempt", "sourceCommit", "sourceManifestSHA256") if k != "sourceManifestSHA256")
               and q.get("manifestSHA256") == actual["sourceManifestSHA256"] == pins[key]
               and q.get("sourceCommit") == upgrade["sourceCommit"]
               and q.get("counts") == {"PASS": actual["testsRun"]}
               and type(q.get("artifactID")) is int and q["artifactID"] > 0 and V.digest(q.get("artifactSHA256")),
               "New source qualification differs from deeply verified CI: " + name)
        acquisition_raw = evidence.raw[evidence.require(refs["sourceUpgradeArtifacts"][name])]
        acquisition = b.parsed(acquisition_raw)
        metadata = b.parsed(b.unpack(acquisition["artifactMetadata"]))
        results_raw = b.unpack(acquisition["qualificationResults"])
        archive = acquisition["archive"]
        V.need(acquisition_raw == b.unpack(upgrade["artifactAcquisitions"][name])
               and acquisition_raw == package.handoff.encoded(acquisition)
               and acquisition.get("schema") == "sol-source-upgrade-artifact-acquisition-r15"
               and all(acquisition.get(k) == q[k] for k in
                       ("runID", "jobID", "attempt", "sourceCommit", "manifestSHA256", "artifactID"))
               and set(archive) == {"bytes", "sha256"} and type(archive["bytes"]) is int
               and archive["bytes"] > 0 and archive["sha256"] == q["artifactSHA256"]
               and metadata.get("id") == q["artifactID"] and metadata.get("expired") is False
               and metadata.get("size_in_bytes") == archive["bytes"]
               and metadata.get("workflow_run", {}).get("id") == q["runID"]
               and metadata.get("workflow_run", {}).get("head_sha") == q["sourceCommit"]
               and results_raw == evidence.raw[evidence.require(refs["sourceQualifications"][name]["results"])],
               "Actual qualification artifact acquisition differs: " + name)
        suffix = {"nativeBridge": "native", "tail": "tail", "finalValidator": "final"}[name]
        path = "/home/runner/work/_temp/sol-native-recovery/operator/native-upgrades/" + pins["native-bridge"] + "/" + suffix
        V.need(upgrade["installed"][name] == {"directory": path, "manifestSHA256": pins[key]},
               "Canonical installed revision directory differs: " + name)
    native_qualification_raw = b.unpack(upgrade["nativeQualification"])
    native_qualification = b.parsed(native_qualification_raw)
    bundle = evidence.json(refs["authorityBundle"])
    qualified_refs = refs["sourceQualifications"]["nativeBridge"]
    V.need(native_qualification_raw == package.handoff.encoded(native_qualification)
           and native_qualification == bundle["qualification"]
           and native_qualification["jobID"] == qualified_refs["jobID"]
           and set(native_qualification["evidence"]) == {"run", "jobs", "roster", "runMetadata", "results", "log"},
           "Upgrade must retain the exact deeply qualified Handoff packet")
    for key, asset in native_qualification["evidence"].items():
        V.need(b.unpack(asset) == evidence.raw[evidence.require(qualified_refs[key])],
               "Native qualification evidence differs: " + key)
    V.need(package.handoff.source_qualification(native_qualification, package.nativeEnv, pins["native-bridge"])
           == current_qualifications["nativeBridge"], "Native qualification summary differs")
    receipt_raw = b.unpack(upgrade["installationReceipt"])
    V.need(receipt_raw == evidence.raw[evidence.require(refs["sourceUpgradeInstallation"])],
           "Exact installed source receipt must be indexed")
    receipt = b.parsed(receipt_raw)
    V.need(receipt_raw == package.handoff.encoded(receipt)
           and receipt.get("schema") == "sol-native-operator-upgrade-installation-r15"
           and receipt.get("executionHost") == host and receipt.get("runtimeRevision") == upgrade["runtimeRevision"]
           and receipt.get("sourceCommit") == upgrade["sourceCommit"] and receipt.get("sourceManifests") == pins
           and receipt.get("nativeInputSubmitted") is False and receipt.get("runtimeRestarted") is False
           and receipt.get("caseChanged") is False and receipt.get("credentialChanged") is False
           and receipt.get("sourceInstallDirectoryCreatedExclusively") is True
           and receipt.get("symlinksAbsent") is True
           and receipt.get("originalInstalledNativeManifestSHA256") == old["native-bridge"]
           and receipt.get("originalPublicationSHA256") == V.sha(publication_raw),
           "Actual installation receipt differs from the qualified upgrade")
    installed = receipt["installed"]
    V.need(set(installed) == set(names), "Exact installed source roster required")
    for name, key in names.items():
        actual = package.external[name] if name != "finalValidator" else {
            "files": package.sourceBuffers, "manifestRaw": package.sourceManifestRaw}
        item = installed[name]
        expected_files = [{"path": path, "bytes": len(raw), "sha256": V.sha(raw), "mode": 256}
                          for path, raw in sorted(actual["files"].items())]
        manifest_raw = actual["manifestRaw"]
        V.need(item == dict(upgrade["installed"][name], directoryMode=448, files=expected_files,
                            sourceManifest={"path": "source-manifest.json", "bytes": len(manifest_raw),
                                            "sha256": pins[key], "mode": 256}),
               "Readonly installed source bytes or mode differ: " + name)
    before, after = receipt["before"], receipt["after"]
    state = bound["state"]
    bindings = bound["authority"]["bindings"]
    first = evidence.json(refs["firstReviewObservation"])
    process = first["guard"]["credentialCurrent"]["process"]
    case = bound["campaign"]["restoration"]["case"]
    V.need(before == after and before.get("parentHead") == 7798 and before.get("pendingInputs") == 0
           and before.get("active") == {} and before.get("eventPrefix") == first["eventPrefix"]
           and before.get("runtimeProcess") == {k: process[k] for k in ("pid", "startTimeTicks")}
           and before.get("caseHEAD") == case["head"] and before.get("caseTree") == case["tree"]
           and before.get("workCardHash") == state["workCardHash"]
           and all(before.get(k) == bindings.get(k) for k in
                   ("planRevisionID", "contextRecordID", "contextHash", "validationRecordID")),
           "Original runtime, CASE, prefix or VALID boundary changed during upgrade")
    marker = receipt["originalMarker"]
    V.need(marker.get("path") == str(package.nativeEnv["guard"].ROUND /
                 package.nativeEnv["prepare"].phase_dir(
                     b.parsed(b.unpack(bound["review"]["previousPreparation"]))) / "attempt.json")
           and marker.get("sha256") == marker.get("beforeSHA256") == marker.get("afterSHA256")
           == bound["authority"]["originalMarkerSHA256"]
           and evidence.hash(refs["originalMarker"]) == marker["sha256"], "Original attempt marker changed")
    return {"sourceCommit": upgrade["sourceCommit"], "sourceManifests": pins,
            "originalPublicationSHA256": V.sha(publication_raw), "installationReceiptSHA256": V.sha(receipt_raw),
            "runtimeRestarted": False, "originalPublicationRelabeled": False}
