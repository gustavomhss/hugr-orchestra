"""Public synthetic composition fixtures. None is native authority or a private receipt."""
import base64
import contextlib
import copy
import hashlib
import json
import struct
from pathlib import Path
import types
from unittest import mock

import validate_final_return_r13 as M


def raw(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def b64(value):
    return base64.b64encode(value).decode()


def event(identity, seq, kind, data, aggregate=None):
    value = {"id": identity, "seq": seq, "type": kind, "data": data}
    if aggregate is not None:
        value["aggregateID"] = aggregate
    return value


class Fixture:
    def __init__(self, root, package):
        self.root, self.package = root, package
        self.N, self.E = package.native_adapter, package.index_epoch
        self.S, self.V, self.Q, self.T, self.A = (package.support, package.support.base,
            package.qualifications, package.transport, package.authority)
        V, S = self.V, self.S
        source = S.raw["test_final_return_v11.py"].decode()
        statement = "import validate_final_return_v11 as V\n"
        assert source.count(statement) == 1
        original = package.frozen.module_from(source.replace(statement, "", 1),
            S.directory / "test_final_return_v11.py", "r13_public_original_fixtures", {"V": V})
        self.f = original.Fixture(root)
        f = self.f
        self.host = {"runID": 900000000001, "jobID": 900000000002, "attempt": 1,
                     "workflowSource": "1" * 40, "branch": "sol-v10-transport"}
        self.host4 = {key: self.host[key] for key in ("runID", "jobID", "attempt")}
        self.host4["runtimeRevision"] = V.RUNTIME
        self.frozen_test = b"SYNTHETIC PUBLIC FROZEN TEST; never install\n"
        self.owner_scope = b"SYNTHETIC PUBLIC OWNER SCOPE; never submit\n"
        f.state["frozenTestSHA256"] = V.sha(self.frozen_test)
        f.add("state", f.state)
        seen = set()
        def later(value):
            if isinstance(value, dict):
                if id(value) in seen:
                    return
                seen.add(id(value))
                if "id" in value and "type" in value and type(value.get("seq")) is int and value["seq"] >= 7503:
                    value["seq"] += 1000
                for item in value.values():
                    later(item)
            elif isinstance(value, list):
                for item in value:
                    later(item)
        later([f.owner, f.dispatch, f.observation])
        f.host, f.host4 = copy.deepcopy(self.host), copy.deepcopy(self.host4)
        f.owner["executionHost"] = copy.deepcopy(self.host)
        f.owner["expectedSequence"] += 1000
        f.owner["ownerApprovalSHA256"] = V.sha(self.owner_scope)
        f.owner["delegation"]["currentScopeAuthorizationSHA256"] = V.sha(self.owner_scope)
        f.dispatch["executionHost"] = copy.deepcopy(self.host)
        f.dispatch["parentHead"] += 1000
        f.dispatch["authority"]["ownerMessageSequence"] += 1000
        f.observation.update(self.host4)
        f.observation["parentHead"] += 1000
        f.completion = V.projected_completion(f.observation)
        f.links["schema"] = "sol-final-return-crosslinks-r13"
        f.links["r13"] = {"sourceQualifications": {}, "heldObservation": "held-r13", "tailProvenance": "tail-proof"}
        self.synthetic_indices()
        self.qualifications()
        self.transport()
        self.handoff()
        self.recovery()
        self.observation_epoch()
        self.tail()
        f.candidate_merge()
        f.atlas()
        f.index["environment"] = {
            "github_actions_run_url": "https://github.com/gustavomhss/hugr-orchestra/actions/runs/" + str(self.host["runID"]),
            "github_actions_job_id": self.host["jobID"], "run_attempt": self.host["attempt"]}
        self.finish()

    def add(self, identity, value):
        return self.f.add(identity, value)

    def evidence(self):
        return self.f.evidence()

    def finish(self):
        f = self.f
        f.add("links", f.links)
        f.rows[:] = [row for row in f.rows if row["id"] != "audit"]
        for stage in f.index["native_stages"]:
            stage["evidence_refs"] = [row["id"] for row in f.rows]
        f.audit()

    def source_report(self, name, policy, manifest_raw):
        f, V = self.f, self.V
        prefix = "r13-qualification-" + name
        f.add(prefix + "-manifest", manifest_raw)
        manifest = json.loads(manifest_raw)
        rows = self.Q.members(V, manifest["files"])
        digest = f.hash(prefix + "-manifest")
        run = {"id": 900100 + len(f.rows), "run_attempt": 1, "head_sha": "f" * 40,
               "head_branch": "sol-v11-operators", "status": "completed", "conclusion": "success",
               "path": policy.get("workflow", self.Q.WORKFLOWS.get(name)),
               "repository": {"full_name": "gustavomhss/hugr-orchestra"}}
        job = {"id": run["id"] + 10000, "run_id": run["id"], "run_attempt": 1,
               "head_sha": run["head_sha"], "status": "completed", "conclusion": "success", "labels": ["ubuntu-24.04"]}
        roster = {"schema": policy["rosterSchema"], "files": rows}
        count, kind = policy["tests"], policy["format"]
        common = {"runID": run["id"], "attempt": 1, "sourceCommit": run["head_sha"]}
        if kind == "outcomes-string-identities":
            roster.update(manifestSHA256=digest, privatePayloadsIncluded=False,
                          runID=str(run["id"]), attempt="1", sourceCommit=run["head_sha"])
            f.add(prefix + "-outcomes", {"schema": policy["outcomesSchema"], "sourceOutcome": "success",
                "guardOutcome": "success", "runID": str(run["id"]), "attempt": "1", "sourceCommit": run["head_sha"]})
        elif kind == "credential-results":
            roster.update(sourceManifestSHA256=digest, status="PASS", sourceMembers=len(rows), testDefinitions=count,
                          runID=run["id"], attempt=1, commit=run["head_sha"])
            f.add(prefix + "-results", {"schema": "sol-r13-credential-synthetic-test-results",
                "sourceManifestSHA256": digest, "status": "PASS", "discovered": count, "executed": count, "passed": count,
                **{key: 0 for key in ("failures", "errors", "skipped", "expectedFailures", "unexpectedSuccesses")},
                "syntheticOnly": True, "nativeOperationsPerformed": False,
                "runID": run["id"], "attempt": 1, "commit": run["head_sha"],
                "outcomes": [{"test": "synthetic-" + str(i), "status": "PASS"} for i in range(count)]})
        elif kind == "restoration-summary":
            roster = {"schema": policy["rosterSchema"], **common, "sourceManifestSHA256": digest,
                      "sourceMembers": len(rows), "expectedSyntheticTests": count,
                      "nativeInputsCreated": False, "nativeVerdictCreated": False}
        elif kind == "historical-final-results":
            roster.update(manifestSHA256=digest, runID=run["id"], attempt=1, commit=run["head_sha"])
            f.add(prefix + "-outcomes", {**common, "sourceRoster": "success", "guards": "success",
                                        "branch": run["head_branch"]})
            f.add(prefix + "-results", {**common, "testsRun": count, "successful": True,
                **{key: 0 for key in ("failures", "errors", "skipped", "expectedFailures", "unexpectedSuccesses")}})
        else:
            roster.update(sourceManifestSHA256=digest, status="PASS")
            f.add(prefix + "-runMetadata", {"schema": "sol-github-qualification-context-r13",
                                            "runID": run["id"], "attempt": 1, "headSHA": run["head_sha"],
                                            "workflow": run["path"], "jobKey": "synthetic-qualification"})
            f.add(prefix + "-results", {"schema": "sol-r13-unittest-results",
                "expectedTests": count, "discoveredTests": count, "testsRun": count, "successful": True,
                **{key: [] for key in ("failures", "errors", "skipped", "expectedFailures", "unexpectedSuccesses")}})
        f.add(prefix + "-roster", roster)
        f.add(prefix + "-run", run); f.add(prefix + "-jobs", {"jobs": [job]})
        f.add(prefix + "-log", ("SYNTHETIC QUALIFICATION LOG\nRan " + str(count) + " tests in 0.1s\n\nOK\n").encode())
        refs = {key: prefix + "-" + key for key in ("manifest", "roster", "run", "jobs", "log")}
        for key in ("results", "outcomes", "runMetadata"):
            if prefix + "-" + key in f.values:
                refs[key] = prefix + "-" + key
        refs["jobID"] = job["id"]
        f.links["r13"]["sourceQualifications"][name] = refs
        return digest

    def qualifications(self):
        self.policies = copy.deepcopy(self.Q.STATIC_PACKAGES)
        for name, policy in self.policies.items():
            members = [{"path": path, "bytes": 1, "sha256": digest} for path, digest in policy["modules"].items()]
            policy["manifest"] = self.source_report(name, policy, raw({"files": members}))
        self.operators = {"nativeRecoveryAdapter": self.V.sha(b"SYNTHETIC NATIVE ADAPTER SOURCE"),
                          "observationAdapter": self.E.OBSERVER_ENTRY_SHA,
                          "handoff": self.V.sha(b"SYNTHETIC HANDOFF SOURCE"), "tail": self.V.sha(b"SYNTHETIC TAIL SOURCE"),
                          "finalValidator": self.V.sha(self.package.sourceBuffers[M.ENTRY])}
        self.dynamic = {}
        for name, config in M.DYNAMIC_PACKAGES.items():
            modules = {config["entry"]: self.operators[name]}
            if name == "nativeRecoveryAdapter":
                modules.update({"native_recovery_contract_r13.py": self.N.CONTRACT_SHA,
                                "native_recovery_remote_r13.py": self.N.REMOTE_SHA,
                                self.N.VIEW_HELPER: self.V.sha(b"SYNTHETIC READONLY VIEW HELPER")})
            elif name == "observationAdapter":
                modules.update({"native_recovery_r13.py": self.E.ORIGINAL_CLIENT_SHA,
                    "native_recovery_contract_r13.py": self.E.CONTRACT_SHA,
                    "native_recovery_remote_r13.py": self.E.REMOTE_SHA,
                    "historical_readonly_view_r13.py": self.E.VIEW_HELPER_SHA,
                    "index_stat_epoch_r13.py": self.E.INDEX_HELPER_SHA})
            elif name == "handoff":
                modules.update(self.A.HANDOFF_DEPENDENCIES)
            elif name == "tail":
                modules.update({"qualified/task_continuation_v11.py": self.V.CONTINUATION_SOURCE_SHA,
                    "qualified/observe-task-continuation-v11.py": self.V.COMPLETION_OBSERVER_SHA})
            count = 3 if name != "finalValidator" else self.package.sourceManifest["testCount"]
            policy = {"tests": count, "format": "r13-handoff-results", "rosterSchema": "sol-r13-source-roster",
                      "workflow": config["workflow"]}
            manifest = {"schema": config["schema"], "testCount": count,
                        "files": [{"path": path, "bytes": 1, "sha256": digest} for path, digest in modules.items()]}
            manifest_raw = self.package.sourceManifestRaw if name == "finalValidator" else raw(manifest)
            self.dynamic[name] = self.source_report(name, policy, manifest_raw)

    def transport(self):
        f, V, H, t, q, cold = self.f, self.V, self.S.restoration, self.S.transport, self.S.credential, self.S.cold
        old = dict(f.links["transport"])
        self.historical = {name: f.hash(old[name]) for name in self.T.HISTORICAL_PINS}
        f.links["transport"]["historicalR11"] = {name: old[name] for name in self.historical}
        f.add("failed-r13-host", {"schema": "sol-r13-host-restoration-failure-observation",
            "executionHost": copy.deepcopy(self.T.FAILED_R13_HOST), "conclusion": "failure",
            "failureCauseIdentified": False, "sourceCheckpointPreserved": True,
            **{key: False for key in ("firstWatcherLaunched", "coldCredentialsExecuted",
                                      "nativeServeStarted", "nativeRecoveryInputSubmitted")}})
        f.add("failed-r13-recipient", {"schema": "sol-r13-restoration-recipient-gap",
            "uploadedRecipient": False, "sourceHostLogIdentifiesExactFailurePhase": False,
            "privateIdentityRead": False, "nativeInputSubmitted": False,
            "sourcePublicRecipient": {"bytes": H.CUSTODY_RECIPIENT_BYTES, "sha256": H.CUSTODY_RECIPIENT_SHA}})
        f.links["transport"]["historicalFailedR13"] = {"observation": "failed-r13-host",
                                                     "recipientGap": "failed-r13-recipient"}
        self.failed_pins = {key: f.hash(ref) for key, ref in f.links["transport"]["historicalFailedR13"].items()}
        credentials = [{"id": q.CID if i == 0 else "cred_synthetic_" + str(i), "time_updated": 1,
                        "valueClass": "placeholder", "valueSHA256": V.sha(b"{}")} for i in range(9)]
        inventory = {"databaseOpenedReadOnly": True, "providerExecutionStarted": False,
            "nonCredentialTables": {"synthetic-table-" + str(i): {"rows": 1, "sha256": V.sha(str(i).encode())} for i in range(75)},
            "schemaSHA256": "a" * 64, "migrationJournalSHA256": "b" * 64,
            "credentials": credentials, "pendingInputs": 0, "journalMode": "delete",
            "allSessionIDs": ["ses_synthetic_" + str(i) for i in range(486)],
            "allAggregateHeads": [{"aggregateID": "synthetic-" + str(i), "head": 0} for i in range(487)]}
        f.add("source-inventory-r13", inventory)
        self.inventory_sha = f.hash("source-inventory-r13")
        heads = {V.SESSION: 7574, **t.HISTORICAL_CHILDREN,
                 **{"ses_synthetic_review_" + str(i): 0 for i in range(9)}}
        sessions = [{"id": sid, "head": head, "eventCount": head + 1, "headEventID": "synthetic-" + sid,
            "rawEventsSHA256": V.sha(sid.encode()), "sealHash": V.sha(("seal-" + sid).encode()),
            "headRawDataSHA256": V.sha(("data-" + sid).encode()),
            "encoding": "canonical-json-array-id-seq-type-raw-data-lf", "headType": "session.next.tool.progress.1"}
            for sid, head in heads.items()]
        facts = {"schema": "sol-final-native-boundary-facts-r13", "databaseOpenedReadOnly": True,
            "nativeProviderStarted": False, "sourceHost": self.A.V11_HOST,
            "sourceDatabaseInventorySHA256": self.inventory_sha,
            "boundary": {"sessions": sessions, "nativeInputsPending": 0},
            "currentPolicy": {"event": copy.deepcopy(t.PERMISSION_EVENT),
                "rules": [{"permission": "edit", "pattern": "SYNTHETIC-" + str(i), "action": "allow"} for i in range(13)]},
            "nativeEvidence": [{"sessionID": V.SESSION, "id": "synthetic-source-event", "seq": 7574,
                                "type": "session.next.tool.progress.1", "rawDataSHA256": "c" * 64}]}
        f.add("source-facts-r13", facts); self.facts_sha = f.hash("source-facts-r13")
        b = {"schema": "sol-transport-recovery-binding-r13", "sourceHost": self.A.V11_HOST,
             "historicalDeltaHost": self.A.DELTA_HOST, "executionHost": copy.deepcopy(self.host),
             "parentSessionID": V.SESSION, "projectID": V.PROJECT, "runtime": {"commit": H.REV, "tree": H.TREE},
             "case": {"head": H.CASE_HEAD, "tree": H.CASE_TREE},
             "sourceDatabaseInventorySHA256": self.inventory_sha, "sourceBoundaryFactsSHA256": self.facts_sha,
             "pairedCheckpoint": {"checkpointID": H.CHECKPOINT_ID, "receiptSHA256": H.CHECKPOINT_RECEIPT_SHA,
                 "ciphertextSHA256": H.CHECKPOINT_CIPHER_SHA, "ciphertextBytes": 958081426,
                 "artifactZIP": copy.deepcopy(H.CHECKPOINT_ZIP), "pairedFiles": copy.deepcopy(H.PAIR),
                 "decryptedSourceReadbackSHA256": H.CHECKPOINT_RESTORE_SHA},
             "legacy": {"bindingSHA256": H.LEGACY_BINDING_SHA, "archive": {"bytes": 813575105, "sha256": H.LEGACY_ARCHIVE_SHA},
                        "cohortManifestSHA256": H.LEGACY_MANIFEST_SHA},
             "materializedSupplement": {"sourceManifestSHA256": H.MATERIALIZER_SHA,
                 "manifestSHA256": H.MATERIALIZATION_MANIFEST_SHA, "manifestBytes": 564037,
                 "readbackSHA256": H.MATERIALIZATION_READBACK_SHA, "archive": {"bytes": 7740720, "sha256": H.SUPPLEMENT_SHA}},
             "hostedReview": H.hosted_expected(), "custodyRecipient": H.custody_recipient_expected(),
             "currentCase": {"head": H.CASE_HEAD, "tree": H.CASE_TREE, "branch": "DETACHED",
                 "indexSHA256": self.original_index_sha, "refsSHA256": H.REFS_SHA, "statusSHA256": V.sha(b""), "overlays": []},
             "nativeInputsCreated": False, "nativeVerdictCreated": False, "nativeReviewTerminal": False,
             **{key: copy.deepcopy(facts[key]) for key in ("boundary", "currentPolicy", "nativeEvidence")},
             "sourcePins": {"sourceManifestSHA256": self.T.RESTORE_MANIFEST_SHA,
                            "helperSHA256": self.package.frozen.PINS["restore_helper_r13.py"]}}
        f.add("r13-binding", b)
        mapping = dict(copy.deepcopy(b), schema="sol-transport-recovery-map-r13",
            bindingSHA256=f.hash("r13-binding"), helperSHA256=self.package.frozen.PINS["restore_helper_r13.py"],
            pairedInstallationSHA256=V.sha(b"SYNTHETIC PAIR INSTALLATION"), qualificationComplete=False,
            hostRoot=str(t.ROOT), caseDirectory=t.CASE,
            nativeBinary={"path": "/synthetic/bun", "bytes": 1, "sha256": "d" * 64, "mode": 0o755})
        f.add("r13-map", mapping)
        restored = dict(copy.deepcopy(mapping), schema="sol-current-state-restoration-r13",
            transportMapSHA256=f.hash("r13-map"), nativeInputsPending=0,
            runtimeProcessPresent=False, runtimeStarted=False, providerExecutionStarted=False,
            restoredCredentials={"count": 9, "nonPlaceholderValues": 0, "activeCredentialID": q.CID},
            preservation={"syntheticEntirePairPreserved": True},
            wholeNativeBaseline={"schema": "sol-r13-complete-native-baseline", "databaseOpenedReadOnly": True,
                "providerExecutionStarted": False, "nonCredentialTables": 75, "sessions": 486, "aggregateHeads": 487,
                "credentials": 9, "sourceDatabaseInventorySHA256": self.inventory_sha,
                "nativeInputsPending": 0, "nativeReviewTerminal": False})
        f.add("r13-restored", restored); f.add("r13-helper", self.S.raw["restore_helper_r13.py"])
        self.pins = {"bindingSHA256": f.hash("r13-binding"), "transportMapSHA256": f.hash("r13-map"),
                     "restorationReadbackSHA256": f.hash("r13-restored"),
                     "restorationHelperSHA256": self.package.frozen.PINS["restore_helper_r13.py"]}
        db = {key: copy.deepcopy(inventory[key]) for key in
              ("nonCredentialTables", "schemaSHA256", "migrationJournalSHA256", "credentials", "pendingInputs", "journalMode")}
        initial = {"database": db, "filesystem": {"synthetic": True}, "cipherFile": {"present": False}}
        sealed = copy.deepcopy(initial); sealed["database"]["journalMode"] = "wal"
        sealed["cipherFile"] = {"present": True, "sha256": V.sha(b"SYNTHETIC CIPHER KEY DESCRIPTOR"), "mode": 0o600}
        for i, row in enumerate(sealed["database"]["credentials"]):
            row.update(time_updated=2, valueClass="sealed", valueSHA256=V.sha(("SYNTHETIC-SEALED-" + str(i)).encode()))
        updated = copy.deepcopy(sealed)
        updated["database"]["credentials"][0].update(time_updated=3, valueSHA256=V.sha(b"SYNTHETIC NEW SEALED VALUE"))
        base = {"schema": cold.SCHEMA, "sourceHost": self.A.V11_HOST, "executionHost": copy.deepcopy(self.host),
            "runtimeRevision": V.RUNTIME, "credentialID": q.CID,
            **{key: self.pins[key] for key in ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256")},
            "sourcePins": cold.source_pins({"sourceManifestSHA256": self.T.COLD_MANIFEST_SHA,
                                          "remoteSourceSHA256": self.T.COLD_OPERATOR_SHA}),
            "finalCheckpointReceiptSHA256": H.CHECKPOINT_RECEIPT_SHA,
            "sourceDatabaseInventorySHA256": self.inventory_sha,
            "nativeInputsCreated": False, "nativeVerdictCreated": False, "nativeTerminalityClaimed": False}
        inspection = dict(copy.deepcopy(base), state="cold-inspected-not-applied", nativeUpdateCount=0,
                          before=initial, after=sealed)
        f.add("cold-inspection", inspection)
        receipt = dict(copy.deepcopy(base), state="cold-rehydrated-existing-id", nativeUpdateCount=1,
                       inspectionSHA256=f.hash("cold-inspection"), before=copy.deepcopy(sealed), after=updated)
        f.add("cold-rehydration", receipt)
        gate = {key: copy.deepcopy(base[key]) for key in ("sourceHost", "executionHost", "runtimeRevision", "credentialID",
            "bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256", "sourcePins",
            "finalCheckpointReceiptSHA256", "sourceDatabaseInventorySHA256")}
        gate.update(schema="sol-native-credential-cold-bootstrap-complete-r13",
            inspectionSHA256=f.hash("cold-inspection"), rehydrationReadbackSHA256=f.hash("cold-rehydration"),
            postCredentialDatabaseSHA256=V.sha(q.canonical(updated["database"])),
            initializationCompleted=True, freshReadbackCompleted=True, allNonCredentialTablesUnchanged=True,
            nativeInputsPreserved=True, serverProcessAbsent=True, nativeUpdateCount=1, nativeInputsPending=0,
            nativeTerminalityClaimed=False, nativeInputsCreated=False, nativeVerdictCreated=False)
        f.add("cold-gate", gate); self.pins["coldGateSHA256"] = f.hash("cold-gate")
        f.links["transport"].update(restorationBinding="r13-binding", mapping="r13-map", bootstrap="r13-restored",
            restorationHelper="r13-helper", sourceBoundaryFacts="source-facts-r13", sourceInventory="source-inventory-r13",
            coldGate="cold-gate", coldInspection="cold-inspection", coldRehydration="cold-rehydration")

    def proof(self, package, executed):
        value = {"schema": "sol-v11-" + package + "-r13-provenance", "executionHost": copy.deepcopy(self.host),
            "v11SourceHost": self.A.V11_HOST, "runtimeDeltaSourceHost": self.A.DELTA_HOST,
            "sourceStateSHA256": self.f.hash("state"),
            **{key: self.pins[key] for key in ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256", "coldGateSHA256")},
            "adapterManifestSHA256": self.dynamic[package], "operatorSourceSHA256": self.operators[package],
            "historicalEvidenceRelabeled": False}
        if package == "handoff":
            value.update(qualifiedDependencies=copy.deepcopy(self.A.HANDOFF_DEPENDENCIES),
                         qualifiedManifests=copy.deepcopy(self.A.HANDOFF_MANIFESTS),
                         nativeRecoveryAdapter={
                             "sourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"],
                             "historicalSourceManifestSHA256": self.N.HISTORICAL_NATIVE_MANIFEST_SHA,
                             "entrypoint": "native_recovery_r13.py", "contractSHA256": self.N.CONTRACT_SHA,
                             "remoteSHA256": self.N.REMOTE_SHA,
                             "viewHelperSHA256": self.V.sha(b"SYNTHETIC READONLY VIEW HELPER"), "testCount": 3})
        if executed:
            value["operationSourceSHA256"] = self.V.sha(("SYNTHETIC OPERATION " + package).encode())
        return value

    def handoff(self):
        f, V = self.f, self.V
        owner = f.owner
        owner.update(scriptSHA256=self.operators["handoff"], helperManifestSHA256=self.A.HANDOFF_MANIFESTS["plan"],
                     helperPins=copy.deepcopy(self.A.HANDOFF_DEPENDENCIES), ownerScopeB64=b64(self.owner_scope),
                     handoff={"schema": "SYNTHETIC verified handoff", "terminalSequence": owner["expectedSequence"]},
                     rendered="SYNTHETIC OWNER PRESENTATION", r13Provenance=self.proof("handoff", False))
        raws = {"preparation-state.json": raw(f.state), "execution-intent.txt": f.prompt.encode(),
                "work-card.txt": f.card_text.encode(), "frozen-test.ts": self.frozen_test,
                "presentation-input.json": raw(owner["input"]),
                "presentation-handoff-readback.json": raw(owner["handoff"]),
                "presentation-rendered.txt": owner["rendered"].encode(),
                "active-review.json": raw({"synthetic": True})}
        raws.update({name: raw(value) for name, value in owner["records"].items()})
        owner["sourceFilesB64"] = {name: b64(value) for name, value in raws.items()}
        owner["sourcePins"] = {name: V.sha(value) for name, value in raws.items()}
        f.add("owner", owner)
        f.dispatch.update(operatorSourceSHA256=self.operators["handoff"], preparationSHA256=f.hash("owner"),
            r13Provenance=self.proof("handoff", True),
            r13NativeLinkReadback={"schema": "sol-v11-first-dispatch-native-links-r13", "evidenceCount": 8,
                "armToolBase": {"sessionID": V.SESSION, "assistantMessageID": "synthetic-arm-message", "callID": "synthetic-arm-call"},
                "taskCallEventID": f.dispatch["taskCallEventID"], "nativeEventsChanged": False, "nativeAuthorityCreated": False})
        f.add("dispatch", f.dispatch)
        immutable = f.observation["immutableNativeRecords"]
        immutable["hold"]["data"]["target"]["hostedProofRequired"] = True
        immutable["indexPinned"] = event("synthetic-index-pinned", 9, "maestro.task.workflow_index_pinned.1",
            {"indexSHA256": V.sha(b"SYNTHETIC NATIVE INDEX"), "token": V.TOKEN}, f.child)
        immutable["taskOutcome"] = event("synthetic-first-task-success", f.dispatch["parentHead"] - 1,
            "session.next.tool.success.1", {"sessionID": V.SESSION, "assistantMessageID": "synthetic-first-task-message",
                "callID": "synthetic-first-task-call", "structured": {"sessionID": f.child}}, V.SESSION)
        held = {name: copy.deepcopy(value) for name, value in immutable.items() if name != "codeReview"}
        held.update(schema="sol-held-candidate-observation-v1", host=dict(self.host4, jobFileMatched=True),
            executionHost=copy.deepcopy(self.host), operatorSourceSHA256=self.operators["handoff"],
            sessionID=V.SESSION, projectID=V.PROJECT, caseHead=V.BASE, caseTree=V.TASK_PARAMETERS["SOL_PLAN_TREE"],
            validationRecordID=f.valid_id, executionSessionID=f.child, taskID=f.task_id,
            **{key: f.state[key] for key in ("planRevisionID", "contextRecordID", "contextHash", "workCardID", "workCardHash")},
            firstHoldVerified=True, noPriorCodeReview=True, noPriorHostedC=True, r13Provenance=self.proof("handoff", True),
            index={"sha256": V.sha(b"SYNTHETIC NATIVE INDEX")},
            artifact={"headSHA": f.tree, "tree": f.tree, "resultTree": f.tree, "worktree": V.CASE_DIRECTORY,
                      "baseSHA": V.BASE, "changedPaths": [V.UNIT, V.FROZEN_TEST],
                      "sha256": V.sha(b"SYNTHETIC DIFF"), "diffSHA256": V.sha(b"SYNTHETIC DIFF")},
            observation={"readOnly": True, "nativeAdmissionStillRequired": True, "pendingInputs": 0,
                         "parentHead": f.dispatch["parentHead"] + 1})
        f.add("held-r13", held)
        f.completion = V.projected_completion(f.observation)
        f.add("observation", f.observation); f.add("complete", f.completion)

    def recovery(self):
        f, V, c = self.f, self.V, self.S.recovery
        review = {"validationRecordID": f.valid_id, "stage": "plan", "profile": "plan",
                  "tier": "standard", "workCard": f.card_text}
        review_raw = raw(review)
        with mock.patch.multiple(c, VALIDATION=f.valid_id, CARD_SHA=f.card_hash):
            request = c.recovery_request(review_raw)
        f.add("recovery-input", review_raw); f.add("recovery-request", request)
        pins = {key: self.pins[key] for key in ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256")}
        prepared = {"schema": "sol-native-review-recovery-preparation-r13", "executionHost": copy.deepcopy(self.host),
            "v11SourceHost": self.A.V11_HOST, "runtimeDeltaSourceHost": self.A.DELTA_HOST, "historicalEvidenceRelabeled": False,
            "requestSHA256": f.hash("recovery-request"), "transportPins": pins,
            "nativeManifestSHA256": self.dynamic["nativeRecoveryAdapter"], "credentialManifestSHA256": self.T.COLD_MANIFEST_SHA,
            "nativeInputSubmitted": False, "operationSHA256": V.sha(b"SYNTHETIC UNCHANGED NATIVE OPERATION")}
        f.add("recovery-preparation", prepared)
        admitted = event("synthetic-recovery-input", 7575, "session.next.prompt.admitted.1",
                         {"prompt": request["prompt"], "delivery": "queue"})
        called = event("synthetic-recovered-review-call", 7577, "session.next.tool.called.1",
                       {"tool": "maestro_request_review", "input": review})
        receipt = copy.deepcopy(f.owner["records"]["native-review.json"])
        original_failed = event("synthetic-interrupted-review-failed", 7576, "session.next.tool.failed.1",
                               {"callID": c.CALL_ID, "assistantMessageID": c.ASSISTANT_MESSAGE})
        chain = {"schema": "sol-native-review-recovery-r13", "executionHost": copy.deepcopy(self.host),
            "v11SourceHost": self.A.V11_HOST, "runtimeDeltaSourceHost": self.A.DELTA_HOST, "historicalEvidenceRelabeled": False,
            "transportPins": pins, "credentialGateSHA256": self.pins["coldGateSHA256"],
            "nativeSourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"], "qualifiedV11ManifestSHA256": c.QUALIFIED_MANIFEST_SHA,
            "sourceCheckpointID": c.CHECKPOINT, "sourceDatabaseInventorySHA256": self.inventory_sha,
            "preservedPrefixes": [{"sessionID": row["id"], "sourceHead": row["head"], "rawEventsSHA256": row["rawEventsSHA256"]}
                                  for row in f.values["r13-binding"]["boundary"]["sessions"]],
            "attempt": {"schema": "sol-native-review-recovery-r13", "state": "admitted", "beforeSequence": 7574,
                "nativeInputCreated": True, "httpStatus": 200,
                "nativeSourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"],
                "requestSHA256": f.hash("recovery-request"),
                "promptSHA256": V.sha(request["prompt"]["text"].encode()), "transportPins": pins,
                "credentialGateSHA256": self.pins["coldGateSHA256"], "executionHost": copy.deepcopy(self.host)},
            "originalCall": {"originalCallOutcomes": [original_failed], "reviewReceipts": [receipt]}}
        observed = {**self.host4, "active": {}, "leadID": c.LEAD, "leadObserved": True, "parentHead": receipt["seq"] + 1,
                    "events": [admitted, original_failed, called, receipt], "r13Recovery": chain}
        N = self.N
        view = {"schema": "sol-native-historical-readonly-view-r13", "executionHost": copy.deepcopy(self.host),
            "transportPins": copy.deepcopy(pins), "nativeSourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"],
            "historicalSourceManifestSHA256": N.HISTORICAL_NATIVE_MANIFEST_SHA,
            "originalDirectory": N.ORIGINAL_DIRECTORY, "viewDirectory": N.VIEW_DIRECTORY,
            "originalsUnchanged": True, "nativeInputSubmitted": False, "files": []}
        actual_maps = []
        for index, (name, oracle) in enumerate(N.MAPS.items()):
            common = dict(oracle, mode=0o600, uid=1001, gid=1001, nlink=1, device=1,
                          inode=100 + index, mtimeNS=1000000000, ctimeNS=1000000000)
            source = dict(common, path=N.ORIGINAL_DIRECTORY + "/" + name)
            copied = dict(common, path=N.VIEW_DIRECTORY + "/" + name, mode=0o400, inode=200 + index)
            view["files"].append({"name": name, "source": source, "view": copied})
            actual_maps.append(dict(oracle, relativePath="operator/native-v11-historical/" + name,
                                    mode=0o600, nlink=1, uid=1001))
        f.add("recovery-readonly-view", view)
        observed["r13HistoricalReadonlyView"] = {
            "receipt": view, "readbackSHA256": f.hash("recovery-readonly-view"),
            "readbackBytes": len(raw(view)), "readbackPath": N.VIEW_DIRECTORY + "/readback.json"}
        observed["r13NativeRecoveryAdapter"] = {
            "schema": "sol-native-review-recovery-adapter-r13-r2",
            "sourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"],
            "historicalSourceManifestSHA256": N.HISTORICAL_NATIVE_MANIFEST_SHA,
            "contractSHA256": N.CONTRACT_SHA, "remoteSHA256": N.REMOTE_SHA,
            "viewHelperSHA256": V.sha(b"SYNTHETIC READONLY VIEW HELPER"),
            "compositionBeforeSHA256": V.sha(b"SYNTHETIC ORIGINAL COMPOSITION"),
            "compositionAfterSHA256": V.sha(b"SYNTHETIC VIEW COMPOSITION"), "sourceAnchorCount": 1}
        prepared["r13NativeRecoveryAdapter"] = copy.deepcopy(observed["r13NativeRecoveryAdapter"])
        f.add("recovery-preparation", prepared)
        failed = {"schema": "sol-native-review-recovery-inspection-failure-r13",
            "executionHost": copy.deepcopy(self.host), "phase": "inspect",
            "sourceManifestSHA256": N.HISTORICAL_NATIVE_MANIFEST_SHA, "sourceContractSHA256": N.CONTRACT_SHA,
            "failureCode": "historical-map-reader-mode-mismatch", "expectedReaderMode": 0o400,
            "retainedActualMode": 0o600, "actualMaps": actual_maps, "diagnosticReadbackSHA256": N.DIAGNOSTIC_SHA,
            "readOnlyInspectionFailedBeforeNativeExecute": True, "recoveryAttemptMarkerPresent": False,
            "nativeInputSubmitted": False, "qualifiedHistoricalSourceRemainsPreserved": True,
            "sourceArtifacts": [{"path": "recovery-request.json", "bytes": len(raw(request)),
                                 "sha256": f.hash("recovery-request")}]}
        f.add("recovery-failed-inspection", failed)
        self.native_failure_sha = f.hash("recovery-failed-inspection")
        f.add("recovery-observation", observed)
        for identity in ("dispatch", "held-r13"):
            value = copy.deepcopy(f.values[identity])
            value["r13HistoricalReadonlyView"] = copy.deepcopy(observed["r13HistoricalReadonlyView"])
            f.add(identity, value)
            if identity == "dispatch":
                f.dispatch = value
        f.links["r13"]["recovery"] = {"request": "recovery-request", "reviewInput": "recovery-input",
            "preparation": "recovery-preparation", "observation": "recovery-observation",
            "historicalInspectionFailure": "recovery-failed-inspection",
            "historicalMapsView": "recovery-readonly-view"}

    def synthetic_indices(self):
        """Tiny valid v2 indices for strict pure comparison; never product index data."""
        extension = b"SYNTHETIC TREE EXTENSION"
        def make(offset):
            body = b"DIRC" + struct.pack(">II", 2, 2)
            for name in (b"synthetic/a", b"synthetic/b"):
                values = [offset + n for n in range(1, 7)] + [0o100644, 1001, 1001, 7]
                entry = struct.pack(">10I20sH", *values, hashlib.sha1(name).digest(), len(name)) + name + b"\0"
                entry += b"\0" * ((-len(entry)) % 8)
                body += entry
            body += b"TREE" + struct.pack(">I", len(extension)) + extension
            return body + hashlib.sha1(body).digest()
        self.original_index, self.observed_index = make(0), make(100)
        self.index_comparison = self.S.index_epoch.compare_bytes(self.original_index, self.observed_index)
        self.original_index_sha, self.observed_index_sha = self.V.sha(self.original_index), self.V.sha(self.observed_index)
        self.observer_bootstrap = b"SYNTHETIC QUALIFIED READONLY OBSERVER BOOTSTRAP\n"

    def observation_epoch(self):
        f, V, E, I = self.f, self.V, self.E, self.S.index_epoch
        prefix = "epoch-"
        refs = {name: prefix + name for name in E.HISTORICAL_PINS}
        refs.update({name: prefix + name for name in
                     ("receipt", "preparation", "observerBootstrap", "originalIndex", "observedIndex")})
        f.links["r13"]["observationEpoch"] = refs
        original, current, compared = self.original_index_sha, self.observed_index_sha, self.index_comparison
        count, size = compared["entryCount"], len(self.original_index)
        normalized, extensions = compared["normalizedContentSHA256"], copy.deepcopy(compared["extensions"])
        recovered = copy.deepcopy(f.values["recovery-observation"])
        attempt = copy.deepcopy(recovered["r13Recovery"]["attempt"])
        admission = dict(attempt, r13NativeRecoveryAdapter=copy.deepcopy(recovered["r13NativeRecoveryAdapter"]),
                         r13HistoricalReadonlyView=copy.deepcopy(recovered["r13HistoricalReadonlyView"]))
        f.add(refs["priorAdmission"], admission)
        f.add(refs["firstObservation"], recovered)
        f.add(refs["originalIndex"], self.original_index)
        f.add(refs["observedIndex"], self.observed_index)
        f.add(refs["observerBootstrap"], self.observer_bootstrap)
        f.add(refs["acquisitionReadback"], {"schema": "SYNTHETIC INDEX ACQUISITION", "readOnly": True})
        f.add(refs["caseDiagnosis"], {"schema": "SYNTHETIC UNQUALIFIED CASE DIAGNOSIS", "readOnly": True})
        diagnostic = {"schema": "sol-native-index-v2-stat-cache-comparison-r13",
            "originalSHA256": original, "observedSHA256": current, "bytes": size, "indexVersion": 2,
            "entryCount": count, "onlyStatCacheFieldsChanged": True,
            "changedFieldCounts": copy.deepcopy(compared["changedFieldCounts"]),
            "normalizedContentSHA256": V.sha(b"SYNTHETIC OLDER BROADER NORMALIZATION")}
        f.add(refs["comparisonReadback"], diagnostic)
        def descriptor(name):
            value = f.values[refs[name]]
            data = value if isinstance(value, bytes) else raw(value)
            return {"path": "SYNTHETIC/" + refs[name], "bytes": len(data), "sha256": f.hash(refs[name])}
        strict = {"schema": "sol-native-index-strict-epoch-facts-r13", "executionHost": copy.deepcopy(self.host),
            "originalSHA256": original, "observedSHA256": current, "bytes": size, "indexVersion": 2, "entryCount": count,
            "allowedChangedEntryByteRange": [0, 24], "strictNormalizedContentSHA256": normalized,
            "sha1ChecksumsValid": True, "onlyFirst24EntryBytesChanged": True,
            "pathsObjectIDsModesFlagsStagesUIDGIDSizePaddingAndExtensionsUnchanged": True,
            "changedEntries": count, "changedFieldCounts": copy.deepcopy(compared["changedFieldCounts"]),
            "extensions": extensions, "originalAndObservedAcquisition": descriptor("acquisitionReadback"),
            "fullDiagnosticComparison": descriptor("comparisonReadback"), "caseDiagnosis": descriptor("caseDiagnosis"),
            "writerIdentified": False, "canonicalIndexWritten": False,
            "nativeInputSubmitted": False, "qualifiedObservationClaimed": False}
        f.add(refs["strictFacts"], strict)
        failed = {"schema": "sol-native-review-recovery-observation-failure-r13",
            "executionHost": copy.deepcopy(self.host), "phase": "observe",
            "sourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"], "requestSHA256": f.hash("recovery-request"),
            "outcome": "FAILED_READ_ONLY_GUARD", "failureCode": "current-captured-clean-case-index-drift",
            "failingFunction": "restore_helper_r13.verify_case", "failureMessage": "Current captured clean case differs",
            "underlyingActualDifference": ["indexSHA256"], "originalRestorationEvidenceUnchanged": True,
            "unqualifiedDiagnosticIsNotAGuardPass": True, "canonicalIndexWrittenOrReset": False,
            "nativeInputSubmittedByFailedObservation": False, "additionalRecoveryPromptSubmitted": False,
            "actualPriorAdmission": descriptor("priorAdmission"), "firstQualifiedObservation": descriptor("firstObservation"),
            "strictIndexEpochFacts": descriptor("strictFacts")}
        f.add(refs["historicalObservationFailure"], failed)
        self.epoch_history = {name: f.hash(refs[name]) for name in E.HISTORICAL_PINS}
        source_case = copy.deepcopy(f.values["r13-binding"]["currentCase"])
        current_case = dict(source_case, indexSHA256=current)
        pins = {name: self.pins[name] for name in ("bindingSHA256", "transportMapSHA256", "restorationReadbackSHA256")}
        provenance = {"diagnosticReadbackSHA256": f.hash(refs["caseDiagnosis"]),
            "comparisonReadbackSHA256": f.hash(refs["comparisonReadback"]),
            "strictEpochFactsSHA256": f.hash(refs["strictFacts"]),
            "historicalObservationFailureSHA256": f.hash(refs["historicalObservationFailure"])}
        target, canonical = str(I.ROOT / I.EPOCH_RELATIVE), str(I.CASE / ".git/index")
        def metadata(path, data, mode, inode):
            return {"path": path, "device": 1, "inode": inode, "bytes": len(data), "mode": mode,
                    "uid": 1001, "gid": 1001, "nlink": 1, "mtimeNS": 1000000000, "ctimeNS": 1000000000,
                    "sha256": V.sha(data)}
        observed_metadata = metadata(canonical, self.observed_index, 0o600, 2001)
        receipt = {"schema": "sol-native-index-stat-epoch-r13", "createdAt": "SYNTHETIC TIME",
            "executionHost": copy.deepcopy(self.host), "transportPins": pins,
            "observationSourceManifestSHA256": self.dynamic["observationAdapter"],
            "nativeAdmissionSourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"],
            "restoreHelperSHA256": self.pins["restorationHelperSHA256"], "evidence": provenance,
            "epochDirectory": target, "canonicalIndexPath": canonical, "sourceCase": source_case,
            "observedCaseAtStage": current_case,
            "originalIndexCopy": metadata(target + "/original-index.raw", self.original_index, 0o400, 2002),
            "observedIndexAtStage": observed_metadata, "strictComparison": copy.deepcopy(compared),
            "originalAdmission": metadata(str(I.ROOT / I.ADMISSION_RELATIVE), self.S.recovery.encoded(attempt), 0o600, 2003),
            "canonicalIndexWritten": False, "nativeInputSubmitted": False, "writerIdentified": False}
        # Preserve canonical ordering so original fixture.add retains exact canonical bytes.
        receipt = json.loads(I.encoded(receipt))
        f.add(refs["receipt"], receipt)
        retained = {"receipt": receipt, "readbackSHA256": f.hash(refs["receipt"]),
                    "readbackBytes": len(raw(receipt)), "readbackPath": target + "/readback.json"}
        recovered["r13IndexEpoch"] = dict(copy.deepcopy(retained), verification={
            "scope": "current-captured-clean-case", "currentCase": current_case,
            "currentIndex": copy.deepcopy(observed_metadata), "strictComparisonSHA256": V.sha(I.encoded(compared)),
            "canonicalIndexWritten": False})
        prepared_source = f.values["recovery-preparation"]
        adapter = {"schema": "sol-native-review-observation-adapter-r13-r3",
            "sourceManifestSHA256": self.dynamic["observationAdapter"], "entrypoint": "native_observer_r13.py",
            "nativeAdmissionSourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"],
            "nativeClientSHA256": E.ORIGINAL_CLIENT_SHA, "contractSHA256": E.CONTRACT_SHA,
            "remoteSHA256": E.REMOTE_SHA, "viewHelperSHA256": E.VIEW_HELPER_SHA,
            "indexEpochHelperSHA256": E.INDEX_HELPER_SHA, "restoreHelperSHA256": self.pins["restorationHelperSHA256"],
            "nativeOperationSHA256": prepared_source["operationSHA256"], "nativeRequestSHA256": f.hash("recovery-request"),
            "originalIndexSHA256": original, "observedIndexSHA256": current, "normalizedIndexSHA256": normalized,
            "evidence": copy.deepcopy(provenance), "admissionAllowed": False, "canonicalIndexWritesAllowed": False}
        recovered["r13ObservationAdapter"] = adapter
        f.add("recovery-observation", recovered)
        prepared = {"schema": "sol-native-review-observer-preparation-r13-r3", "phase": "observe",
            "executionHost": copy.deepcopy(self.host), "observationSourceManifestSHA256": self.dynamic["observationAdapter"],
            "nativeAdmissionSourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"],
            "credentialManifestSHA256": prepared_source["credentialManifestSHA256"],
            "nativeRequestSHA256": f.hash("recovery-request"), "nativeOperationSHA256": prepared_source["operationSHA256"],
            "observerBootstrapSHA256": f.hash(refs["observerBootstrap"]), "transportPins": copy.deepcopy(pins),
            "r13ObservationAdapter": copy.deepcopy(adapter),
            "r13NativeRecoveryAdapter": copy.deepcopy(recovered["r13NativeRecoveryAdapter"]),
            "nativeInputSubmitted": False, "canonicalIndexWritten": False}
        f.add(refs["preparation"], prepared)
        handoff_adapter = {"sourceManifestSHA256": self.dynamic["observationAdapter"],
            "entrypoint": "native_observer_r13.py", "testCount": 3, "indexEpochHelperSHA256": E.INDEX_HELPER_SHA,
            "nativeAdmissionSourceManifestSHA256": self.dynamic["nativeRecoveryAdapter"],
            "originalIndexSHA256": original, "observedIndexSHA256": current, "normalizedIndexSHA256": normalized}
        for identity in ("owner", "dispatch", "held-r13"):
            value = copy.deepcopy(f.values[identity])
            value["r13Provenance"]["observationAdapter"] = copy.deepcopy(handoff_adapter)
            if identity != "owner":
                value["r13IndexEpoch"] = copy.deepcopy(retained)
            if identity == "dispatch":
                value["preparationSHA256"] = f.hash("owner")
            f.add(identity, value)
            if identity == "owner":
                f.owner = value
            elif identity == "dispatch":
                f.dispatch = value

    def tail(self):
        f = self.f
        proof = self.proof("tail", True)
        proof.update(completionObservationSHA256=f.hash("observation"), completionRecordSHA256=f.hash("complete"),
            firstDispatchSHA256=f.hash("dispatch"), heldObservationSHA256=f.hash("held-r13"),
            handoffManifestSHA256=self.dynamic["handoff"], handoffOperatorSourceSHA256=self.operators["handoff"],
            qualifiedDependencies={"qualified/task_continuation_v11.py": self.V.CONTINUATION_SOURCE_SHA,
                                   "qualified/observe-task-continuation-v11.py": self.V.COMPLETION_OBSERVER_SHA})
        f.add("tail-proof", proof)

    @contextlib.contextmanager
    def oracles(self):
        f, S = self.f, self.S
        with contextlib.ExitStack() as stack:
            stack.enter_context(f.oracles())
            stack.enter_context(mock.patch.object(self.V, "OWNER_SHA", self.V.sha(self.owner_scope)))
            stack.enter_context(mock.patch.object(self.A, "SOURCE_STATE_SHA", f.hash("state")))
            stack.enter_context(mock.patch.object(self.T, "HISTORICAL_PINS", self.historical))
            stack.enter_context(mock.patch.object(self.T, "FAILED_R13_PINS", self.failed_pins))
            stack.enter_context(mock.patch.object(self.Q, "STATIC_PACKAGES", self.policies))
            stack.enter_context(mock.patch.object(self.N, "INSPECTION_FAILURE_SHA", self.native_failure_sha))
            stack.enter_context(mock.patch.multiple(self.E,
                NATIVE_ADMISSION_MANIFEST_SHA=self.dynamic["nativeRecoveryAdapter"],
                ORIGINAL_INDEX_SHA=self.original_index_sha, OBSERVED_INDEX_SHA=self.observed_index_sha,
                INDEX_BYTES=len(self.original_index), ENTRY_COUNT=self.index_comparison["entryCount"],
                NORMALIZED_SHA=self.index_comparison["normalizedContentSHA256"],
                EXTENSIONS=self.index_comparison["extensions"], HISTORICAL_PINS=self.epoch_history,
                OBSERVER_BOOTSTRAP_SHA=self.V.sha(self.observer_bootstrap),
                OBSERVER_BOOTSTRAP_BYTES=len(self.observer_bootstrap)))
            stack.enter_context(mock.patch.multiple(S.restoration, INVENTORY_SHA=self.inventory_sha,
                                                    FACTS_SHA=self.facts_sha, INDEX_SHA=self.original_index_sha))
            stack.enter_context(mock.patch.object(S.transport, "SOURCE_INVENTORY_SHA256", self.inventory_sha))
            stack.enter_context(mock.patch.multiple(S.recovery, STATE_SHA=f.hash("state"), CARD_SHA=f.card_hash,
                INTENT_SHA=f.intent_sha, FROZEN_TEST_SHA=self.V.sha(self.frozen_test),
                PLAN=f.plan_id, CONTEXT=f.context_id, VALIDATION=f.valid_id, INVENTORY_SHA=self.inventory_sha))
            stack.enter_context(mock.patch.multiple(M, HISTORICAL_EXECUTION_SHA=f.hash("execution-manifest"),
                                                   HISTORICAL_POST_HOLD_SHA=f.hash("postHold-manifest")))
            yield

    def validate(self, projection=False):
        with self.oracles():
            return M.validate(self.package, self.root, raw(self.f.index), "links", self.host, self.pins,
                              self.dynamic, self.f.hash("previous"), self.V.PACKER_SHA, projection)

    def transport_check(self):
        with self.oracles():
            return self.T.check(self.S, self.package.frozen, self.f.index, self.f.links, self.evidence(),
                                self.host, self.pins)
