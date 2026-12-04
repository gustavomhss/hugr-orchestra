"""Synthetic TailR15 C2/publication checks. No provider, native API, signer or Bun probe runs."""
import ast
import base64
import copy
import io
import json
import os
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import patch

import tail_r15 as entry
import tail_c2_r14 as c2
import tail_adapter_r15 as adapter

def dependencies():
    directory = Path(os.environ["R15_C2_SOURCE"]).resolve()
    raw = (directory / "source-manifest.json").read_bytes()
    assert entry.sha(raw) == entry.C2_MANIFEST
    manifest = json.loads(raw)
    files = {}
    for row in manifest["files"]:
        data = (directory / row["path"]).read_bytes()
        assert len(data) == row["bytes"] and entry.sha(data) == row["sha256"]
        files[row["path"]] = data
    qualifier = entry.load("qualification_r14", files["qualification_r14.py"], directory / "qualification_r14.py")
    support = entry.load("c2_supplement_r14", files["c2_supplement_r14.py"], directory / "c2_supplement_r14.py")
    gate = entry.load("candidate_gate_r14", files["candidate_gate_r14.py"], directory / "candidate_gate_r14.py")
    context = support.load_source(directory, entry.C2_MANIFEST)
    fixture = entry.load("synthetic_c2_gate_fixture", files["test_c2_supplement_r14.py"],
                         directory / "test_c2_supplement_r14.py")
    fixture.configure(context, None)
    return support, gate, context, fixture

SUPPORT, GATE, CONTEXT, FIXTURE = dependencies()
HISTORICAL = Path(os.environ["R15_HISTORICAL_TAIL_SOURCE"]).resolve()
HISTORICAL_MANIFEST_RAW = (HISTORICAL / "source-manifest.json").read_bytes()
assert entry.sha(HISTORICAL_MANIFEST_RAW) == entry.TAIL_MANIFEST
TAIL_FILES = {row["path"]: (HISTORICAL / row["path"]).read_bytes()
              for row in json.loads(HISTORICAL_MANIFEST_RAW)["files"]}
assert all(len(TAIL_FILES[row["path"]]) == row["bytes"] and entry.sha(TAIL_FILES[row["path"]]) == row["sha256"]
           for row in json.loads(HISTORICAL_MANIFEST_RAW)["files"])

class C2PublicationTests(unittest.TestCase):
    def setUp(self):
        self.held, self.held_raw, self.attestation, self.attestation_raw, self.receipt, self.qualification_raw = FIXTURE.synthetic_binding()
        self.current = copy.deepcopy(self.held)
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.directory = self.root / "evidence"
        self.directory.mkdir()
        (self.root / "operator").mkdir()
        self.output = self.root / "operator" / ("c2-supplement-candidate-r14-" + self.held["hold"]["data"]["challenge"])
        self.output.mkdir()
        self.patches = [
            patch.object(c2, "ROOT", self.root),
            patch.object(c2, "C2_QUALIFICATION_SHA256", SUPPORT.sha(self.qualification_raw)),
        ]
        for change in self.patches:
            change.start()
            self.addCleanup(change.stop)
        SUPPORT.save_new(self.directory / "held-candidate-observation.json", self.held_raw)
        SUPPORT.save_new(self.directory / "candidate-diagnostic-attestation.json", self.attestation_raw)
        SUPPORT.save_new(self.directory / "c2-source-qualification.json", self.qualification_raw)
        SUPPORT.save_new(self.output / "candidate-supplement-readback.json", SUPPORT.encoded(self.receipt))
        self.custody = {"helperSHA256": "43189047799fe57c744a6eeb5cdc0d43a535e0807128f5f71215d07fc7675c0f",
                        "parentPID": 123, "exclusiveDirectoryObserved": True}
        self.runtime = c2.CandidateC2(CONTEXT, SUPPORT, GATE, self.qualification_raw,
                                     lambda: copy.deepcopy(self.custody))
        self.namespace = {"evidence_dir": self.directory, "held_raw": self.held_raw,
                          "refresh": lambda: copy.deepcopy(self.current),
                          "attestation_readback": lambda: copy.deepcopy(self.attestation)}
        self.payload = b'{"synthetic":"signed C payload; no native artifact"}'
        self.digest = SUPPORT.sha(self.payload)
        self.envelope = SUPPORT.encoded({"receipt": base64.b64encode(self.payload).decode(),
                                         "signature": base64.b64encode(b"x" * 64).decode()})
        self.publication = {"installed": True, "payloadDigest": self.digest,
                            "envelopeSHA256": SUPPORT.sha(self.envelope), "envelopePath": "/synthetic/receipt.json"}

    def first(self):
        return self.runtime.gate("before-signing", self.namespace, self.digest)

    def final(self):
        return self.runtime.gate("before-publication", self.namespace, self.digest, self.envelope)

    def test_two_actual_predicates_replay_with_exact_retained_fresh_h3_assets(self):
        first = self.first()
        self.current["observation"] = {"syntheticLaterTimestamp": True}
        final = self.final()
        value = self.runtime.published(self.namespace, self.publication)
        self.assertNotEqual(first["currentHeldSHA256"], final["currentHeldSHA256"])
        self.assertEqual(first["gate"], final["gate"])
        self.assertEqual(c2.check_publication(value, self.publication, self.held_raw,
                         self.qualification_raw, SUPPORT, GATE), value)
        self.assertFalse(value["nativeAuthorityCreated"])
        self.assertFalse(value["c4Resolved"])
        self.assertEqual(len(value["evidence"]), 4)

    def test_production_qualification_pin_refuses_synthetic_api_evidence(self):
        with patch.object(c2, "C2_QUALIFICATION_SHA256",
                          "1d156d7b0ae4fcfd1e919320ccf1abaef88f6d9ba15f2c9e632641a2dd1f69e6"):
            with self.assertRaises(ValueError):
                c2.qualified(CONTEXT, SUPPORT, GATE, self.qualification_raw)

    def test_failed_oracle_blocks_before_a_signing_marker(self):
        self.receipt["outcome"] = "FAIL"
        (self.output / "candidate-supplement-readback.json").write_bytes(SUPPORT.encoded(self.receipt))
        with self.assertRaises(ValueError):
            self.first()
        self.assertFalse((self.directory / "candidate-c2-before-signing.json").exists())

    def test_missing_candidate_receipt_cannot_be_replaced_by_source_qualification(self):
        (self.output / "candidate-supplement-readback.json").unlink()
        with self.assertRaises((ValueError, FileNotFoundError)):
            self.first()

    def test_publication_gate_cannot_precede_the_signing_gate(self):
        with self.assertRaises(ValueError):
            self.final()
        self.assertFalse((self.directory / "candidate-c2-before-publication.json").exists())

    def test_changed_actual_task_prompt_after_signing_blocks_publication(self):
        self.first()
        self.current["taskCall"]["data"]["input"]["prompt"] += " changed"
        with self.assertRaises(ValueError):
            self.final()
        self.assertFalse((self.directory / "candidate-c2-before-publication.json").exists())

    def test_changed_attestation_after_signing_blocks_publication(self):
        self.first()
        self.attestation["commit"] = "a" * 40
        (self.directory / "candidate-diagnostic-attestation.json").write_bytes(SUPPORT.encoded(self.attestation))
        with self.assertRaises(ValueError):
            self.final()

    def test_changed_candidate_receipt_after_signing_blocks_publication(self):
        self.first()
        self.receipt["observation"]["oracle"]["cases"][0]["sameSentinel"] = False
        (self.output / "candidate-supplement-readback.json").write_bytes(SUPPORT.encoded(self.receipt))
        with self.assertRaises(ValueError):
            self.final()

    def test_changed_custody_parent_blocks_publication(self):
        self.first()
        self.custody["parentPID"] += 1
        with self.assertRaises(ValueError):
            self.final()

    def test_envelope_must_bind_the_exact_signing_payload(self):
        self.first()
        wrong = SUPPORT.encoded({"receipt": base64.b64encode(b"different").decode(),
                                 "signature": base64.b64encode(b"x" * 64).decode()})
        with self.assertRaises(ValueError):
            self.runtime.gate("before-publication", self.namespace, self.digest, wrong)

    def test_repeated_or_partially_retained_signing_attempt_is_refused(self):
        SUPPORT.save_new(self.directory / "candidate-c2-before-signing-held.json", b"existing partial attempt")
        with self.assertRaises(ValueError):
            self.first()
        self.assertFalse((self.directory / "candidate-c2-before-signing.json").exists())

    def test_offline_checker_rejects_a_current_h3_asset_swap(self):
        self.first()
        self.final()
        value = self.runtime.published(self.namespace, self.publication)
        changed = copy.deepcopy(self.current)
        changed["taskCall"]["data"]["input"]["prompt"] += " changed"
        value["evidence"]["beforePublicationHeld"] = c2.asset(SUPPORT.encoded(changed), SUPPORT)
        with self.assertRaises(ValueError):
            c2.check_publication(value, self.publication, self.held_raw, self.qualification_raw, SUPPORT, GATE)

    def test_offline_checker_rejects_missing_gate_or_another_envelope(self):
        self.first()
        self.final()
        value = self.runtime.published(self.namespace, self.publication)
        for change in ("missing-gate", "different-envelope", "wrong-custody-helper"):
            altered = copy.deepcopy(value)
            if change == "missing-gate":
                altered["gates"].pop()
            elif change == "different-envelope":
                altered["envelopeSHA256"] = "a" * 64
            else:
                for record in altered["gates"]:
                    record["custody"]["helperSHA256"] = "a" * 64
            with self.subTest(change=change), self.assertRaises(ValueError):
                c2.check_publication(altered, self.publication, self.held_raw, self.qualification_raw, SUPPORT, GATE)

    def test_changed_retained_h3_bytes_prevent_publication_completion_claim(self):
        first = self.first()
        self.final()
        Path(first["currentHeldFile"]["path"]).write_bytes(b"changed")
        with self.assertRaises(ValueError):
            self.runtime.published(self.namespace, self.publication)

class PublicationSeamTests(unittest.TestCase):
    def publisher(self, stop):
        source = c2.compose_candidate(TAIL_FILES["qualified/candidate_c_remote.py"].decode(), SUPPORT.sha)
        module = ast.parse(source)
        function = next(node for node in module.body if isinstance(node, ast.FunctionDef) and node.name == "publish")
        raw_payload = json.dumps({"synthetic": "C"}, ensure_ascii=False, separators=(",", ":")).encode()
        envelope = SUPPORT.encoded({"receipt": base64.b64encode(raw_payload).decode(),
                                    "signature": base64.b64encode(b"s" * 64).decode()})
        response = json.dumps({"kind": "sol-c-signed-envelope-v1", "envelope": base64.b64encode(envelope).decode()})
        stream = io.StringIO()
        saved, called = [], []
        def check(value, message):
            if not value:
                raise ValueError(message)
        def gate(stage, digest, envelope_raw=None):
            called.append(stage)
            if stage == stop:
                raise ValueError("synthetic gate refusal")
        namespace = {
            "json": json, "base64": base64, "Path": Path, "sys": types.SimpleNamespace(stdin=io.StringIO(response)),
            "assert_no_candidate": lambda: None, "candidate_receipt": lambda: ({"synthetic": "C"}, {}, {}, {}),
            "refresh": lambda: {"synthetic": "held"}, "digest": SUPPORT.sha, "_r14_c2_gate": gate,
            "identity": lambda: {}, "need": check, "regular": lambda path: b"synthetic-public-key",
            "subprocess": types.SimpleNamespace(PIPE=-1, run=lambda *args, **kwargs: types.SimpleNamespace(returncode=0)),
            "config": {"publicKeyPath": "/synthetic/key", "publicKeySHA256": SUPPORT.sha(b"synthetic-public-key"),
                       "hostRoot": "/synthetic/host", "receiptDirectory": "/synthetic/receipts"},
            "tree": "a" * 40, "artifact": {}, "evidence_dir": Path("/synthetic/evidence"),
            "save_new": lambda *args, **kwargs: saved.append((args, kwargs)),
            "capture_current": lambda *args: {"digest": SUPPORT.sha(raw_payload), "receipt": {"synthetic": "C"},
                                             "envelopePath": "/synthetic/envelope", "envelopeSHA256": SUPPORT.sha(envelope)},
            "observed_at": lambda: "synthetic-time",
        }
        exec(compile(ast.Module(body=[function], type_ignores=[]), "<qualified-publish-with-C2>", "exec"), namespace)
        return namespace["publish"], stream, saved, called

    def test_first_gate_refusal_never_emits_a_signing_request(self):
        publish, stream, saved, called = self.publisher("before-signing")
        with patch("sys.stdout", stream), self.assertRaises(ValueError):
            publish()
        self.assertEqual(stream.getvalue(), "")
        self.assertEqual(saved, [])
        self.assertEqual(called, ["before-signing"])

    def test_second_gate_refusal_keeps_the_authenticated_envelope_unpublished(self):
        publish, stream, saved, called = self.publisher("before-publication")
        with patch("sys.stdout", stream), self.assertRaises(ValueError):
            publish()
        self.assertEqual(json.loads(stream.getvalue())["kind"], "sol-c-signing-request-v1")
        self.assertEqual(saved, [])
        self.assertEqual(called, ["before-signing", "before-publication"])

    def test_both_gates_preserve_the_existing_payload_and_envelope_format(self):
        publish, stream, saved, called = self.publisher(None)
        with patch("sys.stdout", stream):
            result = publish()
        request = json.loads(stream.getvalue())
        self.assertEqual(set(json.loads(saved[0][0][1])), {"receipt", "signature"})
        self.assertEqual(result["payloadDigest"], request["payloadDigest"])
        self.assertEqual(called, ["before-signing", "before-publication"])
        self.assertEqual(len(saved), 2)

class RuntimePathTests(unittest.TestCase):
    def package(self, binary, renewal=None):
        digest = entry.sha(binary.read_bytes())
        current = {"nativeBinary": {"path": str(binary), "sha256": digest},
                   "process": {"pid": 123, "startTimeTicks": 10, "executableSHA256": digest,
                               "synthetic": "explicit current process fixture"}}
        calls = []
        def credential(campaign, env, *, require_valid, renewal=None):
            calls.append((require_valid, renewal))
            proof = {"gateSHA256": "a" * 64}
            if renewal is not None:
                proof["renewal"] = copy.deepcopy(renewal)
            return copy.deepcopy(current), proof
        state = {"credentialRenewal": renewal} if renewal is not None else {}
        actual_native_pin = json.loads((Path(__file__).resolve().parent / "source-manifest.json").read_bytes())["externalDependencies"]["nativeSourceManifestSHA256"]
        package = {"nativePin": actual_native_pin,
                   "nativeEnv": {"guard": types.SimpleNamespace(current_credential=credential)},
                   "handoffModule": types.SimpleNamespace(reconstruct=lambda *args:
                       {"campaign": {"synthetic": True}, "state": state})}
        return package, current, calls

    def test_qualified_serve_bun_is_selected_and_previous_path_restored(self):
        with tempfile.TemporaryDirectory() as directory:
            binary = Path(directory) / "bun"
            binary.write_bytes(b"synthetic executable")
            binary.chmod(0o700)
            package, current, calls = self.package(binary)
            previous = os.environ.get("PATH")
            with entry.runtime_path(package, {"synthetic": "authority"}, "code-admit") as process:
                self.assertEqual(Path(entry.shutil.which("bun")).resolve(), binary)
                self.assertEqual(process["process"], current["process"])
                self.assertEqual(process["nativeBinary"], current["nativeBinary"])
                self.assertTrue(process["existingProcessOnly"])
            self.assertEqual(calls, [(True, None), (False, None)])
            self.assertEqual(os.environ.get("PATH"), previous)

    def test_both_runtime_reads_use_renewal_from_reconstructed_authority(self):
        renewal = {"sourceManifestSHA256": "1" * 64,
                   "receiptSHA256": "2" * 64, "qualificationSHA256": "3" * 64}
        with tempfile.TemporaryDirectory() as directory:
            binary = Path(directory) / "bun"
            binary.write_bytes(b"synthetic executable")
            binary.chmod(0o700)
            package, _, calls = self.package(binary, renewal)
            authority = {"state": {"credentialRenewal": {"receiptSHA256": "4" * 64}}}
            with entry.runtime_path(package, authority, "continuation-admit") as process:
                self.assertEqual(set(process), {"process", "nativeBinary", "coldGateSHA256", "existingProcessOnly"})
            self.assertEqual(calls, [(True, renewal), (False, renewal)])

    def test_missing_qualified_bun_cannot_fall_back_to_another_binary(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            expected = root / "expected" / "bun"
            other = root / "other" / "bun"
            expected.parent.mkdir(); other.parent.mkdir()
            expected.write_bytes(b"not executable")
            other.write_bytes(b"synthetic executable"); other.chmod(0o700)
            package, _, calls = self.package(expected)
            previous = os.environ.get("PATH")
            with patch.dict(os.environ, {"PATH": str(other.parent)}):
                with self.assertRaises(ValueError):
                    with entry.runtime_path(package, {"synthetic": "authority"}, "c-attest"):
                        self.fail("a different binary was selected")
                self.assertEqual(os.environ["PATH"], str(other.parent))
            self.assertEqual(calls, [(False, None)])
            self.assertEqual(os.environ.get("PATH"), previous)

class OwnerReferenceTests(unittest.TestCase):
    def test_live_owner_reference_requires_one_physical_readonly_byte_exact_file(self):
        module_dir = Path(__file__).resolve().parent
        path = module_dir / "tail_owner_reference.py"
        pinned = entry.load("synthetic_owner_reference_reader", path.read_bytes(), path)
        base = entry.load("historical_tail_loader_for_owner_test", TAIL_FILES["tail_r13.py"],
                          HISTORICAL / "tail_r13.py")
        raw = b'{"r15Authority":{"synthetic":true}}\n'
        reference = pinned.descriptor(raw)
        package = {"base": base, "ownerReference": pinned}
        with tempfile.TemporaryDirectory() as name:
            directory = Path(name).resolve()
            owner = directory / (reference["sha256"] + ".json")
            owner.write_bytes(raw)
            owner.chmod(0o400)
            with patch.object(entry, "OWNER_REFERENCE_DIRECTORY", directory):
                resolve = entry.make_owner_resolver(package, live=True)
                self.assertEqual(resolve(reference), (raw, {"r15Authority": {"synthetic": True}}))
                owner.chmod(0o600)
                with self.assertRaisesRegex(ValueError, "readonly installed owner"):
                    entry.make_owner_resolver(package, live=True)(reference)
                owner.write_bytes(raw.replace(b"true", b"null"))
                owner.chmod(0o400)
                with self.assertRaisesRegex(ValueError, "owner bytes, length or SHA256 differ"):
                    entry.make_owner_resolver(package, live=True)(reference)
                owner.unlink()
                other = directory / "other.json"
                other.write_bytes(raw)
                other.chmod(0o400)
                owner.symlink_to(other)
                with self.assertRaisesRegex(ValueError, "physical readonly"):
                    entry.make_owner_resolver(package, live=True)(reference)

class CurrentPrivateFrameTests(unittest.TestCase):
    def test_larger_current_private_packet_keeps_historical_readers_unchanged(self):
        # A concrete current-owner payload may exceed the old 32MiB envelope.
        # This is public synthetic padding, never H3, credentials or native input.
        base = entry.load("historical_tail_loader_for_size_test", TAIL_FILES["tail_r13.py"],
                          HISTORICAL / "tail_r13.py")
        raw = b'{"syntheticPadding":"' + b"x" * (33 * 1024 * 1024) + b'"}'
        digest = entry.sha(raw)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "current-owner.private.json"
            path.write_bytes(raw)
            with self.assertRaises(ValueError):
                base.bound(path, digest)
            self.assertEqual(entry.private_bound(base, path, digest), raw)
        frame = json.dumps({"packetB64": base64.b64encode(raw).decode()}).encode() + b"\n"
        with self.assertRaises(ValueError):
            base.read_frame(io.BytesIO(frame), digest)
        value, token = entry.read_private_frame(base, TAIL_FILES, io.BytesIO(frame), digest)
        self.assertEqual(len(value["syntheticPadding"]), 33 * 1024 * 1024)
        self.assertIsNone(token)
        self.assertEqual(entry.PRIVATE_EVIDENCE_LIMIT, 128 * 1024 * 1024)
        self.assertEqual(entry.PRIVATE_FRAME_LIMIT, 192 * 1024 * 1024)
        with patch.object(entry, "PRIVATE_EVIDENCE_LIMIT", 32 * 1024 * 1024):
            with self.assertRaises(ValueError):
                entry.read_private_frame(base, TAIL_FILES, io.BytesIO(frame), digest)
        self.assertEqual(entry.sha(TAIL_FILES["tail_r13.py"]), entry.TAIL_ENTRY)
