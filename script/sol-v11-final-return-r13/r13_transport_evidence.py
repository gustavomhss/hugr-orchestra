"""Offline binding of the retained r13 transport and native recovery chain."""
import base64
import json

SOURCE_STATE_SHA = "808f40a7993ee827f467626861e45ce38fef82c397265820c5efd68b76bf3f92"
COLD_MANIFEST_SHA = "c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523"
NATIVE_MANIFEST_SHA = "a0bb18a05e7b6b2dc9c0e2b8cb276764099a71b875c5c302444b72b9a8f92f53"
RESTORE_MANIFEST_SHA = "14e47f72cdf524f3c1ec6a38881bc4b9c9a8b692ad5e56d77e5ccf9d7ff042ab"
COLD_OPERATOR_SHA = "f6798c550c8d6cdc1f5751eba1654d70092f1893cf8c03ace7e2f213ad588af3"
HISTORICAL_PINS = {
    "mapping": "0a3763214d478393f2ac264257d497019eb4ce80c523a96c687a2674c862ee2c",
    "bootstrap": "f677cfeabb97556832f6b6ec645205784843700eb0da187e5f896832b5fd8a1f",
    "restorationBinding": "fd29f4a2befd194a398821366110e6bf5743215fffc27846a6826da3d3dcdf09",
    "restorationHelper": "2e931071b34bb85145d1fb193827816906be5b0cb0ce0a574bab3713dabc1bd2",
}
FAILED_R13_HOST = {"runID": 46942025167, "jobID": 143679129516, "attempt": 1,
                   "workflowSource": "ba03f819d2686cf5fa3a5320248cf5bcdd860517", "branch": "sol-v10-transport"}
FAILED_R13_PINS = {
    "observation": "9b6d848d1d2f6795636aafeaa1f7c1d3d2204217648d10aa08c72528c023d18a",
    "recipientGap": "3c10a8c383b28d3e722cc2792582106eafcf73d9bbe45e7b729f4fe58675ff04",
}
V11_HOST = {"runID": 46870857460, "jobID": 143434617692, "attempt": 2}
V11_EXECUTION = {**V11_HOST, "workflowSource": "646d10c2def2a1df74e8d4ca8f839abcd464b8e2", "branch": "sol-v10-transport"}
DELTA_HOST = {"runID": 46811122274, "jobID": 143221740085, "attempt": 1}


def retained_history(V, links, evidence):
    refs = links["transport"]["historicalR11"]
    V.need(set(refs) == set(HISTORICAL_PINS), "Retain the four exact historical r11 transport sources")
    for name, digest in HISTORICAL_PINS.items():
        V.need(evidence.hash(refs[name]) == digest, "Historical transport bytes changed: " + name)
    mapping, proof, binding = (evidence.json(refs[key]) for key in ("mapping", "bootstrap", "restorationBinding"))
    V.need(mapping.get("schema") == "sol-transport-recovery-map-r11"
           and proof.get("schema") == "sol-current-state-restoration-r11"
           and binding.get("schema") == "sol-transport-recovery-binding-r11", "Historical schemas changed")
    for value in (mapping, proof):
        V.need(value.get("sourceHost") == DELTA_HOST and value.get("executionHost") == V11_EXECUTION
               and value.get("runtime", {}).get("commit") == V.RUNTIME
               and value.get("parentSessionID") == V.SESSION and value.get("projectID") == V.PROJECT
               and value.get("bindingSHA256") == HISTORICAL_PINS["restorationBinding"]
               and value.get("nativeInputsCreated") is False and value.get("nativeVerdictCreated") is False,
               "Historical transport attribution changed")
    return {"sourceHost": DELTA_HOST, "executionHost": V11_EXECUTION,
            "mappingSHA256": HISTORICAL_PINS["mapping"], "bootstrapSHA256": HISTORICAL_PINS["bootstrap"],
            "bindingSHA256": HISTORICAL_PINS["restorationBinding"],
            "helperSHA256": HISTORICAL_PINS["restorationHelper"], "currentExecutionClaimed": False}


def retained_failed_restoration(V, H, links, evidence):
    refs = links["transport"]["historicalFailedR13"]
    V.need(set(refs) == set(FAILED_R13_PINS)
           and all(evidence.hash(refs[key]) == value for key, value in FAILED_R13_PINS.items()),
           "Preserve the exact failed first r13 host observation and recipient-gap readback")
    failed, gap = evidence.json(refs["observation"]), evidence.json(refs["recipientGap"])
    V.need(failed.get("schema") == "sol-r13-host-restoration-failure-observation"
           and failed.get("executionHost") == FAILED_R13_HOST and failed.get("conclusion") == "failure"
           and failed.get("failureCauseIdentified") is False and failed.get("sourceCheckpointPreserved") is True
           and all(failed.get(key) is False for key in
                   ("firstWatcherLaunched", "coldCredentialsExecuted", "nativeServeStarted", "nativeRecoveryInputSubmitted")),
           "Failed first restoration was relabeled or promoted into native execution")
    source = gap.get("sourcePublicRecipient", {})
    V.need(gap.get("schema") == "sol-r13-restoration-recipient-gap"
           and gap.get("uploadedRecipient") is False and gap.get("sourceHostLogIdentifiesExactFailurePhase") is False
           and gap.get("privateIdentityRead") is False and gap.get("nativeInputSubmitted") is False
           and source.get("bytes") == H.CUSTODY_RECIPIENT_BYTES and source.get("sha256") == H.CUSTODY_RECIPIENT_SHA,
           "The observed missing input cannot establish an unobserved first failure phase")
    return {"executionHost": FAILED_R13_HOST, "conclusion": "failure", "failureCauseIdentified": False,
            "custodyRecipientGapObserved": True, "firstExceptionPhaseEstablished": False,
            "nativeExecutionStarted": False, "sourceCheckpointPreserved": True}


def check(support, frozen, index, links, evidence, host, expected):
    """Exact map DAG, complete source inventory attribution and retained COLD proof."""
    V, H, T = support.base, support.restoration, support.transport
    T.validate_host(host)
    refs = links["transport"]
    binding, mapping, restored = (evidence.json(refs[key]) for key in ("restorationBinding", "mapping", "bootstrap"))
    for key, ref_key in (("bindingSHA256", "restorationBinding"), ("transportMapSHA256", "mapping"),
                         ("restorationReadbackSHA256", "bootstrap"), ("coldGateSHA256", "coldGate")):
        V.need(V.digest(expected[key]) and evidence.hash(refs[ref_key]) == expected[key],
               "Transport evidence differs from the explicitly supplied digest: " + key)
    V.need(expected["restorationHelperSHA256"] == frozen.PINS["restore_helper_r13.py"]
           == evidence.hash(refs["restorationHelper"]), "The actual qualified r13 restore helper is required")
    H.validate_binding(binding)
    T.validate_restoration(host, mapping, restored, binding,
                           expected["transportMapSHA256"], expected["bindingSHA256"])
    H.validate_facts(evidence.raw[evidence.require(refs["sourceBoundaryFacts"])], binding)
    inventory = evidence.json(refs["sourceInventory"])
    V.need(evidence.hash(refs["sourceInventory"]) == H.INVENTORY_SHA
           and inventory.get("databaseOpenedReadOnly") is True and inventory.get("providerExecutionStarted") is False
           and len(inventory.get("nonCredentialTables", {})) == 75
           and len(inventory.get("allSessionIDs", [])) == 486
           and len(inventory.get("allAggregateHeads", [])) == 487,
           "Complete original source inventory is absent")
    for item in (binding, mapping, restored):
        V.need(item.get("executionHost") == host and item.get("sourceHost") == V11_HOST
               and item.get("historicalDeltaHost") == DELTA_HOST
               and item.get("nativeInputsCreated") is False and item.get("nativeVerdictCreated") is False
               and item.get("nativeReviewTerminal") is False,
               "R13 transport must preserve three distinct provenances and interrupted history")
        V.need(item["sourcePins"]["sourceManifestSHA256"] == RESTORE_MANIFEST_SHA
               and item["sourcePins"]["helperSHA256"] == expected["restorationHelperSHA256"],
               "Restoration source pins differ")
        V.need(item.get("custodyRecipient") == H.custody_recipient_expected(),
               "The existing public custody recipient was replaced during transport")
    V.need("restorationReadbackSHA256" not in mapping and "transportMapSHA256" not in mapping
           and restored.get("transportMapSHA256") == expected["transportMapSHA256"]
           and mapping.get("pairedInstallationSHA256") == restored.get("pairedInstallationSHA256")
           and V.digest(mapping.get("pairedInstallationSHA256")), "Transport graph has a wrong or circular raw hash link")
    V.need(restored.get("runtimeProcessPresent") is False and restored.get("runtimeStarted") is False
           and restored.get("providerExecutionStarted") is False and restored.get("qualificationComplete") is False
           and restored.get("restoredCredentials") ==
               {"count": 9, "nonPlaceholderValues": 0, "activeCredentialID": support.credential.CID},
           "Restoration did not precede COLD/native serving")
    baseline = restored.get("wholeNativeBaseline", {})
    V.need(baseline.get("schema") == "sol-r13-complete-native-baseline"
           and baseline.get("databaseOpenedReadOnly") is True and baseline.get("providerExecutionStarted") is False
           and baseline.get("nonCredentialTables") == 75 and baseline.get("sessions") == 486
           and baseline.get("aggregateHeads") == 487 and baseline.get("credentials") == 9
           and baseline.get("sourceDatabaseInventorySHA256") == H.INVENTORY_SHA
           and baseline.get("nativeInputsPending") == 0 and baseline.get("nativeReviewTerminal") is False,
           "Restored complete native baseline differs")
    hashes = {key: expected[key] for key in ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256")}
    cold = frozen.completed_cold_evidence(
        support, binding, mapping, restored, hashes,
        {name: evidence.raw[evidence.require(refs[key])] for name, key in
         (("gate", "coldGate"), ("inspection", "coldInspection"), ("rehydration", "coldRehydration"))},
        COLD_MANIFEST_SHA)
    V.need(cold["gateSHA256"] == expected["coldGateSHA256"]
           and cold["gate"]["sourcePins"]["operatorSourceSHA256"] == COLD_OPERATOR_SHA,
           "Actual COLD completion uses another operator or gate")
    before = cold["inspection"]["before"]["database"]
    V.need(all(before.get(key) == inventory.get(key) for key in
               ("nonCredentialTables", "schemaSHA256", "migrationJournalSHA256", "credentials", "pendingInputs"))
           and before.get("journalMode") == inventory.get("journalMode"),
           "COLD initial proof differs from the entire original native inventory")
    source, environment = index["source"], index["environment"]
    V.need(source.get("runtime_build_sha") == V.RUNTIME and source.get("repository") == "gustavomhss/hugr-orchestra",
           "Final index runtime/repository differs")
    V.need(environment.get("github_actions_run_url") ==
               "https://github.com/gustavomhss/hugr-orchestra/actions/runs/" + str(host["runID"])
           and str(environment.get("github_actions_job_id")) == str(host["jobID"])
           and type(environment.get("run_attempt")) is int and environment["run_attempt"] == host["attempt"],
           "Final index execution environment is stale")
    history = retained_history(V, links, evidence)
    failed_restoration = retained_failed_restoration(V, H, links, evidence)
    return {"schema": "sol-retained-transport-chain-r13", "executionHost": host,
            "v11SourceHost": V11_HOST, "runtimeDeltaSourceHost": DELTA_HOST, **expected,
            "sourceDatabaseInventorySHA256": H.INVENTORY_SHA, "historicalR11": history,
            "historicalFailedR13": failed_restoration,
            "coldProofCheckedOffline": True, "newLiveObservationPerformed": False,
            "freshC6Claimed": False, "nativeVerdictCreated": False}


def recovery(support, links, evidence, host, pins, owner, native_manifest_sha):
    """Connect the actual one-input review recovery to the later native plan APPROVE."""
    support.base.need(support.base.digest(native_manifest_sha) and native_manifest_sha != NATIVE_MANIFEST_SHA,
                      "A separately qualified current native adapter is required")
    V, c = support.base, support.recovery
    refs = links["r13"]["recovery"]
    request_raw = evidence.raw[evidence.require(refs["request"])]
    input_raw = evidence.raw[evidence.require(refs["reviewInput"])]
    body = V.parse(request_raw)
    c.validate_request(body, input_raw)
    prepared = evidence.json(refs["preparation"])
    observed = evidence.json(refs["observation"])
    expected = {key: pins[key] for key in ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256")}
    V.need(prepared.get("schema") == "sol-native-review-recovery-preparation-r13"
           and prepared.get("executionHost") == host and prepared.get("v11SourceHost") == V11_HOST
           and prepared.get("runtimeDeltaSourceHost") == DELTA_HOST
           and prepared.get("historicalEvidenceRelabeled") is False
           and prepared.get("requestSHA256") == V.sha(request_raw)
           and prepared.get("transportPins") == expected
           and prepared.get("nativeManifestSHA256") == native_manifest_sha
           and prepared.get("credentialManifestSHA256") == COLD_MANIFEST_SHA
           and prepared.get("nativeInputSubmitted") is False,
           "Original recovery preparation differs")
    chain = observed.get("r13Recovery", {})
    V.need(all(observed.get(key) == host[key] for key in ("runID", "jobID", "attempt"))
           and observed.get("runtimeRevision") == V.RUNTIME and observed.get("active") == {}
           and observed.get("leadID") == c.LEAD and observed.get("leadObserved") is True,
           "Actual recovered review observation is absent or uses another native identity")
    V.need(chain.get("schema") == "sol-native-review-recovery-r13"
           and chain.get("executionHost") == host and chain.get("v11SourceHost") == V11_HOST
           and chain.get("runtimeDeltaSourceHost") == DELTA_HOST
           and chain.get("historicalEvidenceRelabeled") is False
           and chain.get("transportPins") == expected and chain.get("credentialGateSHA256") == pins["coldGateSHA256"]
           and chain.get("nativeSourceManifestSHA256") == native_manifest_sha
           and chain.get("qualifiedV11ManifestSHA256") == c.QUALIFIED_MANIFEST_SHA
           and chain.get("sourceCheckpointID") == c.CHECKPOINT
           and chain.get("sourceDatabaseInventorySHA256") == c.INVENTORY_SHA,
           "Recovered review is not bound to the actual r13 COLD/transport source")
    binding = evidence.json(links["transport"]["restorationBinding"])
    expected_prefixes = [{"sessionID": row["id"], "sourceHead": row["head"], "rawEventsSHA256": row["rawEventsSHA256"]}
                         for row in binding["boundary"]["sessions"]]
    V.need(chain.get("preservedPrefixes") == expected_prefixes, "Restored review prefixes changed during native recovery")
    attempt = chain.get("attempt", {})
    V.need(attempt.get("state") in ("admitted", "response-uncertain") and attempt.get("beforeSequence") == c.SOURCE_HEAD
           and attempt.get("requestSHA256") == V.sha(request_raw)
           and attempt.get("promptSHA256") == V.sha(body["prompt"]["text"].encode())
           and attempt.get("transportPins") == expected and attempt.get("credentialGateSHA256") == pins["coldGateSHA256"]
           and attempt.get("executionHost") == host, "Actual exclusive recovery attempt is absent")
    events = observed.get("events")
    V.need(isinstance(events, list) and len({event["id"] for event in events}) == len(events), "Recovered parent events are ambiguous")
    admitted = [event for event in events if event.get("seq", -1) > c.SOURCE_HEAD
                and event.get("type") == "session.next.prompt.admitted.1" and event["data"].get("prompt") == body["prompt"]]
    V.need(len(admitted) == 1 and admitted[0]["data"].get("delivery") == "queue",
           "Exactly one actual native recovery input must be visible")
    calls = [event for event in events if event.get("seq", -1) > admitted[0]["seq"]
             and event.get("type") == "session.next.tool.called.1" and event["data"].get("tool") == "maestro_request_review"]
    V.need(len(calls) == 1 and calls[0]["data"].get("input") == V.parse(input_raw),
           "The recovered native call did not preserve the original review input")
    receipts = [event for event in events if event.get("type", "").startswith("maestro.review.received.")
                and event.get("data", {}).get("validationRecordID") == c.VALIDATION]
    V.need(len(receipts) == 1 and V.event_value(receipts[0]) == V.event_value(owner["records"]["native-review.json"])
           and receipts[0]["data"].get("stage") == "plan" and receipts[0]["data"].get("verdict") == "APPROVE"
           and calls[0]["seq"] < receipts[0]["seq"] <= observed["parentHead"]
           and receipts[0]["seq"] < owner["expectedSequence"],
           "Recovered native plan APPROVE does not match the presented V11 authority")
    historical_outcomes = chain.get("originalCall", {}).get("originalCallOutcomes", [])
    V.need(len(historical_outcomes) == 1 and historical_outcomes[0].get("type") in
               ("session.next.tool.failed.1", "session.next.tool.failure.1")
           and historical_outcomes[0]["data"].get("callID") == c.CALL_ID
           and historical_outcomes[0]["data"].get("assistantMessageID") == c.ASSISTANT_MESSAGE,
           "The original interrupted call outcome was not preserved")
    V.need([V.event_value(item) for item in chain["originalCall"]["reviewReceipts"]] ==
               [V.event_value(receipts[0])], "Recovery receipt lookup differs from actual observed events")
    return {"requestSHA256": V.sha(request_raw), "recoveryAdmissionID": admitted[0]["id"],
            "recoveredReviewCallID": calls[0]["id"], "planReviewID": receipts[0]["id"],
            "originalInterruptedCallID": c.CALL_EVENT, "sameReviewLeadID": c.LEAD,
            "nativeQualificationCreated": False}
