"""Data-only assembly and validation of actual acquired C2 source qualification."""
import argparse
import base64
import io
import json
import stat
import zipfile
from pathlib import Path
import re

SCHEMA = "sol-c2-source-qualification-r14"
WORKFLOW = ".github/workflows/sol-c2-supplement-r14.yml"
REPOSITORY = "gustavomhss/hugr-orchestra"
NAMES = ("sourceManifest", "run", "job", "artifact", "context", "sourceRoster", "results", "acquisitionReadback")

def need(condition, message):
    if not condition:
        raise ValueError("C2 qualification: " + message)

def acquisition_projection(evidence, archive, *, decode=json.loads):
    import hashlib
    digest = lambda raw: hashlib.sha256(raw).hexdigest()
    need(set(archive) == {"bytes", "sha256", "base64"} and type(archive["bytes"]) is int and
         0 < archive["bytes"] <= 32 * 1024 * 1024, "invalid acquired ZIP descriptor")
    archive_raw = base64.b64decode(archive["base64"], validate=True)
    need(len(archive_raw) == archive["bytes"] and digest(archive_raw) == archive["sha256"],
         "actual acquired ZIP bytes/hash differ")
    raw = {name: base64.b64decode(item["base64"], validate=True) for name, item in evidence.items()}
    members = {}
    with zipfile.ZipFile(io.BytesIO(archive_raw)) as bundle:
        infos = bundle.infolist()
        names = [info.filename for info in infos]
        need(len(names) == len(set(names)) and len(names) <= 256 and
             sum(info.file_size for info in infos) <= 32 * 1024 * 1024, "ZIP roster/size differs")
        for info in infos:
            path = Path(info.filename)
            need(not path.is_absolute() and ".." not in path.parts and
                 stat.S_IFMT(info.external_attr >> 16) != stat.S_IFLNK, "unsafe archive member")
        for name, member in (("sourceManifest", "source-manifest.json"), ("context", "qualification-context.json"),
                             ("sourceRoster", "source-roster.json"), ("results", "qualification-results.json")):
            need(names.count(member) == 1 and bundle.read(member) == raw[name],
                 "raw acquired archive member differs: " + member)
            members[member] = {"bytes": len(raw[name]), "sha256": digest(raw[name])}
    run, job, artifact = (decode(raw[name]) for name in ("run", "job", "artifact"))
    return {"schema": "sol-c2-verified-acquisition-projection-r14", "runID": run["id"], "jobID": job["id"],
            "attempt": run["run_attempt"], "sourceCommit": run["head_sha"],
            "sourceManifestSHA256": digest(raw["sourceManifest"]), "artifactID": artifact["id"],
            "artifactArchive": {"bytes": archive["bytes"], "sha256": archive["sha256"]},
            "members": members, "parentAcquisitionReadbackSHA256": digest(raw["acquisitionReadback"])}

def validate(value, expected_manifest_sha, *, decode=json.loads):
    import hashlib
    digest = lambda raw: hashlib.sha256(raw).hexdigest()
    need(value.get("schema") == SCHEMA and value.get("sourceManifestSHA256") == expected_manifest_sha,
         "source qualification schema/manifest differs")
    need(set(value["evidence"]) == set(NAMES), "acquired evidence roster differs")
    evidence = {}
    for name in NAMES:
        item = value["evidence"][name]
        need(set(item) == {"bytes", "sha256", "base64"} and type(item["bytes"]) is int and
             0 < item["bytes"] <= 32 * 1024 * 1024, "invalid raw evidence descriptor")
        raw = base64.b64decode(item["base64"], validate=True)
        need(len(raw) == item["bytes"] and digest(raw) == item["sha256"], "raw evidence digest differs: " + name)
        evidence[name] = decode(raw)
    manifest, run, job, artifact, context, roster, results, acquisition = (evidence[name] for name in NAMES)
    need(value["evidence"]["sourceManifest"]["sha256"] == expected_manifest_sha and
         manifest.get("schema") == "sol-c2-supplement-source-r14" and
         manifest.get("entrypoint") == "c2_supplement_r14.py" and manifest.get("oracleCaseCount") == 2 and
         manifest.get("fixtureExecutionCount") == 3, "actual qualified source manifest differs")
    commit = run.get("head_sha")
    need(isinstance(commit, str) and re.fullmatch(r"[0-9a-f]{40}", commit) is not None and
         type(run.get("id")) is int and run["id"] > 0 and type(run.get("run_attempt")) is int and run["run_attempt"] > 0 and
         run.get("status") == "completed" and run.get("conclusion") == "success" and
         run.get("path", "").split("@", 1)[0] == WORKFLOW, "actual source workflow did not complete successfully")
    need(type(job.get("id")) is int and job["id"] > 0 and job.get("run_id") == run["id"] and
         job.get("run_attempt") == run["run_attempt"] and job.get("head_sha") == commit and job.get("name") == "qualify" and
         job.get("status") == "completed" and job.get("conclusion") == "success" and
         "ubuntu-24.04" in job.get("labels", []) and job.get("runner_group_name") == "GitHub Actions",
         "actual qualified job is not successful hosted Linux")
    need(context.get("schema") == "sol-github-qualification-context-r13" and
         context.get("runID") == run["id"] and context.get("attempt") == run["run_attempt"] and
         context.get("headSHA") == commit and context.get("jobKey") == "qualify" and
         context.get("workflow") == WORKFLOW and context.get("repository") == REPOSITORY and
         context.get("platform") == "Linux" and context.get("sourceManifestSHA256") == expected_manifest_sha,
         "actual artifact context differs from API run/job/source")
    need(roster.get("schema") == "sol-r13-source-roster" and roster.get("status") == "PASS" and
         roster.get("sourceManifestSHA256") == expected_manifest_sha and roster.get("sourceCommit") == commit and
         roster.get("runID") == run["id"] and roster.get("attempt") == run["run_attempt"] and
         roster.get("files") == manifest["files"] and roster.get("compiledPythonSources") is True and
         roster.get("nativeOperationPerformed") is False and roster.get("historicalBNExecuted") is False,
         "actual source roster differs")
    need(results.get("schema") == "sol-r13-unittest-results" and
         results.get("qualificationKind") == "supplemental-C2-oracle-and-mutation-only" and
         results.get("sourceManifestSHA256") == expected_manifest_sha and results.get("sourceCommit") == commit and
         results.get("discoveredTests") == results.get("testsRun") == manifest["testCount"] and
         results.get("failures") == results.get("errors") == results.get("skipped") == 0 and
         results.get("successful") is True and results.get("sourceAndMetadataPreserved") is True and
         results.get("historicalBNExecuted") is False and results.get("liveCandidateCClaimed") is False and
         results.get("fixtureExecutionCount") == 3 and results.get("oracleCaseCountPerFixture") == 2,
         "actual source qualification tests failed or changed scope")
    retained = {"baselineError":{"bytes":6369,"sha256":"d49c3d7425b77e0bc9043a0669f2fbf3bbdf0505992b18c7389f291dd966f606"},"record":{"bytes":150,"sha256":"68d6c4f392f9b69b883ae0d25a09a5048ea552ff4a57d024fbb269e843c1ed7b"},"originalFourTests":{"bytes":1619,"sha256":"17dfd359d12c6ee4079a8f4aa1c434e63c2a39360b011fc9946b9a30597d3fb4"},"frozenN":{"bytes":1995,"sha256":"fb2ca976ab3d85590ed1307ddc24744c85e759b6939cae8b3322f7ea279e509d"},"diagnostic":{"bytes":13693,"sha256":"e59952a97fc550881ef662ac1661057abaf180c1e7297f0cd0bd0b240a2f7e0a"},"executionIntent":{"bytes":23842,"sha256":"d3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80"}}
    need(results.get("retainedControlHashes") == retained, "original controls/intent retention proof differs")
    need(results.get("expectedFixtures") == {"baseline": "PASS", "narrow": "PASS", "broad": "FAIL"},
         "qualification fixture roles changed")
    actual = results["actualFixtureOutcomes"]
    need(set(actual) == {"baseline", "narrow", "broad"}, "actual executed fixture roster differs")
    for name, outcome in (("baseline", "PASS"), ("narrow", "PASS"), ("broad", "FAIL")):
        negative = name == "broad"
        observed = actual[name]
        need(observed.get("outcome") == outcome and observed.get("returnCode") == (1 if negative else 0),
             "actual fixture outcome differs: " + name)
        need([row["id"] for row in observed["cases"]] == ["top-message-getter", "nested-message-getter"],
             "actual fixture case roster differs")
        for row in observed["cases"]:
            need(row == {"id": row["id"], "outcome": outcome, "formatExact": True, "formatThrew": False,
                         "formatGetterCalls": 0, "formatCoercionCalls": 0, "threw": not negative,
                         "sameSentinel": not negative, "getterCalls": 1, "coercionCalls": 0,
                         "returnedFormattedJSON": negative}, "negative control was generic failure or case facts differ")
    archive = value["artifactArchive"]
    need(set(archive) == {"bytes", "sha256", "base64"} and type(archive["bytes"]) is int and archive["bytes"] > 0 and
         re.fullmatch(r"[0-9a-f]{64}", archive["sha256"]) is not None and
         type(artifact.get("id")) is int and artifact["id"] > 0 and artifact.get("expired") is False and
         artifact.get("size_in_bytes") == archive["bytes"] and
         artifact.get("workflow_run", {}).get("id") == run["id"] and
         artifact.get("workflow_run", {}).get("head_sha") == commit and
         artifact.get("name") == "sol-c2-supplement-r14-" + str(run["id"]) + "-" + str(run["run_attempt"]),
         "actual acquired artifact identity differs")
    if artifact.get("digest") is not None:
        need(artifact["digest"] == "sha256:" + archive["sha256"], "API/archive SHA256 differs")
    need(isinstance(acquisition, dict) and bool(acquisition), "parent acquisition reference is absent")
    projected = acquisition_projection(value["evidence"], archive, decode=decode)
    need(value.get("acquisition") == projected, "verified acquired API/ZIP/member projection differs")
    return {"schema": SCHEMA, "sourceManifestSHA256": expected_manifest_sha, "sourceCommit": commit,
            "workflow": WORKFLOW, "repository": REPOSITORY, "runID": run["id"], "jobID": job["id"],
            "attempt": run["run_attempt"], "artifactID": artifact["id"], "artifactSHA256": archive["sha256"],
            "testCount": manifest["testCount"], "fixtureOutcomes": {"baseline": "PASS", "narrow": "PASS", "broad": "FAIL"},
            "acquisitionReadbackSHA256": value["evidence"]["acquisitionReadback"]["sha256"],
            "acquisition": projected,
            "historicalBNExecuted": False, "liveCandidateCClaimed": False}

def main():
    import c2_supplement_r14 as support
    parser = argparse.ArgumentParser(description="Data-only builder; inputs must come from root's actual qualified acquisition")
    parser.add_argument("--source-dir", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--source-manifest-sha256", required=True)
    for name in ("run", "job", "artifact", "context", "source-roster", "results", "acquisition-readback", "artifact-archive"):
        parser.add_argument("--" + name, type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    context = support.load_source(args.source_dir, args.source_manifest_sha256)
    evidence = {}
    records = {}
    paths = {"sourceManifest": args.source_dir / "source-manifest.json",
             "run": args.run, "job": args.job, "artifact": args.artifact, "context": args.context,
             "sourceRoster": args.source_roster, "results": args.results, "acquisitionReadback": args.acquisition_readback}
    for name, path in paths.items():
        raw, records[name] = support.read_regular(path)
        evidence[name] = {"bytes": len(raw), "sha256": support.sha(raw), "base64": base64.b64encode(raw).decode()}
    raw_archive, records["archive"] = support.read_regular(args.artifact_archive)
    value = {"schema": SCHEMA, "sourceManifestSHA256": context["manifestSHA256"], "evidence": evidence,
             "artifactArchive": {"bytes": len(raw_archive), "sha256": support.sha(raw_archive),
                                 "base64": base64.b64encode(raw_archive).decode()}}
    value["acquisition"] = acquisition_projection(value["evidence"], value["artifactArchive"], decode=support.exact_json)
    validate(value, context["manifestSHA256"], decode=support.exact_json)
    support.recheck(records)
    support.recheck(context["records"])
    support.save_new(args.out, support.encoded(value))
    print(str(args.out))

if __name__ == "__main__":
    main()
