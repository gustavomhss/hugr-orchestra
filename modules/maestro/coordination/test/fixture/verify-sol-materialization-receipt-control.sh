#!/usr/bin/env bash
set -euo pipefail
umask 077

# Exercise the driver against controlled verifier receipts without opening private stores.
# The real verifier and publication are covered by the paired hosted qualification.
if [[ $# != 1 || ! -f $1 ]]; then
  printf '%s\n' 'Pass the retained case relay-workflow.json containing the approved mirrors' >&2
  exit 2
fi
fixture=$(mktemp -d)
trap 'rm -r -- "$fixture"' EXIT
repo=$fixture/repo
dir=$repo/modules/maestro/coordination/test/fixture
mkdir -p "$dir" "$fixture/authoring" "$repo/docs/handoffs/sol-native-review"
touch "$fixture/native.sqlite"
source_fixture=$(dirname -- "${BASH_SOURCE[0]}")
cp -- "$source_fixture/verify-sol-materialization-case.sh" "$source_fixture/verify-sol-workflow-catalog.ts" \
  "$source_fixture/verify-sol-materialization-artifact.py" "$dir/"
cp -- "$1" "$repo/docs/handoffs/sol-native-review/relay-workflow.json"
cat > "$dir/verify-sol-materialization.ts" <<'TS'
import { equal } from "node:assert/strict"
import { closeSync, openSync } from "node:fs"

const manifest = await Bun.file(Bun.argv[2]!).json()
if (process.env.SOL_RECEIPT_CONTROL_VISIT) await Bun.write(process.env.SOL_RECEIPT_CONTROL_VISIT, "verifier invoked")
const current = manifest.head === process.env.SOL_RECEIPT_CONTROL_HEAD && manifest.tree === process.env.SOL_RECEIPT_CONTROL_TREE
const mode = process.env.SOL_RECEIPT_CONTROL_MODE
if (!current) {
  const stale = manifest.head === process.env.SOL_RECEIPT_CONTROL_HEAD ? "tree" : "head"
  const database = mode === "open-" + stale + "-authoring" ? Bun.argv[3] + "/authoring.sqlite3"
    : mode === "open-" + stale + "-native" ? Bun.argv[4] : undefined
  if (database) {
    try {
      closeSync(openSync(database, "r"))
    } catch (error) {
      equal((error as NodeJS.ErrnoException).code, "ENOENT")
    }
  }
}
for (const name of [
  "ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE",
  "ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE",
  "ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE",
]) {
  equal(process.env[name], current ? "1" : "0")
}
equal(manifest.head, process.env.SOL_RECEIPT_CONTROL_HEAD, "Checkout HEAD does not match the manifest")
equal(manifest.tree, process.env.SOL_RECEIPT_CONTROL_TREE, "Checkout tree does not match the manifest")
const pins = {
  afterSeq: Number(process.env.ORCHESTRA_SOL_CATALOG_AFTER_SEQ),
  callEventID: process.env.ORCHESTRA_SOL_CATALOG_CALL_EVENT,
}
const callSeq = 20
const result = "REJECTED_AT_PINNED_CATALOG_WINDOW"
const changedCallEvent = {
  ...pins, result, callEventID: "evt_previous_catalog", callSeq: 10, successEventID: "evt_previous_success", successSeq: 11,
}
const changedAfterSeq = { ...pins, result, afterSeq: callSeq }
const projectID = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
const documentID = "894f3fb3-d039-4286-95b0-bc612a133ea1"
const publishedVersionID = "ccb17349-52dd-41a1-ab0b-a87e673b80c4"
const parameterNames = [
  "SOL_BASE_SOURCE_BLOB", "SOL_BASE_TEST_BLOB", "SOL_GUARD_BASE", "SOL_PLAN_HEAD", "SOL_PLAN_TREE", "SOL_WORKTREE",
]
const catalog = {
  projectID,
  workflows: [{
    id: documentID, name: "fixture", description: "fixture", publishedVersionID, parameters: parameterNames,
  }],
  unavailable: [],
}
const identities = { sessionID: Bun.argv[6], assistantMessageID: "msg_fixture", callID: "call_fixture" }
const callData = { ...identities, tool: "maestro_workflows", input: { workflow: documentID } }
const successData = { ...identities, content: [{ type: "text", text: JSON.stringify(catalog) }] }
const binding = {
  scope: "synthetic-review-evidence-only",
  originalPlanID: mode === "binding-wrong-original" ? "evt_other_plan" : Bun.argv[5],
  syntheticPlanID: "evt_maestro_plan_revision_" + "b".repeat(64),
  sessionID: Bun.argv[6], projectID, change: "workflowBinding.writePaths order",
}
console.log(JSON.stringify({
  result: "PASS",
  nativePlanCompared: Bun.argv[5],
  nativeSessionCompared: Bun.argv[6],
  nativeCatalogDiscovery: {
    result: "PASS",
    afterSeq: Number(process.env.ORCHESTRA_SOL_CATALOG_AFTER_SEQ) + (mode === "catalog-sequence" ? 1 : 0),
    callEventID: mode === "catalog-pin" ? "evt_other_pin" : process.env.ORCHESTRA_SOL_CATALOG_CALL_EVENT,
    planID: Bun.argv[5],
    sessionID: Bun.argv[6],
    caseHead: manifest.head,
    caseTree: manifest.tree,
    projectID, documentID, publishedVersionID, parameterNames, catalog,
    call: {
      id: mode === "catalog-observed" ? "evt_other_observed" : pins.callEventID,
      seq: callSeq, type: "session.next.tool.called.1", data: callData, rawData: JSON.stringify(callData),
    },
    success: mode === "catalog-success-omitted" ? undefined : {
      id: "evt_catalog_success", seq: 21, type: "session.next.tool.success.1", data: successData,
      rawData: mode === "catalog-success-wrong-call" ? JSON.stringify({ ...successData, callID: "call_other" })
        : JSON.stringify(successData),
    },
    plan: { id: Bun.argv[5], seq: 22, type: "maestro.plan_revision.recorded.3" },
  },
  nativeCatalogPinControls: mode === "catalog-controls-missing" ? undefined : {
    planID: Bun.argv[5],
    sessionID: Bun.argv[6],
    caseHead: manifest.head,
    caseTree: manifest.tree,
    changedCallEvent: mode === "catalog-controls-swapped" ? changedAfterSeq : changedCallEvent,
    changedAfterSeq: mode === "catalog-controls-swapped" ? changedCallEvent :
      mode === "catalog-controls-sequence" ? { ...changedAfterSeq, afterSeq: callSeq - 1 } : changedAfterSeq,
    restored: { ...pins, result: "PASS", callEventID: mode === "catalog-controls-restored" ? "evt_wrong_restore" : pins.callEventID },
  },
  negativeControls: mode === "sprint" ? [] : [
    "judge-lost-blocking", "judge-lost-diff", "judge-context-changed",
    mode === "duplicate" ? "judge-context-changed" : mode === "substitution" ? "terminal-command-unchecked" : "terminal-command-swapped",
  ],
  nativeSessionLookupControl: mode === "session" ? null : {
    result: "REJECTED_AT_SESSION_SCOPED_LOOKUP",
    otherSessionArchived: mode !== "unarchived",
  },
  syntheticNativeBindingControl: mode === "binding" ? undefined : {
    result: "REJECTED_AT_NATIVE_BINDING_COMPARISON",
    ...(mode === "binding-label-only" ? {} : Object.fromEntries(
      Object.entries(binding).filter(([field]) => mode !== "binding-without-" + field),
    )),
  },
}))
TS
git -C "$repo" init --quiet
commit() {
  git -C "$repo" -c user.name=fixture -c user.email=fixture@example.invalid -c commit.gpgSign=false \
    -c core.hooksPath=/dev/null commit --quiet -m "$1"
}
git -C "$repo" add -- .
commit older-ancestor
older=$(git -C "$repo" rev-parse HEAD)
printf '%s\n' preceding > "$repo/control.txt"
git -C "$repo" add -- control.txt
commit preceding
preceding=$(git -C "$repo" rev-parse HEAD)
printf '%s\n' current > "$repo/control.txt"
git -C "$repo" add -- control.txt
commit current
head=$(git -C "$repo" rev-parse HEAD)
tree=$(git -C "$repo" rev-parse 'HEAD^{tree}')
python3 - "$fixture/manifest.json" "$repo" "$head" "$tree" <<'PY'
import json, sys
from pathlib import Path

file, worktree, head, tree = sys.argv[1:]
Path(file).write_text(json.dumps(dict(worktree=worktree, head=head, tree=tree)))
PY

export SOL_RECEIPT_CONTROL_HEAD=$head
export SOL_RECEIPT_CONTROL_TREE=$tree
export ORCHESTRA_SOL_CATALOG_AFTER_SEQ=17 ORCHESTRA_SOL_CATALOG_CALL_EVENT=evt_retained_catalog
unset SOL_RECEIPT_CONTROL_MODE
unset SOL_RECEIPT_CONTROL_VISIT
unset ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE
driver=$dir/verify-sol-materialization-case.sh
args=("$fixture/manifest.json" "$preceding" "$fixture/authoring" "$fixture/native.sqlite" plan-control ses_receipt_control)
bash "$driver" "${args[@]}" > "$fixture/full.json"
jq -e --arg head "$head" --arg tree "$(git -C "$repo" rev-parse "$preceding^{tree}")" '
  .result=="PASS" and .staleManifestRefusedBeforeStoreAccess and (.negativeControls | length)==4 and
  (.nativeCatalogDiscovery | .result=="PASS" and .afterSeq==17 and .callEventID=="evt_retained_catalog"
    and .call.id==.callEventID and .call.seq==20 and .success.id=="evt_catalog_success" and .success.seq==21) and
  .nativeCatalogPinControls.changedCallEvent.callEventID=="evt_previous_catalog" and
  .nativeCatalogPinControls.changedAfterSeq.afterSeq==20 and
  .nativeCatalogPinControls.restored=={result:"PASS",afterSeq:17,callEventID:"evt_retained_catalog"} and
  .handoffMirrorIntegrity.result=="PASS" and
  .handoffMirrorIntegrity.oneFieldMutationControls=={
    publishedVersion:"REJECTED_AT_CANONICAL_SHA256",compiledSprint:"REJECTED_AT_CANONICAL_SHA256"} and
  .manifestControl.storeOpenTrace=={tracer:"strace",openAttempts:{authoring:0,native:0},
    readOnlyMissingStorePositive:{authoring:"ENOENT",native:"ENOENT"}} and
  .manifestControl.treeOnlyControl=={head:$head,tree:$tree,staleExitCode:1,
    staleRefusal:"Checkout tree does not match the manifest",missingStoresUncreated:["authoring","native"],
    storeOpenTrace:.manifestControl.storeOpenTrace}
' "$fixture/full.json" >/dev/null
printf '%s\n' 'PASS: C20 verifies both canonical handoff mirrors and rejects their one-field mutations.'

for incomplete in sprint session binding duplicate substitution unarchived; do
  if SOL_RECEIPT_CONTROL_MODE=$incomplete bash "$driver" "${args[@]}" > "$fixture/incomplete.json" 2> "$fixture/incomplete.log"; then
    printf '%s\n' "Driver accepted a receipt without the $incomplete control" >&2
    exit 1
  fi
  [[ ! -s "$fixture/incomplete.json" ]]
  grep -Fxq 'The current manifest receipt is missing required negative-control results' "$fixture/incomplete.log"
done
for pin in ORCHESTRA_SOL_CATALOG_CALL_EVENT ORCHESTRA_SOL_CATALOG_AFTER_SEQ; do
  if SOL_RECEIPT_CONTROL_VISIT="$fixture/verifier-visited" env -u "$pin" \
    bash "$driver" "${args[@]}" > "$fixture/missing-pin.json" 2> "$fixture/missing-pin.log"; then
    printf '%s\n' "Driver accepted missing native catalog pin $pin" >&2
    exit 1
  fi
  [[ ! -s "$fixture/missing-pin.json" && ! -e $fixture/verifier-visited ]]
  grep -Fxq 'The paired verifier requires the retained native catalog call event and pre-admission sequence' "$fixture/missing-pin.log"
done
for mismatch in catalog-sequence catalog-pin catalog-observed; do
  if SOL_RECEIPT_CONTROL_MODE=$mismatch bash "$driver" "${args[@]}" > "$fixture/mismatch.json" 2> "$fixture/mismatch.log"; then
    printf '%s\n' "Driver accepted a native catalog receipt with a mismatched $mismatch coordinate" >&2
    exit 1
  fi
  [[ ! -s "$fixture/mismatch.json" ]]
  grep -Fxq 'The current manifest receipt does not use the retained native catalog pins' "$fixture/mismatch.log"
done
for invalid in catalog-controls-missing catalog-controls-swapped catalog-controls-sequence catalog-controls-restored; do
  if SOL_RECEIPT_CONTROL_MODE=$invalid bash "$driver" "${args[@]}" > "$fixture/pins.json" 2> "$fixture/pins.log"; then
    printf '%s\n' "Driver accepted invalid native catalog pin controls: $invalid" >&2
    exit 1
  fi
  [[ ! -s "$fixture/pins.json" ]]
  grep -Fxq 'The current manifest receipt must prove both independent native catalog pin refusals and exact restoration' \
    "$fixture/pins.log"
done
for incomplete in catalog-success-omitted catalog-success-wrong-call binding-label-only binding-wrong-original \
  binding-without-{scope,sessionID,projectID,change,syntheticPlanID}; do
  if SOL_RECEIPT_CONTROL_MODE=$incomplete bash "$driver" "${args[@]}" > "$fixture/partial.json" 2> "$fixture/partial.log"; then
    printf '%s\n' "Driver accepted a partial native receipt: $incomplete" >&2
    exit 1
  fi
  [[ ! -s "$fixture/partial.json" ]]
  case "$incomplete" in
    catalog-*) expected='The current manifest receipt must retain the complete matching native catalog success' ;;
    binding-*) expected='The current manifest receipt must retain the reversed-binding identities and change' ;;
  esac
  grep -Fxq "$expected" "$fixture/partial.log"
done
printf '%s\n' 'PASS: C1 refuses incomplete native catalog success and reversed-binding receipts.'
for stale in head tree; do
  for store in authoring native; do
    if SOL_RECEIPT_CONTROL_MODE=open-$stale-$store bash "$driver" "${args[@]}" \
      > "$fixture/open.json" 2> "$fixture/open.log"; then
      printf '%s\n' "Driver accepted a swallowed read-only $store open before stale-$stale refusal" >&2
      exit 1
    fi
    [[ ! -s "$fixture/open.json" ]]
    grep -Fq 'Expected stale manifest refusal with zero store-open attempts:' "$fixture/open.log"
  done
done
printf '%s\n' 'PASS: C12 proves zero store-open attempts for stale HEAD and tree with traced read-only missing-store controls.'
if SOL_RECEIPT_CONTROL_VISIT="$fixture/verifier-visited" bash "$driver" "$fixture/manifest.json" "$older" \
  "$fixture/missing-authoring" "$fixture/missing-native.sqlite" plan-control ses_receipt_control \
  > "$fixture/older.json" 2> "$fixture/older.log"; then
  printf '%s\n' 'Driver accepted an older ancestor instead of the immediate parent' >&2
  exit 1
fi
[[ ! -s "$fixture/older.json" && ! -e $fixture/verifier-visited &&
  ! -e $fixture/missing-authoring && ! -e $fixture/missing-native.sqlite ]]
grep -Fxq 'The preceding case must be the immediate parent of the canonical checkout HEAD' "$fixture/older.log"
printf '%s\n' 'PASS: the six-argument SOL materialization driver forces the controls and rejects incomplete receipts.'
