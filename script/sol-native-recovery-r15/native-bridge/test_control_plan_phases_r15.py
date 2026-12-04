"""Pure synthetic checks for the bounded new-plan phase gate; no native execution."""
import copy
import json
import unittest

import bridge_common_r15 as b
import control_plan_phases_r15 as P


class ControlPlanPhaseTests(unittest.TestCase):
    def setUp(self):
        self.publication = {"documentID": "synthetic-draft", "activeVersionID": "synthetic-version"}
        self.parameters = ["synthetic-parameter"]
        call = {"id": "call", "seq": 2, "type": "session.next.tool.called.1",
                "data": {"tool": "maestro_workflows", "callID": "c", "assistantMessageID": "m",
                         "input": {"workflow": "synthetic-draft"}}}
        response = {"projectID": b.PROJECT, "unavailable": [], "workflows": [{"id": "synthetic-draft",
                    "publishedVersionID": "synthetic-version", "parameters": self.parameters}]}
        success = {"id": "success", "seq": 3, "type": "session.next.tool.success.1",
                   "data": {"callID": "c", "assistantMessageID": "m",
                            "content": [{"type": "text", "text": json.dumps(response)}]}}
        prompted = {"id": "prompt", "seq": 1, "type": "session.next.prompted.1",
                    "data": {"messageID": "owner", "prompt": {"text": "verbatim authorization"}}}
        admission = {"id": "admission", "seq": 4, "type": "maestro.admission.decided.1",
                     "data": {"sessionID": b.SID, "messageID": "owner", "methodVersion": "admit-request-v1",
                              "outcome": "READY_TO_DRAFT"}}
        self.observation = {"phase": "catalog", "status": "READY_TO_DRAFT",
                            "events": [prompted, call, success, admission]}
        self.values = {"previous": {"catalog": self.observation}, "parameters": self.parameters,
                       "ownerVerbatim": "verbatim authorization"}

    def test_actual_catalog_version_and_owner_message_bind_admission(self):
        self.assertEqual(P._previous("plan", self.values, self.publication), {"admissionMessageID": "owner"})
        changed = copy.deepcopy(self.values)
        changed["previous"]["catalog"]["events"][0]["data"]["messageID"] = "other"
        with self.assertRaisesRegex(ValueError, "owner request"):
            P._previous("plan", changed, self.publication)
        changed = copy.deepcopy(self.publication); changed["activeVersionID"] = "other-version"
        with self.assertRaisesRegex(ValueError, "catalog version"):
            P._previous("plan", self.values, changed)

    def test_published_version_is_exactly_one_owner_save_from_initial_draft(self):
        initial = {"id": "actual-document", "versionId": "first", "versionCounter": 1,
                   "createdAt": "2026-01-01T00:00:00Z", "updatedAt": "first", "active": False,
                   "activeVersionId": None, "nodes": ["native"]}
        draft = dict(initial, versionId="second", versionCounter=2, updatedAt="second", nodes=["owner"])
        published = dict(draft, active=True, activeVersionId="second", updatedAt="published",
                         activeVersion=dict(draft, workflowId="actual-document"))
        P._draft_chain(initial, draft, published)
        changed = copy.deepcopy(draft); changed["versionCounter"] = 3
        with self.assertRaisesRegex(ValueError, "one owner draft save"):
            P._draft_chain(initial, changed, published)
        changed = copy.deepcopy(published); changed["activeVersion"]["updatedAt"] = "different"
        with self.assertRaisesRegex(ValueError, "complete owner-patched draft"):
            P._draft_chain(initial, draft, changed)
        changed = copy.deepcopy(published); changed["versionCounter"] = 3
        with self.assertRaisesRegex(ValueError, "one owner draft save"):
            P._draft_chain(initial, draft, changed)
        changed = copy.deepcopy(draft); changed["createdAt"] = "different"
        with self.assertRaisesRegex(ValueError, "one owner draft save"):
            P._draft_chain(initial, changed, published)

    def test_parent_tool_allowlist_rejects_shell_and_reordered_admission(self):
        calls = [{"seq": 1, "data": {"tool": "task"}},
                 {"seq": 2, "data": {"tool": "maestro_workflows"}},
                 {"seq": 3, "data": {"tool": "maestro_record_admission"}}]
        P._allowed_calls(calls, "plan")
        with self.assertRaisesRegex(ValueError, "shell, Git or unrelated"):
            P._allowed_calls(calls + [{"seq": 4, "data": {"tool": "bash"}}], "plan")
        wrong = copy.deepcopy(calls); wrong[-1]["seq"] = 1
        with self.assertRaisesRegex(ValueError, "ordered native catalog"):
            P._allowed_calls(wrong, "plan")

    def test_publication_read_refuses_non_uuid_before_accessing_any_environment(self):
        with self.assertRaisesRegex(ValueError, "document UUID"):
            P._relay_read({}, "../different-workflow")

    def test_clarify_never_admits_the_plan(self):
        changed = copy.deepcopy(self.values)
        changed["previous"]["catalog"]["status"] = "CLARIFY"
        with self.assertRaisesRegex(ValueError, "CLARIFY is a hold"):
            P._previous("plan", changed, self.publication)
        changed = copy.deepcopy(self.values)
        changed["previous"]["catalog"]["events"][-1]["data"]["outcome"] = "CLARIFY"
        with self.assertRaisesRegex(ValueError, "native admission differs"):
            P._previous("plan", changed, self.publication)
