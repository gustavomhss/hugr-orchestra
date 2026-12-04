"""Explicit synthetic Final R15 evidence. No fixture is native execution or actual CI."""
import contextlib
import copy
import json
import os
from pathlib import Path
from unittest import mock

import validate_final_return_r15 as M
import r15_source as L


def raw(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode()


class Evidence:
    def __init__(self):
        self.raw = {}
    def add(self, name, value):
        self.raw[name] = value if type(value) is bytes else raw(value)
        return name
    def require(self, name):
        if name not in self.raw:
            raise ValueError("Synthetic evidence absent: " + name)
        return name
    def hash(self, name):
        return M.sha(self.raw[self.require(name)])
    def json(self, name):
        return json.loads(self.raw[self.require(name)])


def load():
    directory = Path(__file__).resolve().parent
    manifest_raw = (directory / "source-manifest.json").read_bytes()
    manifest = json.loads(manifest_raw)
    scripts = directory.parent; current = scripts / "sol-native-recovery-r15"; shared = current / "shared"
    paths = {"nativeBridge": current / "native-bridge", "restorer": current / "restore",
        "credentials": current / "credentials", "nativeR6": shared / "native-round-r14-r6",
        "historicalHandoff": shared / "handoff-r13-r3", "handoffR14": shared / "handoff-r14-r5",
        "legacyRestorer": shared / "restorer-r13", "historicalFinal": scripts / "sol-v11-final-return-r13",
        "historicalTail": scripts / "sol-v11-tail-r13-r2", "c2": scripts / "sol-c2-supplement-r14",
        "tail": scripts / "sol-v11-tail-r15", "credentialRenewal": scripts / "sol-credential-renew-r15",
        "getterC2": scripts / "sol-c2-typeerror-r15"}
    if "controlAddendum" in manifest["externalDependencies"]:
        paths["controlAddendum"] = scripts / "sol-control-addendum-r15"
    if os.environ.get("SOL_FINAL_R15_DEPENDENCIES"):
        paths = {key: Path(value) for key, value in
                 json.loads(Path(os.environ["SOL_FINAL_R15_DEPENDENCIES"]).read_text())["directories"].items()}
    return M.load_package(M.sha(manifest_raw), paths, manifest["externalDependencies"], directory)


class CurrentFixture:
    """Reuse the qualified new Handoff fixture's setup, without running its test methods."""
    def __init__(self, package, add_cleanup):
        self.package = package; self.stack = contextlib.ExitStack()
        add_cleanup(self.close)
        native = package.external["nativeBridge"]; files = native["files"]; directory = native["directory"]
        bridge_fixture = L.module("final_r15_synthetic_bridge", files["synthetic_bridge_r15.py"],
            directory / "synthetic_bridge_r15.py", {"native_bridge_r15": package.nativeEntry})
        tests = L.module("final_r15_synthetic_handoff_setup", files["test_handoff_bridge_r15.py"],
            directory / "test_handoff_bridge_r15.py",
            {"handoff_bridge_r15": package.handoff, "synthetic_bridge_r15": bridge_fixture})
        self.stack.enter_context(mock.patch.object(tests, "bootstrap_for_tests", return_value=package.nativeEnv))
        h = tests.HandoffR15Tests("test_complete_real_restorer_cold_native_and_handoff_reconstruction")
        self.h = h
        try:
            h.setUp()
        except BaseException:
            h.doCleanups(); self.stack.close(); raise
        self.stack.callback(h.doCleanups)
        for name, value in (("handoffBridge", h.bridge), ("handoffModules", h.modules),
                            ("handoffSource", h.bridge["source"]), ("handoffPrep", h.p),
                            ("handoffAuthority", h.bridge["authority"]), ("handoffFiles", h.files)):
            self.stack.enter_context(mock.patch.object(package, name, value))
        V = package.historical.support.base
        for name, value in (("OWNER_SHA", M.sha(h.f.raws["ownerScope"])),
                            ("INTENT_SHA", h.f.c.INTENT_SHA), ("INTENT_BYTES", len(h.f.raws["originalIntent"])),
                            ("INTENT_HASH", h.f.c.TASK_INTENT)):
            self.stack.enter_context(mock.patch.object(V, name, value))
        self.bundle, self.bound, self.context = h.bundle, h.bound, h.context
        self.b = h.b; self.host = self.bound["authority"]["executionHost"]
        self.pins = dict(self.bound["authority"]["transportPins"],
            restorationHelperSHA256=M.sha(package.external["restorer"]["files"]["restore_r15.py"]))
        # Both fields come from the native event producer, outside the tool input.
        owner_raws = dict(h.owner_raws)
        presented = self.b.parsed(owner_raws["native-presentation.json"])
        presented["data"].update(taskHash=V.sha(b"SYNTHETIC Final R15 runtime task binding"),
                                 assistantMessageID="msg_synthetic_final_presenter")
        owner_raws["native-presentation.json"] = self.b.encoded(presented)
        self.owner = h.p.owner_from_raws(owner_raws, h.f.raws["ownerScope"], self.context, h.modules,
                                        h.files, h.manifest, h.operator, h.owner_head, self.bundle)
        self.dispatch = copy.deepcopy(h.dispatch); self.held = copy.deepcopy(h.held)
        self.dispatch["preparationSHA256"] = V.sha(self.b.encoded(self.owner))
        self.complete_synthetic_task_records(V)
        self.add_post_task_readback(self.dispatch)
        self.add_post_task_readback(self.held)
        self.evidence = E = Evidence()
        self.refs = refs = {}
        def add(key, value):
            refs[key] = E.add("r15-" + key, value)
        add("authorityBundle", self.b.encoded(self.bundle))
        add("authorityExport", self.bound["authorityRaw"])
        add("preparationState", self.bound["currentRaws"]["preparation-state.json"])
        add("currentReview", self.bound["currentRaws"]["native-review.json"])
        add("c6Readback", self.b.unpack(self.bound["c6"]["readback"]))
        add("campaign", self.bound["campaign"]["raw"])
        add("restorationBundle", self.b.unpack(self.bound["campaign"]["bundle"]["restoration"]))
        add("coldBundle", self.b.unpack(self.bound["campaign"]["bundle"]["cold"]))
        add("ownerPreparation", self.b.encoded(self.owner))
        add("firstDispatch", self.b.encoded(self.dispatch))
        add("heldObservation", self.b.encoded(self.held))
        getter = h.f.getter_bundle
        add("getterQualification", self.b.encoded({"readback": getter["reviewerReadback"],
            **{name: getter["qualification"]["evidence"][name] for name in ("run", "jobs")}}))
        self.links = {"r15": refs, "transport": {}}
        restored = self.b.parsed(E.raw[refs["restorationBundle"]])
        cold = self.b.parsed(E.raw[refs["coldBundle"]])
        for ref, asset in (("restorationBinding", "binding"), ("mapping", "mapping"), ("bootstrap", "restoration"),
                           ("sourceInventory", "inventory"), ("sourceBoundaryFacts", "facts"),
                           ("checkpointReceipt", "checkpointReceipt"), ("filesystemManifest", "filesystemManifest"),
                           ("pairedInstallation", "pairedInstallation")):
            self.links["transport"][ref] = E.add("transport-" + ref, self.b.unpack(restored["assets"][asset]))
        for ref, asset in (("coldGate", "gate"), ("coldInspection", "inspection"), ("coldRehydration", "receipt")):
            self.links["transport"][ref] = E.add("transport-" + ref, package.nativeEnv["credentials"].unpack(cold[asset]))
        self.links["transport"]["restorationHelper"] = E.add("transport-helper", package.external["restorer"]["files"]["restore_r15.py"])
        history = self.bound["campaign"]["history"]
        reconciliation = self.b.parsed(self.b.unpack(history["c6"]["reconciliation"]))
        for key, value in (
            ("historicalValidationPreparation", history["validationRaw"]),
            ("historicalValidationEnvelope", history["envelopeRaw"]),
            ("historicalPlanReconciliation", self.b.unpack(history["c6"]["reconciliation"])),
            ("historicalPlanObserverFailure", self.b.unpack(reconciliation["failedObserver"])),
            ("historicalValidationObserverFailure", self.b.unpack(history["envelope"]["failedObserver"])),
            ("historicalR14C6", self.b.unpack(history["c6"]["readback"])),
            ("historicalColdReceipt", package.nativeEnv["credentials"].unpack(cold["history"]["coldReceipt"])),
            ("historicalColdGate", package.nativeEnv["credentials"].unpack(cold["history"]["coldGate"])),
            ("historicalRefreshReceipt", package.nativeEnv["credentials"].unpack(cold["history"]["refreshReceipt"])),
        ):
            add(key, value)
        names = ("plan", "context", "validation", "planReview", "authorization", "reservation",
                 "taskCall", "taskOutcome", "indexPinned", "hold", "workflowBound", "taskBound", "originalReply")
        self.observation = {"immutableNativeRecords": {name: self.held[name] for name in names},
                            "parentHead": self.held["observation"]["parentHead"] + 20}
        task = copy.deepcopy(self.held["taskCall"]["data"]["input"])
        self.completion = {"executionSessionID": self.held["executionSessionID"], "taskID": self.held["taskID"],
            "current": {"token": V.TOKEN}, "taskCall": {"data": {"input": dict(task, task_id=self.held["taskID"])}}}
        self.policy, self.operator = M.current_policy(package, "nativeBridge")
        self.index = {"source": {"runtime_build_sha": V.RUNTIME, "repository": "gustavomhss/hugr-orchestra"},
            "environment": {"github_actions_run_url": "https://github.com/gustavomhss/hugr-orchestra/actions/runs/" + str(self.host["runID"]),
                "github_actions_job_id": self.host["jobID"], "run_attempt": self.host["attempt"]}}

    def complete_synthetic_task_records(self, V):
        """Extend the reused Handoff fixture with the receipts Final also verifies."""
        owner, dispatch, held = self.owner, self.dispatch, self.held
        presentation = owner["records"]["native-presentation.json"]["data"]
        message_id = "msg_synthetic_final_owner_reply"
        owner_head = owner["expectedSequence"]
        admission = {"id": "evt_synthetic_final_owner_admission", "seq": owner_head + 1,
                     "type": "session.next.prompt.admitted.1",
                     "data": {"messageID": message_id, "prompt": {"text": "aprovo"}, "delivery": "queue"}}
        method = presentation["methodVersion"]
        decision_id = "evt_maestro_approval_decision_" + V.sha("\0".join((V.SESSION, message_id, method)).encode())
        decision = {"id": decision_id, "seq": owner_head + 3, "type": "maestro.approval.decided.1",
                    "data": {key: presentation[key] for key in
                             ("planRevisionID", "validationRecordID", "revisionHash", "validationHash",
                              "contextHash", "policyHash", "taskHash")}}
        decision["data"].update(sessionID=V.SESSION, projectID=V.PROJECT, memberID="maestro", outcome="APPROVED",
                                presentationID=presentation["id"], presentationMessageID=presentation["assistantMessageID"],
                                approvalMessageID=message_id, methodVersion=method)
        grant_id = "evt_maestro_authorization_" + V.sha("\0".join(
            (V.SESSION, owner["validationRecordID"], message_id)).encode())
        task_child = "ses_maestro_dispatch_" + V.sha(grant_id.encode())
        grant = held["authorization"]
        grant.update(id=grant_id, seq=owner_head + 4)
        grant["data"].update(approvalMessageID=message_id, routedMemberID="backend",
                             reviewerID="lucy", methodVersion="authorization-v1")
        reservation = held["reservation"]
        reservation["id"] = "evt_maestro_dispatch_" + V.sha(grant_id.encode())
        reservation["data"].update(authorizationID=grant_id, childSessionID=task_child)
        task = held["taskCall"]
        task["data"]["tool"] = "task"
        task["data"]["input"]["authorizationID"] = grant_id
        held["executionSessionID"] = task_child
        for name in ("hold", "workflowBound", "taskBound", "indexPinned"):
            held[name]["aggregateID"] = task_child
        held["workflowBound"]["data"]["binding"]["executionSessionID"] = task_child
        held["current"]["binding"]["executionSessionID"] = task_child
        held["taskBound"]["data"]["taskId"] = held["taskID"]
        held["indexPinned"]["data"]["token"] = dispatch["token"]
        held["host"]["jobFileMatched"] = True
        held["observation"]["pendingInputs"] = 0
        pins = dispatch["evidence"]
        for pos, event in ((0, admission), (1, decision), (2, grant), (6, task), (7, reservation)):
            pins[pos] = dict({key: event[key] for key in ("id", "seq", "type")},
                             rawDataSHA256=V.sha(raw(event["data"])))
        dispatch.update(state="first-dispatch-observed", snapshotStable=True, readOnly=True, postAttempted=False,
                        authorizationID=grant_id, executionSessionID=task_child, reservationID=reservation["id"],
                        taskInput=task["data"]["input"], taskInputSHA256=V.sha(V.canonical(task["data"]["input"])),
                        authority={"ownerAdmission": admission, "decision": decision, "authorization": grant,
                                   "approvalMessageID": message_id, "approvalMessageSHA256": V.sha(b"SYNTHETIC reply"),
                                   "ownerMessageSequence": owner_head + 2},
                        r13NativeLinkReadback={"schema": "sol-v11-first-dispatch-native-links-r13",
                            "evidenceCount": len(pins), "taskCallEventID": task["id"],
                            "armToolBase": {"sessionID": V.SESSION, "assistantMessageID": "msg_synthetic_arm",
                                            "callID": "call_synthetic_arm"},
                            "nativeEventsChanged": False, "nativeAuthorityCreated": False})

    def add_post_task_readback(self, value):
        p, h = self.package, self.h
        proof = self.bound["campaign"]["restoration"]
        current = h.f.current_credential
        credential = p.nativeEnv["credentials"].verify_current(h.f.cold_bundle, proof, current,
            now=current["observedAtEpoch"], require_valid=False,
            source_manifest_sha=p.nativeEnv["dependencyPins"]["credentials"], qualifier=p.nativeEnv["qualifier"])
        filesystem = {"excludedCurrentTaskPaths": p.handoff.POST_EXCLUSIONS, "cleanCaseClaimed": False,
                      "synthetic": "actual preservation primitives are qualified separately"}
        state = self.bound["state"]; stage = state["c6EvidenceDelivery"]
        guard = {"schema": "sol-native-handoff-phase-readback-r15", "executionHost": self.host,
            "checkpointSourceHost": self.b.SOURCE_HOST, "historicalNativeProofHost": self.b.SOURCE_HOST,
            "sourceStateSHA256": self.bound["authority"]["stateSHA256"],
            "r15AuthoritySHA256": M.sha(self.bound["authorityRaw"]),
            "coldGateSHA256": credential["gateSHA256"], "contextHashes": proof["transportPins"],
            "filesystem": filesystem, "currentRestoration": {"proof": proof,
                "postTaskProtectedCohort": filesystem, "preTaskCleanCaseClaimed": False},
            "case": {"head": proof["case"]["head"], "tree": proof["case"]["tree"],
                "changedPaths": [p.historical.support.base.UNIT, p.historical.support.base.FROZEN_TEST],
                "untrackedFiles": 0, "indexAuthority": "actual native Task.IndexPinned and qualified H3"},
            "runtime": {"process": current["process"], "nativeBinary": current["nativeBinary"],
                "executionHost": current["executionHost"], "custody": current["custody"]},
            "credential": credential,
            "currentC6Files": {"schema": "sol-native-handoff-current-c6-files-r15", "members": 9,
                "readbackSHA256": state["c6ReadbackSHA256"],
                "files": stage["manifest"]["files"] + [stage["manifestFile"]] + state["c6ReadableEvidence"]["files"],
                "c6Reexecuted": False}, "postTask": True, "nativeAuthorityCreated": False,
            "historicalEvidenceRelabeled": False}
        value["r15CurrentGuard"] = guard
        if isinstance(value.get("report"), dict):
            value["report"]["r15CurrentGuard"] = guard

    def check(self):
        return self.package.r15_authority_evidence.check(self.package, self.links, self.evidence,
            self.observation, self.completion, self.host, self.pins,
            {"nativeBridge": self.policy}, {"nativeBridge": self.operator})

    def close(self):
        self.stack.close()


class HistoryFixture:
    def __init__(self, package, root):
        self.package = package
        old = package.historical; item = package.external["historicalFinal"]
        module = L.module("final_r15_retained_public_fixture", old.sourceBuffers["r13_test_fixtures.py"],
            item["directory"] / "r13_test_fixtures.py", {"validate_final_return_r13": package.oldEntry})
        self.value = x = module.Fixture(root, old); self.f = f = x.f
        f.links["r15"] = {"ownerPreparation": "owner", "preparationState": "state",
                         "firstDispatch": "dispatch", "heldObservation": "held-r13",
                         "historicalFixFirst": "synthetic-old-fix-first"}
        f.links["transport"] = {"historicalR13": copy.deepcopy(f.links["transport"])}
        recovered = copy.deepcopy(f.values["recovery-observation"])
        receipt = copy.deepcopy(recovered["r13Recovery"]["originalCall"]["reviewReceipts"][0])
        receipt.update(id="evt_synthetic_retained_fix_first", seq=7587); receipt["data"]["verdict"] = "FIX_FIRST"
        recovered["events"] = [event for event in recovered["events"] if not event["type"].startswith("maestro.review.received.")]
        recovered["events"].append(receipt); recovered["parentHead"] = 7596
        recovered["r13Recovery"]["originalCall"]["reviewReceipts"] = [receipt]
        f.add("recovery-observation", recovered); f.add("synthetic-old-fix-first", receipt)
        for name in ("owner", "dispatch", "held-r13"):
            record = copy.deepcopy(f.values[name])
            record["r15Provenance"] = record.pop("r13Provenance")
            record.pop("r13HistoricalReadonlyView", None); record.pop("r13IndexEpoch", None)
            f.add(name, record)

    @contextlib.contextmanager
    def oracles(self):
        with self.value.oracles(), mock.patch.object(self.package.nativeEnv["common"], "HISTORICAL_VALIDATION_HOST", self.value.host), \
             mock.patch.multiple(self.package.r15_history_evidence,
                FIX_FIRST_SHA256=self.f.hash("synthetic-old-fix-first"), FIX_FIRST_EVENT="evt_synthetic_retained_fix_first"):
            yield

    def policy(self, name):
        x = self.value
        return self.package.oldEntry.dynamic_policy(x.V, x.Q, self.f.links["r13"]["sourceQualifications"][name],
            self.f.evidence(), name, x.dynamic[name], x.A, x.N, x.E)[0]

    def historical_recovery(self):
        with self.oracles():
            retained = self.package.r15_history_evidence.transport(self.package, self.f.links, self.f.evidence())
            return self.package.r15_history_evidence.historical_recovery(self.package, retained["links"],
                self.f.evidence(), self.value.host, self.value.pins, self.f.values["owner"],
                self.policy("nativeRecoveryAdapter"))
