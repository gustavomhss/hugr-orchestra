"""Synthetic tests for retained retry and source-upgrade Final evidence."""
import base64
import copy
import hashlib
import json
import re
import unittest
from pathlib import Path
from types import SimpleNamespace

import r15_transport_evidence as T


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, indent=2) + "\n").encode()


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def asset(raw):
    return {"bytes": len(raw), "sha256": sha(raw), "dataB64": base64.b64encode(raw).decode()}


def unpack(value):
    raw = base64.b64decode(value["dataB64"], validate=True)
    if len(raw) != value["bytes"] or sha(raw) != value["sha256"]:
        raise ValueError("asset differs")
    return raw


class Evidence:
    def __init__(self):
        self.raw = {}

    def add(self, name, value):
        self.raw[name] = value if type(value) is bytes else encoded(value)
        return name

    def require(self, name):
        if name not in self.raw:
            raise ValueError("missing synthetic evidence: " + name)
        return name

    def hash(self, name):
        return sha(self.raw[self.require(name)])

    def json(self, name):
        return json.loads(self.raw[self.require(name)])


def retry_fixture():
    old_manifest = "aede72be56cab2948c662caa840ff0989ed7272508426425f8428810f43195a5"
    new_manifest = "b" * 64
    first_attempt = encoded({"attempt": "original review marker"})
    retry_attempt = encoded({"attempt": "new retry marker"})
    source_upgrade_raw = encoded({"sourceUpgrade": "separately indexed synthetic upgrade"})
    source_upgrade_sha = sha(source_upgrade_raw)
    inspection = encoded({"inspection": "raw failed child event family", "sourceUpgrade": asset(source_upgrade_raw)})
    previous_response = encoded({"response": "FIX_FIRST"})
    original_validation_preparation = encoded({"sourceManifestSHA256": old_manifest})
    original_validation_observation = encoded({"sourceManifestSHA256": old_manifest})
    original_c6 = encoded({"sourceManifestSHA256": old_manifest})
    prior_qualification = encoded({"sourceManifestSHA256": old_manifest})
    first_observation = {"inspection": asset(inspection), "attempt": asset(retry_attempt),
                         "attemptSHA256": sha(retry_attempt)}
    first_preparation = {"previousPreparation": asset(encoded({"preparation": "first"})),
                         "terminalObservation": asset(encoded({"observation": "first"})),
                         "previousAttempt": asset(first_attempt), "previousResponse": asset(previous_response),
                         "originalValidationPreparation": asset(original_validation_preparation),
                         "originalValidationObservation": asset(original_validation_observation),
                         "originalC6": asset(original_c6), "priorQualification": asset(prior_qualification),
                         "expectedSequence": 7798, "sourceUpgradeSHA256": source_upgrade_sha}
    preparation_raw, observation_raw = encoded(first_preparation), encoded(first_observation)
    original_marker = first_attempt
    refs = {}
    evidence = Evidence()
    members = {
        "retryPreparation": preparation_raw,
        "retryObservation": observation_raw,
        "retryInspection": inspection,
        "retryAttempt": retry_attempt,
        "firstReviewPreparation": unpack(first_preparation["previousPreparation"]),
        "firstReviewObservation": unpack(first_preparation["terminalObservation"]),
        "firstReviewAttempt": first_attempt,
        "firstReviewResponse": previous_response,
        "originalValidationPreparation": original_validation_preparation,
        "originalValidationObservation": original_validation_observation,
        "originalC6": original_c6,
        "priorNativeQualification": prior_qualification,
        "originalMarker": original_marker,
        "sourceUpgrade": source_upgrade_raw,
    }
    for name, raw in members.items():
        refs[name] = evidence.add(name, raw)
    authority = {"schema": "sol-native-review-retry-authority-r15",
        "sourceManifestSHA256": new_manifest, "policySourceManifestSHA256": old_manifest,
        "originalValidationSourceManifestSHA256": old_manifest, "retryOrdinal": 1,
        "readyForPresentation": True, "originalPolicyResult": {"policyOnly": True},
        "retryPolicyResult": {"policyOnly": True}, "originalMarkerSHA256": sha(first_attempt),
        "sourceUpgradeSHA256": source_upgrade_sha,
        "sources": {"retryPreparation": asset(preparation_raw), "retryObservation": asset(observation_raw)},
        "result": {"review": {"data": {"verdict": "APPROVE"}}}}
    package = SimpleNamespace(
        historical=SimpleNamespace(support=SimpleNamespace(base=SimpleNamespace(
            need=lambda ok, message: None if ok else (_ for _ in ()).throw(ValueError(message)), sha=sha))),
        nativeEnv={"common": SimpleNamespace(unpack=unpack, parsed=lambda raw: json.loads(raw))},
        external={"nativeBridge": {"manifestSHA256": new_manifest}})
    return package, refs, evidence, {"authority": authority}, old_manifest, new_manifest


class RetryEvidenceTests(unittest.TestCase):
    def test_retry_keeps_old_valid_policy_separate_from_new_executor_source(self):
        package, refs, evidence, bound, old, new = retry_fixture()
        result = T.retry_evidence(package, refs, evidence, bound)
        self.assertEqual(result["executionSourceManifestSHA256"], new)
        self.assertEqual(result["policySourceManifestSHA256"], old)
        self.assertFalse(result["originalEvidenceRelabeled"])
        bound["authority"]["originalValidationSourceManifestSHA256"] = new
        with self.assertRaises(ValueError):
            T.retry_evidence(package, refs, evidence, bound)

        package, refs, evidence, bound, _, _ = retry_fixture()
        evidence.add(refs["sourceUpgrade"], encoded({"sourceUpgrade": "replacement"}))
        with self.assertRaises(ValueError):
            T.retry_evidence(package, refs, evidence, bound)

    def test_changed_original_marker_is_rejected(self):
        package, refs, evidence, bound, _, _ = retry_fixture()
        evidence.add(refs["originalMarker"], encoded({"attempt": "rewritten original"}))
        with self.assertRaises(ValueError):
            T.retry_evidence(package, refs, evidence, bound)


def upgrade_fixture():
    old = {"restore": "aedac973dae314fb79fe9ea9f6cba10b746d36ab5555240503ca6c26204217fc",
        "credentials": "26f5b9c8c4fc507a9c37541f1457d6a0383ab22dda31a7732c275c1aac569e29",
        "native-bridge": "aede72be56cab2948c662caa840ff0989ed7272508426425f8428810f43195a5",
        "tail": "d7019af6a6f1f796cb745c5438c95e324f24609bd66a8c01f0efc7d0ebdcd4ea",
        "final": "1a09ba0f3c0428473f5e145d609fdf65bba1e117081e0c0dc5f6038c72cd505b",
        "getter": "d65770b50b2975067a2a8d4a634a70e5a96a47b0d4163d70534cc67016ba1c82"}
    # The helper treats current manifests as independent qualified pins.
    pins = {**old, "native-bridge": "1" * 64, "tail": "2" * 64, "final": "3" * 64}
    host = {"runID": 1001, "jobID": 2002, "attempt": 1,
            "workflowSource": "ac12608c3c041e13e913d0878d21dc875b2f51aa", "branch": "sol-v10-transport"}
    commit = "4" * 40
    V = SimpleNamespace(
        need=lambda ok, message: None if ok else (_ for _ in ()).throw(ValueError(message)),
        sha=sha, digest=lambda value: isinstance(value, str) and re.fullmatch(r"[a-f0-9]{64}", value) is not None,
        oid=lambda value: isinstance(value, str) and re.fullmatch(r"[a-f0-9]{40}", value) is not None)
    b = SimpleNamespace(unpack=unpack, parsed=lambda raw: json.loads(raw))
    evidence = Evidence()
    refs = {"sourceQualifications": {}, "sourceUpgradeArtifacts": {}}
    package_external = {
        "restorer": {"manifestSHA256": pins["restore"], "files": {"restore.py": b"restore"}, "manifestRaw": b"restore-manifest"},
        "credentials": {"manifestSHA256": pins["credentials"], "files": {"credentials.py": b"credentials"}, "manifestRaw": b"credentials-manifest"},
        "nativeBridge": {"manifestSHA256": pins["native-bridge"], "files": {"bridge.py": b"bridge"}, "manifestRaw": b"bridge-manifest"},
        "tail": {"manifestSHA256": pins["tail"], "files": {"tail.py": b"tail"}, "manifestRaw": b"tail-manifest"},
        "getterC2": {"manifestSHA256": pins["getter"], "files": {"getter.py": b"getter"}, "manifestRaw": b"getter-manifest"}}
    package = SimpleNamespace(historical=SimpleNamespace(support=SimpleNamespace(base=V)),
        nativeEnv={"common": b, "guard": SimpleNamespace(ROUND=Path("/synthetic/round")),
                   "prepare": SimpleNamespace(phase_dir=lambda review: "review-phase")},
        handoff=SimpleNamespace(encoded=encoded, source_qualification=lambda packet, env, manifest: current["nativeBridge"]),
        external=package_external, sourceManifestSHA256=pins["final"],
        sourceManifestRaw=b"final-manifest", sourceBuffers={"validate.py": b"final validator"})
    current = {}
    names = {"nativeBridge": "native-bridge", "tail": "tail", "finalValidator": "final"}
    acquisition_values = {}
    for offset, (name, key) in enumerate(names.items(), 1):
        current[name] = {"runID": host["runID"] + offset, "jobID": host["jobID"] + offset,
            "attempt": 1, "sourceCommit": commit, "sourceManifestSHA256": pins[key], "testsRun": 9 + offset}
        result_raw = encoded({"synthetic": name, "qualified": True})
        result_ref = evidence.add("result-" + name, result_raw)
        refs["sourceQualifications"][name] = {"results": result_ref, "jobID": current[name]["jobID"]}
        q = {"runID": current[name]["runID"], "jobID": current[name]["jobID"], "attempt": 1,
            "sourceCommit": commit, "manifestSHA256": pins[key], "counts": {"PASS": current[name]["testsRun"]},
            "artifactID": 3000 + offset, "artifactSHA256": (str(offset) * 64)}
        acquisition = {"schema": "sol-source-upgrade-artifact-acquisition-r15", **{k: q[k] for k in
            ("runID", "jobID", "attempt", "sourceCommit", "manifestSHA256", "artifactID")},
            "archive": {"bytes": 123 + offset, "sha256": q["artifactSHA256"]},
            "artifactMetadata": asset(encoded({"id": q["artifactID"], "expired": False,
                "size_in_bytes": 123 + offset, "workflow_run": {"id": q["runID"], "head_sha": commit}})),
            "qualificationResults": asset(result_raw)}
        acquisition_values[name] = acquisition
        refs["sourceUpgradeArtifacts"][name] = evidence.add("acquisition-" + name, acquisition)
        current[name]["sourceManifestSHA256"] = pins[key]
        current[name]["testsRun"] = 9 + offset
        current[name]["qualification"] = q
    qualifications = {name: value["qualification"] for name, value in current.items()}
    artifact_acquisitions = {name: asset(evidence.raw[refs["sourceUpgradeArtifacts"][name]]) for name in names}
    installed = {name: {"directory": "/home/runner/work/_temp/sol-native-recovery/operator/native-upgrades/"
        + pins["native-bridge"] + "/" + {"nativeBridge": "native", "tail": "tail", "finalValidator": "final"}[name],
        "manifestSHA256": pins[key]} for name, key in names.items()}
    publication = {"schema": "sol-host-workflow-publication-readback-r15", "workflowSource": host["workflowSource"],
        "branch": host["branch"], "operatorSource": "6465a0241d1ea7c1fba6343dac84466c52cc6a37",
        "operatorHead": "6465a0241d1ea7c1fba6343dac84466c52cc6a37", "sourceManifests": old,
        "pushed": True, "nativeInputSubmitted": False}
    publication_raw = encoded(publication)
    publication_ref = evidence.add("original-publication", publication_raw)
    refs["originalHostPublication"] = publication_ref
    native_packet = {"jobID": current["nativeBridge"]["jobID"], "evidence": {}}
    native_results = evidence.raw[refs["sourceQualifications"]["nativeBridge"]["results"]]
    for key in ("run", "jobs", "roster", "runMetadata", "results", "log"):
        evidence_raw = native_results if key == "results" else encoded({"nativeQualificationEvidence": key})
        native_packet["evidence"][key] = asset(evidence_raw)
    refs["sourceQualifications"]["nativeBridge"].update({key: evidence.add("native-q-" + key,
        unpack(value)) for key, value in native_packet["evidence"].items() if key != "results"})
    authority_bundle_ref = evidence.add("authority-bundle", {"qualification": native_packet})
    refs["authorityBundle"] = authority_bundle_ref
    first_observation = {"eventPrefix": {"sha256": "5" * 64, "throughSequence": 7798},
        "guard": {"credentialCurrent": {"process": {"pid": 111, "startTimeTicks": 222}}}}
    refs["firstReviewObservation"] = evidence.add("first-observation", first_observation)
    marker_raw = encoded({"original": "unchanged"})
    refs["originalMarker"] = evidence.add("original-marker", marker_raw)
    state = {"workCardHash": "6" * 64}
    bindings = {"planRevisionID": "plan", "contextRecordID": "context", "contextHash": "7" * 64,
        "validationRecordID": "validation"}
    case = {"head": "8" * 40, "tree": "9" * 40}
    before = {"parentHead": 7798, "pendingInputs": 0, "active": {}, "eventPrefix": first_observation["eventPrefix"],
        "runtimeProcess": {"pid": 111, "startTimeTicks": 222}, "caseHEAD": case["head"], "caseTree": case["tree"],
        "workCardHash": state["workCardHash"], **bindings}
    receipt = {"schema": "sol-native-operator-upgrade-installation-r15", "executionHost": host,
        "runtimeRevision": "541ca9da4779a96a11eb6e0df36ec3c9aaf14127", "sourceCommit": commit,
        "sourceManifests": pins, "nativeInputSubmitted": False, "runtimeRestarted": False,
        "caseChanged": False, "credentialChanged": False, "sourceInstallDirectoryCreatedExclusively": True,
        "symlinksAbsent": True, "originalInstalledNativeManifestSHA256": old["native-bridge"],
        "originalPublicationSHA256": sha(publication_raw), "before": before, "after": copy.deepcopy(before),
        "originalMarker": {"path": "/synthetic/round/review-phase/attempt.json", "sha256": sha(marker_raw),
            "beforeSHA256": sha(marker_raw), "afterSHA256": sha(marker_raw)}, "installed": {}}
    for name, key in names.items():
        actual = package_external[name] if name != "finalValidator" else {
            "files": package.sourceBuffers, "manifestRaw": package.sourceManifestRaw}
        item = dict(installed[name], directoryMode=448,
            files=[{"path": path, "bytes": len(raw), "sha256": sha(raw), "mode": 256}
                   for path, raw in sorted(actual["files"].items())],
            sourceManifest={"path": "source-manifest.json", "bytes": len(actual["manifestRaw"]),
                "sha256": pins[key], "mode": 256})
        receipt["installed"][name] = item
    installation_raw = encoded(receipt)
    refs["sourceUpgradeInstallation"] = evidence.add("installation", installation_raw)
    original_review = {"phase": "review", "schema": "synthetic-original-review"}
    bound = {"state": state, "authority": {"bindings": bindings, "originalMarkerSHA256": sha(marker_raw)},
        "review": {"previousPreparation": asset(encoded(original_review))},
        "campaign": {"restoration": {"case": case}}}
    upgrade = {"schema": "sol-native-operator-upgrade-r15", "executionHost": host,
        "runtimeRevision": "541ca9da4779a96a11eb6e0df36ec3c9aaf14127", "originalPublication": asset(publication_raw),
        "originalSourceManifests": old, "sourceCommit": commit, "branch": "sol-v11-operators",
        "sourceManifests": pins, "qualifications": qualifications, "installed": installed,
        "artifactAcquisitions": artifact_acquisitions,
        "installationReceipt": asset(installation_raw), "nativeQualification": asset(encoded(native_packet)),
        "nativeInputSubmitted": False, "runtimeRestarted": False, "originalMarkersPreserved": True,
        "originalPolicySourceManifestSHA256": old["native-bridge"]}
    refs["sourceUpgrade"] = evidence.add("source-upgrade", upgrade)
    return package, refs, evidence, host, current, bound, old


class SourceUpgradeTests(unittest.TestCase):
    def test_exact_upgrade_and_original_publication_fixture_passes(self):
        package, refs, evidence, host, current, bound, old = upgrade_fixture()
        # The original source identity remains pinned to the old graph; the new
        # authority uses only the separately installed native bridge.
        bound["authority"]["sourceManifestSHA256"] = package.external["nativeBridge"]["manifestSHA256"]
        result = T.source_upgrade(package, refs, evidence, host, current, bound)
        self.assertEqual(result["sourceManifests"]["native-bridge"], "1" * 64)
        self.assertFalse(result["originalPublicationRelabeled"])
        self.assertEqual(old["native-bridge"], "aede72be56cab2948c662caa840ff0989ed7272508426425f8428810f43195a5")

    def test_missing_original_publication_crosslink_is_rejected(self):
        package, refs, evidence, host, current, bound, _ = upgrade_fixture()
        del refs["originalHostPublication"]
        with self.assertRaises((ValueError, KeyError)):
            T.source_upgrade(package, refs, evidence, host, current, bound)

    def test_changed_original_marker_is_rejected_by_upgrade_validation(self):
        package, refs, evidence, host, current, bound, _ = upgrade_fixture()
        evidence.add(refs["originalMarker"], encoded({"original": "changed after installation"}))
        with self.assertRaises(ValueError):
            T.source_upgrade(package, refs, evidence, host, current, bound)

    def test_tampered_installed_source_and_ci_acquisition_refs_are_rejected(self):
        package, refs, evidence, host, current, bound, _ = upgrade_fixture()
        upgrade_id = refs["sourceUpgrade"]
        upgrade = evidence.json(upgrade_id)
        upgrade["installed"]["tail"]["manifestSHA256"] = "f" * 64
        evidence.add(upgrade_id, upgrade)
        with self.assertRaises(ValueError):
            T.source_upgrade(package, refs, evidence, host, current, bound)

        package, refs, evidence, host, current, bound, _ = upgrade_fixture()
        acquisition_id = refs["sourceUpgradeArtifacts"]["nativeBridge"]
        acquisition = evidence.json(acquisition_id)
        acquisition["archive"]["sha256"] = "e" * 64
        evidence.add(acquisition_id, acquisition)
        with self.assertRaises(ValueError):
            T.source_upgrade(package, refs, evidence, host, current, bound)


if __name__ == "__main__":
    unittest.main()
