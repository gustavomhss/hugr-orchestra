#!/usr/bin/env bash
set -euo pipefail
umask 077

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

[[ $# == 7 ]] || fail 'Usage: verify-sol-materialization-raw-blobs.sh RUNTIME_CHECKOUT RUNTIME_SHA CASE_OBJECT_SOURCE CASE_HEAD CASE_TREE PLAN_ID SESSION_ID'
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == Linux && $(uname -s) == Linux ]] ||
  fail 'Run this control on GitHub Actions Linux.'
for coordinate in "${GITHUB_RUN_ID:-}" "${GITHUB_RUN_ATTEMPT:-}" "${ORCHESTRA_REVIEW_CI_JOB_ID:-}"; do
  [[ $coordinate =~ ^[1-9][0-9]*$ ]] || fail 'Missing authenticated Actions run, attempt or job identity.'
done

runtime=$(realpath -e -- "$1")
runtime_sha=$2
case_repo=$(realpath -e -- "$3")
case_head=$4
case_tree=$5
plan=$6
session=$7
for oid in "$runtime_sha" "$case_head" "$case_tree"; do
  [[ $oid =~ ^[0-9a-f]{40}$ ]] || fail 'Runtime, case commit and case tree require complete Git object IDs.'
done
[[ $plan =~ ^evt_maestro_plan_revision_[0-9a-f]{64}$ && $session =~ ^ses_[A-Za-z0-9]+$ ]] ||
  fail 'Supply a native plan ID and its expected Session as the missing-store control selectors.'

read_git() {
  git --no-optional-locks --no-replace-objects "$@"
}

verifier_git() {
  git --no-optional-locks -c core.autocrlf=false -c core.fsmonitor=false -c core.longpaths=true \
    -c core.symlinks=true -c core.quotepath=false "$@"
}

canonical=/home/runner/work/hugr-orchestra/hugr-orchestra
guard=d9785b747627c52e97b7647e94872973fb840c80
source=packages/tui/src/util/error.ts
tests=packages/tui/test/util/error.test.ts
source_blob=e1efeec56ffc06ecfadfd902911f1a42d6de13fd
test_blob=58d6e3c06a221e6ff4cdde12e36c7f2bdaa92e17
fixture_dir=modules/maestro/coordination/test/fixture
driver=$fixture_dir/verify-sol-materialization-raw-blobs.sh
verifier=$fixture_dir/verify-sol-materialization.ts
driver_path=$(realpath -e -- "${BASH_SOURCE[0]}")

[[ -d $canonical && $(read_git -C "$runtime" rev-parse --show-toplevel) == "$runtime" &&
  $(read_git -C "$runtime" rev-parse --verify 'HEAD^{commit}') == "$runtime_sha" ]] ||
  fail 'The runtime must be the exact authorized checkout and the canonical mountpoint must exist.'
runtime_status=$(read_git -C "$runtime" status --porcelain=v1 --untracked-files=all --ignore-submodules=none)
[[ -z $runtime_status ]] || fail 'The runtime checkout must be clean before the hosted control.'
for pinned in "$driver" "$verifier"; do
  file=$runtime/$pinned
  [[ $pinned != "$driver" ]] || file=$driver_path
  [[ $(read_git hash-object --no-filters -- "$file") == "$(read_git -C "$runtime" rev-parse --verify "$runtime_sha:$pinned")" ]] ||
    fail "Installed runtime script differs from its exact Git blob: $pinned"
done
driver_sha=$(sha256sum < "$driver_path")
verifier_sha=$(sha256sum < "$runtime/$verifier")
[[ $(read_git -C "$case_repo" rev-parse --verify "$case_head^{tree}") == "$case_tree" ]] ||
  fail 'The pinned case tree does not match the case commit.'
read_git -C "$case_repo" merge-base --is-ancestor "$guard" "$case_head" ||
  fail 'The actual guard commit must be an ancestor of the pinned case.'
case_objects=$(read_git -C "$case_repo" rev-parse --path-format=absolute --git-path objects)
[[ -d $case_objects ]] || fail 'The case Git object store is unavailable.'

bwrap_bin=$(command -v bwrap) || fail 'The raw-blob controls require bubblewrap.'
bun_bin=$(realpath -e -- "$(command -v bun)") || fail 'The raw-blob controls require installed Bun.'
omni_addon=$(realpath -e -- "${HUGR_OMNI_ADDON:?Install the hosted Omni addon first.}")
omni_supervisor=$(realpath -e -- "${HUGR_OMNI_SUPERVISOR:?Install the hosted Omni supervisor first.}")
[[ -f $omni_addon && -x $omni_supervisor ]] || fail 'The hosted Omni binaries are unavailable.'

scratch=$(mktemp -d "${RUNNER_TEMP:?}/sol-materialization-raw.XXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
mkdir "$scratch/runtime" "$scratch/source-objects" "$scratch/controls"
touch "$scratch/omni.node" "$scratch/omni-supervisor" "$scratch/bun"
manifest=$scratch/controls/manifest.json
python3 - "$manifest" "$case_head" "$case_tree" "$guard" "$source_blob" "$test_blob" "$canonical" <<'PY'
import json, sys
from pathlib import Path

manifest, head, tree, guard, source, tests, worktree = sys.argv[1:]
Path(manifest).write_text(json.dumps(dict(
    head=head, tree=tree, guardBase=guard, originalSource=source,
    originalTest=tests, worktree=worktree,
)))
PY

require_pre_store_refusal() {
  local name=$1 fixture=$2 candidate_manifest=$3 refusal=$4 status=0
  local authoring=$scratch/controls/missing-$name-authoring
  local native=$scratch/controls/missing-$name-native.sqlite
  local out=$scratch/controls/$name.stdout err=$scratch/controls/$name.stderr
  # Canonical is masked inside the sandbox. Bind the original object directory at a different
  # stable path rather than leaving this fixture's alternate pointing back into its own .git.
  printf '%s\n' "$scratch/source-objects" > "$fixture/.git/objects/info/alternates"
  [[ ! -e $authoring && ! -e $native ]]
  "$bwrap_bin" --unshare-all --unshare-user --disable-userns --die-with-parent --new-session --cap-drop ALL \
    --ro-bind / / --dev /dev --proc /proc --perms 1777 --tmpfs /dev/shm \
    --ro-bind "$runtime" "$scratch/runtime" --ro-bind "$case_objects" "$scratch/source-objects" \
    --ro-bind "$omni_addon" "$scratch/omni.node" --ro-bind "$omni_supervisor" "$scratch/omni-supervisor" \
    --ro-bind "$bun_bin" "$scratch/bun" --bind "$scratch/controls" "$scratch/controls" \
    --ro-bind "$fixture" "$canonical" --clearenv --setenv PATH /usr/bin:/bin \
    --setenv HOME /dev/shm --setenv TMPDIR /dev/shm --setenv GIT_OPTIONAL_LOCKS 0 \
    --setenv GITHUB_ACTIONS true --setenv RUNNER_OS Linux --setenv GITHUB_RUN_ID "$GITHUB_RUN_ID" \
    --setenv GITHUB_RUN_ATTEMPT "$GITHUB_RUN_ATTEMPT" --setenv ORCHESTRA_REVIEW_CI_JOB_ID "$ORCHESTRA_REVIEW_CI_JOB_ID" \
    --setenv ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER strict --setenv HUGR_OMNI_ADDON "$scratch/omni.node" \
    --setenv HUGR_OMNI_SUPERVISOR "$scratch/omni-supervisor" \
    --chdir "$scratch/runtime/modules/maestro/coordination" -- "$scratch/bun" --no-env-file "$scratch/runtime/$verifier" \
    "$candidate_manifest" "$authoring" "$native" "$plan" "$session" > "$out" 2> "$err" || status=$?
  printf '%s\n' "$case_objects" > "$fixture/.git/objects/info/alternates"
  if [[ $status != 1 || -s $out ]] ||
     ! grep -Eq "AssertionError( \\[ERR_ASSERTION\\])?: $refusal([[:space:]]|$)" "$err" ||
     compgen -G "$scratch/controls/missing-$name-*" > /dev/null; then
    sed -n '1,35p' "$err" >&2
    fail "The installed verifier did not refuse $name before accessing either store."
  fi
}

checkout_fixture() {
  local fixture=$1
  read_git init -q "$fixture"
  printf '%s\n' "$case_objects" > "$fixture/.git/objects/info/alternates"
  verifier_git -C "$fixture" -c advice.detachedHead=false checkout --quiet --detach "$case_head"
}

qualify_raw_blob() {
  local name=$1 target=$2 unchanged=$3 expected=$4 other_blob=$5
  local fixture=$scratch/$name checkout_status filtered filtered_default raw ordinary original_pins_unchanged=false
  local refusal=${6:-The checkout does not contain the original file bytes}
  checkout_fixture "$fixture"
  for revision in HEAD "$guard"; do
    [[ $(read_git -C "$fixture" rev-parse --verify "$revision:$target") == "$expected" &&
      $(read_git -C "$fixture" rev-parse --verify "$revision:$unchanged") == "$other_blob" ]] ||
      fail 'One of the original tracked blobs does not agree with the case and guard.'
  done
  [[ $(read_git -C "$fixture" hash-object --no-filters -- "$target") == "$expected" ]] ||
    fail "The disposable file does not start with original LF bytes: $target"

  read_git -C "$fixture" config --local core.autocrlf true
  # Let Git produce the valid CRLF checkout and record its stat data. An out-of-band rewrite
  # can leave status reporting a size change even when the filtered content hash is unchanged.
  # The path attribute preserves normalization even under GitCli's core.autocrlf=false override.
  printf '%s text eol=crlf\n' "$target" > "$fixture/.git/info/attributes"
  rm -- "$fixture/$target"
  verifier_git -C "$fixture" checkout-index --index -- "$target"
  [[ $(verifier_git -C "$fixture" rev-parse --verify ":$target") == "$expected" ]] ||
    fail "The index must retain the original object after CRLF checkout: $target"
  read_git -C "$fixture" cat-file blob "$expected" | python3 -c '
from pathlib import Path
import sys

original = sys.stdin.buffer.read()
if b"\n" not in original or b"\r" in original or Path(sys.argv[1]).read_bytes() != original.replace(b"\n", b"\r\n"):
    raise SystemExit("Expected only LF-to-CRLF conversion of the original blob")
' "$fixture/$target"

  checkout_status=$(read_git -C "$fixture" status --porcelain=v1 --untracked-files=all --ignore-submodules=none)
  [[ -z $checkout_status ]] || fail "The converted path must remain clean under normal Git status: $target"
  checkout_status=$(verifier_git -C "$fixture" status --porcelain=v1 --untracked-files=all --ignore-submodules=none)
  [[ -z $checkout_status ]] || fail "The converted path must remain clean under the verifier's Git settings: $target"
  ordinary=$(read_git -C "$fixture" hash-object --path="$target" -- "$target")
  filtered=$(verifier_git -C "$fixture" hash-object --path="$target" -- "$target")
  filtered_default=$(verifier_git -C "$fixture" hash-object -- "$target")
  raw=$(read_git -C "$fixture" hash-object --no-filters -- "$target")
  [[ $ordinary == "$expected" && $filtered == "$expected" && $filtered_default == "$expected" && $raw != "$expected" &&
    $(read_git -C "$fixture" hash-object --no-filters -- "$unchanged") == "$other_blob" ]] ||
    fail "The control needs an isolated raw-only mismatch: $target"
  if [[ $target != "$source" && $target != "$tests" ]]; then
    [[ $(read_git -C "$fixture" hash-object --no-filters -- "$source") == "$source_blob" &&
      $(read_git -C "$fixture" hash-object --no-filters -- "$tests") == "$test_blob" ]] ||
      fail 'The unrelated content control must preserve both original files.'
    original_pins_unchanged=true
  fi

  require_pre_store_refusal "$name" "$fixture" "$manifest" "$refusal"
  python3 - "$scratch/controls/$name.json" "$target" "$expected" "$filtered" "$raw" "$refusal" "$original_pins_unchanged" <<'PY'
import json, sys
from pathlib import Path

output, file, expected, filtered, raw, refusal, original_pins_unchanged = sys.argv[1:]
Path(output).write_text(json.dumps(dict(
    path=file, trackedBlob=expected, normalizedWorkingBlob=filtered, rawWorkingBlob=raw,
    gitCliStatusClean=True, verifierExit=1, verifierRefusal=refusal,
    missingStoresUncreated=["authoring", "native"], originalPinsUnchanged=original_pins_unchanged == "true",
)))
PY
}

qualify_masked_blob() {
  local flag=$1 tag=$2 fixture=$scratch/$1 file=README.md status expected raw
  local refusal='Canonical checkout contains assume-unchanged or skip-worktree index entries'
  checkout_fixture "$fixture"
  expected=$(read_git -C "$fixture" rev-parse "HEAD:$file")
  read_git -C "$fixture" update-index "--$flag" -- "$file"
  printf '\nDisposable hidden worktree drift.\n' >> "$fixture/$file"
  status=$(verifier_git -C "$fixture" status --porcelain=v1 --untracked-files=all --ignore-submodules=none)
  raw=$(read_git -C "$fixture" hash-object --no-filters -- "$file")
  [[ -z $status && $raw != "$expected" && $(read_git -C "$fixture" ls-files -v -- "$file") == "$tag $file" &&
    $(read_git -C "$fixture" rev-parse ":$file") == "$expected" &&
    $(read_git -C "$fixture" hash-object --no-filters -- "$source") == "$source_blob" &&
    $(read_git -C "$fixture" hash-object --no-filters -- "$tests") == "$test_blob" ]] ||
    fail "The $flag control must hide an unrelated raw change while the two original files stay exact."
  require_pre_store_refusal "$flag" "$fixture" "$manifest" "$refusal"
  python3 - "$scratch/controls/$flag.json" "$flag" "$file" "$expected" "$raw" "$refusal" <<'PY'
import json, sys
from pathlib import Path

output, flag, path, expected, raw, refusal = sys.argv[1:]
Path(output).write_text(json.dumps(dict(indexFlag=flag, path=path, trackedBlob=expected, rawWorkingBlob=raw,
    gitCliStatusClean=True, originalPinsUnchanged=True, verifierExit=1, verifierRefusal=refusal,
    missingStoresUncreated=["authoring", "native"])))
PY
}

qualify_manifest_pin() {
  local key=$1 wrong=$2 refusal=$3 fixture=$scratch/pin-fixture
  local output=$scratch/controls/$key.json input=$scratch/controls/$key-manifest.json
  python3 - "$manifest" "$input" "$key" "$wrong" <<'PY'
import json, sys
from pathlib import Path

original, dest, key, wrong = sys.argv[1:]
Path(dest).write_text(json.dumps({**json.loads(Path(original).read_text()), key: wrong}))
PY
  require_pre_store_refusal "$key" "$fixture" "$input" "$refusal"
  python3 - "$output" "$key" "$wrong" "$refusal" <<'PY'
import json, sys
from pathlib import Path

output, key, wrong, refusal = sys.argv[1:]
Path(output).write_text(json.dumps(dict(manifestPin=key, substitutedObject=wrong, verifierExit=1,
    verifierRefusal=refusal, missingStoresUncreated=["authoring", "native"])))
PY
}

qualify_raw_blob source "$source" "$tests" "$source_blob" "$test_blob"
qualify_raw_blob test "$tests" "$source" "$test_blob" "$source_blob"
readme_blob=$(read_git -C "$case_repo" rev-parse --verify "$case_head:README.md")
qualify_raw_blob unrelated-raw README.md "$source" "$readme_blob" "$source_blob" 'Canonical checkout tracked raw bytes differ at README.md'
qualify_masked_blob assume-unchanged h
qualify_masked_blob skip-worktree S
checkout_fixture "$scratch/pin-fixture"
qualify_manifest_pin originalSource "$test_blob" 'Manifest original source blob does not match the pin'
qualify_manifest_pin originalTest "$source_blob" 'Manifest original test blob does not match the pin'
qualify_manifest_pin guardBase "$case_head" 'Manifest guard base does not match the pin'
python3 - "$runtime_sha" "$case_head" "$case_tree" "$guard" "${driver_sha%% *}" "${verifier_sha%% *}" \
  "$scratch/controls/source.json" "$scratch/controls/test.json" "$scratch/controls/unrelated-raw.json" \
  "$scratch/controls/assume-unchanged.json" "$scratch/controls/skip-worktree.json" \
  "$scratch/controls/originalSource.json" "$scratch/controls/originalTest.json" "$scratch/controls/guardBase.json" <<'PY'
import json, os, sys
from pathlib import Path

runtime, head, tree, guard, driver, verifier, *outputs = sys.argv[1:]
print(json.dumps(dict(
    result="RAW_WORKTREE_BLOBS_REFUSED_BEFORE_STORE_ACCESS",
    scope="disposable-hosted-checkout-only",
    runtimeHead=runtime, caseHead=head, caseTree=tree, guardBase=guard,
    driverSHA256=driver, verifierSHA256=verifier,
    controls=[json.loads(Path(output).read_text()) for output in outputs[:2]],
    additionalPreStoreControls=[json.loads(Path(output).read_text()) for output in outputs[2:]],
    actions=dict(run=os.environ["GITHUB_RUN_ID"], job=os.environ["ORCHESTRA_REVIEW_CI_JOB_ID"],
                 attempt=os.environ["GITHUB_RUN_ATTEMPT"]),
)))
PY
