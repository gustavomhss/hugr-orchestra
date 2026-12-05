"""Relevant new Final R15 seams. All generated evidence is explicitly synthetic."""
import copy
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import tempfile
import types
import unittest
from unittest import mock

import validate_final_return_r15 as M
import r15_test_fixtures as F
import control_addendum_evidence as AE


class CurrentAuthorityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.package = F.load()
    def setUp(self):
        self.x = F.CurrentFixture(self.package, self.addCleanup)

    def test_full_current_owner_six_field_task_and_h3_checks_are_real(self):
        result, bound, owner, provenance = self.x.check()
        self.assertEqual(bound["authority"], self.x.h.f.authority)
        self.assertEqual(owner, self.x.owner)
        self.assertEqual(provenance["executionHost"], self.x.host)
        self.assertEqual(result["c6ValidationReviewHost"], self.x.host)
        self.assertEqual(result["planCurrentOrigin"], self.x.b.PLAN_SOURCE_HOST)
        self.assertNotEqual(result["c6ValidationReviewHost"], result["planCurrentOrigin"])
        self.assertFalse(result["historicalR14PlanC6ValidationReusedAsCurrent"])
        self.assertEqual(result["nativeAuthority"]["taskID"], self.x.held["taskID"])
        self.assertEqual(set(result["currentReadbacks"]), {"firstDispatch", "heldObservation"})
        wrong_dispatch = copy.deepcopy(self.x.dispatch)
        wrong_dispatch["authority"]["decision"]["data"]["methodVersion"] = "owner-execution-sol-native-scope-v1"
        dispatch_id = self.x.refs["firstDispatch"]
        original_dispatch = self.x.evidence.raw[dispatch_id]
        self.x.evidence.add(dispatch_id, self.x.b.encoded(wrong_dispatch))
        try:
            with self.assertRaisesRegex(ValueError, "Actual decision is not"):
                self.package.r15_authority_evidence.native_authority(
                    self.package, self.x.links, self.x.evidence, self.x.observation,
                    self.x.completion, self.x.host, self.package.handoffBridge["operatorSHA256"], bound["state"])
        finally:
            self.x.evidence.add(dispatch_id, original_dispatch)
        guard = self.x.held["r15CurrentGuard"]
        held_runtime = guard["runtime"]
        native_binary = bound["campaign"]["restoration"]["runtime"]["nativeBinary"]
        gate = guard["coldGateSHA256"]
        runtime = {"process": held_runtime["process"], "nativeBinary": held_runtime["nativeBinary"],
                   "coldGateSHA256": gate, "existingProcessOnly": True}
        check_runtime = self.package.r15_tail_evidence.check_runtime
        V = self.package.historical.support.base
        check_runtime(V, runtime, held_runtime, native_binary, gate)
        for key in ("pid", "startTimeTicks"):
            with self.subTest(changed_process_field=key):
                other_process = dict(runtime["process"], **{key: runtime["process"][key] + 1})
                with self.assertRaisesRegex(ValueError, "existing native process/binary/gate attribution"):
                    check_runtime(V, dict(runtime, process=other_process), held_runtime, native_binary, gate)

    def test_fresh_native_factory_seeds_the_copied_handoff_from_exact_ledger_evidence(self):
        package = self.package
        seed = package.r15_authority_evidence.retained_bundle
        env = package.nativeEnv
        pin = package.external["nativeBridge"]["manifestSHA256"]
        refs, evidence = self.x.refs, self.x.evidence
        with mock.patch.dict(env):
            env.pop("campaign", None)
            fresh = package.handoff.bootstrap_handoff(env, pin)
            self.assertNotIn("campaign", fresh["env"])
            bundle = seed(package, refs, evidence)
            self.assertEqual(fresh["context"](bundle)["restorationProof"], self.x.bound["campaign"]["restoration"])
            evidence.add(refs["campaign"], self.x.b.encoded({"synthetic": "another campaign"}))
            with self.assertRaisesRegex(ValueError, "authority export or campaign differs"):
                seed(package, refs, evidence)

    def test_old_executor_cannot_be_used_as_current(self):
        with self.assertRaises(ValueError):
            self.package.r15_authority_evidence.checked_bundle(self.package, self.x.links, self.x.evidence,
                self.package.nativeEnv["common"].SOURCE_HOST, self.x.pins)

    def test_verified_control_plan_origin_is_the_current_execution_host(self):
        original = self.package.handoff.reconstruct
        def reconstruct(*args, **kwargs):
            bundle, bound = original(*args, **kwargs)
            current = bound["authority"]
            current["state"]["controlAddendum"] = {"qualified": True}
            current["planCurrentOrigin"] = current["executionHost"]
            return bundle, bound
        with mock.patch.object(self.package.handoff, "reconstruct", side_effect=reconstruct):
            _, bound = self.package.r15_authority_evidence.checked_bundle(
                self.package, self.x.links, self.x.evidence, self.x.host, self.x.pins)
        self.assertEqual(bound["authority"]["planCurrentOrigin"], self.x.host)

    def test_control_baseline_and_install_readbacks_bind_before_reconstruction(self):
        baseline, public_install = b'{"baseline":true}', b'{"publicInstall":true}'
        refs = {"nativeProof": "native-proof", "qualification": "qualification",
                "publication": "publication", "baseline": "baseline", "publicInstall": "public-install"}
        for name, raw in (("native-proof", b"native"), ("qualification", b"qualification"),
                          ("publication", b"publication"), ("baseline", baseline),
                          ("public-install", public_install)):
            self.x.evidence.add(name, raw)
        with mock.patch.dict(self.package.nativeEnv):
            M.bind_control_readbacks(self.package, {"r15": {"controlAddendum": refs}}, self.x.evidence)
            self.assertEqual(self.package.nativeEnv["readControlBaseline"](
                {"path": "/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/owner-baseline.json",
                 "sha256": self.x.evidence.hash("baseline"), "bytes": len(baseline)}), baseline)
            self.assertEqual(self.package.nativeEnv["readControlPublicInstall"](
                {"path": "/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/public-install-receipt.json",
                 "sha256": self.x.evidence.hash("public-install"), "bytes": len(public_install)}), public_install)

    def test_compact_handoff_readbacks_bind_only_exact_ledger_owner_bytes(self):
        evidence, refs = self.x.evidence, self.x.refs
        owner_raw = evidence.raw[refs["ownerPreparation"]]
        reference = self.package.handoff.preparation_reference(owner_raw)
        records = {"firstDispatch": self.x.dispatch, "heldObservation": self.x.held}
        for field, record in records.items():
            evidence.add(refs[field], self.x.b.encoded(dict(record, handoffPreparationReference=reference)))
        result, *_ = self.x.check()
        for field in records:
            self.assertEqual(result["currentReadbacks"][field]["handoffPreparationReference"], reference)
        wrong = dict(reference, bytes=reference["bytes"] + 1)
        evidence.add(refs["heldObservation"], self.x.b.encoded(dict(self.x.held, handoffPreparationReference=wrong)))
        with self.assertRaisesRegex(ValueError, "references different owner preparation bytes"):
            self.x.check()

    def test_actual_current_review_raw_cannot_be_replaced_by_history(self):
        self.x.evidence.add(self.x.refs["currentReview"], self.x.bound["campaign"]["history"]["validationRaw"])
        with self.assertRaises(ValueError):
            self.x.check()

    def test_actual_current_c6_raw_cannot_be_replaced_by_historical_c6(self):
        self.x.evidence.add(self.x.refs["c6Readback"],
            self.x.b.unpack(self.x.bound["campaign"]["history"]["c6"]["readback"]))
        with self.assertRaises(ValueError):
            self.x.check()

    def test_actual_current_state_cannot_be_replaced_by_the_old_card(self):
        self.x.evidence.add(self.x.refs["preparationState"], self.x.bound["campaign"]["history"]["state"])
        with self.assertRaises(ValueError):
            self.x.check()

    def test_a_new_attempt_cannot_claim_an_original_r14_admission_source(self):
        bad = copy.deepcopy(self.x.bundle)
        value = self.x.b.parsed(self.x.b.unpack(bad["phaseAttempts"]["validation"]))
        value["sourceManifestSHA256"] = self.package.nativeEnv["common"].VALIDATION_MANIFEST
        bad["phaseAttempts"]["validation"] = self.x.b.asset(self.x.b.encoded(value))
        self.x.evidence.add(self.x.refs["authorityBundle"], self.x.b.encoded(bad))
        with self.assertRaises(ValueError):
            self.x.check()

    def test_post_task_boundary_cannot_reuse_the_old_host_cold_proof(self):
        bad = copy.deepcopy(self.x.held)
        bad["r15CurrentGuard"]["credential"]["current"]["executionHost"] = self.package.nativeEnv["common"].SOURCE_HOST
        with self.assertRaises(ValueError):
            self.package.r15_authority_evidence.phase_readback(self.package, bad, self.x.bound, self.x.pins)

    def test_renewed_readback_requires_retained_evidence_and_replays_at_renewed_expiry(self):
        phase = self.package.r15_authority_evidence.phase_readback
        descriptor = {"sourceManifestSHA256": "a" * 64, "receiptSHA256": "b" * 64,
                      "qualificationSHA256": "c" * 64}
        bound = dict(self.x.bound, state=dict(self.x.bound["state"], credentialRenewal=descriptor))
        value = copy.deepcopy(self.x.held)
        recorded = value["r15CurrentGuard"]["credential"]
        expiry = self.x.bound["campaign"]["cold"]["candidateExpiresAtEpoch"] + 3600
        recorded["candidateExpiresAtEpoch"] = expiry
        recorded["renewal"] = descriptor
        renewal = {"descriptor": descriptor, "expiresAtEpoch": expiry, "receiptRaw": b"SYNTHETIC exact renewal"}
        with self.assertRaisesRegex(ValueError, "retained renewal evidence"):
            phase(self.package, value, bound, self.x.pins)
        with self.assertRaisesRegex(ValueError, "retained renewal evidence"):
            self.package.r15_authority_evidence.retained_renewal(
                self.package, bound, self.x.refs, self.x.evidence)
        with mock.patch.object(self.package.renewalEvidence, "verify_current", return_value=recorded) as replay, \
             mock.patch.object(self.package.nativeEnv["credentials"], "verify_current",
                               side_effect=AssertionError("Renewal must never use the original expiry")):
            phase(self.package, value, bound, self.x.pins, renewal=renewal)
            replay.assert_called_once()
            self.assertEqual(replay.call_args.args[4], renewal["receiptRaw"])
            self.assertEqual(replay.call_args.kwargs["now"], expiry - recorded["remainingValiditySeconds"])
            self.assertFalse(replay.call_args.kwargs["require_valid"])

    def test_continuation_window_replays_only_through_current_continuation_checker(self):
        package, phase = self.package, self.package.r15_authority_evidence.phase_readback
        value = copy.deepcopy(self.x.held)
        recorded = value["r15CurrentGuard"]["credential"]
        expiry = 1796439600
        recorded["candidateExpiresAtEpoch"] = expiry
        authorization, receipt, watcher = b"actual authorization", b"actual credential receipt", b"actual watcher receipt"
        window = {"schema": "sol-continuation-window-state-r15",
                  "authorization": self.x.b.asset(authorization),
                  "credentialReceipt": self.x.b.asset(receipt), "watcherReceipt": self.x.b.asset(watcher)}
        bound = dict(self.x.bound, state=dict(self.x.bound["state"], continuationWindow=window))
        remaining = recorded["remainingValiditySeconds"]
        continuation_renewal = {"schema": "sol-continuation-credential-renewal-r15",
            "receiptSHA256": hashlib.sha256(receipt).hexdigest(),
            "sourceManifestSHA256": package.external["nativeBridge"]["manifestSHA256"],
            "authorizationSHA256": hashlib.sha256(authorization).hexdigest(),
            "originalColdGateSHA256": self.x.pins["coldGateSHA256"]}
        recorded["continuationRenewal"] = continuation_renewal
        replay = dict(recorded, candidateExpiresAtEpoch=expiry, remainingValiditySeconds=remaining,
                      continuationRenewal=continuation_renewal)
        verifier = types.SimpleNamespace(verify_current=mock.Mock(return_value=replay))
        watcher_checker = mock.Mock()
        with mock.patch.dict(package.nativeEnv, continuationCredential=verifier,
                             continuationWindow=types.SimpleNamespace(check_state=watcher_checker)), \
             mock.patch.object(package.nativeEnv["credentials"], "verify_current",
                               side_effect=AssertionError("continuation must not replay original credentials")), \
             mock.patch.object(package.renewalEvidence, "verify_current",
                               side_effect=AssertionError("continuation must not use legacy renewal")):
            result = phase(package, value, bound, self.x.pins)
        watcher_checker.assert_called_once_with(bound["state"], package.nativeEnv)
        verifier.verify_current.assert_called_once()
        self.assertEqual(verifier.verify_current.call_args.args[4], receipt)
        self.assertEqual(verifier.verify_current.call_args.kwargs["authorization_raw"], authorization)
        self.assertEqual(verifier.verify_current.call_args.kwargs["now"], expiry - remaining)
        self.assertEqual(result["continuationCredentialSHA256"], hashlib.sha256(receipt).hexdigest())

    def test_getter_addendum_requires_both_linked_receipts_and_the_consumed_envelope(self):
        check = self.package.r15_tail_evidence.check_getter_publication
        getter = self.package.tailPackage["getter"]["adapter"]
        state = {"additiveC2": {"synthetic": True}}
        raw = b"SYNTHETIC exact getter qualification"
        sha = "1" * 64
        receipt = {"envelopeSHA256": sha, "payloadDigest": "2" * 64, "candidateReceipt": {"sha256": "3" * 64}}
        refs = {"getterQualification": self.x.evidence.add("getter-q", raw),
                "getterAddendumPublication": self.x.evidence.add("getter-publication", receipt)}
        with self.assertRaisesRegex(ValueError, "approved work card"):
            check(self.package, refs, self.x.evidence, {}, {}, b"", {}, sha)
        with self.assertRaisesRegex(ValueError, "retained TypeError candidate evidence"):
            check(self.package, {"getterQualification": refs["getterQualification"]}, self.x.evidence,
                  state, {}, b"", {}, sha)
        with mock.patch.object(getter, "qualified", return_value={"synthetic": True}), \
             mock.patch.object(getter, "check_publication", return_value=receipt) as replay:
            with self.assertRaisesRegex(ValueError, "same signed C"):
                check(self.package, refs, self.x.evidence, state, {}, b"", {}, "4" * 64)
            result = check(self.package, refs, self.x.evidence, state, {}, b"", {}, sha)
            self.assertEqual(result["qualificationSHA256"], self.x.b.sha(raw))
            self.assertEqual(result["candidateReceiptSHA256"], receipt["candidateReceipt"]["sha256"])
            self.assertEqual(replay.call_count, 2)

    def test_control_addendum_requires_indexed_proofs_and_same_consumed_envelope(self):
        getter = self.package.tailPackage["getter"]
        support = getter["context"]["support"]
        source_raw, getter_raw = b'{"synthetic":"control"}', b'{"synthetic":"getter"}'
        sha = "a" * 64
        qualified = {"sourceManifestSHA256": "b" * 64, "controlCount": 4}
        control = {"entry": types.SimpleNamespace(bound_qualification=lambda _context, _packet: qualified),
                   "context": {"support": support}}
        sidecar = {"envelopeSHA256": sha, "payloadDigest": "c" * 64,
                   "candidateReceipt": {"sha256": "d" * 64}}
        refs = {"nativeProof": self.x.evidence.add("control-native", b'{"native":true}'),
                "baseline": self.x.evidence.add("control-baseline", b'{"baseline":true}'),
                "publicInstall": self.x.evidence.add("control-public-install", b'{"public":true}'),
                "qualification": self.x.evidence.add("control-q", source_raw),
                "publication": self.x.evidence.add("control-publication", sidecar)}
        getter_ref = self.x.evidence.add("control-getter-q", getter_raw)
        baseline = b'{"baseline":true}'
        resolver = AE.indexed_baseline(self.package.historical.support.base, self.x.evidence, refs["baseline"])
        descriptor = {"path": AE.BASELINE_PATH, "sha256": self.x.b.sha(baseline), "bytes": len(baseline)}
        self.assertEqual(resolver(descriptor), baseline)
        with self.assertRaisesRegex(ValueError, "Indexed baseline bytes differ"):
            resolver(dict(descriptor, sha256="f" * 64))
        with self.assertRaisesRegex(ValueError, "Indexed baseline bytes differ"):
            resolver(dict(descriptor, bytes=len(baseline) + 1))
        with self.assertRaisesRegex(ValueError, "Indexed baseline bytes differ"):
            resolver(dict(descriptor, path="/synthetic/untrusted"))
        public_raw = b'{"public":true}'
        public = AE.indexed_public_install(self.package.historical.support.base, self.x.evidence, refs["publicInstall"])
        public_descriptor = {"path": AE.PUBLIC_INSTALL_PATH, "sha256": self.x.b.sha(public_raw), "bytes": len(public_raw)}
        self.assertEqual(public(public_descriptor), public_raw)
        for tamper in ({"path": "/synthetic/untrusted"}, {"sha256": "f" * 64}, {"bytes": len(public_raw) + 1}):
            with self.subTest(tamper=tamper), self.assertRaisesRegex(ValueError, "Indexed public install bytes differ"):
                public(dict(public_descriptor, **tamper))
        links = {"r15": {"controlAddendum": refs, "getterQualification": getter_ref}}
        with mock.patch.object(getter["adapter"], "check_control_publication", return_value=sidecar) as replay:
            result = AE.check(self.package, links, self.x.evidence, {}, b"held", {}, {}, sha, control)
            self.assertEqual(result["candidateReceiptSHA256"], "d" * 64)
            self.assertEqual(result["actualPredicatesReplayed"], 2)
            replay.assert_called_once()
            with self.assertRaisesRegex(ValueError, "same consumed signed C"):
                AE.check(self.package, links, self.x.evidence, {}, b"held", {}, {}, "e" * 64, control)
            with self.assertRaisesRegex(ValueError, "independently indexed"):
                AE.check(self.package, {"r15": {"controlAddendum": {"qualification": refs["qualification"]}}},
                         self.x.evidence, {}, b"held", {}, {}, sha, control)
            control["entry"].bound_qualification = lambda _context, _packet: dict(qualified, controlCount=3)
            with self.assertRaisesRegex(ValueError, "four-control qualification"):
                AE.check(self.package, links, self.x.evidence, {}, b"held", {}, {}, sha, control)

    def test_recorded_cipher_metadata_change_is_detected_without_reading_key_contents(self):
        bad = copy.deepcopy(self.x.held)
        bad["r15CurrentGuard"]["credential"]["current"]["cipherFile"]["mtimeNS"] += 1
        with self.assertRaises(ValueError):
            self.package.r15_authority_evidence.phase_readback(self.package, bad, self.x.bound, self.x.pins)

    def test_post_task_boundary_cannot_exempt_a_fourth_path(self):
        bad = copy.deepcopy(self.x.held)
        bad["r15CurrentGuard"]["filesystem"]["excludedCurrentTaskPaths"].append("/synthetic/unapproved")
        with self.assertRaises(ValueError):
            self.package.r15_authority_evidence.phase_readback(self.package, bad, self.x.bound, self.x.pins)

    def test_current_c6_physical_descriptors_must_match_the_new_native_state(self):
        bad = copy.deepcopy(self.x.held)
        bad["r15CurrentGuard"]["currentC6Files"]["readbackSHA256"] = "0" * 64
        with self.assertRaises(ValueError):
            self.package.r15_authority_evidence.phase_readback(self.package, bad, self.x.bound, self.x.pins)

    def test_owner_record_cannot_authorize_an_extra_task_field(self):
        bad = copy.deepcopy(self.x.held)
        bad["taskCall"]["data"]["input"]["extra"] = True
        self.x.evidence.add(self.x.refs["heldObservation"], self.x.b.encoded(bad))
        with self.assertRaises(ValueError):
            self.x.check()

    def test_post_task_guard_cannot_assert_clean_case(self):
        bad = copy.deepcopy(self.x.held)
        bad["r15CurrentGuard"]["currentRestoration"]["preTaskCleanCaseClaimed"] = True
        with self.assertRaises(ValueError):
            self.package.r15_authority_evidence.phase_readback(self.package, bad, self.x.bound, self.x.pins)

    def test_current_final_checker_does_not_call_live_or_mutating_primitives(self):
        with mock.patch.object(Path, "read_bytes", side_effect=AssertionError("filesystem")), \
             mock.patch.object(sqlite3, "connect", side_effect=AssertionError("database")), \
             mock.patch.object(subprocess, "run", side_effect=AssertionError("process")), \
             mock.patch.object(self.package.nativeEnv["guard"], "guard", side_effect=AssertionError("native guard")), \
             mock.patch.object(self.package.nativeEnv["credentialRuntime"], "capture_current", side_effect=AssertionError("capture")):
            result = self.x.check()[0]
        self.assertFalse(result["nativeQualificationCreated"])

    def test_current_campaign_retains_old_refusals_and_validation_without_relabeling(self):
        value = self.package.r15_history_evidence.campaign_history(
            self.package, self.x.bound, self.x.refs, self.x.evidence)
        self.assertFalse(value["oldPlanOrValidationReplayedOnCurrentHost"])
        self.assertEqual(value["historicalNativeProofHost"], self.x.b.HISTORICAL_VALIDATION_HOST)
        self.assertNotEqual(value["originalPlanManifestSHA256"], self.x.bound["authority"]["sourceManifestSHA256"])
        archived = self.package.r15_history_evidence.archived_plan(self.package, self.x.bound)
        self.assertEqual(archived["planCurrentOrigin"], self.x.b.PLAN_SOURCE_HOST)
        self.assertEqual(archived["terminalPrefix"]["throughSequence"], self.x.b.PLAN_BASELINE)
        self.assertEqual(archived["sharedSealedAncestor"], archived["terminalPrefix"])
        self.assertEqual(archived["historicalExecutionCheckpoint"]["checkpointSourceHost"],
                         self.x.b.HISTORICAL_EXECUTION_HOST)
        self.assertEqual(archived["sourceRawSHA256"]["observerStderr"],
                         self.x.bound["authority"]["archivedObserverStderrSHA256"])
        self.assertTrue(archived["originalFinalCustodyFailureRetained"])

    def test_old_refused_validation_observer_raw_cannot_be_rewritten(self):
        self.x.evidence.add(self.x.refs["historicalValidationObserverFailure"], b"SYNTHETIC replacement failure\n")
        with self.assertRaises(ValueError):
            self.package.r15_history_evidence.campaign_history(self.package, self.x.bound, self.x.refs, self.x.evidence)

    def test_new_transport_uses_all_actual_bundle_assets_and_the_current_helper(self):
        history = {"executionHost": self.x.b.HISTORICAL_VALIDATION_HOST,
                   "proof": {"synthetic": "tested independently with the retained real checker"},
                   "offlineCompositionSHA256": "a" * 64}
        with mock.patch.object(self.package.r15_history_evidence, "transport", return_value=history):
            result = self.package.r15_transport_evidence.check(self.package, self.x.index, self.x.links,
                self.x.evidence, self.x.host, self.x.pins)
        self.assertEqual(result["currentRestoration"], self.x.bound["campaign"]["restoration"])
        self.assertEqual(result["currentCold"], self.x.bound["campaign"]["cold"])
        with mock.patch.object(self.package.r15_history_evidence, "transport",
                               return_value=dict(history, executionHost=self.x.b.SOURCE_HOST)):
            with self.assertRaisesRegex(ValueError, "retain their own executors"):
                self.package.r15_transport_evidence.check(self.package, self.x.index, self.x.links,
                    self.x.evidence, self.x.host, self.x.pins)

    def test_archived_plan_must_match_the_raw_refusal_and_restored_record(self):
        check = self.package.r15_history_evidence.archived_plan
        bound = self.x.bound
        campaign = bound["campaign"]
        b = self.x.b
        archive = b.parsed(b.unpack(campaign["bundle"]["archivedPlan"]))
        archive["observerStderr"] = b.asset(b"SYNTHETIC replacement for original observer refusal")
        wrong_bundle = dict(campaign["bundle"], archivedPlan=b.asset(b.encoded(archive)))
        with self.assertRaisesRegex(ValueError, "observer refusal"):
            check(self.package, dict(bound, campaign=dict(campaign, bundle=wrong_bundle)))
        pins = copy.deepcopy(campaign["restoration"]["preservedPlanAndCurrent"])
        pins[1]["rawDataSHA256"] = "0" * 64
        wrong_restore = dict(campaign["restoration"], preservedPlanAndCurrent=pins)
        with self.assertRaisesRegex(ValueError, "source record attested at restore"):
            check(self.package, dict(bound, campaign=dict(campaign, restoration=wrong_restore)))
        sibling = copy.deepcopy(campaign["restoration"]["historicalExecutionCheckpoint"])
        sibling["terminalPrefix"] = bound["baselinePrefix"]
        wrong_restore = dict(campaign["restoration"], historicalExecutionCheckpoint=sibling)
        with self.assertRaisesRegex(ValueError, "historical sibling"):
            check(self.package, dict(bound, campaign=dict(campaign, restoration=wrong_restore)))

    def test_current_inventory_or_gate_cannot_be_swapped_with_historical_evidence(self):
        for key in ("sourceInventory", "coldGate"):
            with self.subTest(key=key):
                identity = self.x.links["transport"][key]
                original = self.x.evidence.raw[identity]
                self.x.evidence.add(identity, {"synthetic": "wrong generation"})
                try:
                    with self.assertRaises(ValueError):
                        self.package.r15_transport_evidence.check(self.package, self.x.index, self.x.links,
                            self.x.evidence, self.x.host, self.x.pins)
                finally:
                    self.x.evidence.add(identity, original)


class RetainedHistoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.package = F.load()
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(); self.addCleanup(self.temp.cleanup)
        self.x = F.HistoryFixture(self.package, Path(self.temp.name))

    def test_original_transport_cold_and_failed_restore_are_history_without_an_invented_index(self):
        with self.x.oracles():
            proof = self.package.r15_history_evidence.transport(self.package, self.x.f.links, self.x.f.evidence())
        self.assertEqual(proof["executionHost"], self.x.value.host)
        self.assertFalse(proof["historicalIndexCreated"])
        self.assertFalse(proof["currentFinalEnvironmentClaimed"])
        self.assertTrue(proof["proof"]["coldProofCheckedOffline"])

    def test_original_fix_first_remains_distinct_from_later_authority(self):
        proof = self.x.historical_recovery()
        self.assertEqual(proof["historicalVerdict"], "FIX_FIRST")
        self.assertEqual(proof["historicalTerminalSequence"], 7596)
        self.assertFalse(proof["historicalEvidenceRelabeled"])

    def test_old_fix_first_cannot_be_reclassified_approve(self):
        value = copy.deepcopy(self.x.f.values["recovery-observation"])
        value["events"][-1]["data"]["verdict"] = "APPROVE"
        self.x.f.add("recovery-observation", value)
        with self.assertRaises(ValueError):
            self.x.historical_recovery()

    def test_old_view_and_epoch_predicates_remain_complete_as_historical_receipts(self):
        with self.x.oracles():
            retained = self.package.r15_history_evidence.transport(self.package, self.x.f.links, self.x.f.evidence())
            result = self.package.r15_history_evidence.retained_adapters(self.package, retained["links"],
                self.x.f.evidence(), self.x.value.host, self.x.value.pins,
                {name: self.x.policy(name) for name in ("nativeRecoveryAdapter", "observationAdapter")},
                self.x.value.operators)
        self.assertEqual(set(result), {"nativeRecoveryAdapter", "observationEpoch"})
        self.assertTrue(all(value["currentPhysicalHostClaimedByHistoricalReceipt"] is False for value in result.values()))

    def test_old_physical_view_cannot_be_attached_as_current_on_new_handoff(self):
        value = copy.deepcopy(self.x.f.values["dispatch"])
        value["r13HistoricalReadonlyView"] = {"synthetic": "old physical view"}
        self.x.f.add("dispatch", value)
        with self.x.oracles():
            retained = self.package.r15_history_evidence.transport(self.package, self.x.f.links, self.x.f.evidence())
            with self.assertRaises(ValueError):
                self.package.r15_history_evidence.retained_adapters(self.package, retained["links"],
                    self.x.f.evidence(), self.x.value.host, self.x.value.pins,
                    {name: self.x.policy(name) for name in ("nativeRecoveryAdapter", "observationAdapter")},
                    self.x.value.operators)


class SourceAndContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.package = F.load()

    def test_compact_tail_owner_reference_resolves_only_the_verified_ledger_bytes(self):
        check = self.package.r15_tail_evidence.check_owner_reference
        resolver = self.package.tailPackage["ownerReference"]
        evidence = F.Evidence()
        bundle = {"schema": "SYNTHETIC bound owner authority"}
        owner = F.raw({"r15Authority": bundle})
        refs = {"ownerPreparation": evidence.add("owner", owner)}
        reference = resolver.descriptor(owner)
        result = {"ownerPreparationReference": reference}
        self.assertEqual(check(self.package, result, refs, evidence, bundle), reference)
        self.assertIsNone(check(self.package, {}, {}, None, None))
        for update in ({"bytes": reference["bytes"] + 1}, {"sha256": "1" * 64}, {"path": "/tmp/wrong-owner"}):
            with self.subTest(update=update), self.assertRaises(ValueError):
                check(self.package, {"ownerPreparationReference": dict(reference, **update)}, refs, evidence, bundle)
        with self.assertRaisesRegex(ValueError, "binds another authority"):
            check(self.package, result, refs, evidence, {})
        with self.assertRaisesRegex(ValueError, "bytes, length or SHA256 differ"):
            evidence.add("owner", F.raw({"r15Authority": {}}))
            # The descriptor must survive a ledger digest match too, so simulate
            # a corrupted raw snapshot underlying its original evidence row.
            with mock.patch.object(evidence, "hash", return_value=reference["sha256"]):
                check(self.package, result, refs, evidence, bundle)

    def test_historical_restorer_keeps_its_actual_file_expected_count_format(self):
        value = self.package.external["legacyRestorer"]
        self.assertEqual(value["manifest"]["schema"], "sol-v11-transport-restore-source-r13")
        self.assertEqual(value["manifest"]["expectedTestCount"], 42)
        self.assertNotIn("testCount", value["manifest"])
        self.assertNotIn("entrypoint", value["manifest"])
        self.assertIn("driver_r13.py", value["files"])

    def test_exact_24_key_20_stage_contract_and_packer_remain_retained(self):
        V = self.package.historical.support.base
        contract = V.parse(self.package.historical.support.raw["original-contract.json"])
        self.assertEqual(len(contract["topLevelKeys"]), 24)
        self.assertEqual(len(contract["stages"]), 20)
        self.assertEqual(V.PACKER_SHA, "ee5710ed864b39ed4c33d42836a612f0643b736dc4b3e8024794a8bb38a21e51")

    def test_native_completion_signed_c_merge_atlas_and_audit_predicates_are_not_replaced(self):
        V = self.package.historical.support.base
        function = M.core_validator(self.package, {})
        for name in ("check_completion", "check_candidate_and_merge", "check_atlas",
                     "check_history", "check_audit", "check_scope_reconciliation", "audit_projection"):
            with self.subTest(name=name):
                self.assertIs(function.__globals__[name], getattr(V, name))

    def test_current_qualifications_have_distinct_current_manifests_and_real_workflow_contracts(self):
        self.assertEqual(set(M.CURRENT), {"restorer", "credentials", "nativeBridge", "tail", "finalValidator"})
        for name in M.CURRENT:
            policy, operator = M.current_policy(self.package, name)
            self.assertEqual(policy["format"], "r13-handoff-results")
            self.assertGreater(policy["tests"], 0)
            self.assertEqual(len(operator), 64)
        self.assertEqual(M.CURRENT["tail"][1], ".github/workflows/sol-v11-tail-r15.yml")
        self.assertNotEqual(M.current_policy(self.package, "finalValidator")[0]["manifest"],
                            self.package.historical.sourceManifestSHA256)


if __name__ == "__main__":
    unittest.main()
