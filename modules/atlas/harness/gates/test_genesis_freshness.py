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

    def test_duplicate_dispositions_fail_independently_of_stamp_and_order(self):
        hits = delta({"src/source.ts": A}, {"src/source.ts": B})
        stale = "100644:" + "3" * 40
        for first, second in ((A, B), (B, A), (A, A), (A, stale), (B, B)):
            with self.subTest(first=first, second=second):
                with self.assertRaisesRegex(ValueError, "duplicate source disposition src/source.ts"):
                    guard.pending(hits, [disposition(first), disposition(second)])
        self.assertEqual(guard.pending(hits, [disposition(A)]), hits)
        self.assertEqual(guard.pending(hits, [disposition(B)]), {})
        with self.assertRaisesRegex(ValueError, "remove obsolete disposition for src/source.ts"):
            guard.pending({}, [disposition(A)])

    def test_reviewed_s5_successor_inputs_remain_watched(self):
        files = guard.tree("HEAD")
        keys, exact, members, deps = guard.routes(files)
        target = {"S5:platform200:manifest", "S5:platform200:a-02", "S5:platform200:b-04"}
        paths = (guard.ROOT + "transport-reviews/s5-omni-retirement.json",
                 ".github/workflows/fabric-sync.yml", "script/fabric-sync.sh",
                 "native/omni-source.json", "turbo.json")
        for path in paths:
            self.assertTrue(target <= set(exact[path]))
            hits = guard.affected({path: A}, {path: B}, exact, members, deps)
            self.assertTrue(target <= set(hits[path]["direct"]))
        self.assertEqual(len(keys), 190)
        self.assertFalse(target & set(exact.get("script/unrelated-s5-replacement.sh", ())))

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
