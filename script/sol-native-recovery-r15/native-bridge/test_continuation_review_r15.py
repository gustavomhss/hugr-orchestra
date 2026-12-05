"""Focused checks for reviewer-readable continuation staging."""
import base64
import hashlib
import os
from pathlib import Path
import stat
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import continuation_review_r15 as review


def asset(raw):
    return {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
            "dataB64": base64.b64encode(raw).decode()}


class Window:
    @staticmethod
    def unpack(value):
        raw = base64.b64decode(value["dataB64"], validate=True)
        if len(raw) != value["bytes"] or hashlib.sha256(raw).hexdigest() != value["sha256"]:
            raise ValueError("asset differs")
        return raw

    @staticmethod
    def check_state(state, env):
        if set(state["continuationWindow"]) != {"schema", "authorization", "credentialReceipt", "watcherReceipt"}:
            raise ValueError("window state differs")
        for key in ("authorization", "credentialReceipt", "watcherReceipt"):
            Window.unpack(state["continuationWindow"][key])


class Reviewer:
    def __init__(self, destination):
        self.destination = destination

    def registered_permissions(self):
        return self.destination, ["allow"]

    @staticmethod
    def effect(rules, action, resource):
        return "allow" if rules == ["allow"] and action in ("read", "external_directory") else "ask"

    def destination_fd(self, destination):
        return os.open(destination, os.O_RDONLY | os.O_DIRECTORY)

    @staticmethod
    def observe(fd, name, expected):
        try:
            file_fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=fd)
        except FileNotFoundError:
            return None
        with os.fdopen(file_fd, "rb") as stream:
            info = os.fstat(stream.fileno())
            raw = stream.read()
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1
                or stat.S_IMODE(info.st_mode) != 0o400 or hashlib.sha256(raw).hexdigest() != expected):
            raise ValueError("unsafe staged file")
        return {"bytes": len(raw), "sha256": expected, "mode": "0400", "regular": True}

    def install(self, fd, name, raw):
        existing = self.observe(fd, name, hashlib.sha256(raw).hexdigest())
        if existing is not None:
            return existing
        file_fd = os.open(name, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o400, dir_fd=fd)
        with os.fdopen(file_fd, "wb") as stream:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        return self.observe(fd, name, hashlib.sha256(raw).hexdigest())


class Guard:
    @staticmethod
    def regular(path, *, mode):
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or stat.S_IMODE(info.st_mode) != mode or info.st_nlink != 1:
            raise ValueError("unsafe staged file")
        return path.read_bytes()


class ContinuationReviewTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.destination = Path(self.directory.name) / "tool-output"
        self.destination.mkdir()
        self.payloads = {
            review.SOURCE_FILES[0]: b"qualified-window-source",
            review.SOURCE_FILES[1]: b"qualified-credential-source",
            review.SOURCE_FILES[2]: b"qualified-refresh-source",
        }
        self.state = {"continuationWindow": {
            "schema": "sol-continuation-window-state-r15",
            "authorization": asset(b"owner authorization"),
            "credentialReceipt": asset(b"credential readback"),
            "watcherReceipt": asset(b"watcher stage"),
        }}
        self.env = {"continuationWindow": Window, "files": self.payloads,
                    "nativeModules": {"c6_evidence_v5": Reviewer(self.destination)}, "guard": Guard}

    def tearDown(self):
        self.directory.cleanup()

    def test_preview_returns_deterministic_paths_and_hashes_without_writing(self):
        with patch.object(review, "DESTINATION", self.destination):
            result = review.stage(self.state, self.env)
        self.assertEqual(len(result["files"]), 6)
        self.assertEqual(list(self.destination.iterdir()), [])
        self.assertIn("Continuation window evidence for Standard review:\n", result["text"])
        continuation = self.state["continuationWindow"]
        prefix = "sol-continuation-r15-" + hashlib.sha256(review.encoded(continuation)).hexdigest()[:12] + "-"
        expected = dict(self.payloads)
        expected.update({
            "owner-authorization.json": b"owner authorization",
            "credential-receipt.json": b"credential readback",
            "watcher-stage.json": b"watcher stage",
        })
        self.assertEqual(result["files"], [
            {"path": str(self.destination / (prefix + name)), "bytes": len(raw),
             "sha256": hashlib.sha256(raw).hexdigest()}
            for name, raw in expected.items()
        ])
        self.assertTrue(all(row["path"] in result["text"] for row in result["files"]))

    def test_create_and_verify_immutable_files_then_reject_tamper(self):
        with patch.object(review, "DESTINATION", self.destination):
            staged = review.stage(self.state, self.env, create=True)
            self.assertEqual(review.verify(self.state, self.env), staged)
            path = Path(staged["files"][0]["path"])
            path.chmod(0o600)
            path.write_bytes(b"tampered")
            with self.assertRaises(ValueError):
                review.verify(self.state, self.env)

    def test_rejects_changed_window_asset_before_staging(self):
        bad = {"continuationWindow": dict(self.state["continuationWindow"],
            credentialReceipt=asset(b"different credential receipt"))}

        def reject_changed(state, env):
            if state["continuationWindow"]["credentialReceipt"] != self.state["continuationWindow"]["credentialReceipt"]:
                raise ValueError("continuation state changed")

        env = dict(self.env, continuationWindow=SimpleNamespace(check_state=reject_changed, unpack=Window.unpack))
        with patch.object(review, "DESTINATION", self.destination), self.assertRaises(ValueError):
            review.stage(bad, env, create=True)
        self.assertEqual(list(self.destination.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
