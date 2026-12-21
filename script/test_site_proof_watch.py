"""Credential-free event and termination controls for the one-shot experiment."""
import json
import sys
import unittest

from site_proof_watch import BoardSequence, observe


def event(tool, structured=None, error=None):
    data = {"tool": tool, "structured": structured}
    if error:
        data["error"] = {"message": error}
    return json.dumps({"type": "tool_use", "data": data})


ABSENT = event("board_read", error="There is no board project DEBIT.")
ISSUE = {"ref": "DEBIT-17", "number": 17, "id": "bis_example", "seat": "backend"}
START = [ABSENT, event("board_project"), event("board_read", {"project": {"key": "DEBIT"}}),
         event("board_issue", {"issue": ISSUE, "board_read": {"project": "DEBIT", "issue": 17}})]


class WatchTests(unittest.TestCase):
    def test_exact_identity(self):
        for change in [{}, {"number": "17"}, {"ref": "DEBIT-1"}, {"id": "other"}, {"seat": "other"}]:
            with self.subTest(change=change):
                watch = BoardSequence()
                for line in START + [event("board_read", {"issue": {"issue": {**ISSUE, **change}}}), event("task")]:
                    watch.accept(line)
                self.assertEqual(watch.stop, "wrong-read-issue" if change else None)
                self.assertEqual(watch.index, 4 if change else 6)

    def test_handoff_must_match_before_read(self):
        for value in [None, {"project": "OTHER", "issue": 17}, {"project": "DEBIT", "issue": 18},
                      {"project": "DEBIT", "issue": "17"}, {"project": "DEBIT", "issue": 17.0}]:
            with self.subTest(value=value):
                watch = BoardSequence()
                for line in START[:-1] + [event("board_issue", {"issue": ISSUE, "board_read": value})]:
                    watch.accept(line)
                self.assertEqual(watch.stop, "invalid-read-handoff")
                self.assertEqual(watch.index, 3)

    def test_invalid_paths_stop(self):
        for line in [ABSENT, event("task"), event("board_read", error="Invalid tool input"), "invalid"]:
            watch = BoardSequence()
            for item in START + [line]:
                watch.accept(item)
            self.assertIsNotNone(watch.stop)
            self.assertEqual(watch.index, 4)

    def test_stops_live_child_on_first_rejection(self):
        lines = START + [event("board_read", error='Invalid tool input: Expected number, got "17"')]
        program = "import sys,time; print(sys.argv[1], flush=True); time.sleep(30)"
        result, out, err = observe([sys.executable, "-c", program, "\n".join(lines)], None, {}, 10)
        self.assertEqual(result["stopReason"], "refused:board_read")
        self.assertNotEqual(result["exitCode"], 0)
        self.assertEqual(out.splitlines(), lines)
        self.assertEqual(err, "")
        self.assertEqual(result["observedEventsAfterStop"], 0)


if __name__ == "__main__":
    unittest.main()
