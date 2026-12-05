"""One-attempt owner patch, preview and publication of the actual new Archie draft."""
import ast
import json
import os
from pathlib import Path
import re
import stat
import sys
import types
from urllib.parse import quote, urlencode

import bridge_common_r15 as b

PHASES = ("patch", "preview", "publish")
SCHEMA = "sol-native-control-publish-r15"
ROOT = Path(b.ROOT) / "operator/native-control-addendum-r15"
OLD_DOCUMENT = "894f3fb3-d039-4286-95b0-bc612a133ea1"
RETAINED_PATCH_SOURCE = "bba18dede810c1424116bb429642d3701ef0b27d7d284c4dd08f3bdff53a898b"
RETAINED_PREVIEW_SOURCE = "df2e023d1323303c5c7f5ff41ce6b3eb6e07b9d1da4396d0178da16930922949"


def _json(raw, env):
    return env["controlSource"]["support"].exact_json(raw)


def _one(events, kind):
    found = [event for event in events if event.get("type") == kind]
    b.need(len(found) == 1, "Exactly one actual " + kind + " required")
    return found[0]


def _context(campaign_raw, authoring_prepared_raw, authoring_observation_raw, initial_draft_raw,
             child_events_raw, env, manifest, expected):
    b.need(manifest == env["manifestSHA256"] and type(expected) is int and expected > b.BASELINE,
           "Actual qualified source and native head required")
    campaign = env["prepare"].campaign(campaign_raw, env); env["campaign"] = campaign
    authoring = b.parsed(authoring_prepared_raw)
    prelude_raw = b.unpack(authoring["prelude"]); prelude = b.parsed(prelude_raw)
    rebuilt = env["controlAddendum"].prepare_authoring(campaign_raw, prelude_raw, env,
                                                        authoring.get("sourceManifestSHA256"),
                                                        authoring["expectedSequence"], retained=True)
    b.need(authoring == rebuilt and authoring["executionHost"] == campaign["restoration"]["executionHost"],
           "Exact qualified original authoring preparation required")
    observation = b.parsed(authoring_observation_raw); draft = _json(initial_draft_raw, env)
    b.need(observation.get("schema") == "sol-native-control-authoring-observation-r15"
           and observation.get("preparationSHA256") == b.sha(authoring_prepared_raw)
           and observation.get("sourceManifestSHA256") == authoring["sourceManifestSHA256"] and observation.get("executionHost") == authoring["executionHost"]
           and observation.get("parentHead") == expected and observation.get("active") == {}
           and observation.get("pendingInputs") == 0 and observation.get("nativeInputSubmittedByObserver") is False,
           "Actual idle original authoring observation at this head required")
    child = _json(child_events_raw, env)
    proposal = _json(b.unpack(prelude["proposal"]), env)
    original = _json(env["controlSource"]["files"]["fixtures/original-relay-workflow.json"], env)
    document = env["controlFactory"].derive(original, proposal["binding"])
    b.need(proposal["document"] == document
           and env["controlFactory"].parameters(document) == env["controlFactory"].PARAMETERS,
           "Exact qualified factory document and six parameters required")
    parent_events = observation["events"]
    parent_calls = [event for event in parent_events if event.get("type") == "session.next.tool.called.1"]
    b.need(all(event.get("data", {}).get("tool") in ("skill", "task", "read", "grep", "glob") for event in parent_calls)
           and not any(event.get("type", "").startswith(("maestro.approval.", "maestro.authorization.", "maestro.dispatch."))
                       for event in parent_events), "Authoring parent may not dispatch, approve, grant or invoke other tools")
    calls = [event for event in parent_calls if event.get("data", {}).get("tool") == "task"]
    b.need(len(calls) == 1 and calls[0]["data"].get("input", {}).get("subagent_type") == "archie"
           and calls[0]["data"].get("provider", {}).get("executed") is False, "One actual Archie Task required")
    call = calls[0]["data"]
    outcomes = [event for event in observation["events"] if event.get("type") == "session.next.tool.success.1"
                and event.get("data", {}).get("callID") == call.get("callID")
                and event["data"].get("assistantMessageID") == call.get("assistantMessageID")]
    b.need(len(outcomes) == 1 and outcomes[0]["seq"] > calls[0]["seq"], "Actual successful parent Task required")
    child_id = outcomes[0]["data"].get("structured", {}).get("sessionId")
    b.need(type(child_id) is str and child_id and outcomes[0]["data"]["structured"].get("parentSessionId") == b.SID
           and type(child) is list and child, "Actual Archie child placement required")
    bound = _one(child, "maestro.task.bound.1")["data"]
    b.need(bound.get("memberID") == "archie" and bound.get("executionSessionID") == child_id
           and bound.get("authoritySessionID") == b.SID and bound.get("projectID") == b.PROJECT
           and type(bound.get("taskId")) is str and bound["taskId"], "Actual Archie logical Task binding required")
    stops = [event for event in child if event.get("type") == "session.next.step.ended.2"
             and event.get("data", {}).get("finish") == "stop"]
    b.need(len(stops) == 1 and stops[0]["data"].get("assistantMessageID")
           and any(event.get("type") == "session.next.step.started.1"
                   and event.get("data", {}).get("assistantMessageID") == stops[0]["data"]["assistantMessageID"]
                   and event["data"].get("agent") == "archie" for event in child),
           "Actual completed Archie author reply required")
    author_id = stops[0]["data"]["assistantMessageID"]
    card = outcomes[0]["data"].get("structured", {}).get("structured", {}).get("upstreamResult")
    b.need(type(card) is dict and card.get("outcome") == "done" and card.get("blockers") == []
           and type(card.get("artifacts")) is list and type(card.get("risks")) is list
           and type(card.get("nextActions")) is list, "Actual successful upstream proposal card required")
    text_events = [event for event in child if event.get("type") == "session.next.text.ended.1"
                   and event.get("data", {}).get("assistantMessageID") == author_id]
    text = "\n".join(event["data"]["text"] for event in text_events)
    blocks = re.findall(r"(?:^|\n)```upstream-result[ \t]*\r?\n(.*?)\r?\n```[ \t]*(?=\r?\n|$)", text, re.S)
    b.need(len(blocks) == 1 and json.loads(blocks[0]) == card
           and re.search(r"(?:^|\n)```upstream-result[ \t]*\r?\n.*?\r?\n```[ \t]*(?:\r?\n[ \t]*)*$", text, re.S),
           "Actual terminal Archie reply must carry the exact successful Task proposal")
    calls = [event for event in child if event.get("type") == "session.next.tool.called.1"]
    b.need(all(item["data"].get("tool") in ("skill", "archie_draft_workflow") for item in calls),
           "Archie may only load its skill and create one draft")
    draft_calls = [item for item in calls if item["data"].get("tool") == "archie_draft_workflow"]
    b.need(len(draft_calls) == 1, "Exactly one actual draft tool call required")
    item = draft_calls[0]["data"]; args = item.get("input", {})
    b.need(args.get("name") == document["name"] and args.get("description") == document.get("description")
           and type(args.get("sprint")) is str and json.loads(args["sprint"]) == document["meta"]["relay"]["sprint"],
           "Actual Archie draft input differs from factory sprint")
    success = [event for event in child if event.get("type") == "session.next.tool.success.1"
               and event.get("data", {}).get("callID") == item.get("callID")
               and event["data"].get("assistantMessageID") == item.get("assistantMessageID")]
    b.need(len(success) == 1 and success[0]["seq"] > draft_calls[0]["seq"], "Actual successful draft tool required")
    content = success[0]["data"].get("content")
    b.need(type(content) is list and len(content) == 1 and content[0].get("type") == "text",
           "Actual draft result JSON required")
    result = json.loads(content[0]["text"]); document_id = draft.get("id")
    b.need(type(document_id) is str and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", document_id)
           and document_id != OLD_DOCUMENT and result.get("id") == document_id and result.get("published") is False
           and draft.get("active") is False and draft.get("activeVersionId") is None
           and type(draft.get("versionCounter")) is int and draft["versionCounter"] > 0
           and type(draft.get("versionId")) is str and draft["versionId"]
           and type(draft.get("checksum")) is str and b.digest(draft["checksum"]),
           "Actual separate initial draft identity and version required")
    return {"campaign": campaign, "authoring": authoring, "observation": observation, "prelude": prelude,
            "proposal": proposal, "document": document, "initialDraft": draft, "child": child, "childID": child_id}


def _observation(asset, phase, env):
    value = _json(b.unpack(asset), env)
    b.need(value.get("schema") == SCHEMA + "-observation" and value.get("phase") == phase
           and value.get("status") in ("OBSERVED", "RECONCILED") and value.get("nativeAuthorityCreated") is False,
           "Prior actual observed owner operation required: " + phase)
    return value


def _retained_patch_mode(phase, source_manifest, mode):
    if (phase, source_manifest) in (("patch", RETAINED_PATCH_SOURCE), ("preview", RETAINED_PREVIEW_SOURCE)):
        b.need(mode == "observe", "Retained owner operation permits observation only; never inspect or admit")


def _retained_custody_progress(before, after, env):
    """Keep the original COLD identity while checking genuine later custody ACKs."""
    dynamic = ("custody", "observedAtEpoch")
    b.need({key: value for key, value in before.items() if key not in dynamic}
           == {key: value for key, value in after.items() if key not in dynamic}
           and type(before.get("observedAtEpoch")) in (int, float)
           and type(after.get("observedAtEpoch")) in (int, float)
           and after["observedAtEpoch"] >= before["observedAtEpoch"],
           "Retained PATCH COLD identity or observation time changed")
    old, current = before["custody"], after["custody"]
    keys = {"format", "checkpointID", "ciphertextBytes", "ciphertextSHA256", "operatorFilesDurable", "receivedAt"}
    b.need(set(old) == set(current) == keys, "Exact original and current custody ACKs required")
    env["credentials"].ack(old, before["observedAtEpoch"])
    env["credentials"].ack(current, after["observedAtEpoch"])
    if old["checkpointID"] == current["checkpointID"]:
        b.need({key: value for key, value in old.items() if key != "receivedAt"}
               == {key: value for key, value in current.items() if key != "receivedAt"}
               and current["receivedAt"] >= old["receivedAt"],
               "Retried custody ACK changed its checkpoint or moved backwards")
        return
    b.need(current["receivedAt"] > old["receivedAt"], "New custody checkpoint must advance its durable ACK")


def prepare(phase, campaign_raw, authoring_prepared_raw, authoring_observation_raw, initial_draft_raw,
            child_events_raw, prior_raw, env, manifest, expected, *, retained=False):
    b.need(phase in PHASES and (manifest == env["manifestSHA256"]
           or retained and (phase, manifest) in (("patch", RETAINED_PATCH_SOURCE), ("preview", RETAINED_PREVIEW_SOURCE))),
           "Explicit current phase or retained read-only PATCH reconstruction required")
    ctx = _context(campaign_raw, authoring_prepared_raw, authoring_observation_raw,
                   initial_draft_raw, child_events_raw, env, env["manifestSHA256"], expected)
    prior = {} if prior_raw is None else b.parsed(prior_raw)
    needed = {"patch": set(), "preview": {"patch"}, "publish": {"patch", "preview"}}[phase]
    b.need(type(prior) is dict and set(prior) == needed, "Exact prior observed phase packet required")
    previous = {name: _observation(asset, name, env) for name, asset in prior.items()}
    draft = ctx["initialDraft"] if phase == "patch" else previous["patch"]["view"]
    b.need(draft.get("id") == ctx["initialDraft"]["id"] and draft.get("active") is False
           and draft.get("activeVersionId") is None, "Actual same unpublished draft required")
    if phase != "patch":
        b.need(all(draft.get(key) == value for key, value in ctx["document"].items() if key != "meta")
               and draft.get("versionCounter") == ctx["initialDraft"]["versionCounter"] + 1
               and draft.get("createdAt") == ctx["initialDraft"].get("createdAt")
               and draft.get("versionId") != ctx["initialDraft"].get("versionId"), "Exactly one owner draft save required")
        env["controlAddendum"].require_factory_document(draft, ctx["document"], ctx["initialDraft"])
    if phase == "publish":
        _preview(previous["preview"]["view"], ctx["document"])
        b.need(previous["preview"]["draftSHA256"] == b.sha(b.encoded(draft)), "Preview binds another draft")
    if phase == "patch":
        payload = dict(ctx["document"], versionId=draft["versionId"], expectedChecksum=draft["checksum"])
    elif phase == "preview":
        payload = ctx["document"]
    else:
        payload = {"versionId": draft["versionId"], "expectedChecksum": draft["checksum"]}
    return {"schema": SCHEMA, "phase": phase, "executionHost": ctx["authoring"]["executionHost"],
            "sourceManifestSHA256": manifest, "expectedSequence": expected, "campaign": ctx["campaign"]["descriptor"],
            "authoringPreparation": b.asset(authoring_prepared_raw), "authoringObservation": b.asset(authoring_observation_raw),
            "initialDraft": b.asset(initial_draft_raw), "childEvents": b.asset(child_events_raw),
            "prior": b.asset(prior_raw) if prior_raw is not None else None, "documentID": draft["id"],
            "payload": b.asset(b.encoded(payload)), "nativeInputSubmitted": False, "nativeAuthorityCreated": False}


def _preview(view, document):
    b.need(type(view) is dict and view.get("refusal") is None and type(view.get("sprint")) is dict
           and type(view.get("findings")) is list
           and all(type(item) is dict and item.get("severity") != "error" for item in view["findings"]),
           "Actual successful preview without lint errors required")
    expected = document["meta"]["relay"]["sprint"]["work_packages"]
    actual = view["sprint"].get("work_packages")
    b.need(type(actual) is list and len(actual) == len(expected)
           and all(a.get("id") == e.get("id") and type(a.get("checklist", [])) is list
                   and a.get("checklist", []) == e.get("checklist", [])
                   for a, e in zip(actual, expected)), "Preview lost qualified work-package controls")


def _published_readback(initial, draft, view, payload, document, validate_chain, factory_check):
    """Require an actually active, checksum-valid publication of the exact patched version."""
    b.need(type(payload) is dict and set(payload) == {"versionId", "expectedChecksum"}
           and payload["versionId"] == draft.get("versionId")
           and payload["expectedChecksum"] == draft.get("checksum")
           and draft.get("meta") == view.get("meta")
           and all(draft.get(key) == value == view.get(key) for key, value in document.items() if key != "meta"),
           "Published view or exact version/checksum request differs from factory draft")
    # Compare metadata against the factory using only the one label retained
    # from the exact initial draft. Keep actual objects intact for chain/hash checks.
    factory_check(draft, document, initial)
    factory_check(view, document, initial)
    validate_chain(initial, draft, view)
    live = {key: value for key, value in view.items() if key not in ("checksum", "activeVersion", "runnable")}
    b.need(not live.get("tags") and type(view.get("checksum")) is str
           and view["checksum"] == b.sha(json.dumps(live, sort_keys=True, ensure_ascii=False).encode()),
           "Actual active publication checksum differs")


def _api(env, phase, document_id, payload=None, *, read=False):
    b.need(phase in PHASES, "Explicit owner operation phase required")
    b.need(re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", document_id)
           and document_id != OLD_DOCUMENT, "Exact new document UUID required")
    query = "?" + urlencode({"location[directory]": b.CASE})
    target = "/api/relay/document/" + quote(document_id, safe="")
    path = (target if read or phase == "patch" else "/api/relay/preview" if phase == "preview" else target + "/publish") + query
    method = "GET" if read else "PATCH" if phase == "patch" else "POST"
    b.need((payload is None) == read, "Exact GET or mutation payload required")
    raw = env["external"]["historicalHandoff"][2]["qualified/continuation_r11.py"]
    text = raw.decode("utf-8")
    nodes = [node for node in ast.parse(text).body if isinstance(node, ast.FunctionDef) and node.name == "api"]
    b.need(len(nodes) == 1, "Unique qualified native API source required")
    original = ast.get_source_segment(text, nodes[0])
    old_path = "need(path.startswith('/api/session/'), 'Unexpected native API path')"
    new_path = "need(path == _owner_path and raw == _owner_payload, 'Exact owner operation required')"
    old_method = "method='POST' if raw is not None else 'GET'"
    new_method = "method=_owner_method"
    b.need(original.count(old_path) == original.count(old_method) == 1, "Unique native API anchors required")
    derived = original.replace(old_path, new_path, 1).replace(old_method, new_method, 1)
    b.need(derived.replace(new_method, old_method, 1).replace(new_path, old_path, 1) == original,
           "Owner API changed beyond exact path, payload and method")
    q = env["nativeModules"]["continuation_r11"]
    module_code = compile(raw, "<qualified-native-api-module>", "exec", dont_inherit=True)
    functions = [value for value in module_code.co_consts if isinstance(value, types.CodeType) and value.co_name == "api"]
    b.need(len(functions) == 1, "Unique compiled native API required")
    a, c = q.api.__code__, functions[0]
    b.need((a.co_code, a.co_consts, a.co_names, a.co_varnames) ==
           (c.co_code, c.co_consts, c.co_names, c.co_varnames), "Running native API differs from qualified source")
    namespace = dict(q.api.__globals__, _owner_path=path, _owner_payload=payload, _owner_method=method)
    exec(compile(derived, "<qualified-owner-control-api>", "exec"), namespace)
    status, response_raw, response = namespace["api"](path, payload)
    b.need((not read or status == 200) and type(response) is dict and type(response.get("location")) is dict
           and response["location"].get("directory") == b.CASE
           and response["location"].get("project", {}).get("id") == b.PROJECT and "data" in response,
           "Actual Location-wrapped CASE/project response required")
    return {"status": status, "raw": b.asset(response_raw), "wrapper": response,
            "view": response["data"], "adapter": {"originalSourceSHA256": b.sha(raw),
                "originalFunctionSHA256": b.sha(original.encode()), "adapterSHA256": b.sha(derived.encode()),
                "method": method, "path": path}}


def _guard(campaign_raw, prepared, transport, env):
    authoring_raw = b.unpack(prepared["authoringPreparation"])
    current = env["controlAddendum"].authoring_execute("observe", campaign_raw, authoring_raw, transport, env,
                                                        retained_observe=True)
    original = b.parsed(b.unpack(prepared["authoringObservation"]))
    b.need(current["sourceManifestSHA256"] == env["manifestSHA256"]
           and current.get("producerSourceManifestSHA256") == original.get("sourceManifestSHA256")
           and current["parentHead"] == prepared["expectedSequence"] == original["parentHead"]
           and current["eventPrefix"] == original["eventPrefix"] and current["events"] == original["events"]
           and current["attemptSHA256"] == original["attemptSHA256"]
           and current["active"] == {} and current["pendingInputs"] == 0,
           "Actual authoring prefix, host or idle boundary changed")
    guard = env["guard"]
    with guard.database() as db:
        b.need(b.native_terminal(guard.parent_tail(db, current["parentHead"])), "Actual terminal authoring boundary required")
        child_id = _context(campaign_raw, authoring_raw, b.unpack(prepared["authoringObservation"]),
            b.unpack(prepared["initialDraft"]), b.unpack(prepared["childEvents"]), env,
            env["manifestSHA256"], prepared["expectedSequence"])["childID"]
        rows = db.execute("SELECT id,seq,type,data FROM event WHERE aggregate_id=? ORDER BY seq", (child_id,)).fetchall()
        actual = [{"id": identity, "seq": seq, "type": kind, "data": json.loads(raw)}
                  for identity, seq, kind, raw in rows]
        b.need(actual == _json(b.unpack(prepared["childEvents"]), env)
               and db.execute("SELECT project_id,parent_id FROM session WHERE id=?", (child_id,)).fetchone()
                   == (b.PROJECT, b.SID), "Complete actual Archie child history and placement required")
    return current


def _private(path):
    if not os.path.lexists(path):
        os.mkdir(path, 0o700)
    info = path.lstat()
    b.need(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and stat.S_IMODE(info.st_mode) == 0o700
           and path.resolve(strict=True) == path, "Private operation directory required")


def _exclusive(path, raw):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "wb") as stream:
        stream.write(raw); stream.flush(); os.fsync(stream.fileno())
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def _prior(prepared, env):
    if prepared["prior"] is None:
        return {}
    packet = b.parsed(b.unpack(prepared["prior"]))
    previous = {name: _observation(asset, name, env) for name, asset in packet.items()}
    authoring = b.parsed(b.unpack(prepared["authoringPreparation"]))
    prelude = b.parsed(b.unpack(authoring["prelude"]))
    proposal = _json(b.unpack(prelude["proposal"]), env)
    initial = _json(b.unpack(prepared["initialDraft"]), env)
    for phase, observation in previous.items():
        folder = ROOT / ("owner-" + phase)
        prior_prepared_raw, _ = env["controlSource"]["support"].read_regular(folder / "prepared.json")
        prior_request_raw, _ = env["controlSource"]["support"].read_regular(folder / "request.json")
        prior_prepared = b.parsed(prior_prepared_raw)
        marker_raw, _ = env["controlSource"]["support"].read_regular(folder / "attempt.json")
        marker = b.parsed(marker_raw)
        expected_payload = (dict(proposal["document"], versionId=initial["versionId"], expectedChecksum=initial["checksum"])
                            if phase == "patch" else proposal["document"])
        if phase == "patch":
            b.need(prior_prepared.get("prior") is None, "Patch cannot have an earlier mutation")
        else:
            b.need(prior_prepared.get("prior") is not None
                   and b.parsed(b.unpack(prior_prepared["prior"])) == {"patch": packet["patch"]},
                   "Actual preview must bind this exact patched observation")
        producer_source = prior_prepared.get("sourceManifestSHA256")
        b.need(prior_prepared.get("schema") == SCHEMA and prior_prepared.get("phase") == phase
               and all(prior_prepared.get(key) == prepared.get(key) for key in
                   ("executionHost", "expectedSequence", "campaign", "authoringPreparation",
                    "authoringObservation", "initialDraft", "childEvents", "documentID"))
               and (producer_source in (RETAINED_PATCH_SOURCE, prepared["sourceManifestSHA256"])
                    if phase == "patch" else producer_source in (RETAINED_PREVIEW_SOURCE, prepared["sourceManifestSHA256"]))
               and prior_prepared.get("payload") == b.asset(prior_request_raw)
               and prior_request_raw == b.encoded(expected_payload)
               and marker.get("preparationSHA256") == observation.get("preparationSHA256") == b.sha(prior_prepared_raw)
               and marker.get("payloadSHA256") == b.sha(prior_request_raw),
               "Earlier owner preparation, actual request or phase payload differs")
        b.need(observation["attemptSHA256"] == b.sha(marker_raw)
               and (observation["sourceManifestSHA256"] == prepared["sourceManifestSHA256"]
                    or phase == "patch" and producer_source == RETAINED_PATCH_SOURCE
                    and observation["sourceManifestSHA256"] == RETAINED_PREVIEW_SOURCE)
               and observation["executionHost"] == prepared["executionHost"]
               and observation["documentID"] == prepared["documentID"]
               and observation["parentHead"] == prepared["expectedSequence"], "Actual earlier owner marker differs")
        if phase == "patch" and producer_source == RETAINED_PATCH_SOURCE:
            b.need(observation.get("producerSourceManifestSHA256") == producer_source
                   and marker.get("sourceManifestSHA256") == producer_source
                   and marker.get("phase") == "patch" and marker.get("payloadSHA256") == b.sha(prior_request_raw)
                   and prior_request_raw == b.encoded(expected_payload),
                   "Retained owner PATCH bytes do not match the original qualified source payload")
            response_raw, _ = env["controlSource"]["support"].read_regular(folder / "response.json")
            response = b.parsed(response_raw)
            b.need(response.get("state") == "responded" and response.get("response", {}).get("status") == 200
                   and _json(b.unpack(response["response"]["raw"]), env) == response["response"]["wrapper"]
                   and response["response"]["wrapper"].get("data") == response["response"].get("view") == observation["view"],
                   "Retained PATCH must be observed from its exact successful API response")
            env["controlAddendum"].require_factory_document(observation["view"], proposal["document"], initial)
        if phase == "preview" and producer_source == RETAINED_PREVIEW_SOURCE:
            b.need(observation.get("producerSourceManifestSHA256") == producer_source
                   and marker.get("sourceManifestSHA256") == producer_source
                   and marker.get("phase") == "preview" and observation.get("responseSHA256") is not None,
                   "Retained preview must bind its actual qualified producer and definite response")
        response_path = ROOT / ("owner-" + phase) / "response.json"
        if observation["responseSHA256"] is None:
            b.need(not os.path.lexists(response_path) and phase == "patch" and observation["status"] == "RECONCILED",
                   "Missing response is only reconciled by actual patched readback")
        else:
            response_raw, _ = env["controlSource"]["support"].read_regular(response_path)
            b.need(observation["responseSHA256"] == b.sha(response_raw), "Retained earlier owner response differs")
            response = b.parsed(response_raw)
            if phase == "preview":
                b.need(response.get("state") == "responded" and response["response"]["status"] == 200
                       and _json(b.unpack(response["response"]["raw"]), env) == response["response"]["wrapper"]
                       and response["response"]["wrapper"]["data"] == response["response"]["view"] == observation["view"],
                       "Prior preview must be the exact received native response")
    return previous


def execute(mode, campaign_raw, prepared_raw, transport, env, *, inspection_raw=None):
    b.need(mode in ("inspect", "admit", "observe") and sys.platform.startswith("linux")
           and env.get("controlInstalled") is True, "Actual installed Linux owner operation required")
    prepared = b.parsed(prepared_raw); phase = prepared["phase"]
    _retained_patch_mode(phase, prepared.get("sourceManifestSHA256"), mode)
    prior_raw = None if prepared["prior"] is None else b.unpack(prepared["prior"])
    retained_patch = phase == "patch" and prepared.get("sourceManifestSHA256") == RETAINED_PATCH_SOURCE
    retained_owner = retained_patch or phase == "preview" and prepared.get("sourceManifestSHA256") == RETAINED_PREVIEW_SOURCE
    rebuilt = prepare(phase, campaign_raw, b.unpack(prepared["authoringPreparation"]),
        b.unpack(prepared["authoringObservation"]), b.unpack(prepared["initialDraft"]),
        b.unpack(prepared["childEvents"]), prior_raw, env, prepared["sourceManifestSHA256"],
        prepared["expectedSequence"], retained=retained_owner)
    if retained_owner:
        b.need(prepared_raw == b.encoded(rebuilt), "Retained PATCH preparation bytes must reconstruct exactly")
        support = env["controlSource"]["support"]
        physical_prepared_raw, _ = support.read_regular(ROOT / ("owner-" + phase) / "prepared.json")
        physical_request_raw, _ = support.read_regular(ROOT / ("owner-" + phase) / "request.json")
        b.need(physical_prepared_raw == prepared_raw
               and physical_request_raw == b.unpack(prepared["payload"]),
               "Retained PATCH preparation and request must match their original physical bytes")
    b.need(prepared == rebuilt, "Exact qualified owner operation preparation required")
    previous = _prior(prepared, env); folder = ROOT / ("owner-" + phase)
    before = _guard(campaign_raw, prepared, transport, env)
    live = _api(env, phase, prepared["documentID"], read=True)
    prior_draft = _json(b.unpack(prepared["initialDraft"]), env) if phase == "patch" else previous["patch"]["view"]
    if mode != "observe":
        b.need(live["view"] == prior_draft, "Actual live draft differs before owner operation")
        b.need(not any(os.path.lexists(folder / name) for name in ("prepared.json", "request.json", "attempt.json", "response.json")),
               "Owner phase already occupied; reconcile without retry")
        inspection = {"schema": SCHEMA + "-inspection", "phase": phase, "state": "inspected",
            "executionHost": prepared["executionHost"], "sourceManifestSHA256": prepared["sourceManifestSHA256"],
            "preparationSHA256": b.sha(prepared_raw), "payloadSHA256": prepared["payload"]["sha256"],
            "documentID": prepared["documentID"], "parentHead": before["parentHead"], "before": before,
            "liveDocument": live, "nativeAuthorityCreated": False}
        if mode == "inspect":
            return inspection
        supplied = b.parsed(inspection_raw)
        for key in ("schema", "phase", "state", "executionHost", "sourceManifestSHA256", "preparationSHA256",
                    "payloadSHA256", "documentID", "parentHead", "nativeAuthorityCreated"):
            b.need(supplied.get(key) == inspection[key], "Exact prior owner inspection required")
        _retained_custody_progress(supplied["before"]["credentialCurrent"], before["credentialCurrent"], env)
        b.need(supplied["before"]["eventPrefix"] == before["eventPrefix"]
               and supplied["liveDocument"]["view"] == live["view"],
               "Inspected draft, native prefix, process or custody changed")
        _private(ROOT); _private(folder)
        _exclusive(folder / "prepared.json", prepared_raw)
        _exclusive(folder / "request.json", b.unpack(prepared["payload"]))
        before = _guard(campaign_raw, prepared, transport, env)
        latest = _api(env, phase, prepared["documentID"], read=True)
        b.need(latest["view"] == prior_draft, "Actual draft changed before owner attempt")
        marker = {"schema": SCHEMA + "-attempt", "phase": phase, "state": "attempted",
                  "executionHost": prepared["executionHost"], "sourceManifestSHA256": prepared["sourceManifestSHA256"],
                  "preparationSHA256": b.sha(prepared_raw), "payloadSHA256": prepared["payload"]["sha256"],
                  "documentID": prepared["documentID"], "parentHead": before["parentHead"],
                  "inspectionSHA256": b.sha(inspection_raw), "before": before, "liveDocument": latest,
                  "automaticRetryAllowed": False, "nativeAuthorityCreated": False}
        _exclusive(folder / "attempt.json", b.encoded(marker))
        try:
            response = _api(env, phase, prepared["documentID"], b.unpack(prepared["payload"]))
            result = dict(marker, state="responded" if response["status"] == 200 else "response-uncertain",
                          response=response)
        except Exception as error:
            result = dict(marker, state="response-uncertain", errorType=type(error).__name__)
        _exclusive(folder / "response.json", b.encoded(result))
        return result
    marker_raw, _ = env["controlSource"]["support"].read_regular(folder / "attempt.json")
    response_path = folder / "response.json"
    response_raw = None
    response = {"state": "response-uncertain"}
    if os.path.lexists(response_path):
        response_raw, _ = env["controlSource"]["support"].read_regular(response_path)
        response = b.parsed(response_raw)
    marker = b.parsed(marker_raw)
    b.need(marker.get("preparationSHA256") == b.sha(prepared_raw)
           and marker.get("payloadSHA256") == prepared["payload"]["sha256"]
           and (response_raw is None or response.get("inspectionSHA256") == marker.get("inspectionSHA256")),
           "Actual exclusive attempt differs")
    if retained_owner:
        b.need(marker.get("sourceManifestSHA256") == prepared["sourceManifestSHA256"]
               and response.get("sourceManifestSHA256") == prepared["sourceManifestSHA256"]
               and response.get("executionHost") == prepared["executionHost"]
               and response.get("preparationSHA256") == b.sha(prepared_raw)
               and response.get("payloadSHA256") == prepared["payload"]["sha256"]
               and response.get("state") == "responded" and response.get("response", {}).get("status") == 200
               and _json(b.unpack(response["response"]["raw"]), env) == response["response"]["wrapper"]
               and response["response"]["wrapper"].get("data") == response["response"]["view"],
               "Retained PATCH can only be observed from its original successful response")
    after = _guard(campaign_raw, prepared, transport, env)
    _retained_custody_progress(marker["before"]["credentialCurrent"], after["credentialCurrent"], env)
    b.need(after["eventPrefix"] == marker["before"]["eventPrefix"]
           and after["watcher"]["before"]["nonce"] == marker["before"]["watcher"]["after"]["nonce"]
           and after["watcher"]["before"]["sequence"] >= marker["before"]["watcher"]["after"]["sequence"],
           "Actual post-operation prefix/watcher differs")
    live_after = _api(env, phase, prepared["documentID"], read=True)
    if phase == "preview":
        b.need(response.get("state") == "responded" and response["response"]["status"] == 200,
               "Uncertain preview cannot be inferred or repeated")
        view = response["response"]["view"]
        _preview(view, _context(campaign_raw, b.unpack(prepared["authoringPreparation"]),
            b.unpack(prepared["authoringObservation"]), b.unpack(prepared["initialDraft"]),
            b.unpack(prepared["childEvents"]), env, env["manifestSHA256"], prepared["expectedSequence"])["document"])
        b.need(live_after["view"] == prior_draft, "Preview unexpectedly changed draft")
    else:
        view = live_after["view"]
        if phase == "patch":
            if retained_patch:
                b.need(_json(b.unpack(response["response"]["raw"]), env) == response["response"]["wrapper"]
                       and response["response"]["wrapper"].get("data") == response["response"].get("view") == view,
                       "Retained PATCH readback differs from its exact original HTTP 200 response")
            ctx = _context(campaign_raw, b.unpack(prepared["authoringPreparation"]), b.unpack(prepared["authoringObservation"]),
                           b.unpack(prepared["initialDraft"]), b.unpack(prepared["childEvents"]), env,
                           env["manifestSHA256"], prepared["expectedSequence"])
            initial = ctx["initialDraft"]
            b.need(view.get("id") == initial["id"] and view.get("active") is False
                   and view.get("activeVersionId") is None and view.get("createdAt") == initial["createdAt"]
                   and view.get("versionCounter") == initial["versionCounter"] + 1
                   and view.get("versionId") != initial["versionId"]
                   and all(view.get(key) == value for key, value in ctx["document"].items() if key != "meta"),
                   "Actual owner patch is not one exact factory save")
            env["controlAddendum"].require_factory_document(view, ctx["document"], initial)
        else:
            ctx = _context(campaign_raw, b.unpack(prepared["authoringPreparation"]), b.unpack(prepared["authoringObservation"]),
                           b.unpack(prepared["initialDraft"]), b.unpack(prepared["childEvents"]), env,
                           env["manifestSHA256"], prepared["expectedSequence"])
            _published_readback(ctx["initialDraft"], prior_draft, view, _json(b.unpack(prepared["payload"]), env),
                                ctx["document"], env["controlPlanPhases"]._draft_chain,
                                env["controlAddendum"].require_factory_document)
        if response.get("state") == "responded":
            b.need(response["response"]["status"] == 200 and response["response"]["view"] == view,
                   "Actual returned and reread owner results differ")
    return {"schema": SCHEMA + "-observation", "phase": phase,
            "status": "OBSERVED" if response.get("state") == "responded" else "RECONCILED",
            "executionHost": prepared["executionHost"], "sourceManifestSHA256": env["manifestSHA256"],
            **({"producerSourceManifestSHA256": marker["sourceManifestSHA256"]} if retained_owner else {}),
            "documentID": prepared["documentID"], "parentHead": after["parentHead"],
            "preparationSHA256": b.sha(prepared_raw), "attemptSHA256": b.sha(marker_raw),
            "responseSHA256": b.sha(response_raw) if response_raw is not None else None,
            "draftSHA256": b.sha(b.encoded(prior_draft)), "view": view, "readback": live_after,
            "response": response, "after": after,
            "ownerRequestConfirmed": response.get("state") == "responded",
            "nativeAuthorityCreated": False}
