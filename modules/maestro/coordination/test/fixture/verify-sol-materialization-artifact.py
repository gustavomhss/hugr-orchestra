"""Verify the canonical mirrors of the separately approved Relay export."""

import hashlib
import json
import sys
from copy import deepcopy
from pathlib import Path


# Pins of the approved publication and compiled Sprint, independent of the case documents.
APPROVED = {
    "publishedVersion": "67785b4fa7a39da0f66d8e8ac237709aab55e9bdaafb007d436c002112056d9b",
    "compiledSprint": "059b18da01eafba3caec0d5d82606c0d9797aafbf8df0d773d277a086d32b402",
}


def verify_mirror(artifact, name):
    body = json.dumps(artifact[name], ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    digest = hashlib.sha256(body).hexdigest()
    if digest != APPROVED[name] or digest != artifact.get(f"{name}CanonicalJSONSHA256"):
        raise ValueError(f"Embedded {name} differs from the approved canonical SHA-256")
    return digest


def check_mutation(artifact, name, target, field, value):
    changed = deepcopy(artifact)
    target(changed)[field] = value
    try:
        verify_mirror(changed, name)
    except ValueError as error:
        if str(error) != f"Embedded {name} differs from the approved canonical SHA-256":
            raise
        return "REJECTED_AT_CANONICAL_SHA256"
    raise ValueError(f"A one-field mutation of embedded {name} was accepted")


def judge(artifact):
    return next(
        control
        for step in artifact["compiledSprint"]["work_packages"]
        for control in step["checklist"]
        if control["id"] == "diagnostic-regression-judge"
    )


if __name__ == "__main__":
    artifact = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    digests = {name: verify_mirror(artifact, name) for name in APPROVED}
    controls = {
        "publishedVersion": check_mutation(
            artifact, "publishedVersion", lambda value: value["publishedVersion"], "description", "changed description"
        ),
        "compiledSprint": check_mutation(artifact, "compiledSprint", judge, "blocking", False),
    }
    print(json.dumps({"result": "PASS", "canonicalSHA256": digests, "oneFieldMutationControls": controls}))
