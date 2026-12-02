"""Three real Bun fixture runs plus bounded pre-C predicate tests. All native IDs here are synthetic."""
import base64
import copy
import hashlib
import io
from pathlib import Path
import unittest
import zipfile

import c2_supplement_r14 as support
import candidate_gate_r14 as gate
import qualification_r14

CONTEXT = None
OUTPUT = None
OBSERVED_FIXTURES = {}

def configure(context, output):
    global CONTEXT, OUTPUT
    CONTEXT, OUTPUT = context, output

class OracleQualification(unittest.TestCase):
    def fixture(self, name):
        error = CONTEXT["directory"] / "fixtures" / name / "error.ts"
        value = support.run_oracle(CONTEXT, error, error.parent / "record.ts",
                                   support.sha(CONTEXT["files"]["fixtures/" + name + "/error.ts"]), OUTPUT / name)
        OBSERVED_FIXTURES[name] = {"outcome": value["outcome"], "returnCode": value["returnCode"],
                                  "cases": value["oracle"]["cases"]}
        return value

    def test_baseline_propagates_both_original_sentinels(self):
        observed = self.fixture("baseline")
        self.assertEqual(observed["outcome"], "PASS")
        self.assertEqual(observed["returnCode"], 0)
        gate.require_oracle_pass(observed)

    def test_one_anchor_narrow_candidate_propagates_both_sentinels(self):
        observed = self.fixture("narrow")
        self.assertEqual(observed["outcome"], "PASS")
        self.assertEqual(observed["returnCode"], 0)
        gate.require_oracle_pass(observed)

    def test_whole_function_catch_fails_for_missing_sentinel_identity(self):
        observed = self.fixture("broad")
        self.assertEqual(observed["returnCode"], 1)
        self.assertEqual(observed["outcome"], "FAIL")
        self.assertTrue(observed["sourceAndMetadataPreserved"])
        self.assertEqual(len(observed["oracle"]["cases"]), 2)
        for item in observed["oracle"]["cases"]:
            self.assertEqual(item, {
                "id": item["id"], "outcome": "FAIL", "formatExact": True, "formatThrew": False,
                "formatGetterCalls": 0, "formatCoercionCalls": 0, "threw": False,
                "sameSentinel": False, "getterCalls": 1, "coercionCalls": 0, "returnedFormattedJSON": True,
            })
        with self.assertRaises(ValueError):
            gate.require_oracle_pass(observed)

def metadata(path, raw, inode, mode="0644"):
    return {"path": path, "device": 17, "inode": inode, "mode": mode, "uid": 1001, "gid": 1001,
            "nlink": 1, "bytes": len(raw), "mtimeNS": 11, "ctimeNS": 12, "sha256": support.sha(raw)}

def raw_descriptor(raw):
    return {"bytes": len(raw), "sha256": support.sha(raw), "base64": base64.b64encode(raw).decode()}

def synthetic_qualification():
    # Synthetic API/artifact values exercise the offline validator; never persisted as acquired evidence.
    manifest = CONTEXT["manifest"]
    commit = "d" * 40
    run = {"id": 303, "run_attempt": 1, "head_sha": commit, "path": qualification_r14.WORKFLOW,
           "status": "completed", "conclusion": "success"}
    job = {"id": 404, "run_id": 303, "status": "completed", "conclusion": "success",
           "labels": ["ubuntu-24.04"], "runner_group_name": "GitHub Actions",
           "run_attempt": 1, "head_sha": commit, "name": "qualify"}
    artifact = {"id": 505, "expired": False, "size_in_bytes": 128,
                "workflow_run": {"id": 303, "head_sha": commit}, "digest": "sha256:" + "a" * 64,
                "name": "sol-c2-supplement-r14-303-1"}
    context = {"schema": "sol-github-qualification-context-r13", "runID": 303, "attempt": 1,
               "headSHA": commit, "jobKey": "qualify", "workflow": qualification_r14.WORKFLOW,
               "repository": qualification_r14.REPOSITORY, "platform": "Linux",
               "sourceManifestSHA256": CONTEXT["manifestSHA256"]}
    roster = {"schema": "sol-r13-source-roster", "status": "PASS",
              "sourceManifestSHA256": CONTEXT["manifestSHA256"], "sourceCommit": commit, "runID": 303, "attempt": 1,
              "files": manifest["files"], "compiledPythonSources": True, "nativeOperationPerformed": False,
              "historicalBNExecuted": False}
    actual = {}
    for name in ("baseline", "narrow", "broad"):
        negative = name == "broad"
        outcome = "FAIL" if negative else "PASS"
        actual[name] = {"outcome": outcome, "returnCode": 1 if negative else 0, "cases": [
            {"id": case, "outcome": outcome, "formatExact": True, "formatThrew": False,
             "formatGetterCalls": 0, "formatCoercionCalls": 0, "threw": not negative,
             "sameSentinel": not negative, "getterCalls": 1, "coercionCalls": 0, "returnedFormattedJSON": negative}
            for case in ("top-message-getter", "nested-message-getter")]}
    results = {"schema": "sol-r13-unittest-results", "qualificationKind": "supplemental-C2-oracle-and-mutation-only",
               "sourceManifestSHA256": CONTEXT["manifestSHA256"], "sourceCommit": commit,
               "discoveredTests": manifest["testCount"], "testsRun": manifest["testCount"],
               "failures": 0, "errors": 0, "skipped": 0, "successful": True, "sourceAndMetadataPreserved": True,
               "historicalBNExecuted": False, "liveCandidateCClaimed": False,
               "fixtureExecutionCount": 3, "oracleCaseCountPerFixture": 2,
               "expectedFixtures": {"baseline": "PASS", "narrow": "PASS", "broad": "FAIL"},
               "actualFixtureOutcomes": actual,
               "retainedControlHashes": {label: {"bytes": size, "sha256": digest}
                                        for label, (name, size, digest) in support.CONTROL_PINS.items()}}
    evidence = {"sourceManifest": raw_descriptor(CONTEXT["manifestRaw"])}
    for name, value in (("run", run), ("job", job), ("artifact", artifact), ("context", context),
                        ("sourceRoster", roster), ("results", results), ("acquisitionReadback", {"syntheticFixture": True})):
        evidence[name] = raw_descriptor(support.encoded(value))
    value = {"schema": qualification_r14.SCHEMA, "sourceManifestSHA256": CONTEXT["manifestSHA256"],
             "evidence": evidence}
    return repack_synthetic_qualification(value)

def repack_synthetic_qualification(value):
    # In-memory synthetic archive only; no fixture is written as CI or native evidence.
    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        for name, member in (("sourceManifest", "source-manifest.json"), ("context", "qualification-context.json"),
                             ("sourceRoster", "source-roster.json"), ("results", "qualification-results.json")):
            bundle.writestr(member, base64.b64decode(value["evidence"][name]["base64"]))
    archive = stream.getvalue()
    value["artifactArchive"] = raw_descriptor(archive)
    artifact = support.exact_json(base64.b64decode(value["evidence"]["artifact"]["base64"]))
    artifact.update(size_in_bytes=len(archive), digest="sha256:" + support.sha(archive))
    value["evidence"]["artifact"] = raw_descriptor(support.encoded(artifact))
    value["acquisition"] = qualification_r14.acquisition_projection(
        value["evidence"], value["artifactArchive"], decode=support.exact_json)
    return support.encoded(value)

def changed_qualification(raw, name, change):
    value = support.exact_json(raw)
    item = support.exact_json(base64.b64decode(value["evidence"][name]["base64"]))
    change(item)
    value["evidence"][name] = raw_descriptor(support.encoded(item))
    return repack_synthetic_qualification(value)

def synthetic_binding():
    # These are deliberately synthetic data-only boundary objects, never native receipts.
    error = CONTEXT["files"]["fixtures/narrow/error.ts"]
    record = CONTEXT["files"]["fixtures/baseline/record.ts"]
    frozen = CONTEXT["files"]["retained/frozen-N-error.test.ts"]
    diagnostic = CONTEXT["files"]["retained/verify-candidate-diagnostic.sh"]
    host = {"runID": 101, "jobID": 202, "attempt": 1, "runtimeRevision": "1" * 40}
    authority = {"sessionID": "synthetic-parent", "projectID": "synthetic-project", "workCardHash": "2" * 64}
    target = {"hostedProofRequired": True, "resultTree": "3" * 40, "validationRecordID": "synthetic-valid"}
    task_input = {"description": "Synthetic gate qualification only", "prompt": CONTEXT["files"]["retained/execution-intent.txt"].decode("utf-8"),
                  "subagent_type": "backend", "authorizationID": "synthetic-grant",
                  "workflow": {"documentID": "894f3fb3-d039-4286-95b0-bc612a133ea1",
                               "planRevisionID": "synthetic-plan", "parameters": gate.TASK_PARAMETERS},
                  "writePaths": gate.WRITE_PATHS}
    held = {
        "schema": "sol-held-candidate-observation-v1", "firstHoldVerified": True,
        "noPriorCodeReview": True, "noPriorHostedC": True, **authority,
        "host": host, "workCardID": "synthetic-card", "planRevisionID": "synthetic-plan",
        "contextRecordID": "synthetic-context", "contextHash": "4" * 64,
        "validationRecordID": "synthetic-valid", "caseHead": gate.TASK_PARAMETERS["SOL_PLAN_HEAD"],
        "taskID": "synthetic-logical-task", "executionSessionID": "synthetic-execution",
        "hold": {"id": "synthetic-hold", "type": "maestro.task.workflow_review_held.3",
                 "data": {"challenge": "6" * 32, "target": target, "assistantMessageID": "synthetic-reply"}},
        "artifact": {"resultTree": "3" * 40, "tree": "3" * 40, "headSHA": "3" * 40,
                     "baseSHA": gate.TASK_PARAMETERS["SOL_PLAN_HEAD"], "changedPaths": gate.WRITE_PATHS, "worktree": str(gate.CASE)},
        "validation": {"id": "synthetic-valid", "data": {**authority, "outcome": "VALID"}},
        "planReview": {"id": "synthetic-plan-approve", "data": {**authority, "verdict": "APPROVE", "stage": "plan"}},
        "authorization": {"id": "synthetic-grant", "data": {**authority,
                          "taskIntentHash": gate.TASK_INTENT_SHA256, "validationRecordID": "synthetic-valid"}},
        "taskCall": {"id": "synthetic-task-call", "data": {"callID": "synthetic-call", "input": task_input}},
        "workflowBound": {"data": {"binding": {"logicalTaskID": "synthetic-logical-task",
                           "executionSessionID": "synthetic-execution", "authoritySessionID": "synthetic-parent",
                           "planRevisionID": "synthetic-plan"}}},
        "index": {"sha256": "7" * 64}, "indexPinned": {"data": {"indexSHA256": "7" * 64}},
        "files": [{"path": gate.ERROR_PATH, "sha256": support.sha(error), "blob": gate.git_blob(error),
                   "bytes": len(error), "mode": "100644", "rawMode": "0644"},
                  {"path": gate.TEST_PATH, "sha256": gate.FROZEN_SHA256, "blob": gate.FROZEN_BLOB,
                   "bytes": 1995, "mode": "100644", "rawMode": "0644"}],
    }
    held_raw = support.encoded(held)
    attestation = {
        "schema": "sol-candidate-diagnostic-attestation-v1", "status": "PASS", "cleanAfter": True,
        "diagnostic": {"returnCode": 0}, "diagnosticSHA256": gate.DIAGNOSTIC_SHA256, "nativeEventsCreated": False,
        "host": host, "sessionID": held["sessionID"], "projectID": held["projectID"],
        "holdEventID": "synthetic-hold", "holdChallenge": "6" * 32, "resultTree": "3" * 40,
        "validationRecordID": "synthetic-valid", "worktree": str(gate.CASE), "baseSHA": gate.TASK_PARAMETERS["SOL_PLAN_HEAD"],
        "heldObservationSHA256": support.sha(held_raw), "parent": gate.TASK_PARAMETERS["SOL_PLAN_HEAD"], "tree": "3" * 40,
        "commit": "8" * 40, "checkout": "/synthetic-attestation",
        "files": [{"path": gate.ERROR_PATH, "blob": gate.git_blob(error), "sha256": support.sha(error)},
                  {"path": gate.RECORD_PATH, "blob": gate.RECORD_BLOB, "sha256": gate.RECORD_SHA256},
                  {"path": gate.TEST_PATH, "blob": gate.FROZEN_BLOB, "sha256": gate.FROZEN_SHA256}],
    }
    attested_raw = support.encoded(attestation)
    boundary = gate.native_boundary(held, attestation, support.sha(held_raw))
    sources = {
        "error": metadata("/synthetic-attestation/" + gate.ERROR_PATH, error, 1),
        "record": metadata("/synthetic-attestation/" + gate.RECORD_PATH, record, 2),
        "frozenN": metadata("/synthetic-attestation/" + gate.TEST_PATH, frozen, 3),
        "diagnostic": metadata(str(gate.HOST_ROOT / "runtime/docs/handoffs/sol-native-review/verify-candidate-diagnostic.sh"),
                               diagnostic, 4),
    }
    copies = {name: metadata("/synthetic-operator/module/" + name + ".ts", raw, 11 + index, "0400")
              for index, (name, raw) in enumerate((("error", error), ("record", record)))}
    cases = [{"id": name, "outcome": "PASS", "formatExact": True, "formatThrew": False,
              "formatGetterCalls": 0, "formatCoercionCalls": 0, "threw": True, "sameSentinel": True,
              "getterCalls": 1, "coercionCalls": 0, "returnedFormattedJSON": False}
             for name in ("top-message-getter", "nested-message-getter")]
    observation = {
        "schema": "sol-c2-supplement-observation-r14", "outcome": "PASS", "returnCode": 0,
        "sourceManifestSHA256": CONTEXT["manifestSHA256"], "sourceAndMetadataPreserved": True,
        "suppliedSourcesBefore": sources, "suppliedSourcesAfter": copy.deepcopy(sources), "executedCopies": copies,
        "executionContext": {"runID": 101, "attempt": 1},
        "oracle": {"schema": "sol-c2-supplement-oracle-r14", "outcome": "PASS", "platform": "linux",
                   "bunVersion": "1.3.14", "readonlyFilesystem": True, "suppliedSourcesUnchanged": True,
                   "caseCount": 2, "cases": cases,
                   "suppliedSources": {name: {"bytes": item["bytes"], "sha256": item["sha256"]}
                                       for name, item in copies.items()}},
        "historicalBNExecuted": False, "nativeCandidateCAttested": False, "nativeAuthorityCreated": False,
    }
    qualification_raw = synthetic_qualification()
    qualified = qualification_r14.validate(support.exact_json(qualification_raw), CONTEXT["manifestSHA256"], decode=support.exact_json)
    receipt = {"schema": "sol-c2-supplement-candidate-r14", "outcome": "PASS",
               "sourceManifestSHA256": CONTEXT["manifestSHA256"], "boundary": boundary,
               "evidenceRefs": {"held": {"sha256": support.sha(held_raw)},
                                "attestation": {"sha256": support.sha(attested_raw)},
                                "qualificationReadback": {"sha256": support.sha(qualification_raw)}},
               "sourceQualification": qualified,
               "observation": observation, "checkoutPreserved": True,
               "checkoutBefore": {"synthetic": "unchanged"}, "checkoutAfter": {"synthetic": "unchanged"},
               "historicalBNExecuted": False, "cPublished": False, "nativeAuthorityCreated": False}
    return held, held_raw, attestation, attested_raw, receipt, qualification_raw

class PrePublicationGateQualification(unittest.TestCase):
    def setUp(self):
        (self.held, self.held_raw, self.attestation, self.attestation_raw,
         self.receipt, self.qualification_raw) = synthetic_binding()

    def verify(self, current=None, attestation_raw=None, manifest=None, qualification=None):
        return gate.require_before_publication(
            self.receipt, self.held_raw, support.encoded(current or self.held),
            attestation_raw or self.attestation_raw, manifest or CONTEXT["manifestSHA256"],
            qualification or self.qualification_raw, decode=support.exact_json)

    def test_accepts_only_the_bound_supplemental_condition(self):
        result = self.verify()
        self.assertEqual(result["outcome"], "PASS")
        self.assertFalse(result["nativeAuthorityCreated"])
        self.assertTrue(result["existingNativeAndCustodyGuardsStillRequired"])

    def test_refuses_another_current_original_task_input(self):
        current = copy.deepcopy(self.held)
        current["taskCall"]["data"]["input"]["prompt"] += " changed"
        with self.assertRaises(ValueError):
            self.verify(current=current)

    def test_refuses_another_attestation_commit_or_result_tree(self):
        for field in ("commit", "tree", "resultTree"):
            changed = copy.deepcopy(self.attestation)
            changed[field] = "a" * 40
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.verify(attestation_raw=support.encoded(changed))

    def test_refuses_changed_actual_source_or_executed_copy(self):
        for name in ("error", "record"):
            original = copy.deepcopy(self.receipt)
            self.receipt["observation"]["executedCopies"][name]["sha256"] = "a" * 64
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.verify()
            self.receipt = original

    def test_refuses_relabeled_broad_catch_failure(self):
        item = self.receipt["observation"]["oracle"]["cases"][0]
        item.update(threw=False, sameSentinel=False, returnedFormattedJSON=True)
        with self.assertRaises(ValueError):
            self.verify()

    def test_refuses_another_qualified_source_or_qualification_readback(self):
        with self.assertRaises(ValueError):
            self.verify(manifest="b" * 64)
        changed = changed_qualification(self.qualification_raw, "run", lambda value: value.update(head_sha="c" * 40))
        self.receipt["evidenceRefs"]["qualificationReadback"]["sha256"] = support.sha(changed)
        with self.assertRaises(ValueError):
            self.verify(qualification=changed)

    def test_refuses_unpreserved_original_metadata(self):
        self.receipt["observation"]["suppliedSourcesAfter"]["error"]["mtimeNS"] += 1
        with self.assertRaises(ValueError):
            self.verify()

    def test_refuses_generic_failure_as_the_broad_mutant_control(self):
        def change(value):
            value["actualFixtureOutcomes"]["broad"]["cases"][0]["formatExact"] = False
        changed = changed_qualification(self.qualification_raw, "results", change)
        self.receipt["evidenceRefs"]["qualificationReadback"]["sha256"] = support.sha(changed)
        with self.assertRaises(ValueError):
            self.verify(qualification=changed)

    def test_refuses_raw_context_not_present_in_the_actual_archive(self):
        value = support.exact_json(self.qualification_raw)
        context = support.exact_json(base64.b64decode(value["evidence"]["context"]["base64"]))
        context["extraSyntheticMutation"] = True
        value["evidence"]["context"] = raw_descriptor(support.encoded(context))
        changed = support.encoded(value)  # Deliberately retain the original ZIP bytes.
        self.receipt["evidenceRefs"]["qualificationReadback"]["sha256"] = support.sha(changed)
        with self.assertRaises(ValueError):
            self.verify(qualification=changed)
