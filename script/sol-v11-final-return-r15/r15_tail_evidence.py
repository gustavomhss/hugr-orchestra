"""Offline TailR15 and actual candidate C2 gate binding; no live probe or signing."""
import json
import re

COLD_MANIFEST = "c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523"
POST_MANIFEST = "c2444b12922a425638cd49619f44b06eb56cb4287f3294a855716f85442644b3"
CUSTODY_SHA = "43189047799fe57c744a6eeb5cdc0d43a535e0807128f5f71215d07fc7675c0f"


def historical_dependencies(package):
    V = package.historical.support.base
    files = package.external["historicalTail"]["files"]
    raw = files["qualified/post-hold-manifest.json"]
    V.need(V.sha(raw) == POST_MANIFEST, "Retained post-hold source manifest differs")
    rows = json.loads(raw)["files"]
    expected = {"qualified/" + row["file"]: row for row in rows}
    V.need(len(expected) == len(rows) == 41, "Retained post-hold member roster differs")
    expected["qualified/post-hold-manifest.json"] = {"bytes": len(raw), "sha256": POST_MANIFEST}
    custody = files["qualified/with-hosted-custody.sh"]
    V.need(V.sha(custody) == CUSTODY_SHA, "Retained custody helper differs")
    expected["qualified/with-hosted-custody.sh"] = {"bytes": len(custody), "sha256": CUSTODY_SHA}
    V.need(set(expected) == {name for name in files if name.startswith("qualified/")},
           "Retained Tail qualified member roster differs")
    for name, row in expected.items():
        V.need(len(files[name]) == row["bytes"] and V.sha(files[name]) == row["sha256"],
               "Retained Tail dependency bytes differ: " + name)
    return {name: row["sha256"] for name, row in expected.items()}


def check(package, links, evidence, observation, completion, host, pins,
          tail_policy, tail_operator, handoff_policy, handoff_operator, handoff_provenance, state):
    S, F = package.historical.support, package.historical.frozen
    V, tc = S.base, package.tailC2
    refs = links["r15"]
    tail, h = package.external["tail"], package.external["nativeBridge"]
    V.need(tail_policy["manifest"] == tail["manifestSHA256"]
           and tail_operator == V.sha(tail["files"]["tail_r15.py"])
           and handoff_policy["manifest"] == h["manifestSHA256"]
           and handoff_operator == V.sha(h["files"]["handoff_bridge_r15.py"]),
           "Current qualified Tail or Handoff operator differs")
    dependencies = tail["manifest"]["externalDependencies"]
    expected_dependencies = {
        "historicalTailManifestSHA256": package.external["historicalTail"]["manifestSHA256"],
        "c2SourceManifestSHA256": package.external["c2"]["manifestSHA256"],
        "nativeSourceManifestSHA256": handoff_policy["manifest"],
        "getterSourceManifestSHA256": package.external["getterC2"]["manifestSHA256"],
    }
    if "controlAddendum" in package.external:
        expected_dependencies["controlSourceManifestSHA256"] = package.external["controlAddendum"]["manifestSHA256"]
    V.need(dependencies == expected_dependencies, "Tail qualified dependency graph differs")
    historical = historical_dependencies(package)
    expected = dict(handoff_provenance,
        schema="sol-native-tail-provenance-r15", adapterManifestSHA256=tail_policy["manifest"],
        operatorSourceSHA256=tail_operator, qualifiedDependencies=historical,
        handoffManifestSHA256=handoff_policy["manifest"],
        handoffOperatorSourceSHA256=handoff_operator,
        firstDispatchSHA256=evidence.hash(refs["firstDispatch"]),
        heldObservationSHA256=evidence.hash(refs["heldObservation"]),
        historicalTailManifestSHA256=package.external["historicalTail"]["manifestSHA256"],
        c2SourceManifestSHA256=tc.C2_MANIFEST_SHA256,
        c2QualificationSHA256=tc.C2_QUALIFICATION_SHA256,
        c4Disposition="OPEN/P2; no disposition created by this adapter")
    proof = evidence.json(refs["tailProvenance"])
    # Execute the exact already-qualified, pure historical provenance predicate.
    original = package.external["historicalTail"]["files"]["tail_prepare_r13.py"]
    source = F.function_text(original, "check_provenance")
    namespace = {"need": V.need, "re": re}
    exec(compile(source, "<retained-pure-tail-provenance-check>", "exec"), namespace)
    namespace["check_provenance"](proof, expected, executed=True)
    output_hashes = {
        "completionObservationSHA256": evidence.hash(links["completion"]),
        "completionRecordSHA256": evidence.hash(links["completionRecord"]),
        "firstDispatchSHA256": evidence.hash(refs["firstDispatch"]),
        "heldObservationSHA256": evidence.hash(refs["heldObservation"]),
    }
    V.need(proof.get("phase") == "continuation-observe"
           and all(proof.get(key) == value for key, value in output_hashes.items()),
           "Current Tail sidecar does not bind the exact observed same-Task completion")
    V.need("r13Provenance" not in completion and "r13Provenance" not in observation,
           "Tail provenance must remain outside the unchanged native completion payload")
    for name, digest in (("task_continuation_v11.py", V.CONTINUATION_SOURCE_SHA),
                         ("observe-task-continuation-v11.py", V.COMPLETION_OBSERVER_SHA)):
        found = [path for path, pin in historical.items() if path.split("/")[-1] == name and pin == digest]
        V.need(len(found) == 1, "Exact separately qualified completion source is absent: " + name)
    composition = operation_composition(package, links, evidence, proof, completion)
    qualification_raw = evidence.raw[evidence.require(refs["c2SourceQualification"])]
    qualified = tc.qualified(package.external["c2"], package.c2Support, package.c2Gate, qualification_raw)
    sidecar = evidence.json(refs["c2Publication"])
    publication = evidence.json(links["candidate"]["publication"])
    original_held_raw = evidence.raw[evidence.require(refs["heldObservation"])]
    addition = "controlAddendum" in state
    V.need(("controlAddendum" in refs) == addition and (package.tailPackage.get("control") is not None) == addition,
           "Native control authority, qualified source and indexed evidence must agree")
    getter_source = package.tailPackage["getter"]
    c2_source = package.tailPackage["c2Package"]
    control_source = package.tailPackage.get("control")
    checked = None
    if addition:
        control_refs = refs["controlAddendum"]
        V.need(isinstance(control_refs, dict) and set(control_refs) == {"nativeProof", "qualification", "publication", "baseline", "publicInstall"},
               "Actual indexed native proof, baseline, public install, qualification and publication are required")
        native_raw = evidence.raw[evidence.require(control_refs["nativeProof"])]
        V.need(native_raw == control_source["context"]["getter"].unasset(state["controlAddendum"]),
               "Indexed native control proof differs from accepted state")
        control_qualification_raw = evidence.raw[evidence.require(control_refs["qualification"])]
        getter_qualification_raw = evidence.raw[evidence.require(refs["getterQualification"])]
        getter_qualified = getter_source["adapter"].qualified(state, getter_qualification_raw,
                                                               getter_source["context"], getter_source["entry"])
        resolver = package.control_addendum_evidence.indexed_baseline(V, evidence, control_refs["baseline"])
        public_resolver = package.control_addendum_evidence.indexed_public_install(V, evidence, control_refs["publicInstall"])
        checked = getter_source["adapter"].qualified_control(state, control_qualification_raw, control_source,
            package.handoffBridge, getter_qualified, read_baseline=resolver, read_public_install=public_resolver)
        V.need(checked["nativeProof"].get("publicInstallSHA256") == evidence.hash(control_refs["publicInstall"]),
               "Native public install proof differs from indexed evidence")
        c2_source, getter_source, control_source = getter_source["adapter"].bind_control_contexts(
            control_source, getter_source, c2_source, checked)
    replay = tc.check_publication(sidecar, publication, original_held_raw, qualification_raw,
                                   c2_source["support"], c2_source["gate"])
    attestation_raw = tc.unasset(replay["evidence"]["attestation"], c2_source["support"])
    V.need(attestation_raw == evidence.raw[evidence.require(links["candidate"]["attestation"])],
           "Supplemental C2 gates used another attested candidate")
    V.need(replay["envelopeSHA256"] == completion["cEnvelopeSHA256"],
           "Supplemental C2 gates do not bind the envelope consumed by native completion")
    getter = check_getter_publication(package, refs, evidence, state, publication, original_held_raw,
                                      sidecar, completion["cEnvelopeSHA256"], getter_source=getter_source)
    control = None
    if addition:
        control = package.control_addendum_evidence.check(package, links, evidence, publication, original_held_raw,
            sidecar, evidence.json(refs["getterAddendumPublication"]), completion["cEnvelopeSHA256"], control_source)
        V.need(control["sourceQualification"] == checked["sourceQualification"], "Native control qualification differs")
        for gate in evidence.json(control_refs["publication"])["gates"]:
            getter_source["adapter"].match_control_boundary(gate["coercionProof"], checked["nativeProof"])
        control["nativeProof"] = checked["nativeProof"]
    return {"sourceManifestSHA256": tail_policy["manifest"], "operatorSourceSHA256": tail_operator,
            "operationSourceSHA256": proof["operationSourceSHA256"], **output_hashes,
            "historicalTailManifestSHA256": package.external["historicalTail"]["manifestSHA256"],
            "c2": {"sourceQualification": qualified, "qualificationReadbackSHA256": V.sha(qualification_raw),
                   "actualPublicationEvidenceSHA256": evidence.hash(refs["c2Publication"]),
                   "candidateReceiptSHA256": replay["evidence"]["candidateReceipt"]["sha256"],
                   "beforeSigningHeldSHA256": replay["evidence"]["beforeSigningHeld"]["sha256"],
                   "beforePublicationHeldSHA256": replay["evidence"]["beforePublicationHeld"]["sha256"],
                   "payloadDigest": replay["payloadDigest"], "envelopeSHA256": replay["envelopeSHA256"],
                   "actualPredicatesReplayed": 2, "liveProbeExecutedByThisGuard": False},
            **({"getterC2": getter} if getter is not None else {}),
            **({"controlAddendum": control} if control is not None else {}),
            "sourceComposition": composition,
            "completionProjectionChanged": False, "nativeAuthorityCreated": False,
            "c4ResolvedByThisAdapter": False}


def check_getter_publication(package, refs, evidence, state, publication, held_raw, first_sidecar, completion_sha,
                             *, getter_source=None):
    V = package.historical.support.base
    names = {"getterQualification", "getterAddendumPublication"}
    required = "additiveC2" in state
    V.need(names.intersection(refs) == (names if required else set()),
           "The approved work card and retained TypeError candidate evidence must agree")
    if not required:
        return None
    getter = package.tailPackage["getter"] if getter_source is None else getter_source
    adapter, context, entry = getter["adapter"], getter["context"], getter["entry"]
    qualification_raw = evidence.raw[evidence.require(refs["getterQualification"])]
    qualified = adapter.qualified(state, qualification_raw, context, entry)
    receipt = adapter.check_publication(evidence.json(refs["getterAddendumPublication"]), publication,
        held_raw, qualification_raw, first_sidecar, context, entry, package.tailC2)
    V.need(receipt["envelopeSHA256"] == completion_sha,
           "The additive gates must bind the same signed C consumed by the original Task")
    return {"sourceQualification": qualified, "qualificationSHA256": V.sha(qualification_raw),
            "publicationEvidenceSHA256": evidence.hash(refs["getterAddendumPublication"]),
            "candidateReceiptSHA256": receipt["candidateReceipt"]["sha256"],
            "payloadDigest": receipt["payloadDigest"], "envelopeSHA256": receipt["envelopeSHA256"],
            "actualPredicatesReplayed": 2, "liveProbeExecutedByThisGuard": False}


def check_owner_reference(package, operation, refs, evidence, authority_bundle):
    """Resolve a compact Tail result with the ledger copy of the actual owner preparation."""
    if "ownerPreparationReference" not in operation:
        return None
    V = package.historical.support.base
    identity = evidence.require(refs["ownerPreparation"])
    resolver = package.tailPackage["ownerReference"]
    reference = resolver.checked(operation["ownerPreparationReference"])
    V.need(reference["sha256"] == evidence.hash(identity),
           "Compact Tail owner reference differs from the retained evidence ID")
    _, owner = resolver.resolved(reference, evidence.raw[identity])
    V.need(owner["r15Authority"] == authority_bundle,
           "Compact Tail owner preparation binds another authority")
    return reference


def operation_composition(package, links, evidence, provenance, completion):
    """Bind the exact produced continuation result and pure source composition."""
    V, H = package.historical.support.base, package.handoff
    refs = links["r15"]; bundle = evidence.json(refs["authorityBundle"])
    pin = package.external["nativeBridge"]["manifestSHA256"]
    context = H.context_for_bundle(bundle, package.nativeEnv, pin)
    handoff, library = package.tailEntry.bridge(package.tailPackage, bundle, context)
    operation = evidence.json(refs["tailOperation"])
    V.need(operation.get("schema") == "sol-native-tail-operation-result-r15"
           and operation.get("phase") == "continuation-observe"
           and operation.get("r15Provenance") == provenance
           and operation.get("r15Composition") == library["composition"],
           "Actual continuation result differs from its separately qualified source composition")
    owner_reference = check_owner_reference(package, operation, refs, evidence, bundle)
    encoded = lambda value: (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode()
    observation = operation["observation"]
    V.need(encoded(observation) == evidence.raw[evidence.require(links["completion"])]
           and operation.get("completionRecord") == completion
           and encoded(completion) == evidence.raw[evidence.require(links["completionRecord"])]
           and operation.get("completionRecordSHA256") == V.sha(encoded(completion)),
           "Retained Tail operation did not produce these exact native observation/completion bytes")
    held = evidence.json(refs["heldObservation"])
    actual_links = library["runtime"].completion_links(observation, held)
    V.need(operation.get("nativeToolLinks") == actual_links,
           "Retained Tail native-tool links differ from the unchanged real pure predicate")
    runtime = operation["qualifiedRuntimeProcess"]
    bound = H.reconstruct(bundle, package.nativeEnv, pin)
    native_binary = bound["campaign"]["restoration"]["runtime"]["nativeBinary"]
    check_runtime(V, runtime, held["r15CurrentGuard"]["runtime"], native_binary, context["coldGateSHA256"])
    return {"operationSHA256": evidence.hash(refs["tailOperation"]), "composition": library["composition"],
            "qualifiedRuntimeProcess": runtime, "nativeToolLinks": actual_links,
            **({"ownerPreparationReference": owner_reference} if owner_reference is not None else {}),
            "nativeObservationBytesUnchanged": True, "liveGuardCalledByFinal": False}


def check_runtime(V, runtime, held_runtime, native_binary, cold_gate_sha256):
    """Require the Tail process and executable already proved by native H3."""
    process = runtime.get("process", {})
    V.need(set(runtime) == {"process", "nativeBinary", "coldGateSHA256", "existingProcessOnly"}
           and runtime["nativeBinary"] == native_binary == held_runtime["nativeBinary"]
           and process == held_runtime["process"]
           and runtime["coldGateSHA256"] == cold_gate_sha256
           and runtime["existingProcessOnly"] is True
           and type(process.get("pid")) is int and process["pid"] > 0
           and type(process.get("startTimeTicks")) is int and process["startTimeTicks"] > 0
           and process.get("executableSHA256") == native_binary["sha256"]
           and V.digest(process.get("commandSHA256")) and V.digest(process.get("selectedEnvironmentSHA256"))
           and process.get("cwdMatches") is True and process.get("sameDatabaseAndCipherPaths") is True,
           "Tail operation lost its actual existing native process/binary/gate attribution")
