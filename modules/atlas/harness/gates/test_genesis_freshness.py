"""Focused regressions for the PR and post-merge freshness gate."""
import unittest
from unittest.mock import patch

import genesis_freshness as guard

A = "100644:" + "1" * 40
B = "100644:" + "2" * 40


def delta(old, new):
    return guard.affected(old, new, {"src/source.ts": {"A"}}, {"src": {"M"}},
                          {"A": {"B"}, "B": {"C"}, "C": {"A"}})


def disposition(stamp):
    return {"decision": "retained", "documents": ["A"], "sources": {"src/source.ts": stamp},
            "note": "Only an inline comment changed."}


class Freshness(unittest.TestCase):
    def test_unrelated_and_unchanged(self):
        self.assertEqual(delta({"src/source.ts": A}, {"src/source.ts": A, "src2/other": B}), {})

    def test_changed_file_and_transitive_dependents(self):
        hits = delta({"src/source.ts": A}, {"src/source.ts": B})
        self.assertEqual(hits["src/source.ts"]["direct"], ["A"])
        self.assertEqual(hits["src/source.ts"]["downstream"], ["B", "C"])
        self.assertEqual(guard.pending(hits, []), hits)
        self.assertEqual(guard.pending(hits, [disposition(A)]), hits)
        self.assertEqual(guard.pending(hits, [disposition(B)]), {})

    def test_removal_and_rename(self):
        hits = delta({"src/source.ts": A}, {"src/sub/new.ts": A})
        self.assertEqual(hits["src/source.ts"]["observed"], "deleted")
        self.assertEqual(hits["src/source.ts"]["direct"], ["A", "M"])
        self.assertEqual(hits["src/sub/new.ts"]["direct"], ["M"])
        with self.assertRaises(ValueError):
            guard.pending(hits, [disposition("deleted")])

    def test_reintroduced_path(self):
        hits = guard.affected({}, {"old/file": A}, {"old/file": {"historical"}}, {}, {})
        self.assertEqual(hits["old/file"]["direct"], ["historical"])

    def test_duplicate_and_empty_dispositions_fail(self):
        hits = delta({"src/source.ts": A}, {"src/source.ts": B})
        with self.assertRaises(ValueError):
            guard.pending(hits, [disposition(B), disposition(B)])
        with self.assertRaises(ValueError):
            guard.pending(hits, [dict(disposition(B), note=" ")])

    def test_link_refused(self):
        with self.assertRaises(ValueError):
            delta({"src/source.ts": A}, {"src/source.ts": "120000:" + "1" * 40})

    def test_doc_blob_drift_and_removed_row(self):
        row = {"id": "A", "path": "documents/a.md", "git_blob": "1" * 40}
        index = {"schema": "orchestra.genesis.git-maintenance/v1", "historical_documents": 1, "documents": [row]}
        with patch.object(guard, "document", return_value=index):
            with self.assertRaisesRegex(ValueError, "refresh index"):
                guard.check_index({guard.ROOT + row["path"]: B}, {"A"}, index)
        with patch.object(guard, "document", return_value=dict(index, documents=[])):
            with self.assertRaisesRegex(ValueError, "missing"):
                guard.check_index({}, {"A"}, index)


if __name__ == "__main__":
    unittest.main()
