"""C2 candidate binding and pre-publication predicate; no admission or publication.

The caller must retain the existing qualified H3, attestation and custody guards.
require_before_publication is an additional necessary predicate, never native authority.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

import qualification_r14

ERROR_PATH = "packages/tui/src/util/error.ts"
RECORD_PATH = "packages/tui/src/util/record.ts"
TEST_PATH = "packages/tui/test/util/error.test.ts"
WRITE_PATHS = [ERROR_PATH, TEST_PATH]
RECORD_SHA256 = "68d6c4f392f9b69b883ae0d25a09a5048ea552ff4a57d024fbb269e843c1ed7b"
RECORD_BLOB = "495927463b2855662ee516ca7c9a63c341d2ad25"
FROZEN_SHA256 = "fb2ca976ab3d85590ed1307ddc24744c85e759b6939cae8b3322f7ea279e509d"
FROZEN_BLOB = "d5acaeaed47de9a5500bd62c9887c506f7180ba8"
DIAGNOSTIC_SHA256 = "e59952a97fc550881ef662ac1661057abaf180c1e7297f0cd0bd0b240a2f7e0a"
EXECUTION_INTENT_SHA256 = "d3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80"
TASK_INTENT_SHA256 = "ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26"
HOST_ROOT = Path("/home/runner/work/_temp/sol-native-recovery")
CASE = Path("/home/runner/work/hugr-orchestra/hugr-orchestra")
TASK_PARAMETERS = {
    "SOL_PLAN_HEAD": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
    "SOL_PLAN_TREE": "e31ac27d009ee9112a62ebce499f7f0b12225614",
    "SOL_BASE_SOURCE_BLOB": "e1efeec56ffc06ecfadfd902911f1a42d6de13fd",
    "SOL_BASE_TEST_BLOB": "58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17",
    "SOL_GUARD_BASE": "d9785b747627c52e97b7647e94872973fb840c80",
    "SOL_WORKTREE": str(CASE),
}

def need(condition, message):
    if not condition:
        raise ValueError("C2 gate: " + message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def git_blob(raw):
    return hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()

def canonical(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":")).encode()

def native_boundary(held, attestation, original_held_sha):
    need(held.get("schema") == "sol-held-candidate-observation-v1" and
         attestation.get("schema") == "sol-candidate-diagnostic-attestation-v1", "actual H3/attestation schemas required")
    need(held.get("firstHoldVerified") is True and held.get("noPriorCodeReview") is True and
         held.get("noPriorHostedC") is True, "boundary must precede code review and C")
    hold = held["hold"]
    hd, artifact = hold["data"], held["artifact"]
    need(hold["type"] == "maestro.task.workflow_review_held.3" and
         re.fullmatch(r"[0-9a-f]{32}", hd["challenge"]) is not None and
         hd["target"]["hostedProofRequired"] is True, "actual challenged native hold required")
    tree = artifact["resultTree"]
    need(re.fullmatch(r"[0-9a-f]{40}", tree) is not None and tree == artifact["tree"] == artifact["headSHA"] ==
         hd["target"]["resultTree"], "held result tree differs")
    need(artifact["changedPaths"] == WRITE_PATHS and artifact["worktree"] == str(CASE) and
         artifact["baseSHA"] == held["caseHead"], "original two-path overlay/base differs")
    need(held["validation"]["id"] == held["validationRecordID"] == hd["target"]["validationRecordID"] and
         held["validation"]["data"]["outcome"] == "VALID" and
         held["planReview"]["data"]["verdict"] == "APPROVE" and
         held["planReview"]["data"].get("stage") == "plan", "actual VALID and plan APPROVE required")
    grant = held["authorization"]
    need(grant["data"]["taskIntentHash"] == TASK_INTENT_SHA256 and
         grant["data"]["validationRecordID"] == held["validationRecordID"], "original authorized task intent differs")
    for event in (held["validation"], held["planReview"], grant):
        need(event["data"]["workCardHash"] == held["workCardHash"] and
             event["data"]["sessionID"] == held["sessionID"] and
             event["data"]["projectID"] == held["projectID"], "native authority lineage differs")
    task = held["taskCall"]
    actual_input = task["data"]["input"]
    need(set(actual_input) == {"description", "prompt", "subagent_type", "authorizationID", "workflow", "writePaths"} and
         isinstance(actual_input["description"], str) and bool(actual_input["description"].strip()) and
         actual_input["authorizationID"] == grant["id"] and actual_input["writePaths"] == WRITE_PATHS,
         "original first Task six-field input/writePaths differ")
    need(isinstance(actual_input["prompt"], str), "actual worker prompt is absent")
    prompt_raw = actual_input["prompt"].encode("utf-8")
    need(len(prompt_raw) == 23842 and sha(prompt_raw) == EXECUTION_INTENT_SHA256 and
         actual_input["subagent_type"] == "backend" and sha(b"backend\0" + prompt_raw + b"\0") == TASK_INTENT_SHA256,
         "actual prompt/member bytes differ from the original authorized intent")
    need(actual_input["workflow"] == {"documentID": "894f3fb3-d039-4286-95b0-bc612a133ea1",
         "planRevisionID": held["planRevisionID"], "parameters": TASK_PARAMETERS} and
         held["caseHead"] == TASK_PARAMETERS["SOL_PLAN_HEAD"], "fresh plan or original workflow parameters differ")
    bound = held["workflowBound"]["data"]["binding"]
    need(bound["logicalTaskID"] == held["taskID"] and bound["executionSessionID"] == held["executionSessionID"] and
         held["taskID"] != held["executionSessionID"] and bound["authoritySessionID"] == held["sessionID"] and
         bound["planRevisionID"] == held["planRevisionID"], "logical Task/execution lineage differs")
    need(held["index"]["sha256"] == held["indexPinned"]["data"]["indexSHA256"], "native pinned index differs")
    need(attestation.get("status") == "PASS" and attestation.get("cleanAfter") is True and
         attestation["diagnostic"]["returnCode"] == 0 and
         attestation["diagnosticSHA256"] == DIAGNOSTIC_SHA256 and
         attestation.get("nativeEventsCreated") is False, "unchanged qualified diagnostic attestation must pass")
    expected = {"host": held["host"], "sessionID": held["sessionID"], "projectID": held["projectID"],
                "holdEventID": hold["id"], "holdChallenge": hd["challenge"], "resultTree": tree,
                "validationRecordID": held["validationRecordID"], "worktree": artifact["worktree"],
                "baseSHA": held["caseHead"], "heldObservationSHA256": original_held_sha,
                "parent": held["caseHead"], "tree": tree}
    need(all(attestation.get(key) == value for key, value in expected.items()), "attestation refers to another native boundary")
    need(re.fullmatch(r"[0-9a-f]{40}", attestation["commit"]) is not None, "actual attestation commit required")
    files = held["files"]
    need([item["path"] for item in files] == WRITE_PATHS, "actual held file roster differs")
    need(all(item["mode"] == "100644" and item["rawMode"] == "0644" for item in files),
         "original product file modes differ")
    need(files[1]["sha256"] == FROZEN_SHA256 and files[1]["blob"] == FROZEN_BLOB and
         files[1]["bytes"] == 1995, "frozen N differs in H3")
    rows = attestation["files"]
    need([item["path"] for item in rows] == [ERROR_PATH, RECORD_PATH, TEST_PATH], "attestation source roster differs")
    need(rows[0]["sha256"] == files[0]["sha256"] and rows[0]["blob"] == files[0]["blob"] and
         rows[1]["sha256"] == RECORD_SHA256 and rows[1]["blob"] == RECORD_BLOB and
         rows[2]["sha256"] == FROZEN_SHA256 and rows[2]["blob"] == FROZEN_BLOB,
         "actual source/helper/frozen-N blob bindings differ")
    return {"host": held["host"], "sessionID": held["sessionID"], "projectID": held["projectID"],
            "workCardID": held["workCardID"], "workCardHash": held["workCardHash"],
            "planRevisionID": held["planRevisionID"], "contextRecordID": held["contextRecordID"],
            "contextHash": held["contextHash"], "validationRecordID": held["validationRecordID"],
            "planReviewEventID": held["planReview"]["id"], "authorizationID": grant["id"],
            "taskIntentHash": TASK_INTENT_SHA256, "executionIntentSHA256": EXECUTION_INTENT_SHA256,
            "taskID": held["taskID"], "executionSessionID": held["executionSessionID"],
            "taskCallEventID": task["id"], "taskCallID": task["data"]["callID"],
            "taskInputSHA256": sha(canonical(actual_input)), "holdEventID": hold["id"],
            "holdChallenge": hd["challenge"], "originalReplyID": hd["assistantMessageID"],
            "originalHeldObservationSHA256": original_held_sha, "caseHead": held["caseHead"],
            "indexSHA256": held["index"]["sha256"], "resultTree": tree,
            "attestationCommit": attestation["commit"], "attestationCheckout": attestation["checkout"],
            "candidateSourceSHA256": rows[0]["sha256"], "candidateSourceBlob": rows[0]["blob"],
            "recordSHA256": RECORD_SHA256, "recordBlob": RECORD_BLOB,
            "frozenNSHA256": FROZEN_SHA256, "frozenNBlob": FROZEN_BLOB, "diagnosticSHA256": DIAGNOSTIC_SHA256}

def require_oracle_pass(observation):
    need(observation.get("schema") == "sol-c2-supplement-observation-r14" and
         observation.get("outcome") == "PASS" and observation.get("returnCode") == 0 and
         observation.get("sourceAndMetadataPreserved") is True and
         observation["suppliedSourcesBefore"] == observation["suppliedSourcesAfter"],
         "supplemental readback is not a preserved actual PASS")
    fields = {"path", "device", "inode", "mode", "uid", "gid", "nlink", "bytes", "mtimeNS", "ctimeNS", "sha256"}
    for item in observation["suppliedSourcesBefore"].values():
        need(set(item) == fields and item["nlink"] == 1 and item["bytes"] > 0 and
             item["uid"] >= 0 and item["gid"] >= 0 and re.fullmatch(r"[0-9a-f]{64}", item["sha256"]) is not None,
             "actual preserved source metadata descriptor differs")
    result = observation["oracle"]
    need(result.get("schema") == "sol-c2-supplement-oracle-r14" and result.get("outcome") == "PASS" and
         result.get("platform") == "linux" and result.get("bunVersion") == "1.3.14" and
         result.get("readonlyFilesystem") is True and result.get("suppliedSourcesUnchanged") is True and
         result.get("caseCount") == 2, "actual readonly Linux/Bun two-case PASS required")
    need([item["id"] for item in result["cases"]] == ["top-message-getter", "nested-message-getter"], "case roster differs")
    for item in result["cases"]:
        need(item["outcome"] == "PASS" and item["formatExact"] is True and item["formatThrew"] is False and
             item["formatGetterCalls"] == item["formatCoercionCalls"] == item["coercionCalls"] == 0 and
             item["getterCalls"] == 1 and item["threw"] is True and item["sameSentinel"] is True and
             item["returnedFormattedJSON"] is False, "the same outside-String sentinel did not propagate")
    need(observation.get("historicalBNExecuted") is False and observation.get("nativeCandidateCAttested") is False and
         observation.get("nativeAuthorityCreated") is False, "supplemental scope was relabeled")
    return observation

def require_before_publication(receipt, original_held_raw, current_held_raw, attestation_raw,
                               source_manifest_sha, qualification_readback_raw, *, decode=json.loads):
    """Call after fresh qualified native/attestation refresh, inside C custody, before publication."""
    need(receipt.get("schema") == "sol-c2-supplement-candidate-r14" and receipt.get("outcome") == "PASS",
         "actual candidate supplement PASS is absent")
    need(receipt["sourceManifestSHA256"] == source_manifest_sha and
         receipt["evidenceRefs"]["qualificationReadback"]["sha256"] == sha(qualification_readback_raw),
         "candidate supplement was not made by the bound qualified source")
    qualified = qualification_r14.validate(decode(qualification_readback_raw), source_manifest_sha, decode=decode)
    need(receipt.get("sourceQualification") == qualified, "actual qualified source/readback summary differs")
    refs = receipt["evidenceRefs"]
    need(refs["held"]["sha256"] == sha(original_held_raw) and refs["attestation"]["sha256"] == sha(attestation_raw),
         "original H3/attestation raw evidence changed")
    original = native_boundary(decode(original_held_raw), decode(attestation_raw), sha(original_held_raw))
    current = native_boundary(decode(current_held_raw), decode(attestation_raw), sha(original_held_raw))
    need(receipt["boundary"] == original == current, "current held candidate differs from the tested original Task")
    observation = require_oracle_pass(receipt["observation"])
    need(observation["sourceManifestSHA256"] == source_manifest_sha, "oracle source pin differs")
    expected = {"error": current["candidateSourceSHA256"], "record": RECORD_SHA256,
                "frozenN": FROZEN_SHA256, "diagnostic": DIAGNOSTIC_SHA256}
    for name, digest in expected.items():
        need(observation["suppliedSourcesBefore"][name]["sha256"] == digest, "tested actual input differs: " + name)
    for name, relative in (("error", ERROR_PATH), ("record", RECORD_PATH), ("frozenN", TEST_PATH)):
        need(observation["suppliedSourcesBefore"][name]["path"] ==
             str(Path(current["attestationCheckout"]) / relative) and
             observation["suppliedSourcesBefore"][name]["mode"] == "0644", "actual attestation source path/mode differs")
    need(observation["suppliedSourcesBefore"]["diagnostic"]["path"] ==
         str(HOST_ROOT / "runtime/docs/handoffs/sol-native-review/verify-candidate-diagnostic.sh"),
         "actual installed diagnostic source path differs")
    need(str(observation["executionContext"]["runID"]) == str(current["host"]["runID"]) and
         str(observation["executionContext"]["attempt"]) == str(current["host"]["attempt"]), "observed execution host differs")
    for name in ("error", "record"):
        supplied, copied = observation["suppliedSourcesBefore"][name], observation["executedCopies"][name]
        need(copied["sha256"] == supplied["sha256"] and copied["bytes"] == supplied["bytes"] and
             copied["mode"] == "0400" and copied["nlink"] == 1 and
             copied["uid"] == supplied["uid"] and copied["gid"] == supplied["gid"] and
             (copied["device"], copied["inode"]) !=
             (supplied["device"], supplied["inode"]) and
             observation["oracle"]["suppliedSources"][name] ==
             {"bytes": supplied["bytes"], "sha256": supplied["sha256"]}, "executed readonly copy differs")
    need(receipt.get("nativeAuthorityCreated") is False and receipt.get("cPublished") is False and
         receipt.get("historicalBNExecuted") is False and receipt.get("checkoutPreserved") is True and
         receipt["checkoutBefore"] == receipt["checkoutAfter"], "receipt misstated authority or checkout preservation")
    return {"schema": "sol-c2-before-c-publication-gate-r14", "outcome": "PASS",
            "sourceManifestSHA256": source_manifest_sha, "boundary": current,
            "candidateReceiptSHA256": sha(canonical(receipt)), "receiptHashEncoding": "compact-sorted-UTF8-JSON",
            "nativeAuthorityCreated": False, "existingNativeAndCustodyGuardsStillRequired": True}

def git_read(directory, *arguments):
    command = ["git", "--no-optional-locks", "--no-replace-objects", "-C", str(directory),
               "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null", *arguments]
    environment = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "GIT_OPTIONAL_LOCKS": "0",
                   "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1",
                   "GIT_TERMINAL_PROMPT": "0", "LC_ALL": "C"}
    result = subprocess.run(command, env=environment, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=30)
    need(result.returncode == 0 and len(result.stdout) <= 32 * 1024 * 1024, "readonly attestation Git acquisition failed")
    return result.stdout

def checkout_snapshot(attestation, support):
    directory = Path(attestation["checkout"])
    need(directory.is_absolute() and directory.resolve(strict=True) == directory and
         not directory.is_relative_to(CASE) and not directory.is_relative_to(HOST_ROOT),
         "actual diagnostic checkout must remain separate from CASE/runtime")
    head = git_read(directory, "rev-parse", "HEAD^{commit}").decode().strip()
    tree = git_read(directory, "rev-parse", "HEAD^{tree}").decode().strip()
    parent = git_read(directory, "rev-list", "--parents", "-n", "1", "HEAD").decode().strip()
    need(head == attestation["commit"] and tree == attestation["tree"] and
         parent == head + " " + attestation["parent"], "actual attestation commit/parent/resultTree differs")
    index_path = Path(git_read(directory, "rev-parse", "--path-format=absolute", "--git-path", "index").decode().strip())
    _, index = support.read_regular(index_path)
    need(not git_read(directory, "status", "--porcelain=v1", "--untracked-files=all"), "attestation checkout is not clean")
    files = {}
    for row in attestation["files"]:
        raw, record = support.read_regular(directory / row["path"], row["sha256"])
        need(git_blob(raw) == row["blob"] and git_read(directory, "cat-file", "blob", tree + ":" + row["path"]) == raw,
             "actual raw source does not equal attested result-tree blob")
        files[row["path"]] = record
    support.recheck({"index": index})
    return {"checkout": str(directory), "head": head, "tree": tree, "parentLine": parent, "index": index, "files": files}

def probe(context, args, support):
    need(args.out.is_absolute() and args.out.parent == HOST_ROOT / "operator" and
         re.fullmatch(r"c2-supplement-candidate-r14-[A-Za-z0-9_-]+", args.out.name) is not None,
         "candidate proof output must be a fresh dedicated operator-only namespace")
    need(args.diagnostic_file == HOST_ROOT / "runtime/docs/handoffs/sol-native-review/verify-candidate-diagnostic.sh",
         "actual installed qualified diagnostic path required")
    output = support.fresh_directory(args.out)
    need(args.diagnostic_sha256 == DIAGNOSTIC_SHA256, "unchanged diagnostic e599 is required")
    refs, raws = {}, {}
    for name in ("held", "attestation", "diagnostic", "qualification_readback"):
        path = getattr(args, name + "_file")
        raw, record = support.read_regular(path, getattr(args, name + "_sha256"))
        key = "qualificationReadback" if name == "qualification_readback" else name
        refs[key], raws[key] = record, raw
    held, attestation = support.exact_json(raws["held"]), support.exact_json(raws["attestation"])
    boundary = native_boundary(held, attestation, refs["held"]["sha256"])
    qualified = qualification_r14.validate(support.exact_json(raws["qualificationReadback"]), context["manifestSHA256"],
                                          decode=support.exact_json)
    current_host = support.host_context()
    need(str(current_host["runID"]) == str(boundary["host"]["runID"]) and
         str(current_host["attempt"]) == str(boundary["host"]["attempt"]), "actual execution host differs")
    job_raw, job_record = support.read_regular(HOST_ROOT / "operator/actions-job-id")
    need(job_raw.decode().strip() == str(boundary["host"]["jobID"]), "protected actual Actions job pin differs")
    before = checkout_snapshot(attestation, support)
    retained = {"frozenN": before["files"][TEST_PATH], "diagnostic": refs["diagnostic"],
                "held": refs["held"], "attestation": refs["attestation"],
                "qualificationReadback": refs["qualificationReadback"], "hostJobPin": job_record}
    oracle = support.run_oracle(context, Path(attestation["checkout"]) / ERROR_PATH,
                               Path(attestation["checkout"]) / RECORD_PATH,
                               boundary["candidateSourceSHA256"], output / "oracle", retained=retained)
    after = checkout_snapshot(attestation, support)
    need(before == after, "actual attestation checkout changed during the supplement")
    support.recheck(refs)
    support.recheck({"hostJobPin": job_record})
    receipt = {"schema": "sol-c2-supplement-candidate-r14", "sourceManifestSHA256": context["manifestSHA256"],
               "outcome": oracle["outcome"], "boundary": boundary, "evidenceRefs": refs, "sourceQualification": qualified,
               "checkoutBefore": before, "checkoutAfter": after, "checkoutPreserved": True,
               "observation": oracle, "historicalBNExecuted": False, "cPublished": False,
               "nativeAuthorityCreated": False,
               "requiredNextBoundary": "fresh qualified H3 and attestation readback under existing C custody before publication"}
    if oracle["outcome"] == "PASS":
        require_before_publication(receipt, raws["held"], raws["held"], raws["attestation"],
                                   context["manifestSHA256"], raws["qualificationReadback"],
                                   decode=support.exact_json)
    support.save_new(output / "candidate-supplement-readback.json", support.encoded(receipt))
    return 0 if oracle["outcome"] == "PASS" else 1
