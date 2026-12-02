#!/usr/bin/env python3
"""Offline integrity/crosslink guard. Never creates native evidence or a ZIP.

Only the explicit CLI reads files. Imports have no filesystem or process effects.
Native authenticity and independent review remain facts of retained observations;
this program cannot manufacture either one by validating an operator's assertions.
"""
import argparse
import base64
import copy
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
from urllib.parse import urlsplit


CONTRACT_SHA = "b49280c75703cbf61596cdbd299712ccd0716f5956491a7a7eb60bf087b4ab0b"
ORIGINAL_SHA = "73dfc7feb0fef49fba0d3b419ae1cdbf66bcba15fa143dfc65bb8b65a77a74af"
BINDING_SHA = "fd29f4a2befd194a398821366110e6bf5743215fffc27846a6826da3d3dcdf09"
RUNTIME = "541ca9da4779a96a11eb6e0df36ec3c9aaf14127"
PRODUCER = "4f82d79102801ccbde8db1feabf22cee028f708c"
BASE = "3c199f8ba92a808da542b387ef869dacf73cf9a2"
PROJECT = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
SESSION = "ses_ddcdd167effe1eV28PIu3oGtEJ"
SOURCE_HOST = {"runID": 46811122274, "jobID": 143221740085, "attempt": 1}
CODE_PACKAGE_SHA = "a001b25d709fb5ad4a90a2853490e22b7c2ce74a1b9a554c9f9765390e27ee0e"
SHARED_PACKAGE_SHA = "20b12ba2b63231e1d1f6343bd18d1f0066101559581553fb3b32615fc1d6fd64"
HISTORICAL_STATE_SHA = "95ff8ed9821d3635e67da32c3641a58d1517eee9ba68be95cbb88614185be9c6"
VERIFIER_SHA = "adb56327d1fb09a52f2e5b3b2e376970a9c09cd61147b4effd10607844b15584"
CLOSURE_SHA = "ec6d998557217acf0f02636191e3603646faaf176d6c330b23de2d9a708260cd"
V9_FAILURE_SHA = "be75c4b810966d7ff16f25d94d292cb6cdb99381d5fb9ac757399c18d01ac296"
V9_LOG_SHA = "8213954c4b3d001fadae5f76e06a242988310d6eb09e61cd1860be67b56c37e5"
UNIT = "packages/tui/src/util/error.ts"
HELPER = "packages/tui/src/util/record.ts"
FROZEN_TEST = "packages/tui/test/util/error.test.ts"
FILES = (UNIT, HELPER, FROZEN_TEST)
BASE_BLOB = "e1efeec56ffc06ecfadfd902911f1a42d6de13fd"
HELPER_BLOB = "495927463b2855662ee516ca7c9a63c341d2ad25"
TEST_BLOB = "d5acaeaed47de9a5500bd62c9887c506f7180ba8"
TEST_SHA = "fb2ca976ab3d85590ed1307ddc24744c85e759b6939cae8b3322f7ea279e509d"
CONTROLS = ("tui-typecheck", "repo-guards", "diagnostic-regression-judge",
            "package-verification", "cold-review")
FINAL_REVIEW_KEYS = ("reviewer_identity", "independent_of_author", "context_start",
                     "result", "findings", "resolved_findings", "evidence_refs")
REQUIRED_PASS = {"owner_reply", "worker_execution", "relay_evaluations", "native_code_review",
                 "current_linux_ci", "integration", "atlas_after", "independent_evidence_review"}
HEX64 = re.compile(r"[a-f0-9]{64}\Z")
OID = re.compile(r"[a-f0-9]{40}\Z")
MAX_FILE = 64 * 1024 * 1024
PACKER_SHA = 'ee5710ed864b39ed4c33d42836a612f0643b736dc4b3e8024794a8bb38a21e51'
INTENT_SHA = 'd3cffe03e03c30a171fdfbdcd2c3ee740c334ac47eadcf02c279f44b2a13ff80'
INTENT_BYTES = 23842
INTENT_HASH = 'ac88d63e1219a99227e19a72a947f2bd55e2f2995f21c9d7463080abc112cd26'
TOKEN = 'arm-8c5fdaa34bd75d22f966839ebe46f64e'
OWNER_SHA = 'fe2d5ed2515612e6be9e4c225d7742b90017b20670f8412f171a146b268d07c6'
FIRST_TASK_SOURCE_SHA = '5f999cee14db3d45fd67d68867068a5a1f6e67e5635b0198687e55332c349753'
OWNER_REPLY_SOURCE_SHA = '27eab9b2db9d37edcd481ad288443baf414f0d4b28044f2cf47ecac67e055c87'
CONTINUATION_SOURCE_SHA = '0c46b6129aef2fb6ead8140f0fc7e51c7c9e56f3866d4e1d552952459d0b3e67'
COMPLETION_OBSERVER_SHA = '23fc0b3b48b2e5d4e201706dd5adb3f6d6ecc49e08daaf2a631fdc07a3e375da'
CASE_DIRECTORY = '/home/runner/work/hugr-orchestra/hugr-orchestra'
TASK_PARAMETERS = {'SOL_PLAN_HEAD': BASE, 'SOL_PLAN_TREE': 'e31ac27d009ee9112a62ebce499f7f0b12225614',
                   'SOL_BASE_SOURCE_BLOB': BASE_BLOB, 'SOL_BASE_TEST_BLOB': '58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17',
                   'SOL_GUARD_BASE': 'd9785b747627c52e97b7647e94872973fb840c80', 'SOL_WORKTREE': CASE_DIRECTORY}


class InvalidReturn(ValueError):
    pass


def need(condition, message):
    if not condition:
        raise InvalidReturn(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False,
                      sort_keys=True, separators=(",", ":")).encode("utf-8")


def parse(raw):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            need(key not in result, "Duplicate JSON key")
            result[key] = value
        return result

    def reject_constant(_value):
        raise InvalidReturn("Nonfinite JSON number")

    return json.loads(raw, object_pairs_hook=unique, parse_constant=reject_constant)


def text(value):
    return isinstance(value, str) and bool(value.strip())


def digest(value):
    return isinstance(value, str) and HEX64.fullmatch(value) is not None


def oid(value):
    return isinstance(value, str) and OID.fullmatch(value) is not None


def file_bytes(path):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path,
         "Use canonical physical absolute files")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as source:
        before = os.fstat(source.fileno())
        need(stat.S_ISREG(before.st_mode) and 0 <= before.st_size <= MAX_FILE,
             "Expected a bounded regular file")
        raw = source.read(MAX_FILE + 1)
        after = os.fstat(source.fileno())
    need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) ==
         (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns)
         and len(raw) == before.st_size, "Evidence changed while reading")
    return raw


def relative_path(value):
    need(text(value) and "\\" not in value and "\x00" not in value,
         "Noncanonical evidence path")
    p = PurePosixPath(value)
    need(not p.is_absolute() and str(p) == value and all(x not in (".", "..") for x in p.parts),
         "Evidence must stay inside staging")
    return p


def referenced_ids(value):
    if isinstance(value, dict):
        for key, child in value.items():
            if key == "evidence_refs" or key.endswith("_evidence_refs"):
                need(isinstance(child, list), "Evidence references must be arrays")
                yield from child
            else:
                yield from referenced_ids(child)
    elif isinstance(value, list):
        for child in value:
            yield from referenced_ids(child)


class Evidence:
    """One immutable byte snapshot per evidence ID; URLs need retained same-hash bytes."""

    def __init__(self, root, rows, fields):
        self.rows, self.raw = {}, {}
        need(isinstance(rows, list), "Evidence ledger must be an array")
        for row in rows:
            need(isinstance(row, dict) and set(fields) <= set(row), "Incomplete evidence row")
            identity = row.get("id")
            need(text(identity) and identity not in self.rows and digest(row.get("sha256")),
                 "Duplicate evidence ID or missing digest")
            locator = row.get("relative_path_or_durable_url")
            need(text(locator), "Missing evidence locator")
            self.rows[identity] = row
            if locator.startswith("https://"):
                url = urlsplit(locator)
                need(bool(url.netloc) and url.username is None and url.password is None,
                     "Invalid durable URL")
            else:
                p = root.joinpath(*relative_path(locator).parts)
                raw = file_bytes(p)
                need(sha(raw) == row["sha256"], "Evidence digest differs: " + identity)
                self.raw[identity] = raw
        local_by_sha = {sha(raw): raw for raw in self.raw.values()}
        for identity, row in self.rows.items():
            if identity not in self.raw:
                need(row["sha256"] in local_by_sha,
                     "Offline guard needs a retained local snapshot for URL evidence: " + identity)
                self.raw[identity] = local_by_sha[row["sha256"]]

    def require(self, identity):
        need(text(identity) and identity in self.rows, "Unresolved evidence ID")
        return identity

    def hash(self, identity):
        return self.rows[self.require(identity)]["sha256"]

    def json(self, identity):
        return parse(self.raw[self.require(identity)])

    def refs(self, values, nonempty=True):
        need(isinstance(values, list) and (bool(values) or not nonempty)
             and len(values) == len(set(values)), "Evidence reference list is empty or duplicated")
        for value in values:
            self.require(value)


def contract_shape(index, contract):
    need(isinstance(index, dict) and set(index) == set(contract["topLevelKeys"])
         and len(index) == 24, "Preserve exactly the original 24 top-level keys")
    need(index["schema_version"] == "1.0.0" and index["record_type"] == "actual-execution-return",
         "Wrong return schema or record type")
    need(index["allowed_final_statuses"] == contract["allowedFinalStatuses"]
         and index["overall_status"] in contract["allowedFinalStatuses"], "Final status contract changed")
    need(index["evidence_record_fields"] == contract["evidenceRecordFields"]
         and index["failure_record_fields"] == contract["failureRecordFields"],
         "Evidence/failure field contract changed")
    stages = index["native_stages"]
    need(isinstance(stages, list) and len(stages) == 20
         and all(isinstance(s, dict) for s in stages), "All 20 native stages are required")
    names = [s.get("stage") for s in stages]
    expected = {s["stage"]: s["requirement"] for s in contract["stages"]}
    need(len(set(names)) == 20 and set(names) == set(expected), "Native stage roster changed")
    for stage in stages:
        need(stage.get("requirement") == expected[stage["stage"]], "Native stage requirement changed")
    return {s["stage"]: s for s in stages}


def check_stages(stages, evidence, projection):
    for name, stage in stages.items():
        if projection and name == "independent_evidence_review":
            continue
        need(stage.get("state") in ("PASS", "NOT_APPLICABLE"), "Unfinished native stage: " + name)
        evidence.refs(stage.get("evidence_refs"))
        if stage["state"] == "NOT_APPLICABLE":
            need(text(stage.get("reason")), "NOT_APPLICABLE requires an evidenced reason")
        if name in REQUIRED_PASS:
            need(stage["state"] == "PASS", "Campaign proof cannot be replaced by NOT_APPLICABLE: " + name)


def check_host(host):
    need(isinstance(host, dict) and set(host) == {"runID", "jobID", "attempt", "workflowSource", "branch"},
         "Supply all five actual transport coordinates")
    need(all(type(host[k]) is int and host[k] > 0 for k in ("runID", "jobID", "attempt"))
         and oid(host["workflowSource"]) and text(host["branch"]), "Invalid actual transport identity")
    need(host["runID"] != SOURCE_HOST["runID"], "Ended historical source host is not the current transport")


def check_transport(index, links, evidence, host, expected_map_sha, expected_helper_sha):
    check_host(host)
    transport = links["transport"]
    mapping = evidence.json(transport["mapping"])
    proof = evidence.json(transport["bootstrap"])
    binding = evidence.json(transport["restorationBinding"])
    first = evidence.json(transport["firstPreparation"])
    need(evidence.hash(transport["mapping"]) == expected_map_sha and digest(expected_map_sha),
         "Current mapping is not the explicitly supplied mapping")
    need(evidence.hash(transport["restorationBinding"]) == BINDING_SHA,
         "Historical restoration binding changed")
    need(mapping.get("schema") == "sol-transport-recovery-map-r11"
         and proof.get("schema") == "sol-current-state-restoration-r11"
         and binding.get("schema") == "sol-transport-recovery-binding-r11", "Wrong transport proof schema")
    for item in (mapping, proof):
        need(item.get("executionHost") == host and item.get("sourceHost") == SOURCE_HOST,
             "Current/historical host attribution differs")
        need(item.get("runtime", {}).get("commit") == RUNTIME
             and item.get("case", {}).get("head") == BASE
             and item.get("parentSessionID") == SESSION and item.get("projectID") == PROJECT,
             "Runtime, case, Session or project identity differs")
        need(item.get("bindingSHA256") == BINDING_SHA
             and item.get("boundary") == binding.get("boundary")
             and item.get("nativeEvidence") == binding.get("nativeEvidence"),
             "Historical authority/boundary attribution changed")
        need(item.get("nativeInputsCreated") is False and item.get("nativeVerdictCreated") is False,
             "Restoration proof claims native input or verdict")
    need(mapping.get("bootstrapControllerReadbackSHA256") == evidence.hash(transport["bootstrap"])
         and mapping.get("helperSHA256") == expected_helper_sha
         and evidence.hash(transport["restorationHelper"]) == expected_helper_sha,
         "Bootstrap/helper bytes are not bound to current mapping")
    need(first.get("host") == host and first.get("sources", {}).get("mapping", {}).get("sha256") == expected_map_sha
         and first.get("sources", {}).get("proof", {}).get("sha256") == evidence.hash(transport["bootstrap"]),
         "First preparation is not bound to actual transport proofs")
    source, environment = index["source"], index["environment"]
    need(source.get("runtime_build_sha") == RUNTIME and source.get("repository") == "gustavomhss/hugr-orchestra",
         "Final index runtime/repository differs")
    need(environment.get("github_actions_run_url") ==
         "https://github.com/gustavomhss/hugr-orchestra/actions/runs/" + str(host["runID"])
         and str(environment.get("github_actions_job_id")) == str(host["jobID"])
         and type(environment.get("run_attempt")) is int and environment["run_attempt"] == host["attempt"],
         "Index execution environment names a stale transport")
    # source.branch is the product worktree/branch, not the workflow branch.
    return {"schema": "sol-held-current-transport-r11", "executionHost": host,
            "sourceHost": SOURCE_HOST, "historicalStateSHA256": HISTORICAL_STATE_SHA,
            "mappingSHA256": expected_map_sha, "bootstrapProofSHA256": evidence.hash(transport["bootstrap"]),
            "firstPreparationSHA256": evidence.hash(transport["firstPreparation"]),
            "sharedPackageSHA256": SHARED_PACKAGE_SHA}


def projected_completion(observation):
    held = observation["immutableNativeRecords"]
    return {
        "schema": "sol-task-continuation-complete-v1",
        "host": {k: observation[k] for k in ("runID", "jobID", "attempt", "runtimeRevision")},
        "sessionID": observation["sessionID"], "taskID": observation["taskID"],
        "executionSessionID": observation["executionSessionID"],
        "hold": held["hold"], "authorization": held["authorization"], "reservation": held["reservation"],
        "codeReview": held["codeReview"], "originalReply": held["originalReply"],
        "taskCall": observation["taskCalls"][0], "taskOutcome": observation["taskOutcomes"][0],
        "current": observation["current"], "disposition": observation["dispositions"][0],
        "terminalControls": observation["terminalControls"],
        "packageVerification": observation["packageVerificationRecords"][0],
        "judgeEvidence": observation["judgeEvidence"], "retryBudget": 0,
        "originalReplyPreserved": True, "newWorkerTurns": [], "candidateUnchangedAtObservation": True,
        "admissionRequestSHA256": observation["admission"]["requestSHA256"],
        "cEnvelopeSHA256": observation["cEnvelopeFile"]["sha256"],
        "ledgerCryptographicVerification": observation["ledgerCryptographicVerification"],
    }


def check_completion(observation, completion, host):
    host4 = {k: host[k] for k in ("runID", "jobID", "attempt")}
    host4["runtimeRevision"] = RUNTIME
    need(observation.get("schema") == "sol-task-continuation-observation-v1"
         and observation.get("status") == "complete-observed", "Actual completed observation is absent")
    need(all(observation.get(k) == v for k, v in host4.items())
         and observation.get("sessionID") == SESSION, "Current completion host/runtime differs")
    need("r11Transport" not in observation and "sourcePackageSHA256" not in observation,
         "Do not relabel the actual V11 observation with the historical r11 bridge")
    for key in ("completeObserved", "snapshotStable", "candidateUnchanged", "originalReplyPreserved",
                "ledgerPrefixPreserved", "sameExecutionSessionReturned"):
        need(observation.get(key) is True, "Native completion invariant not observed: " + key)
    need(observation.get("active") == {} and type(observation.get("pendingInputs")) is int
         and observation["pendingInputs"] == 0 and type(observation.get("retryBudget")) is int
         and observation["retryBudget"] == 0 and observation.get("newWorkerTurns") == []
         and observation.get("reboundEvents") == [], "Native completion has pending work or a retry/rebind")
    for key in ("taskCalls", "taskOutcomes", "dispositions", "packageVerificationRecords"):
        need(isinstance(observation.get(key), list) and len(observation[key]) == 1,
             "Actual singleton completion evidence is absent: " + key)
    record = projected_completion(observation)
    need(completion == record, "Separate completion record differs from the actual qualified observation")
    need(record["codeReview"].get("type") == "maestro.review.received.2"
         and record["codeReview"].get("data", {}).get("stage") == "code"
         and record["codeReview"]["data"].get("verdict") == "APPROVE", "Native code APPROVE is absent")
    need(record["current"].get("view", {}).get("state") == "complete"
         and record["disposition"].get("evaluation", {}).get("outcome") == "complete"
         and record["disposition"]["evaluation"].get("failing") == [], "Native disposition is not complete")
    controls = record["terminalControls"]
    need(isinstance(controls, list) and [x.get("item") for x in controls] == list(CONTROLS)
         and all(x.get("verdict") == "pass" for x in controls), "Five actual terminal controls did not pass")
    need(record["judgeEvidence"] == [x for x in controls if x.get("item") == "diagnostic-regression-judge"],
         "Judge evidence differs from actual native checklist ledger")
    called, success = record["taskCall"], record["taskOutcome"]
    need(called.get("type") == "session.next.tool.called.1" and called["data"].get("tool") == "task"
         and success.get("type") == "session.next.tool.success.1"
         and all(called["data"].get(k) == success["data"].get(k) for k in
                 ("sessionID", "assistantMessageID", "callID")), "Task outcome is not the actual matching success")
    returned = success["data"].get("structured", {})
    need(returned.get("sessionID") == returned.get("sessionId") == record["executionSessionID"]
         and returned.get("parentSessionId") == SESSION, "Continuation did not return the same execution Session")
    need(digest(record["admissionRequestSHA256"]) and digest(record["cEnvelopeSHA256"])
         and record["ledgerCryptographicVerification"] == "not-performed-no-secret-key-read",
         "Completion digest or ledger-verification attribution differs")
    return record


def tree_blobs(snapshot):
    need(isinstance(snapshot, dict) and oid(snapshot.get("sha"))
         and snapshot.get("truncated") is False and isinstance(snapshot.get("tree"), list),
         "Use an actual complete recursive Git tree API snapshot")
    selected = {}
    for row in snapshot["tree"]:
        if row.get("path") in FILES:
            need(row["path"] not in selected and row.get("type") == "blob" and oid(row.get("sha")),
                 "Ambiguous product blob in Git tree")
            selected[row["path"]] = row["sha"]
    need(set(selected) == set(FILES), "Three product blobs are not in actual Git tree")
    return selected


def check_candidate_and_merge(index, links, evidence, record, host):
    attestation = evidence.json(links["candidate"]["attestation"])
    publication = evidence.json(links["candidate"]["publication"])
    need(attestation.get("schema") == "sol-candidate-diagnostic-attestation-v1"
         and attestation.get("status") == "PASS"
         and attestation.get("diagnostic", {}).get("returnCode") == 0
         and attestation.get("parent") == attestation.get("baseSHA") == BASE
         and attestation.get("tree") == attestation.get("resultTree"), "Candidate diagnostic did not qualify actual C")
    expected_host = {k: host[k] for k in ("runID", "jobID", "attempt")}
    expected_host["runtimeRevision"] = RUNTIME
    hold = record["hold"]
    for item in (attestation, publication):
        need(item.get("host") == expected_host and item.get("sessionID") == SESSION
             and item.get("projectID") == PROJECT and item.get("holdEventID") == hold["id"]
             and item.get("holdChallenge") == hold["data"]["challenge"]
             and item.get("validationRecordID") == hold["data"]["target"]["validationRecordID"],
             "Candidate belongs to another host/hold/validation")
    need(publication.get("schema") == "sol-candidate-c-publication-v1"
         and publication.get("installed") is True and publication.get("attestation") == attestation
         and publication.get("envelopeSHA256") == record["cEnvelopeSHA256"],
         "Published C is not the envelope actually consumed by native completion")
    need(publication.get("hostedGates", {}).get("status") == "PASS"
         and publication.get("official", {}).get("status") == "PASS"
         and publication["official"].get("attestationCommit") == attestation["commit"],
         "Actual hosted gates or official candidate CI are not PASS")
    files = attestation.get("files")
    need(isinstance(files, list) and [x.get("path") for x in files] == list(FILES)
         and all(oid(x.get("blob")) and digest(x.get("sha256")) for x in files), "C file roster differs")
    candidate_blobs = {x["path"]: x["blob"] for x in files}
    need(candidate_blobs[HELPER] == HELPER_BLOB and candidate_blobs[FROZEN_TEST] == TEST_BLOB
         and files[2]["sha256"] == TEST_SHA and candidate_blobs[UNIT] != BASE_BLOB,
         "Frozen control/helper changed or candidate still has the original failing unit")
    integration = links["integration"]
    pr, merge = evidence.json(integration["pullRequest"]), evidence.json(integration["mergeResponse"])
    landed_commit = evidence.json(integration["landedCommit"])
    candidate_tree, landed_tree = evidence.json(integration["candidateTree"]), evidence.json(integration["landedTree"])
    candidate, landed = index["source"].get("candidate_sha"), index["source"].get("integration_sha")
    need(oid(candidate) and oid(landed) and candidate == attestation["commit"],
         "Candidate must be the attested commit, not the result tree")
    need(pr.get("state") == "closed" and pr.get("merged") is True
         and pr.get("base", {}).get("ref") == "dev"
         and pr["base"].get("repo", {}).get("full_name") == "gustavomhss/hugr-orchestra"
         and oid(pr.get("head", {}).get("sha")) and type(pr.get("number")) is int
         and pr.get("merge_commit_sha") == merge.get("sha") == landed
         and merge.get("merged") is True, "Actual merged PR/merge response does not bind LAND")
    need(landed_commit.get("sha") == landed and landed_commit.get("tree", {}).get("sha") == landed_tree.get("sha")
         and candidate_tree.get("sha") == attestation["tree"], "Commit/tree snapshots do not bind C and LAND")
    need(tree_blobs(candidate_tree) == tree_blobs(landed_tree) == candidate_blobs,
         "The three qualified product blobs did not land byte-identically")
    changes = evidence.json(integration["pullRequestFiles"])
    need(isinstance(changes, list) and bool(changes)
         and all(isinstance(x, dict) and x.get("filename") in (UNIT, FROZEN_TEST)
                 and x.get("status") == "modified" for x in changes)
         and len({x["filename"] for x in changes}) == len(changes), "PR changed a path outside the two authorized paths")
    evidence.refs(integration.get("authorityEvidenceRefs"))
    evidence.refs(integration.get("checksEvidenceRefs"))
    return candidate, landed, candidate_blobs


def atlas_wrapper(success):
    structured = success["data"].get("structured")
    need(isinstance(structured, dict) and isinstance(structured.get("output"), str)
         and isinstance(structured.get("atlasContext"), dict), "Actual Atlas structured result is absent")
    return {"body": parse(structured["output"]), "receipt": structured["atlasContext"]}


def check_atlas(links, evidence, host, candidate, landed, blobs):
    refs = links["atlas"]
    events = evidence.json(refs["events"])
    need(isinstance(events, list) and all(isinstance(x, dict) and text(x.get("id")) for x in events),
         "Atlas native event snapshot must be an array of real events")
    by_id = {e["id"]: e for e in events}
    need(len(by_id) == len(events), "Duplicate Atlas native event ID")
    called, success, terminal = (by_id[refs[k]] for k in ("calledEventID", "successEventID", "terminalEventID"))
    need(called.get("type") == "session.next.tool.called.1"
         and called["data"].get("tool") == "atlas_context"
         and called["data"].get("input") == {"action": "unit", "unit": UNIT}
         and success.get("type") == "session.next.tool.success.1", "Actual Atlas call/success differs")
    for key in ("sessionID", "assistantMessageID", "callID"):
        need(text(called["data"].get(key)) and called["data"][key] == success["data"].get(key),
             "Atlas success does not belong to the actual call")
    need(terminal.get("type") == "session.next.step.ended.2"
         and terminal["data"].get("sessionID") == called["data"]["sessionID"]
         and terminal["data"].get("assistantMessageID") == called["data"]["assistantMessageID"]
         and terminal["data"].get("finish") == "stop"
         and all(type(e.get("seq")) is int for e in (called, success, terminal))
         and called["seq"] < success["seq"] < terminal["seq"], "Actual Atlas consumer turn did not terminate normally")
    wrapper = atlas_wrapper(success)
    need(evidence.json(refs["wrapper"]) == wrapper, "Atlas verifier input is not derived from actual native structured result")
    body, receipt = wrapper["body"], wrapper["receipt"]
    need(body.get("sourceRevision") == landed and body.get("receipt", {}).get("sourceRevision") == landed,
         "Atlas source revision is stale")
    for value in (body, receipt):
        need(value.get("projectID") == PROJECT and value.get("unit") == UNIT,
             "Atlas project/unit identity differs")
    for key in ("sourceIdentity", "receiptHash", "contentHash"):
        need(digest(body.get(key)) and body[key] == receipt.get(key), "Atlas body/receipt hash identity differs")
    coverage = {"state": "complete", "scope": "verified-own-unit", "graphCoverage": "COMPLETE",
                "freshness": "FRESH", "currentBlobsChecked": True, "truncated": False}
    need(all(value.get("coverage", {}).get(k) == v for value in (body, receipt) for k, v in coverage.items()),
         "Atlas body/receipt current Own coverage is incomplete or stale")
    native_receipt = body["receipt"]
    need(native_receipt.get("unit") == UNIT and native_receipt.get("graphCoverage") == "COMPLETE"
         and native_receipt.get("contentHash") == body["contentHash"]
         and native_receipt.get("sourceBlobs", {}).get(UNIT) == blobs[UNIT]
         and native_receipt["sourceBlobs"].get(HELPER) == blobs[HELPER], "Atlas receipt blobs do not match landed C")
    invocation = evidence.json(refs["invocation"])
    need(invocation.get("schema") == "sol-atlas-verifier-invocation-r12"
         and invocation.get("kind") == "operator-observation"
         and invocation.get("executionHost") == host and invocation.get("runtimeRevision") == RUNTIME
         and invocation.get("producerRevision") == PRODUCER and invocation.get("consumerRevision") == landed
         and invocation.get("consumerSessionID") == called["data"]["sessionID"],
         "Atlas invocation lacks explicit current transport and historical producer attribution")
    argv = invocation.get("argv")
    need(isinstance(argv, list) and len(argv) == 6 and Path(argv[0]).name == "bun"
         and Path(argv[1]).is_absolute() and Path(argv[1]).name == "verify-sol-atlas-landing.ts"
         and argv[2:] == [PROJECT, candidate, landed, BASE_BLOB], "Atlas verifier argv does not bind actual C/LAND")
    need(type(invocation.get("returnCode")) is int and invocation["returnCode"] == 0
         and invocation.get("stdinSHA256") == evidence.hash(refs["wrapper"])
         and invocation.get("stdoutSHA256") == evidence.hash(refs["verifierStdout"])
         and invocation.get("scriptSHA256") == VERIFIER_SHA
         and invocation.get("closureSHA256") == CLOSURE_SHA, "Actual qualified Atlas verifier did not return the retained output")
    cwd = invocation.get("cwd")
    need(text(cwd) and PurePosixPath(cwd).is_absolute() and str(PurePosixPath(cwd)) == cwd,
         "Atlas consumer cwd must be the actual absolute placement")
    response = evidence.json(refs["sessionResponse"])
    session = response.get("data", {})
    need(session.get("id") == called["data"]["sessionID"] and session.get("projectID") == PROJECT
         and session.get("agent") == "maestro" and session.get("location", {}).get("directory") == cwd,
         "Actual consumer GET Session response does not match verifier placement")
    output = evidence.json(refs["verifierStdout"])
    need(set(output) == {"status", "unit", "sourceIdentity", "sourceRevision", "sourceBlob", "helperBlob", "receiptHash"}
         and output.get("status") == "PASS" and output.get("unit") == UNIT
         and output.get("sourceIdentity") == body["sourceIdentity"] and output.get("sourceRevision") == landed
         and output.get("sourceBlob") == blobs[UNIT] and output.get("helperBlob") == blobs[HELPER]
         and output.get("receiptHash") == body["receiptHash"], "Actual Atlas verifier PASS does not bind fresh landed receipt")


def check_history(links, evidence, expected_previous_sha):
    history = links["history"]
    need(evidence.hash(history["originalReturn"]) == ORIGINAL_SHA, "Original return contract/history changed")
    need(digest(expected_previous_sha) and evidence.hash(history["previousReturn"]) == expected_previous_sha,
         "Use the explicitly selected prior record, not an assumed latest staging")
    for name in ("originalReturn", "previousReturn"):
        previous = evidence.json(history[name])
        need(previous.get("schema_version") == "1.0.0" and previous.get("record_type") == "actual-execution-return"
             and isinstance(previous.get("native_stages"), list) and isinstance(previous.get("failures_and_holds"), list),
             "Retained historical return is incomplete")
    need(evidence.hash(history["v9DiagnosticFailure"]) == V9_FAILURE_SHA
         and evidence.hash(history["v9DiagnosticLog"]) == V9_LOG_SHA,
         "Historical V9 C7 diagnostic failure was not preserved byte-exactly")
    evidence.refs(history.get("transportFailureEvidenceRefs"))
    evidence.refs(history.get("additionalEvidenceRefs"), nonempty=False)
    # Historical grant/plan/owner can precede current host; there is no timestamp cutoff.
    return [history[k] for k in ("originalReturn", "previousReturn", "v9DiagnosticFailure", "v9DiagnosticLog")] + \
        history["transportFailureEvidenceRefs"] + history["additionalEvidenceRefs"]


def audit_projection(index, audit_id):
    """Exclude only the audit's self-reference/finalization; all other evidence stays."""
    result = copy.deepcopy(index)
    result.pop("final_review")
    result["overall_status"] = "PENDING_INDEPENDENT_REVIEW"
    result["evidence"] = [e for e in result["evidence"] if e["id"] != audit_id]
    result["native_stages"] = [
        {"stage": s["stage"], "requirement": s["requirement"]}
        if s["stage"] == "independent_evidence_review" else s for s in result["native_stages"]]
    return sha(canonical(result))


def check_audit(index, links, evidence, host, stages, history_refs, projection_sha):
    audit_id = links["audit"]
    audit = evidence.json(audit_id)
    need(audit.get("schema") == "sol-independent-return-audit-v11"
         and audit.get("projectionSHA256") == projection_sha
         and audit.get("executionHost") == host and audit.get("runtimeRevision") == RUNTIME,
         "Independent audit does not bind this exact final return projection")
    need(text(audit.get("reviewer_identity")) and audit.get("reviewer_identity") != links["returnAuthor"]
         and audit.get("independent_of_author") is True and text(audit.get("context_start"))
         and audit.get("result") == "PASS" and audit.get("unresolved_blocking_findings") == [],
         "Actual independent PASS audit is absent or has an unresolved blocking finding")
    need(isinstance(audit.get("findings"), list) and isinstance(audit.get("resolved_findings"), list),
         "Audit must retain findings and their resolutions")
    evidence.refs(audit.get("evidence_refs"))
    need(audit_id in audit["evidence_refs"], "Final review must cite the actual audit record")
    reviewed = audit.get("reviewedEvidenceRefs")
    evidence.refs(reviewed)
    need(set(reviewed) == set(evidence.rows) - {audit_id}
         and set(audit.get("reviewedHistoryRefs", [])) == set(history_refs),
         "Independent audit did not enumerate all retained evidence/history")
    # The final-review pointer names the audit itself; reviewedEvidenceRefs never does.
    row_without_digest = {k: v for k, v in evidence.rows[audit_id].items() if k != "sha256"}
    need(audit.get("auditEvidenceRecord") == row_without_digest,
         "Excluded audit evidence metadata changed after review")
    final = {k: audit[k] for k in FINAL_REVIEW_KEYS}
    need(index["final_review"] == final and audit_id in stages["independent_evidence_review"]["evidence_refs"],
         "Excluded final-review fields do not match the actual independent audit")
    assessments = audit.get("stageAssessments")
    need(isinstance(assessments, list) and len(assessments) == 20
         and {x.get("stage") for x in assessments} == set(stages), "Audit must assess all 20 native stages")
    for item in assessments:
        stage = stages[item["stage"]]
        need(item.get("indexStage") == stage and text(item.get("assessment")),
             "Audit stage assessment differs from final index")
        if stage["state"] == "NOT_APPLICABLE":
            need(text(item.get("notApplicableJustification")), "Audit did not assess the NOT_APPLICABLE basis")
    return audit


def event_value(value):
    """Compare native facts without inventing H3 raw-data fields or removing seals."""
    need(isinstance(value, dict) and all(k in value for k in ('id', 'seq', 'type', 'data'))
         and text(value['id']) and type(value['seq']) is int and text(value['type'])
         and isinstance(value['data'], dict), 'Malformed retained native event')
    return {k: value[k] for k in ('id', 'seq', 'type', 'data')}


def check_source_qualifications(links, evidence, execution_sha, post_hold_sha):
    result = {}
    configs = {
        'execution': (execution_sha, 20, '.github/workflows/sol-v11-execution.yml',
                      {'first_task_v11.py': FIRST_TASK_SOURCE_SHA, 'owner_reply_v11.py': OWNER_REPLY_SOURCE_SHA}),
        'postHold': (post_hold_sha, 22, '.github/workflows/sol-v11-post-hold.yml',
                     {'task_continuation_v11.py': CONTINUATION_SOURCE_SHA,
                      'observe-task-continuation-v11.py': COMPLETION_OBSERVER_SHA}),
    }
    need(set(links['sourceQualifications']) == set(configs), 'Current operator qualification roster differs')
    for name, (expected_sha, count, workflow, required_modules) in configs.items():
        refs = links['sourceQualifications'][name]
        need(digest(expected_sha) and evidence.hash(refs['manifest']) == expected_sha,
             'Use the explicitly qualified current source manifest: ' + name)
        manifest, roster, outcomes, run, jobs = (evidence.json(refs[k]) for k in
                                                ('manifest', 'roster', 'outcomes', 'run', 'jobs'))
        entries = manifest.get('files')
        need(isinstance(entries, list) and entries, 'Qualified source manifest roster absent')
        members = []
        for entry in entries:
            path = entry.get('path', entry.get('file'))
            relative_path(path)
            need(type(entry.get('bytes')) is int and entry['bytes'] >= 0 and digest(entry.get('sha256')),
                 'Malformed qualified source member')
            members.append({'path': path, 'bytes': entry['bytes'], 'sha256': entry['sha256']})
        need(len({e['path'] for e in members}) == len(members)
             and {e['path']: e['sha256'] for e in members}.items() >= required_modules.items(),
             'Qualified formatter/observer source differs')
        need(roster.get('manifestSHA256') == expected_sha and roster.get('files') == members,
             'Actual Linux source roster differs from the retained source manifest')
        need(run.get('status') == 'completed' and run.get('conclusion') == 'success'
             and run.get('path') == workflow and run.get('head_branch') == 'sol-v11-operators'
             and run.get('repository', {}).get('full_name') == 'gustavomhss/hugr-orchestra',
             'Actual operator qualification workflow did not succeed')
        need(isinstance(jobs.get('jobs'), list), 'Retain the actual qualification attempt/jobs response')
        selected = [j for j in jobs['jobs'] if j.get('id') == refs['jobID']]
        need(len(selected) == 1, 'Actual qualification job is absent or ambiguous')
        job = selected[0]
        need(job.get('run_id') == run['id'] and job.get('run_attempt') == run['run_attempt']
             and job.get('head_sha') == run['head_sha'] and job.get('status') == 'completed'
             and job.get('conclusion') == 'success' and 'ubuntu-24.04' in job.get('labels', []),
             'Source qualification is not the actual successful Linux job/attempt')
        for item, commit_key in ((roster, 'commit'), (outcomes, 'sourceCommit')):
            need(item.get('runID') == run['id'] and item.get('attempt') == run['run_attempt']
                 and item.get(commit_key) == run['head_sha'], 'Qualification artifact attribution differs')
        need(outcomes.get('sourceRoster') == outcomes.get('guards') == 'success'
             and outcomes.get('branch') == run['head_branch'], 'Actual source/guard steps did not pass')
        log = evidence.raw[evidence.require(refs['log'])].decode('utf-8')
        need(len(re.findall(r'(?m)^Ran ' + str(count) + r' tests? in .+$', log)) == 1
             and re.search(r'(?m)^OK\s*$', log) is not None
             and not re.search(r'(?m)^(?:FAILED|ERROR|FAIL:|ERROR:)', log),
             'Retained actual qualification log does not contain the expected successful test execution')
        result[name] = {'sourceManifestSHA256': expected_sha, 'sourceCommit': run['head_sha'],
                        'runID': run['id'], 'jobID': job['id'], 'attempt': run['run_attempt'], 'testsRun': count}
    return result


def check_v11_authority(links, evidence, observation, completion, host):
    refs = links['v11']
    owner, state, dispatch = (evidence.json(refs[k]) for k in ('ownerPreparation', 'preparationState', 'firstDispatch'))
    need(owner.get('schema') == 'sol-delegated-owner-v11-prepared-v1' and owner.get('executionHost') == host
         and owner.get('ownerApprovalSHA256') == OWNER_SHA and owner.get('scriptSHA256') == OWNER_REPLY_SOURCE_SHA,
         'Current delegated owner preparation provenance differs')
    need(owner.get('state') == state and owner.get('sourcePins', {}).get('preparation-state.json') == evidence.hash(refs['preparationState']),
         'Owner preparation does not preserve the original V11 state bytes')
    need(state.get('sessionID') == SESSION and state.get('projectID') == PROJECT
         and state.get('runtimeRevision') == RUNTIME and state.get('workCardID') == 'sol-native-scope-recovery-v11'
         and state.get('methodVersion') == 'sol-recovery-20261202-v11'
         and all(state.get(k) == host[v] for k, v in (('hostRun', 'runID'), ('hostJob', 'jobID'), ('hostAttempt', 'attempt'))),
         'Actual current V11 state/host differs')
    prompt = owner.get('input', {}).get('intent', {}).get('prompt')
    need(isinstance(prompt, str) and len(prompt.encode()) == INTENT_BYTES and sha(prompt.encode()) == INTENT_SHA
         and sha(('backend\0' + prompt + '\0').encode()) == INTENT_HASH and state.get('intentSHA256') == INTENT_SHA
         and owner['sourcePins'].get('execution-intent.txt') == INTENT_SHA, 'Approved full V11 intent differs')
    request = base64.b64decode(owner['requestB64'], validate=True)
    need(sha(request) == owner['requestSHA256'] and parse(request) ==
         {'prompt': {'text': 'aprovo'}, 'delivery': 'queue', 'resume': True}, 'Delegated owner request differs')
    delegation = owner.get('delegation', {})
    need(delegation.get('authorizedText') == 'aprovo' and delegation.get('userAuthorizedDelegatedSubmission') is True
         and delegation.get('physicalUserTyping') is False and delegation.get('currentScopeAuthorizationSHA256') == OWNER_SHA,
         'Retained delegation must not be relabeled as physical typing or native authority')
    need(dispatch.get('schema') == 'sol-v11-first-dispatch-observation' and dispatch.get('state') == 'first-dispatch-observed'
         and dispatch.get('executionHost') == host and dispatch.get('sessionID') == SESSION
         and dispatch.get('snapshotStable') is True and dispatch.get('readOnly') is True
         and dispatch.get('postAttempted') is False and dispatch.get('operatorSourceSHA256') == FIRST_TASK_SOURCE_SHA
         and dispatch.get('preparationSHA256') == evidence.hash(refs['ownerPreparation']),
         'Actual first-dispatch observation/source/owner link differs')
    for key in ('planRevisionID', 'contextRecordID', 'workCardHash'):
        need(dispatch.get(key) == state[key], 'First dispatch differs from current state: ' + key)
    need(dispatch.get('validationRecordID') == owner['validationRecordID'] and dispatch.get('intentSHA256') == INTENT_SHA
         and dispatch.get('taskIntentHash') == INTENT_HASH and dispatch.get('token') == TOKEN,
         'First dispatch current VALID/intent/token differs')
    held = observation['immutableNativeRecords']
    for old_name, new_name in (('native-plan.json', 'plan'), ('native-context.json', 'context'),
                                ('native-validation.json', 'validation'), ('native-review.json', 'planReview')):
        need(event_value(owner['records'][old_name]) == event_value(held[new_name]),
             'A V11 approval record changed before completion: ' + new_name)
    valid = held['validation']['data']
    need(held['validation']['id'] == owner['validationRecordID'] and valid.get('outcome') == 'VALID'
         and all(valid.get(k) == state[k] for k in ('planRevisionID', 'contextRecordID', 'contextHash', 'workCardID', 'workCardHash')),
         'Completion VALID does not bind original V11 state')
    authority = dispatch['authority']; admitted, decision, grant = (authority[k] for k in ('ownerAdmission', 'decision', 'authorization'))
    pd = owner['records']['native-presentation.json']['data']; d, g = decision['data'], grant['data']
    need(admitted['type'] == 'session.next.prompt.admitted.1' and admitted['data'].get('prompt') == {'text': 'aprovo'}
         and admitted['data'].get('delivery') == 'queue'
         and admitted['data'].get('messageID') == authority.get('approvalMessageID') == d.get('approvalMessageID') == g.get('approvalMessageID')
         and digest(authority.get('approvalMessageSHA256')),
         'Actual first owner admission/decision/grant message link differs')
    need(decision['type'] == 'maestro.approval.decided.1' and d.get('outcome') == 'APPROVED'
         and d.get('sessionID') == SESSION and d.get('projectID') == PROJECT and d.get('memberID') == 'maestro'
         and d.get('presentationID') == pd['id'] and d.get('presentationMessageID') == pd['assistantMessageID']
         and d.get('methodVersion') == pd['methodVersion'] == 'owner-execution-sol-native-scope-v1',
         'Actual decision is not the V11 presentation approval')
    for key in ('planRevisionID', 'validationRecordID', 'revisionHash', 'validationHash', 'contextHash', 'policyHash', 'taskHash'):
        need(d.get(key) == pd[key], 'Decision presentation hash differs: ' + key)
    need(decision['id'] == 'evt_maestro_approval_decision_' + sha('\0'.join((SESSION, d['approvalMessageID'], d['methodVersion'])).encode())
         and grant['id'] == 'evt_maestro_authorization_' + sha('\0'.join((SESSION, owner['validationRecordID'], d['approvalMessageID'])).encode()),
         'Actual V11 decision/grant identity differs')
    need(grant['type'] == 'maestro.authorization.granted.1' and event_value(grant) == event_value(held['authorization'])
         and g.get('sessionID') == SESSION and g.get('projectID') == PROJECT
         and g.get('validationRecordID') == owner['validationRecordID'] and g.get('workCardHash') == state['workCardHash']
         and g.get('routedMemberID') == 'backend' and g.get('reviewerID') == 'lucy'
         and g.get('taskIntentHash') == INTENT_HASH and g.get('methodVersion') == 'authorization-v1',
         'Current native grant does not authorize the completed V11 work')
    need(type(owner.get('expectedSequence')) is int and type(authority.get('ownerMessageSequence')) is int
         and owner['expectedSequence'] < admitted['seq'] < authority['ownerMessageSequence'] < decision['seq'] < grant['seq'],
         'Actual first reply/decision/grant chronology differs')
    original = held['taskCall']['data'].get('input')
    need(isinstance(original, dict) and set(original) == {'description', 'prompt', 'subagent_type', 'authorizationID', 'workflow', 'writePaths'}
         and text(original.get('description')) and original['prompt'] == prompt and original['subagent_type'] == 'backend'
         and original['authorizationID'] == grant['id'] and original['writePaths'] == [UNIT, FROZEN_TEST]
         and original['workflow'] == {'documentID': '894f3fb3-d039-4286-95b0-bc612a133ea1',
              'planRevisionID': state['planRevisionID'], 'parameters': TASK_PARAMETERS}, 'Original native Task differs from the six approved fields')
    need(dispatch.get('taskInput') == original and dispatch.get('taskInputSHA256') == sha(canonical(original))
         and dispatch.get('taskInputEncoding') == 'canonical-json-sorted-keys-utf8'
         and dispatch.get('taskCallEventID') == held['taskCall']['id'] and dispatch.get('reservationID') == held['reservation']['id']
         and dispatch.get('authorizationID') == grant['id'], 'First Task observation and immutable native records differ')
    child = 'ses_maestro_dispatch_' + sha(grant['id'].encode())
    need(child == dispatch.get('executionSessionID') == completion['executionSessionID']
         and held['reservation']['id'] == 'evt_maestro_dispatch_' + sha(grant['id'].encode())
         and held['reservation']['data'].get('authorizationID') == grant['id']
         and held['reservation']['data'].get('childSessionID') == child
         and held['reservation']['data'].get('taskIntentHash') == INTENT_HASH,
         'Completion is not the observed grant-derived child/reservation')
    need(completion['current'].get('token') == held['workflowBound']['data'].get('token') == held['hold']['data'].get('token') == TOKEN,
         'Completion used another arm')
    logical_task = completion['taskID']
    need(text(logical_task) and logical_task != child and logical_task == held['taskBound']['data'].get('taskId')
         == held['workflowBound']['data'].get('binding', {}).get('logicalTaskID')
         and completion['taskCall']['data'].get('input') == dict(original, task_id=logical_task),
         'Continuation must preserve the original six fields and add only its actual logical task_id')
    pins = dispatch.get('evidence')
    need(isinstance(pins, list) and len(pins) == 8 and len({p['id'] for p in pins}) == 8
         and all(type(p.get('seq')) is int and text(p.get('type')) and digest(p.get('rawDataSHA256')) for p in pins),
         'Retain the eight actual first-dispatch event descriptors')
    pin_by_id = {p['id']: p for p in pins}
    for event in (admitted, decision, grant, held['taskCall'], held['reservation']):
        pin = pin_by_id.get(event['id'])
        need(pin is not None and all(pin[k] == event[k] for k in ('id', 'seq', 'type')),
             'First-dispatch event descriptor does not bind the completed native record')
        if 'rawDataSHA256' in event:
            need(pin['rawDataSHA256'] == event['rawDataSHA256'], 'Retained native raw-data pin changed')
    need(type(dispatch.get('parentHead')) is int and dispatch['parentHead'] >= held['reservation']['seq']
         and observation.get('parentHead', -1) >= dispatch['parentHead'], 'Actual completion precedes its first dispatch')
    return {'ownerPreparationSHA256': evidence.hash(refs['ownerPreparation']), 'firstDispatchSHA256': evidence.hash(refs['firstDispatch']),
            'planRevisionID': state['planRevisionID'], 'validationRecordID': owner['validationRecordID'],
            'authorizationID': grant['id'], 'executionSessionID': child, 'taskID': logical_task, 'token': TOKEN}


def check_scope_reconciliation(index, links, evidence, audit):
    """The independent auditor assesses legitimate metadata changes and claim limits."""
    previous_id = links['history']['previousReturn']
    previous = evidence.json(previous_id)
    original = evidence.json(links['history']['originalReturn'])
    need(index['policy_binding'].get('rule') == original['policy_binding'].get('rule')
         and text(index['policy_binding'].get('rule')), 'Preserve the original native-policy versus SOL-composition rule')
    records = audit.get('scopeReconciliation')
    domains = {'policy_binding', 'sol', 'team', 'capacity', 'failures_and_holds'}
    need(isinstance(records, list) and len(records) == len(domains) and {r.get('field') for r in records} == domains,
         'Independent audit must explicitly reconcile policy, scope limits and failures')
    for row in records:
        name = row['field']
        need(row.get('previousReturnEvidence') == previous_id and row.get('previousValueSHA256') == sha(canonical(previous[name]))
             and row.get('currentValueSHA256') == sha(canonical(index[name])) and text(row.get('assessment')),
             'Scope/failure assessment does not bind the actual previous and current values')
        evidence.refs(row.get('evidence_refs'))
        need(type(row.get('promotesUnestablishedClaims')) is bool,
             'Auditor must state whether the current scope text promotes an unestablished claim')
        if row['promotesUnestablishedClaims']:
            evidence.refs(row.get('applicableClaimEvidenceRefs'))
            need(text(row.get('claimEvidenceAssessment')), 'Any new claim needs an explicit applicable-evidence assessment')
    before = previous['policy_binding'].get('unbound_requirements', [])
    after = index['policy_binding'].get('unbound_requirements', [])
    need(isinstance(before, list) and isinstance(after, list) and all(text(x) for x in before + after),
         'Policy unbound requirements must remain explicit')
    omitted = set(before) - set(after)
    dispositions = audit.get('unboundRequirementDispositions', [])
    need(isinstance(dispositions, list) and len(dispositions) == len(omitted)
         and {d.get('requirement') for d in dispositions} == omitted,
         'A previous unbound requirement disappeared without an audited disposition')
    for disposition in dispositions:
        need(text(disposition.get('assessment')), 'Omitted requirement disposition needs an assessment')
        evidence.refs(disposition.get('evidence_refs'))


def validate(root, index_raw, links_id, contract, host, mapping_sha, helper_sha,
             previous_sha, execution_package_sha, post_hold_package_sha, packer_sha, projection=False):
    index = parse(index_raw)
    stages = contract_shape(index, contract)
    evidence = Evidence(root, index["evidence"], contract["evidenceRecordFields"])
    links = evidence.json(links_id)
    need(links.get("schema") == "sol-final-return-crosslinks-v11" and text(links.get("returnAuthor"))
         and text(links.get("audit")), "Explicit packaging crosslinks/author/audit ID are required")
    for ref in referenced_ids(index):
        if projection and ref == links["audit"] and ref not in evidence.rows:
            continue
        evidence.require(ref)
    check_stages(stages, evidence, projection)
    if not projection:
        need(index["overall_status"] == "COMPLETE_NATIVE_QUALIFICATION", "Final completion was not asserted by the actual reviewed index")
    need(packer_sha == PACKER_SHA, "The original v6 packer source must remain byte-exact")
    transport = check_transport(index, links, evidence, host, mapping_sha, helper_sha)
    qualifications = check_source_qualifications(links, evidence, execution_package_sha, post_hold_package_sha)
    observation = evidence.json(links["completion"])
    complete = evidence.json(links["completionRecord"])
    record = check_completion(observation, complete, host)
    need(evidence.raw[links["completionRecord"]] == (json.dumps(record, ensure_ascii=False, indent=2) + "\n").encode(),
         "Separate completion bytes differ from the qualified pure projection")
    current_authority = check_v11_authority(links, evidence, observation, record, host)
    candidate, landed, blobs = check_candidate_and_merge(index, links, evidence, record, host)
    check_atlas(links, evidence, host, candidate, landed, blobs)
    history_refs = check_history(links, evidence, previous_sha)
    # These stage rows must point to the real downstream proofs, not unrelated PASS files.
    required_refs = {
        "owner_reply": [links["v11"]["ownerPreparation"], links["v11"]["firstDispatch"]],
        "authorization": [links["v11"]["firstDispatch"]],
        "worker_execution": [links["v11"]["firstDispatch"], links["completion"], links["completionRecord"]],
        "relay_evaluations": [links["completion"], links["completionRecord"]],
        "native_code_review": [links["completion"]],
        "current_linux_ci": [links["candidate"]["publication"]],
        "integration": [links["integration"]["pullRequest"], links["integration"]["mergeResponse"]],
        "atlas_after": [links["atlas"]["events"], links["atlas"]["wrapper"], links["atlas"]["verifierStdout"]],
    }
    for name, refs in required_refs.items():
        need(set(refs) <= set(stages[name]["evidence_refs"]), "Stage does not cite its actual bound proof: " + name)
    projection_sha = audit_projection(index, links["audit"])
    if not projection:
        audit = check_audit(index, links, evidence, host, stages, history_refs, projection_sha)
        check_scope_reconciliation(index, links, evidence, audit)
    return {"schema": "sol-final-return-validation-v11", "validation": "PASS",
            "scope": "offline-integrity-and-crosslinks" if not projection else "pre-audit-projection-only",
            "indexSHA256": sha(index_raw), "auditProjectionSHA256": projection_sha,
            "executionHost": host, "runtimeRevision": RUNTIME,
            "historicalRestoration": transport, "currentAuthority": current_authority,
            "sourceQualifications": qualifications, "packerSHA256": PACKER_SHA,
            "topLevelKeys": 24, "nativeStages": 20, "evidenceRecords": len(evidence.rows),
            "candidateCommit": candidate, "landedCommit": landed,
            "nativeQualificationCreated": False, "independentAuditCreated": False, "zipCreated": False,
            "limitations": ["Native authenticity and real reviewer independence require the retained observations and actual audit.",
                            "This guard does not award any SOL/team/capacity claim or change recorded policy limits.",
                            "Historical diagnostic FAIL/technical transport failures retain their original attribution.",
                            "Native checklist ledger cryptographic verification was not performed; no secret key was read."]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--staging", required=True)
    parser.add_argument("--index-sha256", required=True)
    parser.add_argument("--crosslinks-id", required=True)
    parser.add_argument("--run", type=int, required=True)
    parser.add_argument("--job", type=int, required=True)
    parser.add_argument("--attempt", type=int, required=True)
    parser.add_argument("--workflow-source", required=True)
    parser.add_argument("--branch", required=True)
    parser.add_argument("--mapping-sha256", required=True)
    parser.add_argument("--restoration-helper-sha256", required=True)
    parser.add_argument("--previous-return-sha256", required=True)
    parser.add_argument("--execution-package-sha256", required=True)
    parser.add_argument("--post-hold-package-sha256", required=True)
    parser.add_argument("--packer-source", required=True)
    parser.add_argument("--projection-only", action="store_true")
    args = parser.parse_args()
    root = Path(args.staging)
    need(root.is_absolute() and root.is_dir() and root.resolve(strict=True) == root,
         "Use a canonical existing staging directory")
    contract_raw = file_bytes(Path(__file__).resolve().parent / "original-contract.json")
    need(sha(contract_raw) == CONTRACT_SHA, "Original contract extraction changed")
    raw = file_bytes(root / "receipt-index.json")
    need(digest(args.index_sha256) and sha(raw) == args.index_sha256, "Index differs from supplied reviewed bytes")
    host = {"runID": args.run, "jobID": args.job, "attempt": args.attempt,
            "workflowSource": args.workflow_source, "branch": args.branch}
    result = validate(root, raw, args.crosslinks_id, parse(contract_raw), host,
                      args.mapping_sha256, args.restoration_helper_sha256,
                      args.previous_return_sha256, args.execution_package_sha256,
                      args.post_hold_package_sha256, sha(file_bytes(Path(args.packer_source))), args.projection_only)
    # Re-read only after validation, so the returned digest never refers to a moved index.
    need(file_bytes(root / "receipt-index.json") == raw, "Index changed during validation")
    print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (InvalidReturn, KeyError, TypeError, ValueError, OSError) as error:
        print(json.dumps({"schema": "sol-final-return-validation-v11", "validation": "HOLD",
                          "error": str(error), "nativeQualificationCreated": False}), file=sys.stderr)
        raise SystemExit(2)
