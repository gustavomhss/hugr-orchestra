"""Credential-free controls for the exported card reference."""
import unittest

from site_proof_card import verify_card


class CardTests(unittest.TestCase):
    def setUp(self):
        self.issue = {"id": "bis_example", "seat": "backend", "ref": "DEBIT-17", "number": 17}
        self.read = {"status": "completed", "input": {"card": "DEBIT-17"},
                     "structured": {"issue": {"issue": dict(self.issue)}}}
        self.task = {"status": "completed", "input": {"card": "DEBIT-17", "subagent_type": "backend",
                                                      "writePaths": ["debit.py"]}}
        creation = {"status": "completed", "structured": {"issue": dict(self.issue)}}
        parts = [("board_read", {}), ("board_project", {}), ("board_read", {}), ("board_issue", creation),
                 ("board_read", self.read), ("task", self.task)]
        self.session = {"info": {"agent": "maestro"}, "messages": [
            {"type": "assistant", "content": [{"type": "tool", "name": name, "state": state}]}
            for name, state in parts]}

    def test_returned_reference(self):
        self.assertEqual(verify_card(self.session, self.issue),
                         {"issueID": "bis_example", "readCard": "DEBIT-17", "taskCard": "DEBIT-17", "verified": True})

    def test_wrong_read(self):
        for selector in [{"project": "DEBIT", "issue": 17}, {"project": "DEBIT", "issue": "17"},
                         {"card": "DEBIT-17", "issue": 17}, {"card": "DEBIT-1"}, {"card": "OTHER-17"}]:
            self.read["input"] = selector
            with self.assertRaises(ValueError):
                verify_card(self.session, self.issue)

    def test_wrong_page(self):
        for change in [{"number": "17"}, {"id": "bis_other"}, {"ref": "DEBIT-1"}, {"seat": "other"}]:
            self.read["structured"]["issue"]["issue"] = {**self.issue, **change}
            with self.assertRaises(ValueError):
                verify_card(self.session, self.issue)

    def test_wrong_dispatch(self):
        base = self.task["input"]
        for change in [{"card": "DEBIT-1"}, {"subagent_type": "other"}, {"writePaths": ["other.py"]}]:
            self.task["input"] = {**base, **change}
            with self.assertRaises(ValueError):
                verify_card(self.session, self.issue)


if __name__ == "__main__":
    unittest.main()
