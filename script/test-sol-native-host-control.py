"""Exercise the actual inline host controller with temporary SQLite event stores.

These are synthetic fixtures for the operator contract, never native authority.
Run only on Linux Actions: python3 script/test-sol-native-host-control.py -v
"""
import ast
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import textwrap
import unittest


SESSION = "ses_ddcdd167effe1eV28PIu3oGtEJ"
PROJECT = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
SOURCE_CARD = "a61ec8b58049064be766ab3152c5c4abb346e20d46caa06d02825ba5932f58ac"
CALL_MESSAGE = "msg_fixture_review_call"
FINAL_MESSAGE = "msg_fixture_final"
CALL_ID = "call-fixture-review"
WORK_CARD = "Fixture work card: exact immutable bytes."
CARD_HASH = hashlib.sha256(WORK_CARD.encode()).hexdigest()
DIRECTORY = "/home/runner/work/hugr-orchestra/hugr-orchestra"
BINDING = {
    "validationRecordID": "evt_fixture_validation",
    "workCardID": "fixture-card",
    "workCardHash": CARD_HASH,
    "sourceWorkCardHash": SOURCE_CARD,
}


class NativeHeldStopTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        workflow = Path(__file__).resolve().parents[1] / ".github/workflows/sol-native-resume.yml"
        text = workflow.read_text()
        marker = '          cat > "$root/operator/host-control.py" <<\'PYTHON\'\n'
        start = text.index(marker) + len(marker)
        end = text.index("\n          PYTHON\n", start)
        cls.controller = textwrap.dedent(text[start:end]) + "\n"
        pins = {
            target.id: ast.literal_eval(node.value)
            for node in ast.parse(cls.controller).body if isinstance(node, ast.Assign)
            for target in node.targets if isinstance(target, ast.Name)
            and target.id in {"RUNTIME", "RESTORED_SEQUENCE"}
        }
        cls.runtime = pins["RUNTIME"]
        cls.restored_sequence = pins["RESTORED_SEQUENCE"]

    def sequence(self, offset):
        return self.restored_sequence + offset

    def fixture(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name)
        (root / "operator").mkdir()
        (root / "operator/host-control.py").write_text(self.controller)
        (root / "operator/active-review.json").write_text(json.dumps({**BINDING, "runtimeRevision": self.runtime}))
        (root / "operator/stop.json").write_text(json.dumps({"state": "held", "eventID": "evt_result"}))
        db = sqlite3.connect(root / "orchestra.sqlite")
        self.addCleanup(db.close)
        db.executescript("""
            CREATE TABLE event (
                id TEXT PRIMARY KEY, aggregate_id TEXT NOT NULL, seq INTEGER NOT NULL,
                type TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(aggregate_id, seq)
            );
            CREATE TABLE session (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, directory TEXT NOT NULL);
            CREATE TABLE session_input (
                id TEXT PRIMARY KEY, session_id TEXT NOT NULL, admitted_seq INTEGER NOT NULL, promoted_seq INTEGER
            );
        """)
        db.execute("INSERT INTO session VALUES (?, ?, ?)", (SESSION, PROJECT, DIRECTORY))
        self.add(db, "evt_fixture_validation", self.sequence(-20), "maestro.validation.recorded.3", {
            "sessionID": SESSION, "projectID": PROJECT, "workCardID": BINDING["workCardID"],
            "workCardHash": CARD_HASH, "workCard": WORK_CARD, "outcome": "VALID",
            "contextHash": "fixture-context",
        })
        self.add(db, "evt_call_start", self.sequence(4), "session.next.step.started.1", {
            "sessionID": SESSION, "assistantMessageID": CALL_MESSAGE, "agent": "maestro",
        })
        self.add(db, "evt_call", self.sequence(10), "session.next.tool.called.1", {
            "sessionID": SESSION, "assistantMessageID": CALL_MESSAGE, "callID": CALL_ID,
            "tool": "maestro_request_review", "provider": {"executed": False},
            "input": {
                "validationRecordID": BINDING["validationRecordID"], "workCard": WORK_CARD,
                "reviewMethodVersion": "review-v1", "stage": "plan", "profile": "plan", "tier": "standard",
            },
        })
        value = "LUCY_NO_RECEIPT: Blocked: the entry record did not decode; no verdict or receipt."
        self.add(db, "evt_result", self.sequence(14), "session.next.tool.success.1", {
            "sessionID": SESSION, "assistantMessageID": CALL_MESSAGE, "callID": CALL_ID,
            "structured": {"value": value}, "content": [{"type": "text", "text": value}],
            "provider": {"executed": False},
            "metadata": {"lean": {
                "version": 1, "scope": "standard-registry", "producer": "unverified",
                "eligible": False, "status": "passthrough", "reason": "not_eligible",
                "owner": {"projectID": PROJECT, "location": DIRECTORY, "sessionID": SESSION, "callID": CALL_ID},
            }},
        })
        self.add(db, "evt_call_end", self.sequence(15), "session.next.step.ended.2", {
            "sessionID": SESSION, "assistantMessageID": CALL_MESSAGE, "finish": "tool-calls",
        })
        self.add(db, "evt_final_start", self.sequence(16), "session.next.step.started.1", {
            "sessionID": SESSION, "assistantMessageID": FINAL_MESSAGE, "agent": "maestro",
        })
        self.add(db, "evt_final_text", self.sequence(20), "session.next.text.ended.1", {
            "sessionID": SESSION, "assistantMessageID": FINAL_MESSAGE, "text": "Operational pause.",
        })
        self.add(db, "evt_final_stop", self.sequence(21), "session.next.step.ended.2", {
            "sessionID": SESSION, "assistantMessageID": FINAL_MESSAGE, "finish": "stop",
        })
        return root, db

    @staticmethod
    def add(db, identity, seq, kind, data, aggregate=SESSION):
        db.execute("INSERT INTO event VALUES (?, ?, ?, ?, ?)", (identity, aggregate, seq, kind, json.dumps(data)))

    @staticmethod
    def data(db, identity):
        return json.loads(db.execute("SELECT data FROM event WHERE id = ?", (identity,)).fetchone()[0])

    def edit(self, db, identity, mutate):
        data = self.data(db, identity)
        mutate(data)
        db.execute("UPDATE event SET data = ? WHERE id = ?", (json.dumps(data), identity))

    def invoke(self, root, db, succeeds):
        db.commit()
        before = hashlib.sha256((root / "orchestra.sqlite").read_bytes()).hexdigest()
        environment = os.environ.copy()
        environment["GITHUB_OUTPUT"] = str(root / "github-output")
        result = subprocess.run(
            [sys.executable, str(root / "operator/host-control.py"), "stop", str(root)],
            env=environment, capture_output=True, text=True, timeout=15,
        )
        self.assertEqual(result.returncode, 0 if succeeds else 1, result.stderr)
        self.assertEqual(hashlib.sha256((root / "orchestra.sqlite").read_bytes()).hexdigest(), before)
        if not succeeds:
            self.assertFalse((root / "stop-validated.json").exists())
            self.assertFalse((root / "github-output").exists())
            return None
        return json.loads((root / "stop-validated.json").read_text())

    def test_accepts_only_bound_terminal_no_receipt_and_leaves_native_evidence_readonly(self):
        root, db = self.fixture()
        observed = self.invoke(root, db, True)
        self.assertEqual(observed, {
            "state": "held", "eventID": "evt_result", "sequence": self.sequence(14),
            "technicalReason": "LUCY_NO_RECEIPT", "callEventID": "evt_call",
            "terminalEventID": "evt_final_stop", "terminalSequence": self.sequence(21),
        })
        self.assertEqual((root / "github-output").read_text(), "state=held\n")
        self.assertEqual(db.execute(
            "SELECT count(*) FROM event WHERE type LIKE 'maestro.review.received.%' OR type LIKE 'maestro.held.entered.%'"
        ).fetchone()[0], 0)

    def test_rejects_mismatched_call_validation_card_session_or_stage(self):
        changes = [
            ("validation", lambda d: d["input"].update(validationRecordID="evt_other_validation")),
            ("card", lambda d: d["input"].update(workCard=WORK_CARD + " changed")),
            ("call", lambda d: d.update(callID="call-other")),
            ("message", lambda d: d.update(assistantMessageID="msg_other")),
            ("session", lambda d: d.update(sessionID="ses_other")),
            ("tool", lambda d: d.update(tool="bash")),
            ("stage", lambda d: d["input"].update(stage="code")),
            ("tier", lambda d: d["input"].update(tier="quick")),
        ]
        for name, mutation in changes:
            with self.subTest(name=name):
                root, db = self.fixture()
                self.edit(db, "evt_call", mutation)
                self.invoke(root, db, False)

    def test_rejects_historical_call_result_or_wrong_aggregate(self):
        for event, column, value in [
            ("evt_call", "seq", self.sequence(-2)), ("evt_result", "seq", self.sequence(-1)),
            ("evt_result", "aggregate_id", "ses_other"),
        ]:
            with self.subTest(event=event, column=column):
                root, db = self.fixture()
                db.execute(f"UPDATE event SET {column} = ? WHERE id = ?", (value, event))
                self.invoke(root, db, False)

    def test_rejects_plain_text_spoof_missing_call_and_provider_executed_result(self):
        for mode in ("text-event", "no-call", "provider-result", "numeric-provider", "not-no-receipt", "different-content"):
            with self.subTest(mode=mode):
                root, db = self.fixture()
                if mode == "text-event":
                    db.execute("UPDATE event SET type = 'session.next.text.ended.1' WHERE id = 'evt_result'")
                elif mode == "no-call":
                    db.execute("DELETE FROM event WHERE id = 'evt_call'")
                elif mode in ("provider-result", "numeric-provider"):
                    self.edit(db, "evt_result", lambda d: d["provider"].update(executed=True if mode == "provider-result" else 0))
                elif mode == "not-no-receipt":
                    self.edit(db, "evt_result", lambda d: d["structured"].update(value="APPROVE: invented"))
                else:
                    self.edit(db, "evt_result", lambda d: d.update(content=[{"type": "text", "text": "LUCY_NO_RECEIPT: other"}]))
                self.invoke(root, db, False)

    def test_rejects_missing_or_mismatched_native_metadata(self):
        mutations = [
            ("absent", lambda d: d.pop("metadata")),
            ("owner-session", lambda d: d["metadata"]["lean"]["owner"].update(sessionID="ses_other")),
            ("owner-call", lambda d: d["metadata"]["lean"]["owner"].update(callID="call-other")),
            ("owner-project", lambda d: d["metadata"]["lean"]["owner"].update(projectID="other")),
            ("owner-location", lambda d: d["metadata"]["lean"]["owner"].update(location="/other")),
            ("eligible", lambda d: d["metadata"]["lean"].update(eligible=True)),
            ("numeric-eligible", lambda d: d["metadata"]["lean"].update(eligible=0)),
            ("status", lambda d: d["metadata"]["lean"].update(status="transformed")),
        ]
        for name, mutation in mutations:
            with self.subTest(name=name):
                root, db = self.fixture()
                self.edit(db, "evt_result", mutation)
                self.invoke(root, db, False)

    def test_rejects_active_or_superseded_phase(self):
        for mode in ("no-stop", "nonterminal", "pending", "later-start", "later-completed-turn", "later-tool"):
            with self.subTest(mode=mode):
                root, db = self.fixture()
                if mode == "no-stop":
                    db.execute("DELETE FROM event WHERE id = 'evt_final_stop'")
                elif mode == "nonterminal":
                    self.edit(db, "evt_final_stop", lambda d: d.update(finish="tool-calls"))
                elif mode == "pending":
                    db.execute("INSERT INTO session_input VALUES (?, ?, ?, NULL)", ("pending", SESSION, self.sequence(22)))
                elif mode == "later-tool":
                    self.add(db, "evt_new_call", self.sequence(19), "session.next.tool.called.1", {
                        "sessionID": SESSION, "assistantMessageID": FINAL_MESSAGE, "callID": "new-call",
                        "tool": "maestro_request_review", "input": {},
                    })
                else:
                    self.add(db, "evt_later_start", self.sequence(22), "session.next.step.started.1", {
                        "sessionID": SESSION, "assistantMessageID": "msg_later", "agent": "maestro",
                    })
                    if mode == "later-completed-turn":
                        self.add(db, "evt_later_stop", self.sequence(23), "session.next.step.ended.2", {
                            "sessionID": SESSION, "assistantMessageID": "msg_later", "finish": "stop",
                        })
                self.invoke(root, db, False)

    def test_rejects_mismatched_or_non_maestro_turn_boundaries(self):
        for identity, mutation in [
            ("evt_call_start", lambda d: d.update(agent="lucy")),
            ("evt_call_end", lambda d: d.update(assistantMessageID="msg_other")),
            ("evt_final_start", lambda d: d.update(agent="lucy")),
            ("evt_final_stop", lambda d: d.update(assistantMessageID="msg_other")),
        ]:
            with self.subTest(event=identity):
                root, db = self.fixture()
                self.edit(db, identity, mutation)
                self.invoke(root, db, False)

    def test_rejects_no_receipt_when_current_validation_already_has_native_verdict(self):
        for sequence in (self.sequence(-13), self.sequence(12), self.sequence(18)):
            with self.subTest(sequence=sequence):
                root, db = self.fixture()
                self.add(db, "evt_review", sequence, "maestro.review.received.2", {
                    "sessionID": SESSION, "validationRecordID": BINDING["validationRecordID"],
                    "workCardHash": CARD_HASH, "verdict": "APPROVE",
                })
                self.invoke(root, db, False)

    def test_preserves_existing_negative_review_held_and_owner_presentation_paths(self):
        for state in ("FIX_FIRST", "REJECT", "legacy-held", "waiting-owner"):
            with self.subTest(state=state):
                root, db = self.fixture()
                if state == "legacy-held":
                    event = "evt_held"
                    self.add(db, event, self.sequence(22), "maestro.held.entered.1", {
                        "sessionID": SESSION, "projectID": PROJECT, "mode": "maestro",
                        "predecessorID": "evt_result", "reason": "Existing native held contract.",
                    })
                else:
                    event = "evt_review"
                    self.add(db, event, self.sequence(22), "maestro.review.received.2", {
                        "sessionID": SESSION, "validationRecordID": BINDING["validationRecordID"],
                        "workCardHash": CARD_HASH, "verdict": "APPROVE" if state == "waiting-owner" else state,
                    })
                    if state == "waiting-owner":
                        event = "evt_presentation"
                        self.add(db, event, self.sequence(23), "maestro.approval.presented.1", {
                            "sessionID": SESSION, "validationRecordID": BINDING["validationRecordID"],
                            "methodVersion": "owner-execution-sol-native-scope-v1", "contextHash": "fixture-context",
                        })
                stop_state = "waiting-owner" if state == "waiting-owner" else "held"
                (root / "operator/stop.json").write_text(json.dumps({"state": stop_state, "eventID": event}))
                observed = self.invoke(root, db, True)
                self.assertEqual(observed["state"], stop_state)
                self.assertNotIn("technicalReason", observed)


if __name__ == "__main__":
    unittest.main()

