"""Exercise incremental planning and the boundary between preparation and admission."""
import os
import json
from copy import deepcopy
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


class ReviewedS5Transport(unittest.TestCase):
    """Real literal Git history, synthetic transport with the frozen six bindings."""
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        env = patch.dict(os.environ, {k: v for k, v in os.environ.items() if not k.startswith("GIT_")},
                         clear=True)
        env.start()
        self.addCleanup(env.stop)
        git = native.git
        self.git = lambda *args: git("-C", temp.name, *args)
        self.git("init", "--quiet", "--object-format=sha1")
        self.counter = 0
        mirror = ".github/workflows/omni-mirror.yml"
        self.stable = self.blob(b"current retained source")
        self.recipe = self.blob(b"existing private recipe")
        old = {"stable": ("100644", self.stable), "recipe": ("100644", self.recipe)}
        for path in sorted(native.S5_RETIRED_PATHS):
            old[path] = ("100755" if path.endswith(".sh") else "100644",
                         self.blob(("historical " + path).encode()))
        self.old = old
        source = self.revision(old)
        before = dict(old)
        before[mirror] = ("100644", self.blob(b"later last regular source"))
        parent = self.revision(before, source)
        successors = {path: ("100755" if path.endswith(".sh") else "100644", self.blob(path.encode()))
                      for path in sorted(native.S5_REPLACEMENT)}
        current = {"stable": old["stable"], "recipe": old["recipe"], **successors}
        deleted = self.revision(current, parent)
        reviewed = self.revision(current, deleted)

        def source_ref(path):
            return dict(path=path, commit=source, git_blob_sha=old[path][1],
                        sha256=native.digest(self.git("cat-file", "blob", old[path][1])))

        def regular(path, entries):
            mode, oid = entries[path]
            return dict(mode=mode, git_blob_sha=oid, sha256=native.digest(self.git("cat-file", "blob", oid)))

        review = dict(schema="orchestra.genesis.transport-retirement/v1", archive_sha256=native.OPERATOR,
                      prior_candidate_id=native.S5_PRIOR, lane="S5", scope=native.S5_SCOPE,
                      source_revision=source, observed_head=source, review_target=reviewed,
                      deletion_commit=deleted, deletion_parent=parent,
                      retirements=[dict(artifact_key=key, source_ref=source_ref(path), input_key="file:" + path,
                                        last_regular=regular(path, before))
                                   for key, paths in native.S5_RETIRED.items() for path in sorted(paths)],
                      replacement_context=[dict(path=path, commit=reviewed, **regular(path, current))
                                           for path in sorted(native.S5_REPLACEMENT)])
        raw_review = (json.dumps(review, sort_keys=True) + "\n").encode()
        review_path = native.ROOT + native.S5_REVIEW
        current[review_path] = ("100644", self.blob(raw_review))
        target = self.revision(current, reviewed)

        for ctrl in (patch.object(native, "git", self.git),
                     patch.object(delta.guard, "git", self.git),
                     patch.object(delta, "ACTIVE", source),
                     patch.object(native, "BASE", source),
                     patch.object(native, "CAPTURE", source),
                     patch.object(native, "S5_OLD_SOURCE", source),
                     patch.object(native, "S5_REVIEW_TARGET", reviewed),
                     patch.object(native, "S5_DELETION", deleted),
                     patch.object(native, "S5_DELETION_PARENT", parent),
                     patch.object(native, "S5_REVIEW_SHA", native.digest(raw_review))):
            ctrl.start()
            self.addCleanup(ctrl.stop)

        # Keep the real count, artifact and recipe/input identities in the
        # fixture; all nonretired entries preserve their entire original shape.
        keys = [*native.S5_RETIRED, *("unaffected-" + str(i) for i in range(79))]
        artifacts, entries, observed = [], [], {}
        for ordinal, key in enumerate(keys):
            paths = ["stable", *sorted(native.S5_RETIRED.get(key, ()))]
            refs = [source_ref(path) for path in paths]
            inputs = ["file:" + path for path in paths] + ["file:recipe"]
            art = dict(key=key, scope=native.S5_SCOPE, title=key, body=dict(path=str(ordinal) + ".md",
                       sha256=native.digest(b"retained fixture body")), source_refs=refs, input_keys=inputs,
                       recipe_ref={"payload_path": "recipe"}, evidence=["original evidence"], navigation=["original nav"])
            body = self.root / native.PREFIX / "S5" / art["body"]["path"]
            body.parent.mkdir(parents=True, exist_ok=True)
            body.write_bytes(b"retained fixture body")
            artifacts.append(art)
            entry_inputs = []
            for item in inputs:
                path = item[5:]
                stamp = regular(path, old)
                version = "observed-" + stamp["sha256"]
                entry_inputs.append(dict(key=item, version=version))
                observed[item] = dict(key=item, version=version, sha256=stamp["sha256"])
            entries.append(dict(key=key, inputs=entry_inputs))
        self.pack = dict(scope=native.S5_SCOPE, source_revision=source, artifacts=artifacts)
        self.prior = dict(scope=native.S5_SCOPE, source_revision=source, observed_head=source,
                          entries=entries, observations=list(observed.values()))
        self.review = review
        self.current = current
        self.files = {path: mode + ":" + oid for path, (mode, oid) in current.items()}
        self.keys = {"S5:" + key for key in native.S5_RETIRED}
        sources = {**dict.fromkeys(native.S5_RETIRED_PATHS, "deleted"),
                   **{path: self.files[path] for path in [*sorted(native.S5_REPLACEMENT), review_path]}}
        self.rows = [dict(sources=sources, documents=sorted(self.keys), note="Historical retired-source review.")]
        self.report = dict(target=target, outstanding=dict(direct=sorted(self.keys),
                           sources=list(sources), notes=list(sources), bodies=[]))

    def blob(self, data):
        self.counter += 1
        temp = self.root / ("fixture-blob-" + str(self.counter))
        temp.write_bytes(data)
        return self.git("hash-object", "-w", str(temp)).decode().strip()

    def revision(self, entries, parent=None):
        self.git("read-tree", "--empty")
        for path, (mode, oid) in entries.items():
            self.git("update-index", "--add", "--cacheinfo", mode, oid, path)
        tree = self.git("write-tree").decode().strip()
        parents = ["-p", parent] if parent else []
        return self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
                        "-c", "commit.gpgSign=false", "commit-tree", tree, *parents,
                        "-m", "retirement fixture").decode().strip()

    def apply(self, **overrides):
        args = dict(review=self.review, archive_sha=native.OPERATOR, previous_id=native.S5_PRIOR,
                    prior=self.prior, pack=self.pack, files=self.files, report=self.report, rows=self.rows)
        args.update(overrides)
        native.reviewed_s5_retirement(**args)

    def reject(self, message, **overrides):
        pack = overrides.get("pack", self.pack)
        before = deepcopy(pack)
        prior = overrides.get("prior", self.prior)
        old_prior = deepcopy(prior)
        with self.assertRaisesRegex(ValueError, message):
            self.apply(**overrides)
        self.assertEqual(pack, before, "retirement failed after a partial mutation")
        self.assertEqual(prior, old_prior)

    def test_reviewed_pairs_only_with_real_git_and_pinned_document(self):
        before, prior = deepcopy(self.pack), deepcopy(self.prior)
        native.apply_reviewed_transport("S5", native.OPERATOR, native.S5_PRIOR, self.prior,
                                        self.pack, self.files, self.report, self.rows)
        self.assertEqual(self.prior, prior)
        for old, new in zip(before["artifacts"], self.pack["artifacts"], strict=True):
            paths = native.S5_RETIRED.get(old["key"])
            if not paths:
                self.assertEqual(new, old)
                continue
            expected = deepcopy(old)
            expected["source_refs"] = [ref for ref in old["source_refs"] if ref["path"] not in paths]
            expected["input_keys"] = [tag for tag in old["input_keys"] if tag not in {"file:" + path for path in paths}]
            notes = new["evidence"][1:]
            self.assertEqual(len(notes), len(paths))
            self.assertEqual(new["evidence"][0], old["evidence"][0])
            for path in paths:
                note = next(text for text in notes if path in text)
                self.assertIn(native.S5_DELETION, note)
                self.assertIn(native.S5_PRIOR, note)
                self.assertIn("not successor replay equivalence or approval", note)
            expected["evidence"] = new["evidence"]
            self.assertEqual(new, expected)

        # Existing maintenance refreshes the current replacement context; the
        # exception never adds these new bindings or materializes retired bytes.
        art = next(item for item in self.pack["artifacts"] if item["key"] == "platform200:a-02")
        native.maintain(art, "S5", self.root, self.files, self.report, {}, self.rows)
        refs = {ref["path"]: ref for ref in art["source_refs"]}
        for path in native.S5_REPLACEMENT | {native.ROOT + native.S5_REVIEW}:
            self.assertEqual(refs[path]["commit"], self.report["target"])
            self.assertEqual(refs[path]["git_blob_sha"], self.current[path][1])
        self.assertFalse(set(refs).intersection(native.S5_RETIRED_PATHS))
        self.assertFalse(any((self.root / path).exists() for path in native.S5_RETIRED_PATHS))

    def test_absent_review_keeps_existing_behavior_and_other_archive_refuses(self):
        before = deepcopy(self.pack)
        files = dict(self.files)
        files.pop(native.ROOT + native.S5_REVIEW)
        native.apply_reviewed_transport("S5", native.OPERATOR, native.S5_PRIOR, self.prior,
                                        self.pack, files, self.report, self.rows)
        self.assertEqual(self.pack, before)
        native.apply_reviewed_transport("S4", native.OPERATOR, native.S5_PRIOR, self.prior,
                                        self.pack, self.files, self.report, self.rows)
        self.assertEqual(self.pack, before)
        with self.assertRaisesRegex(ValueError, "archive not reviewed"):
            native.apply_reviewed_transport("S5", native.INSTALLED, native.S5_PRIOR, self.prior,
                                            self.pack, self.files, self.report, self.rows)
        self.assertEqual(self.pack, before)
        art = next(item for item in self.pack["artifacts"] if item["key"] == "platform200:a-02")
        with self.assertRaisesRegex(ValueError, "requires transport review"):
            native.maintain(art, "S5", self.root, self.files, self.report, {}, self.rows)

    def test_wrong_prior_and_unknown_review_fields_refuse(self):
        self.reject("prior transport identity", previous_id="0" * 64)
        self.reject("prior transport identity", archive_sha=native.INSTALLED)
        self.reject("prior transport identity", prior=dict(self.prior, scope="foreign"))
        self.reject("review shape", review=dict(self.review, grant=True))
        for field in ("deletion_parent", "deletion_commit", "review_target", "prior_candidate_id"):
            self.reject("review identity", review=dict(self.review, **{field: "0" * 40}))
        with patch.object(native, "S5_REVIEW_SHA", "0" * 64):
            before = deepcopy(self.pack)
            with self.assertRaisesRegex(ValueError, "source map drift"):
                native.apply_reviewed_transport("S5", native.OPERATOR, native.S5_PRIOR, self.prior,
                                                self.pack, self.files, self.report, self.rows)
            self.assertEqual(self.pack, before)

    def test_missing_duplicate_extra_and_half_bindings_refuse(self):
        review = deepcopy(self.review)
        review["retirements"].pop()
        self.reject("reviewed pair coverage", review=review)
        review = deepcopy(self.review)
        review["retirements"][-1] = review["retirements"][0]
        self.reject("pair identity", review=review)
        review = deepcopy(self.review)
        review["retirements"][-1]["artifact_key"] = "unaffected-0"
        self.reject("pair identity", review=review)
        for field in ("source_refs", "input_keys"):
            pack = deepcopy(self.pack)
            art = pack["artifacts"][0]
            art[field].pop(1)
            self.reject("missing or duplicate captured pair", pack=pack)
            pack = deepcopy(self.pack)
            art = pack["artifacts"][0]
            art[field].append(art[field][1])
            self.reject("missing or duplicate captured pair", pack=pack)
        pack, prior = deepcopy(self.pack), deepcopy(self.prior)
        unrelated, entry = pack["artifacts"][-1], prior["entries"][-1]
        ref = pack["artifacts"][0]["source_refs"][1]
        tag = "file:" + ref["path"]
        unrelated["source_refs"].append(ref)
        unrelated["input_keys"].append(tag)
        entry["inputs"].append(next(item for item in prior["entries"][0]["inputs"] if item["key"] == tag))
        self.reject("captured pair coverage", pack=pack, prior=prior)

    def test_historical_and_last_regular_digest_proofs_refuse_without_partial_mutation(self):
        review = deepcopy(self.review)
        review["retirements"][-1]["source_ref"]["sha256"] = "0" * 64
        self.reject("captured source identity", review=review)
        # Even a forged matching archived ref/observation cannot invent a Git proof.
        pack, prior = deepcopy(self.pack), deepcopy(self.prior)
        bad = review["retirements"][-1]
        key, ref = bad["artifact_key"], bad["source_ref"]
        art = next(item for item in pack["artifacts"] if item["key"] == key)
        for item in art["source_refs"]:
            if item["path"] == ref["path"]:
                item["sha256"] = ref["sha256"]
        for item in prior["observations"]:
            if item["key"] == bad["input_key"]:
                item["sha256"] = ref["sha256"]
        # Choose the first occurrence so the review doesn't fail an earlier
        # identical binding against the deliberately falsified observation.
        review["retirements"].insert(0, review["retirements"].pop())
        self.reject("historical source proof", pack=pack, prior=prior, review=review)
        review = deepcopy(self.review)
        review["retirements"][-1]["last_regular"]["sha256"] = "0" * 64
        self.reject("last regular proof", review=review)
        prior = deepcopy(self.prior)
        prior["observations"][1]["version"] = "wrong"
        self.reject("prior observation identity", prior=prior)

    def test_reintroduced_target_and_changed_replacement_require_exact_current_disposition(self):
        retired = next(iter(native.S5_RETIRED["platform200:a-02"]))
        reintroduced = {**self.current, retired: self.old[retired]}
        report = dict(self.report, target=self.revision(reintroduced, self.report["target"]))
        files = {path: mode + ":" + oid for path, (mode, oid) in reintroduced.items()}
        self.reject("source is not absent", files=files, report=report)
        replacement = sorted(native.S5_REPLACEMENT)[0]
        changed = {**self.current, replacement: ("100644", self.blob(b"new successor unreviewed"))}
        report = dict(self.report, target=self.revision(changed, self.report["target"]))
        files = {path: mode + ":" + oid for path, (mode, oid) in changed.items()}
        self.reject("current disposition mismatch", files=files, report=report)
        review = deepcopy(self.review)
        review["replacement_context"][-1]["sha256"] = "0" * 64
        self.reject("replacement proof", review=review)
        rows = deepcopy(self.rows)
        rows[0]["documents"].pop()
        self.reject("current disposition mismatch", rows=rows)

    def test_git_failure_is_not_a_deletion_proof(self):
        before = deepcopy(self.pack)
        def denied(*args):
            if "ls-tree" in args:
                raise CalledProcessError(1, "git")
            return self.git(*args)
        with patch.object(native, "git", denied), self.assertRaises(CalledProcessError):
            self.apply()
        self.assertEqual(self.pack, before)


if __name__ == "__main__":
    unittest.main()
