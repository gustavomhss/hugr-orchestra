"""Offline current R15 restoration/COLD, separately retained predecessor provenance."""
import json


MAC_REFS = {"macBinding", "macObservation", "macCredential", "macLease", "macPathMap", "macRuntimeLineage"}


def validate_mac_index(V, source, environment, host, base_runtime):
    host_keys = {"kind", "hostID", "bootID", "hostname", "operatorUID", "runtimePID", "runtimeStartedAt",
                 "runtimeRoot", "profileRoot", "caseWorktree", "runtimeCommit", "runtimeTree"}
    canonical_host = json.dumps({key: value for key, value in host.items() if key != "hostID"},
                                sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode() \
        if isinstance(host, dict) else b""
    V.need(isinstance(host, dict) and set(host) == host_keys and host.get("kind") == "mac-local"
           and V.sha(canonical_host) == host.get("hostID")
           and isinstance(host.get("runtimeCommit"), str) and len(host["runtimeCommit"]) == 40
           and all(char in "0123456789abcdef" for char in host["runtimeCommit"]),
           "Tagged Mac execution host/runtime identity required")
    V.need(source.get("runtime_build_sha") == host["runtimeCommit"]
           and source.get("base_runtime_build_sha") == base_runtime
           and source.get("repository") == "gustavomhss/hugr-orchestra"
           and environment.get("execution_host") == host and environment.get("platform") == "darwin"
           and not any(key.startswith("github_actions_") for key in (*source, *environment)),
           "Mac Final index runtime or tagged host attribution differs")


def check_mac(package, index, links, evidence, host, expected, binding, binding_raw):
    V, env = package.historical.support.base, package.nativeEnv
    need = V.need
    need(host.get("kind") == "mac-local" and binding.get("executionHost") == host,
         "Mac binding and current tagged host differ")
    module = env["macHost"]
    need(module.validate_host(host) == host, "Mac execution host failed its qualified identity check")
    refs, transport = links["r15"], links["transport"]
    need(set(MAC_REFS) <= set(transport), "Mac transport proof roster is incomplete")
    bundle = package.r15_authority_evidence.retained_bundle(package, refs, evidence)
    bound = package.handoff.reconstruct(bundle, env, package.external["nativeBridge"]["manifestSHA256"])
    campaign, current = bound["campaign"], bound["authority"]
    proof, cold = campaign["restoration"], campaign["cold"]
    raw_restoration = env["common"].unpack(campaign["bundle"]["restoration"])
    raw_cold = env["common"].unpack(campaign["bundle"]["cold"])
    restoration = V.parse(raw_restoration); cold_bundle = V.parse(raw_cold)
    need(restoration.get("schema") == "sol-mac-restoration-bundle-r15-v1"
         and set(restoration) == {"schema", "executionHost", "sourceManifestSHA256", "proof", "assets"}
         and restoration["executionHost"] == host and proof["executionHost"] == current["executionHost"] == host
         and cold_bundle.get("schema") == "sol-mac-cold-bundle-r15-v1"
         and set(cold_bundle) == {"schema", "executionHost", "gateSHA256", "assets"}
         and set(cold_bundle["assets"]) == {"gate", "inspection", "receipt", "history"}
         and cold_bundle["executionHost"] == cold["executionHost"] == host,
         "Current Mac restoration/COLD bundle identity differs")
    mac_execution_raw = env["common"].unpack(restoration["assets"]["macExecution"])
    mac_execution = V.parse(mac_execution_raw)
    need(mac_execution.get("schema") == "sol-mac-execution-state-r15-v1"
         and set(mac_execution) == {"schema", "binding", "observation", "credential", "lease", "pathMap", "runtimeLineage"},
         "Exact Mac execution-state asset bundle required")
    mapping = {"macBinding": "binding", "macObservation": "observation", "macCredential": "credential",
               "macLease": "lease", "macPathMap": "pathMap", "macRuntimeLineage": "runtimeLineage"}
    for ref, asset_name in mapping.items():
        asset_raw = env["common"].unpack(mac_execution[asset_name])
        need(evidence.raw[evidence.require(transport[ref])] == asset_raw,
             "Indexed Mac execution asset differs: " + ref)
    need(evidence.raw[evidence.require(transport["macBinding"])] == binding_raw,
         "Indexed Mac binding bytes differ from the explicit binding input")
    snapshot = V.parse(env["common"].unpack(mac_execution["observation"]))
    need(module.check_snapshot(snapshot, binding) == snapshot
         and snapshot["executionHost"] == host,
         "Mac snapshot failed its offline identity and freshness invariants")
    need(set(restoration["assets"]) == {"binding", "mapping", "restoration", "inventory", "facts",
         "checkpointReceipt", "filesystemManifest", "pairedInstallation", "macExecution"},
         "Mac restoration asset roster differs")
    for ref, asset_name in (("restorationBinding", "binding"), ("mapping", "mapping"),
                            ("bootstrap", "restoration"), ("sourceInventory", "inventory"),
                            ("sourceBoundaryFacts", "facts"), ("checkpointReceipt", "checkpointReceipt"),
                            ("filesystemManifest", "filesystemManifest"), ("pairedInstallation", "pairedInstallation")):
        need(evidence.raw[evidence.require(transport[ref])] == env["common"].unpack(restoration["assets"][asset_name]),
             "Mac-compatible original transport asset differs: " + ref)
    need(proof["sourceManifestSHA256"] == package.external["nativeBridge"]["manifestSHA256"]
         and restoration["sourceManifestSHA256"] == proof["sourceManifestSHA256"]
         and cold["gateSHA256"] == binding["credentialGateSHA256"]
         and expected["coldGateSHA256"] == binding["credentialGateSHA256"],
         "Mac source or qualified credential gate pin differs")
    for key in expected:
        need(proof["transportPins"].get(key) == expected[key], "Mac transport pin differs: " + key)
    for key, ref in (("bindingSHA256", "restorationBinding"), ("transportMapSHA256", "mapping"),
                     ("restorationReadbackSHA256", "bootstrap"), ("coldGateSHA256", "coldGate"),
                     ("sourceDatabaseInventorySHA256", "sourceInventory"),
                     ("nativeBoundaryFactsSHA256", "sourceBoundaryFacts"),
                     ("restorationHelperSHA256", "restorationHelper")):
        need(evidence.hash(transport[ref]) == expected[key], "Mac evidence digest differs: " + key)
    native = package.external["nativeBridge"]
    helper_rows = [row for row in native["manifest"]["files"]
                   if row.get("path") == "checkpoint_utility.py"]
    need(len(helper_rows) == 1, "Exact qualified Mac checkpoint helper source is required")
    helper_raw = env["files"].get("checkpoint_utility.py")
    need(isinstance(helper_raw, bytes) and V.sha(helper_raw) == expected["restorationHelperSHA256"]
         and helper_rows[0].get("sha256") == expected["restorationHelperSHA256"]
         and evidence.raw[evidence.require(transport["restorationHelper"])] == helper_raw,
         "Mac checkpoint helper bytes differ from the qualified native source")
    for ref, asset_name in (("coldGate", "gate"), ("coldInspection", "inspection"),
                            ("coldRehydration", "receipt")):
        need(evidence.raw[evidence.require(transport[ref])] == env["credentials"].unpack(cold_bundle["assets"][asset_name]),
             "Mac cold evidence differs: " + ref)
    validate_mac_index(V, index["source"], index["environment"], host, V.RUNTIME)
    history = package.r15_history_evidence.transport(package, links, evidence)
    need(history["executionHost"] == env["common"].HISTORICAL_VALIDATION_HOST
         == proof["historicalLineage"]["historicalValidationProofHost"]
         and history["executionHost"] != proof["checkpointSourceHost"],
         "Historical Actions transport/checkpoint executors must remain unchanged")
    return {"schema": "sol-final-current-and-historical-transport-r15", "executionHost": host,
            **expected, "currentRestoration": proof, "currentCold": cold, "historicalR13": history["proof"],
            "historicalCompositionSHA256": history["offlineCompositionSHA256"],
            "historicalEvidenceRelabeled": False, "liveObservationPerformedByFinal": False,
            "macSnapshotValidated": True}


def check(package, index, links, evidence, host, expected, *, mac_binding=None, mac_binding_raw=None):
    if isinstance(host, dict) and host.get("kind") == "mac-local":
        need(isinstance(mac_binding, dict) and isinstance(mac_binding_raw, bytes),
             "Explicit Mac binding bytes are required for the tagged host branch")
        return check_mac(package, index, links, evidence, host, expected, mac_binding, mac_binding_raw)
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
