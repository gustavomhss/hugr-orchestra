"""Synthetic qualification of the exact R5 reconciliation and public C6 environment.

No native input, database, actual process, signer, provider or key file is used.
The public acquired PLAN_ID/CONTEXT_ID literals appear only inside clearly
synthetic in-memory event windows; these fixtures are never admission artifacts.
"""
import contextlib
import copy
import json
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest import mock

import round_contract_r14 as c
import plan_reconciliation_r14 as reconciliation
import c6_launch_env_r14 as launch
import qualified_qualification_r13 as qualifier
import round_prepare_r14 as preparation
import round_runtime_r14 as runtime

HERE = Path(__file__).resolve().parent
FAILED_RAW = b"SYNTHETIC RETAINED FAILURE: Complete native plan input differs\n"
HOST = {"runID": 990001, "jobID": 990002, "attempt": 1,
        "workflowSource": "a" * 40, "branch": "sol-v10-transport"}


def pair_fixture():
    table = "SYNTHETIC NON-NATIVE HISTORICAL TABLE; ".ljust(5001, "x") + " --- |" + "y" * (7224 - 5007)
    value = {
        "admissionMessageID": "msg_synthetic_original", "methodVersion": c.METHOD,
        "goal": {"value": "Synthetic retained goal", "source": "upstream"},
        "acceptance": [{"value": "Synthetic retained acceptance", "source": "upstream"}],
        "scope": [{"value": "Synthetic unchanged scope", "source": "orientation"}],
        "constraints": [{"value": "Synthetic constraint " + str(i), "source": "maestro"} for i in range(15)],
        "reviewRequirement": {"value": "Synthetic independent review", "source": "stakeholder"},
        "assumptions": [], "risks": [], "units": ["synthetic-unit-" + str(i) for i in range(14)],
        "upstream": {"parentMessageID": "msg_synthetic_parent", "parentCallID": "call_synthetic_parent",
            "authorSessionID": "ses_synthetic_author", "authorMessageID": "msg_synthetic_author",
            "logicalTaskID": "tsk_synthetic_upstream"},
        "workflow": {"documentID": "894f3fb3-d039-4286-95b0-bc612a133ea1",
            "parameters": {"synthetic-parameter-" + str(i): "value-" + str(i) for i in range(6)},
            "writePaths": ["packages/tui/src/util/error.ts", "packages/tui/test/util/error.test.ts"]},
    }
    value["constraints"][10] = {"source": "stakeholder", "value": table}
    actual = copy.deepcopy(value)
    actual["constraints"][10]["value"] = table[:5001] + table[5007:]
    return value, actual


def event(identity, sequence, kind, data):
    return {"id": identity, "seq": sequence, "type": kind, "data": data}


def plan_fixture():
    expected, actual = pair_fixture()
    request = c.encoded({"syntheticRequestOnly": expected})
    prepared = {"schema": "sol-native-c2-round-prepared-r14", "phase": "plan",
        "sourceManifestSHA256": reconciliation.PLAN_SOURCE_MANIFEST, "executionHost": dict(HOST),
        "expectedSequence": c.BASELINE, "input": expected, "request": c.asset(request)}
    prefix = {"throughSequence": c.BASELINE, "eventCount": c.BASELINE + 1,
        "lastEventID": "evt_synthetic_original_stop", "lastSealHash": "b" * 64, "rawEventsSHA256": "c" * 64}
    marker = {"schema": "sol-native-c2-round-attempt-r14", "phase": "plan", "state": "attempted",
        "sourceManifestSHA256": reconciliation.PLAN_SOURCE_MANIFEST, "executionHost": dict(HOST),
        "preparationSHA256": c.sha(c.encoded(prepared)), "requestSHA256": prepared["request"]["sha256"],
        "inputSHA256": c.sha(c.encoded(expected)), "beforeSequence": c.BASELINE,
        "automaticRetryAllowed": False, "baselinePrefix": prefix}
    events = [event("evt_synthetic_progress_" + str(i), i, "session.next.step.progress.1", {})
              for i in range(c.BASELINE + 1, 7643)]
    def place(value):
        events[value["seq"] - c.BASELINE - 1] = value
    place(event("evt_synthetic_catalog_call", 7600, "session.next.tool.called.1",
        {"tool": "maestro_workflows", "callID": "call_synthetic_catalog",
         "input": {"workflow": expected["workflow"]["documentID"]}}))
    place(event("evt_synthetic_catalog_success", 7601, "session.next.tool.success.1",
        {"callID": "call_synthetic_catalog"}))
    place(event("evt_synthetic_plan_call", 7619, "session.next.tool.called.1",
        {"tool": c.TOOLS["plan"], "callID": "call_synthetic_plan", "input": actual}))
    plan = {key: copy.deepcopy(actual[key]) for key in
        ("admissionMessageID", "methodVersion", "goal", "acceptance", "scope", "constraints",
         "reviewRequirement", "assumptions", "risks")}
    plan.update(id=reconciliation.PLAN_ID, sessionID=c.SID,
        revisionHash=reconciliation.PLAN_ID.removeprefix("evt_maestro_plan_revision_"),
        grounding={"units": expected["units"]},
        upstreamAttribution=dict(expected["upstream"], schema="maestro-upstream-attribution-v1",
            projectID=c.PROJECT, memberID="archie", profile="upstream", parentSessionID=c.SID),
        workflowBinding={"publication": {"projectID": c.PROJECT,
            "documentID": expected["workflow"]["documentID"],
            "activeVersionID": "ccb17349-52dd-41a1-ab0b-a87e673b80c4"},
            "parameters": expected["workflow"]["parameters"], "writePaths": expected["workflow"]["writePaths"]})
    place(event(reconciliation.PLAN_ID, 7620, "maestro.plan_revision.recorded.3", plan))
    place(event(reconciliation.CONTEXT_ID, 7633, "maestro.context.recorded.2", {
        "id": reconciliation.CONTEXT_ID, "sessionID": c.SID, "projectID": c.PROJECT,
        "planRevisionID": reconciliation.PLAN_ID, "planRevisionHash": plan["revisionHash"],
        "status": "CURRENT", "mode": "GROUNDED", "headSHA": c.HEAD, "directory": c.CASE,
        "contextHash": "d" * 64}))
    place(event("evt_synthetic_terminal", 7642, "session.next.step.ended.2", {"finish": "stop"}))
    observed = {"schema": "sol-native-c2-round-observation-r14", "phase": "plan",
        "executionHost": dict(HOST), "sourceManifestSHA256": reconciliation.PLAN_SOURCE_MANIFEST,
        "preparationSHA256": c.sha(c.encoded(prepared)), "parentHead": 7642,
        "events": events, "active": {}, "pendingInputs": 0,
        "attemptSHA256": c.sha(c.encoded(marker)), "requestSHA256": prepared["request"]["sha256"],
        "nativeInputSubmitted": False, "executionAuthorityCreated": False, "guard": {"baselinePrefix": copy.deepcopy(prefix)}}
    return prepared, observed, marker, expected, actual


@contextlib.contextmanager
def pins(expected, actual, prepared=None, observed=None, marker=None, failed_raw=FAILED_RAW):
    """Override only raw SHA256 pins for these explicitly synthetic fixtures."""
    values = {
        "EXPECTED_INPUT_SHA256": c.sha(c.encoded(expected)),
        "ACTUAL_INPUT_SHA256": c.sha(c.encoded(actual)),
        "EXPECTED_CONSTRAINT_SHA256": c.sha(expected["constraints"][10]["value"].encode()),
        "ACTUAL_CONSTRAINT_SHA256": c.sha(actual["constraints"][10]["value"].encode()),
        "FAILED_OBSERVER_SHA256": c.sha(failed_raw),
    }
    if prepared is not None:
        values.update(PLAN_PREPARATION_SHA256=c.sha(c.encoded(prepared)),
                      PLAN_REQUEST_SHA256=prepared["request"]["sha256"])
    if observed is not None:
        values["PLAN_OBSERVATION_SHA256"] = c.sha(c.encoded(observed))
    if marker is not None:
        values["PLAN_MARKER_SHA256"] = c.sha(c.encoded(marker))
    with contextlib.ExitStack() as stack:
        for name, value in values.items():
            stack.enter_context(mock.patch.object(reconciliation, name, value))
        yield


def original_qualification(manifest_raw):
    manifest = json.loads(manifest_raw)
    run_id, job_id, commit = 881001, 881002, "a" * 40
    workflow = ".github/workflows/sol-native-c2-round-r14-r4.yml"
    run = {"id": run_id, "run_attempt": 1, "head_sha": commit, "status": "completed",
        "conclusion": "success", "path": workflow, "head_branch": "sol-v11-operators",
        "repository": {"full_name": "gustavomhss/hugr-orchestra"}}
    jobs = {"jobs": [{"id": job_id, "run_id": run_id, "run_attempt": 1, "head_sha": commit,
        "name": "qualify", "status": "completed", "conclusion": "success", "labels": ["ubuntu-24.04"]}]}
    roster = {"schema": "sol-r13-source-roster", "sourceManifestSHA256": reconciliation.PLAN_SOURCE_MANIFEST,
        "status": "PASS", "files": manifest["files"]}
    metadata = {"schema": "sol-github-qualification-context-r13", "runID": run_id, "attempt": 1,
        "headSHA": commit, "workflow": workflow, "jobID": job_id}
    results = {"schema": "sol-r13-unittest-results", "expectedTests": 75, "discoveredTests": 75,
        "testsRun": 75, "successful": True,
        **{key: [] for key in ("failures", "errors", "skipped", "expectedFailures", "unexpectedSuccesses")}}
    values = {"run": run, "jobs": jobs, "roster": roster, "runMetadata": metadata, "results": results}
    raws = {key: c.encoded(value) for key, value in values.items()}
    raws["log"] = b"Ran 75 tests in 0.01s\n\nOK\n"
    return {"jobID": job_id, "evidence": {key: c.asset(raw) for key, raw in raws.items()}}


class PlanReconciliationTests(unittest.TestCase):
    def test_exact_six_byte_pair_is_separate_and_leaves_both_inputs_intact(self):
        expected, actual = pair_fixture()
        before = c.encoded(expected), c.encoded(actual)
        with pins(expected, actual):
            proof = reconciliation.validate_pair(expected, actual)
        self.assertEqual(before, (c.encoded(expected), c.encoded(actual)))
        self.assertEqual(proof["expectedRange"], [5001, 5007])
        self.assertEqual(proof["actualRange"], [5001, 5001])
        self.assertEqual(proof["deletedASCII"], " --- |")
        for key in ("nativeInputsEqual", "nativeRecordsRewritten", "oldObserverReclassified",
                    "newPlanAdmissionPermitted"):
            self.assertFalse(proof[key])

    def test_production_raw_pins_refuse_the_synthetic_pair(self):
        expected, actual = pair_fixture()
        with self.assertRaisesRegex(ValueError, "pins differ"):
            reconciliation.validate_pair(expected, actual)

    def test_extra_whitespace_or_another_deletion_offset_is_not_a_normalization(self):
        for variant in ("outside-whitespace", "different-offset"):
            expected, actual = pair_fixture()
            if variant == "outside-whitespace":
                actual["constraints"][10]["value"] = actual["constraints"][10]["value"][:-1] + " "
            else:
                table = "x" * 5002 + " --- |" + "y" * (7224 - 5008)
                expected["constraints"][10]["value"] = table
                actual["constraints"][10]["value"] = table[:5002] + table[5008:]
            with self.subTest(variant=variant), pins(expected, actual), self.assertRaises(ValueError):
                reconciliation.validate_pair(expected, actual)

    def test_another_field_constraint_or_constraint_metadata_is_refused(self):
        for variant in ("goal", "other-constraint", "source", "extra-key", "roster"):
            expected, actual = pair_fixture()
            if variant == "goal":
                actual["goal"]["value"] += " changed"
            elif variant == "other-constraint":
                actual["constraints"][9]["value"] += " changed"
            elif variant == "source":
                actual["constraints"][10]["source"] = "maestro"
            elif variant == "extra-key":
                actual["constraints"][10]["extra"] = True
            else:
                actual["constraints"].append({"source": "maestro", "value": "changed"})
            with self.subTest(variant=variant), pins(expected, actual), self.assertRaises(ValueError):
                reconciliation.validate_pair(expected, actual)

    def test_real_binding_returns_original_ids_without_rewriting_actual_plan_constraints(self):
        prepared, observed, marker, expected, actual = plan_fixture()
        before = c.encoded(prepared), c.encoded(observed), c.encoded(marker)
        with pins(expected, actual, prepared, observed, marker):
            bindings = reconciliation.bind_plan(prepared, observed)
        self.assertEqual(bindings["planRevisionID"], reconciliation.PLAN_ID)
        self.assertEqual(bindings["contextRecordID"], reconciliation.CONTEXT_ID)
        self.assertEqual(bindings["nativePlanSequence"], 7620)
        self.assertEqual(bindings["nativeContextSequence"], 7633)
        self.assertEqual(bindings["observedPlanTurnHead"], 7642)
        self.assertEqual(before, (c.encoded(prepared), c.encoded(observed), c.encoded(marker)))
        plan = next(row for row in observed["events"] if row["id"] == reconciliation.PLAN_ID)
        self.assertEqual(plan["data"]["constraints"], actual["constraints"])
        self.assertNotEqual(plan["data"]["constraints"], prepared["input"]["constraints"])

    def test_original_preparation_and_observation_cannot_be_reattributed_to_r5(self):
        for target in ("preparation", "observation"):
            prepared, observed, marker, expected, actual = plan_fixture()
            (prepared if target == "preparation" else observed)["sourceManifestSHA256"] = "f" * 64
            observed["preparationSHA256"] = c.sha(c.encoded(prepared))
            with self.subTest(target=target), pins(expected, actual, prepared, observed, marker), self.assertRaises(ValueError):
                reconciliation.bind_plan(prepared, observed)

    def test_old_refused_observer_cannot_be_reclassified_as_bound_or_submitted(self):
        for key, value in (("phaseBindings", {"synthetic": True}), ("nativeInputSubmitted", True),
                           ("executionAuthorityCreated", True)):
            prepared, observed, marker, expected, actual = plan_fixture()
            observed[key] = value
            with self.subTest(key=key), pins(expected, actual, prepared, observed, marker), self.assertRaises(ValueError):
                reconciliation.bind_plan(prepared, observed)

    def test_another_native_identity_or_fixed_sequence_is_refused(self):
        for variant in ("plan-id", "context-id", "plan-sequence"):
            prepared, observed, marker, expected, actual = plan_fixture()
            plan = next(row for row in observed["events"] if row["id"] == reconciliation.PLAN_ID)
            context = next(row for row in observed["events"] if row["id"] == reconciliation.CONTEXT_ID)
            if variant == "plan-id":
                plan["id"] = plan["data"]["id"] = "evt_maestro_plan_revision_" + "e" * 64
                plan["data"]["revisionHash"] = "e" * 64
                context["data"].update(planRevisionID=plan["id"], planRevisionHash="e" * 64)
            elif variant == "context-id":
                context["id"] = context["data"]["id"] = "evt_maestro_context_" + "e" * 64
            else:
                other = observed["events"][7621 - c.BASELINE - 1]
                plan["seq"], other["seq"] = other["seq"], plan["seq"]
                observed["events"].sort(key=lambda row: row["seq"])
            with self.subTest(variant=variant), pins(expected, actual, prepared, observed, marker), self.assertRaises(ValueError):
                reconciliation.bind_plan(prepared, observed)

    def test_expected_table_cannot_replace_the_actually_recorded_table(self):
        prepared, observed, marker, expected, actual = plan_fixture()
        plan = next(row for row in observed["events"] if row["id"] == reconciliation.PLAN_ID)
        plan["data"]["constraints"] = copy.deepcopy(expected["constraints"])
        with pins(expected, actual, prepared, observed, marker), self.assertRaisesRegex(ValueError, "constraints"):
            reconciliation.bind_plan(prepared, observed)

    def test_recorded_scope_workflow_and_upstream_remain_exact(self):
        for variant in ("scope", "workflow", "upstream"):
            prepared, observed, marker, expected, actual = plan_fixture()
            plan = next(row for row in observed["events"] if row["id"] == reconciliation.PLAN_ID)
            if variant == "scope":
                plan["data"]["scope"] = []
            elif variant == "workflow":
                plan["data"]["workflowBinding"]["writePaths"] = ["unrelated/path"]
            else:
                plan["data"]["upstreamAttribution"]["logicalTaskID"] = "tsk_other"
            with self.subTest(variant=variant), pins(expected, actual, prepared, observed, marker), self.assertRaises(ValueError):
                reconciliation.bind_plan(prepared, observed)

    def test_complete_idle_window_and_absent_execution_authority_are_still_required(self):
        for variant in ("missing", "duplicate-id", "active", "pending", "not-terminal", "task-call"):
            prepared, observed, marker, expected, actual = plan_fixture()
            if variant == "missing":
                observed["events"].pop(0)
            elif variant == "duplicate-id":
                observed["events"][0]["id"] = observed["events"][1]["id"]
            elif variant == "active":
                observed["active"] = {"synthetic": True}
            elif variant == "pending":
                observed["pendingInputs"] = 1
            elif variant == "not-terminal":
                observed["events"][-1]["data"]["finish"] = "continue"
            else:
                observed["events"][0].update(type="session.next.tool.called.1", data={"tool": "task"})
            with self.subTest(variant=variant), pins(expected, actual, prepared, observed, marker), self.assertRaises(ValueError):
                reconciliation.bind_plan(prepared, observed)

    def bundle(self):
        prepared, observed, marker, expected, actual = plan_fixture()
        manifest_raw = (HERE / "historical-r4/source-manifest.json").read_bytes()
        value = {"schema": "sol-native-plan-reconciliation-bundle-r14",
            **{name: c.asset(c.encoded(item)) for name, item in (
                ("preparation", prepared), ("observation", observed), ("attempt", marker),
                ("expectedInput", expected), ("actualInput", actual))},
            "failedObserver": c.asset(FAILED_RAW), "qualification": original_qualification(manifest_raw)}
        original_checker = SimpleNamespace(validate_preparation=mock.Mock(return_value=prepared))
        return value, prepared, observed, marker, expected, actual, manifest_raw, original_checker

    def test_bundle_retains_original_r4_qualification_and_distinct_refused_observer(self):
        bundle, prepared, observed, marker, expected, actual, manifest, checker = self.bundle()
        with pins(expected, actual, prepared, observed, marker):
            value = reconciliation.validate_bundle(bundle, {}, qualifier, checker, manifest)
        checker.validate_preparation.assert_called_once_with(prepared, reconciliation.PLAN_SOURCE_MANIFEST, {}, qualifier)
        self.assertEqual(value["originalPlanSourceManifestSHA256"], reconciliation.PLAN_SOURCE_MANIFEST)
        self.assertEqual(value["actualUnboundObservationSHA256"], c.sha(c.encoded(observed)))
        self.assertEqual(value["originalPlanQualification"]["testsRun"], 75)
        self.assertEqual(value["originalR4ObserverOutcome"], "refused-complete-native-plan-input-differs")
        self.assertTrue(value["reconciliationIsSeparateQualifiedOperation"])
        self.assertFalse(value["originalPlanResubmitted"])
        self.assertEqual(value["failedObserverSHA256"], c.sha(FAILED_RAW))

    def test_bundle_marker_and_raw_assets_cannot_be_swapped_even_with_a_new_asset_digest(self):
        for variant in ("marker-origin", "marker-prefix", "actual-input", "failed-observer"):
            bundle, prepared, observed, marker, expected, actual, manifest, checker = self.bundle()
            if variant.startswith("marker"):
                if variant == "marker-origin":
                    marker["sourceManifestSHA256"] = "f" * 64
                else:
                    marker["baselinePrefix"]["rawEventsSHA256"] = "e" * 64
                bundle["attempt"] = c.asset(c.encoded(marker))
                observed["attemptSHA256"] = c.sha(c.encoded(marker))
                bundle["observation"] = c.asset(c.encoded(observed))
            elif variant == "actual-input":
                bundle["actualInput"] = c.asset(c.encoded(expected))
            else:
                bundle["failedObserver"] = c.asset(b"SYNTHETIC success cannot replace refusal")
            failed_raw = c.unpack(bundle["failedObserver"])
            with self.subTest(variant=variant), pins(expected, actual, prepared, observed, marker, failed_raw), self.assertRaises(ValueError):
                reconciliation.validate_bundle(bundle, {}, qualifier, checker, manifest)

    def test_original_source_qualification_must_be_linux_success_for_all_75_tests(self):
        for variant in ("source", "test-count", "linux"):
            bundle, prepared, observed, marker, expected, actual, manifest, checker = self.bundle()
            key = {"source": "run", "test-count": "results", "linux": "jobs"}[variant]
            value = json.loads(c.unpack(bundle["qualification"]["evidence"][key]))
            if variant == "source":
                value["head_sha"] = "f" * 40
            elif variant == "test-count":
                value["testsRun"] = 74
            else:
                value["jobs"][0]["labels"] = ["windows-2025"]
            bundle["qualification"]["evidence"][key] = c.asset(c.encoded(value))
            with self.subTest(variant=variant), pins(expected, actual, prepared, observed, marker), self.assertRaises(ValueError):
                reconciliation.validate_bundle(bundle, {}, qualifier, checker, manifest)


class SyntheticPublicProcess:
    """Real temporary files and symlinks, never a running process or executable."""
    def __init__(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.proc_root = self.root / "synthetic-proc"
        self.proc = self.proc_root / "321"
        self.proc.mkdir(parents=True)
        (self.root / "runtime").mkdir()
        (self.root / "operator").mkdir()
        self.bin = self.root / "bin"; self.bin.mkdir()
        self.bun = self.bin / "bun"; self.bun.write_bytes(b"synthetic Bun bytes; never executed")
        self.strace = self.bin / "strace"; self.strace.write_bytes(b"synthetic tracer bytes; never executed")
        self.addon = self.root / "synthetic-addon.node"; self.addon.write_bytes(b"synthetic Omni addon")
        self.supervisor = self.root / "synthetic-supervisor"; self.supervisor.write_bytes(b"synthetic Omni supervisor")
        for path in (self.bun, self.strace, self.supervisor):
            path.chmod(0o700)
        (self.root / "orchestra.pid").write_text("321\n")
        (self.root / "operator/actions-job-id").write_text(str(HOST["jobID"]) + "\n")
        (self.proc / "cwd").symlink_to(self.root / "runtime", target_is_directory=True)
        (self.proc / "exe").symlink_to(self.bun)
        fields = ["0"] * 22; fields[19] = "777"
        (self.proc / "stat").write_text("321 (synthetic Serve) " + " ".join(fields))
        self.arguments = [str(self.bun), "apps/cli/src/index.ts", "serve", "--hostname", "127.0.0.1", "--port", "1456"]
        (self.proc / "cmdline").write_bytes(b"\0".join(value.encode() for value in self.arguments) + b"\0")
        self.selected = {"HOME": str(self.root), "PATH": str(self.bin),
            "ORCHESTRA_DB": str(self.root / "orchestra.sqlite"), "ORCHESTRA_INHERIT_CREDENTIALS": "0",
            "ORCHESTRA_CREDENTIAL_KEY_FILE": str(self.root / "KEY-MUST-NOT-BE-READ"),
            "GITHUB_RUN_ID": str(HOST["runID"]), "GITHUB_RUN_ATTEMPT": str(HOST["attempt"])}
        self.extra = {"HUGR_OMNI_ADDON": str(self.addon), "HUGR_OMNI_SUPERVISOR": str(self.supervisor),
                      "GITHUB_ACTIONS": "true", "RUNNER_OS": "Linux"}
        self.write_environment()
        self.expected = {"pid": 321, "startTimeTicks": "777", "executableSHA256": launch.sha(self.bun.read_bytes()),
            "commandSHA256": launch.sha(launch.canonical(self.arguments)),
            "selectedEnvironmentSHA256": launch.sha(launch.canonical(self.selected))}
        self.stack = contextlib.ExitStack()
        self.stack.enter_context(mock.patch.object(launch, "ROOT", self.root))
        def path(value):
            return self.proc_root if str(value) == "/proc" else Path(value)
        self.stack.enter_context(mock.patch.object(launch, "Path", side_effect=path))

    def write_environment(self):
        values = {**self.selected, **self.extra, "UNRELATED_SECRET": "synthetic-not-exported"}
        (self.proc / "environ").write_bytes(b"\0".join((key + "=" + value).encode() for key, value in values.items()) + b"\0")

    def close(self):
        self.stack.close()
        self.temporary.cleanup()


class PublicC6EnvironmentTests(unittest.TestCase):
    def setUp(self):
        self.f = SyntheticPublicProcess()
        self.addCleanup(self.f.close)

    def test_capture_returns_only_proven_public_environment_without_key_database_or_process_action(self):
        value = launch.capture(self.f.expected, HOST)
        self.assertEqual(value["processBefore"], value["processAfter"])
        self.assertEqual(value["processBefore"], self.f.expected)
        self.assertEqual(set(value["environment"]),
            {"PATH", "HUGR_OMNI_ADDON", "HUGR_OMNI_SUPERVISOR", "GITHUB_ACTIONS", "RUNNER_OS",
             "GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"})
        self.assertNotIn("ORCHESTRA_CREDENTIAL_KEY_FILE", value["environment"])
        self.assertNotIn("UNRELATED_SECRET", value["environment"])
        for key in ("keyFileRead", "databaseRead", "nativeAPIInvoked", "nativeInputSubmitted"):
            self.assertFalse(value[key])
        self.assertFalse((self.f.root / "KEY-MUST-NOT-BE-READ").exists())
        self.assertEqual(launch.validate(value, self.f.expected, HOST), value["environment"])

    def test_changed_process_identity_missing_omni_or_unproved_actions_flag_is_refused(self):
        value = copy.deepcopy(self.f.expected); value["startTimeTicks"] = "other"
        with self.assertRaises(ValueError):
            launch.capture(value, HOST)
        for key in ("HUGR_OMNI_ADDON", "HUGR_OMNI_SUPERVISOR", "GITHUB_ACTIONS", "RUNNER_OS"):
            retained = self.f.extra.pop(key); self.f.write_environment()
            with self.subTest(key=key), self.assertRaises(ValueError):
                launch.capture(self.f.expected, HOST)
            self.f.extra[key] = retained; self.f.write_environment()

    def test_validate_recaptures_dependency_bytes_and_cannot_fall_back_to_another_bun(self):
        value = launch.capture(self.f.expected, HOST)
        self.f.addon.write_bytes(b"changed synthetic Omni")
        with self.assertRaises(ValueError):
            launch.validate(value, self.f.expected, HOST)
        self.f.bun.chmod(0o600)
        with self.assertRaises(ValueError):
            launch.capture(self.f.expected, HOST)

    def test_retained_environment_requires_its_exact_raw_hash_and_actual_host(self):
        value = launch.capture(self.f.expected, HOST)
        raw = c.encoded(value)
        with self.assertRaises(ValueError):
            reconciliation.environment(raw, HOST)
        with mock.patch.object(reconciliation, "ENVIRONMENT_SHA256", c.sha(raw)):
            self.assertEqual(reconciliation.environment(raw, HOST), value)
            with self.assertRaises(ValueError):
                reconciliation.environment(raw, dict(HOST, jobID=HOST["jobID"] + 1))


class C6LaunchBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.f = SyntheticPublicProcess()
        self.addCleanup(self.f.close)
        self.stack = contextlib.ExitStack()
        self.addCleanup(self.stack.close)
        self.prepared, self.observed, self.marker, self.expected, self.actual = plan_fixture()
        self.stack.enter_context(pins(self.expected, self.actual, self.prepared, self.observed, self.marker))
        self.prepared_raw = c.encoded(self.prepared)
        self.environment = launch.capture(self.f.expected, HOST)
        self.operation_manifest = "f" * 64
        self.timeline = []
        self.outputs = []
        self.exclusive_files = []
        self.stack.enter_context(mock.patch.object(runtime.g, "ROUND", self.f.root / "round"))
        self.stack.enter_context(mock.patch.object(runtime.g, "now", return_value="synthetic-time"))
        self.stack.enter_context(mock.patch.object(runtime, "directory",
            side_effect=lambda path: self.timeline.append(("directory", str(path)))))
        self.stack.enter_context(mock.patch.object(runtime, "exclusive",
            side_effect=lambda path, raw: self.exclusive_files.append((Path(path).name, raw))))
        own = {name: (HERE / name).read_bytes() for name in
               ("run_c6_r14.sh", "c6_launch_env_r14.py", "historical-c6-manifest-v11.json")}
        def regular(path):
            if Path(path).name == "prepared.json":
                return self.prepared_raw
            return own[Path(path).name]
        def output(directory, name, raw):
            self.outputs.append((str(directory), name, raw))
            self.timeline.append(("output", name))
        self.before = {"runtime": {"process": self.f.expected}}
        self.env = {"io": SimpleNamespace(regular=regular, output=output), "ownFiles": own,
            "sourceDirectory": HERE, "reconciliationRaw": b'{"synthetic":"retained bundle already validated by entry"}\n',
            "reconciliationEvidence": {"synthetic": "entry-validated evidence"},
            "operationManifestSHA256": self.operation_manifest, "modules": {}}

    def packet(self, value=None):
        raw = c.encoded(self.environment if value is None else value)
        self.stack.enter_context(mock.patch.object(reconciliation, "ENVIRONMENT_SHA256", c.sha(raw)))
        return {"schema": "sol-native-c2-round-operation-r14-r5", "mode": "c6",
            "preparation": c.asset(self.prepared_raw), "observation": c.asset(c.encoded(self.observed)),
            "reconciliation": c.asset(self.env["reconciliationRaw"]), "c6Environment": c.asset(raw)}

    def test_first_environment_refusal_happens_before_any_directory_output_attempt_or_process(self):
        changed = copy.deepcopy(self.environment)
        changed["environment"]["PATH"] += ":changed-unproved-path"
        packet = self.packet(changed)
        with mock.patch.object(runtime.g, "guard", return_value=self.before), \
             mock.patch.object(runtime.subprocess, "run", side_effect=AssertionError("process forbidden")) as process:
            with self.assertRaises(ValueError):
                runtime.run_c6(packet, self.prepared_raw, self.prepared, {}, self.env)
        self.assertEqual(self.timeline, [])
        self.assertEqual(self.outputs, [])
        self.assertEqual(self.exclusive_files, [])
        process.assert_not_called()

    def test_second_fresh_environment_refusal_prevents_the_attempt_marker_and_process(self):
        packet = self.packet()
        calls = []
        def guard(*args, **kwargs):
            calls.append("guard")
            if len(calls) == 2:
                self.f.addon.write_bytes(b"changed only between staging and final C6 launch")
            return self.before
        with mock.patch.object(runtime.g, "guard", side_effect=guard), \
             mock.patch.object(runtime.subprocess, "run", side_effect=AssertionError("process forbidden")) as process:
            with self.assertRaises(ValueError):
                runtime.run_c6(packet, self.prepared_raw, self.prepared, {}, self.env)
        self.assertEqual(len(calls), 2)
        self.assertTrue(self.timeline)
        self.assertEqual({name for _, name, _ in self.outputs}, {"bundle.json", "environment.json", "manifest.json"})
        self.assertEqual(self.exclusive_files, [])
        process.assert_not_called()

    def test_actual_environment_is_passed_after_both_checks_with_distinct_operation_provenance(self):
        packet = self.packet()
        actual_validate = launch.validate
        validates = []
        def validate(*args):
            value = actual_validate(*args)
            validates.append(value)
            self.timeline.append(("validate", len(validates)))
            return value
        def stop_at_process(*args, **kwargs):
            self.timeline.append(("process", "never-executed"))
            raise RuntimeError("synthetic stop at the process boundary")
        with mock.patch.object(runtime.g, "guard", return_value=self.before) as guard, \
             mock.patch.object(launch, "validate", side_effect=validate), \
             mock.patch.object(runtime.subprocess, "run", side_effect=stop_at_process) as process:
            with self.assertRaisesRegex(RuntimeError, "synthetic stop"):
                runtime.run_c6(packet, self.prepared_raw, self.prepared, {}, self.env)
        self.assertEqual(guard.call_count, 2)
        self.assertEqual(validates, [self.environment["environment"], self.environment["environment"]])
        process.assert_called_once()
        self.assertEqual(process.call_args.kwargs["env"], self.environment["environment"])
        self.assertEqual(process.call_args.args[0], ["bash", str(HERE / "run_c6_r14.sh"), c.ROOT,
            reconciliation.PLAN_ID, str(c.BASELINE), "evt_synthetic_catalog_call"])
        self.assertEqual([name for name, _ in self.exclusive_files], ["attempt.json"])
        attempt = json.loads(self.exclusive_files[0][1])
        self.assertEqual(attempt["state"], "attempted")
        self.assertEqual(attempt["sourceManifestSHA256"], self.operation_manifest)
        self.assertEqual(attempt["originalPlanSourceManifestSHA256"], reconciliation.PLAN_SOURCE_MANIFEST)
        self.assertNotEqual(attempt["sourceManifestSHA256"], attempt["originalPlanSourceManifestSHA256"])
        self.assertEqual(attempt["reconciliationBundleSHA256"], c.sha(self.env["reconciliationRaw"]))
        self.assertEqual(attempt["launchEnvironmentSHA256"], packet["c6Environment"]["sha256"])
        self.assertEqual(attempt["wrapperSHA256"], c.C6_WRAPPER_SHA256)
        self.assertFalse(attempt["automaticRetryAllowed"])
        self.assertEqual(self.timeline[-2:], [("validate", 2), ("process", "never-executed")])


class C6ProvenanceTests(unittest.TestCase):
    def test_c6_consumer_keeps_original_admission_and_new_execution_sources_distinct(self):
        # The legacy stage/readable validators already have their original suite.
        # Only those two boundaries are spies here; the new reconciliation and
        # original R4 qualification are the real pure validators.
        fixture = PlanReconciliationTests("test_bundle_retains_original_r4_qualification_and_distinct_refused_observer")
        bundle, plan, observed, marker, expected, actual, manifest, checker = fixture.bundle()
        public = SyntheticPublicProcess()
        self.addCleanup(public.close)
        launch_raw = c.encoded(launch.capture(public.expected, HOST))
        operation = "f" * 64
        modules = {"r14Qualifier": qualifier, "r14OriginalManifest": manifest,
            "c6_evidence_v5": SimpleNamespace(checked_stage=mock.Mock(return_value=({}, "synthetic legacy C6 text"))),
            "c6_readable_v11": SimpleNamespace(checked_c6_readable=mock.Mock(return_value=({}, "synthetic readable text")))}
        with pins(expected, actual, plan, observed, marker), \
             mock.patch.object(reconciliation, "ENVIRONMENT_SHA256", c.sha(launch_raw)), \
             mock.patch.object(preparation, "validate_preparation", return_value=plan):
            proof = reconciliation.validate_bundle(bundle, modules, qualifier, checker, manifest)
            bindings = reconciliation.bind_plan(plan, observed)
            bundle_raw = c.encoded(bundle)
            attempt = {"schema": "sol-native-c2-round-c6-attempt-r14", "state": "passed", "returnCode": 0,
                "sourceManifestSHA256": operation, "originalPlanSourceManifestSHA256": reconciliation.PLAN_SOURCE_MANIFEST,
                "reconciliationBundleSHA256": c.sha(bundle_raw), "launchEnvironmentSHA256": c.sha(launch_raw),
                "wrapperSHA256": c.C6_WRAPPER_SHA256, "planRevisionID": bindings["planRevisionID"],
                "catalogAfterSeq": c.BASELINE, "catalogCallEventID": bindings["catalogCallEventID"],
                **{key: HOST[key] for key in ("runID", "jobID", "attempt")}}
            attempt_raw = c.encoded(attempt)
            readback = c.encoded({"synthetic": "not an actual C6"})
            stage = {"manifest": {"readbackPath": "/synthetic/c6.json",
                "files": [{"file": "synthetic.attempt.json", "sha256": c.sha(attempt_raw), "bytes": len(attempt_raw)}]},
                "manifestFile": {"path": "/synthetic/manifest.json", "sha256": "a" * 64}}
            readable = {"files": [{"path": "/synthetic/readable.json"}, {"path": "/synthetic/fields.txt"}]}
            stage_raw, readable_raw = c.encoded(stage), c.encoded(readable)
            bindings.update(c6ReadbackSHA256=c.sha(readback), c6ReviewerReadbackPath="/synthetic/c6.json",
                c6StageManifestPath="/synthetic/manifest.json", c6StageManifestSHA256="a" * 64,
                c6ReadableStageReadbackSHA256=c.sha(readable_raw), c6ReadableJSONPath="/synthetic/readable.json",
                c6ReadableFieldsPath="/synthetic/fields.txt")
            report = {"schema": "sol-native-c2-round-c6-r14", "executionHost": HOST,
                "sourceManifestSHA256": operation, "originalPlanSourceManifestSHA256": reconciliation.PLAN_SOURCE_MANIFEST,
                "planPreparationSHA256": c.sha(c.encoded(plan)), "planObservationSHA256": c.sha(c.encoded(observed)),
                "parentHead": observed["parentHead"], "nativeInputSubmitted": False, "bindings": bindings,
                "reconciliation": c.asset(bundle_raw), "planReconciliation": dict(proof, operationSourceManifestSHA256=operation),
                "launchEnvironment": c.asset(launch_raw), "readback": c.asset(readback), "stage": c.asset(stage_raw),
                "readable": c.asset(readable_raw), "attempt": c.asset(attempt_raw)}
            actual_bindings, _, _, _ = preparation.check_c6(report, plan, observed, modules, operation)
            self.assertEqual(actual_bindings, bindings)
            for variant in ("operation-as-admission", "wrong-admission", "changed-attempt-source", "changed-reconciliation"):
                changed = copy.deepcopy(report)
                if variant == "operation-as-admission":
                    changed["sourceManifestSHA256"] = reconciliation.PLAN_SOURCE_MANIFEST
                elif variant == "wrong-admission":
                    changed["originalPlanSourceManifestSHA256"] = operation
                elif variant == "changed-attempt-source":
                    item = copy.deepcopy(attempt); item["originalPlanSourceManifestSHA256"] = operation
                    changed["attempt"] = c.asset(c.encoded(item))
                else:
                    changed["planReconciliation"]["originalPlanSourceManifestSHA256"] = operation
                with self.subTest(variant=variant), self.assertRaises(ValueError):
                    preparation.check_c6(changed, plan, observed, modules, operation)
