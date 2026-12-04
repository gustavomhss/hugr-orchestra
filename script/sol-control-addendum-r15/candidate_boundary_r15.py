"""Derive an isolated H3 boundary for an independently checked control publication."""
import ast
import hashlib
import json
import re
import types

ORIGINAL_SHA256 = "f7356c1ba218a386f908f508dffd4128da77fb7ac5ee0bd040229aa06bf0335c"
OLD_DOCUMENT = "894f3fb3-d039-4286-95b0-bc612a133ea1"


def bind_candidate_boundary(originalGate, originalSourceBytes, checkedControlProof):
    def need(value, reason):
        if not value:
            raise ValueError("Control candidate boundary: " + reason)
    need(type(originalSourceBytes) is bytes and hashlib.sha256(originalSourceBytes).hexdigest() == ORIGINAL_SHA256,
         "exact original C2 boundary source required")
    # Freeze the checked JSON values; later caller mutations cannot retarget the boundary.
    proof = json.loads(json.dumps(checkedControlProof, ensure_ascii=False, allow_nan=False, sort_keys=True))
    publication = proof.get("publication", {})
    document = publication.get("documentID")
    host, project = proof.get("executionHost"), publication.get("projectID")
    plan, context, context_hash = (proof.get(key) for key in ("planRevisionID", "contextRecordID", "contextHash"))
    need(type(document) is str and re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", document)
         and document != OLD_DOCUMENT and proof.get("documentID") == document
         and type(plan) is str and plan and type(context) is str and context
         and type(context_hash) is str and re.fullmatch(r"[0-9a-f]{64}", context_hash)
         and type(proof.get("proofSHA256")) is str and re.fullmatch(r"[0-9a-f]{64}", proof["proofSHA256"])
         and type(publication.get("activeVersionID")) is str and publication["activeVersionID"]
         and type(project) is str and project and type(host) is dict
         and set(host) == {"runID", "jobID", "attempt", "workflowSource", "branch"}
         and all(type(host.get(key)) is int and host[key] > 0 for key in ("runID", "jobID", "attempt"))
         and type(host.get("workflowSource")) is str and re.fullmatch(r"[0-9a-f]{40}", host["workflowSource"])
         and type(host.get("branch")) is str and host["branch"],
         "checked actual new publication and Plan/CURRENT required")
    text = originalSourceBytes.decode("utf-8")
    nodes = [node for node in ast.parse(text).body if isinstance(node, ast.FunctionDef) and node.name == "native_boundary"]
    need(len(nodes) == 1, "unique original H3 boundary required")
    original = ast.get_source_segment(text, nodes[0])
    old = '"documentID": "' + OLD_DOCUMENT + '"'
    new = '"documentID": _control_document_id'
    anchor = 'def native_boundary(held, attestation, original_held_sha):\n'
    guard = (anchor + '    need(held.get("planRevisionID") == _control_plan_id and '
             'held.get("contextRecordID") == _control_context_id and '
             'held.get("contextHash") == _control_context_hash and '
             'held.get("projectID") == _control_project_id and '
             'held.get("executionHost") == _control_host and '
             'held.get("r15CurrentGuard", {}).get("executionHost") == _control_host and '
             'held.get("r15CurrentGuard", {}).get("runtime", {}).get("executionHost") == _control_host and '
             'all(held.get("host", {}).get(k) == _control_host[k] for k in ("runID", "jobID", "attempt")), '
             '"checked new control Plan/CURRENT/host differs")\n')
    need(original.count(old) == original.count(anchor) == 1 and new not in original,
         "unique original document and function anchors required")
    adapted = original.replace(old, new, 1).replace(anchor, guard, 1)
    need(adapted.replace(guard, anchor, 1).replace(new, old, 1) == original,
         "boundary changed beyond control publication and Plan/CURRENT bindings")
    namespace = dict(vars(originalGate))
    # Compare against the original full module compilation. Python may optimize
    # a function differently when compiled as an isolated source fragment.
    module_code = compile(originalSourceBytes, "<qualified-original-h3-module>", "exec", dont_inherit=True)
    functions = [value for value in module_code.co_consts
                 if isinstance(value, types.CodeType) and value.co_name == "native_boundary"]
    need(len(functions) == 1, "unique compiled original H3 boundary required")
    actual, qualified = originalGate.native_boundary.__code__, functions[0]
    def executable_shape(code):
        constants = tuple(executable_shape(value) if isinstance(value, types.CodeType) else value for value in code.co_consts)
        return code.co_code, code.co_names, code.co_varnames, constants
    need(executable_shape(actual) == executable_shape(qualified), "executing H3 boundary differs from original source")
    original_functions = {name: value for name, value in namespace.items()
                          if isinstance(value, types.FunctionType) and value.__globals__ is vars(originalGate)}
    for name, function in original_functions.items():
        rebound = types.FunctionType(function.__code__, namespace, function.__name__, function.__defaults__, function.__closure__)
        rebound.__kwdefaults__ = function.__kwdefaults__
        namespace[name] = rebound
    namespace.update(_control_document_id=document, _control_plan_id=plan, _control_context_id=context,
                     _control_context_hash=context_hash, _control_project_id=project, _control_host=host)
    exec(compile(adapted, "<qualified-control-h3-boundary>", "exec", dont_inherit=True), namespace)
    result = types.SimpleNamespace(**namespace)
    provenance = {"schema": "sol-control-candidate-boundary-adapter-r15", "originalSourceSHA256": ORIGINAL_SHA256,
                  "originalBoundarySHA256": hashlib.sha256(original.encode()).hexdigest(),
                  "adaptedBoundarySHA256": hashlib.sha256(adapted.encode()).hexdigest(),
                  "controlProofSHA256": proof["proofSHA256"], "publication": publication,
                  "planRevisionID": plan, "contextRecordID": context, "contextHash": context_hash, "executionHost": host}
    return result, provenance
