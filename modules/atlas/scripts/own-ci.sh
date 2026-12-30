#!/usr/bin/env bash
# Invoke from the monorepo root with the Atlas workspace compiled. Worklists contain no store data.
set -euo pipefail
mode=${1:?expected guard or worklist}
out=${2:?expected an unused temporary directory}
base=${3:?expected a base revision}
[[ "$mode" == guard || "$mode" == worklist ]] || exit 2
mkdir -- "$out"
base=$(git --no-replace-objects rev-parse --verify --end-of-options "$base^{commit}")
head=$(git --no-replace-objects rev-parse --verify HEAD)
printf 'Own comparison: %s -> %s\n' "$base" "$head"
gate=modules/atlas/harness/gates/own-snapshot-guard.mjs
contract="$PWD/modules/atlas/packages/retrieval/dist/src/own-snapshot.js"
errors=0
check_projection() {
  local root=$1 queue=$2 status=0
  OWN_SNAPSHOT_GUARD_STATUS=classify OWN_SNAPSHOT_GUARD_ROOT="$PWD/$root" OWN_SNAPSHOT_GUARD_IMPL="$contract" \
    node "$gate" --worklist "$out/$queue.json" || status=$?
  # A queue alone does not certify a valid snapshot. Recomposition or ancestry can fail after the file is written.
  if ! node --input-type=module - "$out/$queue.json" "$status" <<'NODE'
import { readFileSync } from "node:fs"
const { units } = JSON.parse(readFileSync(process.argv[2], "utf8"))
if (!Array.isArray(units) || units.some(row => !row.unit || !Array.isArray(row.stale) || !row.stale.length))
  throw new Error("Invalid Own repair queue")
console.log("Own guard status %s; %d stale unit(s)", process.argv[3], units.length)
if ((process.argv[3] === "0" && units.length) || (process.argv[3] === "3" && !units.length))
  throw new Error("Verdict contradicts queue")
NODE
  then errors=1; fi
  if [[ $status != 0 && ! ( $mode == worklist && $status == 3 ) ]]; then errors=1; fi
}

# Always verify the small independent bootstrap; a rename can otherwise evade a destination-only path filter.
check_projection modules/atlas atlas-worklist
if [[ -e OWN-SNAPSHOT.json || -L OWN-SNAPSHOT.json || -e .orchestra/skills/own || -L .orchestra/skills/own ]] ||
   git cat-file -e "$base:OWN-SNAPSHOT.json" 2>/dev/null; then
  projection=host
  ATLAS_SOURCE_ROOT=. check_projection . host-worklist
else
  projection=bootstrap
fi

inventory=docs/atlas-ownership/inventory.json
tmp=$(mktemp -d)
git --no-replace-objects ls-tree -r -z "$base" > "$tmp/before"
git --no-replace-objects ls-tree -r -z "$head" > "$tmp/after"
args=(--head "$head" --base "$base" --tree "$tmp/after" --before-tree "$tmp/before")
if git cat-file -e "$base:$inventory" 2>/dev/null; then
  git --no-replace-objects show "$base:$inventory" > "$tmp/inventory.json"
  args+=(--before-inventory "$tmp/inventory.json")
fi
list="$out/structural.json"
status=0
node modules/atlas/scripts/own-inventory.mjs "${args[@]}" --worklist "$list" --check || status=$?
if [[ "$status" != 0 ]]; then errors=1; fi
review_root=$PWD
# Only a stale-only post-merge result can enter historical verification. Use the CURRENT compiled
# verifier against data at the previous source commit. Never run a program from the historical checkout.
if [[ $mode == worklist && $projection == host && $errors == 0 ]] &&
   node --input-type=module - "$out/host-worklist.json" <<'NODE'
import { readFileSync } from "node:fs"
process.exit(JSON.parse(readFileSync(process.argv[2], "utf8")).units.length ? 0 : 1)
NODE
then
  revision=$(node -p 'JSON.parse(require("node:fs").readFileSync("OWN-SNAPSHOT.json", "utf8")).sourceRevision')
  [[ $revision =~ ^([0-9a-f]{40}|[0-9a-f]{64})$ ]] || exit 1
  git --no-replace-objects merge-base --is-ancestor "$revision" "$head"
  review_root="$tmp/original"
  git --no-replace-objects worktree add --detach "$review_root" "$revision"
  trap 'git worktree remove "$review_root"' EXIT
fi
node modules/atlas/scripts/own-ci.mjs "$out" "$base" "$head" "$projection" "$mode" "$errors" "$review_root"
exit "$errors"
