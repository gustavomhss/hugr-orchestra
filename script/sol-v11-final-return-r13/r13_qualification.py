"""Check actual retained Actions qualification artifacts in their original schemas."""
import re

WORKFLOWS = {
    "materializer": ".github/workflows/sol-v11-transport-materializer-r13.yml",
    "nativeRecovery": ".github/workflows/sol-native-review-recovery-r13.yml",
    "credentials": ".github/workflows/sol-v11-credentials-r13.yml",
    "restoration": ".github/workflows/sol-v11-transport-restore-r13.yml",
    "historicalRestorationR1": ".github/workflows/sol-v11-transport-restore-r13.yml",
    "historicalFinalValidator": ".github/workflows/sol-v11-final-return.yml",
}
STATIC_PACKAGES = {
    "materializer": {
        "manifest": "810376d65de43551cd53b766d513eb0e311674f6c0499d1d1bf3e118b2a5c888",
        "tests": 29, "format": "outcomes-string-identities",
        "rosterSchema": "sol-v11-r13-materializer-actual-source-roster",
        "outcomesSchema": "sol-v11-r13-materializer-actual-outcomes",
        "modules": {"materialize_v11_r13.py": "8ac99aef4005a6a79657bbad88b3d9f788db3389a678d2225188bc2e76030452"}},
    "nativeRecovery": {
        "manifest": "a0bb18a05e7b6b2dc9c0e2b8cb276764099a71b875c5c302444b72b9a8f92f53",
        "tests": 30, "format": "outcomes-string-identities",
        "rosterSchema": "sol-native-review-recovery-actual-source-roster-r13",
        "outcomesSchema": "sol-native-review-recovery-actual-outcomes-r13",
        "modules": {"native_recovery_r13.py": "14b06dcfa9550a657c185ea5e7115319871c8b81545e34d0c26274e55cea0ecf",
                    "native_recovery_remote_r13.py": "8a449a9897716133670d0704a84b078e50b6f5a381d4e28ddae6aa60d51a8035"}},
    "credentials": {
        "manifest": "c670edc45951d1099190d8b9ca2c2026f118c6a4e80f03b98132fcc4645cd523",
        "tests": 28, "format": "credential-results",
        "rosterSchema": "sol-r13-credential-source-qualification",
        "modules": {"credential_cold_remote_r13.py": "f6798c550c8d6cdc1f5751eba1654d70092f1893cf8c03ace7e2f213ad588af3"}},
    "historicalRestorationR1": {
        "manifest": "83927557edbc495c87ee73438b43a2577d15356133d648691a9be7d67662bdf5",
        "tests": 31, "format": "restoration-summary",
        "rosterSchema": "sol-r13-restoration-source-qualification",
        "modules": {"restore_helper_r13.py": "616d6c9988357b3d8752fd7d631cd9ae65cc279662cab15ab4820062859eb724",
                    "driver_r13.py": "9afb9b8dd4e45fd17d307fb617f399ab84ce09073c7f8166077b4de47e42fe82"}},
    "restoration": {
        "manifest": "14e47f72cdf524f3c1ec6a38881bc4b9c9a8b692ad5e56d77e5ccf9d7ff042ab",
        "tests": 42, "format": "restoration-summary",
        "rosterSchema": "sol-r13-restoration-source-qualification",
        "modules": {"restore_helper_r13.py": "5a9735da4d7bb74108d8cdb070a6a1739e8050929a6523b07bbbbed1df47fff2",
                    "driver_r13.py": "0573956493444e4cc1a8fe1cce396d3043b2912be9d10ab64a02f5f6086bbdd4"}},
    "historicalFinalValidator": {
        "manifest": "72fe4b2c090e6b3ddd27ae646a472cc74983ba56f7d8a221f9102aee8bf66cef",
        "tests": 20, "format": "historical-final-results",
        "rosterSchema": "sol-v11-final-return-source-roster",
        "modules": {"validate_final_return_v11.py": "88ba00a2224510a1562009690f9c58564c665ddfbbf698defae71b4722e9bd03"}},
}


def members(V, value):
    V.need(isinstance(value, list) and value, "Source package member roster is absent")
    rows = []
    for row in value:
        name = row.get("path", row.get("file"))
        V.relative_path(name)
        V.need(type(row.get("bytes")) is int and row["bytes"] >= 0 and V.digest(row.get("sha256")),
               "Malformed qualified source descriptor")
        rows.append({"path": name, "bytes": row["bytes"], "sha256": row["sha256"]})
    V.need(len({row["path"] for row in rows}) == len(rows), "Duplicate source member")
    return rows


def identity(V, report, run, commit_key="sourceCommit", strings=False):
    run_id = str(run["id"]) if strings else run["id"]
    attempt = str(run["run_attempt"]) if strings else run["run_attempt"]
    V.need(report.get("runID") == run_id and report.get("attempt") == attempt
           and report.get(commit_key) == run["head_sha"], "Qualification artifact names another run/attempt/source")


def check(V, refs, evidence, policy, name):
    """Retained actual API responses, source report and raw test log; no live lookup."""
    V.need(V.digest(policy.get("manifest")) and type(policy.get("tests")) is int and policy["tests"] > 0,
           "A frozen actual source package policy is required")
    V.need(evidence.hash(refs["manifest"]) == policy["manifest"], "Qualified source manifest changed: " + name)
    manifest = evidence.json(refs["manifest"])
    roster = evidence.json(refs["roster"])
    rows = members(V, manifest.get("files"))
    V.need({row["path"]: row["sha256"] for row in rows}.items() >= policy["modules"].items(),
           "Qualified operator source changed: " + name)
    run, jobs = evidence.json(refs["run"]), evidence.json(refs["jobs"])
    workflow = policy.get("workflow", WORKFLOWS.get(name))
    V.need(run.get("status") == "completed" and run.get("conclusion") == "success"
           and run.get("path") == workflow and run.get("head_branch") == "sol-v11-operators"
           and run.get("repository", {}).get("full_name") == "gustavomhss/hugr-orchestra"
           and type(run.get("id")) is int and type(run.get("run_attempt")) is int and V.oid(run.get("head_sha")),
           "Actual Linux source qualification did not succeed: " + name)
    V.need(isinstance(jobs.get("jobs"), list) and type(refs.get("jobID")) is int, "Actual qualification jobs response required")
    selected = [job for job in jobs["jobs"] if job.get("id") == refs["jobID"]]
    V.need(len(selected) == 1, "Qualification job identity is absent or ambiguous")
    job = selected[0]
    V.need(job.get("run_id") == run["id"] and job.get("run_attempt") == run["run_attempt"]
           and job.get("head_sha") == run["head_sha"] and job.get("status") == "completed"
           and job.get("conclusion") == "success" and "ubuntu-24.04" in job.get("labels", []),
           "Qualification is not the actual successful Linux job/attempt")
    V.need(roster.get("schema") == policy["rosterSchema"], "Original source report schema differs")
    kind = policy["format"]
    if kind != "restoration-summary":
        V.need(members(V, roster.get("files")) == rows, "Actual source report differs from manifest members")
    if kind == "outcomes-string-identities":
        V.need(roster.get("manifestSHA256") == policy["manifest"]
               and roster.get("privatePayloadsIncluded") is False, "Source materializer/recovery roster differs")
        identity(V, roster, run, strings=True)
        outcome = evidence.json(refs["outcomes"])
        V.need(outcome.get("schema") == policy["outcomesSchema"]
               and outcome.get("sourceOutcome") == outcome.get("guardOutcome") == "success",
               "Actual source or test step failed")
        identity(V, outcome, run, strings=True)
    elif kind == "credential-results":
        V.need(roster.get("sourceManifestSHA256") == policy["manifest"] and roster.get("status") == "PASS"
               and roster.get("sourceMembers") == len(rows) and roster.get("testDefinitions") == policy["tests"],
               "COLD source report did not pass")
        identity(V, roster, run, "commit")
        outcome = evidence.json(refs["results"])
        V.need(outcome.get("schema") == "sol-r13-credential-synthetic-test-results"
               and outcome.get("sourceManifestSHA256") == policy["manifest"] and outcome.get("status") == "PASS"
               and outcome.get("discovered") == outcome.get("executed") == outcome.get("passed") == policy["tests"]
               and all(outcome.get(key) == 0 for key in ("failures", "errors", "skipped", "expectedFailures", "unexpectedSuccesses"))
               and outcome.get("syntheticOnly") is True and outcome.get("nativeOperationsPerformed") is False,
               "Actual COLD tests did not all pass")
        identity(V, outcome, run, "commit")
        entries = outcome.get("outcomes")
        V.need(isinstance(entries, list) and len(entries) == policy["tests"]
               and len({item["test"] for item in entries}) == policy["tests"]
               and all(item.get("status") == "PASS" for item in entries), "COLD individual test outcomes differ")
    elif kind == "restoration-summary":
        identity(V, roster, run)
        V.need(roster.get("sourceManifestSHA256") == policy["manifest"]
               and roster.get("sourceMembers") == len(rows) and roster.get("expectedSyntheticTests") == policy["tests"]
               and roster.get("nativeInputsCreated") is False and roster.get("nativeVerdictCreated") is False,
               "Actual restoration source summary differs")
    elif kind == "historical-final-results":
        identity(V, roster, run, "commit")
        V.need(roster.get("manifestSHA256") == policy["manifest"], "Historical base validator source report differs")
        outcome = evidence.json(refs["outcomes"])
        identity(V, outcome, run)
        V.need(outcome.get("sourceRoster") == outcome.get("guards") == "success"
               and outcome.get("branch") == run["head_branch"], "Historical base qualification step failed")
        result = evidence.json(refs["results"])
        identity(V, result, run)
        V.need(result.get("testsRun") == policy["tests"] and result.get("successful") is True
               and all(result.get(key) == 0 for key in ("failures", "errors", "skipped", "expectedFailures", "unexpectedSuccesses")),
               "Historical base validator tests did not pass")
    elif kind == "r13-handoff-results":
        metadata = evidence.json(refs["runMetadata"])
        identity(V, metadata, run, "headSHA")
        V.need(metadata.get("schema") == "sol-github-qualification-context-r13"
               and metadata.get("workflow") == workflow and
               ("jobID" not in metadata or metadata["jobID"] == job["id"]), "Actual adapter metadata differs")
        V.need(roster.get("sourceManifestSHA256") == policy["manifest"] and roster.get("status") == "PASS",
               "Actual r13 adapter source report did not pass")
        result = evidence.json(refs["results"])
        V.need(result.get("schema") == "sol-r13-unittest-results"
               and result.get("expectedTests") == result.get("discoveredTests") == result.get("testsRun") == policy["tests"]
               and result.get("successful") is True
               and all(result.get(key) == [] for key in ("failures", "errors", "skipped", "expectedFailures", "unexpectedSuccesses")),
               "Actual r13 adapter tests did not all pass")
    else:
        raise V.InvalidReturn("Unsupported qualification artifact schema")
    log = evidence.raw[evidence.require(refs["log"])].decode("utf-8")
    V.need(len(re.findall(r"(?m)^Ran " + str(policy["tests"]) + r" tests? in .+$", log)) == 1
           and re.search(r"(?m)^OK\s*$", log) is not None
           and not re.search(r"(?m)^(?:FAILED|ERROR|FAIL:|ERROR:)", log), "Actual qualification log is not the required PASS")
    return {"sourceManifestSHA256": policy["manifest"], "sourceCommit": run["head_sha"],
            "runID": run["id"], "jobID": job["id"], "attempt": run["run_attempt"],
            "testsRun": policy["tests"], "kind": "source-qualification-only"}
