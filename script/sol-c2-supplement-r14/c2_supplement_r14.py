"""Source-pinned C2 supplement. Qualification and read-only candidate probing only."""
import argparse
import collections
import datetime
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import time
import unittest

sys.dont_write_bytecode = True

SOURCE_SCHEMA = "sol-c2-supplement-source-r14"
WORKFLOW = ".github/workflows/sol-c2-supplement-r14.yml"
REPOSITORY = "gustavomhss/hugr-orchestra"
BUN_VERSION = "1.3.14"
CONTROL_PINS = {
    "baselineError": ("fixtures/baseline/error.ts", 6369, "d49c3d7425b77e0bc9043a0669f2fbf3bbdf0505992b18c7389f291dd966f606"),
    "record": ("fixtures/baseline/record.ts", 150, "68d6c4f392f9b69b883ae0d25a09a5048ea552ff4a57d024fbb269e843c1ed7b"),
    "originalFourTests": ("retained/original-error.test.ts", 1619, "17dfd359d12c6ee4079a8f4aa1c434e63c2a39360b011fc9946b9a30597d3fb4"),
    "frozenN": ("retained/frozen-N-error.test.ts", 1995, "fb2ca976ab3d85590ed1307ddc24744c85e759b6939cae8b3322f7ea279e509d"),
    "diagnostic": ("retained/verify-candidate-diagnostic.sh", 13693, "e59952a97fc550881ef662ac1661057abaf180c1e7297f0cd0bd0b240a2f7e0a"),
    "executionIntent": ("retained/execution-intent.txt", 23842, "d3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80"),
}
LIMIT = 32 * 1024 * 1024

def need(condition, message):
    if not condition:
        raise ValueError(message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode()

def exact_json(raw):
    def pairs(items):
        value = {}
        for key, item in items:
            need(key not in value, "Duplicate JSON key: " + key)
            value[key] = item
        return value
    return json.loads(raw.decode("utf-8"), object_pairs_hook=pairs,
                      parse_constant=lambda value: (_ for _ in ()).throw(ValueError("Non-finite JSON")))

def fingerprint(info):
    return {"device": info.st_dev, "inode": info.st_ino, "mode": format(stat.S_IMODE(info.st_mode), "04o"),
            "uid": info.st_uid, "gid": info.st_gid, "nlink": info.st_nlink, "bytes": info.st_size,
            "mtimeNS": info.st_mtime_ns, "ctimeNS": info.st_ctime_ns}

def read_regular(path, expected_sha=None, expected_bytes=None):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, "Noncanonical input path: " + str(path))
    descriptor = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(descriptor, "rb") as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_uid == os.getuid()
             and 0 < before.st_size <= LIMIT, "Input is not a bounded owner regular single-link file")
        raw = stream.read(LIMIT + 1)
        after = os.fstat(stream.fileno())
    need(fingerprint(before) == fingerprint(after) == fingerprint(path.lstat()) and len(raw) == before.st_size,
         "Input changed during read: " + str(path))
    digest = sha(raw)
    need(expected_sha is None or digest == expected_sha, "Input SHA256 differs: " + str(path))
    need(expected_bytes is None or len(raw) == expected_bytes, "Input size differs: " + str(path))
    return raw, {"path": str(path), **fingerprint(before), "sha256": digest}

def recheck(records):
    for name, expected in records.items():
        _, actual = read_regular(expected["path"], expected["sha256"], expected["bytes"])
        need(actual == expected, "Input metadata changed: " + name)

def save_new(path, raw, mode=0o600):
    path = Path(path)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(descriptor, "wb") as stream:
        stream.write(raw)
        stream.flush()
        os.fsync(stream.fileno())
        need(stat.S_IMODE(os.fstat(stream.fileno()).st_mode) == mode, "Exclusive output mode differs")
    directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(directory)
    finally:
        os.close(directory)

def fresh_directory(path):
    path = Path(path)
    need(path.is_absolute() and path.parent.resolve(strict=True) == path.parent, "Output parent must be canonical")
    os.mkdir(path, 0o700)
    need(path.resolve(strict=True) == path and stat.S_IMODE(path.stat().st_mode) == 0o700,
         "Output directory must be exclusive and private")
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
    return path

def host_context(qualification=False):
    need(sys.platform == "linux" and os.environ.get("RUNNER_OS") == "Linux"
         and os.environ.get("GITHUB_ACTIONS") == "true", "Actual Linux Actions environment required")
    need(os.environ.get("GITHUB_REPOSITORY") == REPOSITORY, "Actual repository differs")
    for name in ("GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"):
        need(re.fullmatch(r"[1-9][0-9]*", os.environ.get(name, "")) is not None, "Missing actual " + name)
    need(bool(os.environ.get("GITHUB_JOB")), "Actual job key/name required")
    if qualification:
        need(os.environ["GITHUB_JOB"] == "qualify" and
             os.environ.get("GITHUB_WORKFLOW_REF", "").startswith(REPOSITORY + "/" + WORKFLOW + "@"),
             "Qualification must run in its actual published workflow")
        need(re.fullmatch(r"[0-9a-f]{40}", os.environ.get("GITHUB_SHA", "")) is not None,
             "Actual source commit required")
    return {"schema": "sol-github-qualification-context-r13",
            "runID": int(os.environ["GITHUB_RUN_ID"]), "attempt": int(os.environ["GITHUB_RUN_ATTEMPT"]),
            "headSHA": os.environ.get("GITHUB_SHA"), "jobKey": os.environ["GITHUB_JOB"],
            "workflow": WORKFLOW if qualification else os.environ.get("GITHUB_WORKFLOW_REF"),
            "workflowName": os.environ.get("GITHUB_WORKFLOW"), "repository": REPOSITORY,
            "platform": "Linux", "numericJobIDClaimed": False}

def load_source(directory, expected):
    directory = Path(directory)
    raw, manifest_record = read_regular(directory / "source-manifest.json", expected)
    manifest = exact_json(raw)
    need(manifest.get("schema") == SOURCE_SCHEMA and manifest.get("entrypoint") == "c2_supplement_r14.py",
         "Supplement source contract differs")
    need(manifest.get("oracleCaseCount") == 2 and manifest.get("fixtureExecutionCount") == 3,
         "Supplement case/fixture contract differs")
    rows, files, records = manifest["files"], {}, {"source-manifest.json": manifest_record}
    need(isinstance(rows, list) and rows, "Empty source roster")
    for row in rows:
        name = row["path"]
        need(isinstance(name, str) and not name.startswith("/") and ".." not in Path(name).parts
             and name not in files and set(row) == {"path", "bytes", "sha256"}, "Invalid source roster member")
        value, record = read_regular(directory / name, row["sha256"], row["bytes"])
        files[name], records[name] = value, record
        if name.endswith(".py"):
            compile(value, name, "exec")
    for label, (name, size, digest) in CONTROL_PINS.items():
        need(len(files[name]) == size and sha(files[name]) == digest, "Historical control changed: " + label)
    for name, expected_blob in (
        ("fixtures/baseline/error.ts", "e1efeec56ffc06ecfadfd902911f1a42d6de13fd"),
        ("fixtures/baseline/record.ts", "495927463b2855662ee516ca7c9a63c341d2ad25"),
        ("retained/original-error.test.ts", "58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17"),
        ("retained/frozen-N-error.test.ts", "d5acaeaed47de9a5500bd62c9887c506f7180ba8"),
    ):
        value = files[name]
        need(hashlib.sha1(b"blob " + str(len(value)).encode() + b"\0" + value).hexdigest() == expected_blob,
             "Retained primary Git blob differs: " + name)
    base = files["fixtures/baseline/error.ts"]
    anchor = b"  const text = String(error)\n"
    replacement = b'  let text: string\n  try {\n    text = String(error)\n  } catch {\n    text = ""\n  }\n'
    need(base.count(anchor) == 1 and files["fixtures/narrow/error.ts"] == base.replace(anchor, replacement),
         "Narrow illustrative fixture is not the exact one-anchor replacement")
    begin = b"export function errorMessage(error: unknown): string {\n"
    end = b"\n}\n\nexport function errorData(error: unknown) {"
    need(base.count(begin) == base.count(end) == 1, "Broad mutant function anchors differ")
    start, stop = base.index(begin) + len(begin), base.index(end)
    body = b"\n".join((b"  " + line) if line else line for line in base[start:stop].split(b"\n"))
    broad = base[:start] + b"  try {\n" + body + b"\n  } catch {\n    return errorFormat(error)\n  }" + base[stop:]
    need(files["fixtures/broad/error.ts"] == broad, "Broad mutant changed more than the entire errorMessage wrapper")
    for variant in ("narrow", "broad"):
        need(files["fixtures/" + variant + "/record.ts"] == files["fixtures/baseline/record.ts"],
             "Record helper differs across fixtures")
    original, frozen = files["retained/original-error.test.ts"], files["retained/frozen-N-error.test.ts"]
    need(original.endswith(b"})\n") and frozen.startswith(original[:-3]) and
         original.count(b'  test("') == 4 and frozen.count(b'  test("') == 5,
         "Original four cases are not retained verbatim in frozen N")
    return {"directory": directory, "manifest": manifest, "manifestRaw": raw,
            "manifestSHA256": expected, "files": files, "records": records}

def run_oracle(context, error_file, record_file, expected_error_sha, output, *, retained=None):
    output = fresh_directory(output)
    error_file, record_file = Path(error_file), Path(record_file)
    need(error_file.name == "error.ts" and record_file == error_file.parent / "record.ts",
         "Actual supplied source/helper placement differs")
    error_raw, error_record = read_regular(error_file, expected_error_sha)
    record_raw, record_record = read_regular(record_file, CONTROL_PINS["record"][2], CONTROL_PINS["record"][1])
    inputs = {"error": error_record, "record": record_record, **(retained or {})}
    oracle = context["directory"] / "oracle.ts"
    _, oracle_record = read_regular(oracle, context["records"]["oracle.ts"]["sha256"])
    need(oracle_record == context["records"]["oracle.ts"], "Qualified oracle metadata changed")
    copies = fresh_directory(output / "module")
    save_new(copies / "error.ts", error_raw, 0o400)
    save_new(copies / "record.ts", record_raw, 0o400)
    copied = {}
    for key, raw in (("error", error_raw), ("record", record_raw)):
        copied_raw, copied[key] = read_regular(copies / (key + ".ts"), sha(raw), len(raw))
        need(copied_raw == raw and copied[key]["mode"] == "0400" and
             (copied[key]["device"], copied[key]["inode"]) != (inputs[key]["device"], inputs[key]["inode"]),
             "Executable readonly copy is not exact and independent")
    bun, bwrap = shutil.which("bun"), shutil.which("bwrap")
    need(bun and bwrap, "Verified provisioned Bun and bubblewrap are required")
    bun, bwrap = str(Path(bun).resolve(strict=True)), str(Path(bwrap).resolve(strict=True))
    argv = [bwrap, "--unshare-all", "--unshare-user", "--disable-userns", "--die-with-parent",
            "--new-session", "--cap-drop", "ALL", "--ro-bind", "/", "/",
            "--ro-bind", str(oracle), str(oracle),
            "--ro-bind", str(copies / "error.ts"), str(copies / "error.ts"),
            "--ro-bind", str(copies / "record.ts"), str(copies / "record.ts"),
            "--dev", "/dev", "--proc", "/proc",
            "--perms", "1777", "--tmpfs", "/dev/shm", "--clearenv", "--setenv", "PATH", "/usr/bin:/bin",
            "--setenv", "TMPDIR", "/dev/shm", "--setenv", "BUN_RUNTIME_TRANSPILER_CACHE_PATH", "0",
            "--chdir", "/dev/shm", "--", bun, "--no-env-file", str(oracle),
            str(copies / "error.ts"), str(copies / "record.ts")]
    attempted_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
    save_new(output / "attempt.json", encoded({"schema": "sol-c2-supplement-attempt-r14",
             "sourceManifestSHA256": context["manifestSHA256"], "startedAt": attempted_at,
             "suppliedSources": inputs, "executedCopies": copied, "argv": argv, "retryBudget": 0}))
    try:
        result = subprocess.run(argv, cwd=output, env={"PATH": os.environ.get("PATH", "/usr/bin:/bin")},
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=40, close_fds=True)
    except subprocess.TimeoutExpired as error:
        save_new(output / "stdout.raw", error.stdout or b"")
        save_new(output / "stderr.raw", error.stderr or b"")
        recheck(inputs)
        recheck(copied)
        recheck(context["records"])
        raise ValueError("Supplement oracle timed out; attempt retained; no retry")
    save_new(output / "stdout.raw", result.stdout)
    save_new(output / "stderr.raw", result.stderr)
    recheck(inputs)
    recheck(copied)
    recheck(context["records"])
    need(result.returncode in (0, 1) and 0 < len(result.stdout) < 65536,
         "Oracle did not return its bounded behavioral result")
    value = exact_json(result.stdout)
    need(value.get("schema") == "sol-c2-supplement-oracle-r14" and
         value.get("platform") == "linux" and value.get("bunVersion") == BUN_VERSION and
         value.get("readonlyFilesystem") is True and value.get("suppliedSourcesUnchanged") is True,
         "Oracle infrastructure/source identity failed")
    need(value["suppliedSources"] == {name: {"bytes": item["bytes"], "sha256": item["sha256"]}
                                      for name, item in copied.items()}, "Executed input bytes differ from acquired originals")
    need(value.get("caseCount") == 2 and [item.get("id") for item in value["cases"]] ==
         ["top-message-getter", "nested-message-getter"], "Oracle case roster differs")
    need((result.returncode == 0) == (value.get("outcome") == "PASS"), "Oracle exit/outcome differs")
    observation = {"schema": "sol-c2-supplement-observation-r14",
                   "sourceManifestSHA256": context["manifestSHA256"], "startedAt": attempted_at,
                   "completedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
                   "executionContext": host_context(), "suppliedSourcesBefore": inputs,
                   "suppliedSourcesAfter": inputs, "executedCopies": copied, "oracle": value,
                   "returnCode": result.returncode, "outcome": value["outcome"],
                   "stdout": {"bytes": len(result.stdout), "sha256": sha(result.stdout)},
                   "stderr": {"bytes": len(result.stderr), "sha256": sha(result.stderr)},
                   "sourceAndMetadataPreserved": True, "historicalBNExecuted": False,
                   "nativeCandidateCAttested": False, "nativeAuthorityCreated": False}
    save_new(output / "observation.json", encoded(observation))
    return observation

def load_module(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module

def qualify(context, output):
    execution = host_context(True)
    output = fresh_directory(output)
    save_new(output / "source-manifest.json", context["manifestRaw"])
    context_raw = encoded({**execution, "sourceManifestSHA256": context["manifestSHA256"],
                           "qualificationKind": "supplemental-C2-oracle-and-mutation-only"})
    save_new(output / "qualification-context.json", context_raw)
    save_new(output / "run-metadata.json", context_raw)
    save_new(output / "source-roster.json", encoded({
        "schema": "sol-r13-source-roster", "sourceManifestSHA256": context["manifestSHA256"],
        "sourceCommit": execution["headSHA"], "runID": execution["runID"], "attempt": execution["attempt"],
        "files": context["manifest"]["files"], "compiledPythonSources": True, "status": "PASS",
        "nativeOperationPerformed": False, "historicalBNExecuted": False}))
    tests = load_module(context["directory"] / "test_c2_supplement_r14.py", "sol_c2_qualification_tests")
    tests.configure(context, output)
    suite = unittest.defaultTestLoader.loadTestsFromModule(tests)
    count = suite.countTestCases()
    need(count == context["manifest"]["testCount"], "Actual discovered test count differs")
    class RecordedResult(unittest.TextTestResult):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, **kwargs)
            self.observed, self.started = {}, {}
        def startTest(self, test):
            super().startTest(test)
            self.started[test.id()] = time.perf_counter()
            self.observed[test.id()] = {"id": test.id(), "status": "RUNNING"}
        def mark(self, test, status):
            self.observed[test.id()]["status"] = status
        def addSuccess(self, test):
            super().addSuccess(test)
            self.mark(test, "PASS")
        def addFailure(self, test, error):
            super().addFailure(test, error)
            self.mark(test, "FAIL")
        def addError(self, test, error):
            super().addError(test, error)
            self.mark(test, "ERROR")
        def addSkip(self, test, reason):
            super().addSkip(test, reason)
            self.mark(test, "SKIP")
        def addExpectedFailure(self, test, error):
            super().addExpectedFailure(test, error)
            self.mark(test, "EXPECTED_FAILURE")
        def addUnexpectedSuccess(self, test):
            super().addUnexpectedSuccess(test)
            self.mark(test, "UNEXPECTED_SUCCESS")
        def addSubTest(self, test, subtest, error):
            super().addSubTest(test, subtest, error)
            if error is not None:
                self.mark(test, "FAIL" if issubclass(error[0], test.failureException) else "ERROR")
        def stopTest(self, test):
            self.observed[test.id()]["durationSeconds"] = time.perf_counter() - self.started[test.id()]
            super().stopTest(test)
    stream = io.StringIO()
    result = unittest.TextTestRunner(stream=stream, verbosity=2, resultclass=RecordedResult).run(suite)
    individual = list(result.observed.values())
    counts = dict(collections.Counter(row["status"] for row in individual))
    passed = (result.wasSuccessful() and result.testsRun == count == len(individual) and counts == {"PASS": count}
              and not result.skipped and not result.expectedFailures and not result.unexpectedSuccesses)
    standard = {
        "schema": "sol-r13-unittest-results", "expectedTests": count, "discoveredTests": count,
        "testsRun": result.testsRun, "successful": passed,
        "failures": [{"id": test.id(), "traceback": trace} for test, trace in result.failures],
        "errors": [{"id": test.id(), "traceback": trace} for test, trace in result.errors],
        "skipped": [{"id": test.id(), "reason": reason} for test, reason in result.skipped],
        "expectedFailures": [{"id": test.id(), "traceback": trace} for test, trace in result.expectedFailures],
        "unexpectedSuccesses": [test.id() for test in result.unexpectedSuccesses], "nativeOperationPerformed": False,
    }
    save_new(output / "test-results.json", encoded(standard))
    save_new(output / "test-outcomes.json", encoded({
        "schema": "sol-r13-unittest-outcomes", "tests": individual, "counts": counts}))
    log = stream.getvalue().encode()
    save_new(output / "tests.log", log)
    print(stream.getvalue(), end="")
    recheck(context["records"])
    results = {"schema": "sol-r13-unittest-results", "qualificationKind": "supplemental-C2-oracle-and-mutation-only",
               "sourceManifestSHA256": context["manifestSHA256"], "sourceCommit": execution["headSHA"],
               "discoveredTests": count, "testsRun": result.testsRun, "failures": len(result.failures),
               "errors": len(result.errors), "skipped": len(result.skipped), "successful": passed,
               "oracleCaseCountPerFixture": 2, "fixtureExecutionCount": 3,
               "expectedFixtures": {"baseline": "PASS", "narrow": "PASS", "broad": "FAIL"},
               "actualFixtureOutcomes": tests.OBSERVED_FIXTURES,
               "historicalBNExecuted": False, "liveCandidateCClaimed": False,
               "retainedControlHashes": {label: {"bytes": size, "sha256": digest}
                                        for label, (name, size, digest) in CONTROL_PINS.items()},
               "sourceAndMetadataPreserved": True}
    save_new(output / "qualification-results.json", encoded(results))
    return 0 if passed else 1

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-dir", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--source-manifest-sha256", required=True)
    commands = parser.add_subparsers(dest="command", required=True)
    q = commands.add_parser("qualify")
    q.add_argument("--out", type=Path, required=True)
    candidate = commands.add_parser("candidate-probe")
    for name in ("held", "attestation", "diagnostic", "qualification-readback"):
        candidate.add_argument("--" + name + "-file", type=Path, required=True)
        candidate.add_argument("--" + name + "-sha256", required=True)
    candidate.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    need(re.fullmatch(r"[0-9a-f]{64}", args.source_manifest_sha256) is not None, "Exact source manifest pin required")
    context = load_source(args.source_dir, args.source_manifest_sha256)
    if args.command == "qualify":
        return qualify(context, args.out)
    host_context()
    candidate_module = load_module(context["directory"] / "candidate_gate_r14.py", "sol_c2_candidate_gate")
    return candidate_module.probe(context, args, sys.modules[__name__])

if __name__ == "__main__":
    raise SystemExit(main())
