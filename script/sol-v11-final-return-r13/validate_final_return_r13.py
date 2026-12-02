#!/usr/bin/env python3
"""Offline r13 final-return guard; no native API, process, ZIP or audit creation.

The original twenty-stage/24-key contract and completion/Atlas/integration/audit
functions remain the separately qualified V11 code. Only transport provenance,
current source qualifications and the function-local source-host attribution are
adapted, with real observed hashes supplied explicitly.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import types

HERE = Path(__file__).resolve().parent
ENTRY = "validate_final_return_r13.py"
MODULES = ("r13_frozen_support.py", "r13_qualification.py",
           "r13_transport_evidence.py", "r13_authority_evidence.py", "r13_tail_evidence.py",
           "r13_native_adapter_evidence.py", "r13_index_epoch_evidence.py")
DYNAMIC_PACKAGES = {
    "nativeRecoveryAdapter": {"schema": "sol-native-review-recovery-source-r13-r2",
                              "entry": "native_recovery_r13.py",
                              "workflow": ".github/workflows/sol-native-review-recovery-r13-r2.yml"},
    "observationAdapter": {"schema": "sol-native-review-observer-source-r13-r3",
                           "entry": "native_observer_r13.py",
                           "workflow": ".github/workflows/sol-native-review-observer-r13-r3.yml"},
    "handoff": {"schema": "sol-v11-handoff-r13-source-package", "entry": "handoff_r13.py",
                "workflow": ".github/workflows/sol-v11-handoff-r13-r2.yml"},
    "tail": {"schema": "sol-v11-tail-r13-source-package", "entry": "tail_r13.py",
             "workflow": ".github/workflows/sol-v11-tail-r13-r2.yml"},
    "finalValidator": {"schema": "sol-v11-final-return-r13-source-package", "entry": ENTRY,
                       "workflow": ".github/workflows/sol-v11-final-return-r13.yml"},
}
HISTORICAL_EXECUTION_SHA = "9e830fa73d45435d9e5ae9d3b1df985af0cbe0a7ba3daceb7b1c2cfc2756bb5c"
HISTORICAL_POST_HOLD_SHA = "c2444b12922a425638cd49619f44b06eb56cb4287f3294a855716f85442644b3"


def require(value, message):
    if not value:
        raise ValueError(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def load_package(expected_sha, directory=None):
    """Read each member once and execute only its already verified buffer."""
    directory = HERE if directory is None else Path(directory)
    require(directory.is_absolute() and directory.resolve(strict=True) == directory, "Canonical source directory required")
    raw = (directory / "source-manifest.json").read_bytes()
    require(re.fullmatch("[a-f0-9]{64}", expected_sha) and sha(raw) == expected_sha, "Adapter source manifest changed")
    manifest = json.loads(raw)
    require(manifest.get("schema") == DYNAMIC_PACKAGES["finalValidator"]["schema"]
            and type(manifest.get("testCount")) is int and manifest["testCount"] > 0,
            "Frozen adapter source manifest required")
    sources = {}
    for row in manifest["files"]:
        name = row["path"]
        require(isinstance(name, str) and name and not name.startswith("/")
                and all(part not in ("", ".", "..") for part in name.split("/"))
                and name not in sources, "Invalid or duplicate adapter member path")
        path = directory / name
        require(path.resolve(strict=True) == path, "Adapter source path is not physical")
        data = path.read_bytes()
        require(len(data) == row["bytes"] and sha(data) == row["sha256"], "Adapter member changed: " + name)
        sources[name] = data
    require({ENTRY, *MODULES} <= set(sources), "Required adapter source member is absent")
    modules = {}
    for name in MODULES:
        module = types.ModuleType("r13_return_" + name[:-3])
        module.__file__ = str(directory / name)
        exec(compile(sources[name], str(directory / name), "exec"), module.__dict__)
        modules[name[:-3]] = module
    frozen = modules["r13_frozen_support"]
    support = frozen.load(directory / "qualified")
    return types.SimpleNamespace(support=support, frozen=frozen,
        qualifications=modules["r13_qualification"], transport=modules["r13_transport_evidence"],
        authority=modules["r13_authority_evidence"], tail=modules["r13_tail_evidence"],
        native_adapter=modules["r13_native_adapter_evidence"], index_epoch=modules["r13_index_epoch_evidence"],
        sourceManifestSHA256=expected_sha, sourceManifest=manifest, sourceManifestRaw=raw, sourceBuffers=sources)


def dynamic_policy(V, Q, refs, evidence, name, expected_sha, authority, native_adapter, index_epoch):
    """The owner supplies the real qualified manifest digest; no future ID is inferred."""
    config = DYNAMIC_PACKAGES[name]
    V.need(V.digest(expected_sha) and evidence.hash(refs["manifest"]) == expected_sha,
           "Explicit actual r13 package digest differs: " + name)
    manifest = evidence.json(refs["manifest"])
    rows = Q.members(V, manifest.get("files"))
    by_name = {row["path"]: row for row in rows}
    V.need(manifest.get("schema") == config["schema"]
           and type(manifest.get("testCount")) is int and manifest["testCount"] > 0
           and config["entry"] in by_name, "Actual r13 source package schema/entry/count differs: " + name)
    operator_sha = by_name[config["entry"]]["sha256"]
    required = {config["entry"]: operator_sha}
    if name == "handoff":
        required.update(authority.HANDOFF_DEPENDENCIES)
    elif name == "nativeRecoveryAdapter":
        required.update(native_adapter.required_modules(V, rows))
    elif name == "observationAdapter":
        required.update(index_epoch.required_modules(V, rows))
    return {"manifest": expected_sha, "tests": manifest["testCount"], "modules": required,
            "workflow": config["workflow"], "format": "r13-handoff-results",
            "rosterSchema": "sol-r13-source-roster"}, operator_sha


def core_validator(package, expected, dynamic_hashes):
    """Reuse the complete original validator body with declared, isolated hooks."""
    S, F, Q, T, A, U = (package.support, package.frozen, package.qualifications,
                         package.transport, package.authority, package.tail)
    V = S.base
    N, E = package.native_adapter, package.index_epoch
    saved = {}

    def transport(index, links, evidence, host, mapping_sha, helper_sha):
        V.need(mapping_sha == expected["transportMapSHA256"]
               and helper_sha == expected["restorationHelperSHA256"], "Core transport arguments differ")
        value = T.check(S, F, index, links, evidence, host, expected)
        saved["transport"] = value
        return value

    def qualifications(links, evidence, execution_sha, post_hold_sha):
        V.need(execution_sha == HISTORICAL_EXECUTION_SHA and post_hold_sha == HISTORICAL_POST_HOLD_SHA,
               "Historical V11 source qualifications must remain byte-exact")
        historical = V.check_source_qualifications(links, evidence, execution_sha, post_hold_sha)
        refs = links["r13"]["sourceQualifications"]
        names = set(Q.STATIC_PACKAGES) | set(DYNAMIC_PACKAGES)
        V.need(set(refs) == names, "Actual r13 source qualification roster differs")
        policies = dict(Q.STATIC_PACKAGES); operators = {}
        for name in DYNAMIC_PACKAGES:
            policies[name], operators[name] = dynamic_policy(
                V, Q, refs[name], evidence, name, dynamic_hashes[name], A, N, E)
        V.need(dynamic_hashes["finalValidator"] == package.sourceManifestSHA256
               and operators["finalValidator"] == sha(package.sourceBuffers[ENTRY]),
               "The validated final adapter is not this qualified source")
        current = {name: Q.check(V, refs[name], evidence, policies[name], name) for name in sorted(names)}
        saved.update(policies=policies, operators=operators)
        return {"historicalV11Dependencies": historical, "r13ActualPackages": current}

    def authority(links, evidence, observation, completion, host):
        policies, operators = saved["policies"], saved["operators"]
        value = F.authority_checker(S, operators["handoff"])(links, evidence, observation, completion, host)
        current = A.handoff(S, links, evidence, observation, completion, host, expected,
                            policies["handoff"], operators["handoff"])
        owner = evidence.json(links["v11"]["ownerPreparation"])
        recovered = T.recovery(S, links, evidence, host, expected, owner,
                               policies["nativeRecoveryAdapter"]["manifest"])
        recovered["adapter"] = N.check(S, links, evidence, host, expected,
                                       policies["nativeRecoveryAdapter"], operators["nativeRecoveryAdapter"])
        recovered["observationEpoch"] = E.check(S, links, evidence, host, expected,
            policies["observationAdapter"], operators["observationAdapter"], policies["nativeRecoveryAdapter"])
        tail = U.check(S, A, links, evidence, observation, completion, host, expected,
                       policies["tail"], operators["tail"], policies["handoff"], operators["handoff"])
        value.update(r13Handoff=current, recoveredPlanReview=recovered, r13Tail=tail)
        saved["authority"] = value
        return value

    source = F.function_text(S.raw["validate_final_return_v11.py"], "validate")
    old = 'links.get("schema") == "sol-final-return-crosslinks-v11"'
    new = 'links.get("schema") == "sol-final-return-crosslinks-r13"'
    V.need(source.count(old) == 1, "Original crosslinks schema adaptation is not unique")
    source = source.replace(old, new, 1)
    namespace = dict(V.__dict__)
    namespace.update(check_transport=transport, check_source_qualifications=qualifications,
                     check_v11_authority=authority)
    exec(compile(source, "<r13-original-final-validator-with-explicit-hooks>", "exec"), namespace)
    return namespace["validate"]


def validate(package, root, index_raw, links_id, host, expected, dynamic_hashes,
             previous_sha, packer_sha, projection=False):
    V = package.support.base
    V.need(set(expected) == {"bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256",
                             "coldGateSHA256", "restorationHelperSHA256"},
           "Explicit actual transport proof digests required")
    V.need(set(dynamic_hashes) == set(DYNAMIC_PACKAGES)
           and all(V.digest(value) for value in dynamic_hashes.values()),
           "Explicit actual qualified r13 source manifest digests required")
    contract = V.parse(package.support.raw["original-contract.json"])
    result = core_validator(package, expected, dynamic_hashes)(
        root, index_raw, links_id, contract, host,
        expected["transportMapSHA256"], expected["restorationHelperSHA256"],
        previous_sha, HISTORICAL_EXECUTION_SHA, HISTORICAL_POST_HOLD_SHA, packer_sha, projection)
    index = V.parse(index_raw)
    evidence = V.Evidence(root, index["evidence"], contract["evidenceRecordFields"])
    links = evidence.json(links_id)
    stages = {row["stage"]: row for row in index["native_stages"]}
    additional = {
        "readiness": [links["transport"]["mapping"], links["transport"]["bootstrap"], links["transport"]["coldGate"]],
        "native_plan_review": [links["r13"]["recovery"]["observation"],
                               links["r13"]["recovery"]["historicalInspectionFailure"],
                               links["r13"]["recovery"]["historicalMapsView"],
                               links["r13"]["observationEpoch"]["receipt"],
                               links["r13"]["observationEpoch"]["historicalObservationFailure"]],
        "native_presentation": [links["v11"]["ownerPreparation"]],
        "worker_execution": [links["r13"]["heldObservation"]],
        "relay_evaluations": [links["r13"]["heldObservation"], links["r13"]["tailProvenance"]],
    }
    for name, refs in additional.items():
        V.need(set(refs) <= set(stages[name]["evidence_refs"]), "Stage omits its actual r13 proof: " + name)
    result["schema"] = "sol-final-return-validation-r13"
    result["retainedTransportChain"] = result.pop("historicalRestoration")
    result["sourceManifestSHA256"] = package.sourceManifestSHA256
    result["v11SourceHost"] = package.frozen.V11_HOST
    result["runtimeDeltaSourceHost"] = package.frozen.DELTA_HOST
    result["historicalEvidenceRelabeled"] = False
    result["freshC6Claimed"] = False
    result["liveHostObservedByThisGuard"] = False
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-manifest-sha256", required=True)
    parser.add_argument("--staging", required=True)
    parser.add_argument("--index-sha256", required=True)
    parser.add_argument("--crosslinks-id", required=True)
    parser.add_argument("--run", type=int, required=True)
    parser.add_argument("--job", type=int, required=True)
    parser.add_argument("--attempt", type=int, required=True)
    parser.add_argument("--workflow-source", required=True)
    parser.add_argument("--branch", required=True)
    parser.add_argument("--binding-sha256", required=True)
    parser.add_argument("--mapping-sha256", required=True)
    parser.add_argument("--restoration-readback-sha256", required=True)
    parser.add_argument("--cold-gate-sha256", required=True)
    parser.add_argument("--restoration-helper-sha256", required=True)
    parser.add_argument("--native-recovery-adapter-package-sha256", required=True)
    parser.add_argument("--observation-adapter-package-sha256", required=True)
    parser.add_argument("--handoff-package-sha256", required=True)
    parser.add_argument("--tail-package-sha256", required=True)
    parser.add_argument("--previous-return-sha256", required=True)
    parser.add_argument("--packer-source", required=True)
    parser.add_argument("--projection-only", action="store_true")
    args = parser.parse_args()
    package = load_package(args.source_manifest_sha256)
    V = package.support.base
    root = Path(args.staging)
    V.need(root.is_absolute() and root.is_dir() and root.resolve(strict=True) == root,
           "Use a canonical existing staging directory")
    raw = V.file_bytes(root / "receipt-index.json")
    V.need(V.digest(args.index_sha256) and V.sha(raw) == args.index_sha256,
           "Index differs from supplied reviewed bytes")
    host = {"runID": args.run, "jobID": args.job, "attempt": args.attempt,
            "workflowSource": args.workflow_source, "branch": args.branch}
    expected = {"bindingSHA256": args.binding_sha256, "transportMapSHA256": args.mapping_sha256,
                "restorationReadbackSHA256": args.restoration_readback_sha256,
                "coldGateSHA256": args.cold_gate_sha256, "restorationHelperSHA256": args.restoration_helper_sha256}
    dynamic = {"nativeRecoveryAdapter": args.native_recovery_adapter_package_sha256,
               "observationAdapter": args.observation_adapter_package_sha256,
               "handoff": args.handoff_package_sha256, "tail": args.tail_package_sha256,
               "finalValidator": args.source_manifest_sha256}
    result = validate(package, root, raw, args.crosslinks_id, host, expected, dynamic,
                      args.previous_return_sha256, V.sha(V.file_bytes(Path(args.packer_source))), args.projection_only)
    V.need(V.file_bytes(root / "receipt-index.json") == raw, "Index changed during validation")
    print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (KeyError, TypeError, ValueError, OSError) as error:
        print(json.dumps({"schema": "sol-final-return-validation-r13", "validation": "HOLD",
                          "error": str(error), "nativeQualificationCreated": False}), file=sys.stderr)
        raise SystemExit(2)
