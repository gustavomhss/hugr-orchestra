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
catalog_sequence=${ORCHESTRA_SOL_CATALOG_AFTER_SEQ:-}
catalog_call=${ORCHESTRA_SOL_CATALOG_CALL_EVENT:-}
if [[ $# == 6 && ( ! $catalog_sequence =~ ^[1-9][0-9]*$ || ! $catalog_call =~ ^evt_[a-zA-Z0-9_]+$ ) ]]; then
  printf '%s\n' 'The paired verifier requires the retained native catalog call event and pre-admission sequence' >&2
  exit 1
fi

preceding=$2
[[ $preceding =~ ^[a-f0-9]{40}$ ]]
script=$(realpath -- "${BASH_SOURCE[0]}")
verifier=${script%/*}/verify-sol-materialization.ts
catalog=${script%/*}/verify-sol-workflow-catalog.ts
handoff_verifier=${script%/*}/verify-sol-materialization-artifact.py
runtime=$(git -C "${script%/*}" rev-parse --show-toplevel)
runtime_head=$(git -C "$runtime" rev-parse HEAD)
for file in "$script" "$verifier" "$catalog" "$handoff_verifier"; do
  [[ $(git hash-object --no-filters -- "$file") == "$(git -C "$runtime" rev-parse "$runtime_head:${file#"$runtime/"}")" ]]
done
script_sha256=$(sha256sum < "$script")
verifier_sha256=$(sha256sum < "$verifier")
catalog_sha256=$(sha256sum < "$catalog")
handoff_verifier_sha256=$(sha256sum < "$handoff_verifier")

scratch=$(mktemp -d)
trap 'rm -r -- "$scratch"' EXIT
manifest=$scratch/manifest.json
cp -- "$1" "$manifest"
worktree=$(python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["worktree"])' "$manifest")
current=$(git --no-replace-objects -C "$worktree" rev-parse --verify HEAD)
current_tree=$(git --no-replace-objects -C "$worktree" rev-parse --verify 'HEAD^{tree}')
if ! parent=$(git --no-replace-objects -C "$worktree" rev-parse --verify 'HEAD^') || [[ $preceding != "$parent" ]]; then
  printf '%s\n' 'The preceding case must be the immediate parent of the canonical checkout HEAD' >&2
  exit 1
fi
preceding_tree=$(git --no-replace-objects -C "$worktree" rev-parse --verify "$preceding^{tree}")
[[ $preceding_tree != "$current_tree" ]]

python3 - "$manifest" "$scratch/stale-head.json" "$scratch/stale-tree.json" "$current" "$current_tree" "$preceding" "$preceding_tree" <<'PY'
import json, sys
from pathlib import Path

manifest, stale_head, stale_tree, current, current_tree, preceding, preceding_tree = sys.argv[1:]
data = json.loads(Path(manifest).read_text())
if (data["head"], data["tree"]) != (current, current_tree):
    raise SystemExit("Current manifest must match the canonical checkout HEAD and tree")
Path(stale_head).write_text(json.dumps({**data, "head": preceding, "tree": preceding_tree}))
Path(stale_tree).write_text(json.dumps({**data, "tree": preceding_tree}))
PY

# Include both identifiers even in stale-only CI so a premature native DB open fails independently.
plan=${5:-evt_maestro_plan_revision_0000000000000000000000000000000000000000000000000000000000000000}
session=${6:-ses_missing_store}
in_runtime() (
  cd "$runtime/modules/maestro/coordination"
  "$@"
)
export GIT_OPTIONAL_LOCKS=0
refusal='Checkout HEAD does not match the manifest'
tree_refusal='Checkout tree does not match the manifest'
if ! command -v strace > /dev/null; then
  printf '%s\n' 'The stale manifest proof requires Linux strace' >&2
  exit 1
fi
trace_store_opens() {
  local trace_file=$1 authoring_dir=$2 native_db=$3
  shift 3
  strace -f -qq -e signal=none -e trace=open,openat,openat2,creat,open_by_handle_at \
    -s 4096 -o "$trace_file" -P "$authoring_dir" -P "$authoring_dir/authoring.sqlite3" -P "$native_db" -- "$@"
}
require_stale_refusal() {
  local probe=$1 expected=$2 status=0
  local missing_authoring=$scratch/missing-$probe-authoring
  local missing_native=$scratch/missing-$probe-native.sqlite
  local trace=$scratch/$probe.opens
  local positive_trace=$scratch/$probe.positive-opens
  local database
  # The same trace filters must observe real read-only opens of both nonexistent databases.
  trace_store_opens "$positive_trace" "$missing_authoring" "$missing_native" \
    python3 - "$missing_authoring/authoring.sqlite3" "$missing_native" <<'PY'
import os, sys

for path in sys.argv[1:]:
    try:
        descriptor = os.open(path, os.O_RDONLY)
    except FileNotFoundError:
        continue
    os.close(descriptor)
    raise SystemExit(f"The missing-store trace control unexpectedly opened {path}")
PY
  for database in "$missing_authoring/authoring.sqlite3" "$missing_native"; do
    if ! grep -F -- "\"$database\"" "$positive_trace" | grep -E 'O_RDONLY.*= -1 ENOENT' > /dev/null; then
      printf '%s\n' 'The trace did not observe a read-only missing database open attempt' >&2
      exit 1
    fi
  done
  ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE=0 ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE=0 ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE=0 \
    in_runtime trace_store_opens "$trace" "$missing_authoring" "$missing_native" \
    bun run "$verifier" "$scratch/$probe.json" "$missing_authoring" "$missing_native" "$plan" "$session" \
    > "$scratch/$probe.stdout" 2> "$scratch/$probe.stderr" || status=$?
  if [[ $status != 1 || -s $scratch/$probe.stdout ]] ||
     ! grep -Eq "AssertionError( \[ERR_ASSERTION\])?: $expected([[:space:]]|$)" "$scratch/$probe.stderr" ||
     grep -q '^strace:' "$scratch/$probe.stderr" ||
     [[ ! -f $trace || -s $trace ]] ||
     compgen -G "$scratch/missing-$probe-*" > /dev/null; then
    printf '%s\n' "Expected stale manifest refusal with zero store-open attempts: $expected" >&2
    exit 1
  fi
}
require_stale_refusal stale-head "$refusal"
require_stale_refusal stale-tree "$tree_refusal"

if [[ $# == 6 ]]; then
  [[ -n $5 && -n $6 ]]
  python3 "$handoff_verifier" "$worktree/docs/handoffs/sol-native-review/relay-workflow.json" \
    > "$scratch/handoff-mirrors.json"
  authoring=$(realpath -e -- "$3")
  native_db=$(realpath -e -- "$4")
  [[ -d $authoring && -f $native_db ]]
  ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE=1 ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE=1 ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE=1 \
    in_runtime bun run "$verifier" "$manifest" "$authoring" "$native_db" "$plan" "$session" > "$scratch/current.json"
fi
python3 - "$#" "$scratch/current.json" "$scratch/handoff-mirrors.json" "$plan" "$session" "$current" "$current_tree" \
  "$preceding" "$preceding_tree" "$runtime_head" "${script_sha256%% *}" "${verifier_sha256%% *}" \
  "${catalog_sha256%% *}" "${handoff_verifier_sha256%% *}" \
  "$refusal" "$tree_refusal" "$catalog_sequence" "$catalog_call" <<'PY'
import json, os, re, sys
from pathlib import Path

(mode, positive, mirrors, plan, session, current, current_tree, preceding, preceding_tree, runtime, driver, verifier,
 collector, handoff_verifier, refusal, tree_refusal, catalog_sequence, catalog_call) = sys.argv[1:]
result = {"result": "STALE_MANIFEST_REJECTED"}
if mode == "6":
    result = json.loads(Path(positive).read_text())
    if (result.get("result"), result.get("nativePlanCompared"), result.get("nativeSessionCompared")) != ("PASS", plan, session):
        raise SystemExit("The exact current manifest must pass with the actual plan and expected Session")
    def receipt(control):
        return control if isinstance(control, dict) else {}

    def decode_json(value):
        if not isinstance(value, str):
            return None
        try:
            return json.loads(value)
        except ValueError:
            return None

    def raw_event_matches(event, fields):
        body = receipt(event.get("data"))
        raw = receipt(decode_json(event.get("rawData")))
        return set(body) == set(fields) and all(field in raw and raw[field] == body[field] for field in fields)

    project_id = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
    document_id = "894f3fb3-d039-4286-95b0-bc612a133ea1"
    version_id = "ccb17349-52dd-41a1-ab0b-a87e673b80c4"
    public_parameters = [
        "SOL_BASE_SOURCE_BLOB", "SOL_BASE_TEST_BLOB", "SOL_GUARD_BASE",
        "SOL_PLAN_HEAD", "SOL_PLAN_TREE", "SOL_WORKTREE",
    ]
    catalog = receipt(result.get("nativeCatalogDiscovery"))
    call = receipt(catalog.get("call"))
    if (catalog.get("result") != "PASS" or catalog.get("callEventID") != catalog_call
        or type(catalog.get("afterSeq")) is not int or catalog["afterSeq"] != int(catalog_sequence)
        or call.get("id") != catalog_call or type(call.get("seq")) is not int or call["seq"] <= catalog["afterSeq"]):
        raise SystemExit("The current manifest receipt does not use the retained native catalog pins")

    success = receipt(catalog.get("success"))
    plan_event = receipt(catalog.get("plan"))
    call_data = receipt(call.get("data"))
    success_data = receipt(success.get("data"))
    success_event_id = success.get("id")
    content = success_data.get("content")
    output = receipt(catalog.get("catalog"))
    workflows = output.get("workflows")
    selected = receipt(workflows[0]) if isinstance(workflows, list) and len(workflows) == 1 else {}
    if (
        (catalog.get("planID"), catalog.get("sessionID"), catalog.get("caseHead"), catalog.get("caseTree"))
        != (plan, session, current, current_tree)
        or (catalog.get("projectID"), catalog.get("documentID"), catalog.get("publishedVersionID"))
        != (project_id, document_id, version_id)
        or catalog.get("parameterNames") != public_parameters
        or plan_event.get("id") != plan or plan_event.get("type") != "maestro.plan_revision.recorded.3"
        or type(success.get("seq")) is not int or type(plan_event.get("seq")) is not int
        or not call["seq"] < success["seq"] < plan_event["seq"]
        or call.get("type") != "session.next.tool.called.1" or success.get("type") != "session.next.tool.success.1"
        or not isinstance(success_event_id, str) or not re.fullmatch(r"evt_[a-zA-Z0-9_]+", success_event_id)
        or success_event_id in (catalog_call, plan)
        or not raw_event_matches(call, ("sessionID", "assistantMessageID", "callID", "tool", "input"))
        or not raw_event_matches(success, ("sessionID", "assistantMessageID", "callID", "content"))
        or call_data["tool"] != "maestro_workflows" or call_data["input"] != {"workflow": document_id}
        or call_data["sessionID"] != session or success_data["sessionID"] != session
        or not isinstance(call_data["callID"], str) or not call_data["callID"]
        or not isinstance(call_data["assistantMessageID"], str) or not call_data["assistantMessageID"]
        or (success_data["callID"], success_data["assistantMessageID"]) != (call_data["callID"], call_data["assistantMessageID"])
        or not isinstance(content, list) or len(content) != 1
        or receipt(content[0]).get("type") != "text" or decode_json(receipt(content[0]).get("text")) != output
        or output.get("projectID") != project_id or output.get("unavailable") != []
        or (selected.get("id"), selected.get("publishedVersionID"), selected.get("parameters"))
        != (document_id, version_id, public_parameters)
    ):
        raise SystemExit("The current manifest receipt must retain the complete matching native catalog success")

    pins = receipt(result.get("nativeCatalogPinControls"))
    changed_call = receipt(pins.get("changedCallEvent"))
    changed_sequence = receipt(pins.get("changedAfterSeq"))
    restored = receipt(pins.get("restored"))
    rejected = "REJECTED_AT_PINNED_CATALOG_WINDOW"
    rival = changed_call.get("callEventID")
    rival_success = changed_call.get("successEventID")
    if (
        (pins.get("planID"), pins.get("sessionID"), pins.get("caseHead"), pins.get("caseTree"))
        != (plan, session, current, current_tree)
        or changed_call.get("result") != rejected
        or type(changed_call.get("afterSeq")) is not int or changed_call["afterSeq"] != catalog["afterSeq"]
        or not isinstance(rival, str) or not re.fullmatch(r"evt_[a-zA-Z0-9_]+", rival) or rival == catalog_call
        or not isinstance(rival_success, str) or not re.fullmatch(r"evt_[a-zA-Z0-9_]+", rival_success)
        or rival_success in (rival, catalog_call)
        or type(changed_call.get("callSeq")) is not int or type(changed_call.get("successSeq")) is not int
        or not 1 < changed_call["callSeq"] < changed_call["successSeq"] <= catalog["afterSeq"]
        or changed_sequence.get("result") != rejected or changed_sequence.get("callEventID") != catalog_call
        or type(changed_sequence.get("afterSeq")) is not int or changed_sequence["afterSeq"] != call["seq"]
        or (restored.get("result"), restored.get("callEventID")) != ("PASS", catalog_call)
        or type(restored.get("afterSeq")) is not int or restored["afterSeq"] != catalog["afterSeq"]
    ):
        raise SystemExit("The current manifest receipt must prove both independent native catalog pin refusals and exact restoration")

    if (
        result.get("negativeControls") != [
            "judge-lost-blocking", "judge-lost-diff", "judge-context-changed", "terminal-command-swapped"
        ]
        or receipt(result.get("nativeSessionLookupControl")).get("result") != "REJECTED_AT_SESSION_SCOPED_LOOKUP"
        or receipt(result.get("nativeSessionLookupControl")).get("otherSessionArchived") is not True
        or receipt(result.get("syntheticNativeBindingControl")).get("result") != "REJECTED_AT_NATIVE_BINDING_COMPARISON"
    ):
        raise SystemExit("The current manifest receipt is missing required negative-control results")
    binding = receipt(result.get("syntheticNativeBindingControl"))
    synthetic_plan = binding.get("syntheticPlanID")
    if (
        (binding.get("originalPlanID"), binding.get("sessionID"), binding.get("projectID"))
        != (plan, session, project_id)
        or binding.get("scope") != "synthetic-review-evidence-only"
        or binding.get("change") != "workflowBinding.writePaths order"
        or not isinstance(synthetic_plan, str)
        or not re.fullmatch(r"evt_maestro_plan_revision_[0-9a-f]{64}", synthetic_plan)
        or synthetic_plan == plan
    ):
        raise SystemExit("The current manifest receipt must retain the reversed-binding identities and change")
    result["handoffMirrorIntegrity"] = json.loads(Path(mirrors).read_text())
result["staleManifestRefusedBeforeStoreAccess"] = True
store_open_trace = {
    "tracer": "strace",
    "openAttempts": {"authoring": 0, "native": 0},
    "readOnlyMissingStorePositive": {"authoring": "ENOENT", "native": "ENOENT"},
}
result["manifestControl"] = {
    "current": {"head": current, "tree": current_tree},
    "preceding": {"head": preceding, "tree": preceding_tree},
    "staleExitCode": 1,
    "staleRefusal": refusal,
    "missingStoresUncreated": ["authoring", "native"],
    "storeOpenTrace": store_open_trace,
    "treeOnlyControl": {
        "head": current, "tree": preceding_tree, "staleExitCode": 1, "staleRefusal": tree_refusal,
        "missingStoresUncreated": ["authoring", "native"],
        "storeOpenTrace": store_open_trace,
    },
    "runtimeHead": runtime,
    "driverSHA256": driver,
    "verifierSHA256": verifier,
    "catalogSHA256": collector,
    "handoffVerifierSHA256": handoff_verifier,
    "actions": {"run": os.environ["GITHUB_RUN_ID"], "job": os.environ["ORCHESTRA_REVIEW_CI_JOB_ID"],
                "attempt": os.environ["GITHUB_RUN_ATTEMPT"]},
}
print(json.dumps(result))
PY
