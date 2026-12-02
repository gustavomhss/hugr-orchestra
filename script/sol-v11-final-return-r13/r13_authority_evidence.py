"""Offline links from real r13 handoff/H3 facts to the unchanged completion projection."""
import base64
import json

SOURCE_STATE_SHA = "808f40a7993ee827f467626861e45ce38fef82c397265820c5efd68b76bf3f92"
V11_HOST = {"runID": 46870857460, "jobID": 143434617692, "attempt": 2}
DELTA_HOST = {"runID": 46811122274, "jobID": 143221740085, "attempt": 1}
HANDOFF_DEPENDENCIES = {
    "qualified/admit-native-phase-v11.py": "af204178b1269910a8395c7b9e5308f0439ebbac9ea38f24187de3db630c2f4d",
    "qualified/verify-native-handoff-v11.py": "9b90a1ba3855cc830aa5613e7e0633e732d5c90df4e93691b867adc2dd593ac9",
    "qualified/generate_native_finish_v11.py": "ffacc53fe415e4320a91205653207190b05ad8d44227d2ca90492783834d4faf",
    "qualified/native_v11_common.py": "ae8ce5db4d3ecef312cc4ea3e10897aa71c608d09027289380784988a328ab68",
    "qualified/v11_plan_support.py": "6124bf13f20c2adabfa28730272066c70c7dba8d4b567cb4c4c3b14f272de03a",
    "qualified/runtime_delta_v10.py": "28dee740d413800e30cb7d0c4a59252e47195a906c2c596528b9f660c34752f5",
    "qualified/qualified_adapt_delta.py": "7d94f9eb1ffa20768c39b6a211c67333bd86b7cea7138e9fb41c028bda5abb8b",
    "qualified/runtime_authority_v5.py": "0dcb674ea7c3af2b54660f5c003be327a0462f9fa9e7b17884e69309cfb36716",
    "qualified/readable_evidence_v5b.py": "1e124190a6b27247fca87b28946125b0f5541511859e7cd41e50de6e5f085faa",
    "qualified/historical_evidence_v9.py": "3c0c1b3febcd4f72b6c9dd33388368d38420e2e4ddb3766f309830ceae8358ae",
    "qualified/c6_evidence_v5.py": "e9b1aeb0e4b6bb471c94d4ba5eec17dfaa8ab7c29b6e1556600acc8a8a4e52e3",
    "qualified/c6_readable_v11.py": "f04b565ff73a6ae36dd7bdd07fd9ff879a20ff653d6f896d5d8e73fdb85cac47",
    "qualified/execution_support_v11.py": "8a99e86f0681700352b4204a1796a23899ac3a4f0729cfcd5a85ad7b312d6a4f",
    "qualified/execution_remote_v11.py": "e34bfbcd09ea92bb564f102baa5bbd195e3f9afd8d185fbd4e128fe71954a19f",
    "qualified/owner_reply_v11.py": "27eab9b2db9d37edcd481ad288443baf414f0d4b28044f2cf47ecac67e055c87",
    "qualified/first_task_v11.py": "5f999cee14db3d45fd67d68867068a5a1f6e67e5635b0198687e55332c349753",
    "qualified/v11_post_support.py": "07ed696d8610215ed5bbe8e9e0848025d6135b000d3ac862e9b55ed4aae899ba",
    "qualified/held_candidate_v11.py": "0575832661834ca37c497c897f76f41e0f59933b129fbe1f0807f5d7406bffc2",
    "qualified/native_recovery_contract_r13.py": "1926983315adc13ab57f560c82601070de4b440d935a2a3d2c2d43b0e19983f3",
    "qualified/plan-manifest.json": "a01a188427629cff3599b773d08123b5a412f18cb31de0c8f1cea469b0ee5c71",
    "qualified/execution-manifest.json": "9e830fa73d45435d9e5ae9d3b1df985af0cbe0a7ba3daceb7b1c2cfc2756bb5c",
    "qualified/post-hold-manifest.json": "c2444b12922a425638cd49619f44b06eb56cb4287f3294a855716f85442644b3",
    "qualified/continuation_r11.py": "f1e10a8007f87a0f1dae82509e00720fa113eaa45e8b46c9e0e45db6ed1e7ee6",
    "qualified/permissions_v11.py": "9e7d59ec237c846bd76237ea48690f9804af63e6dd0e44a55645dad7698667cd"
}
HANDOFF_MANIFESTS = {
    "plan": "a01a188427629cff3599b773d08123b5a412f18cb31de0c8f1cea469b0ee5c71",
    "execution": "9e830fa73d45435d9e5ae9d3b1df985af0cbe0a7ba3daceb7b1c2cfc2756bb5c",
    "postHold": "c2444b12922a425638cd49619f44b06eb56cb4287f3294a855716f85442644b3",
    "cold": "c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523",
    "nativeRecovery": "a0bb18a05e7b6b2dc9c0e2b8cb276764099a71b875c5c302444b72b9a8f92f53",
}
OWNER_SOURCE_FILES = (
    "preparation-state.json", "native-plan.json", "native-context.json", "native-validation.json",
    "native-review.json", "native-presentation.json", "presentation-input.json",
    "presentation-handoff-readback.json", "presentation-rendered.txt", "execution-intent.txt",
    "work-card.txt", "active-review.json", "frozen-test.ts",
)


def provenance(V, value, host, pins, manifest_sha, operator_sha, *, executed, schema):
    V.need(isinstance(value, dict) and value.get("schema") == schema
           and value.get("executionHost") == host and value.get("v11SourceHost") == V11_HOST
           and value.get("runtimeDeltaSourceHost") == DELTA_HOST and value.get("sourceStateSHA256") == SOURCE_STATE_SHA
           and value.get("historicalEvidenceRelabeled") is False,
           "R13 evidence relabeled a source host/state or lost its actual executor")
    V.need(all(value.get(key) == pins[key] for key in
               ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256", "coldGateSHA256"))
           and value.get("adapterManifestSHA256") == manifest_sha
           and value.get("operatorSourceSHA256") == operator_sha,
           "R13 evidence uses another transport/COLD chain or operator source")
    if executed:
        V.need(V.digest(value.get("operationSourceSHA256")), "Executed operation source digest is absent")
    else:
        V.need("operationSourceSHA256" not in value, "Data-only preparation claims an executed operation")


def owner_sources(support, links, evidence, owner):
    V = support.base
    encoded = owner.get("sourceFilesB64")
    V.need(isinstance(encoded, dict) and set(encoded) == set(OWNER_SOURCE_FILES)
           and set(owner.get("sourcePins", {})) == set(OWNER_SOURCE_FILES),
           "Preserve all thirteen exact owner preparation sources")
    raws = {}
    for name in OWNER_SOURCE_FILES:
        raw = base64.b64decode(encoded[name], validate=True)
        V.need(V.sha(raw) == owner["sourcePins"][name], "Owner retained source bytes changed: " + name)
        raws[name] = raw
    source = evidence.raw[evidence.require(links["v11"]["preparationState"])]
    V.need(raws["preparation-state.json"] == source and V.sha(source) == SOURCE_STATE_SHA,
           "The original source V11 state was replaced")
    state = support.recovery.check_source_state(
        raws["preparation-state.json"], raws["work-card.txt"], raws["execution-intent.txt"], raws["frozen-test.ts"])
    V.need(state == owner["state"], "Owner source state object differs")
    scope = base64.b64decode(owner["ownerScopeB64"], validate=True)
    V.need(V.sha(scope) == V.OWNER_SHA, "Retained actual owner delegation scope changed")
    for name in ("native-plan.json", "native-context.json", "native-validation.json",
                 "native-review.json", "native-presentation.json"):
        V.need(V.parse(raws[name]) == owner["records"][name], "Owner native record differs from its source bytes: " + name)
    V.need(V.parse(raws["presentation-input.json"]) == owner["input"]
           and V.parse(raws["presentation-handoff-readback.json"]) == owner["handoff"]
           and raws["presentation-rendered.txt"].decode() == owner["rendered"],
           "Retained native presentation, handoff or rendered bytes differ")
    V.need(owner.get("helperManifestSHA256") == HANDOFF_MANIFESTS["plan"]
           and owner.get("helperPins") == HANDOFF_DEPENDENCIES,
           "Owner preparation replaced a qualified historical helper")
    return state


def handoff(support, links, evidence, observation, completion, host, pins, policy, operator_sha):
    V = support.base
    refs = links["v11"]
    owner, dispatch = evidence.json(refs["ownerPreparation"]), evidence.json(refs["firstDispatch"])
    held = evidence.json(links["r13"]["heldObservation"])
    state = owner_sources(support, links, evidence, owner)
    for value, executed in ((owner, False), (dispatch, True), (held, True)):
        proof = value.get("r13Provenance")
        provenance(V, proof, host, pins, policy["manifest"], operator_sha,
                   executed=executed, schema="sol-v11-handoff-r13-provenance")
        V.need(proof.get("qualifiedDependencies") == HANDOFF_DEPENDENCIES
               and proof.get("qualifiedManifests") == HANDOFF_MANIFESTS,
               "Handoff qualified dependencies lost their historical attribution")
    native_links = dispatch.get("r13NativeLinkReadback", {})
    toolbase = native_links.get("armToolBase", {})
    V.need(native_links.get("schema") == "sol-v11-first-dispatch-native-links-r13"
           and native_links.get("evidenceCount") == 8 and native_links.get("taskCallEventID") == dispatch["taskCallEventID"]
           and native_links.get("nativeEventsChanged") is False and native_links.get("nativeAuthorityCreated") is False
           and toolbase.get("sessionID") == V.SESSION
           and all(V.text(toolbase.get(key)) for key in ("assistantMessageID", "callID")),
           "Actual first arm-to-Task native message linkage is absent")
    host4 = {key: host[key] for key in ("runID", "jobID", "attempt")}
    host4["runtimeRevision"] = V.RUNTIME
    V.need(held.get("schema") == "sol-held-candidate-observation-v1" and all(held.get("host", {}).get(key) == value for key, value in host4.items())
           and held["host"].get("jobFileMatched") is True
           and held.get("executionHost") == host and held.get("operatorSourceSHA256") == operator_sha
           and held.get("sessionID") == V.SESSION and held.get("projectID") == V.PROJECT
           and held.get("caseHead") == V.BASE and held.get("caseTree") == V.TASK_PARAMETERS["SOL_PLAN_TREE"],
           "First HOLD observation does not belong to the current executor and case")
    for key in ("planRevisionID", "contextRecordID", "contextHash", "workCardID", "workCardHash"):
        V.need(held.get(key) == state[key], "First HOLD differs from the preserved V11 state: " + key)
    V.need(held.get("validationRecordID") == owner["validationRecordID"]
           and held.get("executionSessionID") == completion["executionSessionID"]
           and held.get("taskID") == completion["taskID"] and held.get("firstHoldVerified") is True
           and held.get("noPriorCodeReview") is True and held.get("noPriorHostedC") is True,
           "Actual first HOLD must precede C and code review for the same Task")
    immutable = observation["immutableNativeRecords"]
    for name in ("plan", "context", "validation", "planReview", "authorization", "reservation",
                 "taskCall", "taskOutcome", "indexPinned", "hold", "workflowBound", "taskBound"):
        V.need(V.event_value(held[name]) == V.event_value(immutable[name]), "H3 native fact changed before completion: " + name)
    V.need(held["originalReply"] == immutable["originalReply"], "Original held worker reply changed")
    pin = held["indexPinned"]
    V.need(pin.get("type") == "maestro.task.workflow_index_pinned.1"
           and pin.get("aggregateID") == held["executionSessionID"]
           and V.digest(pin.get("data", {}).get("indexSHA256"))
           and held["index"].get("sha256") == pin["data"]["indexSHA256"]
           and pin["data"].get("token") == V.TOKEN,
           "H3 Git index lacks its actual native IndexPinned event")
    artifact = held["artifact"]; target = held["hold"]["data"]["target"]
    V.need(artifact.get("headSHA") == artifact.get("tree") == artifact.get("resultTree") == target["resultTree"]
           and artifact.get("worktree") == V.CASE_DIRECTORY and artifact.get("baseSHA") == V.BASE
           and artifact.get("changedPaths") == [V.UNIT, V.FROZEN_TEST]
           and V.digest(artifact.get("diffSHA256")) and artifact.get("sha256") == artifact["diffSHA256"]
           and target.get("hostedProofRequired") is True,
           "First held overlay is not the unchanged two-path candidate")
    at = held.get("observation", {})
    V.need(at.get("readOnly") is True and at.get("nativeAdmissionStillRequired") is True
           and at.get("pendingInputs") == 0 and at.get("parentHead", -1) >= dispatch["parentHead"]
           and observation["parentHead"] >= at["parentHead"],
           "Held capture attribution or chronology differs")
    return {"ownerPreparationSHA256": evidence.hash(refs["ownerPreparation"]),
            "firstDispatchSHA256": evidence.hash(refs["firstDispatch"]),
            "heldObservationSHA256": evidence.hash(links["r13"]["heldObservation"]),
            "sourceStateSHA256": SOURCE_STATE_SHA, "sourceHost": V11_HOST,
            "executionHost": host, "handoffSourceSHA256": operator_sha,
            "indexPinnedEventID": pin["id"], "nativeAuthorityCreated": False}
