"""Pure synthetic checks for the bounded new-plan phase gate; no native execution."""
import copy
import json
import unittest

import bridge_common_r15 as b
import bridge_control_addendum_r15 as C
import control_plan_phases_r15 as P


class ControlPlanPhaseTests(unittest.TestCase):
    def setUp(self):
        self.publication = {"documentID": "synthetic-draft", "activeVersionID": "synthetic-version"}
        self.parameters = ["synthetic-parameter"]
        call = {"id": "call", "seq": b.BASELINE + 2, "type": "session.next.tool.called.1",
                "data": {"tool": "maestro_workflows", "callID": "c", "assistantMessageID": "m",
                         "input": {"workflow": "synthetic-draft"}}}
        response = {"projectID": b.PROJECT, "unavailable": [], "workflows": [{"id": "synthetic-draft",
                    "publishedVersionID": "synthetic-version", "parameters": self.parameters}]}
        success = {"id": "success", "seq": b.BASELINE + 3, "type": "session.next.tool.success.1",
                   "data": {"callID": "c", "assistantMessageID": "m",
                            "content": [{"type": "text", "text": json.dumps(response)}]}}
        prompted = {"id": "prompt", "seq": b.BASELINE + 1, "type": "session.next.prompted.1",
                    "data": {"messageID": "owner", "prompt": {"text": "verbatim authorization"}}}
        admission = {"id": "admission", "seq": b.BASELINE + 4, "type": "maestro.admission.decided.1",
                     "data": {"sessionID": b.SID, "messageID": "owner", "methodVersion": "admit-request-v1",
                              "outcome": "READY_TO_DRAFT"}}
        self.observation = {"phase": "catalog", "status": "READY_TO_DRAFT", "beforeSequence": b.BASELINE,
                            "events": [prompted, call, success, admission]}
        self.values = {"previous": {"catalog": self.observation}, "parameters": self.parameters,
                       "ownerVerbatim": "verbatim authorization"}

    def test_actual_catalog_version_and_owner_message_bind_admission(self):
        self.assertEqual(P._previous("plan", self.values, self.publication), {
            "admissionMessageID": "owner", "catalogBeforeSequence": b.BASELINE,
            "catalogFreshCallID": "c", "catalogFreshAssistantMessageID": "m",
        })
        changed = copy.deepcopy(self.values)
        changed["previous"]["catalog"]["events"][0]["data"]["messageID"] = "other"
        with self.assertRaisesRegex(ValueError, "owner request"):
            P._previous("plan", changed, self.publication)
        changed = copy.deepcopy(self.publication); changed["activeVersionID"] = "other-version"
        with self.assertRaisesRegex(ValueError, "catalog version"):
            P._previous("plan", self.values, changed)
        changed = copy.deepcopy(self.values)
        changed["previous"]["catalog"]["events"][1]["data"]["input"]["workflow"] = "other-publication"
        with self.assertRaisesRegex(ValueError, "Exact native catalog lookup"):
            P._previous("plan", changed, self.publication)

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

    def test_factory_comparison_allows_only_the_retained_start_label(self):
        document = {"meta": {"relay": {"names": {"candidate": "Candidate"}, "sprint": {"brief": "exact"}}},
                    "nodes": [{"id": "relay-start", "type": "relay.startTrigger", "name": "Workflow start"}],
                    "name": "qualified"}
        initial = copy.deepcopy(document)
        actual = copy.deepcopy(document)
        actual["meta"]["relay"]["names"]["relay-start"] = "Workflow start"
        C.require_factory_document(actual, document, initial)

        initial_mismatch = copy.deepcopy(initial)
        initial_mismatch["meta"]["relay"]["names"]["candidate"] = "changed"
        with self.assertRaisesRegex(ValueError, "differs from factory"):
            C.require_factory_document(actual, document, initial_mismatch)

        other_name = copy.deepcopy(actual)
        other_name["meta"]["relay"]["names"]["unexpected"] = "Unexpected"
        with self.assertRaisesRegex(ValueError, "differs from factory"):
            C.require_factory_document(other_name, document, initial)

        changed_name_value = copy.deepcopy(actual)
        changed_name_value["meta"]["relay"]["names"]["candidate"] = "Changed"
        with self.assertRaisesRegex(ValueError, "differs from factory"):
            C.require_factory_document(changed_name_value, document, initial)

        duplicate_start_id = copy.deepcopy(initial)
        duplicate_start_id["nodes"].append({"id": "relay-start", "type": "other", "name": "Workflow start"})
        with self.assertRaisesRegex(ValueError, "differs from factory"):
            C.require_factory_document(actual, document, duplicate_start_id)

        changed_sprint = copy.deepcopy(actual)
        changed_sprint["meta"]["relay"]["sprint"]["brief"] = "changed"
        with self.assertRaisesRegex(ValueError, "differs from factory"):
            C.require_factory_document(changed_sprint, document, initial)

    def test_parent_tool_allowlist_rejects_shell_and_reordered_admission(self):
        calls = [{"seq": 0, "data": {"tool": "task"}},
                 {"seq": 0, "data": {"tool": "read"}},
                 {"seq": 0, "data": {"tool": "grep"}},
                 {"seq": 0, "data": {"tool": "glob"}},
                 {"seq": 1, "data": {"tool": "maestro_workflows", "input": {"workflow": "synthetic-draft"}}},
                 {"seq": 2, "data": {"tool": "maestro_workflows", "input": {"workflow": "synthetic-draft"}}},
                 {"seq": 4, "data": {"tool": "maestro_record_admission"}}]
        P._allowed_calls(calls, "plan")
        with self.assertRaisesRegex(ValueError, "shell, Git or unrelated"):
            P._allowed_calls(calls + [{"seq": 4, "data": {"tool": "bash"}}], "plan")
        third = copy.deepcopy(calls)
        third.insert(-1, {"seq": 3, "data": {"tool": "maestro_workflows", "input": {"workflow": "synthetic-draft"}}})
        with self.assertRaisesRegex(ValueError, "catalog and admission"):
            P._allowed_calls(third, "plan")
        wrong = copy.deepcopy(calls); wrong[-1]["seq"] = 2
        with self.assertRaisesRegex(ValueError, "ordered native catalog"):
            P._allowed_calls(wrong, "plan")

    def test_catalog_guard_requires_preloaded_then_fresh_same_publication_call(self):
        catalog = [
            {"seq": 2, "data": {"callID": "preload", "input": {"workflow": "synthetic-draft"}}},
            {"seq": 5, "data": {"callID": "fresh", "input": {"workflow": "synthetic-draft"}}},
        ]
        P._catalog_calls(catalog, self.publication, 7, 3)
        wrong_publication = copy.deepcopy(catalog)
        wrong_publication[0]["data"]["input"]["workflow"] = "other-publication"
        with self.assertRaisesRegex(ValueError, "prepared publication"):
            P._catalog_calls(wrong_publication, self.publication, 7, 3)
        wrong_order = copy.deepcopy(catalog)
        wrong_order[1]["seq"] = 3
        with self.assertRaisesRegex(ValueError, "prior and fresh"):
            P._catalog_calls(wrong_order, self.publication, 7, 3)

    def test_preloaded_catalog_call_requires_settled_success_for_exact_version(self):
        events = self.observation["events"]
        P._catalog_success(events, events[1], self.publication, self.parameters)
        unsettled = copy.deepcopy(events)
        unsettled.pop(2)
        unsettled.append({"id": "failure", "seq": b.BASELINE + 3, "type": "session.next.tool.failed.1",
                          "data": {"callID": "c", "assistantMessageID": "m"}})
        with self.assertRaisesRegex(ValueError, "Settled native catalog success"):
            P._catalog_success(unsettled, unsettled[1], self.publication, self.parameters)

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
