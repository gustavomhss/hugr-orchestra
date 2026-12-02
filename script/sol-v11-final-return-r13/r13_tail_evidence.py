"""Offline source and exact-output binding for the separately qualified r13 tail."""
def check(support, authority, links, evidence, observation, completion, host, pins,
          tail_policy, tail_operator, handoff_policy, handoff_operator):
    V = support.base
    proof = evidence.json(links["r13"]["tailProvenance"])
    authority.provenance(V, proof, host, pins, tail_policy["manifest"], tail_operator,
                         executed=True, schema="sol-v11-tail-r13-provenance")
    expected = {
        "completionObservationSHA256": evidence.hash(links["completion"]),
        "completionRecordSHA256": evidence.hash(links["completionRecord"]),
        "firstDispatchSHA256": evidence.hash(links["v11"]["firstDispatch"]),
        "heldObservationSHA256": evidence.hash(links["r13"]["heldObservation"]),
    }
    V.need(all(proof.get(key) == value for key, value in expected.items()),
           "Tail sidecar does not bind the exact observed completion/first Task/H3 bytes")
    V.need("r13Provenance" not in completion and "r13Provenance" not in observation,
           "Tail provenance belongs in its retained sidecar, outside the unchanged completion payload")
    V.need(proof.get("handoffManifestSHA256") == handoff_policy["manifest"]
           and proof.get("handoffOperatorSourceSHA256") == handoff_operator,
           "Tail sidecar used another qualified r13 handoff")
    refs = links["r13"]["sourceQualifications"]["tail"]
    manifest = evidence.json(refs["manifest"])
    rows = manifest["files"]
    members = {row.get("path", row.get("file")): row["sha256"] for row in rows}
    dependencies = proof.get("qualifiedDependencies")
    V.need(isinstance(dependencies, dict) and dependencies
           and all(members.get(path) == digest for path, digest in dependencies.items()),
           "Tail qualified dependency attribution differs from its actual source manifest")
    for name, digest in (("task_continuation_v11.py", V.CONTINUATION_SOURCE_SHA),
                         ("observe-task-continuation-v11.py", V.COMPLETION_OBSERVER_SHA)):
        found = [path for path, pin in dependencies.items() if path.split("/")[-1] == name and pin == digest]
        V.need(len(found) == 1, "Retain the exact separately qualified completion source: " + name)
    return {"sourceManifestSHA256": tail_policy["manifest"], "operatorSourceSHA256": tail_operator,
            "operationSourceSHA256": proof["operationSourceSHA256"], **expected,
            "completionProjectionChanged": False, "nativeAuthorityCreated": False}
