#!/usr/bin/env python3
"""Explicitly initialize the new evaluation store and its narrow local policy."""
import hashlib
import json
import secrets
import subprocess
from datetime import datetime, timezone
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
OUT = BASE / "review121-evaluation"
ROOT = BASE / "runtime-review121-evaluation"
RUNTIME = BASE / "evaluation-runtime/installed"


def save(path, value):
    with path.open("xb") as stream:
        stream.write((json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode())


def main():
    raw = (OUT / "prepared.json").read_bytes()
    assert hashlib.sha256(raw).hexdigest() == "0f142e3c2bafdce7fd061b95565010c8944bbe9372466fa1401cd260c23dba85"
    prepared = json.loads(raw)
    assert prepared["candidate_id"] == "5fae0212a2db6acd4382a7459abbb61a89cb82f0ec7dede74c456c67ead3df04"
    c = prepared["candidate"]
    assert {p.name for p in (ROOT / ".atlas").iterdir()} == {"cas"}
    generation = secrets.token_hex(32)
    actor = "/root"
    policy = {"schema": "ownership-evaluation-policy/v1", "root": str(ROOT),
        "evaluationPlan": c["evaluation"]["evaluationPlan"], "obligationSet": c["evaluation"]["obligationSet"],
        "evaluationCandidate": prepared["candidate_id"], "generation": generation, "scope": c["scope"],
        "actor": actor, "operations": ["admit"], "consumer": None}
    ordinary_policy = {"t0Heuristic": {"keywords": []}, "authz": {"scopes": {c["scope"]: [actor]}}}
    argv = [str(RUNTIME / "bin/bun"), str(RUNTIME / "modules/atlas/scripts/genesis-evaluation.ts"),
        "init-store", str(ROOT), str(OUT / "prepared.json"), generation]
    save(OUT / "operator-setup-plan.json", {"schema": "genesis-evaluation-local-operator-setup/v1",
        "created_at_utc": datetime.now(timezone.utc).isoformat(), "argv": argv,
        "generation_method": "Independent random 256-bit value chosen after candidate; no future object in its preimage.",
        "evaluation_policy": policy, "scope_policy": ordinary_policy,
        "actor_and_later_ratifier": actor, "identity_limit": "Declared responsible local operator; not authenticated identity or OS isolation.",
        "authorization_scope": "Existing authorized isolated Genesis evaluation task; no production store or policy is touched.",
        "admission_requires_two_new_exact_decisions": True, "decisions_present": 0})
    proc = subprocess.run(argv, cwd=RUNTIME / "modules/atlas", capture_output=True, timeout=60)
    for name, data in [("init-store.stdout.json", proc.stdout), ("init-store.stderr", proc.stderr)]:
        with (OUT / name).open("xb") as stream:
            stream.write(data)
    save(OUT / "init-store-receipt.json", {"schema": "genesis-evaluation-init-operation/v1", "argv": argv,
        "exit_code": proc.returncode, "stdout_sha256": hashlib.sha256(proc.stdout).hexdigest(),
        "stderr_sha256": hashlib.sha256(proc.stderr).hexdigest(), "admissions": 0, "consumers": 0})
    assert proc.returncode == 0 and proc.stderr == b""
    marker_bytes = (ROOT / ".atlas/evaluation-store.json").read_bytes()
    marker = json.loads(marker_bytes)
    for field in ["root", "evaluationPlan", "obligationSet", "evaluationCandidate", "generation", "scope"]:
        assert marker[field] == policy[field], field
    assert marker["initialized_cas_only"] is True
    assert marker["original_root"] == str(BASE / "runtime-review121-r3")
    with (OUT / "evaluation-store.json").open("xb") as stream:
        stream.write(marker_bytes)
    save(ROOT / ".atlas/policy.json", ordinary_policy)
    save(ROOT / ".atlas/evaluation-policy.json", policy)
    save(OUT / "operator-policy.json", policy)
    save(OUT / "scope-policy.json", ordinary_policy)
    save(OUT / "operator-setup-result.json", {"schema": "genesis-evaluation-local-operator-setup-result/v1",
        "candidate_id": prepared["candidate_id"], "generation": generation, "evaluation": c["evaluation"],
        "store_initialized": True, "local_policy_created": True, "operations": ["admit"],
        "consumer": None, "admissions": 0, "admission_decisions": 0, "product_tests": "NOT_RUN"})
    print(json.dumps({"candidate_id": prepared["candidate_id"], "generation": generation, "store_initialized": True,
        "policy_operations": ["admit"], "admissions": 0}))


if __name__ == "__main__":
    main()
