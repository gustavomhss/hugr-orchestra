"""Explicit TailR15 composition over unchanged TailR3 and separately qualified current authority."""
import ast
import hashlib
from pathlib import Path
import sys
import types

TAIL_MANIFEST_SHA256 = "6396c53180cb95ba0a26b377f8730894525af8efaaddd5f20d24222769811911"
TAIL_ENTRY_SHA256 = "15a55b5efbcf0be6a803c280c1905096b7ecb76690211ad04fbecb43f2f978c5"
PINS = {
    "tail_source_r13.py": "5463939d75f6358aa53e00f423840531a8c2f01b6ae103d21b50b14261665502",
    "tail_prepare_r13.py": "94d9cbc31e9562caf145f98aad83bb7d70919651cdc6e6480218d690bdf1d03f",
    "tail_runtime_r13.py": "d04112432ef93f6b389c2678ef403668001cda19a9ed597ccb68f383c8c5e6c3",
}
CURRENT_SOURCE_DIRECTORY = "/home/runner/work/_temp/sol-native-recovery/operator/native-c2-handoff-r15/native-inputs"
REPORT_ADAPTER = '''
def r13_report_readback(state):
    observed = v11_postflight()
    return _r15_tail_report(state, observed, payload["r15Authority"])
'''

def need(value, message):
    if not value:
        raise ValueError("TailR15 composition: " + message)

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def replace(text, old, new, label):
    need(text.count(old) == 1, "unique source anchor differs: " + label)
    return text.replace(old, new)

def assignment(text, name, replacement):
    nodes = [node for node in ast.parse(text).body if isinstance(node, ast.Assign)
             and any(isinstance(target, ast.Name) and target.id == name for target in node.targets)]
    need(len(nodes) == 1, "exact source assignment required: " + name)
    node = nodes[0]
    lines = text.splitlines(keepends=True)
    return "".join(lines[:node.lineno - 1]) + replacement + "\n" + "".join(lines[node.end_lineno:])

def isolated(name, text, namespace):
    module = types.ModuleType(name)
    module.__dict__.update(namespace)
    module.__file__ = "<" + name + ">"
    exec(compile(text, module.__file__, "exec"), module.__dict__)
    module.composedSourceSHA256 = sha(text.encode())
    module.composedSource = text
    return module


TAIL_PHASES = ("c-attest", "c-supplement", "c-gates", "c-official", "c-official-readback", "c-publish",
               "code-admit", "code-observe", "continuation-admit", "continuation-observe")

def post_task_guard(handoff, authority_module, qualified_member, *, host_mode="actions-linux",
                    mac_host=None, mac_binding=None):
    """Explicit new function scope; the current Handoff module itself is never changed."""
    need(host_mode in ("actions-linux", "mac-local"), "explicit qualified post-Task host mode required")
    need((host_mode == "actions-linux" and mac_host is None and mac_binding is None)
         or (host_mode == "mac-local" and callable(getattr(mac_host, "observe", None))
             and type(mac_binding) is dict), "Mac mode requires the actual qualified host binding")
    original = authority_module.definition(qualified_member.decode(), "guard")
    changes = (
        ("    need((sys.platform == 'darwin' and mac) or (sys.platform.startswith('linux') and not mac),\n"
         "         'Actual qualified Mac host or Actions Linux required')\n",
         "    need(post_task is True, 'Tail may use only the protected post-Task boundary')\n"
         "    need((_r15_host_mode == 'actions-linux' and sys.platform.startswith('linux') and not mac) or\n"
         "         (_r15_host_mode == 'mac-local' and sys.platform == 'darwin' and mac),\n"
         "         'Actual qualified post-Task host required')\n"),
        ("    need(phase in PHASES, 'Explicit Handoff operation phase required')\n",
         "    need(phase in _r15_tail_phases, 'Explicit Tail operation phase required')\n"),
        ("    require_valid = not readback_only and not post_task and phase in ('presentation-inspect', 'presentation-apply', 'owner-inspect',\n"
         "                              'owner-apply', 'fallback-inspect', 'fallback-apply')\n",
         "    require_valid = not readback_only and phase in ('code-admit', 'continuation-admit')\n"),
    )
    composed = original
    for old, new in changes:
        composed = replace(composed, old, new, "post-Task guard boundary")
    restored = composed
    for old, new in reversed(changes):
        restored = replace(restored, new, old, "post-Task guard reverse boundary")
    need(restored == original, "current guard changed outside the explicit Tail policy")
    namespace = {**vars(authority_module), "_r15_tail_phases": TAIL_PHASES, "_r15_host_mode": host_mode}
    exec(compile(composed, "<current-tail-r15-guard>", "exec"), namespace)
    function = namespace["guard"]
    facade = types.SimpleNamespace(**vars(handoff["guard"]))
    def guard(context, cold, modules, files, payload=None, **policy):
        need(policy.get("post_task") is True, "no pre-Task clean-case claim in Tail")
        need((host_mode == "actions-linux" and sys.platform.startswith("linux"))
             or (host_mode == "mac-local" and sys.platform == "darwin"),
             "actual qualified Tail host required")
        accepted_case = payload.get("r15AcceptedCase") if isinstance(payload, dict) else None
        before = mac_host.observe(mac_binding, idle=policy.get("require_idle", False),
                                  accepted_case=accepted_case) if host_mode == "mac-local" else None
        result = function(context, modules, files, payload, handoff["env"], handoff["manifestSHA256"], **policy)
        if host_mode == "mac-local":
            after = mac_host.observe(mac_binding, idle=policy.get("require_idle", False),
                                     accepted_case=accepted_case)
            need(before["executionHost"] == after["executionHost"] == mac_binding["executionHost"]
                 and before.get("acceptedCase") == after.get("acceptedCase") == accepted_case
                 and before["parentHead"] <= after["parentHead"], "Mac host, same-Task case or native history changed during guard")
        return result
    facade.guard = guard
    proof = {"schema": "sol-native-tail-guard-composition-r15",
             "qualifiedMemberSHA256": sha(qualified_member),
             "originalFunctionSHA256": sha(original.encode()), "composedFunctionSHA256": sha(composed.encode()),
             "exactAnchors": 3, "postTaskOnly": True,
             "hostMode": host_mode,
             "validCredentialAdmissionPhases": ["code-admit", "continuation-admit"],
             "historicalGuardModified": False}
    return facade, proof

def compose(tail_files, tail_directory, handoff, handoff_manifest, handoff_operator, c2, c2_package, getter,
            *, owner_reference=None, owner_resolver=None, control=None, profile_root=None):
    current_source = CURRENT_SOURCE_DIRECTORY
    if profile_root is not None:
        suffix = Path(CURRENT_SOURCE_DIRECTORY).relative_to("/home/runner/work/_temp/sol-native-recovery")
        current_source = str(Path(profile_root) / suffix)
    need(handoff["currentSourceDirectory"] == current_source, "current source directory differs")
    for path, digest in PINS.items():
        need(sha(tail_files[path]) == digest, "historical module bytes differ: " + path)
    source_text = tail_files["tail_source_r13.py"].decode()
    source_text = assignment(source_text, "HANDOFF_MANIFEST", "HANDOFF_MANIFEST = _r14_handoff_manifest")
    source_text = assignment(source_text, "HANDOFF_OPERATOR", "HANDOFF_OPERATOR = _r14_handoff_operator")
    source_text = replace(source_text,
        "    program = module.remote_held_preflight(held, require_no_code_review=no_code)\n",
        "    program = module.remote_held_preflight(held, require_no_code_review=no_code)\n"
        "    program = source.replace_once(program, module._remote_constants(),\n"
        "        source.held_remote_constants(handoff['modules']), 'R15 current held constants')\n",
        "held preflight constants")
    source_text = replace(source_text,
        "    return module._remote_constants() + handoff['source'].adapted_held_remote(\n",
        "    return handoff['source'].held_remote_constants(handoff['modules']) + handoff['source'].adapted_held_remote(\n",
        "settled continuation held definitions")
    source_text = replace(source_text,
        "    return raw.replace(anchor, 'r13_report_readback(state)', 1)\n",
        "    result = raw.replace(anchor, 'r13_report_readback(state)', 1)\n"
        "    if name == 'admit-code-review-v11.py' and literal == 'REMOTE_GUARDS':\n"
        "        result = handoff['source'].replace_once(result, \"pointer_path = operator/'active-review.json'\",\n"
        "            \"pointer_path = pathlib.Path(payload['r15ActiveReviewPath'])\", 'R15 current code pointer')\n"
        "    return result\n", "code report and current pointer")
    source_text = replace(source_text,
        "            + files['qualified/candidate_c_remote.py'].decode())\n",
        "            + _r14_c2.compose_candidate(files['qualified/candidate_c_remote.py'].decode(), sha))\n",
        "two C2 gates and candidate probe")
    source = isolated("tail_source_r15_composed", source_text,
        {"_r14_handoff_manifest": handoff_manifest, "_r14_handoff_operator": handoff_operator, "_r14_c2": c2,
         "sha": sha})
    modules = source.load_qualified(tail_files, tail_directory, handoff)

    prep_text = tail_files["tail_prepare_r13.py"].decode()
    prep_text = replace(prep_text, "import tail_source_r13 as source\n", "", "isolated source dependency")
    prep_text = replace(prep_text, "PHASES = ('c-attest', 'c-gates',", "PHASES = ('c-attest', 'c-supplement', 'c-gates',",
                        "explicit supplemental phase")
    prep_text = replace(prep_text, "schema='sol-v11-tail-r13-provenance'", "schema='sol-native-tail-provenance-r15'",
                        "current Tail provenance schema")
    prep_text = replace(prep_text, "                 firstDispatchSHA256=sha(dispatch_raw), heldObservationSHA256=sha(held_raw))",
        "                 firstDispatchSHA256=sha(dispatch_raw), heldObservationSHA256=sha(held_raw),\n"
        "                 historicalTailManifestSHA256=_r14_historical_manifest,\n"
        "                 c2SourceManifestSHA256=_r14_c2.C2_MANIFEST_SHA256,\n"
        "                 c2QualificationSHA256=_r14_c2.C2_QUALIFICATION_SHA256,\n"
        "                 c4Disposition='OPEN/P2; no disposition created by this adapter')", "current C2 provenance")
    prep_text = replace(prep_text, "    hm['v11_post_support'].checked_held_dispatch(held, state, dispatch)",
                        "    hs.checked_held_dispatch(held, state, dispatch)", "current held Task/card boundary")
    prep_text = replace(prep_text, "required = {'ownerPreparation', 'firstDispatch', 'heldObservation'}",
                        "required = {'ownerPreparation', 'firstDispatch', 'heldObservation', 'c2Qualification'}\n"
                        "    if 'getterQualification' in links:\n        required.add('getterQualification')\n"
                        "    if 'controlQualification' in links:\n        required.add('controlQualification')",
                        "exact source qualification links")
    prep_text = replace(prep_text,
        "    owner, dispatch, held, state = original_chain(owner_raw, dispatch_raw, held_raw, context, handoff)\n",
        "    owner, dispatch, held, state = original_chain(owner_raw, dispatch_raw, held_raw, context, handoff)\n"
        "    handoff['checkOwnerPreparationReference'](dispatch, owner_raw)\n"
        "    handoff['checkOwnerPreparationReference'](held, owner_raw)\n"
        "    c2_proof = _r14_c2.qualified(_r14_c2_package['context'], _r14_c2_package['support'],\n"
        "        _r14_c2_package['gate'], raw_values['c2Qualification'])\n"
        "    getter_raw = raw_values.get('getterQualification')\n"
        "    getter_proof = _getter['adapter'].qualified(state, getter_raw, _getter['context'], _getter['entry'])\n"
        "    control_raw = raw_values.get('controlQualification')\n"
        "    control_proof = _getter['adapter'].qualified_control(state, control_raw, _control, handoff, getter_proof)\n"
        "    if control_proof is not None:\n"
        "        need(control_proof['nativeProof']['executionHost'] == context['mapping']['executionHost'],\n"
        "             'Control addendum must bind this actual execution host')\n"
        "    bound_c2, bound_getter, bound_control = _r14_c2_package, _getter, _control\n"
        "    if control_proof is not None:\n"
        "        bound_c2, bound_getter, bound_control = _getter['adapter'].bind_control_contexts(\n"
        "            _control, _getter, _r14_c2_package, control_proof)\n"
        "    if kind != 'candidate':\n"
        "        wrapper = json.loads(raw_values['publicationResult'])\n"
        "        _owner_reference.check_operation(links['ownerPreparation'], wrapper)\n"
        "        if kind == 'continuation':\n"
        "            _owner_reference.check_operation(links['ownerPreparation'], json.loads(raw_values['codeObservationResult']))\n"
        "        publication = wrapper['observation']['result']\n"
        "        original = wrapper['r14C2Publication']\n"
        "        _r14_c2.check_publication(original, publication, held_raw, raw_values['c2Qualification'],\n"
        "            bound_c2['support'], bound_c2['gate'])\n"
        "        need(('getterAddendumPublication' in wrapper) == (getter_proof is not None),\n"
        "             'Getter publication evidence must match the accepted work card')\n"
        "        if getter_proof is not None:\n"
        "            _getter['adapter'].check_publication(wrapper['getterAddendumPublication'], publication, held_raw,\n"
        "                getter_raw, original, bound_getter['context'], bound_getter['entry'], _r14_c2)\n"
        "        need(('controlAddendumPublication' in wrapper) == (control_proof is not None),\n"
        "             'Control publication evidence must match accepted addendum')\n"
        "        if control_proof is not None:\n"
        "            _getter['adapter'].check_control_publication(wrapper['controlAddendumPublication'], publication, held_raw,\n"
        "                control_raw, original, wrapper['getterAddendumPublication'], getter_raw, bound_control, _r14_c2)\n",
        "replay original and additive C2 gates before code or continuation preparation")
    prep_text = replace(prep_text, "'executionHost': host, 'state': state, 'r13Provenance': proof,",
        "'executionHost': host, 'state': state, 'r13Provenance': proof,\n"
        "             'r14C2SourceQualification': c2_proof, 'getterSourceQualification': getter_proof,\n"
        "             **({'controlSourceQualification': control_proof} if control_proof is not None else {}),\n"
        "             'r15Authority': owner['r15Authority'],",
        "retained current authority and source qualification")
    prep_text = replace(prep_text, "'nativeSourceDirectory': ROOT + '/operator/native-inputs-v11',",
        "'nativeSourceDirectory': _r14_current_source_directory,", "actual current source attribution")
    # New prepared/operation wrappers remain distinct from the historical r13 wrappers.
    for old, new in (("sol-v11-tail-prepared-r13", "sol-native-tail-prepared-r15"),
                     ("sol-v11-tail-r13-operation-result", "sol-native-tail-operation-result-r15"),
                     ("sol-v11-tail-r13-operation", "sol-native-tail-operation-r15")):
        need(old in prep_text, "wrapper schema anchor absent")
        prep_text = prep_text.replace(old, new)
    prep_text = replace(prep_text, "expected_head > 7574", "expected_head > _r15_resume_boundary",
                        "restored current baseline")
    prep_text = replace(prep_text, "    item = value[name]\n",
        "    item = value[name]\n"
        "    if name == 'ownerPreparation' and _owner_reference.is_reference(item):\n"
        "        need(callable(_owner_resolver), 'Exact external owner preparation resolver required')\n"
        "        return _owner_resolver(item)\n",
        "bound owner preparation reference")
    prep_text = replace(prep_text,
        "    value = {'schema': 'sol-native-tail-prepared-r15', 'kind': kind, 'links': dict(links),",
        "    compact_owner = _owner_reference.is_reference(links['ownerPreparation'])\n"
        "    schema = _owner_reference.COMPACT_SCHEMA if compact_owner else _owner_reference.INLINE_SCHEMA\n"
        "    value = {'schema': schema, 'kind': kind, 'links': dict(links),",
        "select compact or original prepared representation")
    prep_text = replace(prep_text, "             'r15Authority': owner['r15Authority'],",
        "             **({} if compact_owner else {'r15Authority': owner['r15Authority']}),",
        "derive authority solely from the referenced owner preparation")
    prep_text = replace(prep_text,
        "    need(prepared.get('schema') == 'sol-native-tail-prepared-r15', 'Tail preparation schema differs')",
        "    _owner_reference.compact(prepared)",
        "retain typed compact and legacy inline validation")
    prep_text = prep_text.replace("r13Provenance", "r15Provenance")
    prep = isolated("tail_prepare_r15_composed", prep_text,
        {"source": source, "_r14_c2": c2, "_r14_c2_package": c2_package, "_getter": getter, "_control": control,
         "_r14_historical_manifest": TAIL_MANIFEST_SHA256,
         "_r14_current_source_directory": current_source,
         "_owner_reference": owner_reference, "_owner_resolver": owner_resolver,
         "_r15_resume_boundary": handoff["env"]["common"].BASELINE})

    runtime_text = tail_files["tail_runtime_r13.py"].decode()
    runtime_text = replace(runtime_text, "import tail_prepare_r13 as prep\n", "", "isolated preparation dependency")
    runtime_text = replace(runtime_text, "import tail_source_r13 as source\n", "", "isolated source dependency")
    runtime_text = replace(runtime_text,
        "        \"return _r13_run_guard(True, True, False, payload['expectedSequence'])\",\n"
        "        \"return _r13_run_guard(True, payload['tailIdleRequired'], False, payload.get('expectedSequence'))\",\n",
        "        \"return _r13_run_guard(True, True, False, payload['expectedSequence'], accepted_case)\",\n"
        "        \"return _r13_run_guard(True, payload['tailIdleRequired'], False, payload.get('expectedSequence'), accepted_case)\",\n",
        "preserve current Handoff accepted-case binding in Tail observation guard")
    runtime_text = assignment(runtime_text, "REPORT_ADAPTER", "REPORT_ADAPTER = _r14_report_adapter")
    runtime_text = replace(runtime_text,
        "    payload.update(handoff['runtime'].host_payload(state, host))\n",
        "    payload.update(handoff['runtime'].host_payload(state, host))\n"
        "    payload['r15ActiveReviewPath'] = handoff['activeReviewPath']\n"
        "    payload['r15OperationPhase'] = phase\n",
        "actual active-review pointer")
    runtime_text = replace(runtime_text,
        "    program, payload, proof = build(packet, context, handoff, modules, files, manifest_sha, operator_sha)\n",
        "    program, payload, proof = build(packet, context, handoff, modules, files, manifest_sha, operator_sha)\n"
        "    _, prepared = prep.unpack(packet, 'preparation')\n",
        "retained candidate qualification input")
    runtime_text = replace(runtime_text,
        "                   '_r13_guard': handoff['guard']}\n",
        "                   '_r13_guard': handoff['guard'], '_r15_tail_report': handoff['report_readback']}\n"
        "    if is_candidate:\n"
        "        qualification_raw, _ = prep.unpack(prepared['links'], 'c2Qualification')\n"
        "        control_proof = prepared.get('controlSourceQualification')\n"
        "        bound_c2, bound_getter, bound_control = _r14_c2_package, _getter, _control\n"
        "        if control_proof is not None:\n"
        "            bound_c2, bound_getter, bound_control = _getter['adapter'].bind_control_contexts(\n"
        "                _control, _getter, _r14_c2_package, control_proof)\n"
        "        environment['_r14_c2_runtime'] = _r14_c2.CandidateC2(bound_c2['context'],\n"
        "            bound_c2['support'], bound_c2['gate'], qualification_raw,\n"
        "            lambda: verify_custody_parent(handoff['io'].regular))\n"
        "        getter_proof = prepared['getterSourceQualification']\n"
        "        if getter_proof is not None:\n"
        "            getter_raw, _ = prep.unpack(prepared['links'], 'getterQualification')\n"
        "            environment['_r14_c2_runtime'] = _getter['adapter'].CandidateC2WithGetter(\n"
        "                environment['_r14_c2_runtime'], bound_getter, getter_raw, getter_proof, _r14_c2)\n"
        "        control_proof = prepared.get('controlSourceQualification')\n"
        "        if control_proof is not None:\n"
        "            control_raw, _ = prep.unpack(prepared['links'], 'controlQualification')\n"
        "            environment['_r14_c2_runtime'] = _getter['adapter'].CandidateC2WithControl(\n"
        "                environment['_r14_c2_runtime'], bound_control, control_raw, control_proof, _r14_c2)\n",
        "qualified candidate runtime and both custody gates")
    runtime_text = replace(runtime_text,
        "    if custody is not None:\n        result['custody'] = custody\n",
        "    if custody is not None:\n        result['custody'] = custody\n"
        "    if _owner_reference.compact(prepared):\n"
        "        result['ownerPreparationReference'] = prepared['links']['ownerPreparation']\n"
        "    if interactive:\n"
        "        supplement = environment['_r14_c2_runtime']\n"
        "        result['r14C2Publication'] = supplement.published(environment, observation['result'])\n"
        "        if prepared['getterSourceQualification'] is not None:\n"
        "            result['getterAddendumPublication'] = supplement.getter_publication(\n"
        "                environment, observation['result'], result['r14C2Publication'])\n"
        "        if prepared.get('controlSourceQualification') is not None:\n"
        "            result['controlAddendumPublication'] = supplement.control_publication(\n"
        "                environment, observation['result'], result['r14C2Publication'], result['getterAddendumPublication'])\n"
        "    if packet['phase'] == 'c-supplement':\n"
        "        probe = observation['result']\n"
        "        if probe.get('outcome') != 'PASS':\n"
        "            result.update(operatorAccepted=False, rejection='Actual C2 candidate supplement did not pass')\n"
        "        elif prepared['getterSourceQualification'] is not None and probe.get('getterAddendum', {}).get('outcome') != 'PASS':\n"
        "            result.update(operatorAccepted=False, rejection='Actual getter candidate addendum did not pass')\n"
        "        elif prepared.get('controlSourceQualification') is not None and probe.get('controlAddendum', {}).get('outcome') != 'PASS':\n"
        "            result.update(operatorAccepted=False, rejection='Actual coercion candidate addendum did not pass')\n",
        "C2 proof retention and fail-closed supplemental result")
    runtime_text = runtime_text.replace("sol-v11-tail-r13-operation-result", "sol-native-tail-operation-result-r15")
    runtime_text = runtime_text.replace("sol-v11-tail-r13-operation", "sol-native-tail-operation-r15")
    runtime_text = runtime_text.replace("r13Provenance", "r15Provenance")
    runtime = isolated("tail_runtime_r15_composed", runtime_text,
        {"prep": prep, "source": source, "_r14_c2": c2, "_r14_c2_package": c2_package, "_getter": getter, "_control": control,
         "_owner_reference": owner_reference, "_r14_report_adapter": REPORT_ADAPTER})
    return {"source": source, "prep": prep, "runtime": runtime, "modules": modules,
            "composition": {name: {"originalSHA256": PINS[path], "composedSHA256": module.composedSourceSHA256}
                for name, path, module in (("source", "tail_source_r13.py", source),
                                          ("preparation", "tail_prepare_r13.py", prep),
                                          ("runtime", "tail_runtime_r13.py", runtime))}}
