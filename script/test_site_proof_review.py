"""Offline controls for the retained PR projection and isolated session exports."""
import hashlib
import json
import unittest

from site_proof_review import session_binding, verify_review


class ReviewTests(unittest.TestCase):
    def setUp(self):
        base, head, digest = "a" * 40, "b" * 40, "c" * 64
        candidate = "d" * 64
        lead = "ses_lucy_pr_" + hashlib.sha256((candidate + "\0lead").encode()).hexdigest()
        self.expected = {"baseCommit": base, "headCommit": head, "diffSHA256": digest, "changedPaths": ["debit.py"]}
        self.identity = {"baseRef": "proof-base", "headRef": "HEAD", "baseCommit": base, "headCommit": head,
                         "baseSHA": base, "headSHA": head, "diffSHA256": digest, "candidate": candidate}
        self.card = {"profile": "pr", "tier": "quick", "scope": {"base": base, "head": head, "files": 1},
                     "outcome": "done", "verdict": "APPROVE"}
        self.exports = {}
        for seat, sid in [("maestro", "ses_root"), ("backend", "ses_child"), ("lucy", lead)]:
            info = {"agent": seat, "id": sid, "model": {"providerID": "openrouter", "id": "model"}}
            if seat != "maestro":
                info["parentID"] = "ses_root"
            self.exports[sid] = {"info": info, "messages": [{"type": "assistant"}]}

    def events(self):
        text = "PR identity: " + json.dumps(self.identity) + "\n\n```review-result\n" + json.dumps(self.card) + "\n```"
        return [
            {"type": "tool_use", "data": {"tool": "task", "sessionID": "ses_root", "structured": {
                "agent": "backend", "sessionID": "ses_child", "parentSessionId": "ses_root"}}},
            {"type": "tool_use", "data": {"tool": "maestro_request_review", "sessionID": "ses_root",
                "structured": {"schema": "maestro-review-text-v1"}, "content": [{"type": "text", "text": text}]}},
        ]

    def check(self):
        return verify_review(session_binding(self.events()), self.expected, self.exports, "model")

    def test_only_done_approval(self):
        self.assertTrue(self.check()["approved"])
        for outcome, verdict in [("done", "FIX_FIRST"), ("done", "REJECT"), ("blocked", "APPROVE"), ("done", None)]:
            self.card.update(outcome=outcome, verdict=verdict)
            self.assertFalse(self.check()["approved"])

    def test_different_git_object_or_scope(self):
        for key in ["baseSHA", "headSHA", "baseCommit", "headCommit", "diffSHA256", "headRef", "baseRef"]:
            with self.subTest(key=key):
                old = self.identity[key]
                self.identity[key] = "different"
                with self.assertRaises(ValueError):
                    self.check()
                self.identity[key] = old
        self.card["scope"]["files"] = 2
        with self.assertRaises(ValueError):
            self.check()

    def test_requires_one_real_tool_result(self):
        task, review = self.events()
        for events in [[task], [review, task], [task, review, review], [task, {**review, "type": "text"}]]:
            with self.assertRaises(ValueError):
                session_binding(events)
        review["data"]["content"][0]["text"] = "APPROVE"
        with self.assertRaises(ValueError):
            session_binding([task, review])

    def test_requires_matching_children(self):
        info = self.exports["ses_child"]["info"]
        for key, value in [("agent", "maestro"), ("parentID", "ses_other"), ("model", {"providerID": "other"})]:
            original = info[key]
            info[key] = value
            with self.assertRaises(ValueError):
                self.check()
            info[key] = original
        self.identity["candidate"] = "e" * 64
        with self.assertRaises(KeyError):
            self.check()


if __name__ == "__main__":
    unittest.main()
