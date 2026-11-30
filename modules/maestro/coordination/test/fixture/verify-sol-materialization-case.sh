#!/usr/bin/env bash
set -euo pipefail
umask 077

# Pass the operator's current manifest and the preceding case commit. Add the actual
# authoring copy, native database, plan and Session to qualify the paired positive.
if [[ $# != 2 && $# != 6 ]]; then
  printf '%s\n' 'Usage: verify-sol-materialization-case.sh MANIFEST PRECEDING_HEAD [AUTHORING_COPY NATIVE_DB PLAN_ID SESSION_ID]' >&2
  exit 2
fi
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == Linux && $(uname -s) == Linux ]]
for coordinate in "${GITHUB_RUN_ID:-}" "${GITHUB_RUN_ATTEMPT:-}" "${ORCHESTRA_REVIEW_CI_JOB_ID:-}"; do
  [[ $coordinate =~ ^[1-9][0-9]*$ ]]
done

preceding=$2
[[ $preceding =~ ^[a-f0-9]{40}$ ]]
script=$(realpath -- "${BASH_SOURCE[0]}")
verifier=${script%/*}/verify-sol-materialization.ts
runtime=$(git -C "${script%/*}" rev-parse --show-toplevel)
runtime_head=$(git -C "$runtime" rev-parse HEAD)
for file in "$script" "$verifier"; do
  [[ $(git hash-object --no-filters -- "$file") == "$(git -C "$runtime" rev-parse "$runtime_head:${file#"$runtime/"}")" ]]
done
script_sha256=$(sha256sum < "$script")
verifier_sha256=$(sha256sum < "$verifier")

scratch=$(mktemp -d)
trap 'rm -r -- "$scratch"' EXIT
manifest=$scratch/manifest.json
cp -- "$1" "$manifest"
worktree=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["worktree"])' "$manifest")
current=$(git -C "$worktree" rev-parse HEAD)
current_tree=$(git -C "$worktree" rev-parse 'HEAD^{tree}')
[[ $preceding != "$current" && $(git -C "$worktree" rev-parse "$preceding^{commit}") == "$preceding" ]]
git -C "$worktree" merge-base --is-ancestor "$preceding" "$current"
preceding_tree=$(git -C "$worktree" rev-parse "$preceding^{tree}")

python3 - "$manifest" "$scratch/stale.json" "$current" "$current_tree" "$preceding" "$preceding_tree" <<'PY'
import json, sys
from pathlib import Path

manifest, stale, current, current_tree, preceding, preceding_tree = sys.argv[1:]
data = json.loads(Path(manifest).read_text())
if (data["head"], data["tree"]) != (current, current_tree):
    raise SystemExit("Current manifest must match the canonical checkout HEAD and tree")
Path(stale).write_text(json.dumps({**data, "head": preceding, "tree": preceding_tree}))
PY

# Include both identifiers even in stale-only CI so a premature native DB open fails independently.
plan=${5:-evt_maestro_plan_revision_0000000000000000000000000000000000000000000000000000000000000000}
session=${6:-ses_missing_store}
run_verifier() (
  cd "$runtime/modules/maestro/coordination"
  bun run "$verifier" "$@"
)
export GIT_OPTIONAL_LOCKS=0
refusal='Checkout HEAD does not match the manifest'
status=0
ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE=0 ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE=0 ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE=0 \
  run_verifier "$scratch/stale.json" "$scratch/missing-authoring" "$scratch/missing-native.sqlite" \
  "$plan" "$session" > "$scratch/stale.stdout" 2> "$scratch/stale.stderr" || status=$?
if [[ $status != 1 || -s $scratch/stale.stdout ]] ||
   ! grep -Fq 'AssertionError' "$scratch/stale.stderr" || ! grep -Fq "$refusal" "$scratch/stale.stderr" ||
   compgen -G "$scratch/missing-*" > /dev/null; then
  printf '%s\n' 'The stale manifest did not fail at HEAD validation with both stores untouched' >&2
  exit 1
fi

if [[ $# == 6 ]]; then
  [[ -n $5 && -n $6 ]]
  authoring=$(realpath -e -- "$3")
  native_db=$(realpath -e -- "$4")
  [[ -d $authoring && -f $native_db ]]
  ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE=1 ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE=1 ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE=1 \
    run_verifier "$manifest" "$authoring" "$native_db" "$plan" "$session" > "$scratch/current.json"
fi
python3 - "$#" "$scratch/current.json" "$plan" "$session" "$current" "$current_tree" "$preceding" "$preceding_tree" \
  "$runtime_head" "${script_sha256%% *}" "${verifier_sha256%% *}" "$refusal" <<'PY'
import json, os, sys
from pathlib import Path

mode, positive, plan, session, current, current_tree, preceding, preceding_tree, runtime, driver, verifier, refusal = sys.argv[1:]
result = {"result": "STALE_MANIFEST_REJECTED"}
if mode == "6":
    result = json.loads(Path(positive).read_text())
    if (result.get("result"), result.get("nativePlanCompared"), result.get("nativeSessionCompared")) != ("PASS", plan, session):
        raise SystemExit("The exact current manifest must pass with the actual plan and expected Session")
    def control_result(name):
        control = result.get(name)
        return control.get("result") if isinstance(control, dict) else None

    if (
        result.get("negativeControls") != [
            "judge-lost-blocking", "judge-lost-diff", "judge-context-changed", "terminal-command-swapped"
        ]
        or control_result("nativeSessionLookupControl") != "REJECTED_AT_SESSION_SCOPED_LOOKUP"
        or control_result("syntheticNativeBindingControl") != "REJECTED_AT_NATIVE_BINDING_COMPARISON"
    ):
        raise SystemExit("The current manifest receipt is missing required negative-control results")
result["staleManifestRefusedBeforeStoreAccess"] = True
result["manifestControl"] = {
    "current": {"head": current, "tree": current_tree},
    "preceding": {"head": preceding, "tree": preceding_tree},
    "staleExitCode": 1,
    "staleRefusal": refusal,
    "missingStoresUncreated": ["authoring", "native"],
    "runtimeHead": runtime,
    "driverSHA256": driver,
    "verifierSHA256": verifier,
    "actions": {"run": os.environ["GITHUB_RUN_ID"], "job": os.environ["ORCHESTRA_REVIEW_CI_JOB_ID"],
                "attempt": os.environ["GITHUB_RUN_ATTEMPT"]},
}
print(json.dumps(result))
PY
