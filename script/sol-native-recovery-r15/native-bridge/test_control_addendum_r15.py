"""Synthetic boundary tests for the isolated control-addendum authoring phase."""
import contextlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import types
import unittest
from unittest import mock

import bridge_common_r15 as b
import bridge_control_addendum_r15 as control
import handoff_bridge_r15 as handoff
from synthetic_bridge_r15 import bootstrap_for_tests, BridgeFixture


PIN = "a" * 64
TASK_INTENT = "b" * 64
CASE_LOCK_SHA256 = "1bc72336a288b1f28dbe6c6e2ba5cc291ad8bca50563c44dfcb12141945bf4fa"
HOST = {
    "runID": 9001,
    "jobID": 9002,
    "attempt": 1,
    "workflowSource": "c" * 40,
    "branch": "synthetic-control-addendum",
}
CASE_IDENTITY = {"path": b.CASE, "device": 101, "inode": 202}
PLAN_ID = "evt_maestro_plan_revision_" + "a" * 64
CONTEXT_ID = "evt_maestro_context_" + "b" * 64
PREFIX = {
    "throughSequence": b.BASELINE,
    "eventCount": b.BASELINE + 1,
    "lastEventID": "evt_synthetic_baseline",
    "lastSealHash": "d" * 64,
    "rawEventsSHA256": "e" * 64,
}


class ControlAddendumFixture:
    """Small synthetic data at real bridge API boundaries; production logic stays under test."""

    def __init__(self, engine):
        self.engine = engine
        self.watcher_sequence = 5
        self.owner_raw = b.encoded({"verbatim": "Synthetic authorized control-addendum request."})
        self.snapshot = {"worktree": CASE_IDENTITY, "cohort": {}, "entries": []}
        self.public_install_raw = b.encoded({
            "schema": "sol-public-install-r15",
            "worktree": self.snapshot["worktree"],
            "cohort": self.snapshot["cohort"],
            "executionHost": HOST,
            "caseCommit": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
            "lockfile": {"path": "bun.lock", "sha256": CASE_LOCK_SHA256},
            "preCold": True,
            "records": {},
        })
        self.snapshot["publicReceipt"] = {
            "path": control.PUBLIC_INSTALL_PATH,
            "sha256": b.sha(self.public_install_raw),
            "bytes": len(self.public_install_raw),
        }
        self.baseline = {
            "schema": "sol-ignored-baseline-r15",
            "binding": {
                "executionHost": HOST,
                "sourceManifestSHA256": PIN,
                "taskIntentSHA256": TASK_INTENT,
                "caseCommit": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
                "caseIdentity": CASE_IDENTITY,
            },
            "snapshot": self.snapshot,
            "watcher": {
                "statePath": control.WATCH_PATH,
                "socketPath": control.SOCKET_PATH,
                "nonce": "synthetic-watch-nonce",
                "pid": 31337,
                "startTimeTicks": "901",
                "socketIdentity": {"device": 707, "inode": 808},
            },
        }
        self.baseline_raw = b.encoded(self.baseline)
        self.proposal_document = {
            "documentID": "synthetic-draft",
            "name": "Synthetic control addendum",
            "description": "Synthetic authoring boundary fixture.",
            "nodes": [],
            "meta": {"relay": {"sprint": {"work_packages": []}}},
        }
        self.binding = {
            "sourceDirectory": control.CONTROL_SOURCE_DIRECTORY,
            "sourceManifestSHA256": PIN,
            "baseline": control.BASELINE_PATH,
            "baselineSHA256": b.sha(self.baseline_raw),
            "baselineBytes": len(self.baseline_raw),
            "executionHost": HOST,
            "caseIdentity": CASE_IDENTITY,
            "watchState": control.WATCH_PATH,
            "worktree": b.CASE,
        }
        self.proposal = {"binding": self.binding, "document": self.proposal_document}
        self.watcher = {
            "before": self.watch_state(4, 400),
            "after": self.watch_state(5, 500),
            "snapshotCompletedMonotonicNS": 450,
        }
        self.campaign_value = {
            "descriptor": {"schema": "synthetic-campaign"},
            "restoration": {
                "executionHost": HOST,
                "descriptor": {"schema": "synthetic-restoration"},
                "transportPins": {},
                "sharedSealedAncestor": PREFIX,
                "currentPolicy": {"rules": []},
            },
            "cold": {"gateSHA256": "f" * 64},
        }
        self.source = {
            "directory": Path(control.CONTROL_SOURCE_DIRECTORY),
            "manifestSHA256": PIN,
            "manifest": {"caseLockSHA256": CASE_LOCK_SHA256},
            "records": {},
            "support": types.SimpleNamespace(exact_json=lambda raw: json.loads(raw.decode("utf-8")),
                                              recheck=lambda records: None),
            "files": {
                "fixtures/original-relay-workflow.json": b.encoded({"documentID": "synthetic-original"}),
                "workspace_catalog_3c.json": (
                    Path(__file__).parents[2] / "sol-control-addendum-r15" / "workspace_catalog_3c.json"
                ).read_bytes(),
            },
        }
        self.env = {
            "prepare": types.SimpleNamespace(
                campaign=lambda raw, env: self.campaign_value,
                prepare_plan=lambda raw, manifest, env: {"expectedSequence": b.BASELINE},
            ),
            "manifest": {"controlAddendumSourceManifestSHA256": PIN},
            "manifestSHA256": "9" * 64,
            "controlSource": self.source,
            "controlCoercion": types.SimpleNamespace(
                bound_qualification=lambda source, raw: {"sourceManifestSHA256": PIN}
            ),
            "controlFactory": types.SimpleNamespace(TASK_INTENT=TASK_INTENT,
                derive=lambda original, binding: self.proposal_document),
            "controlSnapshot": types.SimpleNamespace(compare=lambda baseline, current: None,
                                                       SECRET=ControlAddendumTests.snapshot_module.SECRET),
            "readControlBaseline": mock.Mock(return_value=self.baseline_raw),
            "readControlPublicInstall": mock.Mock(return_value=self.public_install_raw),
            "controlInstalled": True,
            "engine": engine,
            "guard": None,
            "restore": None,
            "controlGuard": types.SimpleNamespace(verify=mock.Mock(side_effect=self.watcher_receipt)),
            "nativeModules": {"continuation_r11": types.SimpleNamespace(get_data=lambda path: {})},
        }

    def watch_state(self, sequence, drained):
        return {
            "schema": "sol-ignored-watch-r15",
            "dirty": False,
            "baselineSHA256": b.sha(self.baseline_raw),
            "sourceManifestSHA256": PIN,
            "nonce": self.baseline["watcher"]["nonce"],
            "pid": self.baseline["watcher"]["pid"],
            "startTicks": self.baseline["watcher"]["startTimeTicks"],
            "socketPath": control.SOCKET_PATH,
            "socketIdentity": self.baseline["watcher"]["socketIdentity"],
            "worktree": b.CASE,
            "sequence": sequence,
            "drainedMonotonicNS": drained,
        }

    def watcher_receipt(self, args):
        sequence = self.watcher_sequence
        self.watcher_sequence += 1
        drained = 600 + (sequence - 5) * 100
        return {"before": self.watch_state(sequence, drained),
                "after": self.watch_state(sequence + 1, drained + 100),
                "snapshotCompletedMonotonicNS": drained + 50}

    def prelude(self, *, baseline=None):
        return b.encoded({
            "schema": "sol-native-control-addendum-prelude-r15",
            "executionHost": HOST,
            "proposal": b.asset(b.encoded(self.proposal)),
            "sourceQualification": b.asset(b.encoded({"synthetic": True})),
            "baseline": dict({"path": control.BASELINE_PATH, "sha256": b.sha(self.baseline_raw),
                              "bytes": len(self.baseline_raw)}, **(baseline or {})),
            "watcher": b.asset(b.encoded(self.watcher)),
            "ownerAuthorization": b.asset(self.owner_raw),
        })

    def prepare(self):
        return control.prepare_authoring(self.campaign_raw, self.prelude(), self.env, self.env["manifestSHA256"], b.BASELINE)

    @property
    def campaign_raw(self):
        return b.encoded({"synthetic": "campaign"})


class ControlAddendumTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        snapshot_path = Path(__file__).resolve().parents[2] / "sol-control-addendum-r15/ignored_snapshot_r15.py"
        snapshot_spec = importlib.util.spec_from_file_location("qualified_control_snapshot_for_tests", snapshot_path)
        cls.snapshot_module = importlib.util.module_from_spec(snapshot_spec)
        snapshot_spec.loader.exec_module(cls.snapshot_module)
        cls.bridge_fixture = BridgeFixture(bootstrap_for_tests())
        cls.actual_engine = cls.bridge_fixture.env["engine"]

    @classmethod
    def tearDownClass(cls):
        cls.bridge_fixture.close()

    def setUp(self):
        self.stack = contextlib.ExitStack()
        self.addCleanup(self.stack.close)
        self.stack.enter_context(mock.patch.object(control, "OWNER_AUTHORIZATION_SHA256",
                                                    b.sha(b.encoded({"verbatim": "Synthetic authorized control-addendum request."}))))
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.stack.enter_context(mock.patch.object(b, "ROOT", self.temp.name))
        Path(self.temp.name, "operator").mkdir(mode=0o700)
        self.fixture = ControlAddendumFixture(self.actual_engine)
        self.env = self.fixture.env
        self.env["engine"] = types.SimpleNamespace(post=mock.Mock(return_value={"httpStatus": 200}))
        self.env["io"] = types.SimpleNamespace()
        self.guard = self.bridge_fixture.env["guard"]
        self.fixture.env["guard"] = self.guard
        self.stack.enter_context(mock.patch.object(self.guard, "guard", return_value={"baselinePrefix": PREFIX}))
        self.db = self.database()
        self.addCleanup(self.db.close)
        self.stack.enter_context(mock.patch.object(self.guard, "database", return_value=contextlib.nullcontext(self.db)))
        self.stack.enter_context(mock.patch.object(self.guard, "prefix", side_effect=lambda db, seq: PREFIX))
        self.stack.enter_context(mock.patch.object(self.guard, "events_after", return_value=[]))
        self.stack.enter_context(mock.patch.object(self.guard, "regular", wraps=self.guard.regular))
        self.restore = types.SimpleNamespace(
            load_context=lambda transport, pins: {"proof": self.fixture.campaign_value["restoration"], "binding": {}},
            _filesystem=types.SimpleNamespace(host_readback=lambda helper, binding: None),
            verify_cohort_files=lambda binding: {"verified": True},
            state=lambda binding, refresh: {"state": "restored"},
            verify_preserved_prefixes=lambda db, binding: {"preserved": True},
        )
        self.env["restore"] = self.restore
        self.credential = {"executionHost": HOST, "gateSHA256": self.fixture.campaign_value["cold"]["gateSHA256"]}
        self.stack.enter_context(mock.patch.object(self.guard, "current_credential",
            return_value=(self.credential, {"credential": "synthetic"})))

    def database(self):
        db = sqlite3.connect(":memory:")
        db.execute("CREATE TABLE event (aggregate_id TEXT, seq INTEGER)")
        db.execute("CREATE TABLE session_input (promoted_seq INTEGER)")
        db.execute("INSERT INTO event VALUES (?, ?)", (b.SID, b.BASELINE))
        return db

    def sensitive_public_install(self):
        physical_root = "/tmp/synthetic-vendor-cache"
        cohort = {"vendor-cache": physical_root}
        identity_keys = ("device", "inode", "mode", "uid", "gid", "nlink", "size", "mtime_ns", "ctime_ns")
        root_identity = dict(zip(identity_keys, (1, 2, 0o40755, 3, 4, 1, 0, 10, 11), strict=True))
        secret_identity = dict(zip(identity_keys, (1, 3, 0o100600, 3, 4, 1, 12, 12, 13), strict=True))
        entries = [
            {"path": "vendor-cache", "kind": "directory", **root_identity},
            {"path": "vendor-cache/.env", "kind": "file", **secret_identity},
        ]
        records = {
            "vendor-cache": {"physicalPath": physical_root, "identity": root_identity,
                             "physicalIdentity": dict(root_identity)},
            "vendor-cache/.env": {"physicalPath": physical_root + "/.env", "identity": secret_identity,
                                  "physicalIdentity": dict(secret_identity)},
        }
        snapshot = {"worktree": CASE_IDENTITY, "cohort": cohort, "entries": entries}
        receipt_raw = b.encoded({
            "schema": "sol-public-install-r15", "worktree": CASE_IDENTITY, "cohort": cohort,
            "executionHost": HOST, "caseCommit": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
            "lockfile": {"path": "bun.lock", "sha256": CASE_LOCK_SHA256},
            "preCold": True, "records": records,
        })
        snapshot["publicReceipt"] = {"path": control.PUBLIC_INSTALL_PATH,
                                      "sha256": b.sha(receipt_raw), "bytes": len(receipt_raw)}
        env = {
            "controlSource": {
                "manifest": {"caseLockSHA256": CASE_LOCK_SHA256},
                "files": {
                    "workspace_catalog_3c.json": (
                        Path(__file__).parents[2] / "sol-control-addendum-r15" / "workspace_catalog_3c.json"
                    ).read_bytes(),
                },
                "support": types.SimpleNamespace(exact_json=lambda raw: json.loads(raw.decode("utf-8"))),
            },
            "controlSnapshot": types.SimpleNamespace(SECRET=ControlAddendumTests.snapshot_module.SECRET),
            "readControlPublicInstall": lambda descriptor: receipt_raw,
        }
        return snapshot, env, records

    def native_authoring_events(self):
        publication = {
            "projectID": b.PROJECT,
            "documentID": "synthetic-control-addendum-document",
            "activeVersionID": "synthetic-control-addendum-version",
            "immutableVersionBodyChecksum": "1" * 64,
            "livePublicationChecksum": "2" * 64,
        }
        attribution = {
            "schema": "maestro-upstream-attribution-v1",
            "projectID": b.PROJECT,
            "memberID": "archie",
            "profile": "upstream",
            "parentSessionID": b.SID,
            "parentMessageID": "msg_ParentAuthoring1",
            "parentCallID": "callArchieAuthoring1",
            "authorSessionID": "ses_ArchieAuthoring1",
            "authorMessageID": "msg_ArchieAuthoring1",
            "logicalTaskID": "task_archie_authoring",
        }
        parameters = {
            "SOL_BASE_SOURCE_BLOB": "e1efeec56ffc06ecfadfd902911f1a42d6de13fd",
            "SOL_BASE_TEST_BLOB": "58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17",
            "SOL_GUARD_BASE": "d9785b747627c52e97b7647e94872973fb840c80",
            "SOL_PLAN_HEAD": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
            "SOL_PLAN_TREE": "e31ac27d009ee9112a62ebce499f7f0b12225614",
            "SOL_WORKTREE": b.CASE,
        }
        write_paths = ["packages/tui/src/util/error.ts", "packages/tui/test/util/error.test.ts"]
        admission = {"id": "evt_synthetic_admission", "seq": b.BASELINE + 1,
            "type": "maestro.admission.decided.1", "data": {
                "sessionID": b.SID, "methodVersion": "admit-request-v1", "outcome": "READY_TO_DRAFT",
                "messageID": "msg_ParentAuthoring1",
                "assessment": {"kind": "work", "activeWorkEffect": "none", "unknowns": [],
                               "goal": "Author the separately versioned control proposal."},
            }}
        task_call = {"id": "evt_synthetic_archie_call", "seq": b.BASELINE + 2,
            "type": "session.next.tool.called.1", "data": {
                "tool": "task", "input": {"subagent_type": "archie"},
                "provider": {"executed": False}, "assistantMessageID": attribution["parentMessageID"],
                "callID": attribution["parentCallID"],
            }}
        task_success = {"id": "evt_synthetic_archie_success", "seq": b.BASELINE + 3,
            "type": "session.next.tool.success.1", "data": {
                "callID": attribution["parentCallID"], "assistantMessageID": attribution["parentMessageID"],
                "structured": {"sessionId": attribution["authorSessionID"], "parentSessionId": b.SID},
            }}
        catalog_call = {"id": "evt_synthetic_catalog_call", "seq": b.BASELINE + 4,
            "type": "session.next.tool.called.1", "data": {
                "tool": "maestro_workflows", "input": {"workflow": publication["documentID"]},
                "callID": "call_synthetic_catalog",
            }}
        catalog_success = {"id": "evt_synthetic_catalog_success", "seq": b.BASELINE + 5,
            "type": "session.next.tool.success.1", "data": {
                "callID": "call_synthetic_catalog",
                "content": [{"type": "text", "text": json.dumps({
                    "projectID": b.PROJECT,
                    "unavailable": [],
                    "workflows": [{"id": publication["documentID"],
                                   "publishedVersionID": publication["activeVersionID"],
                                   "parameters": parameters}],
                }, sort_keys=True)}],
            }}
        plan_call = {"id": "evt_synthetic_plan_call", "seq": b.BASELINE + 6,
            "type": "session.next.tool.called.1", "data": {
                "tool": "maestro_record_plan_revision",
                "input": {"admissionMessageID": admission["data"]["messageID"],
                          "workflow": {"documentID": publication["documentID"],
                                       "parameters": parameters, "writePaths": write_paths},
                          "upstream": {key: attribution[key] for key in
                              ("parentMessageID", "parentCallID", "authorSessionID", "authorMessageID", "logicalTaskID")
                              } | {"dispatchKind": "orchestra-task"}},
            }}
        plan = {"id": PLAN_ID, "seq": b.BASELINE + 7,
            "type": "maestro.plan_revision.recorded.3", "data": {
                "id": PLAN_ID, "sessionID": b.SID, "revision": "v3", "status": "PROPOSED",
                "methodVersion": "plan-revision-v3",
                "admissionMessageID": admission["data"]["messageID"], "revisionHash": "3" * 64,
                "workflowBinding": {"publication": publication, "writePaths": write_paths, "parameters": parameters},
                "upstreamAttribution": attribution,
            }}
        context_call = {"id": "evt_synthetic_context_call", "seq": b.BASELINE + 8,
            "type": "session.next.tool.called.1", "data": {
                "tool": "maestro_record_context", "input": {"planRevisionID": plan["id"]},
            }}
        context = {"id": CONTEXT_ID, "seq": b.BASELINE + 9,
            "type": "maestro.context.recorded.2", "data": {
                "id": CONTEXT_ID, "sessionID": b.SID, "projectID": b.PROJECT,
                "planRevisionID": plan["id"], "planRevisionHash": plan["data"]["revisionHash"],
                "directory": b.CASE, "mode": "GROUNDED", "status": "CURRENT", "contextHash": "4" * 64,
            }}
        return [admission, task_call, task_success, catalog_call, catalog_success, plan_call, plan,
                context_call, context], admission, plan, context, publication

    def execute(self, mode, prepared, inspection=None):
        return control.authoring_execute(mode, self.fixture.campaign_raw, b.encoded(prepared),
            Path(self.temp.name) / "transport", self.env,
            inspection_raw=b.encoded(inspection) if inspection is not None else None)

    @staticmethod
    def native_prefix(events):
        tail = events[-1]
        return {"throughSequence": tail["seq"], "eventCount": tail["seq"] + 1,
                "lastEventID": tail["id"], "lastSealHash": "d" * 64,
                "rawEventsSHA256": "e" * 64}

    def test_handoff_native_chain_accepts_only_the_exact_verified_archie_authoring_task(self):
        events, admission, plan, context, publication = self.native_authoring_events()
        prefix = {"throughSequence": b.BASELINE}
        current = self.native_prefix(events)

        result = control.native_chain(events, admission, plan, context, publication=publication,
                                      original_prefix=prefix, current_prefix=current)

        self.assertEqual(result["planRevisionID"], plan["id"])
        self.assertEqual(result["contextRecordID"], context["id"])
        self.assertEqual(result["revisionHash"], plan["data"]["revisionHash"])

    def test_handoff_native_chain_rejects_a_product_task_before_authority_binding(self):
        events, admission, plan, context, publication = self.native_authoring_events()
        events[1]["data"]["input"]["subagent_type"] = "backend"

        with self.assertRaisesRegex(ValueError, "Only the exact native Archie authoring Task"):
            control.native_chain(events, admission, plan, context, publication=publication,
                original_prefix={"throughSequence": b.BASELINE}, current_prefix=self.native_prefix(events))

    def test_handoff_native_chain_rejects_archie_success_before_its_task_call(self):
        events, admission, plan, context, publication = self.native_authoring_events()
        task_call = next(event for event in events if event["id"] == "evt_synthetic_archie_call")
        task_success = next(event for event in events if event["id"] == "evt_synthetic_archie_success")
        task_call["seq"], task_success["seq"] = task_success["seq"], task_call["seq"]
        events[1], events[2] = events[2], events[1]

        with self.assertRaisesRegex(ValueError, "Actual native Archie Task must complete before the plan"):
            control.native_chain(events, admission, plan, context, publication=publication,
                original_prefix={"throughSequence": b.BASELINE}, current_prefix=self.native_prefix(events))

    def test_handoff_predispatch_accepts_verified_archie_then_rejects_additional_product_task(self):
        events, admission, plan, context, publication = self.native_authoring_events()
        checked = control.native_chain(events, admission, plan, context, publication=publication,
            original_prefix={"throughSequence": b.BASELINE}, current_prefix=self.native_prefix(events))
        parent_events = b.asset(b.encoded(events))
        native_task = next(event for event in events if event["id"] == "evt_synthetic_archie_call")
        control_proof = {"parentEvents": parent_events}

        handoff.predispatch_control_tasks([native_task], control_proof)

        product_task = {
            "id": "evt_synthetic_product_task",
            "seq": native_task["seq"] + 1,
            "type": "session.next.tool.called.1",
            "data": {"tool": "task", "input": {"subagent_type": "backend"}},
        }
        self.assertTrue(checked["planRevisionID"])
        with self.assertRaisesRegex(ValueError, "Before dispatch only the verified completed Archie authoring Task is permitted"):
            handoff.predispatch_control_tasks([native_task, product_task], control_proof)

    def test_prepare_authoring_emits_exact_non_submitting_queue_request(self):
        prepared = self.fixture.prepare()
        request = b.parsed(b.unpack(prepared["request"]))

        self.assertEqual(prepared["schema"], "sol-native-control-authoring-preparation-r15")
        self.assertEqual(prepared["phase"], "authoring")
        self.assertEqual(prepared["executionHost"], HOST)
        self.assertEqual(prepared["expectedSequence"], b.BASELINE)
        self.assertEqual(request["delivery"], "queue")
        self.assertIs(request["resume"], True)
        self.assertIn("Synthetic authorized control-addendum request.", request["prompt"]["text"])
        tool_input = json.loads(request["prompt"]["text"].split("Exact archie_draft_workflow input:\n", 1)[1])
        self.assertEqual(tool_input, {
            "name": self.fixture.proposal_document["name"],
            "description": self.fixture.proposal_document["description"],
            "sprint": b.encoded(self.fixture.proposal_document["meta"]["relay"]["sprint"]).decode(),
        })
        self.assertIs(prepared["nativeInputSubmitted"], False)
        self.assertIs(prepared["executionAuthorityCreated"], False)
        self.fixture.env["readControlBaseline"].assert_called_once()
        self.fixture.env["readControlPublicInstall"].assert_called_once_with(self.fixture.snapshot["publicReceipt"])

    def test_prepare_rejects_public_receipt_bytes_that_disagree_with_the_index(self):
        self.env["readControlPublicInstall"].return_value = self.fixture.public_install_raw + b" "

        with self.assertRaisesRegex(ValueError, "Public install receipt bytes differ"):
            self.fixture.prepare()

    def test_public_install_receipt_is_bound_to_the_frozen_case_lock_pin(self):
        self.env["controlSource"]["manifest"]["caseLockSHA256"] = "9" * 64

        with self.assertRaisesRegex(ValueError, "Public install receipt host, case, lock or cohort differs"):
            self.fixture.prepare()

    def test_public_receipt_accepts_complete_sensitive_path_and_physical_identities(self):
        snapshot, env, _ = self.sensitive_public_install()

        self.assertEqual(control.check_public_install(snapshot, HOST, env), snapshot["publicReceipt"]["sha256"])

    def test_public_receipt_rejects_empty_identity(self):
        snapshot, env, records = self.sensitive_public_install()
        records["vendor-cache/.env"]["identity"] = {}
        raw = b.encoded({
            "schema": "sol-public-install-r15", "worktree": snapshot["worktree"],
            "cohort": snapshot["cohort"], "executionHost": HOST,
            "caseCommit": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
            "lockfile": {"path": "bun.lock", "sha256": CASE_LOCK_SHA256},
            "preCold": True, "records": records,
        })
        snapshot["publicReceipt"].update(sha256=b.sha(raw), bytes=len(raw))
        env["readControlPublicInstall"] = lambda descriptor: raw

        with self.assertRaisesRegex(ValueError, "Public pre-COLD metadata must match the captured baseline"):
            control.check_public_install(snapshot, HOST, env)

    def test_public_receipt_rejects_incomplete_physical_identity(self):
        snapshot, env, records = self.sensitive_public_install()
        records["vendor-cache/.env"]["physicalIdentity"].pop("ctime_ns")
        raw = b.encoded({
            "schema": "sol-public-install-r15", "worktree": snapshot["worktree"],
            "cohort": snapshot["cohort"], "executionHost": HOST,
            "caseCommit": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
            "lockfile": {"path": "bun.lock", "sha256": CASE_LOCK_SHA256},
            "preCold": True, "records": records,
        })
        snapshot["publicReceipt"].update(sha256=b.sha(raw), bytes=len(raw))
        env["readControlPublicInstall"] = lambda descriptor: raw

        with self.assertRaisesRegex(ValueError, "Public pre-COLD metadata must match the captured baseline"):
            control.check_public_install(snapshot, HOST, env)

    def test_prepare_checks_exact_baseline_path_before_private_read(self):
        raw = self.fixture.prelude(baseline={"path": control.BASELINE_PATH + ".other"})

        with self.assertRaisesRegex(ValueError, "Independent owner baseline reference"):
            control.prepare_authoring(self.fixture.campaign_raw, raw, self.env, self.env["manifestSHA256"], b.BASELINE)

        self.fixture.env["readControlBaseline"].assert_not_called()

    def test_current_native_source_is_separate_from_control_source_pin(self):
        prepared = self.fixture.prepare()
        self.assertEqual(prepared["sourceManifestSHA256"], "9" * 64)
        self.assertEqual(self.env["controlSource"]["manifestSHA256"], PIN)

    def test_known_retained_native_source_reconstructs_original_request_and_unknown_is_rejected(self):
        prelude = self.fixture.prelude()
        original = self.fixture.prepare()
        retained = control.prepare_authoring(self.fixture.campaign_raw, prelude, self.env,
                    control.RETAINED_AUTHORING_SOURCE_SHA256, b.BASELINE, retained=True)
        self.assertEqual(retained["sourceManifestSHA256"], control.RETAINED_AUTHORING_SOURCE_SHA256)
        self.assertEqual(retained["request"], original["request"])
        self.assertEqual(self.env["controlSource"]["manifestSHA256"], PIN)
        self.env["readControlBaseline"].reset_mock()
        with self.assertRaisesRegex(ValueError, "known retained producer"):
            control.prepare_authoring(self.fixture.campaign_raw, prelude, self.env, "f" * 64,
                                     b.BASELINE, retained=True)
        self.env["readControlBaseline"].assert_not_called()

    def test_retained_authoring_cannot_be_admitted_as_new_current_source(self):
        prepared = control.prepare_authoring(self.fixture.campaign_raw, self.fixture.prelude(), self.env,
                    control.RETAINED_AUTHORING_SOURCE_SHA256, b.BASELINE, retained=True)
        with self.assertRaisesRegex(ValueError, "observation-only"):
            control.authoring_execute("admit", self.fixture.campaign_raw, b.encoded(prepared),
                                      Path(self.temp.name) / "transport", self.env, retained_observe=True)
        self.env["engine"].post.assert_not_called()

    def test_prepare_rejects_baseline_hash_mismatch_after_exact_path_resolution(self):
        raw = self.fixture.prelude(baseline={"sha256": "0" * 64})

        with self.assertRaisesRegex(ValueError, "Owner baseline changed"):
            control.prepare_authoring(self.fixture.campaign_raw, raw, self.env, self.env["manifestSHA256"], b.BASELINE)

        self.fixture.env["readControlBaseline"].assert_called_once_with({
            "path": control.BASELINE_PATH, "sha256": "0" * 64, "bytes": len(self.fixture.baseline_raw)})

    def test_retained_observation_rechecks_original_attempt_without_another_post(self):
        self.env["manifestSHA256"] = control.RETAINED_AUTHORING_SOURCE_SHA256
        prepared = self.fixture.prepare()
        inspection = self.execute("inspect", prepared)
        self.execute("admit", prepared, inspection)
        folder = Path(b.ROOT) / "operator/native-control-addendum-r15/authoring"
        attempt = (folder / "attempt.json").read_bytes()
        self.env["manifestSHA256"] = "9" * 64

        observed = control.authoring_execute("observe", self.fixture.campaign_raw, b.encoded(prepared),
            Path(self.temp.name) / "transport", self.env, retained_observe=True)

        self.assertEqual(observed["sourceManifestSHA256"], "9" * 64)
        self.assertEqual(observed["producerSourceManifestSHA256"], control.RETAINED_AUTHORING_SOURCE_SHA256)
        self.assertEqual(observed["attemptSHA256"], b.sha(attempt))
        self.assertEqual((folder / "attempt.json").read_bytes(), attempt)
        self.assertEqual(self.env["engine"].post.call_count, 1)

    def test_inspection_creates_no_marker_and_submits_nothing(self):
        prepared = self.fixture.prepare()

        result = self.execute("inspect", prepared)
        folder = Path(b.ROOT) / "operator/native-control-addendum-r15/authoring"

        self.assertEqual(result["state"], "inspected")
        self.assertFalse(folder.exists())
        self.env["engine"].post.assert_not_called()

    def test_attempt_marker_is_exclusive_durable_and_present_before_one_post(self):
        prepared = self.fixture.prepare()
        inspection = self.execute("inspect", prepared)
        folder = Path(b.ROOT) / "operator/native-control-addendum-r15/authoring"

        def response(raw, io):
            marker = b.parsed((folder / "attempt.json").read_bytes())
            self.assertEqual(marker["state"], "attempted")
            self.assertEqual(marker["requestSHA256"], b.sha(raw))
            self.assertEqual(b.unpack(prepared["request"]), raw)
            return {"httpStatus": 200, "responseBody": {"accepted": True}}

        self.env["engine"].post.side_effect = response
        result = self.execute("admit", prepared, inspection)

        marker = b.parsed((folder / "attempt.json").read_bytes())
        retained = b.parsed((folder / "response.json").read_bytes())
        self.assertEqual(result["state"], "admitted")
        self.assertEqual(result["requestSHA256"], marker["requestSHA256"])
        self.assertEqual(result["responseBody"], {"accepted": True})
        self.assertEqual(retained["state"], "admitted")
        self.assertEqual(retained["preparationSHA256"], marker["preparationSHA256"])
        self.assertEqual(self.env["engine"].post.call_count, 1)
        with self.assertRaisesRegex(ValueError, "Original authoring already attempted"):
            self.execute("admit", prepared, inspection)
        self.assertEqual(self.env["engine"].post.call_count, 1)

    def test_fresh_pre_post_guard_failure_leaves_no_attempt_or_post(self):
        prepared = self.fixture.prepare()
        inspection = self.execute("inspect", prepared)
        self.guard.guard.reset_mock()
        self.guard.guard.side_effect = [{"baselinePrefix": PREFIX}, ValueError("synthetic post-staging drift")]
        folder = Path(b.ROOT) / "operator/native-control-addendum-r15/authoring"

        with self.assertRaisesRegex(ValueError, "post-staging drift"):
            self.execute("admit", prepared, inspection)

        self.assertEqual(self.guard.guard.call_count, 2)
        self.assertFalse((folder / "attempt.json").exists())
        self.env["engine"].post.assert_not_called()

    def test_uncertain_post_is_observed_without_a_second_submission(self):
        prepared = self.fixture.prepare()
        inspection = self.execute("inspect", prepared)
        folder = Path(b.ROOT) / "operator/native-control-addendum-r15/authoring"
        self.env["engine"].post.side_effect = TimeoutError("synthetic uncertain response")
        uncertain = self.execute("admit", prepared, inspection)
        attempt_raw = (folder / "attempt.json").read_bytes()
        response = b.parsed((folder / "response.json").read_bytes())

        self.assertEqual(uncertain["state"], "response-uncertain")
        self.assertIs(uncertain["automaticRetryAllowed"], False)
        self.assertEqual(response["state"], "response-uncertain")
        self.assertEqual(response["preparationSHA256"], b.sha(b.encoded(prepared)))
        with self.assertRaisesRegex(ValueError, "Original authoring already attempted"):
            self.execute("admit", prepared, inspection)
        self.assertEqual(self.env["engine"].post.call_count, 1)

        observation = self.execute("observe", prepared)
        self.assertEqual(observation["schema"], "sol-native-control-authoring-observation-r15")
        self.assertEqual(observation["attemptSHA256"], b.sha(attempt_raw))
        self.assertEqual(observation["parentHead"], b.BASELINE)
        self.assertIs(observation["nativeInputSubmittedByObserver"], False)
        self.assertEqual(self.env["engine"].post.call_count, 1)

    def test_proof_rejects_corrupt_asset_hash_before_reading_private_baseline(self):
        raw_assets = {name: b.encoded({"synthetic": name}) for name in control.PROOF_ASSETS}
        proof = {
            "schema": control.PROOF_SCHEMA,
            "executionHost": HOST,
            "baseline": {"path": control.BASELINE_PATH, "sha256": "1" * 64, "bytes": 1},
            **{name: b.asset(raw) for name, raw in raw_assets.items()},
        }
        proof["proposal"]["sha256"] = "0" * 64
        reader = mock.Mock(side_effect=AssertionError("private baseline must not be read"))
        env = {"campaign": {"restoration": {"executionHost": HOST}}, "readControlBaseline": reader}

        with self.assertRaisesRegex(ValueError, "Raw evidence bytes differ"):
            control.check_proof(b.encoded(proof), env)

        reader.assert_not_called()

    def test_proof_rejects_noncanonical_baseline_location_before_private_read(self):
        proof = {
            "schema": control.PROOF_SCHEMA,
            "executionHost": HOST,
            "baseline": {"path": "/private/unexpected/owner-baseline.json", "sha256": "1" * 64, "bytes": 1},
            **{name: b.asset(b.encoded({"synthetic": name})) for name in control.PROOF_ASSETS},
        }
        reader = mock.Mock(side_effect=AssertionError("private baseline must not be read"))
        env = {"campaign": {"restoration": {"executionHost": HOST}}, "readControlBaseline": reader}

        with self.assertRaisesRegex(ValueError, "Exact independent baseline reference"):
            control.check_proof(b.encoded(proof), env)

        reader.assert_not_called()


if __name__ == "__main__":
    unittest.main()
