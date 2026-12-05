#!/usr/bin/env python3
"""Offline FinalR15: retained FIX_FIRST, fresh actual authority and two candidate C2 gates.

The original twenty-stage/24-key contract, native completion, signed candidate,
merge, Atlas and independent-audit predicates remain byte-exact retained sources.
This adapter creates no native input, consent, verdict, audit, signature or ZIP.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import types

ENTRY = "validate_final_return_r15.py"
HERE = Path(__file__).resolve().parent
HISTORICAL_DYNAMIC = {
    "nativeRecoveryAdapter": "0cbd66843db8835dc0216b0e8d2a3e6755aaf82be680f365c7ad2e0f42c6f889",
    "observationAdapter": "d1892b9f9310d32bb2bb816335a98f97d6c32fa0972792975b14272db66a6d8c",
    "handoff": "5de7ab92cf0f59a8b438c0e0778d7b1d4cbb207ab55a477e5827ad0e11fe76be",
    "tail": "6396c53180cb95ba0a26b377f8730894525af8efaaddd5f20d24222769811911",
    "finalValidator": "0d904286c5bb60c3d0d3668a24a3df984ce46390c641a43498ce7902b3281e25",
}
CURRENT = {
    "restorer": ("driver_r15.py", ".github/workflows/sol-native-recovery-r15.yml"),
    "credentials": ("credential_cold_r15.py", ".github/workflows/sol-native-recovery-r15.yml"),
    "nativeBridge": ("native_bridge_r15.py", ".github/workflows/sol-native-recovery-r15.yml"),
    "tail": ("tail_r15.py", ".github/workflows/sol-v11-tail-r15.yml"),
    "finalValidator": (ENTRY, ".github/workflows/sol-v11-final-return-r15.yml"),
}

def need(ok, message):
    if not ok:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def load_package(expected, paths, dependencies, directory=None):
    directory = HERE if directory is None else Path(directory)
    need(directory.is_absolute() and directory.resolve(strict=True) == directory,
         "Physical source directory required")
    manifest_raw = (directory / "source-manifest.json").read_bytes()
    need(re.fullmatch("[a-f0-9]{64}", expected or "") and sha(manifest_raw) == expected,
         "FinalR15 source manifest differs")
    manifest = json.loads(manifest_raw)
    found = [row for row in manifest["files"] if row.get("path") == "r15_source.py"]
    need(len(found) == 1, "Exactly one source loader descriptor is required")
    path = directory / "r15_source.py"
    need(path.resolve(strict=True) == path, "Physical source loader required")
    raw = path.read_bytes()
    need(len(raw) == found[0]["bytes"] and sha(raw) == found[0]["sha256"],
         "FinalR15 source loader bytes changed")
    loader = types.ModuleType("verified_final_r15_source")
    loader.__file__ = str(path)
    exec(compile(raw, str(path), "exec"), loader.__dict__)
    package = loader.load_package(directory, expected, paths, dependencies)
    need(package.sourceBuffers[ENTRY] == loader.read(directory / ENTRY),
         "Loaded FinalR15 entry bytes differ")
    return package


def current_policy(package, name):
    entry, workflow = CURRENT[name]
    if name == "finalValidator":
        manifest, expected, files = package.sourceManifest, package.sourceManifestSHA256, package.sourceBuffers
    else:
        item = package.external[name]
        manifest, expected, files = item["manifest"], item["manifestSHA256"], item["files"]
    V = package.historical.support.base
    V.need(type(manifest.get("testCount")) is int and manifest["testCount"] > 0 and entry in files,
           "Qualified current source test contract/entry differs")
    return {"manifest": expected, "tests": manifest["testCount"],
            "modules": {path: V.sha(raw) for path, raw in files.items()},
            "workflow": workflow, "format": "r13-handoff-results",
            "rosterSchema": "sol-r13-source-roster"}, V.sha(files[entry])


def source_qualifications(package, links, evidence, execution_sha, post_hold_sha):
    old = package.historical
    V, Q = old.support.base, old.qualifications
    original = package.oldEntry
    V.need(execution_sha == original.HISTORICAL_EXECUTION_SHA
           and post_hold_sha == original.HISTORICAL_POST_HOLD_SHA,
           "Original V11 source qualifications must remain byte-exact")
    v11 = V.check_source_qualifications(links, evidence, execution_sha, post_hold_sha)
    refs = links["r13"]["sourceQualifications"]
    names = set(Q.STATIC_PACKAGES) | set(HISTORICAL_DYNAMIC)
    V.need(set(refs) == names, "Retained R13 source qualification roster differs")
    historical_policies = dict(Q.STATIC_PACKAGES)
    historical_operators = {}
    for name, expected in HISTORICAL_DYNAMIC.items():
        historical_policies[name], historical_operators[name] = original.dynamic_policy(
            V, Q, refs[name], evidence, name, expected, old.authority, old.native_adapter, old.index_epoch)
    historical = {name: Q.check(V, refs[name], evidence, historical_policies[name], name)
                  for name in sorted(names)}
    current_refs = links["r15"]["sourceQualifications"]
    V.need(set(current_refs) == set(CURRENT), "Current source qualification roster differs")
    policies, operators, current = {}, {}, {}
    current_checker = Q.check
    if "controlAddendum" in package.external:
        source = old.frozen.function_text(package.external["historicalFinal"]["files"]["r13_qualification.py"], "check")
        before = 'run.get("head_branch") == "sol-v11-operators"'
        after = 'run.get("head_branch") == "sol-control-adendo"'
        V.need(source.count(before) == 1, "Unique retained current qualification branch predicate required")
        adapted = source.replace(before, after, 1)
        V.need(adapted.replace(after, before, 1) == source, "Qualification changed beyond the new branch predicate")
        namespace = dict(vars(Q))
        exec(compile(adapted, "<control-addendum-current-source-qualification>", "exec"), namespace)
        current_checker = namespace["check"]
    for name in sorted(CURRENT):
        policies[name], operators[name] = current_policy(package, name)
        checker = current_checker if name in {"nativeBridge", "tail", "finalValidator"} else Q.check
        current[name] = checker(V, current_refs[name], evidence, policies[name], name)
    return ({"historicalV11Dependencies": v11, "retainedR13ActualPackages": historical,
             "r15ActualPackages": current}, policies, operators, historical_policies, historical_operators)


def core_validator(package, expected):
    old = package.historical
    S, F, V = old.support, old.frozen, old.support.base
    saved = {}

    def transport(index, links, evidence, host, mapping_sha, helper_sha):
        V.need(mapping_sha == expected["transportMapSHA256"]
               and helper_sha == expected["restorationHelperSHA256"], "Core current transport arguments differ")
        mac_binding = package.nativeEnv.get("macBinding")
        result = package.r15_transport_evidence.check(package, index, links, evidence, host, expected,
            **({"mac_binding": mac_binding, "mac_binding_raw": package.nativeEnv.get("macBindingRaw")}
               if isinstance(host, dict) and host.get("kind") == "mac-local" else {}))
        saved["transport"] = result
        return result

    def qualifications(links, evidence, execution_sha, post_hold_sha):
        result, policies, operators, historical_policies, historical_operators = source_qualifications(
            package, links, evidence, execution_sha, post_hold_sha)
        saved.update(policies=policies, operators=operators, historicalPolicies=historical_policies,
                     historicalOperators=historical_operators, sourceQualification=result)
        return result

    def authority(links, evidence, observation, completion, host):
        policies, operators = saved["policies"], saved["operators"]
        current, bound, owner, proof = package.r15_authority_evidence.check(
            package, links, evidence, observation, completion, host, expected, policies, operators)
        current_q = saved["sourceQualification"]["r15ActualPackages"]
        for name, actual in (("nativeBridge", bound["qualification"]), ("credentials", bound["campaign"]["cold"]["qualification"])):
            V.need(actual == current_q[name], "Actual current qualification differs from the bundle: " + name)
        retained = package.r15_history_evidence.transport(package, links, evidence)
        old_policies, old_operators = saved["historicalPolicies"], saved["historicalOperators"]
        history = package.r15_history_evidence.historical_recovery(
            package, retained["links"], evidence, retained["executionHost"], retained["pins"],
            owner, old_policies["nativeRecoveryAdapter"])
        history["retainedAdapters"] = package.r15_history_evidence.retained_adapters(
            package, retained["links"], evidence, retained["executionHost"], retained["pins"], old_policies, old_operators)
        history["r14CampaignHistory"] = package.r15_history_evidence.campaign_history(
            package, bound, links["r15"], evidence)
        history["archivedPlanAndCurrent"] = package.r15_history_evidence.archived_plan(package, bound)
        tail = package.r15_tail_evidence.check(package, links, evidence, observation, completion, host, expected,
            policies["tail"], operators["tail"], policies["nativeBridge"],
            package.handoffBridge["operatorSHA256"], proof, bound["state"])
        return {"currentR15Authority": current, "retainedPredecessorHistory": history, "currentR15Tail": tail,
                "historicalEvidenceRelabeled": False, "nativeAuthorityCreated": False}

    source = F.function_text(S.raw["validate_final_return_v11.py"], "validate")
    before = 'links.get("schema") == "sol-final-return-crosslinks-v11"'
    V.need(source.count(before) == 1, "Unique final crosslinks schema seam required")
    source = source.replace(before, 'links.get("schema") == "sol-final-return-crosslinks-r15"', 1)
    V.need(source.count('links["v11"]') == 4, "Exactly four current owner/Task stage references required")
    source = source.replace('links["v11"]', 'links["r15"]')
    before = 'evidence = Evidence(root, index["evidence"], contract["evidenceRecordFields"])'
    V.need(source.count(before) == 1, "Unique bounded evidence snapshot seam required")
    source = source.replace(before,
        'evidence = _snapshot(root, index["evidence"], contract["evidenceRecordFields"], links_id)', 1)
    mac_mode = package.nativeEnv.get("macBinding") is not None
    old_source = S.raw["validate_final_return_v11.py"]
    host_aware = {}
    def host_change(source, before, after):
        V.need(source.count(before) == 1, "Unique host-specific predicate required for Mac branch")
        return source.replace(before, after, 1)
    if mac_mode:
        for name in ("check_host", "projected_completion", "check_completion", "check_candidate_and_merge",
                     "check_atlas", "check_v11_authority"):
            host_aware[name] = F.function_text(old_source, name)
        host_aware["check_host"] = (
            "def check_host(host):\n"
            "    need(isinstance(host, dict) and host == package.nativeEnv['macBinding']['executionHost']\n"
            "         and package.nativeEnv['macHost'].validate_host(host) == host,\n"
            "         'Tagged Mac execution host differs from the qualified binding')\n")
        host_aware["projected_completion"] = host_change(host_aware["projected_completion"],
            '"host": {k: observation[k] for k in ("runID", "jobID", "attempt", "runtimeRevision")},',
            '"host": {"executionHost": observation["executionHost"], "runtimeRevision": observation["runtimeRevision"]},')
        host_aware["check_completion"] = host_change(host_aware["check_completion"],
            '    host4 = {k: host[k] for k in ("runID", "jobID", "attempt")}\n    host4["runtimeRevision"] = RUNTIME',
            '    host4 = {"executionHost": host, "runtimeRevision": host["runtimeCommit"]}')
        host_aware["check_candidate_and_merge"] = host_change(host_aware["check_candidate_and_merge"],
            '    expected_host = {k: host[k] for k in ("runID", "jobID", "attempt")}\n    expected_host["runtimeRevision"] = RUNTIME',
            '    expected_host = host')
        for old, new in (("invocation.get(\"runtimeRevision\") == RUNTIME", "invocation.get(\"runtimeRevision\") == host[\"runtimeCommit\"]"),
                         ("audit.get(\"runtimeRevision\") == RUNTIME", "audit.get(\"runtimeRevision\") == host[\"runtimeCommit\"]")):
            host_aware["check_atlas"] = host_change(host_aware["check_atlas"], old, new)
        host_aware["check_v11_authority"] = host_change(host_aware["check_v11_authority"],
            "         and all(state.get(k) == host[v] for k, v in (('hostRun', 'runID'), ('hostJob', 'jobID'), ('hostAttempt', 'attempt'))),",
            "         and state.get('executionHost') == host,")
        host_aware["check_v11_authority"] = host_change(host_aware["check_v11_authority"],
            "         and state.get('runtimeRevision') == RUNTIME and state.get('workCardID') == 'sol-native-scope-recovery-v11'",
            "         and state.get('runtimeRevision') == host['runtimeCommit'] and state.get('workCardID') == 'sol-native-scope-recovery-v11'")
    namespace = dict(vars(V), package=package, check_transport=transport, check_source_qualifications=qualifications,
        check_v11_authority=authority,
        _snapshot=lambda root, rows, fields, links_id: package.r15_evidence.snapshot(
            package, root, rows, fields, links_id))
    if mac_mode:
        for name, function_source in host_aware.items():
            exec(compile(function_source, "<r15-mac-" + name + ">", "exec"), namespace)
    exec(compile(source, "<final-r15-original-contract-with-explicit-current-hooks>", "exec"), namespace)
    return namespace["validate"]


EXPECTED_PINS = {"bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256", "coldGateSHA256",
                 "sourceDatabaseInventorySHA256", "nativeBoundaryFactsSHA256", "restorationHelperSHA256"}


def validate(package, root, index_raw, links_id, host, expected, previous_sha, packer_sha, projection=False,
             mac_binding=None, mac_binding_raw=None):
    old = package.historical; V = old.support.base
    V.need(set(expected) == EXPECTED_PINS and all(V.digest(value) for value in expected.values()),
           "Seven explicit actual current proof digests required")
    if isinstance(host, dict) and host.get("kind") == "mac-local":
        V.need(isinstance(mac_binding, dict) and isinstance(mac_binding_raw, bytes)
               and mac_binding.get("executionHost") == host
               and package.nativeEnv["macHost"].validate_host(host) == host,
               "Tagged Mac host requires its hash-bound qualified binding")
        package.nativeEnv["macBinding"] = mac_binding
        package.nativeEnv["macBindingRaw"] = mac_binding_raw
    else:
        V.need(mac_binding is None and mac_binding_raw is None,
               "Mac binding cannot be attached to an Actions execution")
    original = package.oldEntry
    contract = V.parse(old.support.raw["original-contract.json"])
    index = V.parse(index_raw)
    evidence = package.r15_evidence.snapshot(package, root, index["evidence"], contract["evidenceRecordFields"], links_id)
    links = evidence.json(links_id)
    bind_control_readbacks(package, links, evidence)
    result = core_validator(package, expected)(root, index_raw, links_id, contract, host,
        expected["transportMapSHA256"], expected["restorationHelperSHA256"], previous_sha,
        original.HISTORICAL_EXECUTION_SHA, original.HISTORICAL_POST_HOLD_SHA, packer_sha, projection)
    refs = links["r15"]
    stages = {row["stage"]: row for row in index["native_stages"]}
    additional = {
        "readiness": [refs["restorationBundle"], refs["coldBundle"], links["transport"]["mapping"],
                      links["transport"]["bootstrap"], links["transport"]["coldGate"]],
        "native_plan_review": [refs["authorityBundle"], refs["authorityExport"], refs["currentReview"],
            refs["campaign"], refs["c6Readback"], refs["historicalFixFirst"], refs["historicalValidationPreparation"],
            refs["historicalValidationEnvelope"], refs["historicalPlanReconciliation"],
            refs["historicalPlanObserverFailure"], refs["historicalValidationObserverFailure"], refs["historicalR14C6"],
            links["r13"]["recovery"]["observation"], links["r13"]["recovery"]["historicalInspectionFailure"],
            links["r13"]["recovery"]["historicalMapsView"], links["r13"]["observationEpoch"]["receipt"],
            links["r13"]["observationEpoch"]["historicalObservationFailure"]],
        "native_presentation": [refs["ownerPreparation"]],
        "worker_execution": [refs["heldObservation"]],
        "relay_evaluations": [refs["heldObservation"], refs["tailProvenance"], refs["c2Publication"], refs["tailOperation"]],
        "current_linux_ci": [refs["c2SourceQualification"], refs["c2Publication"]],
    }
    if "credentialRenewalReceipt" in refs:
        additional["readiness"].extend([refs["credentialRenewalReceipt"], refs["credentialRenewalQualification"]])
    if "getterQualification" in refs:
        additional["native_plan_review"].append(refs["getterQualification"])
        additional["current_linux_ci"].append(refs["getterQualification"])
        additional["relay_evaluations"].append(refs["getterAddendumPublication"])
    if "controlAddendum" in refs:
        control = refs["controlAddendum"]
        V.need(isinstance(control, dict) and set(control) == {"nativeProof", "qualification", "publication", "baseline", "publicInstall"},
               "Exact control addendum evidence references required")
        additional["native_plan_review"].extend([control["nativeProof"], control["qualification"], control["baseline"], control["publicInstall"]])
        additional["current_linux_ci"].append(control["qualification"])
        additional["relay_evaluations"].append(control["publication"])
    for name, values in additional.items():
        V.need(set(values) <= set(stages[name]["evidence_refs"]), "Stage omits actual current/historical evidence: " + name)
    result.update(schema="sol-final-return-validation-r15", sourceManifestSHA256=package.sourceManifestSHA256,
        historicalFinalSourceManifestSHA256=old.sourceManifestSHA256,
        checkpointSourceHost=package.nativeEnv["common"].SOURCE_HOST,
        historicalNativeProofHost=package.nativeEnv["common"].SOURCE_HOST,
        historicalValidationProofHost=package.nativeEnv["common"].HISTORICAL_VALIDATION_HOST,
        v11SourceHost=old.frozen.V11_HOST, runtimeDeltaSourceHost=old.frozen.DELTA_HOST,
        historicalEvidenceRelabeled=False, freshC6ReceiptVerified=True,
        c6ReexecutedByThisGuard=False, liveHostObservedByThisGuard=False)
    result["currentAndHistoricalTransport"] = result.pop("historicalRestoration")
    return result


def bind_control_readbacks(package, links, evidence):
    refs = links["r15"].get("controlAddendum")
    if refs is None:
        return
    V, env = package.historical.support.base, package.nativeEnv
    V.need(isinstance(refs, dict) and set(refs) == {"nativeProof", "qualification", "publication", "baseline", "publicInstall"},
           "Exact control-addendum evidence references required before native reconstruction")
    for identity in refs.values():
        evidence.require(identity)
    env["readControlBaseline"] = package.control_addendum_evidence.indexed_baseline(V, evidence, refs["baseline"])
    env["readControlPublicInstall"] = package.control_addendum_evidence.indexed_public_install(V, evidence, refs["publicInstall"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, default=HERE)
    parser.add_argument("--source-manifest-sha256", required=True)
    parser.add_argument("--dependencies", type=Path, required=True)
    parser.add_argument("--dependencies-sha256", required=True)
    parser.add_argument("--staging", type=Path, required=True)
    parser.add_argument("--index-sha256", required=True)
    parser.add_argument("--crosslinks-id", required=True)
    for name in ("run", "job", "attempt"):
        parser.add_argument("--" + name, type=int)
    for name in ("workflow-source", "branch", "binding-sha256", "mapping-sha256",
                 "restoration-readback-sha256", "cold-gate-sha256", "restoration-helper-sha256",
                 "source-inventory-sha256", "native-boundary-facts-sha256", "previous-return-sha256"):
        parser.add_argument("--" + name, required=name not in ("workflow-source", "branch"))
    parser.add_argument("--packer-source", type=Path, required=True)
    parser.add_argument("--mac-binding", type=Path)
    parser.add_argument("--mac-binding-sha256")
    parser.add_argument("--projection-only", action="store_true")
    args = parser.parse_args()
    dependency_raw = args.dependencies.read_bytes()
    need(sha(dependency_raw) == args.dependencies_sha256, "Dependency configuration changed")
    config = json.loads(dependency_raw)
    need(set(config) == {"schema", "directories", "manifestSHA256"}
         and config["schema"] == "sol-final-source-dependencies-r15", "Explicit dependency configuration required")
    paths = {key: Path(value) for key, value in config["directories"].items()}
    package = load_package(args.source_manifest_sha256, paths, config["manifestSHA256"], args.source_dir)
    V = package.historical.support.base
    V.need(V.file_bytes(Path(__file__).resolve()) == package.sourceBuffers[ENTRY], "Actual final entry changed")
    root = args.staging
    V.need(root.is_absolute() and root.resolve(strict=True) == root and root.is_dir(), "Physical staging required")
    raw = V.file_bytes(root / "receipt-index.json")
    V.need(V.digest(args.index_sha256) and V.sha(raw) == args.index_sha256, "Actual reviewed index bytes changed")
    mac_binding = mac_binding_raw = None
    if args.mac_binding is not None or args.mac_binding_sha256 is not None:
        V.need(args.mac_binding is not None and V.digest(args.mac_binding_sha256),
               "Explicit Mac mode requires a canonical binding path and SHA256")
        V.need(all(getattr(args, name) is None for name in ("run", "job", "attempt", "workflow_source", "branch")),
               "Mac mode cannot accept synthetic Actions coordinates")
        mac_module = package.nativeEnv["macHost"]
        mac_binding = mac_module.read_binding(args.mac_binding, args.mac_binding_sha256)
        mac_binding_raw = V.file_bytes(args.mac_binding)
        V.need(V.sha(mac_binding_raw) == args.mac_binding_sha256,
               "Mac binding bytes changed after the qualified read")
        host = mac_binding["executionHost"]
    else:
        V.need(all(getattr(args, name) is not None for name in ("run", "job", "attempt", "workflow_source", "branch")),
               "Actions mode requires all five actual transport coordinates")
        host = {"runID": args.run, "jobID": args.job, "attempt": args.attempt,
                "workflowSource": args.workflow_source, "branch": args.branch}
    expected = {"bindingSHA256": args.binding_sha256, "transportMapSHA256": args.mapping_sha256,
        "restorationReadbackSHA256": args.restoration_readback_sha256, "coldGateSHA256": args.cold_gate_sha256,
        "restorationHelperSHA256": args.restoration_helper_sha256,
        "sourceDatabaseInventorySHA256": args.source_inventory_sha256,
        "nativeBoundaryFactsSHA256": args.native_boundary_facts_sha256}
    result = validate(package, root, raw, args.crosslinks_id, host, expected, args.previous_return_sha256,
                      V.sha(V.file_bytes(args.packer_source)), args.projection_only,
                      mac_binding=mac_binding, mac_binding_raw=mac_binding_raw)
    V.need(V.file_bytes(root / "receipt-index.json") == raw, "Actual index changed during validation")
    print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (KeyError, TypeError, ValueError, OSError) as error:
        print(json.dumps({"schema": "sol-final-return-validation-r15", "validation": "HOLD",
            "error": str(error), "nativeQualificationCreated": False}), file=sys.stderr)
        raise SystemExit(2)
