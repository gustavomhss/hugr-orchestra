"""Exercise incremental planning and the boundary between preparation and admission."""
import unittest
from collections import defaultdict

import genesis_delta as delta
import genesis_prepare as native


KEY = "S1:body"
OTHER = "S3:unchanged"
ROUTES = ({KEY, "S1:parent", "S1:root", OTHER}, {"src/a": {KEY}}, {"src": {OTHER}},
          defaultdict(set, {KEY: {"S1:parent"}, "S1:parent": {"S1:root"}}))
A = "100644:" + "1" * 40
B = "100644:" + "2" * 40


def change(prior, current, old=(), new=(), previous=None, index=None):
    return delta.impact(prior, current, ROUTES, old, new, previous or {}, index or {})


def candidate(result, inputs="same", version="fixed"):
    return {**dict.fromkeys(["implementation", "scope", "contract", "criteria", "roots",
                            "required_artifact_keys", "references"], "fixed"),
            "entries": [dict(key="body", artifact=dict(result=result), inputs_id=inputs, inputs=[version])]}


class Delta(unittest.TestCase):
    def test_content_ignores_membership_and_keeps_transitive_keys(self):
        result = change({"src/a": A}, {"src/a": B})
        self.assertEqual(result["direct"], [KEY])
        self.assertEqual(result["downstream"], ["S1:parent", "S1:root"])
        self.assertEqual(result["scopes"], ["S1"])

    def test_membership_add_remove(self):
        for old, new in (({}, {"src/b": B}), ({"src/b": B}, {})):
            self.assertEqual(change(old, new)["direct"], [OTHER])

    def test_unwatched_and_same_source(self):
        self.assertEqual(change({"src/a": A}, {"src/a": A, "docs/a": B})["scopes"], [])

    def test_index_only_and_invalid_document(self):
        self.assertEqual(change({}, {}, previous={KEY: A}, index={KEY: B})["direct"], [KEY])
        with self.assertRaises(ValueError):
            change({}, {}, index={"unknown": B})

    def test_maintenance_text_changed_without_source_change(self):
        row = dict(decision="updated", note="current", documents=[OTHER], sources={"src/new": B})
        self.assertEqual(change({}, {}, [row], [dict(row, note="revised")])["direct"], [OTHER])
        self.assertEqual(change({}, {}, [row], [])["direct"], [OTHER])
        self.assertEqual(change({}, {}, [row], [row])["direct"], [])

    def test_bootstrap_catches_prior_changes_and_next_push_skips_them(self):
        outstanding = {"scopes": ["S1", "S3", "S4"]}
        push = {"scopes": ["S4"]}
        self.assertEqual(delta.selected(outstanding, push, True), ["S1", "S3", "S4"])
        self.assertEqual(delta.selected(outstanding, push, False), ["S4"])
        self.assertEqual(delta.selected(outstanding, {"scopes": []}, False), [])
        self.assertEqual(delta.selected({"scopes": []}, push, False), [])

    def test_exact_classification_and_unchanged_tuple(self):
        before = candidate("one")
        report = dict(outstanding=dict(direct=[KEY], downstream=[]))
        for new, action in ((candidate("two"), "result"), (candidate("one", "new", "other"), "input"),
                            (candidate("one", "new"), "dependency"), (before, None)):
            changes, entries = native.compare("S1", before, new, report)
            self.assertEqual([k for k, keys in changes.items() if keys], [action] if action else [])
            self.assertEqual(entries[0]["inputs"], new["entries"][0]["inputs_id"])

    def test_reject_contract_drift_or_unplanned_change(self):
        before = candidate("one")
        report = dict(outstanding=dict(direct=[], downstream=[]))
        for invalid in [dict(before, contract="wrong"), candidate("two"), dict(before, entries=[])]:
            with self.assertRaises(ValueError):
                native.compare("S1", before, invalid, report)


if __name__ == "__main__":
    unittest.main()
