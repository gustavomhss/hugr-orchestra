"""Pure synthetic guards for the owner publication operator; no native execution."""
import copy
import json
import importlib.util
import types
from pathlib import Path
from contextlib import nullcontext
import bridge_common_r15 as b
import bridge_control_addendum_r15 as C
import control_plan_phases_r15 as H
import unittest
from unittest import mock

import control_publish_r15 as P


class ControlPublishTests(unittest.TestCase):
    def setUp(self):
        self.document = {"meta": {"relay": {"sprint": {"work_packages": [
            {"id": "first", "checklist": ["original", "control"]},
            {"id": "second", "checklist": ["frozen"]}]}}}}
        self.preview = {"refusal": None, "findings": [], "sprint": {"work_packages": copy.deepcopy(
            self.document["meta"]["relay"]["sprint"]["work_packages"])}}

    def test_preview_requires_compiled_exact_control_checks_without_errors(self):
        P._preview(self.preview, self.document)
        for changed in (dict(self.preview, refusal={"code": "invalid"}),
                        dict(self.preview, findings=[{"severity": "error"}])):
            with self.assertRaisesRegex(ValueError, "successful preview"):
                P._preview(changed, self.document)
        changed = copy.deepcopy(self.preview)
        changed["sprint"]["work_packages"][0]["checklist"].pop()
        with self.assertRaisesRegex(ValueError, "lost qualified work-package controls"):
            P._preview(changed, self.document)

    def test_publication_reconciliation_requires_exact_active_draft_and_checksum(self):
        initial = {"id": "actual-document", "versionId": "first", "versionCounter": 1,
                   "createdAt": "created", "updatedAt": "first", "active": False,
                   "activeVersionId": None, "tags": [], "nodes": ["native"]}
        draft = dict(initial, versionId="second", versionCounter=2, updatedAt="second", nodes=["factory"])
        draft["checksum"] = "b" * 64
        document = {"nodes": ["factory"], "tags": []}
        payload = {"versionId": "second", "expectedChecksum": "b" * 64}
        stored = {key: value for key, value in draft.items() if key != "checksum"}
        active = dict(stored, active=True, activeVersionId="second", updatedAt="published")
        view = dict(active, activeVersion=dict(stored, workflowId="actual-document"), runnable=True,
                    checksum=b.sha(json.dumps(active, sort_keys=True, ensure_ascii=False).encode()))
        P._published_readback(initial, draft, view, payload, document, H._draft_chain, lambda *_: None)
        for kind in ("unpublished", "body", "checksum", "wrong-version", "wrong-payload"):
            altered = copy.deepcopy(view); request = dict(payload)
            if kind == "unpublished":
                altered["active"] = False
            elif kind == "body":
                altered["activeVersion"]["nodes"] = ["other"]
            elif kind == "checksum":
                altered["checksum"] = "f" * 64
            elif kind == "wrong-version":
                altered["activeVersionId"] = "other"
            else:
                request["expectedChecksum"] = "a" * 64
            with self.subTest(kind=kind), self.assertRaises(ValueError):
                P._published_readback(initial, draft, altered, request, document, H._draft_chain, lambda *_: None)

    def test_retained_patch_producer_is_observation_only(self):
        for mode in ("inspect", "admit"):
            with self.subTest(mode=mode), self.assertRaisesRegex(ValueError, "observation only"):
                P._retained_patch_mode("patch", P.RETAINED_PATCH_SOURCE, mode)
        P._retained_patch_mode("patch", P.RETAINED_PATCH_SOURCE, "observe")
        P._retained_patch_mode("preview", P.RETAINED_PATCH_SOURCE, "admit")

    def test_retained_patch_rebuild_keeps_original_packet_and_uses_current_context_pin(self):
        current = "9" * 64
        context = {"campaign": {"descriptor": {"campaign": "exact"}},
                   "authoring": {"executionHost": {"host": "current"}},
                   "document": {"name": "factory"},
                   "initialDraft": {"id": "actual", "active": False, "activeVersionId": None,
                                    "versionId": "version-1", "checksum": "checksum-1"}}
        inputs = ("patch", b"campaign", b"authoring", b"observation", b"initial", b"child", None)
        with mock.patch.object(P, "_context", return_value=context) as build:
            original = P.prepare(*inputs, {"manifestSHA256": P.RETAINED_PATCH_SOURCE},
                                 P.RETAINED_PATCH_SOURCE, 7812)
        self.assertEqual(original["sourceManifestSHA256"], P.RETAINED_PATCH_SOURCE)
        self.assertEqual(original["payload"], b.asset(b.encoded({
            "name": "factory", "versionId": "version-1", "expectedChecksum": "checksum-1"})))
        self.assertEqual(set(original), {"schema", "phase", "executionHost", "sourceManifestSHA256",
            "expectedSequence", "campaign", "authoringPreparation", "authoringObservation", "initialDraft",
            "childEvents", "prior", "documentID", "payload", "nativeInputSubmitted", "nativeAuthorityCreated"})
        with mock.patch.object(P, "_context", return_value=context) as current_build:
            rebuilt = P.prepare(*inputs, {"manifestSHA256": current}, P.RETAINED_PATCH_SOURCE,
                                7812, retained=True)
        self.assertEqual(build.call_args.args[-2], P.RETAINED_PATCH_SOURCE)
        self.assertEqual(current_build.call_args.args[-2], current)
        self.assertEqual(b.encoded(original), b.encoded(rebuilt))

    def test_retained_patch_inspect_and_admit_reject_before_environment_access(self):
        raw = b.encoded({"phase": "patch", "sourceManifestSHA256": P.RETAINED_PATCH_SOURCE})
        for mode in ("inspect", "admit"):
            with self.subTest(mode=mode), mock.patch.object(P.sys, "platform", "linux"), \
                 self.assertRaisesRegex(ValueError, "observation only"):
                P.execute(mode, b"campaign", raw, "transport", {"controlInstalled": True})

    def test_retained_patch_allows_fresh_advancing_custody_with_same_cold_identity(self):
        spec = importlib.util.spec_from_file_location("actual_credentials", Path(__file__).resolve().parents[1] / "credentials/credentials_r15.py")
        credentials = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(credentials)
        old = {"process": {"pid": 1}, "gateSHA256": "e" * 64, "credentials": ["original-nine-rows"],
               "observedAtEpoch": 1000, "custody": {"format": "orchestra-checkpoint-custody-v1",
               "checkpointID": "a" * 32, "ciphertextBytes": 20, "ciphertextSHA256": "b" * 64,
               "operatorFilesDurable": True, "receivedAt": 900}}
        current = dict(old, observedAtEpoch=3000, custody=dict(old["custody"], checkpointID="c" * 32,
                       ciphertextBytes=21, ciphertextSHA256="d" * 64, receivedAt=2900))
        P._retained_custody_progress(old, current, {"credentials": credentials})
        retry = dict(current, custody=dict(old["custody"], receivedAt=2900))
        P._retained_custody_progress(old, retry, {"credentials": credentials})

    def test_retained_patch_rejects_stale_custody_and_cold_identity_drift(self):
        spec = importlib.util.spec_from_file_location("actual_credentials", Path(__file__).resolve().parents[1] / "credentials/credentials_r15.py")
        credentials = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(credentials)
        old = {"process": {"pid": 1}, "gateSHA256": "e" * 64, "credentials": ["original-nine-rows"],
               "observedAtEpoch": 1000, "custody": {"format": "orchestra-checkpoint-custody-v1",
               "checkpointID": "a" * 32, "ciphertextBytes": 20, "ciphertextSHA256": "b" * 64,
               "operatorFilesDurable": True, "receivedAt": 900}}
        current = dict(old, observedAtEpoch=3000, custody=dict(old["custody"], checkpointID="c" * 32,
                       ciphertextBytes=21, ciphertextSHA256="d" * 64, receivedAt=2900))
        changes = [dict(current, process={"pid": 2}), dict(current, gateSHA256="f" * 64),
                   dict(current, credentials=["changed"]),
                   dict(current, custody=dict(current["custody"], receivedAt=1000)),
                   dict(current, custody=dict(current["custody"], checkpointID=old["custody"]["checkpointID"])),
                   dict(current, observedAtEpoch=1001, custody=dict(current["custody"], receivedAt=900)),
                   dict(current, observedAtEpoch=999, custody=dict(current["custody"], receivedAt=950))]
        for changed in changes:
            with self.subTest(changed=changed), self.assertRaises(ValueError):
                P._retained_custody_progress(old, changed, {"credentials": credentials})
        stale = dict(old, custody=dict(old["custody"], receivedAt=0))
        with self.assertRaises(ValueError):
            P._retained_custody_progress(stale, current, {"credentials": credentials})

    def test_preview_accepts_only_omitted_or_empty_controls_on_an_empty_package(self):
        document = copy.deepcopy(self.document)
        document["meta"]["relay"]["sprint"]["work_packages"][0].pop("checklist")
        preview = copy.deepcopy(self.preview)
        preview["sprint"]["work_packages"][0]["checklist"] = []
        P._preview(preview, document)
        omitted = copy.deepcopy(preview)
        omitted["sprint"]["work_packages"][0].pop("checklist")
        P._preview(omitted, document)
        for value in (None, ["extra-command"]):
            changed = copy.deepcopy(preview)
            changed["sprint"]["work_packages"][0]["checklist"] = value
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "lost qualified"):
                P._preview(changed, document)
        changed = copy.deepcopy(preview)
        changed["sprint"]["work_packages"][1]["checklist"] = []
        with self.assertRaisesRegex(ValueError, "lost qualified"):
            P._preview(changed, document)

    def test_retained_preview_rejects_inspect_or_admit_before_any_environment_access(self):
        raw = b.encoded({"phase": "preview", "sourceManifestSHA256": P.RETAINED_PREVIEW_SOURCE})
        for mode in ("inspect", "admit"):
            with self.subTest(mode=mode), mock.patch.object(P.sys, "platform", "linux"), self.assertRaisesRegex(ValueError, "observation only"):
                P.execute(mode, b"campaign", raw, "transport", {"controlInstalled": True})

    def test_retained_preview_reconstructs_its_exact_original_packet(self):
        producer = P.RETAINED_PREVIEW_SOURCE
        document = {"name": "factory", "nodes": [{"id": "relay-start", "type": "relay.startTrigger", "name": "Workflow start"}],
                    "meta": {"relay": {"names": {}, "sprint": {"work_packages": [{"id": "empty"}]}}}}
        initial = dict(copy.deepcopy(document), id="actual", active=False, activeVersionId=None,
                       versionId="first", versionCounter=1, createdAt="created", checksum="a" * 64)
        draft = dict(copy.deepcopy(initial), versionId="second", versionCounter=2)
        draft["meta"]["relay"]["names"]["relay-start"] = "Workflow start"
        patch = {"schema": P.SCHEMA + "-observation", "phase": "patch", "status": "OBSERVED",
                 "nativeAuthorityCreated": False, "view": draft}
        prior = b.encoded({"patch": b.asset(b.encoded(patch))})
        context = {"campaign": {"descriptor": {"exact": True}}, "authoring": {"executionHost": {"actual": True}},
                   "document": document, "initialDraft": initial}
        source = {"support": types.SimpleNamespace(exact_json=b.parsed)}
        original_env = {"manifestSHA256": producer, "controlAddendum": C, "controlSource": source}
        current_env = {"manifestSHA256": "9" * 64, "controlAddendum": C, "controlSource": source}
        with mock.patch.object(P, "_context", return_value=context):
            original = P.prepare("preview", b"campaign", b"authoring", b"observation", b"initial", b"child", prior,
                                 original_env, producer, 7812)
        with mock.patch.object(P, "_context", return_value=context) as build:
            rebuilt = P.prepare("preview", b"campaign", b"authoring", b"observation", b"initial", b"child", prior,
                                current_env, producer, 7812, retained=True)
        self.assertEqual(b.encoded(rebuilt), b.encoded(original))
        self.assertEqual(build.call_args.args[-2], current_env["manifestSHA256"])

    def test_invalid_or_original_document_never_reaches_io(self):
        for value in ("../outside", P.OLD_DOCUMENT):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "new document UUID"):
                P._api({}, "patch", value, b"{}")
        with self.assertRaisesRegex(ValueError, "owner operation phase"):
            P._api({}, "delete", "11111111-2222-4333-8444-555555555555", b"{}")

    def test_guard_requests_retained_source_observation_and_checks_producer_binding(self):
        producer = "3fb7f1cd8a14eb1a20611abcc064e11ae1bcab634c921e3d56b5079b4a14adcb"
        current_source = "9" * 64
        original = {"sourceManifestSHA256": producer, "parentHead": 42, "eventPrefix": {"head": 42}, "events": [],
                    "attemptSHA256": "a" * 64}
        current = {**original, "sourceManifestSHA256": current_source,
                   "producerSourceManifestSHA256": producer, "active": {}, "pendingInputs": 0}
        author_raw = b.encoded({"schema": "synthetic-preparation"})
        observation_raw = b.encoded(original)
        children_raw = b.encoded([])
        prepared = {"authoringPreparation": b.asset(author_raw), "authoringObservation": b.asset(observation_raw),
                    "initialDraft": b.asset(b.encoded({})), "childEvents": b.asset(children_raw),
                    "sourceManifestSHA256": current_source, "expectedSequence": 42}
        execute = mock.Mock(return_value=current)
        db = mock.Mock()
        db.execute.side_effect = [mock.Mock(fetchall=mock.Mock(return_value=[])),
                                  mock.Mock(fetchone=mock.Mock(return_value=(b.PROJECT, b.SID)))]
        guard = mock.Mock(database=mock.Mock(return_value=nullcontext(db)),
                          parent_tail=mock.Mock(return_value=[{"type": "session.next.step.ended.1"}]))
        env = {"controlAddendum": mock.Mock(authoring_execute=execute), "manifestSHA256": current_source,
               "guard": guard, "controlSource": {"support": mock.Mock(exact_json=lambda raw: json.loads(raw.decode()))}}
        with mock.patch.object(P, "_context", return_value={"childID": "synthetic-child"}), \
             mock.patch.object(b, "native_terminal", return_value=True):
            self.assertEqual(P._guard(b"{}", prepared, "synthetic-transport", env), current)
        execute.assert_called_once_with("observe", b"{}", author_raw, "synthetic-transport", env,
                                        retained_observe=True)

    def test_mutation_and_read_payload_shapes_cannot_be_mixed(self):
        document_id = "11111111-2222-4333-8444-555555555555"
        with self.assertRaisesRegex(ValueError, "GET or mutation payload"):
            P._api({}, "patch", document_id, None)
        with self.assertRaisesRegex(ValueError, "GET or mutation payload"):
            P._api({}, "patch", document_id, b"{}", read=True)
