"""Pure synthetic guards for the owner publication operator; no native execution."""
import copy
import json
from contextlib import nullcontext
import bridge_common_r15 as b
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
        P._published_readback(initial, draft, view, payload, document, H._draft_chain)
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
                P._published_readback(initial, draft, altered, request, document, H._draft_chain)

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
