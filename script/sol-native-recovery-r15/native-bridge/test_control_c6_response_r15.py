"""Focused regressions for C6 response bindings and its source-derived adapter."""
import copy
from pathlib import Path
import subprocess
import tempfile
import types
import unittest
from unittest import mock

import bridge_common_r15 as b
import bridge_guard_r15 as G
import bridge_control_addendum_r15 as control
import c6_control_addendum_r15 as adapter


HOST = {"runID": 9001, "jobID": 9002, "attempt": 1,
        "workflowSource": "c" * 40, "branch": "synthetic-control-addendum"}
PROOF_SHA = "d" * 64
SOURCE_SHA = "e" * 64
PLAN_ID = "evt_maestro_plan_revision_" + "a" * 64
CATALOG_EVENT = "evt_synthetic_catalog_call"


def documentary_validate(readback_raw, bindings, head, tree):
    return {"result": "PASS", "bindings": bindings, "head": head, "tree": tree}


def checked_proof():
    publication = {
        "documentID": "5f9a2c3e-1b7d-4a8c-9e0f-123456789abc",
        "activeVersionID": "7a1c3e5f-2b8d-4c9e-a0f1-23456789abcd",
        "projectID": "6d2de99a197af9c167f4291bc31321b4dd341c0c",
        "immutableVersionBodyChecksum": "1" * 64,
        "livePublicationChecksum": "2" * 64,
    }
    return {
        "documentID": publication["documentID"],
        "publishedVersionID": publication["activeVersionID"],
        "publication": publication,
        "planRevisionID": PLAN_ID,
        "contextRecordID": "evt_maestro_context_" + "b" * 64,
        "revisionHash": "c" * 64,
        "contextHash": "f" * 64,
        "sourceManifestSHA256": SOURCE_SHA,
        "proofSHA256": PROOF_SHA,
        "authoredSprintSHA256": "3" * 64,
        "materialization": {"schemaIdentifier": "RelaySprint.Sprint", "digest": "4" * 64,
                            "byteLength": 25389},
        "executionHost": HOST,
        "catalogAfterSeq": b.BASELINE,
        "catalogCallEventID": CATALOG_EVENT,
    }


def response_env(checked):
    prefix_raw = b.encoded({"throughSequence": b.BASELINE})
    proof_raw = b.encoded({"currentPrefix": b.asset(prefix_raw)})
    wrapper = b"synthetic pinned wrapper bytes"
    env = {
        "checkControlAddendumProof": mock.Mock(return_value=checked),
        "manifestSHA256": SOURCE_SHA,
        "files": {"run_c6_control_addendum_r15.sh": wrapper},
        "prepare": mock.Mock(),
        "contract": mock.Mock(),
        "campaign": {"raw": b.encoded({"synthetic": "campaign boundary"})},
    }
    env["prepare"].prepare_plan.return_value = {"synthetic": "archived plan"}
    env["prepare"].documentary_plan.return_value = {"synthetic": "documentary plan"}
    env["launch"] = mock.Mock()
    env["launch"].canonical.side_effect = b.encoded
    env["launch"].IDENTITY = ()
    return proof_raw, env


def partial_response(checked, env, *, before_sequence=b.BASELINE, after_parent=None):
    stage = {"adapterSHA256": "9" * 64, "metadata": {}}
    stage_raw = b.encoded(stage)
    launch = {"schema": "sol-c6-launch-environment-r14", "executionHost": HOST,
              "processBefore": {}, "processAfter": {}, "environment": {}}
    launch["environmentSHA256"] = b.sha(env["launch"].canonical(launch["environment"]))
    launch_raw = b.encoded(launch)
    guard = {"schema": "sol-native-control-addendum-live-guard-r15",
             "executionHost": HOST, "sourceManifestSHA256": SOURCE_SHA,
             "controlSourceManifestSHA256": SOURCE_SHA, "proofSHA256": PROOF_SHA,
             "parentHead": before_sequence, "active": {}, "pendingInputs": 0}
    attempt = {"schema": "sol-control-addendum-c6-attempt-r15", "state": "attempted",
               "automaticRetryAllowed": False, "executionHost": HOST,
               "sourceManifestSHA256": SOURCE_SHA, "controlProofSHA256": PROOF_SHA,
               "adapterStageSHA256": b.sha(stage_raw), "adapterSHA256": stage["adapterSHA256"],
               "wrapperSHA256": b.sha(env["files"]["run_c6_control_addendum_r15.sh"]),
               "launchSHA256": b.sha(launch_raw), "planRevisionID": checked["planRevisionID"],
               "catalogAfterSeq": checked["catalogAfterSeq"],
               "catalogCallEventID": checked["catalogCallEventID"],
               "beforeSequence": before_sequence, "before": guard}
    attempt_raw = b.encoded(attempt)
    after = None if after_parent is None else dict(guard, parentHead=after_parent)
    value = {"schema": "sol-control-addendum-c6-response-r15", "state": "passed",
             "executionHost": HOST, "sourceManifestSHA256": SOURCE_SHA,
             "controlProofSHA256": PROOF_SHA, "executionAuthorityCreated": False,
             "nativeInputSubmitted": False, "c2Delivery": {},
             "attemptSHA256": b.sha(attempt_raw), "adapterStageSHA256": b.sha(stage_raw),
             "adapterSHA256": stage["adapterSHA256"], "launchSHA256": b.sha(launch_raw),
             "parentHead": before_sequence, "beforeAttempt": guard, "before": guard,
             "attempt": b.asset(attempt_raw), "adapterStage": b.asset(stage_raw),
             "launchEnvironment": b.asset(launch_raw), "stdout": b.asset(b.encoded({})),
             "readback": b.asset(b"synthetic readback"), "binding": {},
             "delivery": b.asset(b.encoded({})), "finished": b.asset(b.encoded({})),
             "originalFixtures": {}, "controlReviewerDelivery": {}}
    if after is not None:
        value["after"] = after
    return value


class ControlC6ResponseTests(unittest.TestCase):
    def test_c6_readback_binding_supplies_the_qualified_reviewer_output_directory(self):
        checked = checked_proof()
        fixture = Path(__file__).parents[2] / "sol-v11-transport-materializer-r13" / "qualified"
        originals = {name: (fixture / name).read_bytes() for name in adapter.SOURCE_PINS}
        proof_raw = b.encoded({"catalog": b.asset(b.encoded({
            "call": {"id": "evt_catalog_call"}, "success": {"id": "evt_catalog_success"}}))})
        env = {"checkControlAddendumProof": mock.Mock(return_value=checked),
               "controlC6Adapter": adapter,
               "nativeModules": {"c6_evidence_v5": types.SimpleNamespace(
                   SOURCE_PINS={name: ("pin", sha) for name, sha in adapter.SOURCE_PINS.items()},
                   validate_readback=documentary_validate)}}

        result = control.bind_c6_readback(b"synthetic readback", proof_raw, originals,
                                          adapter.build_c6_adapter(adapter.RUNTIME_HEAD, originals, checked)["metadata"], env)

        self.assertEqual(result["bindings"]["reviewerReadableOutputDirectory"],
                         b.ROOT + "/data/orchestra/tool-output")
        self.assertEqual(result["result"], "PASS")

    def test_observe_c6_refuses_changed_attempt_finished_launch_failure_and_nonterminal_without_rerun(self):
        checked = checked_proof()
        proof_raw = b.encoded({"currentPrefix": b.asset(b.encoded({"throughSequence": b.BASELINE}))})
        stage_raw = b.encoded({"schema": "sol-control-addendum-c6-adapter-stage-r15",
            "sourceManifestSHA256": control.RECOVERED_C6_PRODUCER, "proofSHA256": PROOF_SHA,
            "nativeInputSubmitted": False, "executionAuthorityCreated": False,
            "adapterSHA256": "9" * 64, "metadata": {}})
        launch_raw = b.encoded({"schema": "sol-c6-launch-environment-r14", "executionHost": HOST,
                                "processBefore": {}, "processAfter": {}, "environment": {}})
        original_launch_raw = launch_raw
        cases = ("changed-attempt", "changed-finished", "changed-launch", "failed", "nonterminal")
        for case in cases:
            with self.subTest(case=case), tempfile.TemporaryDirectory() as directory:
                launch_raw = original_launch_raw
                root = Path(directory)
                c6 = root / "operator/native-control-addendum-r15/c6"
                c6.mkdir(parents=True)
                attempt = {"schema": "sol-control-addendum-c6-attempt-r15", "state": "attempted",
                    "automaticRetryAllowed": False, "sourceManifestSHA256": control.RECOVERED_C6_PRODUCER,
                    "controlProofSHA256": PROOF_SHA, "adapterStageSHA256": b.sha(stage_raw),
                    "launchSHA256": b.sha(launch_raw), "beforeSequence": b.BASELINE,
                    "executionHost": HOST, "adapterSHA256": "9" * 64}
                if case == "changed-attempt":
                    attempt["controlProofSHA256"] = "0" * 64
                if case == "changed-launch":
                    launch_raw = b.encoded({"schema": "synthetic-launch", "environment": {"changed": True}})
                finished = dict(attempt, state="driver-exit-success", returnCode=0)
                if case == "changed-finished":
                    finished["sourceManifestSHA256"] = "0" * 64
                if case == "failed":
                    finished["state"] = "failed"
                attempt_raw = b.encoded(attempt)
                finished_raw = b.encoded(finished)
                stdout_raw = b.encoded({"readback": str(c6 / "missing-output/readback.json")})
                for name, raw in (("attempt.json", attempt_raw), ("finished.json", finished_raw),
                                  ("stdout.private.json", stdout_raw),
                                  ("stderr.private.log", b"")):
                    path = c6 / name
                    path.write_bytes(raw)
                    path.chmod(0o600)
                guard = types.SimpleNamespace(regular=G.regular)
                env = {"checkControlAddendumProof": mock.Mock(return_value=checked), "guard": guard,
                       "manifestSHA256": SOURCE_SHA, "controlInstalled": True}
                expected = b.BASELINE + 1 if case == "nonterminal" else b.BASELINE
                with mock.patch.object(b, "ROOT", str(root)), \
                     mock.patch.object(control, "RECOVERED_C6_ATTEMPT", b.sha(attempt_raw)), \
                     mock.patch.object(control, "RECOVERED_C6_FINISHED", b.sha(finished_raw)), \
                     mock.patch.object(control, "RECOVERED_C6_STDOUT", b.sha(stdout_raw)), \
                     mock.patch.object(subprocess, "run", side_effect=AssertionError("C6 driver must not rerun")):
                    with self.assertRaisesRegex(ValueError,
                            "Actual retained successful attempt and finished evidence required"):
                        control.observe_c6(proof_raw, stage_raw, launch_raw, root / "transport", env,
                                           expected=expected)
    def test_rejects_response_from_another_control_source_or_proof(self):
        checked = checked_proof()
        proof_raw, env = response_env(checked)
        base = {"schema": "sol-control-addendum-c6-response-r15", "state": "passed",
                "executionHost": HOST, "sourceManifestSHA256": SOURCE_SHA,
                "controlProofSHA256": PROOF_SHA,
                "executionAuthorityCreated": False, "nativeInputSubmitted": False}

        for field, value in (("sourceManifestSHA256", "0" * 64),
                             ("controlProofSHA256", "1" * 64)):
            with self.subTest(field=field):
                changed = dict(base, **{field: value})
                with self.assertRaisesRegex(ValueError, "Exact passed new-generation C6 receipt"):
                    control.check_c6_response(b.encoded(changed), proof_raw, env)
        env["checkControlAddendumProof"].assert_called()
        env["prepare"].prepare_plan.assert_not_called()

    def test_requires_an_after_postguard_bound_to_the_same_current_prefix(self):
        checked = checked_proof()
        proof_raw, env = response_env(checked)
        value = partial_response(checked, env)
        with self.assertRaises(KeyError):
            control.check_c6_response(b.encoded(value), proof_raw, env)

        value = partial_response(checked, env, after_parent=b.BASELINE + 1)
        with self.assertRaisesRegex(ValueError, "Each C6 boundary must retain its actual guarded host and idle prefix"):
            control.check_c6_response(b.encoded(value), proof_raw, env)

    def test_recomputes_the_adapter_from_pinned_original_sources_and_rejects_stale_catalog_prefix(self):
        fixture = Path(__file__).parents[2] / "sol-v11-transport-materializer-r13" / "qualified"
        originals = {name: (fixture / name).read_bytes() for name in adapter.SOURCE_PINS}
        proof = checked_proof()
        rebuilt = adapter.build_c6_adapter(adapter.RUNTIME_HEAD, originals, proof)
        self.assertEqual(adapter.reverse_c6_adapter(rebuilt), originals)
        self.assertEqual(rebuilt["metadata"]["publication"]["proofSHA256"], PROOF_SHA)

        checked = checked_proof()
        proof_raw, env = response_env(checked)
        response = partial_response(checked, env, before_sequence=b.BASELINE + 1)
        with self.assertRaisesRegex(ValueError, "Actual exclusive C6 attempt bindings differ"):
            control.check_c6_response(b.encoded(response), proof_raw, env)


if __name__ == "__main__":
    unittest.main()
