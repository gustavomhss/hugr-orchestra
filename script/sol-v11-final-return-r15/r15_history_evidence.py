"""Separate retained R13 FIX_FIRST from the independently reconstructed R15 authority.

This module only composes frozen offline predicates. It never calls a native API,
opens a live database, creates an attempt marker or changes a historical source.
"""
import json

FIX_FIRST_SHA256 = "60ff5e60bec97d12e2100299eaad9e92fdfadb04ef078508d058a4d49b02a823"
FIX_FIRST_EVENT = "evt_maestro_review_dc299561b7dbdac33d816fced7f03ed81cdfba766aaa8ffcbedb892e1c1e3637"
FIX_FIRST_SEQUENCE = 7587
HISTORICAL_TERMINAL_SEQUENCE = 7596

OLD_RECEIPT_GUARD = '''    V.need(len(receipts) == 1 and V.event_value(receipts[0]) == V.event_value(owner["records"]["native-review.json"])
           and receipts[0]["data"].get("stage") == "plan" and receipts[0]["data"].get("verdict") == "APPROVE"
           and calls[0]["seq"] < receipts[0]["seq"] <= observed["parentHead"]
           and receipts[0]["seq"] < owner["expectedSequence"],
           "Recovered native plan APPROVE does not match the presented V11 authority")'''
HISTORICAL_RECEIPT_GUARD = '''    V.need(len(receipts) == 1
           and V.event_value(receipts[0]) == V.event_value(_r15_fix_first_record)
           and receipts[0]["id"] == _r15_fix_first_event
           and receipts[0]["seq"] == _r15_fix_first_sequence
           and receipts[0]["data"].get("stage") == "plan"
           and receipts[0]["data"].get("verdict") == "FIX_FIRST"
           and calls[0]["seq"] < receipts[0]["seq"] < observed["parentHead"] == _r15_old_terminal
           and observed["parentHead"] < owner["expectedSequence"]
           and receipts[0]["id"] != owner["records"]["native-review.json"]["id"],
           "Historical FIX_FIRST must remain distinct from the current presented review")'''
OLD_HANDOFF_REFS = '''    handoff_refs = (links["v11"]["ownerPreparation"], links["v11"]["firstDispatch"], links["r13"]["heldObservation"])'''
CURRENT_HANDOFF_REFS = '''    handoff_refs = (links["r15"]["ownerPreparation"], links["r15"]["firstDispatch"], links["r15"]["heldObservation"])'''


def compose(package, name, function_name, changes, extra=None):
    """Each local substitution must be unique in an already verified R5 source."""
    old = package.historical
    V, F = old.support.base, old.frozen
    source = F.function_text(old.sourceBuffers[name + ".py"], function_name)
    for before, after in changes:
        V.need(source.count(before) == 1, "Frozen historical predicate anchor differs: " + name)
        source = source.replace(before, after, 1)
    original = {"r13_transport_evidence": old.transport,
                "r13_native_adapter_evidence": old.native_adapter,
                "r13_index_epoch_evidence": old.index_epoch}[name]
    namespace = dict(vars(original))
    namespace.update(extra or {})
    exec(compile(source, "<r15-isolated-retained-" + name + ">", "exec"), namespace)
    return namespace[function_name], old.support.base.sha(source.encode())


def historical_recovery(package, links, evidence, host, pins, owner, native_policy):
    V = package.historical.support.base
    identity = links["r15"]["historicalFixFirst"]
    raw = evidence.raw[evidence.require(identity)]
    V.need(V.sha(raw) == FIX_FIRST_SHA256, "Retain the exact actual old FIX_FIRST receipt")
    record = V.parse(raw)
    V.need(record.get("id") == FIX_FIRST_EVENT and record.get("seq") == FIX_FIRST_SEQUENCE
           and record.get("data", {}).get("verdict") == "FIX_FIRST"
           and record["data"].get("stage") == "plan",
           "Original native FIX_FIRST identity or verdict differs")
    function, composition = compose(package, "r13_transport_evidence", "recovery",
        ((OLD_RECEIPT_GUARD, HISTORICAL_RECEIPT_GUARD),),
        {"_r15_fix_first_record": record, "_r15_fix_first_event": FIX_FIRST_EVENT,
         "_r15_fix_first_sequence": FIX_FIRST_SEQUENCE,
         "_r15_old_terminal": HISTORICAL_TERMINAL_SEQUENCE})
    result = function(package.historical.support, links, evidence, host, pins, owner,
                      native_policy["manifest"])
    return {"schema": "sol-r15-retained-native-recovery-history",
            "originalRecovery": result, "historicalVerdict": "FIX_FIRST",
            "historicalReviewID": record["id"], "historicalReviewSequence": record["seq"],
            "historicalTerminalSequence": HISTORICAL_TERMINAL_SEQUENCE,
            "historicalReceiptSHA256": V.sha(raw), "historicalReceiptBytes": len(raw),
            "offlineCompositionSHA256": composition,
            "historicalEvidenceRelabeled": False, "newNativeAdmissionCreated": False}


def retained_adapters(package, links, evidence, host, pins, policies, operators):
    """Retain actual old-host receipts; current R15 carries historical metadata only."""
    result = {}
    specs = (
        ("nativeRecoveryAdapter", "r13_native_adapter_evidence",
         (policies["nativeRecoveryAdapter"], operators["nativeRecoveryAdapter"]), "nativeRecoveryAdapter",
         "r13HistoricalReadonlyView"),
        ("observationEpoch", "r13_index_epoch_evidence",
         (policies["observationAdapter"], operators["observationAdapter"], policies["nativeRecoveryAdapter"]),
         "observationAdapter", "r13IndexEpoch"),
    )
    for label, module, arguments, metadata_key, retired_live_key in specs:
        V, F = package.historical.support.base, package.historical.frozen
        original = F.function_text(package.historical.sourceBuffers[module + ".py"], "check")
        start = original.index(OLD_HANDOFF_REFS)
        stop = original.index("    return {", start)
        old_block = original[start:stop]
        metadata_name = "expected_handoff_adapter" if label == "nativeRecoveryAdapter" else "handoff_adapter"
        new_block = CURRENT_HANDOFF_REFS + "\n" + (
            "    for identity in handoff_refs:\n"
            "        value = evidence.json(identity)\n"
            "        V.need(value.get('r15Provenance', {}).get(" + repr(metadata_key) + ") == " + metadata_name + ",\n"
            "               'New Handoff lost exact historical adapter metadata')\n"
            "        V.need(" + repr(retired_live_key) + " not in value,\n"
            "               'An old-host physical receipt cannot be asserted as current on the successor')\n")
        function, composition = compose(package, module, "check", ((old_block, new_block),))
        value = function(package.historical.support, links, evidence, host, pins, *arguments)
        result[label] = {"retainedProof": value, "offlineCompositionSHA256": composition,
                         "historicalReceiptPredicatesChanged": False,
                         "currentPhysicalHostClaimedByHistoricalReceipt": False}
    return result


INDEX_ATTRIBUTION = '''    source, environment = index["source"], index["environment"]
    V.need(source.get("runtime_build_sha") == V.RUNTIME and source.get("repository") == "gustavomhss/hugr-orchestra",
           "Final index runtime/repository differs")
    V.need(environment.get("github_actions_run_url") ==
               "https://github.com/gustavomhss/hugr-orchestra/actions/runs/" + str(host["runID"])
           and str(environment.get("github_actions_job_id")) == str(host["jobID"])
           and type(environment.get("run_attempt")) is int and environment["run_attempt"] == host["attempt"],
           "Final index execution environment is stale")
'''


def transport(package, links, evidence):
    """The exact earlier restore/COLD proof has its own executor, not a fabricated old index."""
    V, F, S = package.historical.support.base, package.historical.frozen, package.historical.support
    refs = links["transport"]["historicalR13"]
    projected_links = dict(links, transport=refs)
    host = package.nativeEnv["common"].HISTORICAL_VALIDATION_HOST
    expected = {key: evidence.hash(refs[name]) for key, name in
        (("bindingSHA256", "restorationBinding"), ("transportMapSHA256", "mapping"),
         ("restorationReadbackSHA256", "bootstrap"), ("coldGateSHA256", "coldGate"),
         ("restorationHelperSHA256", "restorationHelper"))}
    source = F.function_text(package.historical.sourceBuffers["r13_transport_evidence.py"], "check")
    V.need(source.count(INDEX_ATTRIBUTION) == 1, "Unique historical index-attribution seam required")
    source = source.replace(INDEX_ATTRIBUTION,
        "    V.need(index is None, 'Historical transport cannot claim the current final index environment')\n", 1)
    namespace = dict(vars(package.historical.transport))
    exec(compile(source, "<r15-separated-historical-transport>", "exec"), namespace)
    proof = namespace["check"](S, F, None, projected_links, evidence, host, expected)
    return {"proof": proof, "pins": expected, "executionHost": host, "links": projected_links,
            "offlineCompositionSHA256": V.sha(source.encode()),
            "currentFinalEnvironmentClaimed": False, "historicalIndexCreated": False}

def campaign_history(package, bound, refs, evidence):
    """The new campaign preserves the exact earlier refused observers and VALID/C6 as history."""
    V, b = package.historical.support.base, package.nativeEnv["common"]
    h = bound["campaign"]["history"]
    reconciliation_raw = b.unpack(h["c6"]["reconciliation"])
    reconciliation = b.parsed(reconciliation_raw)
    envelope = h["envelope"]
    wanted = {
        "historicalValidationPreparation": h["validationRaw"],
        "historicalValidationEnvelope": h["envelopeRaw"],
        "historicalPlanReconciliation": reconciliation_raw,
        "historicalPlanObserverFailure": b.unpack(reconciliation["failedObserver"]),
        "historicalValidationObserverFailure": b.unpack(envelope["failedObserver"]),
        "historicalR14C6": b.unpack(h["c6"]["readback"]),
    }
    for name, raw in wanted.items():
        V.need(evidence.raw[evidence.require(refs[name])] == raw, "Retained R14 raw history differs: " + name)
    V.need(h["proof"] == bound["authority"]["historyProof"]
           and h["proof"]["nativeProofHost"] == b.HISTORICAL_VALIDATION_HOST
           and h["plan"]["sourceManifestSHA256"] == b.PLAN_MANIFEST
           and h["validation"]["sourceManifestSHA256"] == b.VALIDATION_MANIFEST
           and h["proof"]["nativeVerifierSourceManifestSHA256"] == b.NATIVE_MANIFEST
           and bound["authority"]["sourceManifestSHA256"] not in (b.PLAN_MANIFEST, b.VALIDATION_MANIFEST, b.NATIVE_MANIFEST),
           "Historical plan/C6/VALID/observer generations were attributed to the new round")
    cold = b.parsed(b.unpack(bound["campaign"]["bundle"]["cold"]))
    for name, asset in (("historicalColdReceipt", "coldReceipt"), ("historicalColdGate", "coldGate"),
                        ("historicalRefreshReceipt", "refreshReceipt")):
        V.need(evidence.raw[evidence.require(refs[name])] == package.nativeEnv["credentials"].unpack(cold["history"][asset]),
               "Historical credential evidence was rewritten: " + name)
    return {"historicalNativeProofHost": b.HISTORICAL_VALIDATION_HOST, "originalPlanManifestSHA256": b.PLAN_MANIFEST,
            "c6ValidationManifestSHA256": b.VALIDATION_MANIFEST, "validationObserverManifestSHA256": b.NATIVE_MANIFEST,
            "sourceRawSHA256": {name: V.sha(raw) for name, raw in wanted.items()},
            "historyProof": h["proof"], "historicalEvidenceRelabeled": False,
            "oldPlanOrValidationReplayedOnCurrentHost": False}


def archived_plan(package, bound):
    """Cross-check the restored prefix and original refusal against the campaign retained in the return."""
    V, b = package.historical.support.base, package.nativeEnv["common"]
    checkpoint = package.nativeEnv["restorationContract"].CHECKPOINT
    campaign, authority = bound["campaign"], bound["authority"]
    saved, restored = campaign["archivedPlan"], campaign["restoration"]
    archive = b.parsed(b.unpack(campaign["bundle"]["archivedPlan"]))
    raw_pins = {name: V.sha(b.unpack(asset)) for name, asset in archive.items()}
    boundary, receipt = saved["boundary"], saved["receipt"]
    V.need(authority["planCurrentOrigin"] == boundary["historicalExecutionHost"] == b.PLAN_SOURCE_HOST
           and restored["checkpointSourceHost"] == b.SOURCE_HOST
           and authority["c6ValidationReviewHost"] == restored["executionHost"]
           and restored["executionHost"] not in (b.SOURCE_HOST, b.HISTORICAL_EXECUTION_HOST)
           and boundary["historicalClosedCheckpointID"] == b.PLAN_CHECKPOINT_ID
           and restored["checkpoint"]["checkpointID"] == checkpoint["checkpointID"],
           "Retain the original Plan and CURRENT at source checkpoint 7756 with separate successor execution")
    plan_prefix = boundary["terminalPrefix"]
    closed = restored["closedExecutorRound"]
    historical = restored["historicalExecutionCheckpoint"]
    lineage = b.checkpoint_lineage(restored)
    V.need(plan_prefix["throughSequence"] == b.PLAN_BASELINE
           and plan_prefix["rawEventsSHA256"] == restored["archivedPlanPrefixSHA256"]
           == restored["sealedParentPrefixSHA256"],
           "The restored history must preserve the exact archived Plan and CURRENT prefix")
    V.need(b.checkpoint_lineage(authority) == b.checkpoint_lineage(authority["state"]) == lineage
           and restored["activeSourceCheckpoint"] == restored["checkpoint"]
           and plan_prefix == restored["sharedSealedAncestor"] == restored["terminalPrefix"] == bound["baselinePrefix"]
           and closed == authority["closedExecutorRound"] == authority["state"]["closedExecutorRound"]
           and closed["executionHost"] == historical["checkpointSourceHost"] == b.HISTORICAL_EXECUTION_HOST
           and closed["terminalPrefix"] == historical["terminalPrefix"]
           and historical["terminalPrefix"]["throughSequence"] == b.HISTORICAL_EXECUTION_BASELINE
           and closed["historicalOnly"] is True and historical["historicalOnly"] is True
           and restored["historicalAuthorityPortable"] is False,
           "The historical sibling must preserve its own checkpoint and approval outside the active prefix")
    V.need(raw_pins["receipt"] == authority["archivedPlanReceiptSHA256"] == boundary["reconciliationSHA256"]
           and raw_pins["observerStderr"] == authority["archivedObserverStderrSHA256"]
           == restored["originalObserverStderrSHA256"] == saved["observerStderrSHA256"]
           and receipt["originalObserverVerdict"] == restored["originalObserverVerdict"]
           and boundary["originalFinalCustodyFailureRetained"] is True,
           "Raw archived reconciliation, observer refusal or original custody result differs")
    pins = restored["preservedPlanAndCurrent"]
    diagnostic = {item["id"]: item for item in saved["diagnostic"]["events"]}
    records = [bound["records"][name] for name in ("native-plan.json", "native-context.json")]
    V.need(len(pins) == len(records), "Exact restored Plan and CURRENT roster required")
    for record, pin in zip(records, pins):
        row = diagnostic.get(record["id"])
        V.need(row is not None and all(row[key] == record[key] == pin[key] for key in ("id", "seq", "type"))
               and V.sha(row["rawData"].encode()) == pin["rawDataSHA256"],
               "Archived Plan or CURRENT event differs from its source record attested at restore")
    return {"planCurrentOrigin": authority["planCurrentOrigin"], "checkpointID": b.PLAN_CHECKPOINT_ID,
            "terminalPrefix": plan_prefix, "planAndCurrent": pins,
            **lineage, "closedExecutorRound": closed,
            "sourceRawSHA256": raw_pins, "originalObserverVerdict": restored["originalObserverVerdict"],
            "originalFinalCustodyFailureRetained": True}
