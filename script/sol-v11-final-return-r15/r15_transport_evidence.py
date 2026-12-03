"""Offline current R15 restoration/COLD, separately retained predecessor provenance."""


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
