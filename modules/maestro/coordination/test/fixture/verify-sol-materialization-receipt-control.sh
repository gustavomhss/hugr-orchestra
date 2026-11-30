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
const current = manifest.head === process.env.SOL_RECEIPT_CONTROL_HEAD
for (const name of [
  "ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE",
  "ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE",
  "ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE",
]) {
  equal(process.env[name], current ? "1" : "0")
}
equal(manifest.head, process.env.SOL_RECEIPT_CONTROL_HEAD, "Checkout HEAD does not match the manifest")
const mode = process.env.SOL_RECEIPT_CONTROL_MODE
console.log(JSON.stringify({
  result: "PASS",
  nativePlanCompared: Bun.argv[5],
  nativeSessionCompared: Bun.argv[6],
  negativeControls: mode === "sprint" ? [] : [
    "judge-lost-blocking", "judge-lost-diff", "judge-context-changed", "terminal-command-swapped",
  ],
  nativeSessionLookupControl: mode === "session" ? null : { result: "REJECTED_AT_SESSION_SCOPED_LOOKUP" },
  syntheticNativeBindingControl: mode === "binding" ? undefined : { result: "REJECTED_AT_NATIVE_BINDING_COMPARISON" },
}))
TS
git -C "$repo" init --quiet
commit() {
  git -C "$repo" -c user.name=fixture -c user.email=fixture@example.invalid -c commit.gpgSign=false \
    -c core.hooksPath=/dev/null commit --quiet -m "$1"
}
git -C "$repo" add -- .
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
unset SOL_RECEIPT_CONTROL_MODE
unset ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE
driver=$dir/verify-sol-materialization-case.sh
args=("$fixture/manifest.json" "$preceding" "$fixture/authoring" "$fixture/native.sqlite" plan-control ses_receipt_control)
bash "$driver" "${args[@]}" > "$fixture/full.json"
jq -e '.result=="PASS" and .staleManifestRefusedBeforeStoreAccess and (.negativeControls | length)==4' "$fixture/full.json" >/dev/null

for incomplete in sprint session binding; do
  if SOL_RECEIPT_CONTROL_MODE=$incomplete bash "$driver" "${args[@]}" > "$fixture/incomplete.json" 2> "$fixture/incomplete.log"; then
    printf '%s\n' "Driver accepted a receipt without the $incomplete control" >&2
    exit 1
  fi
  [[ ! -s "$fixture/incomplete.json" ]]
  grep -Fxq 'The current manifest receipt is missing required negative-control results' "$fixture/incomplete.log"
done
printf '%s\n' 'PASS: the six-argument SOL materialization driver forces the controls and rejects incomplete receipts.'
