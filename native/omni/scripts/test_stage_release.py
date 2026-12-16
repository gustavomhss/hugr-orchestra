"""Exercise release custody with synthetic records and in-memory approvals only."""

from importlib.util import module_from_spec, spec_from_file_location
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from zipfile import ZipFile

spec = spec_from_file_location("publisher", Path(__file__).with_name("stage-release.py"))
publisher = module_from_spec(spec)
spec.loader.exec_module(publisher)


class PublisherTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.path = self.root / "lock.json"
        self.record = {
            "status": "locked", "version": "0.2.0", "candidate_source": "a" * 40,
            "source_repository": "gustavomhss/hugr-fabric",
            "packages": [
                {"name": name, "filename": name.removeprefix("@").replace("/", "-") + "-0.2.0.tgz",
                 "origin": {"kind": "retained_unchanged"}}
                for name in (*publisher.NATIVE, publisher.MAIN)
            ],
        }
        env = patch.dict(os.environ, {"RELEASE_VERSION": "0.2.0"}, clear=True)
        env.start()
        self.addCleanup(env.stop)

    def read(self):
        self.path.write_text(json.dumps(self.record))
        return publisher.load_lock(self.path)

    def test_new_lock_only(self):
        self.assertEqual(self.read()[0], self.record)
        for key, value in (("source_repository", "gustavomhss/hugr-orchestra"),
                           ("candidate_source", "main"), ("version", "0.1.0"), ("status", "draft")):
            with self.subTest(key=key), patch.dict(self.record, {key: value}), self.assertRaises(SystemExit):
                self.read()
        with patch.dict(os.environ, RELEASE_VERSION="0.1.0"), self.assertRaises(SystemExit):
            publisher.load_lock(Path("docs/evidence/releases/0.1.0/scoped-release-lock.json"))
        with patch.dict(self.record["packages"][0]["origin"], kind="reconstructed_exact_bytes"):
            with self.assertRaises(SystemExit):
                self.read()
        self.record["packages"].pop()
        with self.assertRaises(SystemExit):
            self.read()

    @patch.object(publisher.subprocess, "run")
    @patch.object(publisher.subprocess, "check_output")
    @patch.object(publisher, "urlopen")
    def test_approval(self, request, git, ancestry):
        record, digest = self.read()
        binding = {"content_lock_sha256": digest, "fabric_commit": "b" * 40, "fabric_tree": "c" * 40}
        os.environ.update(GITHUB_REPOSITORY=record["source_repository"], GITHUB_REF="refs/heads/main",
                          GH_TOKEN="fixture", APPROVED_RELEASE_LOCK_SHA256=digest,
                          RELEASE_SOURCE_BINDING=json.dumps(binding))
        response = request.return_value.__enter__.return_value
        response.geturl.return_value = "https://api.github.com/repos/gustavomhss/hugr-fabric/environments/npm-release"
        response.read.return_value = json.dumps({"can_admins_bypass": False, "protection_rules": [
            {"type": "required_reviewers", "reviewers": [1]}]})
        git.side_effect = ["b" * 40, "c" * 40, "b" * 40, "d" * 40]
        publisher.authorize(record, digest)
        ancestry.assert_called_once_with(["git", "merge-base", "--is-ancestor", "a" * 40, "b" * 40], check=True)
        with self.assertRaises(SystemExit):
            publisher.authorize(record, digest)
        with self.assertRaises(SystemExit):
            publisher.authorize(record, "changed")
        with patch.dict(os.environ, GITHUB_REF="refs/heads/dev"), self.assertRaises(SystemExit):
            publisher.authorize(record, digest)

    @patch.object(publisher.subprocess, "run")
    @patch.object(publisher.subprocess, "check_output")
    def test_artifact_identity(self, metadata, download):
        data = {"expired": False, "workflow_run": {"head_sha": "a" * 40}}
        metadata.return_value = json.dumps(data)
        with self.assertRaises(SystemExit):
            publisher.artifact_member(self.root, 7, "", "member", "e" * 40)
        download.assert_not_called()
        with ZipFile(self.root / "fixture.zip", "w") as archive:
            archive.writestr("member", b"test")
        blob = (self.root / "fixture.zip").read_bytes()
        download.side_effect = lambda args, stdout, check: stdout.write(blob)
        self.assertEqual(publisher.artifact_member(self.root, 7, publisher.digest(blob), "member", "a" * 40), b"test")
        with self.assertRaises(SystemExit):
            publisher.artifact_member(self.root, 7, "wrong", "member", "a" * 40)
