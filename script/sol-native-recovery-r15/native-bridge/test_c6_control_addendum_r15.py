"""Tests for the bounded, reversible C6 publication-ID adapter."""
import copy
from pathlib import Path
import unittest

import c6_control_addendum_r15 as M


FIXTURE = Path(__file__).parents[2] / "sol-v11-transport-materializer-r13" / "qualified"
FILENAMES = set(M.SOURCE_PINS)
NEW_DOCUMENT_ID = "5f9a2c3e-1b7d-4a8c-9e0f-123456789abc"
NEW_VERSION_ID = "7a1c3e5f-2b8d-4c9e-a0f1-23456789abcd"


def original_files():
    return {name: (FIXTURE / name).read_bytes() for name in M.SOURCE_PINS}


def checked_proof():
    publication = {
        "documentID": NEW_DOCUMENT_ID,
        "activeVersionID": NEW_VERSION_ID,
        "projectID": "6d2de99a197af9c167f4291bc31321b4dd341c0c",
        "immutableVersionBodyChecksum": "1" * 64,
        "livePublicationChecksum": "2" * 64,
    }
    return {
        "documentID": NEW_DOCUMENT_ID,
        "publishedVersionID": NEW_VERSION_ID,
        "publication": publication,
        "planRevisionID": "evt_maestro_plan_revision_" + "3" * 64,
        "contextRecordID": "evt_context_" + "4" * 64,
        "revisionHash": "5" * 64,
        "contextHash": "6" * 64,
        "sourceManifestSHA256": "7" * 64,
        "proofSHA256": "8" * 64,
        "authoredSprintSHA256": "3" * 64,
        "materialization": {
            "schemaIdentifier": "RelaySprint.Sprint",
            "digest": "4" * 64,
            "byteLength": 25389,
        },
    }


class C6ControlAddendumTests(unittest.TestCase):
    def setUp(self):
        self.original = original_files()
        self.proof = checked_proof()

    def build(self, sources=None, proof=None, runtime_head=None):
        return M.build_c6_adapter(
            M.RUNTIME_HEAD if runtime_head is None else runtime_head,
            copy.deepcopy(self.original if sources is None else sources),
            copy.deepcopy(self.proof if proof is None else proof),
        )

    def test_builds_four_exact_pinned_files_with_new_checked_publication_ids(self):
        before = copy.deepcopy(self.original)
        adapter = self.build()

        self.assertEqual(self.original, before)
        self.assertEqual(set(adapter["files"]), FILENAMES)
        self.assertEqual(adapter["metadata"]["runtimeHead"], M.RUNTIME_HEAD)
        self.assertEqual(adapter["metadata"]["originalPins"], M.SOURCE_PINS)
        self.assertEqual(adapter["metadata"]["publication"], self.proof)
        self.assertTrue(adapter["metadata"]["sourceOnly"])
        self.assertFalse(adapter["metadata"]["nativeAuthorityCreated"])
        for name, data in adapter["files"].items():
            self.assertEqual(M._sha(data), adapter["sha256"][name])

        for name in ("verify-sol-materialization.ts", "verify-sol-workflow-catalog.ts",
                     "verify-sol-materialization-case.sh"):
            self.assertIn(NEW_DOCUMENT_ID.encode(), adapter["files"][name])
            self.assertIn(NEW_VERSION_ID.encode(), adapter["files"][name])
            self.assertNotIn(M.OLD_DOCUMENT_ID.encode(), adapter["files"][name])
            self.assertNotIn(M.OLD_VERSION_ID.encode(), adapter["files"][name])
        materialization = adapter["files"]["verify-sol-materialization.ts"]
        for old, new in (
            (M.OLD_LIVE_CHECKSUM, self.proof["publication"]["livePublicationChecksum"]),
            (M.OLD_VERSION_CHECKSUM, self.proof["publication"]["immutableVersionBodyChecksum"]),
            (M.OLD_AUTHORED_SPRINT, self.proof["authoredSprintSHA256"]),
            (M.OLD_MATERIALIZATION, self.proof["materialization"]["digest"]),
        ):
            self.assertIn(new.encode(), materialization)
            self.assertNotIn(old.encode(), materialization)
        self.assertIn(b"byteLength: 25389,", materialization)
        self.assertNotIn(f"byteLength: {M.OLD_BYTE_LENGTH},".encode(), materialization)
        self.assertEqual(adapter["files"]["verify-sol-materialization-artifact.py"],
                         self.original["verify-sol-materialization-artifact.py"])

    def test_reversal_restores_all_original_bytes_including_case_driver_assertions(self):
        adapter = self.build()

        self.assertEqual(M.reverse_c6_adapter(adapter), self.original)
        self.assertEqual(adapter["metadata"]["reversible"], True)
        self.assertEqual(adapter["metadata"]["idReplacementCounts"], {
            "verify-sol-materialization-case.sh": {"documentID": 1, "publishedVersionID": 1},
            "verify-sol-materialization.ts": {"documentID": 1, "publishedVersionID": 1},
            "verify-sol-workflow-catalog.ts": {"documentID": 1, "publishedVersionID": 1},
            "verify-sol-materialization-artifact.py": {"documentID": 0, "publishedVersionID": 0},
        })

    def test_derived_case_driver_checks_runtime_and_fixture_pins_before_original_assertions(self):
        adapter = self.build()
        driver = adapter["files"]["verify-sol-materialization-case.sh"]
        seam = driver[driver.index(b"script=$(realpath"):driver.index(b"script_sha256=")]

        self.assertIn(b'${ORCHESTRA_SOL_C6_RUNTIME:?', seam)
        self.assertIn(M.RUNTIME_HEAD.encode(), seam)
        self.assertIn(b"original_pins=", seam)
        self.assertIn(b"adapter_pins=", seam)
        self.assertIn(b"verify-sol-materialization.ts", seam)
        self.assertIn(b"verify-sol-workflow-catalog.ts", seam)
        self.assertIn(b"verify-sol-materialization-artifact.py", seam)
        self.assertIn(b"C6 source pin or derived fixture hash mismatch", seam)
        self.assertIn(b"require_stale_refusal stale-head", driver)
        self.assertIn(b"The exact current manifest must pass", driver)

    def test_rejects_changed_runtime_head_or_any_original_fixture_bytes(self):
        with self.assertRaisesRegex(ValueError, "runtime HEAD"):
            self.build(runtime_head="0" * 40)

        for name in sorted(FILENAMES):
            with self.subTest(changed_source=name):
                changed = copy.deepcopy(self.original)
                changed[name] += b"\nmutation"
                with self.assertRaisesRegex(ValueError, "source pin mismatch"):
                    self.build(sources=changed)

    def test_rejects_mismatched_publication_ids_or_old_original_ids(self):
        changed = checked_proof()
        changed["publication"]["documentID"] = M.OLD_DOCUMENT_ID
        with self.assertRaisesRegex(ValueError, "publication object and IDs differ"):
            self.build(proof=changed)

        changed = checked_proof()
        changed["publishedVersionID"] = M.OLD_VERSION_ID
        changed["publication"]["activeVersionID"] = M.OLD_VERSION_ID
        with self.assertRaisesRegex(ValueError, "must differ from the retained original"):
            self.build(proof=changed)

        changed = checked_proof()
        changed["publication"]["livePublicationChecksum"] = M.OLD_LIVE_CHECKSUM
        with self.assertRaisesRegex(ValueError, "must be independently reversible"):
            self.build(proof=changed)

    def test_rejects_missing_or_malformed_check_proof_binding(self):
        for key in ("proofSHA256", "sourceManifestSHA256", "revisionHash", "contextHash",
                    "authoredSprintSHA256", "materialization"):
            with self.subTest(missing=key):
                changed = checked_proof()
                changed.pop(key)
                with self.assertRaises(ValueError):
                    self.build(proof=changed)

        changed = checked_proof()
        changed["proofSHA256"] = "not-a-digest"
        with self.assertRaises(ValueError):
            self.build(proof=changed)

    def test_rejects_tampered_derived_files_or_adapter_metadata_on_reverse(self):
        adapter = self.build()
        changed = copy.deepcopy(adapter)
        changed["files"]["verify-sol-materialization.ts"] += b"\nmutation"
        with self.assertRaisesRegex(ValueError, "derived fixture bytes changed"):
            M.reverse_c6_adapter(changed)

        changed = copy.deepcopy(adapter)
        changed["metadata"]["runtimeHead"] = "0" * 40
        with self.assertRaisesRegex(ValueError, "C6 adapter receipt is not reversible"):
            M.reverse_c6_adapter(changed)

        changed = copy.deepcopy(adapter)
        changed["metadata"]["publication"]["planRevisionID"] = "evt_maestro_plan_revision_" + "9" * 64
        with self.assertRaisesRegex(ValueError, "adapter receipt digest differs"):
            M.reverse_c6_adapter(changed)

    def test_rejects_unexpected_file_set_and_mutated_original_ids(self):
        changed = copy.deepcopy(self.original)
        changed["extra.py"] = b"untrusted"
        with self.assertRaisesRegex(ValueError, "exact four pinned"):
            self.build(sources=changed)

        changed = copy.deepcopy(self.original)
        changed["verify-sol-materialization.ts"] += M.OLD_DOCUMENT_ID.encode()
        with self.assertRaisesRegex(ValueError, "source pin mismatch"):
            self.build(sources=changed)


if __name__ == "__main__":
    unittest.main()
