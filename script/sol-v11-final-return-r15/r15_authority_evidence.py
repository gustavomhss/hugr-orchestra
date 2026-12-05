"""Pure current R15 owner/Task authority. No predecessor is promoted into current execution."""
import math


def unique(V, source, before, after):
    V.need(source.count(before) == 1, "Unique preserved authority adaptation anchor required")
    return source.replace(before, after, 1)


def retained_bundle(package, refs, evidence):
    """Initialize the native factory from the exact authority campaign on the evidence ledger."""
    V, H, env = package.historical.support.base, package.handoff, package.nativeEnv
    b = env["common"]
    bundle_id = evidence.require(refs["authorityBundle"])
    bundle = evidence.json(bundle_id)
    V.need(evidence.raw[bundle_id] == H.encoded(bundle), "Actual canonical current authority bundle required")
    authority_raw = b.unpack(bundle["authority"])
    authority = b.parsed(authority_raw)
    campaign_raw = b.unpack(authority["sources"]["campaign"])
    V.need(authority["sourceManifestSHA256"] == package.external["nativeBridge"]["manifestSHA256"]
           and authority_raw == evidence.raw[evidence.require(refs["authorityExport"])]
           and campaign_raw == evidence.raw[evidence.require(refs["campaign"])],
           "Actual authority export or campaign differs from the retained evidence")
    campaign = env["prepare"].campaign(campaign_raw, env)
    V.need(campaign["descriptor"] == authority["campaign"],
           "Validated campaign differs from the authority campaign digest")
    # The qualified native binder closes over this factory environment.
    env["campaign"] = campaign
    return bundle


def checked_bundle(package, links, evidence, host, pins):
    V, H, env = package.historical.support.base, package.handoff, package.nativeEnv
    refs = links["r15"]; pin = package.external["nativeBridge"]["manifestSHA256"]
    bundle = retained_bundle(package, refs, evidence)
    bound = H.reconstruct(bundle, env, pin); current = bound["authority"]
    common = env["common"]
    plan_origin = (current["executionHost"] if "controlAddendum" in current["state"]
                   else common.PLAN_SOURCE_HOST)
    V.need(current["executionHost"] == current["c6ValidationReviewHost"] == host
           and current["checkpointSourceHost"] == current["historicalNativeProofHost"] == common.SOURCE_HOST
           and current["planCurrentOrigin"] == plan_origin
           and host not in (common.SOURCE_HOST, common.HISTORICAL_EXECUTION_HOST),
           "The current executor must differ from both the active source and archived executor")
    V.need(current["sourceManifestSHA256"] == pin
           and current["state"]["r15SourceManifestSHA256"] == current["validationSourceManifestSHA256"]
           and current["transportPins"] == {key: pins[key] for key in
           ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256",
            "sourceDatabaseInventorySHA256", "nativeBoundaryFactsSHA256", "coldGateSHA256")},
           "Current native authority source or complete transport proof differs")
    values = {
        "preparationState": bound["currentRaws"]["preparation-state.json"],
        "currentReview": bound["currentRaws"]["native-review.json"],
        "c6Readback": env["common"].unpack(bound["c6"]["readback"]),
    }
    for key, raw in values.items():
        V.need(evidence.raw[evidence.require(refs[key])] == raw, "Current raw authority evidence differs: " + key)
    review = current["result"]["review"]
    V.need(review["data"]["verdict"] == "APPROVE"
           and review["id"] != package.r15_history_evidence.FIX_FIRST_EVENT
           and review["seq"] > env["common"].BASELINE
           and bound["records"]["native-validation.json"]["seq"] > env["common"].BASELINE
           and bound["records"]["native-validation.json"]["seq"] < review["seq"]
           and bound["c6"]["executionHost"] == host
           and current["historicalR14PlanC6ValidationReusedAsCurrent"] is False,
           "The successor must produce fresh C6, VALID and APPROVE in the same execution")
    return bundle, bound


def retained_renewal(package, bound, refs, evidence):
    """Verify the exact qualified same-ID renewal retained in this return."""
    V, env = package.historical.support.base, package.nativeEnv
    descriptor = bound["state"].get("credentialRenewal")
    names = {"credentialRenewalReceipt", "credentialRenewalQualification"}
    V.need(names.intersection(refs) == (names if descriptor is not None else set()),
           "The actual authority and its retained renewal evidence must agree")
    if descriptor is None:
        return None
    item = package.external["credentialRenewal"]
    manifest_sha = item["manifestSHA256"]
    V.need(set(descriptor) == {"receiptSHA256", "qualificationSHA256", "sourceManifestSHA256"}
           and descriptor["sourceManifestSHA256"] == manifest_sha
           == env["manifest"].get("credentialRenewalManifestSHA256"),
           "Renewal source must match the exact native authority and qualified dependency")
    receipt_raw = evidence.raw[evidence.require(refs["credentialRenewalReceipt"])]
    qualification_raw = evidence.raw[evidence.require(refs["credentialRenewalQualification"])]
    V.need(V.sha(receipt_raw) == descriptor["receiptSHA256"]
           and V.sha(qualification_raw) == descriptor["qualificationSHA256"],
           "Actual renewal receipt or qualification bytes differ from native authority")
    verifier = package.renewalEvidence
    qualification = verifier.verify_qualification(
        dict(item["files"], **{"source-manifest.json": item["manifestRaw"]}),
        manifest_sha, verifier.canonical(qualification_raw), env["qualifier"], env["common"].unpack)
    receipt = verifier.canonical(receipt_raw)
    V.need(receipt["qualificationSHA256"] == descriptor["qualificationSHA256"],
           "The same-ID credential renewal must bind this exact hosted qualification")
    _, expiry = verifier.check_receipt(receipt, bound["campaign"]["cold"], manifest_sha)
    return {"descriptor": descriptor, "receiptRaw": receipt_raw, "expiresAtEpoch": expiry,
            "sourceQualification": qualification}


def phase_readback(package, value, bound, pins, *, renewal=None):
    """Replay original or renewed credential proofs against their recorded observation."""
    V, env, H = package.historical.support.base, package.nativeEnv, package.handoff
    guard = value["r15CurrentGuard"]
    proof, cold = bound["campaign"]["restoration"], bound["campaign"]["cold"]
    V.need(guard.get("schema") == "sol-native-handoff-phase-readback-r15"
           and guard.get("executionHost") == bound["authority"]["executionHost"]
           and guard.get("checkpointSourceHost") == guard.get("historicalNativeProofHost") == env["common"].SOURCE_HOST
           and guard.get("sourceStateSHA256") == bound["authority"]["stateSHA256"]
           and guard.get("r15AuthoritySHA256") == V.sha(bound["authorityRaw"])
           and guard.get("contextHashes") == proof["transportPins"]
           and guard.get("coldGateSHA256") == pins["coldGateSHA256"]
           and guard.get("postTask") is True and guard.get("nativeAuthorityCreated") is False
           and guard.get("historicalEvidenceRelabeled") is False,
           "Recorded post-Task boundary belongs to another current authority/host")
    filesystem = guard["filesystem"]
    V.need(filesystem.get("excludedCurrentTaskPaths") == H.POST_EXCLUSIONS
           and filesystem.get("cleanCaseClaimed") is False
           and guard["currentRestoration"].get("proof") == proof
           and guard["currentRestoration"].get("postTaskProtectedCohort") == filesystem
           and guard["currentRestoration"].get("preTaskCleanCaseClaimed") is False,
           "Post-Task proof must preserve the cohort while handing exactly index/two writes to native H3")
    case = guard["case"]
    V.need(case.get("head") == proof["case"]["head"] and case.get("tree") == proof["case"]["tree"]
           and isinstance(case.get("changedPaths"), list)
           and set(case["changedPaths"]) <= {V.UNIT, V.FROZEN_TEST}
           and len(case["changedPaths"]) == len(set(case["changedPaths"]))
           and case.get("untrackedFiles") == 0
           and case.get("indexAuthority") == "actual native Task.IndexPinned and qualified H3",
           "Recorded post-Task case escaped its explicit index/two-path boundary")
    recorded = guard["credential"]; current = recorded["current"]
    remaining = recorded.get("remainingValiditySeconds")
    V.need(type(remaining) in (int, float) and math.isfinite(remaining)
           and recorded.get("requiredValiditySeconds") == 0,
           "Post-operation readback must preserve its recorded time/validity policy")
    continuation = bound["state"].get("continuationWindow")
    if continuation is not None:
        V.need(set(continuation) == {"schema", "authorization", "credentialReceipt", "watcherReceipt"}
               and continuation["schema"] == "sol-continuation-window-state-r15",
               "Exact continuation window evidence bundle required")
        b = env["common"]
        authorization_raw = b.unpack(continuation["authorization"])
        receipt_raw = b.unpack(continuation["credentialReceipt"])
        b.unpack(continuation["watcherReceipt"])
        window = env["continuationWindow"]
        window.check_state(bound["state"], env)
        credential_contract = env["credentials"]
        cold_bundle = b.parsed(b.unpack(bound["campaign"]["bundle"]["cold"]))
        cold_pin = env["dependencyPins"]["credentials"]
        recorded = guard["credential"]
        at = recorded["candidateExpiresAtEpoch"] - remaining
        replay = env["continuationCredential"].verify_current(
            credential_contract, cold_bundle, proof, current, receipt_raw,
            authorization_raw=authorization_raw,
            native_manifest_sha256=package.external["nativeBridge"]["manifestSHA256"],
            cold_manifest_sha256=cold_pin, qualifier=env["qualifier"], now=at, require_valid=False)
        renewal = replay["continuationRenewal"]
        recorded_renewal = recorded.get("continuationRenewal")
        V.need(replay.get("candidateExpiresAtEpoch") == recorded["candidateExpiresAtEpoch"]
               and replay.get("current", {}).get("executionHost") == guard["executionHost"]
               and renewal.get("schema") == "sol-continuation-credential-renewal-r15"
               and renewal.get("sourceManifestSHA256") == package.external["nativeBridge"]["manifestSHA256"]
               and renewal.get("originalColdGateSHA256") == pins["coldGateSHA256"]
               and renewal.get("receiptSHA256") == V.sha(receipt_raw)
               and renewal.get("authorizationSHA256") == V.sha(authorization_raw)
               and replay["candidateExpiresAtEpoch"] >= 1796439540
               and abs(replay["remainingValiditySeconds"] - remaining) <= 0.000001
               and recorded_renewal == renewal,
               "Continuation credential replay, host, or bounded expiry differs")
        left, right = dict(recorded), dict(replay)
        V.need(abs(left.pop("remainingValiditySeconds") - right.pop("remainingValiditySeconds")) <= 0.000001
               and left == right, "Recorded current credential/custody proof differs from continuation replay")
        V.need(guard["runtime"] == {"process": current["process"], "nativeBinary": current["nativeBinary"],
                                   "executionHost": current["executionHost"], "custody": current["custody"]},
               "Recorded process/runtime/custody changed after continuation credential check")
        stage = bound["state"]["c6EvidenceDelivery"]
        expected_files = stage["manifest"]["files"] + [stage["manifestFile"]] + bound["state"]["c6ReadableEvidence"]["files"]
        V.need(guard["currentC6Files"] == {"schema": "sol-native-handoff-current-c6-files-r15",
               "members": 9, "readbackSHA256": bound["state"]["c6ReadbackSHA256"],
               "files": expected_files, "c6Reexecuted": False},
               "Recorded physical current C6 roster differs")
        return {"credentialReadbackSHA256": V.sha(H.encoded(current)),
                "continuationCredentialSHA256": V.sha(receipt_raw), "custody": current["custody"],
                "executionHost": guard["executionHost"], "postTaskProtectedCohort": filesystem,
                "actualNativeIndexAndH3StillRequired": True, "newObservationPerformed": False}
    descriptor = bound["state"].get("credentialRenewal")
    V.need((renewal is None) == (descriptor is None), "Exact retained renewal evidence required for this readback")
    credential_contract = env["credentials"]
    cold_bundle = env["common"].parsed(env["common"].unpack(bound["campaign"]["bundle"]["cold"]))
    cold_pin = env["dependencyPins"]["credentials"]
    if renewal is None:
        at = cold["candidateExpiresAtEpoch"] - remaining
        replay = credential_contract.verify_current(cold_bundle, proof, current, now=at, require_valid=False,
            source_manifest_sha=cold_pin, qualifier=env["qualifier"])
    else:
        V.need(renewal["descriptor"] == descriptor
               and recorded.get("candidateExpiresAtEpoch") == renewal["expiresAtEpoch"],
               "Recorded renewal expiry or native authority differs")
        at = renewal["expiresAtEpoch"] - remaining
        replay = package.renewalEvidence.verify_current(credential_contract, cold_bundle, proof, current,
            renewal["receiptRaw"], receipt_sha256=descriptor["receiptSHA256"],
            renewal_manifest_sha256=descriptor["sourceManifestSHA256"], cold_manifest_sha256=cold_pin,
            now=at, require_valid=False, qualifier=env["qualifier"])
    left, right = dict(recorded), dict(replay)
    V.need(abs(left.pop("remainingValiditySeconds") - right.pop("remainingValiditySeconds")) <= 0.000001
           and left == right, "Recorded current credential/custody proof differs from the real pure checker")
    V.need(guard["runtime"] == {"process": current["process"], "nativeBinary": current["nativeBinary"],
                               "executionHost": current["executionHost"], "custody": current["custody"]},
           "Recorded process/runtime/custody changed after the credential check")
    stage = bound["state"]["c6EvidenceDelivery"]
    expected_files = stage["manifest"]["files"] + [stage["manifestFile"]] + bound["state"]["c6ReadableEvidence"]["files"]
    V.need(guard["currentC6Files"] == {"schema": "sol-native-handoff-current-c6-files-r15",
           "members": 9, "readbackSHA256": bound["state"]["c6ReadbackSHA256"],
           "files": expected_files, "c6Reexecuted": False}, "Recorded physical current C6 roster differs")
    return {"credentialReadbackSHA256": V.sha(H.encoded(current)),
            "custody": current["custody"], "executionHost": guard["executionHost"],
            "postTaskProtectedCohort": filesystem, "actualNativeIndexAndH3StillRequired": True,
            "newObservationPerformed": False}


def check(package, links, evidence, observation, completion, host, pins, policies, operators):
    S, F = package.historical.support, package.historical.frozen
    V, retained = S.base, package.historical.authority
    refs = links["r15"]
    bundle, bound = checked_bundle(package, links, evidence, host, pins)
    manifest = package.external["nativeBridge"]["manifestSHA256"]
    operator = package.handoffBridge["operatorSHA256"]
    V.need(policies["nativeBridge"]["manifest"] == manifest
           and operator == V.sha(package.external["nativeBridge"]["files"]["handoff_bridge_r15.py"]),
           "Current Handoff composition source differs from its actual qualification")
    ctx = package.handoff.context_for_bundle(bundle, package.nativeEnv, manifest)
    owner_id = evidence.require(refs["ownerPreparation"])
    owner = evidence.json(owner_id)
    owner_raw = evidence.raw[owner_id]
    V.need(owner.get("r15Authority") == bundle, "Owner replaced the reconstructed R15 authority")
    package.handoffPrep.validate_owner(owner, ctx, package.handoffModules, package.handoffFiles, manifest, operator)
    summary = package.handoff.validate(bundle, package.nativeEnv, manifest)
    expected = package.handoffPrep.provenance(ctx, package.handoffModules, package.handoffFiles,
                                             manifest, operator, bundle)
    V.need(owner["expectedSequence"] > bound["authority"]["parentTerminalSequence"],
           "The actual presentation/owner boundary must follow the new review")
    bundle_sha, authority_sha = V.sha(package.handoff.encoded(bundle)), V.sha(bound["authorityRaw"])
    V.need(summary["bundleSHA256"] == bundle_sha and summary["authoritySHA256"] == authority_sha,
           "Current source summary and raw export differ")
    state = dict(bound["state"], validationRecordID=bound["authority"]["bindings"]["validationRecordID"])
    renewal = retained_renewal(package, bound, refs, evidence)
    readbacks = {}
    for name in ("firstDispatch", "heldObservation"):
        item = evidence.json(refs[name])
        owner_reference = package.handoff.check_owner_preparation_reference(item, owner_raw)
        V.need(item.get("r15AuthorityBundleSHA256") == bundle_sha
               and item.get("r15AuthoritySHA256") == authority_sha,
               "Current dispatch/H3 binds another authority")
        if isinstance(item.get("report"), dict):
            V.need(item["report"].get("r15AuthorityBundleSHA256") == bundle_sha
                   and item["report"].get("r15AuthoritySHA256") == authority_sha
                   and item["report"].get("r15CurrentGuard") == item["r15CurrentGuard"],
                   "Current report differs from its enclosing operation")
        readbacks[name] = phase_readback(package, item, bound, pins, renewal=renewal)
        if owner_reference is not None:
            readbacks[name]["handoffPreparationReference"] = owner_reference
    dispatch_raw = evidence.raw[evidence.require(refs["firstDispatch"])]
    held_raw = evidence.raw[evidence.require(refs["heldObservation"])]
    dispatch = package.handoffSource.checked_dispatch(package.handoffModules, package.handoffFiles,
                  dispatch_raw, V.sha(dispatch_raw), state, host)
    held = package.handoffSource.checked_held(package.handoffModules, package.handoffFiles,
                                              held_raw, state, host)
    package.handoffSource.checked_held_dispatch(held, state, dispatch)
    native = native_authority(package, links, evidence, observation, completion, host, operator, bound["state"],
                              mac_mode=isinstance(host, dict) and host.get("kind") == "mac-local")

    def owner_sources(support, actual_links, actual_evidence, actual_owner):
        V.need(actual_owner == owner and actual_evidence.raw[actual_evidence.require(refs["preparationState"])] ==
               bound["currentRaws"]["preparation-state.json"], "Current owner/state changed during offline validation")
        return bound["state"]

    def provenance(unused_V, value, actual_host, actual_pins, actual_manifest, actual_operator, *, executed, schema):
        V.need(actual_host == host and actual_pins == pins and actual_manifest == manifest
               and actual_operator == operator, "Current provenance arguments differ")
        package.handoffPrep.check_provenance(value, expected, executed)

    source = F.function_text(package.historical.sourceBuffers["r13_authority_evidence.py"], "handoff")
    historical_held = 'links["r13"]["heldObservation"]'
    V.need(source.count(historical_held) == 2, "Both historical held observation references are required")
    source = source.replace(historical_held, 'links["r15"]["heldObservation"]', 2)
    for before, after in (
        ('refs = links["v11"]', 'refs = links["r15"]'),
        ('value.get("r13Provenance")', 'value.get("r15Provenance")'),
        ('proof.get("qualifiedManifests")', 'proof.get("historicalQualifiedManifests")'),
        ('"sourceHost": V11_HOST', '"historicalV11SourceHost": V11_HOST, "checkpointSourceHost": _checkpoint_host'),
    ):
        source = unique(V, source, before, after)
    namespace = dict(vars(retained), owner_sources=owner_sources, provenance=provenance,
        SOURCE_STATE_SHA=bound["authority"]["stateSHA256"],
        HANDOFF_MANIFESTS=expected["historicalQualifiedManifests"], _checkpoint_host=package.nativeEnv["common"].SOURCE_HOST)
    exec(compile(source, "<r15-current-handoff-native-equality>", "exec"), namespace)
    held_links = namespace["handoff"](S, links, evidence, observation, completion, host, pins,
                                     policies["nativeBridge"], operator)
    return {"nativeAuthority": native, "handoff": held_links, "qualifiedRound": summary,
            "currentReadbacks": readbacks, "authorityBundleSHA256": bundle_sha,
            "currentReviewSHA256": evidence.hash(refs["currentReview"]),
            "currentC6ReadbackSHA256": evidence.hash(refs["c6Readback"]),
            "planCurrentOrigin": bound["authority"]["planCurrentOrigin"],
            "c6ValidationReviewHost": bound["authority"]["c6ValidationReviewHost"],
            **package.nativeEnv["common"].checkpoint_lineage(bound["authority"]),
            "closedExecutorRound": bound["authority"]["closedExecutorRound"],
            **({"credentialRenewal": dict(renewal["descriptor"],
                                          sourceQualification=renewal["sourceQualification"])}
               if renewal is not None else {}),
            "historicalFixFirstRetainedSeparately": True,
            "historicalR14PlanC6ValidationReusedAsCurrent": False,
            "c4Disposition": "OPEN/P2; no disposition created by this adapter",
            "nativeQualificationCreated": False}, bound, owner, expected


def native_authority(package, links, evidence, observation, completion, host, operator, state, *, mac_mode=False):
    S, F = package.historical.support, package.historical.frozen
    V = S.base
    source = F.function_text(S.raw["validate_final_return_v11.py"], "check_v11_authority")
    for before, after in (
        ("refs = links['v11']", "refs = links['r15']"),
        ("'sol-delegated-owner-v11-prepared-v1'", "'sol-delegated-owner-r15-prepared-v1'"),
        ("owner.get('scriptSHA256') == OWNER_REPLY_SOURCE_SHA", "owner.get('scriptSHA256') == _current_operator"),
        ("dispatch.get('operatorSourceSHA256') == FIRST_TASK_SOURCE_SHA", "dispatch.get('operatorSourceSHA256') == _current_operator"),
        ("state.get('workCardID') == 'sol-native-scope-recovery-v11'", "state.get('workCardID') == _current_state['workCardID']"),
        ("state.get('methodVersion') == 'sol-recovery-20261202-v11'", "state.get('methodVersion') == _current_state['methodVersion']"),
        ("d.get('methodVersion') == pd['methodVersion'] == 'owner-execution-sol-native-scope-v1'",
         "d.get('methodVersion') == pd['methodVersion'] == _current_state['methodVersion']"),
    ):
        source = unique(V, source, before, after)
    if mac_mode:
        source = unique(V, source,
            "         and all(state.get(k) == host[v] for k, v in (('hostRun', 'runID'), ('hostJob', 'jobID'), ('hostAttempt', 'attempt'))),",
            "         and state.get('executionHost') == host,")
        source = unique(V, source,
            "         and state.get('runtimeRevision') == RUNTIME and state.get('workCardID') == 'sol-native-scope-recovery-v11'",
            "         and state.get('runtimeRevision') == host['runtimeCommit'] and state.get('workCardID') == 'sol-native-scope-recovery-v11'")
    namespace = dict(vars(V), _current_operator=operator, _current_state=state)
    exec(compile(source, "<r15-current-owner-task-authority>", "exec"), namespace)
    return namespace["check_v11_authority"](links, evidence, observation, completion, host)
