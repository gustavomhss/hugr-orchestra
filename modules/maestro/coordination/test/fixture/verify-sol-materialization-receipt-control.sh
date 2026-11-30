#!/usr/bin/env bash
set -euo pipefail
umask 077

# Exercise the driver against controlled verifier receipts without opening private stores.
# The real verifier and publication are covered by the paired hosted qualification.
fixture=$(mktemp -d)
trap 'rm -r -- "$fixture"' EXIT
repo=$fixture/repo
dir=$repo/modules/maestro/coordination/test/fixture
mkdir -p "$dir" "$fixture/authoring"
touch "$fixture/native.sqlite"
cp -- "$(dirname -- "${BASH_SOURCE[0]}")/verify-sol-materialization-case.sh" "$dir/"
cat > "$dir/verify-sol-materialization.ts" <<'TS'
import { equal } from "node:assert/strict"

const manifest = await Bun.file(Bun.argv[2]!).json()
if (process.env.SOL_RECEIPT_CONTROL_VISIT) await Bun.write(process.env.SOL_RECEIPT_CONTROL_VISIT, "verifier invoked")
const current = manifest.head === process.env.SOL_RECEIPT_CONTROL_HEAD && manifest.tree === process.env.SOL_RECEIPT_CONTROL_TREE
for (const name of [
  "ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE",
  "ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE",
  "ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE",
]) {
  equal(process.env[name], current ? "1" : "0")
}
equal(manifest.head, process.env.SOL_RECEIPT_CONTROL_HEAD, "Checkout HEAD does not match the manifest")
equal(manifest.tree, process.env.SOL_RECEIPT_CONTROL_TREE, "Checkout tree does not match the manifest")
const mode = process.env.SOL_RECEIPT_CONTROL_MODE
console.log(JSON.stringify({
  result: "PASS",
  nativePlanCompared: Bun.argv[5],
  nativeSessionCompared: Bun.argv[6],
  nativeCatalogDiscovery: {
    result: "PASS",
    afterSeq: Number(process.env.ORCHESTRA_SOL_CATALOG_AFTER_SEQ) + (mode === "catalog-sequence" ? 1 : 0),
    callEventID: mode === "catalog-pin" ? "evt_other_pin" : process.env.ORCHESTRA_SOL_CATALOG_CALL_EVENT,
    call: { id: mode === "catalog-observed" ? "evt_other_observed" : process.env.ORCHESTRA_SOL_CATALOG_CALL_EVENT },
  },
  negativeControls: mode === "sprint" ? [] : [
    "judge-lost-blocking", "judge-lost-diff", "judge-context-changed",
    mode === "duplicate" ? "judge-context-changed" : mode === "substitution" ? "terminal-command-unchecked" : "terminal-command-swapped",
  ],
  nativeSessionLookupControl: mode === "session" ? null : {
    result: "REJECTED_AT_SESSION_SCOPED_LOOKUP",
    otherSessionArchived: mode !== "unarchived",
  },
  syntheticNativeBindingControl: mode === "binding" ? undefined : { result: "REJECTED_AT_NATIVE_BINDING_COMPARISON" },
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
  .nativeCatalogDiscovery=={result:"PASS",afterSeq:17,callEventID:"evt_retained_catalog",call:{id:"evt_retained_catalog"}} and
  .manifestControl.treeOnlyControl=={head:$head,tree:$tree,staleExitCode:1,
    staleRefusal:"Checkout tree does not match the manifest",missingStoresUncreated:["authoring","native"]}
' "$fixture/full.json" >/dev/null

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
