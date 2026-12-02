#!/usr/bin/env python3
"""Narrow Linux-only map/prefix/host interface guards using declared fixtures.

No SSH, network, Git, SQLite, native process, signing material or product tests.
The module import defines pure documentary functions; live readback is not called.
"""
import copy
import hashlib
import io
import json
from pathlib import Path
import sys
import unittest

sys.dont_write_bytecode = True
if not sys.platform.startswith("linux"):
    raise SystemExit("These guard tests are restricted to isolated Linux")
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import runtime_delta_v10 as subject

fixture = json.loads((HERE / "declared-map-fixture-v10.json").read_bytes())
assert fixture["schema"] == "sol-v10-map-guard-declared-fixture" and fixture["nativeEvidence"] is False

def mapping():
    return copy.deepcopy(fixture["mapping"])

def mutate(path, value):
    result = mapping()
    target = result
    for part in path[:-1]:
        target = target[part]
    target[path[-1]] = value
    return result

def actual_identity(m):
    host = {"hostRun": m["executionHost"]["runID"], "hostJob": m["executionHost"]["jobID"], "hostAttempt": 1}
    return subject.identity({"runtime": copy.deepcopy(m["runtime"])}, host, m, "a" * 64)

def api_fixture(m):
    h = m["executionHost"]
    return {"observedAt": "2000-01-01T00:00:00Z", "runReceiptSHA256": "b" * 64, "jobReceiptSHA256": "c" * 64,
            "run": {"id": h["runID"], "run_attempt": 1, "head_sha": h["workflowSource"],
                    "path": ".github/workflows/sol-native-resume.yml", "head_branch": h["branch"],
                    "status": "in_progress", "conclusion": None,
                    "repository": {"full_name": "gustavomhss/hugr-orchestra"}},
            "job": {"id": h["jobID"], "run_id": h["runID"], "run_attempt": 1, "head_sha": h["workflowSource"],
                    "status": "in_progress", "conclusion": None, "labels": ["ubuntu-latest"]}}

class MapGuards(unittest.TestCase):
    def test_exact_new_shape_without_legacy_flat_fields(self):
        m = mapping()
        self.assertNotIn("eventPrefixes", m)
        self.assertNotIn("executionSource", m)
        self.assertNotIn("runtimeTree", m)
        self.assertIs(subject.checked_transport_map(m), m)
        expected = actual_identity(m)
        self.assertEqual(expected["hostSourceCommit"], m["executionHost"]["workflowSource"])
        self.assertEqual(expected["hostWorkflow"], ".github/workflows/sol-native-resume.yml")
        subject.checked_host_api(api_fixture(m), expected)

    def test_distinct_host_and_integer_coordinates(self):
        for field, value in (("runID", 0), ("runID", 46773168140), ("runID", True),
                             ("jobID", 143091863607), ("jobID", 0), ("attempt", 0),
                             ("workflowSource", "not-a-commit"), ("branch", "sol-tutubom-v9")):
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                subject.checked_transport_map(mutate(["executionHost", field], value))

    def test_requested_host_must_match_actual_map(self):
        m = mapping()
        host = {"hostRun": m["executionHost"]["runID"] + 1, "hostJob": m["executionHost"]["jobID"], "hostAttempt": 1}
        with self.assertRaises(ValueError):
            subject.identity({"runtime": m["runtime"]}, host, m, "a" * 64)

    def test_official_host_api_bindings_preserved(self):
        m = mapping()
        expected = actual_identity(m)
        for section, key, value in (
                ("run", "id", 1), ("job", "id", 2), ("job", "run_id", 3),
                ("run", "head_sha", "f" * 40), ("job", "head_sha", "f" * 40),
                ("run", "path", ".github/workflows/test-ci.yml"), ("run", "head_branch", "dev"),
                ("run", "status", "completed"), ("job", "conclusion", "success"),
                ("job", "labels", ["windows-latest"])):
            api = api_fixture(m); api[section][key] = value
            with self.subTest(section=section, key=key), self.assertRaises(ValueError):
                subject.checked_host_api(api, expected)

    def test_runtime_case_and_session_pins(self):
        for path, value in (
                (["runtime", "commit"], "0" * 40), (["runtime", "tree"], "0" * 40),
                (["runtimeRevision"], "0" * 40), (["case", "head"], "0" * 40),
                (["case", "tree"], "0" * 40), (["parentSessionID"], "ses_wrong"),
                (["projectID"], "0" * 40), (["sourceHost", "runID"], 1)):
            with self.subTest(path=path), self.assertRaises(ValueError):
                subject.checked_transport_map(mutate(path, value))

    def test_each_prefix_encoding_seal_and_raw_identity(self):
        for index in range(3):
            for field, value in (("encoding", "canonical-json-array-raw-event-data-lf"),
                                 ("sealHash", "0" * 64), ("rawEventsSHA256", "0" * 64),
                                 ("headRawDataSHA256", "0" * 64), ("headEventID", "evt_changed"),
                                 ("head", 1), ("eventCount", 1)):
                with self.subTest(index=index, field=field), self.assertRaises(ValueError):
                    subject.checked_transport_map(mutate(["boundary", "sessions", index, field], value))
        m = mapping(); m["boundary"]["sessions"].pop()
        with self.assertRaises(ValueError): subject.checked_transport_map(m)

    def test_current_case_is_captured_failure_and_not_a_claim_of_current_clean_state(self):
        for field in ("indexSHA256", "statusSHA256", "refsSHA256"):
            with self.subTest(field=field), self.assertRaises(ValueError):
                subject.checked_transport_map(mutate(["currentCase", field], "0" * 64))
        with self.assertRaises(ValueError):
            subject.checked_transport_map(mutate(["currentCase", "overlays", 0, "blob"], "0" * 40))
        with self.assertRaises(ValueError):
            subject.checked_transport_map(mutate(["candidate", "diagnosticStatus"], "PASS"))
        with self.assertRaises(ValueError):
            subject.checked_transport_map(mutate(["candidate", "attestationSHA256"], "0" * 64))

    def test_exact_current_configuration(self):
        for path, value in ((["configuration", "sha256"], "0" * 64),
                            (["configuration", "judge", "model"], "other"),
                            (["configuration", "judge", "credentialID"], "cred_other"),
                            (["configuration", "judge", "providerID"], "openai"),
                            (["configuration", "judge", "votes"], 2),
                            (["configuration", "judge", "variant"], "high"),
                            (["configuration", "paths", 0], "/tmp/wrong")):
            with self.subTest(path=path), self.assertRaises(ValueError):
                subject.checked_transport_map(mutate(path, value))

    def test_both_arms_and_exact_custody(self):
        for path, value in ((["arms", 0, "stateFileAbsent"], False),
                            (["arms", 1, "position"], "done"),
                            (["cohort", "manifestSHA256"], "0" * 64),
                            (["cohort", "cipherSHA256"], "0" * 64),
                            (["cohort", "cipherBytes"], 1)):
            with self.subTest(path=path), self.assertRaises(ValueError):
                subject.checked_transport_map(mutate(path, value))

    def test_owner_periodic_source_has_no_artifact_identity(self):
        subject.checked_transport_map(mapping())
        for field, value in (("sourceKind", "unverified"), ("artifactID", 123),
                             ("artifactDigest", "a" * 64), ("ownerCustodyReadbackSHA256", "b" * 64),
                             ("privateCustodySHA256", "b" * 64), ("zipBytes", 0)):
            with self.subTest(field=field), self.assertRaises(ValueError):
                subject.checked_transport_map(mutate(["pairedCheckpoint", field], value))

    def test_final_source_requires_real_shaped_artifact_fields(self):
        m = mapping()
        m["pairedCheckpoint"].update(sourceKind="final-artifact", artifactID=900000000003, artifactDigest="e" * 64)
        m["pairedCheckpoint"].pop("ownerCustodyReadbackSHA256")
        subject.checked_transport_map(m)
        for field, value in (("artifactID", None), ("artifactID", True), ("artifactID", 0),
                             ("artifactDigest", None), ("artifactDigest", "bad")):
            changed = copy.deepcopy(m); changed["pairedCheckpoint"][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                subject.checked_transport_map(changed)

    def test_native_outcomes_cannot_be_created_by_transport(self):
        for field in ("nativeInputsCreated", "nativeVerdictCreated", "qualificationComplete"):
            with self.subTest(field=field), self.assertRaises(ValueError):
                subject.checked_transport_map(mutate([field], True))

    def test_original_map_is_separate_and_byte_exact(self):
        raw = (HERE / "historical-transport-map-v9.json").read_bytes()
        original = subject.checked_historical_map_raw(raw)
        self.assertEqual(original["eventPrefixes"][0]["head"], 6754)
        self.assertEqual(len(original["failedArm"]["files"]), 16)
        self.assertEqual(original["executionHost"]["runID"], 46773168140)
        with self.assertRaises(ValueError): subject.checked_transport_map(original)
        with self.assertRaises(ValueError): subject.checked_historical_map_raw(raw + b" ")

class RawPrefixGuards(unittest.TestCase):
    def rows_and_expected(self):
        rows = [
            ("evt_a", 0, "example.start.1", '{ "label": "ação", "line": "a\\nb" }', "1" * 64),
            ("evt_b", 1, "example.done.2", '{"x":1, "y":2}', "2" * 64),
            ("evt_c", 2, "example.stop.1", '{"finish":"stop"}', "3" * 64)]
        raw = b"".join((json.dumps(list(r[:4]), ensure_ascii=False, separators=(",", ":")) + "\n").encode() for r in rows)
        expected = {"encoding": "canonical-json-array-id-seq-type-raw-data-lf", "head": 2,
                    "eventCount": 3, "headEventID": "evt_c", "sealHash": "3" * 64,
                    "headRawDataSHA256": hashlib.sha256(rows[-1][3].encode()).hexdigest(),
                    "rawEventsSHA256": hashlib.sha256(raw).hexdigest()}
        return rows, expected

    def test_known_raw_encoding(self):
        rows, expected = self.rows_and_expected()
        self.assertTrue(subject.checked_native_prefix_rows(rows, expected, 2))
        parsed_payload = b"".join((json.dumps([r[0], r[1], r[2], json.loads(r[3])],
                                   ensure_ascii=False, separators=(",", ":")) + "\n").encode() for r in rows)
        self.assertNotEqual(hashlib.sha256(parsed_payload).hexdigest(), expected["rawEventsSHA256"])

    def test_semantically_equal_raw_payload_mutation_refused(self):
        rows, expected = self.rows_and_expected()
        rows[1] = (*rows[1][:3], '{"x":1,"y":2}', rows[1][4])
        with self.assertRaises(ValueError): subject.checked_native_prefix_rows(rows, expected, 2)

    def test_seal_id_count_order_and_omission_refused(self):
        rows, expected = self.rows_and_expected()
        mutants = []
        changed = rows[:]; changed[-1] = (*changed[-1][:4], "f" * 64); mutants.append(changed)
        changed = rows[:]; changed[-1] = ("evt_other", *changed[-1][1:]); mutants.append(changed)
        mutants.extend([rows[:-1], [rows[1], rows[0], rows[2]], [rows[0], rows[0], rows[2]]])
        for index, changed in enumerate(mutants):
            with self.subTest(index=index), self.assertRaises(ValueError):
                subject.checked_native_prefix_rows(changed, expected, 2)

    def test_parent_may_advance_but_failed_child_is_frozen(self):
        rows, expected = self.rows_and_expected()
        rows.append(("evt_new", 3, "new.event.1", "{}", "4" * 64))
        self.assertTrue(subject.checked_native_prefix_rows(rows, expected))
        with self.assertRaises(ValueError): subject.checked_native_prefix_rows(rows, expected, 2)
        expected["encoding"] = "canonical-json-array-raw-event-data-lf"
        with self.assertRaises(ValueError): subject.checked_native_prefix_rows(rows, expected)

if __name__ == "__main__":
    suite = unittest.defaultTestLoader.loadTestsFromModule(sys.modules[__name__])
    output = io.StringIO()
    result = unittest.TextTestRunner(stream=output, verbosity=2).run(suite)
    print(output.getvalue(), end="")
    print(json.dumps({"schema": "sol-v10-map-isolated-linux-guard-results",
                      "platform": sys.platform, "declaredFixturesOnly": True, "nativeQualification": False,
                      "testsRun": result.testsRun, "failures": len(result.failures), "errors": len(result.errors),
                      "sourceSHA256": hashlib.sha256((HERE / "runtime_delta_v10.py").read_bytes()).hexdigest(),
                      "productTestsRun": False, "nativeEventsCreated": False, "networkUsed": False}))
    raise SystemExit(0 if result.wasSuccessful() else 1)
