"""Actions Linux composition tests. All evidence is public synthetic data."""
import contextlib
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest import mock

import validate_final_return_r13 as M
from r13_test_fixtures import Fixture, b64, raw


HERE = Path(__file__).resolve().parent


class ReturnR13Tests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        manifest = (HERE / "source-manifest.json").read_bytes()
        self.package = M.load_package(M.sha(manifest))
        self.x = Fixture(self.root, self.package)
        self.f, self.V = self.x.f, self.package.support.base

    def change(self, identity, update):
        value = copy.deepcopy(self.f.values[identity])
        update(value)
        self.f.add(identity, value)
        return value

    def policy(self, name):
        refs = self.f.links["r13"]["sourceQualifications"][name]
        if name in M.DYNAMIC_PACKAGES:
            value, _ = M.dynamic_policy(self.V, self.package.qualifications, refs, self.f.evidence(),
                                        name, self.x.dynamic[name], self.package.authority,
                                        self.package.native_adapter, self.package.index_epoch)
            return value
        return self.x.policies[name]

    def qualification(self, name):
        return self.package.qualifications.check(
            self.V, self.f.links["r13"]["sourceQualifications"][name],
            self.f.evidence(), self.policy(name), name)

    def handoff(self):
        with self.x.oracles():
            return self.package.authority.handoff(
                self.package.support, self.f.links, self.f.evidence(), self.f.observation,
                self.f.completion, self.x.host, self.x.pins, self.policy("handoff"), self.x.operators["handoff"])

    def recovery(self):
        with self.x.oracles():
            return self.package.transport.recovery(
                self.package.support, self.f.links, self.f.evidence(),
                self.x.host, self.x.pins, self.f.values["owner"], self.x.dynamic["nativeRecoveryAdapter"])

    def native_adapter(self):
        with self.x.oracles():
            return self.package.native_adapter.check(
                self.package.support, self.f.links, self.f.evidence(), self.x.host, self.x.pins,
                self.policy("nativeRecoveryAdapter"), self.x.operators["nativeRecoveryAdapter"])

    def index_epoch(self):
        with self.x.oracles():
            return self.package.index_epoch.check(
                self.package.support, self.f.links, self.f.evidence(), self.x.host, self.x.pins,
                self.policy("observationAdapter"), self.x.operators["observationAdapter"],
                self.policy("nativeRecoveryAdapter"))

    def tail(self):
        with self.x.oracles():
            return self.package.tail.check(
                self.package.support, self.package.authority, self.f.links, self.f.evidence(),
                self.f.values["observation"], self.f.values["complete"], self.x.host, self.x.pins,
                self.policy("tail"), self.x.operators["tail"], self.policy("handoff"), self.x.operators["handoff"])

    def save_mapping(self, value):
        self.f.add("r13-map", value)
        restored = copy.deepcopy(self.f.values["r13-restored"])
        restored["transportMapSHA256"] = self.f.hash("r13-map")
        self.f.add("r13-restored", restored)
        self.x.pins["transportMapSHA256"] = self.f.hash("r13-map")
        self.x.pins["restorationReadbackSHA256"] = self.f.hash("r13-restored")

    def save_cold(self, inspection=None, receipt=None):
        inspection = copy.deepcopy(self.f.values["cold-inspection"] if inspection is None else inspection)
        receipt = copy.deepcopy(self.f.values["cold-rehydration"] if receipt is None else receipt)
        self.f.add("cold-inspection", inspection)
        receipt["inspectionSHA256"] = self.f.hash("cold-inspection")
        self.f.add("cold-rehydration", receipt)
        gate = copy.deepcopy(self.f.values["cold-gate"])
        gate["inspectionSHA256"] = self.f.hash("cold-inspection")
        gate["rehydrationReadbackSHA256"] = self.f.hash("cold-rehydration")
        gate["postCredentialDatabaseSHA256"] = self.V.sha(
            self.package.support.credential.canonical(receipt["after"]["database"]))
        self.f.add("cold-gate", gate)
        self.x.pins["coldGateSHA256"] = self.f.hash("cold-gate")

    def test_full_chain_preserves_24_keys_20_stages_and_three_provenances(self):
        result = self.x.validate()
        self.assertEqual(result["validation"], "PASS")
        self.assertEqual((result["topLevelKeys"], result["nativeStages"]), (24, 20))
        self.assertEqual(result["executionHost"], self.x.host)
        self.assertEqual(result["v11SourceHost"], self.package.frozen.V11_HOST)
        self.assertEqual(result["runtimeDeltaSourceHost"], self.package.frozen.DELTA_HOST)
        self.assertEqual(result["currentAuthority"]["authorizationID"], self.f.grant_id)
        self.assertEqual(result["candidateCommit"], self.f.candidate)
        self.assertEqual(result["landedCommit"], self.f.landed)
        for key in ("nativeQualificationCreated", "independentAuditCreated", "zipCreated",
                    "historicalEvidenceRelabeled", "freshC6Claimed", "liveHostObservedByThisGuard"):
            self.assertIs(result[key], False)

    def test_full_chain_does_not_call_live_or_mutating_primitives(self):
        S = self.package.support
        original_reader = S.credential.regular
        with contextlib.ExitStack() as stack:
            for module, names in ((S.credential, ("native", "probe", "idle", "process_boundary")),
                                  (S.cold, ("preflight", "initialize")),
                                  (S.restoration, ("state", "git", "install", "verify_cohort_files")),
                                  (S.index_epoch, ("stage", "verify_epoch", "receipt_readback", "adapt_context", "regular"))):
                for name in names:
                    stack.enter_context(mock.patch.object(
                        module, name, side_effect=AssertionError("No live operation in offline validation")))
            self.assertEqual(self.x.validate()["validation"], "PASS")
        self.assertIs(S.credential.regular, original_reader)

    def test_current_operators_do_not_relabel_historical_qualifications(self):
        old_owner = self.V.OWNER_REPLY_SOURCE_SHA
        old_first = self.V.FIRST_TASK_SOURCE_SHA
        result = self.x.validate()
        packages = result["sourceQualifications"]["r13ActualPackages"]
        self.assertEqual(packages["historicalRestorationR1"]["testsRun"], 31)
        self.assertEqual(packages["restoration"]["testsRun"], 42)
        self.assertNotEqual(packages["historicalRestorationR1"]["sourceManifestSHA256"],
                            packages["restoration"]["sourceManifestSHA256"])
        self.assertEqual((self.V.OWNER_REPLY_SOURCE_SHA, self.V.FIRST_TASK_SOURCE_SHA), (old_owner, old_first))
        self.assertEqual(result["currentAuthority"]["r13Handoff"]["handoffSourceSHA256"], self.x.operators["handoff"])

    def test_failed_first_host_retains_uncertain_first_exception(self):
        report = self.x.transport_check()["historicalFailedR13"]
        self.assertEqual(report["conclusion"], "failure")
        self.assertFalse(report["firstExceptionPhaseEstablished"])
        self.assertFalse(report["nativeExecutionStarted"])
        self.assertTrue(report["custodyRecipientGapObserved"])
        changed = self.change("failed-r13-host", lambda value: value.update(failureCauseIdentified=True))
        pins = dict(self.x.failed_pins, observation=self.f.hash("failed-r13-host"))
        with self.x.oracles(), mock.patch.object(self.package.transport, "FAILED_R13_PINS", pins):
            with self.assertRaisesRegex(self.V.InvalidReturn, "Failed first restoration"):
                self.package.transport.retained_failed_restoration(
                    self.V, self.package.support.restoration, self.f.links, self.f.evidence())
        self.assertTrue(changed["failureCauseIdentified"])

    def test_public_recipient_is_bound_without_reading_private_identity(self):
        binding = copy.deepcopy(self.f.values["r13-binding"])
        binding["custodyRecipient"]["sha256"] = "0" * 64
        with self.x.oracles(), self.assertRaisesRegex(ValueError, "custody recipient"):
            self.package.support.restoration.validate_binding(binding)
        mapping = copy.deepcopy(self.f.values["r13-map"])
        mapping.pop("custodyRecipient")
        self.save_mapping(mapping)
        with self.assertRaisesRegex(self.V.InvalidReturn, "public custody recipient"):
            self.x.transport_check()

    def test_transport_map_cannot_hash_its_own_downstream_readback(self):
        mapping = copy.deepcopy(self.f.values["r13-map"])
        mapping["restorationReadbackSHA256"] = self.f.hash("r13-restored")
        self.save_mapping(mapping)
        with self.assertRaisesRegex(self.V.InvalidReturn, "circular raw hash"):
            self.x.transport_check()

    def test_source_host_and_entire_checkpoint_pair_are_fixed(self):
        H = self.package.support.restoration
        for mutate, expected in (
            (lambda value: value.update(sourceHost=self.x.host), "Source provenance"),
            (lambda value: value["pairedCheckpoint"]["pairedFiles"]["authoring.sqlite3"].update(sha256="0" * 64),
             "final checkpoint provenance"),
        ):
            with self.subTest(expected=expected):
                binding = copy.deepcopy(self.f.values["r13-binding"]); mutate(binding)
                with self.x.oracles(), self.assertRaisesRegex(ValueError, expected):
                    H.validate_binding(binding)

    def test_cold_rejects_noncredential_drift_across_initialization(self):
        inspection = copy.deepcopy(self.f.values["cold-inspection"])
        inspection["before"]["database"]["nonCredentialTables"]["synthetic-table-74"]["sha256"] = "0" * 64
        self.save_cold(inspection=inspection)
        with self.assertRaisesRegex(ValueError, "normal-startup-changed-unrelated-storage"):
            self.x.transport_check()

    def test_cold_rejects_change_to_another_credential_row(self):
        receipt = copy.deepcopy(self.f.values["cold-rehydration"])
        receipt["after"]["database"]["credentials"][1]["valueSHA256"] = "0" * 64
        self.save_cold(receipt=receipt)
        with self.assertRaisesRegex(ValueError, "other-credential-row-changed"):
            self.x.transport_check()

    def test_offline_cold_reader_is_confined_and_restored_after_refusal(self):
        S, F = self.package.support, self.package.frozen
        original = S.credential.regular
        def unexpected_reader(*args, **kwargs):
            return S.credential.regular(Path("/synthetic-private-identity.agekey"), True, 4096)
        raws = {key: (self.root / (identity + ".json")).read_bytes() for key, identity in
                (("gate", "cold-gate"), ("inspection", "cold-inspection"), ("rehydration", "cold-rehydration"))}
        with mock.patch.object(S.cold, "completed_evidence", side_effect=unexpected_reader):
            with self.assertRaisesRegex(ValueError, "undeclared evidence file"):
                F.completed_cold_evidence(S, self.f.values["r13-binding"], self.f.values["r13-map"],
                    self.f.values["r13-restored"], self.x.pins, raws, self.package.transport.COLD_MANIFEST_SHA)
        self.assertIs(S.credential.regular, original)

    def test_recovery_has_exactly_one_real_admission_for_same_native_review(self):
        self.assertEqual(self.recovery()["sameReviewLeadID"], self.package.support.recovery.LEAD)
        def duplicate(value):
            item = copy.deepcopy(value["events"][0]); item["id"] = "synthetic-second-recovery-input"
            item["seq"] += 1; value["events"].append(item)
        self.change("recovery-observation", duplicate)
        with self.assertRaisesRegex(self.V.InvalidReturn, "Exactly one actual native recovery input"):
            self.recovery()

    def test_recovery_preserves_the_interrupted_tool_failure(self):
        self.change("recovery-observation", lambda value: value["r13Recovery"]["originalCall"].update(originalCallOutcomes=[]))
        with self.assertRaisesRegex(self.V.InvalidReturn, "original interrupted call outcome"):
            self.recovery()

    def test_recovery_rejects_different_lead_or_nonapprove_receipt(self):
        original = copy.deepcopy(self.f.values["recovery-observation"])
        for mutate in (
            lambda value: value.update(leadID="ses_synthetic_wrong_lead"),
            lambda value: value["events"][-1]["data"].update(verdict="REJECT"),
        ):
            with self.subTest():
                value = copy.deepcopy(original); mutate(value); self.f.add("recovery-observation", value)
                with self.assertRaises(self.V.InvalidReturn):
                    self.recovery()
        self.f.add("recovery-observation", original)

    def test_recovery_request_cannot_add_new_owner_authority(self):
        self.change("recovery-request", lambda value: value.update(authorizationID="synthetic-new-authority"))
        with self.assertRaisesRegex(ValueError, "Recovery request differs"):
            self.recovery()

    def test_owner_state_cannot_be_relabeled_to_execution_host(self):
        state = copy.deepcopy(self.f.values["state"])
        for key, host_key in (("hostRun", "runID"), ("hostJob", "jobID"), ("hostAttempt", "attempt")):
            state[key] = self.x.host[host_key]
        self.f.add("state", state)
        owner = copy.deepcopy(self.f.values["owner"])
        owner["state"] = state
        owner["sourceFilesB64"]["preparation-state.json"] = b64(raw(state))
        owner["sourcePins"]["preparation-state.json"] = self.f.hash("state")
        self.f.add("owner", owner)
        with self.x.oracles(), self.assertRaisesRegex(ValueError, "Source V11 host was relabeled"):
            self.package.authority.owner_sources(self.package.support, self.f.links, self.f.evidence(), owner)

    def test_owner_retains_all_thirteen_exact_sources_and_delegation(self):
        self.change("owner", lambda value: value["sourceFilesB64"].pop("active-review.json"))
        with self.assertRaisesRegex(self.V.InvalidReturn, "all thirteen"):
            self.handoff()
        self.f.add("owner", self.f.owner)
        self.change("owner", lambda value: value.update(ownerScopeB64=b64(b"SYNTHETIC DIFFERENT DELEGATION")))
        with self.assertRaisesRegex(self.V.InvalidReturn, "owner delegation scope changed"):
            self.handoff()

    def test_first_dispatch_provenance_cannot_use_old_executor(self):
        self.change("dispatch", lambda value: value["r13Provenance"].update(executionHost=self.package.frozen.V11_HOST))
        with self.assertRaisesRegex(self.V.InvalidReturn, "actual executor"):
            self.handoff()

    def test_h3_requires_native_index_pin_and_immutable_two_path_overlay(self):
        original = copy.deepcopy(self.f.values["held-r13"])
        for mutate, expected in (
            (lambda value: value["index"].update(sha256="0" * 64), "native IndexPinned"),
            (lambda value: value["artifact"]["changedPaths"].append(self.V.HELPER), "two-path candidate"),
            (lambda value: value["authorization"].update(id="synthetic-other-grant"), "H3 native fact changed"),
        ):
            with self.subTest(expected=expected):
                value = copy.deepcopy(original); mutate(value); self.f.add("held-r13", value)
                with self.assertRaisesRegex(self.V.InvalidReturn, expected):
                    self.handoff()
        self.f.add("held-r13", original)

    def test_h3_keeps_index_event_and_first_task_outcome_until_completion(self):
        original = copy.deepcopy(self.f.values["held-r13"])
        for name in ("indexPinned", "taskOutcome"):
            with self.subTest(name=name):
                value = copy.deepcopy(original); value[name]["id"] = "synthetic-divergent-native-record"
                self.f.add("held-r13", value)
                with self.assertRaisesRegex(self.V.InvalidReturn, "H3 native fact changed before completion: " + name):
                    self.handoff()
        self.f.add("held-r13", original)

    def test_tail_provenance_is_outside_the_pure_completion_projection(self):
        self.assertFalse(self.tail()["completionProjectionChanged"])
        self.change("complete", lambda value: value.update(r13Provenance={"synthetic": True}))
        self.change("tail-proof", lambda value: value.update(completionRecordSHA256=self.f.hash("complete")))
        with self.assertRaisesRegex(self.V.InvalidReturn, "outside the unchanged completion"):
            self.tail()

    def test_tail_binds_exact_first_task_and_original_projection_sources(self):
        self.change("tail-proof", lambda value: value.update(firstDispatchSHA256="0" * 64))
        with self.assertRaisesRegex(self.V.InvalidReturn, "exact observed completion"):
            self.tail()
        self.x.tail()
        def change_dependency(value):
            value["qualifiedDependencies"]["qualified/task_continuation_v11.py"] = "0" * 64
        self.change("tail-proof", change_dependency)
        with self.assertRaisesRegex(self.V.InvalidReturn, "dependency attribution"):
            self.tail()

    def test_dynamic_qualification_requires_actual_workflow_path_and_linux_job(self):
        for package in ("handoff", "tail"):
            with self.subTest(package=package):
                prefix = "r13-qualification-" + package
                metadata = copy.deepcopy(self.f.values[prefix + "-runMetadata"])
                old_workflow = ".github/workflows/sol-v11-" + package + "-r13.yml"
                self.change(prefix + "-runMetadata", lambda value: value.update(workflow=old_workflow))
                with self.assertRaisesRegex(self.V.InvalidReturn, "adapter metadata"):
                    self.qualification(package)
                self.f.add(prefix + "-runMetadata", metadata)
                jobs = copy.deepcopy(self.f.values[prefix + "-jobs"])
                self.change(prefix + "-jobs", lambda value: value["jobs"][0].update(labels=["macos-latest"]))
                with self.assertRaisesRegex(self.V.InvalidReturn, "successful Linux job"):
                    self.qualification(package)
                self.f.add(prefix + "-jobs", jobs)

    def test_dynamic_qualification_rejects_count_drift_and_skips(self):
        identity = "r13-qualification-handoff-results"
        original = copy.deepcopy(self.f.values[identity])
        for mutate in (
            lambda value: value.update(discoveredTests=value["discoveredTests"] + 1),
            lambda value: value.update(testsRun=value["testsRun"] - 1),
            lambda value: value.update(skipped=[["synthetic-case", "synthetic skip"]]),
        ):
            with self.subTest():
                value = copy.deepcopy(original); mutate(value); self.f.add(identity, value)
                with self.assertRaisesRegex(self.V.InvalidReturn, "did not all pass"):
                    self.qualification("handoff")
        self.f.add(identity, original)

    def test_actual_source_manifest_pin_cannot_be_replaced_by_a_new_report(self):
        identity = self.f.links["r13"]["sourceQualifications"]["tail"]["manifest"]
        manifest = json.loads(self.f.values[identity])
        manifest["files"][0]["sha256"] = "0" * 64
        self.f.add(identity, raw(manifest))
        with self.assertRaisesRegex(self.V.InvalidReturn, "package digest differs"):
            self.qualification("tail")

    def test_historical_restoration_qualification_cannot_stand_for_r2(self):
        refs = self.f.links["r13"]["sourceQualifications"]
        with self.assertRaisesRegex(self.V.InvalidReturn, "manifest changed"):
            self.package.qualifications.check(self.V, refs["historicalRestorationR1"],
                self.f.evidence(), self.x.policies["restoration"], "restoration")

    def test_original_completion_still_requires_all_five_controls(self):
        observation = copy.deepcopy(self.f.observation)
        observation["terminalControls"][2]["verdict"] = "fail"
        completion = self.V.projected_completion(observation)
        with self.assertRaises(self.V.InvalidReturn):
            self.V.check_completion(observation, completion, self.x.host)

    def test_candidate_commit_and_landed_merge_are_not_tree_ids(self):
        for key, wrong in (("candidate_sha", self.f.tree), ("integration_sha", self.f.tree)):
            with self.subTest(key=key):
                index = copy.deepcopy(self.f.index); index["source"][key] = wrong
                with self.assertRaises(self.V.InvalidReturn):
                    self.V.check_candidate_and_merge(index, self.f.links, self.f.evidence(),
                                                      self.f.completion, self.x.host)

    def test_landed_record_helper_blob_remains_immutable(self):
        value = copy.deepcopy(self.f.values["landed-tree"])
        next(row for row in value["tree"] if row["path"] == self.V.HELPER)["sha"] = "0" * 40
        self.f.add("landed-tree", value)
        with self.assertRaises(self.V.InvalidReturn):
            self.V.check_candidate_and_merge(self.f.index, self.f.links, self.f.evidence(),
                                              self.f.completion, self.x.host)

    def test_atlas_still_uses_actual_structured_receipt_after_landing(self):
        value = copy.deepcopy(self.f.values["atlas-events"])
        value[1]["data"]["structured"]["atlasContext"]["coverage"]["freshness"] = "STALE"
        self.f.add("atlas-events", value)
        with self.assertRaises(self.V.InvalidReturn):
            self.V.check_atlas(self.f.links, self.f.evidence(), self.x.host,
                              self.f.candidate, self.f.landed, self.f.blobs)

    def test_pre_audit_projection_matches_final_and_does_not_hide_evidence_changes(self):
        result = self.x.validate()
        draft = copy.deepcopy(self.f.index)
        draft["overall_status"] = "PARTIAL"; draft["final_review"] = None
        draft["evidence"] = [row for row in draft["evidence"] if row["id"] != "audit"]
        next(row for row in draft["native_stages"] if row["stage"] == "independent_evidence_review").update(
            state="UNRUN", evidence_refs=[])
        with self.x.oracles():
            projected = M.validate(self.package, self.root, raw(draft), "links", self.x.host, self.x.pins,
                self.x.dynamic, self.f.hash("previous"), self.V.PACKER_SHA, True)
        self.assertEqual(projected["scope"], "pre-audit-projection-only")
        self.assertEqual(projected["auditProjectionSHA256"], result["auditProjectionSHA256"])
        changed = copy.deepcopy(draft)
        next(row for row in changed["evidence"] if row["id"] == "held-r13")["sha256"] = "0" * 64
        self.assertNotEqual(self.V.audit_projection(changed, "audit"), projected["auditProjectionSHA256"])

    def test_added_r13_stages_must_cite_their_actual_bound_proof(self):
        stage = next(row for row in self.f.index["native_stages"] if row["stage"] == "worker_execution")
        stage["evidence_refs"].remove("held-r13")
        self.f.rows[:] = [row for row in self.f.rows if row["id"] != "audit"]
        self.f.audit()
        with self.assertRaisesRegex(self.V.InvalidReturn, "Stage omits its actual r13 proof: worker_execution"):
            self.x.validate()

    def test_original_v6_packer_is_pinned_without_execution(self):
        with self.x.oracles(), self.assertRaisesRegex(self.V.InvalidReturn, "original v6 packer"):
            M.validate(self.package, self.root, raw(self.f.index), "links", self.x.host, self.x.pins,
                self.x.dynamic, self.f.hash("previous"), "0" * 64)

    def test_loader_rejects_changed_executable_member_before_execution(self):
        directory = self.root / "changed-source"; directory.mkdir()
        for name, value in self.package.sourceBuffers.items():
            target = directory / name; target.parent.mkdir(parents=True, exist_ok=True); target.write_bytes(value)
        (directory / "source-manifest.json").write_bytes(self.package.sourceManifestRaw)
        marker = self.root / "unexpected-execution"
        changed = directory / "r13_tail_evidence.py"
        changed.write_text("from pathlib import Path\nPath(" + repr(str(marker)) + ").touch()\n")
        with self.assertRaisesRegex(ValueError, "Adapter member changed"):
            M.load_package(self.package.sourceManifestSHA256, directory)
        self.assertFalse(marker.exists())


    def test_native_adapter_qualification_remains_distinct_from_original_thirty_tests(self):
        result = self.x.validate()["sourceQualifications"]["r13ActualPackages"]
        self.assertEqual(result["nativeRecovery"]["testsRun"], 30)
        self.assertNotEqual(result["nativeRecovery"]["sourceManifestSHA256"],
                            result["nativeRecoveryAdapter"]["sourceManifestSHA256"])
        refs = self.f.links["r13"]["sourceQualifications"]
        refs["nativeRecoveryAdapter"] = refs["nativeRecovery"]
        with self.assertRaisesRegex(self.V.InvalidReturn, "package digest differs"):
            self.qualification("nativeRecoveryAdapter")

    def test_native_adapter_cannot_replace_the_frozen_contract_or_remote(self):
        ref = self.f.links["r13"]["sourceQualifications"]["nativeRecoveryAdapter"]["manifest"]
        original = self.f.values[ref]
        old_sha = self.x.dynamic["nativeRecoveryAdapter"]
        for name in ("native_recovery_contract_r13.py", "native_recovery_remote_r13.py"):
            with self.subTest(name=name):
                manifest = json.loads(original)
                next(row for row in manifest["files"] if row["path"] == name)["sha256"] = "0" * 64
                self.f.add(ref, raw(manifest))
                self.x.dynamic["nativeRecoveryAdapter"] = self.f.hash(ref)
                with self.assertRaisesRegex(self.V.InvalidReturn, "unchanged recovery contract/remote"):
                    self.policy("nativeRecoveryAdapter")
        self.f.add(ref, original)
        self.x.dynamic["nativeRecoveryAdapter"] = old_sha

    def test_failed_native_inspection_is_preserved_before_post_with_exact_bytes(self):
        report = self.native_adapter()
        self.assertFalse(report["historicalFailureNativeInputSubmitted"])
        self.assertTrue(report["originalMapsUnchanged"])
        self.change("recovery-failed-inspection", lambda value: value.update(phase="admit"))
        with self.assertRaisesRegex(self.V.InvalidReturn, "exact failed pre-POST inspection"):
            self.native_adapter()

    def test_failed_native_inspection_cannot_be_promoted_to_admission(self):
        original = copy.deepcopy(self.f.values["recovery-failed-inspection"])
        for key in ("nativeInputSubmitted", "recoveryAttemptMarkerPresent"):
            with self.subTest(key=key):
                value = copy.deepcopy(original); value[key] = True
                self.f.add("recovery-failed-inspection", value)
                self.x.native_failure_sha = self.f.hash("recovery-failed-inspection")
                with self.assertRaisesRegex(self.V.InvalidReturn, "relabeled or submitted native input"):
                    self.native_adapter()
        self.f.add("recovery-failed-inspection", original)
        self.x.native_failure_sha = self.f.hash("recovery-failed-inspection")

    def test_readonly_view_preserves_original_modes_and_exact_map_bytes(self):
        original = copy.deepcopy(self.f.values["recovery-readonly-view"])
        for mutate in (
            lambda value: value["files"][0]["source"].update(mode=0o400),
            lambda value: value["files"][1]["view"].update(sha256="0" * 64),
            lambda value: value.update(originalsUnchanged=False),
            lambda value: value.update(historicalSourceManifestSHA256="0" * 64),
        ):
            with self.subTest():
                value = copy.deepcopy(original); mutate(value)
                self.f.add("recovery-readonly-view", value)
                with self.assertRaisesRegex(self.V.InvalidReturn, "Readonly view"):
                    self.native_adapter()
        self.f.add("recovery-readonly-view", original)

    def test_readonly_view_requires_a_separate_physical_copy_in_the_new_namespace(self):
        original = copy.deepcopy(self.f.values["recovery-readonly-view"])
        for mutate in (
            lambda value: value.update(viewDirectory=self.package.native_adapter.ORIGINAL_DIRECTORY),
            lambda value: value["files"][0]["view"].update(inode=value["files"][0]["source"]["inode"]),
            lambda value: value["files"][0]["source"].pop("ctimeNS"),
        ):
            with self.subTest():
                value = copy.deepcopy(original); mutate(value)
                self.f.add("recovery-readonly-view", value)
                with self.assertRaisesRegex(self.V.InvalidReturn, "Readonly view"):
                    self.native_adapter()
        self.f.add("recovery-readonly-view", original)

    def test_native_observation_binds_the_exact_readonly_view_receipt(self):
        original = copy.deepcopy(self.f.values["recovery-observation"])
        for mutate in (
            lambda value: value["r13HistoricalReadonlyView"].update(readbackSHA256="0" * 64),
            lambda value: value["r13HistoricalReadonlyView"]["receipt"].update(originalsUnchanged=False),
            lambda value: value["r13HistoricalReadonlyView"].update(readbackPath="/tmp/substituted.json"),
        ):
            with self.subTest():
                value = copy.deepcopy(original); mutate(value)
                self.f.add("recovery-observation", value)
                with self.assertRaisesRegex(self.V.InvalidReturn, "exact readonly view receipt"):
                    self.native_adapter()
        self.f.add("recovery-observation", original)

    def test_native_view_composition_cannot_change_more_than_one_source_anchor(self):
        original = copy.deepcopy(self.f.values["recovery-observation"])
        for mutate in (
            lambda value: value["r13NativeRecoveryAdapter"].update(sourceAnchorCount=2),
            lambda value: value["r13NativeRecoveryAdapter"].update(contractSHA256="0" * 64),
            lambda value: value["r13NativeRecoveryAdapter"].update(sourceManifestSHA256=self.package.native_adapter.HISTORICAL_NATIVE_MANIFEST_SHA),
        ):
            with self.subTest():
                value = copy.deepcopy(original); mutate(value)
                self.f.add("recovery-observation", value)
                with self.assertRaisesRegex(self.V.InvalidReturn, "qualified single-anchor"):
                    self.native_adapter()
        self.f.add("recovery-observation", original)
        self.change("recovery-preparation",
                    lambda value: value["r13NativeRecoveryAdapter"].update(compositionBeforeSHA256="0" * 64))
        with self.assertRaisesRegex(self.V.InvalidReturn, "Prepared native adapter composition"):
            self.native_adapter()

    def test_handoff_keeps_the_same_native_adapter_and_readonly_view(self):
        for identity in ("owner", "dispatch", "held-r13"):
            with self.subTest(identity=identity):
                original = copy.deepcopy(self.f.values[identity])
                self.change(identity, lambda value: value["r13Provenance"]["nativeRecoveryAdapter"].update(testCount=30))
                with self.assertRaisesRegex(self.V.InvalidReturn, "separately qualified native adapter"):
                    self.native_adapter()
                self.f.add(identity, original)
        for identity in ("dispatch", "held-r13"):
            with self.subTest(identity=identity):
                original = copy.deepcopy(self.f.values[identity])
                self.change(identity, lambda value: value["r13HistoricalReadonlyView"].update(readbackSHA256="0" * 64))
                with self.assertRaisesRegex(self.V.InvalidReturn, "exact native readonly view"):
                    self.native_adapter()
                self.f.add(identity, original)

    def test_readonly_observer_has_separate_actual_qualification_and_original_admission(self):
        result = self.x.validate()
        qualified = result["sourceQualifications"]["r13ActualPackages"]
        self.assertNotEqual(qualified["observationAdapter"]["sourceManifestSHA256"],
                            qualified["nativeRecoveryAdapter"]["sourceManifestSHA256"])
        epoch = result["currentAuthority"]["recoveredPlanReview"]["observationEpoch"]
        self.assertEqual(epoch["nativeAdmissionSourceManifestSHA256"], self.x.dynamic["nativeRecoveryAdapter"])
        self.assertFalse(epoch["newNativeAdmissionCreated"])
        refs = self.f.links["r13"]["sourceQualifications"]
        refs["observationAdapter"] = refs["nativeRecoveryAdapter"]
        with self.assertRaisesRegex(self.V.InvalidReturn, "package digest differs"):
            self.qualification("observationAdapter")

    def test_observer_cannot_replace_its_qualified_entry_or_original_dependencies(self):
        ref = self.f.links["r13"]["sourceQualifications"]["observationAdapter"]["manifest"]
        original, old_sha = self.f.values[ref], self.x.dynamic["observationAdapter"]
        for name in ("native_observer_r13.py", "native_recovery_r13.py", "index_stat_epoch_r13.py",
                     "native_recovery_contract_r13.py", "native_recovery_remote_r13.py"):
            with self.subTest(name=name):
                manifest = json.loads(original)
                next(row for row in manifest["files"] if row["path"] == name)["sha256"] = "0" * 64
                self.f.add(ref, raw(manifest))
                self.x.dynamic["observationAdapter"] = self.f.hash(ref)
                with self.assertRaisesRegex(self.V.InvalidReturn, "Readonly observer replaced"):
                    self.policy("observationAdapter")
        self.f.add(ref, original)
        self.x.dynamic["observationAdapter"] = old_sha

    def test_failed_observer_remains_a_refusal_without_second_native_input(self):
        identity = self.f.links["r13"]["observationEpoch"]["historicalObservationFailure"]
        original = copy.deepcopy(self.f.values[identity])
        for key in ("nativeInputSubmittedByFailedObservation", "canonicalIndexWrittenOrReset",
                    "additionalRecoveryPromptSubmitted"):
            with self.subTest(key=key):
                value = copy.deepcopy(original); value[key] = True
                self.f.add(identity, value)
                self.x.epoch_history["historicalObservationFailure"] = self.f.hash(identity)
                with self.assertRaisesRegex(self.V.InvalidReturn, "failed observer was relabeled"):
                    self.index_epoch()
        self.f.add(identity, original)
        self.x.epoch_history["historicalObservationFailure"] = self.f.hash(identity)

    def test_strict_epoch_does_not_substitute_the_older_broader_normalization(self):
        report = self.index_epoch()
        refs = self.f.links["r13"]["observationEpoch"]
        diagnostic = self.f.values[refs["comparisonReadback"]]["normalizedContentSHA256"]
        self.assertNotEqual(report["strictNormalizedContentSHA256"], diagnostic)
        self.change(refs["strictFacts"], lambda value: value.update(strictNormalizedContentSHA256=diagnostic))
        self.x.epoch_history["strictFacts"] = self.f.hash(refs["strictFacts"])
        failed = self.change(refs["historicalObservationFailure"], lambda value:
            value["strictIndexEpochFacts"].update(
                sha256=self.f.hash(refs["strictFacts"]), bytes=len(raw(self.f.values[refs["strictFacts"]]))))
        self.x.epoch_history["historicalObservationFailure"] = self.f.hash(refs["historicalObservationFailure"])
        with self.assertRaisesRegex(self.V.InvalidReturn, "Historical strict index facts changed"):
            self.index_epoch()
        self.assertFalse(failed["canonicalIndexWrittenOrReset"])

    def test_epoch_preserves_original_raw_index_and_restoration_binding(self):
        refs = self.f.links["r13"]["observationEpoch"]
        original = self.f.values[refs["originalIndex"]]
        self.f.add(refs["originalIndex"], original + b"\0")
        with self.assertRaisesRegex(self.V.InvalidReturn, "original/current index bytes changed"):
            self.index_epoch()
        self.f.add(refs["originalIndex"], original)
        self.change("r13-binding", lambda value: value["currentCase"].update(indexSHA256=self.x.observed_index_sha))
        with self.assertRaisesRegex(self.V.InvalidReturn, "historical restoration index binding was rewritten"):
            self.index_epoch()

    def test_pure_index_comparison_rejects_mode_uid_gid_size_and_object_changes(self):
        helper = self.package.support.index_epoch
        for offset in (24, 28, 32, 36, 40):
            with self.subTest(entryOffset=offset):
                changed = bytearray(self.x.observed_index)
                changed[12 + offset] ^= 1
                changed[-20:] = hashlib.sha1(changed[:-20]).digest()
                with self.assertRaisesRegex(ValueError, "Index changed beyond"):
                    helper.compare_bytes(self.x.original_index, bytes(changed))
        self.assertEqual(helper.compare_bytes(self.x.original_index, self.x.observed_index),
                         self.x.index_comparison)

    def test_epoch_receipt_requires_integer_metadata_same_owner_and_distinct_copy(self):
        identity = self.f.links["r13"]["observationEpoch"]["receipt"]
        original = copy.deepcopy(self.f.values[identity])
        changes = (
            lambda value: value["originalIndexCopy"].update(nlink=True),
            lambda value: value["originalIndexCopy"].update(inode=value["observedIndexAtStage"]["inode"]),
            lambda value: value["observedIndexAtStage"].update(uid=value["originalIndexCopy"]["uid"] + 1),
            lambda value: value["originalAdmission"].update(uid=value["originalIndexCopy"]["uid"] + 1),
        )
        for mutate in changes:
            with self.subTest():
                value = copy.deepcopy(original); mutate(value)
                self.f.add(identity, value)
                with self.assertRaisesRegex(self.V.InvalidReturn, "metadata is incomplete|separate physical file"):
                    self.index_epoch()
        self.f.add(identity, original)

    def test_epoch_requires_the_exact_original_admitted_marker(self):
        self.change("recovery-observation", lambda value:
                    value["r13Recovery"]["attempt"].update(beforeSequence=7575))
        with self.assertRaisesRegex(self.V.InvalidReturn, "changed the original admitted marker"):
            self.index_epoch()

    def test_observer_bootstrap_and_preparation_cannot_be_replaced_together(self):
        refs = self.f.links["r13"]["observationEpoch"]
        self.f.add(refs["observerBootstrap"], b"SYNTHETIC SUBSTITUTED EXECUTION ADAPTER\n")
        self.change(refs["preparation"], lambda value:
                    value.update(observerBootstrapSHA256=self.f.hash(refs["observerBootstrap"])))
        with self.assertRaisesRegex(self.V.InvalidReturn, "bootstrap differs from the exact separately qualified source"):
            self.index_epoch()

    def test_later_observation_requires_live_pre_task_epoch_verification(self):
        original = copy.deepcopy(self.f.values["recovery-observation"])
        for mutate in (
            lambda value: value["r13IndexEpoch"].pop("verification"),
            lambda value: value["r13IndexEpoch"]["verification"]["currentCase"].update(indexSHA256=self.x.original_index_sha),
            lambda value: value["r13IndexEpoch"]["verification"].update(canonicalIndexWritten=True),
        ):
            with self.subTest():
                value = copy.deepcopy(original); mutate(value)
                self.f.add("recovery-observation", value)
                with self.assertRaisesRegex(self.V.InvalidReturn, "actual pre-Task strict index verification"):
                    self.index_epoch()
        self.f.add("recovery-observation", original)

    def test_observer_preparation_cannot_claim_stage_as_observe_or_new_admission(self):
        refs = self.f.links["r13"]["observationEpoch"]
        original = copy.deepcopy(self.f.values[refs["preparation"]])
        for mutate in (
            lambda value: value.update(phase="stage"),
            lambda value: value.update(nativeInputSubmitted=True),
            lambda value: value.update(nativeAdmissionSourceManifestSHA256=self.x.dynamic["observationAdapter"]),
            lambda value: value.update(nativeOperationSHA256="0" * 64),
        ):
            with self.subTest():
                value = copy.deepcopy(original); mutate(value)
                self.f.add(refs["preparation"], value)
                with self.assertRaisesRegex(self.V.InvalidReturn, "Readonly observer preparation differs"):
                    self.index_epoch()
        self.f.add(refs["preparation"], original)

    def test_post_task_handoff_retains_epoch_without_claiming_unchanged_current_index(self):
        for identity in ("owner", "dispatch", "held-r13"):
            with self.subTest(identity=identity):
                original = copy.deepcopy(self.f.values[identity])
                self.change(identity, lambda value: value["r13Provenance"]["observationAdapter"].update(testCount=66))
                with self.assertRaisesRegex(self.V.InvalidReturn, "Handoff lost the separately qualified readonly observation"):
                    self.index_epoch()
                self.f.add(identity, original)
        for identity in ("dispatch", "held-r13"):
            with self.subTest(identity=identity):
                original = copy.deepcopy(self.f.values[identity])
                self.change(identity, lambda value: value["r13IndexEpoch"].update(
                    verification=copy.deepcopy(self.f.values["recovery-observation"]["r13IndexEpoch"]["verification"])))
                with self.assertRaisesRegex(self.V.InvalidReturn, "Post-Task Handoff must retain the epoch receipt"):
                    self.index_epoch()
                self.f.add(identity, original)
        self.change("owner", lambda value: value.update(r13IndexEpoch=copy.deepcopy(self.f.values["dispatch"]["r13IndexEpoch"])))
        with self.assertRaisesRegex(self.V.InvalidReturn, "Data-only owner preparation claims"):
            self.index_epoch()

    def test_no_extra_final_key_or_missing_stage_is_accepted(self):
        for mutate in (lambda value: value.update(preparation={}), lambda value: value["native_stages"].pop()):
            with self.subTest():
                index = copy.deepcopy(self.f.index); mutate(index)
                with self.assertRaises(self.V.InvalidReturn):
                    self.V.contract_shape(index, self.f.contract)


if __name__ == "__main__":
    unittest.main(verbosity=2)
