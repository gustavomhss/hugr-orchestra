"""Qualify and bind the distinct successful-coercion oracle to an actual held candidate."""
import argparse
import ast
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import types

FROZEN = "ac7e0e1484331ada662a5aacb5dacfef635035a36b46726d4ed806d21ad5c77b"
GETTER = "d65770b50b2975067a2a8d4a634a70e5a96a47b0d4163d70534cc67016ba1c82"
GETTER_ENTRY = "542ce415ce585dfb82b5cd06ea473d1b6cb7ba56ff3444fc51b35297c7e108fc"
WORKFLOW = ".github/workflows/sol-control-addendum-r15.yml"
REPOSITORY = "gustavomhss/hugr-orchestra"
CONTROL_BRANCH = "sol-control-adendo"
ENTRY = "coercion_addendum_r15.py"
SCHEMA = "sol-control-addendum-source-r15"
RESULT = "sol-control-coercion-qualification-r15"
CANDIDATE = "sol-control-coercion-candidate-r15"
CASES = ("competing-throws", "competing-returns")
CONTROLS = (("narrow", "narrow", 0), ("to-string-first", "to-string-first", 1),
            ("value-of-first", "value-of-first", 1), ("double-string", "double-string", 1))


def need(ok, message):
    if not ok:
        raise ValueError("Coercion addendum: " + message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encode(value):
    return (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode()


def module(name, path, raw):
    value = types.ModuleType(name)
    value.__file__ = str(path)
    exec(compile(raw, str(path), "exec"), value.__dict__)
    return value


def function_source(raw, name):
    text = raw.decode("utf-8")
    nodes = [node for node in ast.parse(text).body if isinstance(node, ast.FunctionDef) and node.name == name]
    need(len(nodes) == 1, "unique qualified function required: " + name)
    return ast.get_source_segment(text, nodes[0])


def adapted_runner(support, frozen_raw):
    """Derive only the new oracle identity checks; sandbox and runner bytes stay unchanged."""
    original = function_source(frozen_raw, "run_oracle")
    changes = (("context[\"directory\"] / \"oracle.ts\"", "context[\"directory\"] / \"coercion_oracle.ts\"", 1),
               ("context[\"records\"][\"oracle.ts\"]", "context[\"records\"][\"coercion_oracle.ts\"]", 2),
               ("sol-c2-supplement-oracle-r14", "sol-c2-coercion-oracle-r15", 1),
               ('["top-message-getter", "nested-message-getter"]', '["competing-throws", "competing-returns"]', 1))
    adapted = original
    for before, after, count in changes:
        need(adapted.count(before) == count, "frozen sandbox adapter anchor differs")
        adapted = adapted.replace(before, after)
    restored = adapted
    for before, after, count in reversed(changes):
        need(restored.count(after) == count, "sandbox adapter reverse anchor differs")
        restored = restored.replace(after, before)
    need(restored == original, "sandbox changed outside explicit oracle identities")
    namespace = dict(vars(support))
    exec(compile(adapted, "<qualified-c2-coercion-adapter>", "exec"), namespace)
    return namespace["run_oracle"], {"originalRunnerSHA256": sha(frozen_raw),
        "originalFunctionSHA256": sha(original.encode()), "adapterSHA256": sha(adapted.encode()),
        "sandboxBodyChanged": False, "originalRunnerExecutedUnchanged": False}


def load_source(directory, expected, frozen_directory, getter_directory):
    directory, frozen_directory, getter_directory = map(Path, (directory, frozen_directory, getter_directory))
    entry_path = getter_directory / "typeerror_getter_r15.py"
    need(entry_path.is_absolute() and entry_path.resolve(strict=True) == entry_path, "physical getter entry required")
    getter_raw = entry_path.read_bytes()
    need(sha(getter_raw) == GETTER_ENTRY, "exact qualified getter loader required")
    getter = module("qualified_typeerror_getter_for_coercion", entry_path, getter_raw)
    old = getter.load_source(getter_directory, GETTER, frozen_directory)
    support, gate = old["support"], old["gate"]
    need(old["files"][entry_path.name] == getter_raw, "complete getter package identity differs")
    raw, manifest_record = support.read_regular(directory / "source-manifest.json", expected)
    manifest = support.exact_json(raw)
    need(manifest.get("schema") == SCHEMA and manifest.get("entrypoint") == ENTRY
         and manifest.get("frozenSourceManifestSHA256") == FROZEN
         and manifest.get("getterSourceManifestSHA256") == GETTER
         and manifest.get("qualificationWorkflow") == WORKFLOW
         and manifest.get("coercionControlCount") == len(CONTROLS) and manifest.get("oracleCaseCount") == len(CASES)
         and type(manifest.get("testCount")) is int and manifest["testCount"] > 0, "new source contract differs")
    files, records = {}, dict(old["records"])
    records["new:source-manifest.json"] = manifest_record
    for row in manifest["files"]:
        name = row["path"]
        relative = PurePosixPath(name)
        need(set(row) == {"path", "bytes", "sha256"} and not relative.is_absolute()
             and ".." not in relative.parts and str(relative) == name and name not in files
             and name != "source-manifest.json", "safe unique qualified source roster required")
        files[name], records["new:" + name] = support.read_regular(directory / name, row["sha256"], row["bytes"])
    need({ENTRY, "coercion_oracle.ts", "candidate_boundary_r15.py"} <= set(files) and Path(__file__).resolve() == directory / ENTRY
         and support.read_regular(directory / ENTRY, sha(files[ENTRY]))[0] == files[ENTRY],
         "running new qualified entry differs")
    anchor = b"    text = String(error)"
    narrow = old["frozen"]["files"]["fixtures/narrow/error.ts"]
    replacements = {"to-string-first": b"    text = String((error as { toString(): unknown }).toString())",
                    "value-of-first": b"    text = String((error as { valueOf(): unknown }).valueOf())",
                    "double-string": b"    text = String(error) + String(error)"}
    need(narrow.count(anchor) == 1, "unique frozen mutation anchor required")
    for fixture, replacement in replacements.items():
        prefix = "fixtures/" + fixture + "/"
        need({prefix + "error.ts", prefix + "record.ts", prefix + "fixturelineage.json"} <= set(files)
             and files[prefix + "error.ts"] == narrow.replace(anchor, replacement, 1)
             and files[prefix + "record.ts"] == old["frozen"]["files"]["fixtures/narrow/record.ts"],
             "mutation differs from exact frozen narrow anchor: " + fixture)
        lineage = support.exact_json(files[prefix + "fixturelineage.json"])
        counters = {"to-string-first": {"messageExact": False, "toStringCalls": "positive"},
                    "value-of-first": {"messageExact": False, "valueOfCalls": "positive"},
                    "double-string": {"messageExact": False, "symbolCalls": "greater-than-one"}}
        need(lineage.get("schema") == "sol-control-addendum-fixture-lineage-r15"
             and lineage.get("fixture") == fixture and lineage.get("executionPerformed") is False
             and lineage.get("sourceFixture") == "script/sol-c2-supplement-r14/fixtures/narrow"
             and lineage.get("changedFiles") == ["error.ts"] and lineage.get("unchangedFiles") == ["record.ts"]
             and lineage.get("sourceHashes") == {"error.ts": sha(narrow),
                 "record.ts": sha(old["frozen"]["files"]["fixtures/narrow/record.ts"]),
                 "sourceManifestSHA256": FROZEN}
             and lineage.get("fixtureHashes") == {"error.ts": sha(files[prefix + "error.ts"]),
                                                   "record.ts": sha(files[prefix + "record.ts"])}
             and lineage.get("replacement") == {"anchor": anchor.decode(), "anchorOccurrences": 1,
                 "file": "error.ts", "replacement": replacement.decode(),
                 "scope": "errorMessage coercion statement only"}
             and lineage.get("expectedCounterOutcome", {}).get("outcome") == "FAIL"
             and lineage.get("expectedCounterOutcome", {}).get("cases") == counters[fixture],
             "mutation lineage differs from actual qualified sources: " + fixture)
    records["coercion_oracle.ts"] = records["new:coercion_oracle.ts"]
    runner, adapter = adapted_runner(support, old["frozen"]["files"]["c2_supplement_r14.py"])
    boundary_adapter = module("qualified_control_candidate_boundary", directory / "candidate_boundary_r15.py",
                              files["candidate_boundary_r15.py"])
    support.recheck(records)
    return {"directory": directory, "manifest": manifest, "manifestRaw": raw, "manifestSHA256": expected,
            "files": files, "records": records, "support": support, "gate": gate, "getter": getter,
            "getterContext": old, "frozen": old["frozen"], "runOracle": runner, "adapter": adapter,
            "boundaryAdapter": boundary_adapter}


def bind_control_context(context, original_gate, checked_control_proof):
    gate, provenance = context["boundaryAdapter"].bind_candidate_boundary(
        original_gate, context["frozen"]["files"]["candidate_gate_r14.py"], checked_control_proof)
    getter_context = dict(context["getterContext"], gate=gate)
    return gate, dict(context, gate=gate, getterContext=getter_context), provenance


def qualified_case(result, return_code, fixture):
    need(result.get("schema") == "sol-c2-coercion-oracle-r15"
         and result.get("scope") == "successful-String-once-with-competing-named-methods"
         and result.get("platform") == "linux" and result.get("bunVersion") == "1.3.14"
         and result.get("readonlyFilesystem") is True and result.get("suppliedSourcesUnchanged") is True
         and result.get("caseCount") == 2 and [x.get("id") for x in result["cases"]] == list(CASES)
         and result.get("outcome") == ("PASS" if return_code == 0 else "FAIL")
         and all(result.get(k) is False for k in ("historicalBNExecuted", "nativeCandidateCAttested", "nativeAuthorityCreated")),
         "exact new oracle scope and result required")
    for case in result["cases"]:
        need(case.get("formatExact") is True and case.get("formatThrew") is False
             and all(case.get(k) == 0 for k in ("formatSymbolCalls", "formatToStringCalls", "formatValueOfCalls"))
             and case.get("inputUnchanged") is True
             and all(type(case.get(k)) is int and case[k] >= 0 for k in ("symbolCalls", "toStringCalls", "valueOfCalls"))
             and isinstance(case.get("symbolHints"), list) and len(case["symbolHints"]) == case["symbolCalls"]
             and all(hint in ("string", "number", "default") for hint in case["symbolHints"])
             and type(case.get("messageExact")) is bool and type(case.get("messageThrew")) is bool,
             "case counters or format/input integrity differ")
        passed = (case["messageExact"] is True and case["messageThrew"] is False
                  and case["symbolCalls"] == 1 and case["symbolHints"] == ["string"]
                  and case["toStringCalls"] == case["valueOfCalls"] == 0)
        need(case.get("outcome") == ("PASS" if passed else "FAIL"), "case outcome differs from actual counters")
        if fixture == "to-string-first":
            need(case["toStringCalls"] > 0, "negative control did not call toString")
        if fixture == "value-of-first":
            need(case["valueOfCalls"] > 0, "negative control did not call valueOf")
        if fixture == "double-string":
            need(case["symbolCalls"] > 1, "negative control did not coerce twice")
        need(passed == (return_code == 0), "control failed for another reason")


def read_observation(context, evidence, source_sha, return_code, host, fixture, *, error_path=None):
    """Reuse all old receipt checks with a clearly attributed new validation composition."""
    getter = context["getter"]
    original = function_source(context["getterContext"]["files"]["typeerror_getter_r15.py"], "read_observation")
    before = 'Path(mounts[0]["path"]).name == "oracle.ts"'
    after = 'Path(mounts[0]["path"]).name == "coercion_oracle.ts"'
    need(original.count(before) == 1, "unique frozen receipt validation anchor required")
    adapted = original.replace(before, after, 1)
    namespace = dict(vars(getter), oracle_context=lambda value, variant: value,
                     qualified_case=lambda value, code: qualified_case(value, code, fixture))
    exec(compile(adapted, "<qualified-c2-coercion-observation-adapter>", "exec"), namespace)
    observation = namespace["read_observation"](context, "coercion", evidence, source_sha, return_code, host,
                                                 error_path=error_path)
    result_raw = getter.unasset(evidence["stdout"])
    qualified_case(context["support"].exact_json(result_raw), return_code, fixture)
    return observation, {"originalFunctionSHA256": sha(original.encode()), "adapterSHA256": sha(adapted.encode())}


def subject(context, fixture):
    if fixture == "narrow":
        root = context["frozen"]
    else:
        root = context
    name = "fixtures/" + fixture + "/error.ts"
    need(name in root["files"] and "fixtures/" + fixture + "/record.ts" in root["files"],
         "qualified control fixture absent: " + fixture)
    need(root["files"]["fixtures/" + fixture + "/record.ts"] == context["frozen"]["files"]["fixtures/narrow/record.ts"],
         "control helper differs from frozen record")
    return root["directory"] / name, sha(root["files"][name])


def qualify(context, output):
    support, getter = context["support"], context["getter"]
    host = support.host_context()
    need(os.environ.get("GITHUB_JOB") == "qualify" and os.environ.get("GITHUB_WORKFLOW_REF", "").startswith(REPOSITORY + "/" + WORKFLOW + "@")
         and re.fullmatch("[a-f0-9]{40}", os.environ.get("GITHUB_SHA", "")), "actual Linux qualification workflow required")
    identity = {"runID": host["runID"], "attempt": host["attempt"], "headSHA": os.environ["GITHUB_SHA"]}
    output = support.fresh_directory(output)
    controls = {}
    for name, fixture, expected in CONTROLS:
        error, pin = subject(context, fixture)
        target = output / name
        context["runOracle"](context, error, error.with_name("record.ts"), pin, target)
        evidence = getter.observation_assets(target)
        observation, validation_adapter = read_observation(context, evidence, pin, expected, identity, fixture, error_path=error)
        controls[name] = {"fixture": fixture, "expectedReturnCode": expected, "subjectSHA256": pin,
                          "evidence": evidence, "observationAdapter": validation_adapter}
    support.recheck(context["records"])
    result = {"schema": RESULT, "sourceManifestSHA256": context["manifestSHA256"],
              "frozenSourceManifestSHA256": FROZEN, "getterSourceManifestSHA256": GETTER,
              "executionContext": dict(host, workflow=WORKFLOW, **identity), "adapter": context["adapter"],
              "controls": controls, "outcome": "PASS", "historicalBNExecuted": False,
              "liveCandidateClaimed": False, "nativeAuthorityCreated": False}
    support.save_new(output / "coercion-qualification-results.json", encode(result))
    return result


def verify_qualification(context, qualification, observed_run, observed_jobs):
    support = context["support"]
    readback = support.exact_json(qualification) if type(qualification) is bytes else qualification
    need(type(qualification) is not bytes or qualification == encode(readback), "canonical qualification required")
    identity = {"runID": observed_run["id"], "attempt": observed_run["run_attempt"], "headSHA": observed_run["head_sha"]}
    jobs = [job for job in observed_jobs["jobs"] if job.get("name") == "qualify"]
    need(len(jobs) == 1, "one actual qualify job required")
    job = jobs[0]
    need(observed_run["repository"]["full_name"] == REPOSITORY and observed_run["head_branch"] == CONTROL_BRANCH
         and observed_run["path"].split("@", 1)[0] == WORKFLOW
         and observed_run["conclusion"] == job["conclusion"] == "success"
         and observed_run["status"] == job["status"] == "completed" and "ubuntu-24.04" in job["labels"]
         and job["runner_group_name"] == "GitHub Actions" and job["run_id"] == identity["runID"]
         and job["run_attempt"] == identity["attempt"] and job["head_sha"] == identity["headSHA"]
         and type(job["id"]) is int and job["id"] > 0 and re.fullmatch("[0-9a-f]{40}", identity["headSHA"]),
         "actual successful hosted qualification required")
    metadata = readback["executionContext"]
    need(readback.get("schema") == RESULT and readback.get("outcome") == "PASS"
         and readback.get("sourceManifestSHA256") == context["manifestSHA256"]
         and readback.get("frozenSourceManifestSHA256") == FROZEN and readback.get("getterSourceManifestSHA256") == GETTER
         and readback.get("adapter") == context["adapter"]
         and all(readback.get(k) is False for k in ("historicalBNExecuted", "liveCandidateClaimed", "nativeAuthorityCreated"))
         and metadata.get("workflow") == WORKFLOW and metadata.get("jobKey") == "qualify"
         and metadata.get("repository") == REPOSITORY and metadata.get("platform") == "Linux"
         and all(metadata.get(k) == v for k, v in identity.items()), "qualification origin differs")
    controls = readback["controls"]
    need(set(controls) == {name for name, _, _ in CONTROLS}, "exact control roster required")
    for name, fixture, expected in CONTROLS:
        item = controls[name]
        path, pin = subject(context, fixture)
        need(set(item) == {"fixture", "expectedReturnCode", "subjectSHA256", "evidence", "observationAdapter"}
             and (item["fixture"], item["expectedReturnCode"], item["subjectSHA256"]) == (fixture, expected, pin),
             "control binding differs")
        _, adapter = read_observation(context, item["evidence"], pin, expected, identity, fixture)
        need(item["observationAdapter"] == adapter, "observation adapter differs")
    return {"schema": "sol-control-coercion-qualified-source-r15", **identity, "jobID": job["id"],
            "sourceManifestSHA256": context["manifestSHA256"], "frozenSourceManifestSHA256": FROZEN,
            "getterSourceManifestSHA256": GETTER, "readbackSHA256": sha(encode(readback)),
            "adapter": context["adapter"], "controlCount": len(controls), "outcome": "PASS"}


def bound_qualification(context, bundle):
    need(set(bundle) == {"readback", "run", "jobs"}, "complete acquired qualification required")
    getter, support = context["getter"], context["support"]
    return verify_qualification(context, getter.unasset(bundle["readback"]),
        support.exact_json(getter.unasset(bundle["run"])), support.exact_json(getter.unasset(bundle["jobs"])))


def verify_probe(context, receipt, original_held_raw, current_held_raw, attestation_raw,
                 qualification_proof, getter_receipt_raw, getter_qualification_proof):
    support, gate, getter = context["support"], context["gate"], context["getter"]
    qualified = bound_qualification(context, qualification_proof)
    old = getter.verify_probe(context["getterContext"], support.exact_json(getter_receipt_raw),
                              original_held_raw, current_held_raw, attestation_raw, getter_qualification_proof)
    attestation = support.exact_json(attestation_raw)
    held_sha = sha(original_held_raw)
    original = gate.native_boundary(support.exact_json(original_held_raw), attestation, held_sha)
    current = gate.native_boundary(support.exact_json(current_held_raw), attestation, held_sha)
    need(receipt.get("schema") == CANDIDATE and receipt.get("outcome") == "PASS"
         and receipt.get("sourceQualification") == qualified and receipt.get("boundary") == original == current
         and receipt.get("getterProof") == old and receipt.get("getterReceiptSHA256") == sha(getter_receipt_raw)
         and receipt.get("getterQualificationSHA256") == sha(encode(getter_qualification_proof))
         and receipt.get("nativeAuthorityCreated") is False and receipt.get("cPublished") is False
         and receipt.get("attestationSHA256") == sha(attestation_raw), "candidate and separate getter proof differ")
    checkout = receipt["checkoutBefore"]
    need(checkout == receipt["checkoutAfter"] and checkout["checkout"] == current["attestationCheckout"]
         and checkout["head"] == current["attestationCommit"] and checkout["tree"] == current["resultTree"],
         "attestation checkout changed")
    host = {key: int(current["host"][key]) for key in ("runID", "attempt")}
    observation, adapter = read_observation(context, receipt["evidence"], current["candidateSourceSHA256"], 0, host,
        "candidate", error_path=Path(current["attestationCheckout"]) / gate.ERROR_PATH)
    need(adapter == receipt["observationAdapter"], "candidate observation adapter differs")
    supplied = observation["suppliedSourcesBefore"]
    need(supplied["error"] == checkout["files"][gate.ERROR_PATH]
         and supplied["record"] == checkout["files"][gate.RECORD_PATH]
         and supplied["frozenN"] == checkout["files"][gate.TEST_PATH]
         and supplied["frozenN"]["sha256"] == gate.FROZEN_SHA256
         and supplied["diagnostic"]["sha256"] == gate.DIAGNOSTIC_SHA256
         and supplied["held"]["sha256"] == held_sha and supplied["attestation"]["sha256"] == sha(attestation_raw)
         and supplied["hostJobPin"]["sha256"] == receipt["hostJobPinSHA256"], "candidate retained inputs differ")
    job_raw = getter.unasset(receipt["hostJobPin"])
    need(sha(job_raw) == receipt["hostJobPinSHA256"] and job_raw.decode().strip() == str(current["host"]["jobID"]),
         "actual host job pin differs")
    return {"schema": "sol-control-coercion-before-c-publication-r15", "outcome": "PASS", "boundary": current,
            "receiptSHA256": sha(support.encoded(receipt)), "sourceQualification": qualified,
            "getterProof": old, "existingC2AndNativeGuardsRequired": True, "nativeAuthorityCreated": False}


def probe(context, output, held_path, held_sha, attestation_path, attestation_sha,
          qualification_proof, getter_receipt_raw, getter_qualification_proof):
    support, gate, getter = context["support"], context["gate"], context["getter"]
    qualified = bound_qualification(context, qualification_proof)
    held_raw, held_file = support.read_regular(held_path, held_sha)
    attestation_raw, attestation_file = support.read_regular(attestation_path, attestation_sha)
    old = getter.verify_probe(context["getterContext"], support.exact_json(getter_receipt_raw), held_raw, held_raw,
                              attestation_raw, getter_qualification_proof)
    attestation = support.exact_json(attestation_raw)
    boundary = gate.native_boundary(support.exact_json(held_raw), attestation, held_sha)
    output = Path(output)
    need(output.parent == gate.HOST_ROOT / "operator"
         and output.name == "coercion-candidate-r15-" + boundary["holdChallenge"], "exact private probe destination required")
    host = support.host_context()
    need(all(str(host[k]) == str(boundary["host"][k]) for k in ("runID", "attempt")), "actual native executor required")
    job_raw, job_file = support.read_regular(gate.HOST_ROOT / "operator/actions-job-id")
    need(job_raw.decode().strip() == str(boundary["host"]["jobID"]), "candidate host job differs")
    _, diagnostic = support.read_regular(gate.HOST_ROOT / "runtime/docs/handoffs/sol-native-review/verify-candidate-diagnostic.sh", gate.DIAGNOSTIC_SHA256)
    before = gate.checkout_snapshot(attestation, support)
    output = support.fresh_directory(output)
    retained = {"frozenN": before["files"][gate.TEST_PATH], "diagnostic": diagnostic,
                "held": held_file, "attestation": attestation_file, "hostJobPin": job_file}
    checkout = Path(boundary["attestationCheckout"])
    context["runOracle"](context, checkout / gate.ERROR_PATH, checkout / gate.RECORD_PATH,
                         boundary["candidateSourceSHA256"], output / "oracle", retained=retained)
    after = gate.checkout_snapshot(attestation, support)
    need(before == after, "attestation checkout changed")
    evidence = getter.observation_assets(output / "oracle")
    host_id = {key: int(boundary["host"][key]) for key in ("runID", "attempt")}
    observation, adapter = read_observation(context, evidence, boundary["candidateSourceSHA256"], 0, host_id,
                                            "candidate", error_path=checkout / gate.ERROR_PATH)
    receipt = {"schema": CANDIDATE, "sourceQualification": qualified, "boundary": boundary,
               "outcome": observation["outcome"], "checkoutBefore": before, "checkoutAfter": after,
               "getterProof": old, "getterReceiptSHA256": sha(getter_receipt_raw),
               "getterQualificationSHA256": sha(encode(getter_qualification_proof)),
               "attestationSHA256": attestation_sha, "hostJobPinSHA256": sha(job_raw),
               "hostJobPin": getter.bound_assets(job_raw), "evidence": evidence, "observationAdapter": adapter,
               "nativeAuthorityCreated": False, "cPublished": False}
    verify_probe(context, receipt, held_raw, held_raw, attestation_raw, qualification_proof,
                 getter_receipt_raw, getter_qualification_proof)
    support.save_new(output / "candidate-coercion-readback.json", support.encoded(receipt))
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument("--frozen-source-dir", type=Path, required=True)
    parser.add_argument("--getter-source-dir", type=Path, required=True)
    parser.add_argument("--source-manifest-sha256", required=True)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("qualify").add_argument("--out", type=Path, required=True)
    verify = commands.add_parser("verify-qualification")
    candidate = commands.add_parser("probe")
    candidate.add_argument("--out", type=Path, required=True)
    for command, fields in ((verify, ("readback", "run", "jobs")),
                            (candidate, ("held", "attestation", "qualification-proof", "getter-receipt", "getter-qualification-proof"))):
        for field in fields:
            command.add_argument("--" + field, type=Path, required=True)
            command.add_argument("--" + field + "-sha256", required=True)
    args = parser.parse_args()
    context = load_source(args.source_dir, args.source_manifest_sha256, args.frozen_source_dir, args.getter_source_dir)
    support, getter = context["support"], context["getter"]
    def read(name):
        return support.read_regular(getattr(args, name), getattr(args, name + "_sha256"))[0]
    if args.command == "qualify":
        qualify(context, args.out)
        return 0
    if args.command == "verify-qualification":
        proof = {name: getter.bound_assets(read(name)) for name in ("readback", "run", "jobs")}
        bound_qualification(context, proof)
        print(support.encoded(proof).decode(), end="")
        return 0
    qualification = support.exact_json(read("qualification_proof"))
    getter_qualification = support.exact_json(read("getter_qualification_proof"))
    receipt = probe(context, args.out, args.held, args.held_sha256, args.attestation, args.attestation_sha256,
                    qualification, read("getter_receipt"), getter_qualification)
    print(json.dumps({"outcome": receipt["outcome"], "receiptSHA256": sha(support.encoded(receipt))}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
