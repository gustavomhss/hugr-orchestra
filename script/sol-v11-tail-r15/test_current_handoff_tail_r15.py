"""Synthetic integration of the actual qualified Handoff and Tail compositions.

The separate C2 tests execute its real pure predicate. For code/continuation source
composition here, a named spy substitutes only that already-tested external
predicate; no synthetic C2 or native artifact is represented as an actual result.
"""
import base64
import contextlib
import copy
import json
import os
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import patch

import tail_r15 as E
import tail_c2_r14 as C2
import tail_adapter_r15 as A
import test_tail_c2_r15 as F

HERE = Path(__file__).resolve().parent
NATIVE = Path(os.environ["R15_NATIVE_SOURCE"]).resolve()
SHARED = NATIVE.parent / "shared"
MANIFEST_RAW = (HERE / "source-manifest.json").read_bytes()
MANIFEST_SHA = E.sha(MANIFEST_RAW)


class CurrentTailIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.stack = contextlib.ExitStack(); self.addCleanup(self.stack.close)
        self.package = E.bootstrap(HERE, MANIFEST_SHA, F.HISTORICAL, NATIVE,
            Path(os.environ["R15_C2_SOURCE"]).resolve(), restorer_directory=NATIVE.parent / "restore",
            credentials_directory=NATIVE.parent / "credentials", native_directory=SHARED / "native-round-r14-r6",
            historical_handoff_directory=SHARED / "handoff-r13-r3", handoff_directory=SHARED / "handoff-r14-r5",
            legacy_directory=SHARED / "restorer-r13",
            control_directory=Path(os.environ.get("R15_CONTROL_SOURCE", HERE.parent / "sol-control-addendum-r15")).resolve())
        nf = self.package["nativeFiles"]
        E.load("native_bridge_r15", nf["native_bridge_r15.py"], NATIVE / "native_bridge_r15.py")
        self.H = E.load("handoff_bridge_r15", nf["handoff_bridge_r15.py"], NATIVE / "handoff_bridge_r15.py")
        E.load("synthetic_bridge_r15", nf["synthetic_bridge_r15.py"], NATIVE / "synthetic_bridge_r15.py")
        fixture_module = E.load("synthetic_handoff_fixture_for_tail_r15",
            nf["test_handoff_bridge_r15.py"], NATIVE / "test_handoff_bridge_r15.py")
        self.fixture = fixture_module.HandoffR15Tests(
            "test_complete_real_restorer_cold_native_and_handoff_reconstruction")
        self.addCleanup(self.fixture.doCleanups)
        self.fixture.setUp()  # Fixture only; no historical test method is executed.
        h = self.fixture
        held = copy.deepcopy(h.held)
        held["taskCall"]["data"]["tool"] = "task"
        held["taskBound"]["data"]["taskId"] = held["taskID"]
        self.package["nativeEnv"] = h.env
        self.package["handoffModule"] = self.H
        # This fixture exercises the pre-addendum path; control-specific tests
        # supply an explicit synthetic source and authority below.
        self.qualified_control_source = self.package["control"]
        self.package["control"] = None
        self.hfiles, self.hmodules = h.files, h.modules
        self.hf = types.SimpleNamespace(bundle=h.bundle, context=h.context, bound=h.bound, owner=h.owner,
            owner_raw=h.owner_raw, dispatch=h.dispatch, held=held, operator=h.operator, manifest=h.manifest,
            c=h.f.c, host=h.f.authority["executionHost"], modules=h.modules,
            dispatch_raw=h.b.encoded(h.dispatch), held_raw=h.b.encoded(held))
        self.qualification = F.FIXTURE.synthetic_qualification()
        self.stack.enter_context(patch.object(self.package["c2"], "C2_QUALIFICATION_SHA256", E.sha(self.qualification)))
        getter = h.f.getter_bundle
        self.getter_packet = {"readback": getter["reviewerReadback"],
                              **{name: getter["qualification"]["evidence"][name] for name in ("run", "jobs")}}
        self.getter_raw = h.b.encoded(self.getter_packet)
        qualified = h.bound["state"]["additiveC2"]["qualification"]
        self.getter_proof = {key: qualified[key] for key in
                             ("sourceManifestSHA256", "sourceCommit", "runID", "jobID", "attempt")}
        self.getter_proof.update(readbackSHA256=getter["reviewerReadback"]["sha256"],
                                 controlCount=qualified["testsRun"])
        # The native synthetic fixture has placeholder subprocess stdout. Keep
        # the Tail work-card binding real and stub only that external proof parser.
        def synthetic_probe_source(_context, packet):
            if packet != self.getter_packet:
                raise ValueError("Synthetic portable getter qualification differs")
            return self.getter_proof
        self.stack.enter_context(patch.object(self.package["getter"]["entry"], "bound_qualification",
                                            side_effect=synthetic_probe_source))
        # Reuse the fixture's already built real factory and its declared synthetic
        # byte oracles. No authority reconstruction, H3 predicate or COLD validator is mocked.
        self.stack.enter_context(patch.object(self.H, "bootstrap_handoff", return_value=h.bridge))
        self.handoff, self.library = E.bridge(self.package, self.hf.bundle, self.hf.context)
        self.P, self.R, self.S = (self.library[key] for key in ("prep", "runtime", "source"))
        self.operator = E.sha(self.package["files"]["tail_r15.py"])
        self.links = {name: self.P.descriptor(raw) for name, raw in (
            ("ownerPreparation", self.hf.owner_raw), ("firstDispatch", self.hf.dispatch_raw),
            ("heldObservation", self.hf.held_raw), ("c2Qualification", self.qualification),
            ("getterQualification", self.getter_raw))}
        self.candidate = self.build("candidate", self.links)

    def build(self, kind, links):
        return self.P.build(kind, links, self.hf.context, self.handoff, self.library["modules"],
                            self.package["tailFiles"], MANIFEST_SHA, self.operator)

    def operation(self, phase, observation, *, supplement=None):
        value = {"schema": "sol-native-tail-operation-result-r15", "phase": phase,
            "observation": observation, "observationSHA256": self.P.sha(self.P.encoded(observation)),
            "operatorAccepted": True, "r15Provenance": dict(self.candidate["r15Provenance"],
                operationSourceSHA256="d" * 64, phase=phase)}
        if supplement is not None:
            value["r14C2Publication"] = supplement
            value["getterAddendumPublication"] = {"syntheticGetterPublicationSpy": True}
        return self.P.encoded(value)

    def later_preparations(self):
        held, state = self.hf.held, self.candidate["state"]
        artifact, hold = held["artifact"], held["hold"]
        cases = [{"file": "packages/tui/test/util/error.test.ts", "name": "synthetic case " + str(i)}
                 for i in range(5)]
        checks = [{"id": name, "status": "pass", "run": 111 + i, "job": 211 + i, "attempt": 1,
                   "snapshot": "a" * 40, "invocation": "synthetic source-composition fixture",
                   "workflow": ".github/workflows/synthetic.yml"}
                  for i, name in enumerate(("repo:bun run lint", "repo:bun run typecheck", "repo:bun run test:ci"))]
        checks[-1]["testCases"] = cases
        receipt = {"version": 1, "platform": "linux", "repository": "gustavomhss/hugr-orchestra",
            "worktree": artifact["worktree"], "base": artifact["baseSHA"],
            "head": artifact["headSHA"], "tree": artifact["resultTree"],
            "holdChallenge": hold["data"]["challenge"], "expectedPackageCases": cases, "checks": checks}
        publication = {"schema": "sol-candidate-c-publication-v1", "installed": True,
            "host": self.S.current_host(self.hf.host, state), "holdEventID": hold["id"],
            "holdChallenge": hold["data"]["challenge"], "validationRecordID": state["validationRecordID"],
            "resultTree": artifact["resultTree"], "worktree": artifact["worktree"],
            "baseSHA": artifact["baseSHA"], "heldObservationSHA256": self.P.sha(self.hf.held_raw),
            "envelopePath": self.library["modules"]["code_review_v11"].PUBLIC_CONFIG["receiptDirectory"] +
                            "/" + artifact["headSHA"] + ".json",
            "envelopeSHA256": "1" * 64, "payloadDigest": "2" * 64,
            "capture": {"digest": "2" * 64, "receipt": receipt}}
        supplement = {"syntheticExternalGateSpy": True}
        publication_raw = self.operation("c-publish",
            {"kind": "sol-c-phase-result-v1", "phase": "publish", "result": publication},
            supplement=supplement)
        code_links = dict(self.links, publicationResult=self.P.descriptor(publication_raw))
        code = self.build("code", code_links)
        code_sequence = held["observation"]["parentHead"] + 10
        code_receipt = {"id": "evt_synthetic_current_code_approve", "seq": code_sequence,
            "type": "maestro.review.received.2", "aggregateID": state["sessionID"],
            "data": {"stage": "code", "validationRecordID": state["validationRecordID"],
                "sessionID": state["sessionID"], "projectID": state["projectID"],
                "workCardHash": state["workCardHash"], "reviewMethodVersion": "review-v2/code/standard",
                "hostedChecksDigest": publication["payloadDigest"], "verdict": "APPROVE",
                "hostRound": {"executionTier": "standard"},
                "artifact": dict(artifact, workCardHash=state["workCardHash"])}}
        observation = {"schema": "sol-code-review-observation-v1", **self.S.current_host(self.hf.host, state),
            "active": {}, "pendingInputs": 0, "parentHead": code_sequence + 2, "heldCandidate": copy.deepcopy(held),
            "currentCapture": {"digest": publication["payloadDigest"], "receipt": receipt,
                "envelopePath": publication["envelopePath"], "envelopeSHA256": publication["envelopeSHA256"]},
            "events": [code_receipt]}
        links = dict(code_links, codeObservationResult=self.P.descriptor(self.operation("code-observe", observation)))
        continuation = self.build("continuation", links)
        return code, continuation, supplement, publication

    def test_all_current_and_historical_dependency_rosters_are_authenticated(self):
        self.assertEqual(len(self.package["tailFiles"]), 50)
        self.assertEqual(len(self.package["c2Package"]["context"]["files"]), 18)
        self.assertEqual(self.package["dependencies"]["historicalTailManifestSHA256"], A.TAIL_MANIFEST_SHA256)
        self.assertEqual(self.package["dependencies"]["c2SourceManifestSHA256"], C2.C2_MANIFEST_SHA256)
        self.assertEqual(self.handoff["activeReviewPath"],
            self.H.active_review_path(self.hf.bound["state"], self.fixture.env))
        native_pin = self.package["dependencies"]["nativeSourceManifestSHA256"]
        self.assertEqual(native_pin, self.package["nativeEnv"]["manifestSHA256"])
        control_generation = "controlSourceManifestSHA256" in self.package["manifest"]["externalDependencies"]
        if control_generation:
            self.assertEqual(self.package["dependencies"]["controlSourceManifestSHA256"],
                             self.package["nativeEnv"]["manifest"]["controlAddendumSourceManifestSHA256"])
            self.assertIsNotNone(self.qualified_control_source)
        else:
            self.assertEqual(native_pin, E.NATIVE_MANIFEST)
            self.assertIsNone(self.qualified_control_source)
        legacy = self.package["nativeEnv"]["external"]["legacyRestorer"][1]
        self.assertEqual(legacy["expectedTestCount"], 42)
        self.assertEqual(E.roster_paths(legacy), [row["file"] for row in legacy["files"]])
        self.assertEqual(len(E.roster_paths(legacy)), 9)
        self.assertEqual(self.hf.operator, E.sha(self.package["nativeFiles"]["handoff_bridge_r15.py"]))

    def test_factory_binds_five_argument_provenance_without_mutating_historical_modules(self):
        before = {name: self.handoff["modules"][name].__r15_composition_sha256__
                  for name in ("held_candidate_v11", "execution_support_v11", "v11_post_support")}
        proof = self.handoff["prep"].provenance(self.hf.context, self.handoff["modules"], self.hfiles,
                                               self.hf.manifest, self.hf.operator)
        self.assertEqual(proof, self.hf.owner["r15Provenance"])
        self.assertEqual(proof["sourceStateSHA256"], self.hf.bound["authority"]["stateSHA256"])
        authority = proof["r15Authority"]
        self.assertEqual(authority["sharedSealedAncestor"], self.hf.bound["baselinePrefix"])
        self.assertEqual(authority["historicalExecutionCheckpoint"]["checkpointSourceHost"],
                         self.fixture.b.HISTORICAL_EXECUTION_HOST)
        self.assertNotEqual(proof["sourceStateSHA256"], proof["historicalV11StateSHA256"])
        self.assertEqual(before, {name: self.handoff["modules"][name].__r15_composition_sha256__ for name in before})
        self.assertEqual(self.handoff["modules"]["held_candidate_v11"].CARD, "sol-native-scope-recovery-v11")

    def test_current_candidate_preparation_keeps_authority_and_c2_qualification_separate(self):
        self.assertEqual(self.candidate["schema"], "sol-native-tail-prepared-r15")
        self.assertEqual(self.candidate["r15Authority"], self.hf.bundle)
        self.assertEqual(self.candidate["r15Provenance"]["handoffManifestSHA256"], self.hf.manifest)
        self.assertEqual(self.candidate["r15Provenance"]["historicalTailManifestSHA256"], E.TAIL_MANIFEST)
        self.assertEqual(self.candidate["r15Provenance"]["c2SourceManifestSHA256"], E.C2_MANIFEST)
        self.assertEqual(self.candidate["state"]["workCardID"], self.fixture.env["prepare"].additive.SUCCESSOR_CARD)
        self.assertEqual(self.candidate["state"]["intentSHA256"], self.hf.c.INTENT_SHA)
        self.assertFalse(self.candidate["nativeAuthorityCreated"])
        self.assertIn("OPEN/P2", self.candidate["r15Provenance"]["c4Disposition"])

    def test_qualified_control_source_refuses_legacy_state_without_new_authority(self):
        # The legacy fixture remains synthetic and unchanged. Compose the actual
        # new source at the unit seam and require the production addendum guard.
        self.assertIsNotNone(self.qualified_control_source)
        self.package["control"] = self.qualified_control_source
        handoff, library = E.bridge(self.package, self.hf.bundle, self.hf.context)
        with self.assertRaisesRegex(ValueError, "qualified control source requires accepted native addendum"):
            library["prep"].build("candidate", self.links, self.hf.context, handoff, library["modules"],
                                  self.package["tailFiles"], MANIFEST_SHA, self.operator)

    def test_new_workflow_h3_boundary_preserves_frozen_candidate_predicates(self):
        control = self.qualified_control_source
        self.assertIsNotNone(control)
        old_gate = self.package["c2Package"]["gate"]
        held, _, attestation, _, _, _ = F.FIXTURE.synthetic_binding()
        new_document = "11111111-2222-4333-8444-555555555555"
        held["taskCall"]["data"]["input"]["workflow"]["documentID"] = new_document
        full_host = {**{key: held["host"][key] for key in ("runID", "jobID", "attempt")},
                     "workflowSource": "a" * 40, "branch": "synthetic-control-branch"}
        held["executionHost"] = full_host
        held["r15CurrentGuard"] = {"executionHost": full_host, "runtime": {"executionHost": full_host}}
        raw = self.package["c2Package"]["support"].encoded(held)
        attestation["heldObservationSHA256"] = E.sha(raw)
        proof = {"proofSHA256": "a" * 64, "documentID": new_document,
                 "publication": {"documentID": new_document, "activeVersionID": "synthetic-version",
                                 "projectID": held["projectID"]},
                 "executionHost": full_host,
                 "planRevisionID": held["planRevisionID"], "contextRecordID": held["contextRecordID"],
                 "contextHash": held["contextHash"]}
        adapted, context, provenance = control["entry"].bind_control_context(control["context"], old_gate, proof)
        original_source = control["context"]["frozen"]["files"]["candidate_gate_r14.py"]
        with self.assertRaisesRegex(ValueError, "exact original C2 boundary source"):
            control["context"]["boundaryAdapter"].bind_candidate_boundary(old_gate, original_source + b"\n", proof)
        self.assertIs(context["gate"], adapted)
        self.assertIs(context["getterContext"]["gate"], adapted)
        c2_bound, getter_bound, control_bound = self.package["getter"]["adapter"].bind_control_contexts(
            control, self.package["getter"], self.package["c2Package"], {"nativeProof": proof})
        self.assertIs(c2_bound["gate"], getter_bound["context"]["gate"])
        self.assertIs(c2_bound["gate"], control_bound["context"]["gate"])
        self.assertIs(c2_bound["gate"], control_bound["context"]["getterContext"]["gate"])
        self.assertIs(self.package["c2Package"]["gate"], old_gate)
        self.assertEqual(adapted.native_boundary(held, attestation, E.sha(raw))["taskID"], held["taskID"])
        self.assertEqual(provenance["controlProofSHA256"], proof["proofSHA256"])
        with self.assertRaises(ValueError):
            old_gate.native_boundary(held, attestation, E.sha(raw))
        for kind in ("wrong-document", "old-plan", "wrong-context", "wrong-host", "wrong-branch", "wrong-workflow", "wrong-guard-host", "wrong-project", "wrong-write", "changed-frozen-N", "no-approve"):
            changed = copy.deepcopy(held)
            if kind == "wrong-document":
                changed["taskCall"]["data"]["input"]["workflow"]["documentID"] = "22222222-2222-4222-8222-222222222222"
            elif kind == "old-plan":
                changed["planRevisionID"] = "different-plan"
            elif kind == "wrong-context":
                changed["contextHash"] = "b" * 64
            elif kind == "wrong-host":
                changed["host"]["jobID"] += 1
            elif kind == "wrong-branch":
                changed["executionHost"]["branch"] = "other-branch"
            elif kind == "wrong-workflow":
                changed["executionHost"]["workflowSource"] = "d" * 40
            elif kind == "wrong-guard-host":
                changed["r15CurrentGuard"]["executionHost"]["branch"] = "other-branch"
            elif kind == "wrong-project":
                changed["projectID"] = "other-project"
            elif kind == "wrong-write":
                changed["artifact"]["changedPaths"] = ["other"]
            elif kind == "changed-frozen-N":
                changed["files"][1]["sha256"] = "c" * 64
            else:
                changed["planReview"]["data"]["verdict"] = "FIX_FIRST"
            changed_raw = self.package["c2Package"]["support"].encoded(changed)
            changed_attestation = dict(attestation, heldObservationSHA256=E.sha(changed_raw))
            with self.subTest(kind=kind), self.assertRaises(ValueError):
                adapted.native_boundary(changed, changed_attestation, E.sha(changed_raw))

    def test_new_control_candidate_cannot_replace_live_receipts_with_source_qualification(self):
        self.assertIsNotNone(self.qualified_control_source)
        entry = self.qualified_control_source["entry"]
        context = self.qualified_control_source["context"]
        # Use the actual qualified verifier with no forged success stubs: a
        # source-only/empty packet and an asserted PASS never establish a probe.
        with self.assertRaises((ValueError, KeyError)):
            entry.verify_probe(context, {"outcome": "PASS"}, b"{}", b"{}", b"{}", {}, b"{}", {})

    def test_an_old_card_or_swapped_current_authority_cannot_prepare_a_candidate(self):
        for variant in ("old-card", "authority"):
            changed = copy.deepcopy(self.links)
            if variant == "old-card":
                held = copy.deepcopy(self.hf.held)
                held["workCardID"] = "sol-native-scope-recovery-v11"
                changed["heldObservation"] = self.P.descriptor(self.P.encoded(held))
            else:
                owner = copy.deepcopy(self.hf.owner)
                owner["r15Authority"]["authority"]["sha256"] = "a" * 64
                changed["ownerPreparation"] = self.P.descriptor(self.P.encoded(owner))
            with self.subTest(variant=variant), self.assertRaises(ValueError):
                self.build("candidate", changed)

    def test_fresh_authority_context_populates_original_native_environment(self):
        env = self.package["nativeEnv"]
        old_campaign = env.pop("campaign")
        self.addCleanup(env.update, campaign=old_campaign)
        copied = dict(env)
        authority = self.hf.bound["authority"]
        b = env["common"]
        tampered = dict(authority, campaign=dict(authority["campaign"], sha256="0" * 64))
        with self.assertRaisesRegex(ValueError, "campaign differs"):
            E.bind_authority_campaign(dict(self.hf.bundle, authority=b.asset(b.encoded(tampered))), env)
        self.assertNotIn("campaign", env)

        original_context = self.H.context_for_bundle
        def fresh_context(bundle, initial, manifest):
            self.assertIs(initial, env)
            return original_context(bundle, copied, manifest)
        with patch.object(self.H, "context_for_bundle", side_effect=fresh_context):
            context = E.authority_context(self.package, self.hf.bundle)
        self.assertEqual(context["mapping"]["executionHost"], self.hf.host)
        self.assertEqual(env["campaign"]["raw"], b.unpack(authority["sources"]["campaign"]))
        self.assertEqual(env["campaign"]["descriptor"], authority["campaign"])
        self.assertEqual(copied["campaign"]["descriptor"], authority["campaign"])

    def test_compact_handoff_observations_use_the_same_owner_bytes_before_candidate(self):
        reference = self.H.preparation_reference(self.hf.owner_raw)
        links = dict(self.links)
        records = {"firstDispatch": self.hf.dispatch, "heldObservation": self.hf.held}
        for name, record in records.items():
            links[name] = self.P.descriptor(self.P.encoded(dict(record, handoffPreparationReference=reference)))
        self.assertEqual(self.build("candidate", links)["state"], self.candidate["state"])
        wrong = dict(reference, sha256="a" * 64)
        links["heldObservation"] = self.P.descriptor(self.P.encoded(
            dict(self.hf.held, handoffPreparationReference=wrong)))
        with self.assertRaisesRegex(ValueError, "references different owner preparation bytes"):
            self.build("candidate", links)

    def test_compact_preparation_reconstructs_exact_candidate_and_runtime_owner(self):
        reference = self.package["ownerReference"]
        owner_link = reference.descriptor(self.hf.owner_raw)
        resolver = E.make_owner_resolver(self.package, raw=self.hf.owner_raw)
        handoff, library = E.bridge(self.package, self.hf.bundle, self.hf.context, owner_resolver=resolver)
        prep = library["prep"]
        links = dict(self.links, ownerPreparation=owner_link)
        domain = (self.hf.context, handoff, library["modules"], self.package["tailFiles"], MANIFEST_SHA, self.operator)
        compact = prep.build("candidate", links, *domain)
        self.assertEqual(compact["schema"], reference.COMPACT_SCHEMA)
        self.assertNotIn("r15Authority", compact)
        self.assertEqual(compact["state"], self.candidate["state"])
        self.assertEqual(compact["r15Provenance"], self.candidate["r15Provenance"])
        self.assertEqual(prep.validate(compact, *domain), compact)
        wire = prep.encoded(compact)
        self.assertLess(len(wire) + len(self.hf.owner_raw), len(prep.encoded(self.candidate)))
        packet = prep.packet("c-attest", wire, self.hf.held["observation"]["parentHead"] + 100)
        self.assertEqual(prep.unpack(packet, "preparation")[0], wire)
        _, payload, _ = library["runtime"].build(packet, *domain)
        self.assertEqual(payload["r15Authority"], self.hf.bundle)
        self.assertEqual(payload["ownerPreparationSHA256"], owner_link["sha256"])
        self.assertEqual(E.prepared_authority(compact, reference, resolver), self.hf.bundle)
        forged_link = dict(owner_link, bytes=owner_link["bytes"] - 1)
        with self.assertRaisesRegex(ValueError, "second owner preparation"):
            prep.validate(dict(compact, links=dict(links, ownerPreparation=forged_link)), *domain)
        with self.assertRaisesRegex(ValueError, "repeats owner authority"):
            prep.validate(dict(compact, r15Authority=self.hf.bundle), *domain)
        reference.check_operation(owner_link, {"ownerPreparationReference": owner_link})
        with self.assertRaisesRegex(ValueError, "different owner bytes"):
            reference.check_operation(owner_link, {"ownerPreparationReference": forged_link})

    def test_additive_card_requires_its_exact_separate_getter_qualification(self):
        missing = dict(self.links)
        missing.pop("getterQualification")
        with self.assertRaisesRegex(ValueError, "qualification and work card"):
            self.build("candidate", missing)
        wrong_packet = dict(self.links, getterQualification=self.P.descriptor(b'{"synthetic":false}'))
        with self.assertRaisesRegex(ValueError, "portable getter qualification differs"):
            self.build("candidate", wrong_packet)
        self.assertEqual(self.candidate["getterSourceQualification"], self.getter_proof)
        original = self.P.original_chain
        def changed_state(*args):
            owner, dispatch, held, state = original(*args)
            addition = state["additiveC2"]
            changed = dict(addition, qualification=dict(addition["qualification"], jobID=1300))
            return owner, dispatch, held, dict(state, additiveC2=changed)
        with patch.object(self.P, "original_chain", side_effect=changed_state), \
             self.assertRaisesRegex(ValueError, "work card qualification"):
            self.build("candidate", self.links)

    def test_getter_publication_replays_both_original_h3_inputs(self):
        getter = self.package["getter"]
        entry, adapter, context = getter["entry"], getter["adapter"], getter["context"]
        legacy, support = self.package["c2"], context["support"]
        publication = {"installed": True, "payloadDigest": "1" * 64, "envelopeSHA256": "2" * 64,
                       "envelopePath": "/synthetic/candidate-C.json"}
        held, attestation = b'{"held":true}', b'{"attested":true}'
        current = (b'{"current":1}', b'{"current":2}')
        qualification_raw, receipt_raw = b'{"source":"synthetic"}', b'{"receipt":"synthetic"}'
        original = {key: value for key, value in publication.items() if key != "installed"}
        original["gates"] = [
            {"stage": stage, "outcome": "PASS", "originalHeldSHA256": E.sha(held),
             "currentHeldSHA256": E.sha(current[i]), "attestationSHA256": E.sha(attestation),
             "payloadDigest": publication["payloadDigest"], "custody": {"synthetic": True},
             "envelopeSHA256": None if i == 0 else publication["envelopeSHA256"]}
            for i, (stage, _) in enumerate(adapter.STAGES)]
        original["evidence"] = {"attestation": legacy.asset(attestation, support)}
        original["evidence"].update({name: legacy.asset(current[i], support)
                                     for i, (_, name) in enumerate(adapter.STAGES)})
        verified = {"outcome": "PASS", "syntheticTestOfComposition": True}
        getter_sidecar = {"schema": adapter.PUBLICATION_SCHEMA, **{key: original[key] for key in
            ("payloadDigest", "envelopeSHA256", "envelopePath")},
            "qualificationSHA256": E.sha(qualification_raw), "candidateReceipt": entry.bound_assets(receipt_raw),
            "originalC2PublicationSHA256": E.sha(support.encoded(original)),
            "gates": [adapter.gate_record(stage, original["gates"][i], verified, receipt_raw, support)
                      for i, (stage, _) in enumerate(adapter.STAGES)]}
        with patch.object(entry, "verify_probe", return_value=verified) as verifier:
            self.assertEqual(adapter.check_publication(getter_sidecar, publication, held, qualification_raw,
                                                       original, context, entry, legacy), getter_sidecar)
            self.assertEqual([call.args[3] for call in verifier.call_args_list], list(current))
            altered = copy.deepcopy(getter_sidecar)
            altered["gates"][1]["currentHeldSHA256"] = altered["gates"][0]["currentHeldSHA256"]
            with self.assertRaisesRegex(ValueError, "receipts differ"):
                adapter.check_publication(altered, publication, held, qualification_raw,
                                          original, context, entry, legacy)
            with self.assertRaisesRegex(ValueError, "published C"):
                adapter.check_publication(getter_sidecar, dict(publication, envelopeSHA256="3" * 64),
                                           held, qualification_raw, original, context, entry, legacy)

    def test_control_qualification_requires_native_asset_and_exact_qualified_source(self):
        adapter = self.package["getter"]["adapter"]
        getter = self.package["getter"]["entry"]
        support = self.package["getter"]["context"]["support"]
        source_pin = "a" * 64
        raw, native_raw = b'{"packet":"synthetic"}', b'{"native":"synthetic"}'
        qualification = {"sourceManifestSHA256": source_pin, "controlCount": 4}
        checker_result = {"proofSHA256": E.sha(native_raw), "qualificationSHA256": E.sha(raw),
                          "sourceManifestSHA256": source_pin, "executionHost": {"synthetic": True}}
        entry = types.SimpleNamespace(bound_qualification=lambda _ctx, packet: qualification)
        context = {"support": support, "getter": getter, "manifestSHA256": source_pin}
        control = {"context": context, "entry": entry}
        state = {"controlAddendum": getter.bound_assets(native_raw)}
        handoff = {"env": {"checkControlAddendumProof": lambda proof: checker_result}}
        self.assertIsNone(adapter.qualified_control({}, None, None, {}, None))
        with self.assertRaisesRegex(ValueError, "requires accepted native addendum"):
            adapter.qualified_control({}, None, control, {}, None)
        self.assertEqual(adapter.qualified_control(state, raw, control, handoff, {"getter": True})["nativeProof"],
                         checker_result)
        baseline = b"synthetic indexed baseline"
        def checked_with_baseline(proof, *, read_baseline=None, read_public_install=None):
            self.assertEqual(proof, native_raw)
            self.assertEqual(read_baseline({"path": "/synthetic/baseline", "bytes": len(baseline),
                                            "sha256": E.sha(baseline)}), baseline)
            self.assertEqual(read_public_install({"path": "/synthetic/public", "bytes": len(baseline),
                                                  "sha256": E.sha(baseline)}), baseline)
            return checker_result
        with_index = {"env": {"checkControlAddendumProof": checked_with_baseline}}
        self.assertEqual(adapter.qualified_control(state, raw, control, with_index, {"getter": True},
            read_baseline=lambda descriptor: baseline, read_public_install=lambda descriptor: baseline)["nativeProof"], checker_result)
        for forged in (dict(qualification, sourceManifestSHA256="c" * 64),
                       dict(qualification, controlCount=3)):
            with patch.object(entry, "bound_qualification", return_value=forged), \
                 self.assertRaisesRegex(ValueError, "qualification differ"):
                adapter.qualified_control(state, raw, control, handoff, {"getter": True})
        with self.assertRaisesRegex(ValueError, "qualification must agree"):
            adapter.qualified_control(state, None, control, handoff, {"getter": True})
        with self.assertRaisesRegex(ValueError, "prior getter qualification"):
            adapter.qualified_control(state, raw, control, handoff, None)
        for key in ("proofSHA256", "qualificationSHA256", "sourceManifestSHA256"):
            changed = dict(checker_result, **{key: "b" * 64})
            with self.subTest(changed=key), self.assertRaisesRegex(ValueError, "qualification differ"):
                adapter.qualified_control(state, raw, control,
                    {"env": {"checkControlAddendumProof": lambda proof: changed}}, {"getter": True})

    def test_control_candidate_is_verified_before_legacy_gate_is_persisted(self):
        adapter = self.package["getter"]["adapter"]
        support = self.package["getter"]["context"]["support"]
        namespace = {"synthetic": True}
        prior = Path("/synthetic/c2-supplement-candidate-r14-" + "a" * 32)
        original = types.SimpleNamespace(original=types.SimpleNamespace(inputs=lambda _n:
            (Path("/synthetic"), prior, b"held", b"current", b"attestation", {})),
            candidate_path=lambda _p: Path("/synthetic/getter"), qualification={"synthetic": True},
            gate=unittest.mock.Mock())
        wrapper = adapter.CandidateC2WithControl.__new__(adapter.CandidateC2WithControl)
        wrapper.original, wrapper.support = original, support
        values = [(b'{"outcome":"PASS"}', {"synthetic": "coercion"}),
                  (b'{"getter":true}', {"synthetic": "getter"})]
        with patch.object(support, "read_regular", side_effect=values), \
             patch.object(wrapper, "verify", side_effect=ValueError("coercion proof rejected")), \
             patch.object(support, "save_new") as save:
            with self.assertRaisesRegex(ValueError, "coercion proof rejected"):
                wrapper.gate("before-signing", namespace, "f" * 64)
        original.gate.assert_not_called()
        save.assert_not_called()

    def test_control_candidate_must_bind_new_plan_and_current(self):
        match = self.package["getter"]["adapter"].match_control_boundary
        native = {"planRevisionID": "new-plan", "contextRecordID": "new-context", "contextHash": "a" * 64}
        match({"boundary": dict(native)}, native)
        for field in native:
            boundary = dict(native, **{field: "old"})
            with self.subTest(field=field), self.assertRaisesRegex(ValueError, "newly accepted Plan"):
                match({"boundary": boundary}, native)

    def test_control_publication_replays_both_h3_inputs_and_binds_getter(self):
        getter = self.package["getter"]
        adapter, entry, support = getter["adapter"], getter["entry"], getter["context"]["support"]
        legacy = self.package["c2"]
        publication = {"installed": True, "payloadDigest": "1" * 64, "envelopeSHA256": "2" * 64,
                       "envelopePath": "/synthetic/candidate-C.json"}
        held, attestation = b'{"held":true}', b'{"attested":true}'
        current = (b'{"current":1}', b'{"current":2}')
        qualification, getter_qualification = b'{"control":true}', b'{"getter":true}'
        receipt, getter_receipt = b'{"coercion":true}', b'{"typeerror":true}'
        original = {key: value for key, value in publication.items() if key != "installed"}
        original["gates"] = [{"stage": stage, "outcome": "PASS", "originalHeldSHA256": E.sha(held),
            "currentHeldSHA256": E.sha(current[index]), "attestationSHA256": E.sha(attestation),
            "payloadDigest": publication["payloadDigest"], "custody": {"synthetic": True},
            "envelopeSHA256": None if index == 0 else publication["envelopeSHA256"]}
            for index, (stage, _) in enumerate(adapter.STAGES)]
        original["evidence"] = {"attestation": legacy.asset(attestation, support)}
        original["evidence"].update({name: legacy.asset(current[index], support)
                                    for index, (_, name) in enumerate(adapter.STAGES)})
        getter_sidecar = {"candidateReceipt": entry.bound_assets(getter_receipt)}
        verified = {"outcome": "PASS", "syntheticTestOfComposition": True}
        control_entry = types.SimpleNamespace(verify_probe=lambda *_args: verified)
        control = {"entry": control_entry, "context": {"support": support, "getter": entry},
                   "boundaryProvenance": {"synthetic": "explicit adapter proof"}}
        sidecar = {"schema": adapter.CONTROL_PUBLICATION_SCHEMA,
            **{key: original[key] for key in ("payloadDigest", "envelopeSHA256", "envelopePath")},
            "qualificationSHA256": E.sha(qualification), "candidateReceipt": entry.bound_assets(receipt),
            "originalC2PublicationSHA256": E.sha(support.encoded(original)),
            "getterPublicationSHA256": E.sha(support.encoded(getter_sidecar)),
            "boundaryProvenance": control["boundaryProvenance"],
            "gates": [adapter.control_gate_record(stage, original["gates"][index], verified, receipt, support)
                      for index, (stage, _) in enumerate(adapter.STAGES)]}
        with patch.object(control_entry, "verify_probe", return_value=verified) as replay:
            self.assertEqual(adapter.check_control_publication(sidecar, publication, held, qualification, original,
                             getter_sidecar, getter_qualification, control, legacy), sidecar)
            self.assertEqual([call.args[3] for call in replay.call_args_list], list(current))
            self.assertTrue(all(call.args[6] == getter_receipt for call in replay.call_args_list))
            bad = copy.deepcopy(sidecar)
            bad["gates"][1]["currentHeldSHA256"] = bad["gates"][0]["currentHeldSHA256"]
            with self.assertRaisesRegex(ValueError, "fresh H3 differs"):
                adapter.check_control_publication(bad, publication, held, qualification, original,
                                                  getter_sidecar, getter_qualification, control, legacy)
            with self.assertRaisesRegex(ValueError, "publication binding differs"):
                adapter.check_control_publication(sidecar, publication, held, qualification, original,
                    {"candidateReceipt": entry.bound_assets(b'{"other":true}')}, getter_qualification, control, legacy)

    def test_missing_or_changed_c2_qualification_stops_preparation(self):
        for variant in ("missing", "changed"):
            changed = copy.deepcopy(self.links)
            if variant == "missing":
                changed.pop("c2Qualification")
            else:
                changed["c2Qualification"] = self.P.descriptor(b'{"not":"a qualification"}\n')
            with self.subTest(variant=variant), self.assertRaises(ValueError):
                self.build("candidate", changed)

    def test_all_six_candidate_programs_compile_with_current_guard_and_supplement(self):
        with self.assertRaises(ValueError):
            self.P.packet("c-attest", self.P.encoded(self.candidate), self.fixture.b.BASELINE)
        for phase in ("c-attest", "c-supplement", "c-gates", "c-official", "c-official-readback", "c-publish"):
            official = {"runID": 111, "jobID": 222, "attempt": 1} if phase == "c-official-readback" else None
            packet = self.P.packet(phase, self.P.encoded(self.candidate),
                                   self.hf.held["observation"]["parentHead"] + 100, official=official)
            program, payload, proof = self.R.build(packet, self.hf.context, self.handoff,
                self.library["modules"], self.package["tailFiles"], MANIFEST_SHA, self.operator)
            with self.subTest(phase=phase):
                compile(program, "<synthetic-current-candidate>", "exec")
                self.assertEqual(payload["r15Authority"], self.hf.bundle)
                self.assertEqual(payload["r15ActiveReviewPath"], self.handoff["activeReviewPath"])
                self.assertEqual(payload["r15OperationPhase"], phase)
                self.assertIn('_r14_c2_gate("before-signing", payload_digest)', program)
                self.assertIn('_r14_c2_gate("before-publication", payload_digest, envelope_raw)', program)
                self.assertIn("return _r15_tail_report(state, observed, payload[\"r15Authority\"])", program)
                self.assertNotIn("root / 'operator/active-review.json'", program)
                self.assertEqual(proof["handoffManifestSHA256"], self.hf.manifest)

    def test_code_and_continuation_call_the_separate_gate_and_compile_current_boundaries(self):
        with patch.object(self.package["c2"], "check_publication", return_value={"syntheticExternalGateSpy": True}) as gate, \
             patch.object(self.package["getter"]["adapter"], "check_publication",
                          return_value={"syntheticGetterPublicationSpy": True}) as getter_gate:
            code, continuation, supplement, publication = self.later_preparations()
            self.assertEqual(gate.call_count, 2)
            self.assertEqual(getter_gate.call_count, 2)
            for call in getter_gate.call_args_list:
                self.assertEqual(call.args[:5], (
                    {"syntheticGetterPublicationSpy": True}, publication, self.hf.held_raw, self.getter_raw, supplement))
            for call in gate.call_args_list:
                self.assertEqual(call.args[:4], (supplement, publication, self.hf.held_raw, self.qualification))
            for phase in ("code-admit", "code-observe", "continuation-admit", "continuation-observe"):
                prepared = code if phase.startswith("code-") else continuation
                expected = None if phase.endswith("observe") else self.hf.held["observation"]["parentHead"] + 100
                packet = self.P.packet(phase, self.P.encoded(prepared), expected)
                program, payload, _ = self.R.build(packet, self.hf.context, self.handoff, self.library["modules"],
                    self.package["tailFiles"], MANIFEST_SHA, self.operator)
                with self.subTest(phase=phase):
                    compile(program, "<synthetic-current-native-tail>", "exec")
                    self.assertEqual(payload["r15Authority"], self.hf.bundle)
                    self.assertEqual(payload["r15OperationPhase"], phase)
                    self.assertEqual(payload["state"]["workCardID"], self.hf.bound["state"]["workCardID"])
                    self.assertNotIn("pointer_path = operator/'active-review.json'", program)
                    if phase == "code-admit":
                        self.assertIn("pointer_path = pathlib.Path(payload['r15ActiveReviewPath'])", program)
            original = self.hf.held["taskCall"]["data"]["input"]
            self.assertEqual(continuation["input"], {**original, "task_id": self.hf.held["taskID"]})
            self.assertNotEqual(self.hf.held["taskID"], self.hf.held["executionSessionID"])

    def test_external_gate_refusal_stops_code_preparation_before_any_native_input(self):
        with patch.object(self.package["c2"], "check_publication", side_effect=ValueError("synthetic C2 refusal")) as gate:
            with self.assertRaisesRegex(ValueError, "synthetic C2 refusal"):
                self.later_preparations()
            self.assertEqual(gate.call_count, 1)

    def test_source_composition_refuses_any_changed_historical_module(self):
        altered = dict(self.package["tailFiles"])
        altered["tail_runtime_r13.py"] += b"\n# changed historical source\n"
        with self.assertRaises(ValueError):
            A.compose(altered, F.HISTORICAL, self.handoff, self.hf.manifest, self.hf.operator,
                      self.package["c2"], self.package["c2Package"], self.package["getter"])

    def test_signer_only_parameterizes_current_host_and_preserves_signature_protocol(self):
        source = self.S.signing_function(self.package["tailFiles"], self.handoff)
        compile(source, "<synthetic-current-owner-signer>", "exec")
        self.assertIn("message.get(\"host\") == execution_host", source)
        self.assertIn("sol-c-signed-envelope-v1", source)
        self.assertNotIn("r14C2Publication", source)
        self.assertNotIn("sourceManifestSHA256", source)

    def test_offline_control_resolvers_bind_exact_indexed_bytes_and_descriptors(self):
        baseline = b"synthetic owner baseline snapshot"
        public_install = b"synthetic public install receipt"
        with tempfile.TemporaryDirectory() as folder:
            baseline_path = Path(folder) / "owner-baseline.json"
            install_path = Path(folder) / "public-install.json"
            baseline_path.write_bytes(baseline)
            install_path.write_bytes(public_install)
            baseline_sha, install_sha = E.sha(baseline), E.sha(public_install)
            env = {}
            E.install_offline_control_resolvers(env, self.package["base"], {
                "baseline": (baseline_path, baseline_sha),
                "publicInstall": (install_path, install_sha),
            })
            baseline_descriptor = {
                "path": "/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/owner-baseline.json",
                "bytes": len(baseline), "sha256": baseline_sha,
            }
            install_descriptor = {
                "path": "/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/public-install-receipt.json",
                "bytes": len(public_install), "sha256": install_sha,
            }
            self.assertEqual(env["readControlBaseline"](baseline_descriptor), baseline)
            self.assertEqual(env["readControlPublicInstall"](install_descriptor), public_install)
            with self.assertRaisesRegex(ValueError, "original native descriptor"):
                env["readControlBaseline"](dict(baseline_descriptor, sha256="0" * 64))
            with self.assertRaisesRegex(ValueError, "original native descriptor"):
                env["readControlPublicInstall"](dict(install_descriptor, path="/tmp/wrong-receipt"))

    def test_offline_control_resolver_rechecks_file_digest_after_binding(self):
        baseline = b"synthetic owner baseline snapshot"
        public_install = b"synthetic public install receipt"
        with tempfile.TemporaryDirectory() as folder:
            baseline_path = Path(folder) / "owner-baseline.json"
            install_path = Path(folder) / "public-install.json"
            baseline_path.write_bytes(baseline)
            install_path.write_bytes(public_install)
            baseline_sha, install_sha = E.sha(baseline), E.sha(public_install)
            env = {}
            E.install_offline_control_resolvers(env, self.package["base"], {
                "baseline": (baseline_path, baseline_sha),
                "publicInstall": (install_path, install_sha),
            })
            descriptor = {
                "path": "/home/runner/work/_temp/sol-native-recovery/operator/control-addendum-r15/owner-baseline.json",
                "bytes": len(baseline), "sha256": baseline_sha,
            }
            self.assertEqual(env["readControlBaseline"](descriptor), baseline)
            baseline_path.write_bytes(b"changed after resolver binding")
            with self.assertRaisesRegex(ValueError, "offline control evidence changed"):
                env["readControlBaseline"](descriptor)

    def test_cli_rejects_incomplete_offline_control_file_and_digest_pairs(self):
        base_args = ["tail_r15.py", "--source-manifest-sha256", MANIFEST_SHA,
                     "sign-c", "--preparation", "/tmp/preparation.json", "--preparation-sha256", "a" * 64,
                     "--request", "/tmp/request.json", "--request-sha256", "b" * 64, "--out", "/tmp/out"]
        partial_pairs = (
            ["--control-baseline-file", "/tmp/baseline.json"],
            ["--control-baseline-sha256", "c" * 64],
            ["--control-public-install-file", "/tmp/public-install.json"],
            ["--control-public-install-sha256", "d" * 64],
        )
        for partial in partial_pairs:
            with self.subTest(partial=partial), patch.object(E.sys, "argv", [*base_args[:3], *partial, *base_args[3:]]), \
                 self.assertRaisesRegex(ValueError, "all four offline control evidence flags"):
                E.main()

    def test_darwin_signer_cli_passes_both_offline_inputs_to_bootstrap(self):
        args = ["tail_r15.py", "--source-manifest-sha256", MANIFEST_SHA,
                "--control-baseline-file", "/tmp/baseline.json", "--control-baseline-sha256", "a" * 64,
                "--control-public-install-file", "/tmp/public-install.json", "--control-public-install-sha256", "b" * 64,
                "sign-c", "--preparation", "/tmp/preparation.json", "--preparation-sha256", "c" * 64,
                "--request", "/tmp/request.json", "--request-sha256", "d" * 64, "--out", "/tmp/out"]
        with patch.object(E.sys, "argv", args), patch.object(E.sys, "platform", "darwin"), \
             patch.object(E, "bootstrap", side_effect=RuntimeError("stop after CLI binding")) as bootstrap, \
             self.assertRaisesRegex(RuntimeError, "stop after CLI binding"):
            E.main()
        self.assertEqual(bootstrap.call_args.kwargs["offline_control_evidence"], {
            "baseline": (Path("/tmp/baseline.json"), "a" * 64),
            "publicInstall": (Path("/tmp/public-install.json"), "b" * 64),
        })

    def test_tail_guard_refuses_pre_task_policy_without_touching_native_or_clean_case(self):
        h = self.fixture
        with patch.object(self.H, "reconstruct", side_effect=AssertionError("authority I/O")):
            facade, proof = A.post_task_guard(self.handoff, self.H,
                self.package["nativeFiles"]["handoff_bridge_r15.py"])
            with self.assertRaisesRegex(ValueError, "pre-Task"):
                facade.guard(h.context, None, h.modules, h.files, {}, post_task=False)
        self.assertEqual(proof["exactAnchors"], 3)
        self.assertTrue(proof["postTaskOnly"])
        self.assertFalse(proof["historicalGuardModified"])
        self.assertEqual(proof["validCredentialAdmissionPhases"], ["code-admit", "continuation-admit"])

    def test_all_tail_phases_use_protected_cohort_and_only_admissions_require_fresh_credentials(self):
        h = self.fixture; H = self.H
        env = dict(h.bridge["env"]); g = types.SimpleNamespace(**vars(env["guard"])); env["guard"] = g
        from unittest.mock import Mock, MagicMock
        restore = types.SimpleNamespace(
            verify_current=Mock(side_effect=AssertionError("pre-Task guard after Task")),
            state=Mock(side_effect=AssertionError("clean case after Task")),
            verify_native=Mock(side_effect=AssertionError("no-Task predicate after Task")),
            verify_protected_cohort=Mock(return_value={"excludedCurrentTaskPaths": H.POST_EXCLUSIONS,
                                                       "cleanCaseClaimed": False}))
        env["restore"] = restore
        credential = h.env["credentials"].verify_current(h.f.cold_bundle, h.f.restoration_proof,
            h.f.current_credential, now=h.f.current_credential["observedAtEpoch"], require_valid=False,
            source_manifest_sha=h.env["dependencyPins"]["credentials"], qualifier=h.env["qualifier"])
        requirements = []
        def current(*args, **kwargs):
            requirements.append(kwargs["require_valid"])
            return h.f.current_credential, credential
        g.current_credential = current
        values = {self.handoff["activeReviewPath"]: h.bound["currentRaws"]["active-review.json"]}
        for name in ("preparation-state.json", "work-card.txt"):
            values[h.bound["state"]["nativeArtifactDirectory"] + "/" + name] = h.bound["currentRaws"][name]
        for name, value in dict(h.bound["currentRaws"], **{"r15-authority-bundle.json": h.b.encoded(h.bundle)}).items():
            values[H.CURRENT_SOURCE_DIRECTORY + "/" + name] = value
        g.regular = lambda path, **options: values[str(path)]
        db = MagicMock(); head = h.f.authority["parentTerminalSequence"] + 20
        db.execute.side_effect = lambda sql, params=(): types.SimpleNamespace(
            fetchone=lambda: (head,) if "max(seq)" in sql else (0,))
        @contextlib.contextmanager
        def database():
            yield db
        g.database = database
        legacy = types.SimpleNamespace(**vars(env["handoffGuardLegacy"]))
        legacy.held_git = lambda *args: None
        legacy.post_case = lambda *args: {"indexAuthority": "native Task.IndexPinned/H3"}
        env["handoffGuardLegacy"] = legacy
        def api(path):
            if path.endswith("/permission-rules"):
                return h.f.restoration_proof["currentPolicy"]["rules"]
            if path.endswith("/active"):
                return {}
            return {"id": h.b.SID, "projectID": h.b.PROJECT, "parentID": None,
                    "agent": "maestro", "location": {"directory": h.b.CASE}}
        with h.staged_additive_readbacks(env) as bound, \
             patch.object(H, "reconstruct", return_value=bound), \
             patch.object(H, "native_preservation", return_value={"syntheticIndependentPhaseReadback": True}), \
             patch.object(H, "verify_c6_files", return_value={"members": 9}), \
             patch.object(h.modules["continuation_r11"], "get_data", side_effect=api):
            facade, _ = A.post_task_guard(dict(self.handoff, env=env), H,
                self.package["nativeFiles"]["handoff_bridge_r15.py"])
            for phase in A.TAIL_PHASES:
                payload = {"r15Authority": h.bundle, "state": h.bound["state"], "r15OperationPhase": phase}
                with self.subTest(phase=phase):
                    result = facade.guard(h.context, None, h.modules, h.files, payload, post_task=True)
                    self.assertTrue(result["postTask"])
                    self.assertFalse(result["currentRestoration"]["preTaskCleanCaseClaimed"])
            with self.assertRaises(ValueError):
                facade.guard(h.context, None, h.modules, h.files,
                    {"r15Authority": h.bundle, "state": h.bound["state"], "r15OperationPhase": "held-observe"},
                    post_task=True)
        self.assertEqual(requirements, [phase in ("code-admit", "continuation-admit") for phase in A.TAIL_PHASES])
        self.assertEqual(restore.verify_protected_cohort.call_count, len(A.TAIL_PHASES))
        restore.verify_current.assert_not_called()
        restore.state.assert_not_called()
        restore.verify_native.assert_not_called()

