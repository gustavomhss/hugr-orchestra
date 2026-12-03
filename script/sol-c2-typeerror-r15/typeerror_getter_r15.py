"""Additive C2 getter evidence, using the source-pinned frozen C2 sandbox."""
import argparse
import base64
import builtins
from collections import Counter
import hashlib
import io
import json
import os
from pathlib import Path
import re
import time
import types
import unittest

FROZEN_MANIFEST = "ac7e0e1484331ada662a5aacb5dacfef635035a36b46726d4ed806d21ad5c77b"
RUNNER_SHA = "33df33457cf226747a439923c6ae0670b0e02a8fc6d8cd6b048fbd066c1e95c7"
WORKFLOW = ".github/workflows/sol-c2-typeerror-r15.yml"
REPOSITORY = "gustavomhss/hugr-orchestra"
ENTRYPOINT = "typeerror_getter_r15.py"
SOURCE_SCHEMA = "sol-c2-typeerror-source-r15"
RESULT_SCHEMA = "sol-c2-typeerror-qualification-results-r15"
PROBE_SCHEMA = "sol-c2-typeerror-candidate-r15"
CASE_IDS = ("top-message-getter", "nested-message-getter")
REQUIRED_MEMBERS = {
    "README.md", ENTRYPOINT, "oracle.ts",
    "fixtures/selective-typeerror/error.ts", "fixtures/selective-typeerror/record.ts",
    "fixtures/selective-error/error.ts", "fixtures/selective-error/record.ts",
}
CONTROLS = (
    ("typeerror-baseline", "typeerror", "baseline", 0),
    ("typeerror-narrow", "typeerror", "narrow", 0),
    ("typeerror-catch-typeerror", "typeerror", "selective-typeerror", 1),
    ("typeerror-catch-error", "typeerror", "selective-error", 1),
    ("original-catch-typeerror", "original", "selective-typeerror", 0),
    ("original-catch-error", "original", "selective-error", 0),
)


def need(condition, message):
    if not condition:
        raise ValueError("C2 TypeError addendum: " + message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return (json.dumps(value, indent=2, sort_keys=True, ensure_ascii=False, allow_nan=False) + "\n").encode()


def host_identity():
    return {
        "runID": int(os.environ["GITHUB_RUN_ID"]),
        "attempt": int(os.environ["GITHUB_RUN_ATTEMPT"]),
        "headSHA": os.environ["GITHUB_SHA"],
    }


def module(name, path, raw, dependencies=None):
    result = types.ModuleType(name)
    result.__file__ = str(path)
    if dependencies:
        def import_qualified(target, globals=None, locals=None, fromlist=(), level=0):
            if level == 0 and target in dependencies:
                return dependencies[target]
            return builtins.__import__(target, globals, locals, fromlist, level)
        result.__dict__["__builtins__"] = dict(vars(builtins), __import__=import_qualified)
    exec(compile(raw, str(path), "exec"), result.__dict__)
    return result


def load_source(directory, expected_sha, frozen_directory):
    """Authenticate both complete rosters before deriving an oracle execution context."""
    directory, frozen_directory = Path(directory), Path(frozen_directory)
    runner_path = frozen_directory / "c2_supplement_r14.py"
    need(runner_path.is_absolute() and runner_path.resolve(strict=True) == runner_path,
         "canonical frozen runner required")
    with runner_path.open("rb") as stream:
        runner_raw = stream.read(22149)
    need(len(runner_raw) == 22148 and sha(runner_raw) == RUNNER_SHA, "frozen runner bytes differ")
    support = module("frozen_c2_typeerror_support", runner_path, runner_raw)
    frozen = support.load_source(frozen_directory, FROZEN_MANIFEST)
    need(frozen["files"][runner_path.name] == runner_raw, "frozen runner changed while loading")
    need(isinstance(expected_sha, str) and re.fullmatch("[0-9a-f]{64}", expected_sha), "exact manifest pin required")
    raw, manifest_file = support.read_regular(directory / "source-manifest.json", expected_sha)
    manifest = support.exact_json(raw)
    need(manifest.get("schema") == SOURCE_SCHEMA and manifest.get("entrypoint") == ENTRYPOINT
         and manifest.get("frozenSourceManifestSHA256") == FROZEN_MANIFEST
         and manifest.get("qualificationWorkflow") == WORKFLOW
         and manifest.get("testCount") == len(CONTROLS)
         and manifest.get("oracleCaseCount") == len(CASE_IDS), "source contract differs")
    rows = manifest["files"]
    need(len(rows) == len(REQUIRED_MEMBERS) and {row["path"] for row in rows} == REQUIRED_MEMBERS
         and all(set(row) == {"path", "bytes", "sha256"} for row in rows), "exact source roster required")
    files = {}
    records = {f"frozen:{name}": value for name, value in frozen["records"].items()}
    records["source-manifest.json"] = manifest_file
    for row in rows:
        name = row["path"]
        files[name], records[name] = support.read_regular(directory / name, row["sha256"], row["bytes"])
    needle = b'Object.freeze({ kind: "C2-outside-String", id })'
    replacement = b'Object.freeze(new TypeError("C2-outside-String:" + id))'
    original = frozen["files"]["oracle.ts"]
    need(files["oracle.ts"] == original.replace(needle, replacement) and original.count(needle) == 1,
         "only the pinned sentinel substitution is allowed")
    for caught_type in ("TypeError", "Error"):
        path = "fixtures/selective-" + caught_type.lower()
        need(files[path + "/error.ts"] == selective_mutant(frozen["files"]["fixtures/narrow/error.ts"], caught_type)
             and files[path + "/record.ts"] == frozen["files"]["fixtures/narrow/record.ts"],
             "selective mutant changed beyond the exact errorMessage wrapper")
    directory_entrypoint = directory / ENTRYPOINT
    need(Path(__file__).resolve() == directory_entrypoint and
         support.read_regular(directory_entrypoint, records[ENTRYPOINT]["sha256"])[0] == files[ENTRYPOINT],
         "running entrypoint does not match qualified source")
    qualification = module("frozen_c2_qualification", frozen_directory / "qualification_r14.py",
                           frozen["files"]["qualification_r14.py"])
    gate = module("frozen_c2_typeerror_gate", frozen_directory / "candidate_gate_r14.py",
                  frozen["files"]["candidate_gate_r14.py"], {"qualification_r14": qualification})
    support.recheck(records)
    return {"directory": directory, "files": files, "records": records, "manifest": manifest,
            "manifestRaw": raw, "manifestSHA256": expected_sha, "frozen": frozen,
            "support": support, "gate": gate}


def selective_mutant(narrow, caught_type):
    first = b"export function errorMessage(error: unknown): string {\n"
    last = b"\n}\n\nexport function errorData(error: unknown) {"
    need(narrow.count(first) == narrow.count(last) == 1, "selective mutant anchors differ")
    start, end = narrow.index(first) + len(first), narrow.index(last)
    body = b"\n".join(b"  " + line if line else line for line in narrow[start:end].split(b"\n"))
    return (narrow[:start] + b"  try {\n" + body + b"\n  } catch (caught) {\n    if (caught instanceof "
            + caught_type.encode() + b") return errorFormat(error)\n    throw caught\n  }" + narrow[end:])


def bound_assets(raw, *, limit=32 * 1024 * 1024):
    need(type(raw) is bytes and len(raw) <= limit, "bounded raw evidence required")
    return {"bytes": len(raw), "sha256": sha(raw), "dataB64": base64.b64encode(raw).decode("ascii")}


def unasset(value):
    need(isinstance(value, dict) and set(value) == {"bytes", "sha256", "dataB64"}
         and type(value["bytes"]) is int and 0 <= value["bytes"] <= 32 * 1024 * 1024,
         "exact raw evidence descriptor required")
    raw = base64.b64decode(value["dataB64"], validate=True)
    need(value["bytes"] == len(raw) and value["sha256"] == sha(raw), "retained raw evidence differs")
    return raw


def oracle_context(context, variant):
    if variant == "typeerror":
        return context
    need(variant == "original", "unknown oracle")
    original = context["frozen"]
    records = dict(context["records"], **{"oracle.ts": original["records"]["oracle.ts"]})
    return dict(original, records=records)


def qualified_case(result, return_code):
    negative = return_code == 1
    outcome = "FAIL" if negative else "PASS"
    need(result.get("schema") == "sol-c2-supplement-oracle-r14" and result.get("outcome") == outcome
         and result.get("platform") == "linux" and result.get("bunVersion") == "1.3.14"
         and result.get("readonlyFilesystem") is True and result.get("suppliedSourcesUnchanged") is True
         and result.get("caseCount") == len(CASE_IDS), "exact Linux Bun behavioral outcome required")
    need(result["cases"] == [
        {"id": name, "outcome": outcome, "formatExact": True, "formatThrew": False,
         "formatGetterCalls": 0, "formatCoercionCalls": 0, "threw": not negative,
         "sameSentinel": not negative, "getterCalls": 1, "coercionCalls": 0,
         "returnedFormattedJSON": negative} for name in CASE_IDS],
         "getter behavior differs or mutant failed for another reason")
    need(all(result.get(key) is False for key in ("historicalBNExecuted", "nativeCandidateCAttested",
                                                  "nativeAuthorityCreated")), "oracle scope was relabeled")


def read_observation(context, variant, evidence, source_sha, return_code, host, *, error_path=None):
    support = context["support"]
    need(set(evidence) == {"observation", "attempt", "stdout", "stderr"}, "raw oracle receipt roster differs")
    raw = {name: unasset(value) for name, value in evidence.items()}
    result = support.exact_json(raw["stdout"])
    observation = support.exact_json(raw["observation"])
    attempt = support.exact_json(raw["attempt"])
    oracle = oracle_context(context, variant)
    need(observation.get("schema") == "sol-c2-supplement-observation-r14"
         and attempt.get("schema") == "sol-c2-supplement-attempt-r14"
         and observation.get("sourceManifestSHA256") == attempt.get("sourceManifestSHA256") ==
         oracle["manifestSHA256"] and observation.get("returnCode") == return_code
         and observation.get("oracle") == result and observation.get("outcome") == result.get("outcome")
         and observation.get("sourceAndMetadataPreserved") is True
         and observation.get("startedAt") == attempt.get("startedAt")
         and attempt.get("retryBudget") == 0 and bool(observation.get("completedAt")),
         "frozen oracle execution receipt differs")
    need(all(observation.get(key) is False for key in ("historicalBNExecuted", "nativeCandidateCAttested",
                                                       "nativeAuthorityCreated")), "observation scope differs")
    for name in ("stdout", "stderr"):
        need(observation[name] == {"bytes": len(raw[name]), "sha256": sha(raw[name])}, "raw log digest differs")
    need(all(observation["executionContext"].get(key) == value for key, value in host.items()),
         "observed host coordinates differ")
    before = observation["suppliedSourcesBefore"]
    copies = observation["executedCopies"]
    need(before == observation["suppliedSourcesAfter"] == attempt["suppliedSources"]
         and copies == attempt["executedCopies"] and set(copies) == {"error", "record"},
         "source or executed-copy readback differs")
    _, record_bytes, record_sha = support.CONTROL_PINS["record"]
    need(before["error"]["sha256"] == source_sha
         and before["record"]["sha256"] == record_sha and before["record"]["bytes"] == record_bytes
         and (error_path is None or before["error"]["path"] == str(error_path)),
         "observed source identities differ")
    for key in ("error", "record"):
        data = {"bytes": before[key]["bytes"], "sha256": before[key]["sha256"]}
        need(all(copies[key][field] == value for field, value in data.items())
             and result["suppliedSources"][key] == data and copies[key]["mode"] == "0400"
             and copies[key]["nlink"] == before[key]["nlink"] == 1
             and all(copies[key][field] == before[key][field] for field in ("uid", "gid"))
             and (copies[key]["device"], copies[key]["inode"]) != (before[key]["device"], before[key]["inode"]),
             "independent readonly executable copy differs")
    mounts = result["readonlyMounts"]
    need([item["path"] for item in mounts][1:] == [copies["error"]["path"], copies["record"]["path"]]
         and len(mounts) == 3 and Path(mounts[0]["path"]).name == "oracle.ts"
         and all(item["readonly"] is True and "ro" in item["mountOptions"]
                 and "rw" not in item["mountOptions"] and item["errno"] in ("EROFS", "EACCES") for item in mounts)
         and attempt["argv"][-3:] == [item["path"] for item in mounts],
         "exact readonly mounts and denial proof differ")
    qualified_case(result, return_code)
    return observation


def observation_assets(output):
    return {name: bound_assets((output / filename).read_bytes()) for name, filename in (
        ("observation", "observation.json"), ("attempt", "attempt.json"),
        ("stdout", "stdout.raw"), ("stderr", "stderr.raw"))}


def control_subject(context, fixture):
    source = context["frozen"] if fixture in ("baseline", "narrow") else context
    subject = "fixtures/" + fixture + "/error.ts"
    return source["directory"] / subject, sha(source["files"][subject])


def qualify(context, output):
    support = context["support"]
    host = support.host_context()
    identity = host_identity()
    workflow_ref = os.environ.get("GITHUB_WORKFLOW_REF", "")
    need(workflow_ref.startswith(REPOSITORY + "/" + WORKFLOW + "@")
         and os.environ.get("GITHUB_JOB") == "qualify"
         and re.fullmatch("[0-9a-f]{40}", identity["headSHA"]), "actual addendum qualification workflow required")
    output = support.fresh_directory(output)
    metadata = dict(host, workflow=WORKFLOW, sourceManifestSHA256=context["manifestSHA256"])
    roster = {"schema": "sol-r13-source-roster", "sourceManifestSHA256": context["manifestSHA256"],
              "sourceCommit": identity["headSHA"], "runID": identity["runID"], "attempt": identity["attempt"],
              "files": context["manifest"]["files"], "compiledPythonSources": True, "status": "PASS",
              "historicalBNExecuted": False, "nativeOperationPerformed": False}
    for name, raw in (("source-manifest.json", context["manifestRaw"]),
                      ("frozen-source-manifest.json", context["frozen"]["manifestRaw"]),
                      ("source-roster.json", support.encoded(roster))):
        support.save_new(output / name, raw)
    compile(context["files"][ENTRYPOINT], ENTRYPOINT, "exec")
    controls = {}

    def check(name, variant, fixture, return_code):
        error, source_sha = control_subject(context, fixture)
        proof_dir = output / name
        support.run_oracle(oracle_context(context, variant), error, error.with_name("record.ts"),
                           source_sha, proof_dir)
        evidence = observation_assets(proof_dir)
        controls[name] = {"fixture": fixture, "oracle": variant, "expectedReturnCode": return_code,
                          "subjectSHA256": source_sha, "evidence": evidence}
        read_observation(context, variant, evidence, source_sha, return_code, identity, error_path=error)

    def unit_test(name, variant, fixture, return_code):
        def execute():
            check(name, variant, fixture, return_code)
        execute.__name__ = name.replace("-", "_")
        return unittest.FunctionTestCase(execute, description=name)

    class EvidenceResult(unittest.TextTestResult):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.started = {}
            self.outcomes = []

        def startTest(self, test):
            super().startTest(test)
            self.started[test.id()] = time.monotonic()

        def record(self, test, status):
            self.outcomes.append({"id": test.id(), "status": status,
                                  "durationSeconds": time.monotonic() - self.started[test.id()]})

        def addSuccess(self, test):
            super().addSuccess(test)
            self.record(test, "PASS")

        def addFailure(self, test, error):
            super().addFailure(test, error)
            self.record(test, "FAIL")

        def addError(self, test, error):
            super().addError(test, error)
            self.record(test, "ERROR")

        def addSkip(self, test, reason):
            super().addSkip(test, reason)
            self.record(test, "SKIP")

        def addExpectedFailure(self, test, error):
            super().addExpectedFailure(test, error)
            self.record(test, "EXPECTED_FAILURE")

        def addUnexpectedSuccess(self, test):
            super().addUnexpectedSuccess(test)
            self.record(test, "UNEXPECTED_SUCCESS")

    suite = unittest.TestSuite(unit_test(*case) for case in CONTROLS)
    discovered = suite.countTestCases()
    count = context["manifest"]["testCount"]
    need(discovered == count, "exact discovered suite count required")
    log = io.StringIO()
    result = unittest.TextTestRunner(stream=log, verbosity=2, resultclass=EvidenceResult).run(suite)
    counts = dict(Counter(item["status"] for item in result.outcomes))
    unique = len({item["id"] for item in result.outcomes})
    passed = (result.wasSuccessful() and result.testsRun == unique == len(result.outcomes) == count
              and counts == {"PASS": count})
    aggregate = {"schema": "sol-r13-unittest-results", "expectedTests": count, "discoveredTests": discovered,
                 "testsRun": result.testsRun, "successful": passed,
                 "failures": [{"id": test.id(), "traceback": trace} for test, trace in result.failures],
                 "errors": [{"id": test.id(), "traceback": trace} for test, trace in result.errors],
                 "skipped": [{"id": test.id(), "reason": reason} for test, reason in result.skipped],
                 "expectedFailures": [{"id": test.id(), "traceback": trace} for test, trace in result.expectedFailures],
                 "unexpectedSuccesses": [test.id() for test in result.unexpectedSuccesses],
                 "nativeOperationPerformed": False}
    outcomes = {"schema": "sol-r13-unittest-outcomes", "tests": result.outcomes, "counts": counts}
    proof = {"schema": RESULT_SCHEMA, "sourceManifestSHA256": context["manifestSHA256"],
             "frozenSourceManifestSHA256": FROZEN_MANIFEST, "executionContext": metadata, "controls": controls,
             "outcome": "PASS" if passed else "FAIL", "historicalBNExecuted": False, "liveCandidateClaimed": False}
    support.recheck(context["records"])
    proof_raw = canonical(proof)
    for name, raw in (("tests.log", log.getvalue().encode()), ("test-results.json", support.encoded(aggregate)),
                      ("test-outcomes.json", support.encoded(outcomes)),
                      ("qualification-results.json", proof_raw), ("run-metadata.json",
                       support.encoded(dict(metadata, qualificationResultsSHA256=sha(proof_raw))))):
        support.save_new(output / name, raw)
    print(log.getvalue(), end="")
    return 0 if passed else 1


def verify_qualification(context, qualification, observed_run, observed_jobs):
    """Bind raw semantic qualification to an observed successful GitHub Linux job."""
    support = context["support"]
    readback = support.exact_json(qualification) if type(qualification) is bytes else qualification
    need(type(qualification) is not bytes or qualification == canonical(readback),
         "canonical raw qualifications required")
    metadata = readback["executionContext"]
    identity = {"runID": observed_run["id"], "attempt": observed_run["run_attempt"], "headSHA": observed_run["head_sha"]}
    observed = [job for job in observed_jobs["jobs"] if job.get("name") == "qualify"]
    need(len(observed) == 1, "one actual qualify job required")
    job = observed[0]
    need(observed_run["repository"]["full_name"] == REPOSITORY
         and observed_run["head_branch"] == "sol-v11-operators"
         and observed_run["path"].split("@", 1)[0] == WORKFLOW
         and observed_run["conclusion"] == job["conclusion"] == "success"
         and observed_run["status"] == job["status"] == "completed" and "ubuntu-24.04" in job["labels"]
         and job["runner_group_name"] == "GitHub Actions" and job["run_id"] == identity["runID"]
         and job["run_attempt"] == identity["attempt"] and job["head_sha"] == identity["headSHA"]
         and type(job["id"]) is int and job["id"] > 0 and re.fullmatch("[0-9a-f]{40}", identity["headSHA"]),
         "hosted workflow provenance does not match")
    need(readback.get("schema") == RESULT_SCHEMA and readback.get("outcome") == "PASS"
         and readback.get("sourceManifestSHA256") == metadata.get("sourceManifestSHA256") == context["manifestSHA256"]
         and readback.get("frozenSourceManifestSHA256") == FROZEN_MANIFEST
         and readback.get("historicalBNExecuted") is False and readback.get("liveCandidateClaimed") is False
         and metadata.get("workflow") == WORKFLOW and metadata.get("jobKey") == "qualify"
         and metadata.get("repository") == REPOSITORY and metadata.get("platform") == "Linux"
         and all(metadata.get(key) == value for key, value in identity.items()), "actual qualification evidence differs")
    controls = readback["controls"]
    need(set(controls) == {name for name, *_ in CONTROLS}, "exact control roster required")
    for name, variant, fixture, return_code in CONTROLS:
        item = controls[name]
        _, source_sha = control_subject(context, fixture)
        need(set(item) == {"fixture", "oracle", "expectedReturnCode", "subjectSHA256", "evidence"}
             and (item["fixture"], item["oracle"], item["expectedReturnCode"], item["subjectSHA256"])
             == (fixture, variant, return_code, source_sha), "retained control binding differs: " + name)
        read_observation(context, variant, item["evidence"], source_sha, return_code, identity)
    return {"schema": "sol-c2-typeerror-qualified-source-r15", **identity, "jobID": job["id"],
            "sourceManifestSHA256": context["manifestSHA256"], "frozenSourceManifestSHA256": FROZEN_MANIFEST,
            "readbackSHA256": sha(canonical(readback)),
            "controlCount": len(controls), "outcome": "PASS"}


def bound_qualification(context, bundle):
    support = context["support"]
    need(set(bundle) == {"readback", "run", "jobs"}, "full acquired qualification packet required")
    return verify_qualification(context, unasset(bundle["readback"]),
        support.exact_json(unasset(bundle["run"])), support.exact_json(unasset(bundle["jobs"])))


def verify_probe(context, receipt, original_held_raw, current_held_raw, attestation_raw, qualification_proof):
    """Pure proof for the exact held candidate and the caller's fresh current H3."""
    support = context["support"]
    gate = context["gate"]
    qualified = bound_qualification(context, qualification_proof)
    attestation = support.exact_json(attestation_raw)
    held_sha = sha(original_held_raw)
    original = gate.native_boundary(support.exact_json(original_held_raw), attestation, held_sha)
    current = gate.native_boundary(support.exact_json(current_held_raw), attestation, held_sha)
    need(receipt.get("schema") == PROBE_SCHEMA and receipt.get("outcome") == "PASS"
         and receipt.get("sourceQualification") == qualified and receipt.get("boundary") == original == current
         and receipt.get("nativeAuthorityCreated") is False and receipt.get("cPublished") is False
         and receipt.get("attestationSHA256") == sha(attestation_raw), "candidate/qualification origin differs")
    checkout = receipt["checkoutBefore"]
    need(checkout == receipt["checkoutAfter"] and checkout["checkout"] == current["attestationCheckout"]
         and checkout["head"] == current["attestationCommit"] and checkout["tree"] == current["resultTree"],
         "isolated attestation checkout changed")
    host = {key: int(current["host"][key]) for key in ("runID", "attempt")}
    observation = read_observation(context, "typeerror", receipt["evidence"], current["candidateSourceSHA256"],
        0, host, error_path=Path(current["attestationCheckout"]) / gate.ERROR_PATH)
    supplied = observation["suppliedSourcesBefore"]
    need(supplied["error"] == checkout["files"][gate.ERROR_PATH]
         and supplied["record"] == checkout["files"][gate.RECORD_PATH]
         and supplied["frozenN"] == checkout["files"][gate.TEST_PATH]
         and supplied["frozenN"]["sha256"] == gate.FROZEN_SHA256
         and supplied["diagnostic"]["sha256"] == gate.DIAGNOSTIC_SHA256
         and supplied["held"]["sha256"] == held_sha
         and supplied["attestation"]["sha256"] == sha(attestation_raw)
         and supplied["hostJobPin"]["sha256"] == receipt["hostJobPinSHA256"],
         "attested source, retained C2 inputs or actual host job pin differs")
    job_raw = unasset(receipt["hostJobPin"])
    need(sha(job_raw) == receipt["hostJobPinSHA256"] and job_raw.decode().strip() == str(current["host"]["jobID"]),
         "actual candidate host job pin differs")
    return {"schema": "sol-c2-typeerror-before-c-publication-r15", "outcome": "PASS", "boundary": current,
            "receiptSHA256": sha(support.encoded(receipt)), "sourceQualification": qualified,
            "existingC2AndNativeGuardsRequired": True, "nativeAuthorityCreated": False}


def probe(context, output, held_path, held_sha, attestation_path, attestation_sha, qualification_proof):
    support, gate = context["support"], context["gate"]
    qualified = bound_qualification(context, qualification_proof)
    held_raw, held_file = support.read_regular(held_path, held_sha)
    attestation_raw, attestation_file = support.read_regular(attestation_path, attestation_sha)
    attestation = support.exact_json(attestation_raw)
    boundary = gate.native_boundary(support.exact_json(held_raw), attestation, held_sha)
    output = Path(output)
    need(output.parent == gate.HOST_ROOT / "operator"
         and output.name == "c2-typeerror-candidate-r15-" + boundary["holdChallenge"],
         "exact private probe destination required")
    host = support.host_context()
    need(all(str(host[key]) == str(boundary["host"][key]) for key in ("runID", "attempt")),
         "candidate probe must run on the actual native executor")
    job_raw, job_file = support.read_regular(gate.HOST_ROOT / "operator/actions-job-id")
    need(job_raw.decode().strip() == str(boundary["host"]["jobID"]), "candidate Actions job pin differs")
    _, diagnostic = support.read_regular(gate.HOST_ROOT / "runtime/docs/handoffs/sol-native-review/verify-candidate-diagnostic.sh",
                                         gate.DIAGNOSTIC_SHA256)
    before = gate.checkout_snapshot(attestation, support)
    output = support.fresh_directory(output)
    evidence_dir = output / "oracle"
    retained = {"frozenN": before["files"][gate.TEST_PATH], "diagnostic": diagnostic,
                "held": held_file, "attestation": attestation_file, "hostJobPin": job_file}
    checkout = Path(boundary["attestationCheckout"])
    observation = support.run_oracle(context, checkout / gate.ERROR_PATH, checkout / gate.RECORD_PATH,
        boundary["candidateSourceSHA256"], evidence_dir, retained=retained)
    after = gate.checkout_snapshot(attestation, support)
    need(before == after, "isolated attestation checkout changed")
    receipt = {"schema": PROBE_SCHEMA, "sourceQualification": qualified, "boundary": boundary,
               "outcome": observation["outcome"], "checkoutBefore": before, "checkoutAfter": after,
               "attestationSHA256": attestation_sha, "hostJobPinSHA256": sha(job_raw), "hostJobPin": bound_assets(job_raw),
               "evidence": observation_assets(evidence_dir), "nativeAuthorityCreated": False, "cPublished": False}
    support.save_new(output / "candidate-typeerror-readback.json", support.encoded(receipt))
    if receipt["outcome"] == "PASS":
        verify_probe(context, receipt, held_raw, held_raw, attestation_raw, qualification_proof)
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--frozen-source-dir", type=Path, required=True)
    parser.add_argument("--source-manifest-sha256", required=True)
    commands = parser.add_subparsers(dest="command", required=True)
    qualification = commands.add_parser("qualify")
    qualification.add_argument("--out", type=Path, required=True)
    verify = commands.add_parser("verify-qualification")
    candidate = commands.add_parser("probe")
    candidate.add_argument("--out", type=Path, required=True)
    for command, fields in ((verify, ("readback", "run", "jobs")), (candidate, ("held", "attestation", "qualification-proof"))):
        for field in fields:
            command.add_argument("--" + field, type=Path, required=True)
            command.add_argument("--" + field + "-sha256", required=True)
    args = parser.parse_args()
    context = load_source(args.source_dir, args.source_manifest_sha256, args.frozen_source_dir)
    support = context["support"]

    def read(name):
        return support.read_regular(getattr(args, name), getattr(args, name + "_sha256"))[0]

    if args.command == "qualify":
        return qualify(context, args.out)
    if args.command == "verify-qualification":
        readback, run, jobs = (read(name) for name in ("readback", "run", "jobs"))
        proof = {"readback": bound_assets(readback), "run": bound_assets(run), "jobs": bound_assets(jobs)}
        bound_qualification(context, proof)
        print(support.encoded(proof).decode(), end="")
        return 0
    proof = support.exact_json(read("qualification_proof"))
    receipt = probe(context, args.out, args.held, args.held_sha256, args.attestation, args.attestation_sha256, proof)
    print(json.dumps({"outcome": receipt["outcome"], "receiptSHA256": sha(support.encoded(receipt))}))
    return 0 if receipt["outcome"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
