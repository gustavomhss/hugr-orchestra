"""Exercise incremental planning and the boundary between preparation and admission."""
import os
import unittest
from collections import defaultdict
from pathlib import Path
from subprocess import CalledProcessError
from tempfile import TemporaryDirectory
from unittest.mock import patch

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


class DeletedNotes(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        # In particular, a caller's GIT_INDEX_FILE must never receive fixture entries.
        env = patch.dict(os.environ, {k: v for k, v in os.environ.items() if not k.startswith("GIT_")},
                         clear=True)
        env.start()
        self.addCleanup(env.stop)
        git = native.git
        self.git = lambda *args: git("-C", temp.name, *args)
        self.git("init", "--quiet", "--object-format=sha1")
        self.name = "removed.yml"
        self.live = self.root / "live"
        self.live.write_bytes(b"current")
        self.oid = self.git("hash-object", "-w", "live").decode().strip()
        self.target = self.revision()
        self.before = self.revision("100644")
        for control in (patch.object(native, "git", self.git), patch.object(native, "BASE", self.before)):
            control.start()
            self.addCleanup(control.stop)
        body = self.root / native.PREFIX / "S4" / "body"
        body.parent.mkdir(parents=True)
        body.write_bytes(b"fixture")

    def revision(self, mode=None):
        self.git("read-tree", "--empty")
        self.git("update-index", "--add", "--cacheinfo", "100644", self.oid, "live")
        if mode:
            self.git("update-index", "--add", "--cacheinfo", mode, self.oid, self.name)
        tree = self.git("write-tree").decode().strip()
        return self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                        "-c", "commit.gpgSign=false", "commit-tree", tree, "-m", "fixture").decode().strip()

    def maintain(self, stamp="deleted", refs=(), inputs=(), target=None, sources=()):
        art = dict(key="body", body=dict(path="body", sha256=native.digest(b"fixture")),
                   source_refs=list(refs), input_keys=list(inputs), evidence=[])
        key = "S4:body"
        report = dict(target=target or self.target,
                      outstanding=dict(direct=[key], sources=sources, notes=[self.name], bodies=[]))
        files = {"live": "100644:" + self.oid}
        row = dict(documents=[key], sources={self.name: stamp, **files}, note="Membership updated.")
        native.maintain(art, "S4", self.root, files, report, {}, [row])
        return art

    def test_mixed_maintenance_keeps_only_real_bindings(self):
        for baseline in (self.before, self.revision("100755")):
            with patch.object(native, "BASE", baseline):
                art = self.maintain(sources=[self.name])
                self.assertEqual(art, self.maintain())
                self.assertEqual(art["input_keys"], ["file:live"])
                self.assertEqual(art["source_refs"], [dict(path="live", commit=self.target,
                                 git_blob_sha=self.oid, sha256=native.digest(b"current"))])
                self.assertEqual(art["evidence"], ["Git maintenance at " + self.target + ". Membership updated."])

    def test_bound_deletion_requires_transport_review_even_for_notes_only(self):
        for sources in ([], [self.name]):
            for binding in (dict(refs=[dict(path=self.name)]), dict(inputs=["file:" + self.name])):
                with self.assertRaisesRegex(ValueError, "requires transport review"):
                    self.maintain(sources=sources, **binding)

    def test_absence_requires_prior_regular_blob_and_exact_target(self):
        for before in (self.target, self.revision("120000")):
            with patch.object(native, "BASE", before), self.assertRaisesRegex(ValueError, "regular baseline"):
                self.maintain()
        for target in (self.before, self.revision("120000")):
            with self.assertRaisesRegex(ValueError, "disposition mismatch"):
                self.maintain(target=target)
        for stamp in ("DELETED", "deleted ", A):
            with self.assertRaisesRegex(ValueError, "disposition mismatch"):
                self.maintain(stamp=stamp)

    def test_unavailable_evidence_is_not_absence(self):
        for operation in ("ls-tree", "cat-file"):
            def missing(*args):
                if operation in args:
                    raise CalledProcessError(1, "git")
                return self.git(*args)

            with patch.object(native, "git", missing), self.assertRaises(CalledProcessError):
                self.maintain()


if __name__ == "__main__":
    unittest.main()
