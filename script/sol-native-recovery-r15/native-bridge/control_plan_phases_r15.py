"""Single-attempt actual catalog/admission, plan and CURRENT operations for the control addendum.

The caller supplies retained bytes; all native events, publication, markers and
current guard readbacks are independently compared on the actual host.  A
CLARIFY, failed or uncertain turn is evidence to retain, never a retry grant.
"""
import ast
import json
import re
import os
from pathlib import Path
import stat
import sys
import types
from urllib.parse import quote, urlencode

import bridge_common_r15 as b

PHASES = ("catalog", "plan", "context")
SCHEMA = "sol-native-control-plan-phase-r15"
EVIDENCE_SCHEMA = "sol-native-control-plan-evidence-r15"
ROOT = Path(b.ROOT) / "operator/native-control-addendum-r15"
WRITES = ["packages/tui/src/util/error.ts", "packages/tui/test/util/error.test.ts"]
PLAN_PARAMETERS = {"SOL_BASE_SOURCE_BLOB": "e1efeec56ffc06ecfadfd902911f1a42d6de13fd",
    "SOL_BASE_TEST_BLOB": "58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17",
    "SOL_GUARD_BASE": "d9785b747627c52e97b7647e94872973fb840c80",
    "SOL_PLAN_HEAD": "3c199f8ba92a808da542b387ef869dacf73cf9a2",
    "SOL_PLAN_TREE": "e31ac27d009ee9112a62ebce499f7f0b12225614", "SOL_WORKTREE": b.CASE}


def _decode(raw, env):
    return env["controlSource"]["support"].exact_json(raw)


def _one(events, kind):
    found = [item for item in events if item.get("type") == kind]
    b.need(len(found) == 1, "Exactly one actual " + kind + " required")
    return found[0]


def _catalog_success(events, call, publication, parameters):
    call_id, message_id = call["data"].get("callID"), call["data"].get("assistantMessageID")
    successes = [event for event in events if event.get("type") == "session.next.tool.success.1"
                 and event.get("data", {}).get("callID") == call_id
                 and event["data"].get("assistantMessageID") == message_id]
    failures = [event for event in events if event.get("type") == "session.next.tool.failed.1"
                and event.get("data", {}).get("callID") == call_id
                and event["data"].get("assistantMessageID") == message_id]
    b.need(len(successes) == 1 and not failures and successes[0]["seq"] > call["seq"]
           and len(successes[0]["data"].get("content", [])) == 1,
           "Settled native catalog success required")
    payload = json.loads(successes[0]["data"]["content"][0]["text"])
    workflows = payload.get("workflows")
    b.need(payload.get("projectID") == b.PROJECT and payload.get("unavailable") == []
           and type(workflows) is list and len(workflows) == 1
           and workflows[0].get("id") == publication["documentID"]
           and workflows[0].get("publishedVersionID") == publication["activeVersionID"]
           and workflows[0].get("parameters") == parameters,
           "Actual catalog version or parameters differ")
    return successes[0]


def _assets(evidence, env):
    expected = {"schema", "authoringPreparation", "authoringObservation", "initialDraft", "draft", "preview", "publication", "childEvents", "previous"}
    b.need(type(evidence) is dict and set(evidence) == expected and evidence["schema"] == EVIDENCE_SCHEMA,
           "Exact native authoring and publication evidence packet required")
    decoded = {name: _decode(b.unpack(evidence[name]), env) for name in expected - {"schema", "previous"}}
    b.need(type(evidence["previous"]) is dict and set(evidence["previous"]) <= {"catalog", "plan"},
           "Explicit earlier phase receipts required")
    decoded["previous"] = {name: _decode(b.unpack(asset), env) for name, asset in evidence["previous"].items()}
    return decoded


def _draft_chain(initial, draft, published):
    b.need(all(type(item) is dict for item in (initial, draft, published)), "Actual draft/version readbacks required")
    b.need(initial.get("id") == draft.get("id") == published.get("id")
           and initial.get("active") is False and initial.get("activeVersionId") is None
           and draft.get("active") is False and draft.get("activeVersionId") is None
           and type(initial.get("versionCounter")) is int and initial["versionCounter"] > 0
           and type(draft.get("versionCounter")) is int and draft["versionCounter"] == initial["versionCounter"] + 1
           and published.get("versionCounter") == draft["versionCounter"]
           and type(initial.get("createdAt")) is str and initial["createdAt"]
           and initial["createdAt"] == draft.get("createdAt") == published.get("createdAt")
           and type(initial.get("versionId")) is str and initial["versionId"]
           and type(draft.get("versionId")) is str and draft["versionId"] != initial["versionId"]
           and published.get("versionId") == draft["versionId"] == published.get("activeVersionId")
           and published.get("active") is True, "Exactly one owner draft save and publication required")
    stored_draft = {key: value for key, value in draft.items() if key not in ("checksum", "activeVersion", "runnable")}
    b.need(published.get("activeVersion") == dict(stored_draft, workflowId=draft["id"]),
           "Immutable version must equal the complete owner-patched draft")


def _publication(values, prelude, env):
    source, factory = env["controlSource"], env["controlFactory"]
    b.need(set(PLAN_PARAMETERS) == set(factory.PARAMETERS), "Original six plan parameters required")
    proposal = _decode(b.unpack(prelude["proposal"]), env)
    original = _decode(source["files"]["fixtures/original-relay-workflow.json"], env)
    b.need(proposal["document"] == factory.derive(original, proposal["binding"]), "Qualified factory graph differs")
    document = proposal["document"]
    initial, draft, preview, published = (values[name] for name in ("initialDraft", "draft", "preview", "publication"))
    _draft_chain(initial, draft, published)
    b.need(type(initial) is dict and initial.get("id") == draft.get("id")
           and initial.get("active") is False and initial.get("activeVersionId") is None
           and initial.get("versionId") and initial.get("versionId") != draft.get("versionId"),
           "Actual initial native draft and distinct owner-patched draft versions required")
    b.need(all(type(item) is dict for item in (draft, preview, published))
           and all(draft.get(key) == published.get(key) for key in document if key != "meta")
           and draft.get("meta") == published.get("meta")
           and draft.get("active") is False and draft.get("activeVersionId") is None
           and published.get("active") is True and published.get("isArchived") is False
           and published.get("id") == draft.get("id") and published.get("id") != original["documentID"]
           and published.get("versionId") == draft.get("versionId") == published.get("activeVersionId")
           and type(preview.get("sprint")) is dict and preview.get("refusal") is None,
           "Exact independent published factory graph and preview required")
    env["controlAddendum"].require_factory_document(draft, document, initial)
    env["controlAddendum"].require_factory_document(published, document, initial)
    actual = preview["sprint"].get("work_packages"); expected = document["meta"]["relay"]["sprint"]["work_packages"]
    b.need(type(actual) is list and len(actual) == len(expected) and all(
        a.get("id") == e.get("id") and type(a.get("checklist", [])) is list and a.get("checklist", []) == e.get("checklist", []) for a, e in zip(actual, expected)),
        "Compiled published graph controls differ")
    version = published.get("activeVersion")
    b.need(type(version) is dict and version.get("workflowId") == draft["id"] == version.get("id")
           and version.get("versionId") == published["activeVersionId"]
           and all(version.get(k) == document[k] for k in document if k != "meta"), "Actual immutable version differs")
    live = {key: item for key, item in published.items() if key not in ("checksum", "activeVersion", "runnable")}
    b.need(not live["tags"] and b.sha(json.dumps(live, sort_keys=True, ensure_ascii=False).encode()) == published.get("checksum"),
           "Actual published document checksum differs")
    return proposal, {"projectID": b.PROJECT, "documentID": draft["id"], "activeVersionID": version["versionId"],
        "immutableVersionBodyChecksum": b.sha(json.dumps(version, sort_keys=True, ensure_ascii=False).encode()),
        "livePublicationChecksum": published["checksum"]}


def _author(values, env):
    observation = values["authoringObservation"]
    b.need(observation.get("schema") == "sol-native-control-authoring-observation-r15"
           and observation.get("nativeInputSubmittedByObserver") is False
           and observation.get("executionAuthorityCreated") is False and observation.get("active") == {}
           and observation.get("pendingInputs") == 0, "Completed idle actual authoring observation required")
    events = observation["events"]
    calls = [e for e in events if e.get("type") == "session.next.tool.called.1" and e.get("data", {}).get("tool") == "task"]
    b.need(len(calls) == 1 and calls[0]["data"].get("input", {}).get("subagent_type") == "archie"
           and calls[0]["data"].get("provider", {}).get("executed") is False, "One actual Archie Task required")
    call = calls[0]; data = call["data"]
    matches = [e for e in events if e.get("type") == "session.next.tool.success.1"
               and e.get("data", {}).get("callID") == data.get("callID")
               and e["data"].get("assistantMessageID") == data.get("assistantMessageID")]
    b.need(len(matches) == 1 and matches[0]["seq"] > call["seq"], "Completed actual authoring Task required")
    result = matches[0]["data"].get("structured", {})
    author = result.get("sessionId"); b.need(isinstance(author, str) and author and result.get("parentSessionId") == b.SID,
                                               "Actual Archie child session required")
    child = values["childEvents"]
    b.need(type(child) is list and child, "Actual Archie child events required")
    child_calls = [event for event in child if event.get("type") == "session.next.tool.called.1"]
    b.need(all(event.get("data", {}).get("tool") in ("skill", "archie_draft_workflow") for event in child_calls),
           "Archie authoring may use only skill loading and the single draft tool")
    drafts = [event for event in child if event.get("type") == "session.next.tool.called.1"
              and event.get("data", {}).get("tool") == "archie_draft_workflow"]
    b.need(len(drafts) == 1, "Exactly one actual Archie draft tool call required")
    draft_call = drafts[0]["data"]
    args = draft_call.get("input", {})
    proposal = values["factoryDocument"]
    b.need(args.get("name") == proposal["name"] and args.get("description") == proposal.get("description")
           and type(args.get("sprint")) is str and json.loads(args["sprint"]) == proposal["meta"]["relay"]["sprint"],
           "Actual Archie draft input differs from the factory sprint")
    successes = [event for event in child if event.get("type") == "session.next.tool.success.1"
                 and event.get("data", {}).get("callID") == draft_call.get("callID")
                 and event["data"].get("assistantMessageID") == draft_call.get("assistantMessageID")]
    b.need(len(successes) == 1 and successes[0]["seq"] > drafts[0]["seq"], "Actual draft tool success required")
    content = successes[0]["data"].get("content")
    b.need(type(content) is list and len(content) == 1 and content[0].get("type") == "text",
           "Actual draft tool JSON result required")
    output = json.loads(content[0]["text"])
    b.need(output.get("id") == values["initialDraft"]["id"] == values["draft"]["id"] == values["publication"]["id"]
           and output.get("published") is False, "Native draft, owner patch and publication identity differ")
    task = _one(child, "maestro.task.bound.1")["data"]
    b.need(task.get("memberID") == "archie" and task.get("executionSessionID") == author
           and task.get("authoritySessionID") == b.SID and task.get("projectID") == b.PROJECT
           and isinstance(task.get("taskId"), str) and task["taskId"], "Actual child task binding differs")
    stops = [e for e in child if e.get("type") == "session.next.step.ended.2" and e.get("data", {}).get("finish") == "stop"]
    b.need(len(stops) == 1 and stops[0]["data"].get("assistantMessageID")
           and any(event.get("type") == "session.next.step.started.1"
                   and event.get("data", {}).get("assistantMessageID") == stops[0]["data"]["assistantMessageID"]
                   and event["data"].get("agent") == "archie" for event in child),
           "One actual completed Archie reply required")
    return {"parentMessageID": data["assistantMessageID"], "parentCallID": data["callID"],
            "authorSessionID": author, "authorMessageID": stops[0]["data"]["assistantMessageID"],
            "logicalTaskID": task["taskId"], "dispatchKind": "orchestra-task"}


def _previous(phase, values, publication):
    previous = values["previous"]
    expected = {"catalog", "plan"} & set(PHASES[:PHASES.index(phase)])
    b.need(set(previous) == expected, "Exact prior phase observations required")
    if phase == "catalog":
        return {}
    catalog = previous["catalog"]
    b.need(catalog.get("phase") == "catalog" and catalog.get("status") == "READY_TO_DRAFT",
           "Actual native admission must be READY_TO_DRAFT; CLARIFY is a hold")
    events = catalog["events"]
    catalog_before_sequence = catalog.get("beforeSequence")
    b.need(type(catalog_before_sequence) is int and catalog_before_sequence >= b.BASELINE,
           "Actual catalog phase boundary required")
    admission = _one(events, "maestro.admission.decided.1")
    b.need(admission["data"].get("outcome") == "READY_TO_DRAFT"
           and admission["data"].get("sessionID") == b.SID
           and admission["data"].get("methodVersion") == "admit-request-v1", "Actual native admission differs")
    owner_events = [event for event in events if event.get("type") == "session.next.prompted.1"
                    and event.get("data", {}).get("messageID") == admission["data"].get("messageID")
                    and values["ownerVerbatim"] in event.get("data", {}).get("prompt", {}).get("text", "")]
    b.need(len(owner_events) == 1 and owner_events[0]["seq"] < admission["seq"],
           "Actual direct owner request must bind native admission")
    calls = [e for e in events if e.get("type") == "session.next.tool.called.1"
             and e.get("data", {}).get("tool") == "maestro_workflows"]
    b.need(len(calls) == 1 and calls[0]["seq"] > catalog_before_sequence
           and calls[0]["data"].get("input") == {"workflow": publication["documentID"]},
           "Exact native catalog lookup required")
    success = _catalog_success(events, calls[0], publication, values["parameters"])
    b.need(success["seq"] < admission["seq"], "Catalog success must settle before native admission")
    result = {"admissionMessageID": admission["data"]["messageID"],
              "catalogBeforeSequence": catalog_before_sequence,
              "catalogFreshCallID": calls[0]["data"]["callID"],
              "catalogFreshAssistantMessageID": calls[0]["data"]["assistantMessageID"]}
    if phase == "context":
        plan_obs = previous["plan"]
        b.need(plan_obs.get("phase") == "plan" and plan_obs.get("status") == "RECORDED", "Actual plan record required")
        plan = _one(plan_obs["events"], "maestro.plan_revision.recorded.3")
        data = plan["data"]
        plan_calls = [event for event in plan_obs["events"] if event.get("type") == "session.next.tool.called.1"
                      and event.get("data", {}).get("tool") == "maestro_record_plan_revision"]
        b.need(len(plan_calls) == 1 and plan_calls[0]["seq"] < plan["seq"], "Actual native plan tool call required")
        plan_input = plan_calls[0]["data"].get("input", {})
        historical_input = values["historicalPlanInput"]
        for key in ("acceptance", "scope", "constraints"):
            previous = [item.get("value") for item in historical_input[key]]
            present = [item.get("value") for item in plan_input.get(key, [])]
            b.need(all(item in present for item in previous), "Original " + key + " values must remain in the new plan")
        b.need(plan_input.get("constraints") and
               plan_input["constraints"][-1].get("value") == historical_input["constraints"][-1].get("value"),
               "Original mandatory C2 constraint must remain last")
        b.need(plan_input.get("admissionMessageID") == result["admissionMessageID"]
               and plan_input.get("workflow") == {"documentID": publication["documentID"],
                   "parameters": PLAN_PARAMETERS, "writePaths": WRITES}
               and all(plan_input.get("upstream", {}).get(key) == value for key, value in values["author"].items()),
               "Actual plan call must bind native admission, author and exact workflow")
        b.need(data.get("id") == plan["id"] and data.get("sessionID") == b.SID
               and data.get("admissionMessageID") == result["admissionMessageID"]
               and data.get("revision") == "v3" and data.get("status") == "PROPOSED"
               and b.digest(data.get("revisionHash"))
               and data.get("workflowBinding", {}).get("publication") == publication
               and data["workflowBinding"].get("parameters") == PLAN_PARAMETERS
               and data["workflowBinding"].get("writePaths") == WRITES
               and all(data.get("upstreamAttribution", {}).get(k) == v for k, v in values["author"].items()
                       if k != "dispatchKind"), "Actual new plan attribution/publication differs")
        result.update(planRevisionID=plan["id"], revisionHash=data["revisionHash"])
    return result


def prepare_phase(phase, campaign_raw, prelude_raw, evidence_raw, env, manifest, expected):
    b.need(phase in PHASES and manifest == env["manifestSHA256"] and type(expected) is int and expected > b.BASELINE,
           "Explicit qualified source, phase and actual head required")
    campaign = env["prepare"].campaign(campaign_raw, env); env["campaign"] = campaign
    prelude = b.parsed(prelude_raw)
    # Recompute the complete qualified authoring preparation, including its actual head and request.
    evidence = b.parsed(evidence_raw); values = _assets(evidence, env)
    author_prep = values["authoringPreparation"]
    b.need(type(author_prep.get("expectedSequence")) is int and b.BASELINE <= author_prep["expectedSequence"] < expected,
           "Actual authoring source boundary required")
    preparation = env["controlAddendum"].prepare_authoring(campaign_raw, prelude_raw, env,
                                                            author_prep.get("sourceManifestSHA256"),
                                                            author_prep["expectedSequence"], retained=True)
    b.need(author_prep == preparation and author_prep.get("executionHost") == campaign["restoration"]["executionHost"],
           "Actual qualified authoring preparation differs")
    obs = values["authoringObservation"]
    b.need(obs.get("preparationSHA256") == b.sha(b.unpack(evidence["authoringPreparation"]))
           and obs.get("executionHost") == author_prep["executionHost"]
           and obs.get("sourceManifestSHA256") == author_prep.get("sourceManifestSHA256") and obs.get("parentHead") <= expected,
           "Actual authoring observation differs")
    proposal, publication = _publication(values, prelude, env)
    owner = _decode(b.unpack(prelude["ownerAuthorization"]), env)
    values["factoryDocument"] = proposal["document"]
    values.update(author=_author(values, env), parameters=env["controlFactory"].PARAMETERS,
                  binding=proposal["binding"], ownerVerbatim=owner["verbatim"],
                  historicalPlanInput=campaign["archivedPlan"]["actualInput"])
    prior = _previous(phase, values, publication)
    if phase == "catalog":
        instruction = ("Use maestro_workflows to read exactly workflow " + publication["documentID"]
            + " and then assess this owner request using maestro_record_admission. Preserve the real outcome; "
              "if CLARIFY, stop. Do not record a plan or context, dispatch a Task, approve, grant, or change files.")
    elif phase == "plan":
        instruction = ("Use the actual READY_TO_DRAFT admission message ID " + prior["admissionMessageID"]
            + " and the actual upstream Archie attribution and published workflow below to record exactly one V3 plan. "
              "Do not record context, dispatch a Task, approve, grant, or change files.\n"
            + json.dumps({"upstream": values["author"], "workflow": {"documentID": publication["documentID"],
                "parameters": PLAN_PARAMETERS, "writePaths": WRITES},
                "originalRequiredPlanFields": {key: campaign["archivedPlan"]["actualInput"][key]
                                               for key in ("acceptance", "scope", "constraints")}}, ensure_ascii=False)
            + "\nRetain every original acceptance, scope and constraint value; keep the original final C2 constraint last.")
    else:
        instruction = ("Record exactly one grounded CURRENT via maestro_record_context with the actual planRevisionID "
            + prior["planRevisionID"] + ". Do not revise the plan, dispatch a Task, approve, grant, or change files.")
    request = b.encoded({"prompt": {"text": owner["verbatim"] + "\n\n" + instruction}, "delivery": "queue", "resume": True})
    return {"schema": SCHEMA, "phase": phase, "executionHost": author_prep["executionHost"],
            "sourceManifestSHA256": manifest, "campaign": campaign["descriptor"], "prelude": b.asset(prelude_raw),
            "evidence": b.asset(evidence_raw), "expectedSequence": expected, "publication": publication,
            "author": values["author"], "prior": prior, "request": b.asset(request),
            "nativeInputSubmitted": False, "executionAuthorityCreated": False}


def _relay_read(env, document_id):
    b.need(type(document_id) is str and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", document_id),
           "Actual published document UUID required")
    raw = env["external"]["historicalHandoff"][2]["qualified/continuation_r11.py"]
    text = raw.decode("utf-8")
    nodes = [node for node in ast.parse(text).body if isinstance(node, ast.FunctionDef) and node.name == "api"]
    b.need(len(nodes) == 1, "Unique qualified native API function required")
    original = ast.get_source_segment(text, nodes[0])
    before = "need(path.startswith('/api/session/'), 'Unexpected native API path')"
    after = "need(raw is None and path == _control_relay_path, 'Exact read-only control document path required')"
    b.need(original.count(before) == 1 and after not in original, "Qualified API source anchor differs")
    adapted = original.replace(before, after, 1)
    b.need(adapted.replace(after, before, 1) == original, "Native API changed outside read-only path restriction")
    q = env["nativeModules"]["continuation_r11"]
    module_code = compile(raw, "<qualified-original-native-api-module>", "exec", dont_inherit=True)
    functions = [value for value in module_code.co_consts if isinstance(value, types.CodeType) and value.co_name == "api"]
    b.need(len(functions) == 1, "Unique compiled native API required")
    actual, qualified = q.api.__code__, functions[0]
    b.need((actual.co_code, actual.co_consts, actual.co_names, actual.co_varnames) ==
           (qualified.co_code, qualified.co_consts, qualified.co_names, qualified.co_varnames),
           "Executing API differs from qualified source")
    path = "/api/relay/document/" + quote(document_id, safe="") + "?" + urlencode({"location[directory]": b.CASE})
    namespace = dict(q.api.__globals__, _control_relay_path=path)
    exec(compile(adapted, "<qualified-read-only-control-document-api>", "exec"), namespace)
    status, _, value = namespace["api"](path)
    b.need(status == 200 and type(value) is dict and "data" in value, "Actual published document response required")
    return value["data"], {"qualifiedSourceSHA256": b.sha(raw), "originalFunctionSHA256": b.sha(original.encode()),
                           "readOnlyAdapterSHA256": b.sha(adapted.encode()), "method": "GET", "path": path}


def _allowed_calls(calls, phase):
    allowed = {"skill", "task", "read", "grep", "glob", "maestro_workflows", "maestro_record_admission",
               "maestro_record_plan_revision", "maestro_record_context"}
    b.need(all(event["data"].get("tool") in allowed for event in calls),
           "Parent control phase may not invoke shell, Git or unrelated tools")
    catalog = [event for event in calls if event["data"].get("tool") == "maestro_workflows"]
    admission = [event for event in calls if event["data"].get("tool") == "maestro_record_admission"]
    b.need(len(catalog) <= 2 and len(admission) <= 1
           and (phase == "catalog" or len(catalog) == 2 and len(admission) == 1)
           and (not admission or catalog and catalog[-1]["seq"] < admission[0]["seq"]),
           "Exactly ordered native catalog and admission calls required")
    return catalog, admission


def _catalog_calls(catalog, publication, expected_sequence, before_sequence):
    b.need(len(catalog) == 2 and type(expected_sequence) is int and type(before_sequence) is int
           and catalog[0]["seq"] <= before_sequence < catalog[1]["seq"] <= expected_sequence
           and catalog[0]["data"].get("callID") != catalog[1]["data"].get("callID"),
           "Exactly ordered prior and fresh native catalog calls required")
    b.need(all(event["data"].get("input") == {"workflow": publication["documentID"]} for event in catalog),
           "Native catalog calls must bind the prepared publication")


def _current(prepared, transport, env, *, expected=None, idle=True, admission=False, catalog_boundary=None):
    mac = bool(os.environ.get("ORCHESTRA_SOL_MAC_BINDING"))
    b.need((sys.platform.startswith("linux") or mac and sys.platform == "darwin") and env.get("controlInstalled") is True,
           "Actual installed qualified Linux control source required")
    source, guard, helper = env["controlSource"], env["guard"], env["restore"]
    source["support"].recheck(source["records"])
    prelude = b.parsed(b.unpack(prepared["prelude"]))
    values = _assets(b.parsed(b.unpack(prepared["evidence"])), env)
    proposal, publication = _publication(values, prelude, env)
    b.need(publication == prepared["publication"] and proposal["binding"]["sourceDirectory"] == str(source["directory"]),
           "Actual installed source and publication differ")
    if mac:
        import mac_host_r15
        binding = mac_host_r15.read_binding(os.environ["ORCHESTRA_SOL_MAC_BINDING"], os.environ.get("ORCHESTRA_SOL_MAC_BINDING_SHA256"))
        b.need(prepared["executionHost"] == binding["executionHost"], "Mac host differs")
        mac_before = mac_host_r15.observe(binding, expected_sequence=expected, idle=idle)
        restoration = {"proof": env["campaign"]["restoration"], "macObservation": mac_before}
        credential, credential_evidence = mac_before["credentialCurrent"], mac_before["credentialEvidence"]
        modules = env["nativeModules"]; modules["permissions_v11"].new_arm_absent(modules["continuation_r11"])
        lease = mac_before["lease"]
        watcher = {"before": lease, "after": lease, "snapshotCompletedMonotonicNS": mac_before["observedMonotonicNS"]}
    else:
        context = helper.load_context(Path(transport), env["campaign"]["restoration"]["transportPins"])
        b.need(context["proof"] == env["campaign"]["restoration"], "Original restored host changed")
        helper._filesystem.host_readback(helper, context["binding"])
        restoration = {"proof": context["proof"], "filesystem": helper.verify_cohort_files(context["binding"]),
                       "currentState": helper.state(context["binding"], False)}
        credential, credential_evidence = guard.current_credential(env["campaign"], env, require_valid=admission)
        b.need(credential["executionHost"] == prepared["executionHost"]
               and credential["gateSHA256"] == env["campaign"]["cold"]["gateSHA256"], "Actual credential or host differs")
        modules = env["nativeModules"]; modules["permissions_v11"].new_arm_absent(modules["continuation_r11"])
        args = types.SimpleNamespace(source_directory=proposal["binding"]["sourceDirectory"],
            source_manifest_sha256=source["manifestSHA256"], baseline=prelude["baseline"]["path"],
            baseline_sha256=prelude["baseline"]["sha256"], baseline_bytes=prelude["baseline"]["bytes"],
            watch_state=proposal["binding"]["watchState"], phase="wp0", worktree=b.CASE)
        watcher = env["controlGuard"].verify(args)
        b.need(type(watcher) is dict and set(watcher) == {"before", "after", "snapshotCompletedMonotonicNS"},
               "Actual fresh watcher comparison required")
    api = modules["continuation_r11"]
    actual_publication, publication_adapter = _relay_read(env, publication["documentID"])
    b.need(actual_publication == values["publication"], "Live published workflow differs from retained readback")
    with guard.database() as db:
        if not mac:
            restoration["nativeBoundary"] = helper.verify_preserved_prefixes(db, context["binding"])
        head = db.execute("SELECT max(seq) FROM event WHERE aggregate_id=?", (b.SID,)).fetchone()[0]
        b.need(type(head) is int and (expected is None or head == expected)
               and db.execute("SELECT seq FROM event_sequence WHERE aggregate_id=?", (b.SID,)).fetchone() == (head,)
               and db.execute("SELECT project_id,parent_id,directory FROM session WHERE id=?", (b.SID,)).fetchone()
                   == (b.PROJECT, None, b.CASE), "Actual native parent head or placement changed")
        original = guard.prefix(db, b.BASELINE)
        b.need(original == env["campaign"]["restoration"]["sharedSealedAncestor"], "Original sealed prefix changed")
        author_obs = values["authoringObservation"]
        author_prep_raw, _ = source["support"].read_regular(ROOT / "authoring/prepared.json")
        author_attempt_raw, _ = source["support"].read_regular(ROOT / "authoring/attempt.json")
        b.need(author_prep_raw == b.unpack(b.parsed(b.unpack(prepared["evidence"]))["authoringPreparation"])
               and b.sha(author_attempt_raw) == author_obs["attemptSHA256"]
               and guard.prefix(db, author_obs["parentHead"]) == author_obs["eventPrefix"]
               and author_obs["events"] == guard.events_after(db, values["authoringPreparation"]["expectedSequence"],
                                                               author_obs["parentHead"]),
               "Actual authoring marker or sealed event prefix differs")
        for event in author_obs["events"]:
            guard.native_record(db, event)
        author = prepared["author"]["authorSessionID"]
        b.need(db.execute("SELECT project_id,parent_id FROM session WHERE id=?", (author,)).fetchone() == (b.PROJECT, b.SID),
               "Actual authoring child placement differs")
        child_rows = db.execute("SELECT id,seq,type,data FROM event WHERE aggregate_id=? ORDER BY seq", (author,)).fetchall()
        actual_child = [{"id": identity, "seq": seq, "type": kind, "data": json.loads(raw)}
                        for identity, seq, kind, raw in child_rows]
        b.need(actual_child == values["childEvents"], "Complete actual authoring child history required")
        for event in values["childEvents"]:
            row = db.execute("SELECT seq,type,data FROM event WHERE aggregate_id=? AND id=?", (author, event["id"])).fetchone()
            b.need(row is not None and row[:2] == (event["seq"], event["type"]) and json.loads(row[2]) == event["data"],
                   "Actual authoring child event differs")
        for phase, obs in values["previous"].items():
            marker_raw, _ = source["support"].read_regular(ROOT / phase / "attempt.json")
            marker = b.parsed(marker_raw)
            b.need(obs.get("schema") == SCHEMA + "-observation" and obs.get("phase") == phase
                   and obs.get("attemptSHA256") == b.sha(marker_raw)
                   and obs.get("sourceManifestSHA256") == marker.get("sourceManifestSHA256") == env["manifestSHA256"]
                   and obs.get("executionHost") == marker.get("executionHost") == prepared["executionHost"]
                   and obs.get("preparationSHA256") == marker.get("preparationSHA256")
                   and obs.get("beforeSequence") == marker.get("beforeSequence")
                   and obs.get("nativeInputSubmittedByObserver") is False and obs.get("executionAuthorityCreated") is False
                   and type(obs.get("parentHead")) is int and marker["beforeSequence"] < obs["parentHead"] <= head
                   and guard.prefix(db, obs["parentHead"]) == obs["eventPrefix"]
                   and guard.prefix(db, marker["beforeSequence"]) == marker["before"]["prefix"],
                   "Earlier phase marker, source, host or prefix differs")
            b.need(obs.get("events") == guard.events_after(db, marker["beforeSequence"], obs["parentHead"]),
                   "Earlier phase event tail differs from actual native records")
        events = guard.events_after(db, b.BASELINE, head)
        calls = [e for e in events if e["type"] == "session.next.tool.called.1"]
        catalog_calls, admission_calls = _allowed_calls(calls, prepared["phase"])
        if prepared["phase"] == "catalog" and admission:
            b.need(len(catalog_calls) == 1 and not admission_calls
                   and catalog_calls[0]["seq"] <= prepared["expectedSequence"]
                   and catalog_calls[0]["data"].get("input") == {"workflow": publication["documentID"]},
                   "Actual preloaded catalog lookup must bind the prepared publication")
            preload_success = _catalog_success(events, catalog_calls[0], publication,
                                               env["controlFactory"].PARAMETERS)
            b.need(preload_success["seq"] <= prepared["expectedSequence"],
                   "Preloaded catalog lookup must settle before catalog preparation")
        if prepared["phase"] == "catalog" and not admission:
            b.need(len(catalog_calls) in (1, 2) and catalog_calls[0]["seq"] <= prepared["expectedSequence"]
                   and all(event["data"].get("input") == {"workflow": publication["documentID"]}
                           for event in catalog_calls),
                   "Actual preloaded and fresh catalog lookups must bind the prepared publication")
            if len(catalog_calls) == 2:
                _catalog_calls(catalog_calls, publication, head, catalog_boundary)
            if admission_calls:
                b.need(len(catalog_calls) == 2, "Actual catalog admission requires its fresh lookup")
        if prepared["phase"] in ("plan", "context"):
            _catalog_calls(catalog_calls, publication, prepared["expectedSequence"],
                           prepared["prior"]["catalogBeforeSequence"])
            b.need(catalog_calls[1]["data"].get("callID") == prepared["prior"]["catalogFreshCallID"]
                   and catalog_calls[1]["data"].get("assistantMessageID") ==
                       prepared["prior"]["catalogFreshAssistantMessageID"],
                   "Fresh catalog call must match the prepared admission observation")
        task_calls = [e for e in calls if e["data"].get("tool") in ("task", "Task")]
        plans = [event for event in events if event["type"].startswith("maestro.plan_revision.recorded.")]
        contexts = [event for event in events if event["type"].startswith("maestro.context.recorded.")]
        maximum = {"catalog": (0, 0), "plan": (0 if idle else 1, 0),
                   "context": (1, 0 if idle else 1)}[prepared["phase"]]
        plan_calls = [event for event in calls if event["data"].get("tool") == "maestro_record_plan_revision"]
        context_calls = [event for event in calls if event["data"].get("tool") == "maestro_record_context"]
        b.need(len(plans) <= maximum[0] and len(contexts) <= maximum[1]
               and len(plan_calls) <= maximum[0] and len(context_calls) <= maximum[1]
               and (prepared["phase"] != "context" or len(plans) == len(plan_calls) == 1)
               and all(event["type"] == "maestro.plan_revision.recorded.3" for event in plans)
               and all(event["type"] == "maestro.context.recorded.2" for event in contexts)
               and (not plan_calls or admission_calls and admission_calls[0]["seq"] < plan_calls[0]["seq"])
               and (not context_calls or plan_calls and plan_calls[0]["seq"] < context_calls[0]["seq"]),
               "Unexpected or out-of-order plan or CURRENT call")
        b.need(len(task_calls) == 1 and task_calls[0]["data"].get("callID") == prepared["author"]["parentCallID"]
               and not any(e["type"].startswith(("maestro.approval.", "maestro.authorization.", "maestro.dispatch."))
                           for e in events)
               and not any(e["data"].get("tool") in ("maestro_present_approval", "maestro_record_approval",
                   "maestro_grant_authorization", "maestro_arsenal_execute") for e in calls),
               "Product dispatch, approval or additional Task appeared")
        pending = db.execute("SELECT count(*) FROM session_input WHERE promoted_seq IS NULL").fetchone()[0]
        b.need(db.execute("SELECT count(*) FROM scheduled_task WHERE enabled=1").fetchone() == (0,)
               and db.execute("SELECT count(*) FROM scheduled_task_run WHERE state='running'").fetchone() == (0,),
               "Native scheduler is active")
        terminal = b.native_terminal(guard.parent_tail(db, head))
        if idle:
            b.need(pending == 0 and terminal, "Actual idle terminal required")
        prefix = guard.prefix(db, head)
    active = api.get_data("/api/session/active")
    if idle:
        b.need(active == {}, "Actual native runtime must be idle")
    session = api.get_data("/api/session/" + b.SID)
    b.need(session.get("id") == b.SID and session.get("projectID") == b.PROJECT and session.get("parentID") is None
           and session.get("agent") == "maestro" and session.get("location", {}).get("directory") == b.CASE,
           "Actual parent Session API identity differs")
    b.need(api.get_data("/api/session/" + b.SID + "/permission-rules") == env["campaign"]["restoration"]["currentPolicy"]["rules"],
           "Actual original permission rules changed")
    source["support"].recheck(source["records"])
    if mac:
        mac_after = mac_host_r15.observe(binding, expected_sequence=head, idle=idle)
        mac_host_r15.check_pair(mac_before, mac_after)
        b.need(mac_after["parentPrefix"] == prefix, "Mac native prefix differs")
        watcher["after"] = mac_after["lease"]
        watcher["snapshotCompletedMonotonicNS"] = mac_after["observedMonotonicNS"]
        restoration["macObservationAfter"] = mac_after
    return {"head": head, "prefix": prefix, "originalPrefix": original, "watcher": watcher,
            "credential": credential, "credentialEvidence": credential_evidence, "restoration": restoration,
            "publication": actual_publication, "publicationReadAdapter": publication_adapter,
            "active": active, "pendingInputs": pending, "terminal": terminal}


def _private(directory):
    if not os.path.lexists(directory):
        os.mkdir(directory, 0o700)
    info = directory.lstat()
    b.need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700
           and directory.resolve(strict=True) == directory, "Actual private phase directory required")


def _exclusive(path, raw):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def execute_phase(mode, campaign_raw, prepared_raw, transport, env, *, inspection_raw=None):
    b.need(mode in ("inspect", "admit", "observe"), "Explicit single-attempt phase mode required")
    prepared = b.parsed(prepared_raw); phase = prepared["phase"]
    rebuilt = prepare_phase(phase, campaign_raw, b.unpack(prepared["prelude"]), b.unpack(prepared["evidence"]),
                            env, prepared["sourceManifestSHA256"], prepared["expectedSequence"])
    b.need(prepared == rebuilt, "Actual qualified phase preparation differs")
    folder = ROOT / phase
    if mode == "observe":
        marker_raw, _ = env["controlSource"]["support"].read_regular(folder / "attempt.json")
        marker = b.parsed(marker_raw)
        b.need(marker["preparationSHA256"] == b.sha(prepared_raw) and marker["requestSHA256"] == prepared["request"]["sha256"],
               "Original exact attempted phase marker required")
        after = _current(prepared, transport, env, idle=False,
                         catalog_boundary=marker["beforeSequence"] if phase == "catalog" else None)
        b.need(after["watcher"]["before"]["nonce"] == marker["before"]["watcher"]["after"]["nonce"]
               and after["watcher"]["before"]["sequence"] >= marker["before"]["watcher"]["after"]["sequence"],
               "Post-phase watcher lost pre-phase identity or progress")
        guard = env["guard"]
        with guard.database() as db:
            b.need(guard.prefix(db, marker["beforeSequence"]) == marker["before"]["prefix"], "Pre-phase event prefix changed")
            events = guard.events_after(db, marker["beforeSequence"], after["head"])
        status = "PENDING"
        if after["active"] == {} and after["pendingInputs"] == 0 and after["terminal"]:
            if phase == "catalog":
                admissions = [event for event in events if event["type"] == "maestro.admission.decided.1"]
                if len(admissions) == 1:
                    status = admissions[0]["data"].get("outcome", "HOLD")
                    if status not in ("READY_TO_DRAFT", "CLARIFY"):
                        status = "HOLD"
            else:
                kind = "maestro.plan_revision.recorded.3" if phase == "plan" else "maestro.context.recorded.2"
                if len([event for event in events if event["type"] == kind]) == 1:
                    status = "RECORDED"
        observation = {"schema": SCHEMA + "-observation", "phase": phase, "status": status,
                "executionHost": prepared["executionHost"], "sourceManifestSHA256": prepared["sourceManifestSHA256"],
                "preparationSHA256": b.sha(prepared_raw), "attemptSHA256": b.sha(marker_raw),
                "beforeSequence": marker["beforeSequence"],
                "parentHead": after["head"], "eventPrefix": after["prefix"], "events": events, "after": after,
                "nativeInputSubmittedByObserver": False, "executionAuthorityCreated": False}
        values = _assets(b.parsed(b.unpack(prepared["evidence"])), env)
        prelude = b.parsed(b.unpack(prepared["prelude"]))
        proposal, publication = _publication(values, prelude, env)
        values["factoryDocument"] = proposal["document"]
        values.update(author=_author(values, env), parameters=env["controlFactory"].PARAMETERS,
                      binding=proposal["binding"], ownerVerbatim=_decode(b.unpack(prelude["ownerAuthorization"]), env)["verbatim"],
                      historicalPlanInput=env["campaign"]["archivedPlan"]["actualInput"])
        if phase == "catalog" and status == "READY_TO_DRAFT":
            values["previous"] = {"catalog": observation}
            _previous("plan", values, publication)
        elif phase == "plan" and status == "RECORDED":
            values["previous"]["plan"] = observation
            _previous("context", values, publication)
        elif phase == "context" and status == "RECORDED":
            context = _one(events, "maestro.context.recorded.2")
            data = context["data"]
            calls = [event for event in events if event.get("type") == "session.next.tool.called.1"
                     and event.get("data", {}).get("tool") == "maestro_record_context"]
            b.need(len(calls) == 1 and calls[0]["seq"] < context["seq"]
                   and calls[0]["data"].get("input") == {"planRevisionID": prepared["prior"]["planRevisionID"]},
                   "Actual native CURRENT tool call must name the new plan")
            b.need(data.get("id") == context["id"] and data.get("sessionID") == b.SID
                   and data.get("projectID") == b.PROJECT and data.get("planRevisionID") == prepared["prior"]["planRevisionID"]
                   and data.get("planRevisionHash") == prepared["prior"]["revisionHash"]
                   and data.get("directory") == b.CASE and data.get("mode") == "GROUNDED"
                   and data.get("status") == "CURRENT" and b.digest(data.get("contextHash")),
                   "Actual CURRENT does not bind the new plan")
        return observation
    before = _current(prepared, transport, env, expected=prepared["expectedSequence"], idle=True, admission=True)
    b.need(not any(os.path.lexists(folder / name) for name in ("prepared.json", "request.json", "attempt.json", "response.json")),
           "Phase namespace already occupied; reconcile existing markers without retry")
    inspection = {"schema": SCHEMA + "-inspection", "phase": phase, "state": "inspected",
                  "executionHost": prepared["executionHost"], "sourceManifestSHA256": prepared["sourceManifestSHA256"],
                  "preparationSHA256": b.sha(prepared_raw), "requestSHA256": prepared["request"]["sha256"],
                  "beforeSequence": prepared["expectedSequence"], "before": before,
                  "nativeInputSubmitted": False, "executionAuthorityCreated": False}
    if mode == "inspect":
        return inspection
    supplied = b.parsed(inspection_raw)
    for key in ("schema", "phase", "state", "executionHost", "sourceManifestSHA256", "preparationSHA256",
                "requestSHA256", "beforeSequence", "nativeInputSubmitted", "executionAuthorityCreated"):
        b.need(supplied.get(key) == inspection[key], "Exact prior inspection required")
    b.need(supplied["before"]["prefix"] == before["prefix"], "Native prefix changed after inspection")
    _private(ROOT); _private(folder)
    _exclusive(folder / "prepared.json", prepared_raw)
    _exclusive(folder / "request.json", b.unpack(prepared["request"]))
    before = _current(prepared, transport, env, expected=prepared["expectedSequence"], idle=True, admission=True)
    marker = {"schema": SCHEMA + "-attempt", "phase": phase, "state": "attempted",
              "executionHost": prepared["executionHost"], "sourceManifestSHA256": prepared["sourceManifestSHA256"],
              "preparationSHA256": b.sha(prepared_raw), "requestSHA256": prepared["request"]["sha256"],
              "inspectionSHA256": b.sha(inspection_raw), "beforeSequence": prepared["expectedSequence"],
              "before": before, "automaticRetryAllowed": False}
    _exclusive(folder / "attempt.json", b.encoded(marker))
    try:
        response = env["engine"].post(b.unpack(prepared["request"]), env["io"])
        b.need(type(response) is dict, "Actual native response must be an object")
        result = dict(marker, **response)
        if response.get("httpStatus") == 200:
            result.update(state="admitted", nativeInputSubmitted=True)
        else:
            result.update(state="response-uncertain", nativeInputSubmitted="unknown")
    except Exception as error:
        result = dict(marker, state="response-uncertain", nativeInputSubmitted="unknown", errorType=type(error).__name__)
    _exclusive(folder / "response.json", b.encoded(result))
    return result
