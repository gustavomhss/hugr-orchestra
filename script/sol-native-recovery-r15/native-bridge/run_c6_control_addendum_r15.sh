#!/usr/bin/env bash
# Invoked only by the qualified control C6 caller after proof and adapter verification.
set -euo pipefail
umask 077
[[ $# == 7 ]] || { echo 'Usage: run_c6_control_addendum_r15.sh ROOT PLAN_ID CATALOG_CALL ADAPTER_FIXTURE DRIVER_SHA256 CASE_MANIFEST_SHA256 CATALOG_BEFORE_SEQUENCE' >&2; exit 2; }
root=$(realpath -e -- "$1")
plan=$2
call=$3
fixture=$(realpath -e -- "$4")
driver_sha=$5
manifest_sha=$6
catalog_before=$7
[[ $root == /home/runner/work/_temp/sol-native-recovery ]]
[[ $plan =~ ^evt_maestro_plan_revision_[a-f0-9]{64}$ && $call =~ ^evt_[A-Za-z0-9_]+$ && $driver_sha =~ ^[a-f0-9]{64}$ && $manifest_sha =~ ^[a-f0-9]{64}$ ]]
[[ $catalog_before =~ ^[1-9][0-9]*$ && $catalog_before -ge 7756 ]]
[[ $fixture == "$root"/operator/native-control-addendum-r15/c6-adapter/modules/maestro/coordination/test/fixture ]]
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == Linux ]]
: "${GITHUB_RUN_ID:?Actual run required}" "${GITHUB_RUN_ATTEMPT:?Actual attempt required}"
: "${HUGR_OMNI_ADDON:?Qualified Omni environment required}" "${HUGR_OMNI_SUPERVISOR:?Qualified Omni environment required}"
export ORCHESTRA_REVIEW_CI_JOB_ID
ORCHESTRA_REVIEW_CI_JOB_ID=$(cat "$root/operator/actions-job-id")
[[ $ORCHESTRA_REVIEW_CI_JOB_ID =~ ^[1-9][0-9]*$ ]]
export GIT_OPTIONAL_LOCKS=0 ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=strict
export ORCHESTRA_SOL_CATALOG_AFTER_SEQ="$catalog_before" ORCHESTRA_SOL_CATALOG_CALL_EVENT="$call"
export ORCHESTRA_SOL_C6_RUNTIME="$root/runtime"
unset ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE
[[ $(sha256sum < "$fixture/verify-sol-materialization-case.sh" | cut -d' ' -f1) == "$driver_sha" ]]
[[ $(sha256sum < "$root/operator/native-control-addendum-r15/c6-adapter/case-manifest.json" | cut -d' ' -f1) == "$manifest_sha" ]]
output=$(mktemp -d "$root/operator/native-control-addendum-r15/c6-output.XXXXXX")
authoring=$(mktemp -d "$root/operator/native-control-addendum-r15/c6-authoring.XXXXXX")
trap 'rm -rf -- "$authoring"' EXIT
cp -- "$root/operator/native-control-addendum-r15/c6-adapter/case-manifest.json" "$output/manifest.json"
python3 - "$root/data/orchestra/relay/6d2de99a197af9c167f4291bc31321b4dd341c0c/authoring.sqlite3" "$authoring/authoring.sqlite3" <<'PY'
import pathlib,sqlite3,sys
source,target=map(pathlib.Path,sys.argv[1:])
with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True,timeout=5) as original,sqlite3.connect(target) as copy:
 original.backup(copy)
 if copy.execute('PRAGMA quick_check').fetchone()!=('ok',):
  raise SystemExit('Authoring snapshot failed integrity readback')
PY
bash "$fixture/verify-sol-materialization-case.sh" "$output/manifest.json" \
  6a7e94fe555c6a52f88a949d7572ab6b3d5ca34f "$authoring" "$root/orchestra.sqlite" "$plan" \
  ses_ddcdd167effe1eV28PIu3oGtEJ > "$output/readback.partial.json" 2> "$output/stderr.log"
mv -- "$output/readback.partial.json" "$output/readback.json"
python3 - "$output" "$plan" "$call" "$driver_sha" "$catalog_before" <<'PY'
import hashlib,json,pathlib,sys
folder=pathlib.Path(sys.argv[1]);plan,call,driver,after=sys.argv[2:]
raw=(folder/'readback.json').read_bytes(); result=json.loads(raw)
if (result.get('result'),result.get('nativePlanCompared'),result.get('nativeSessionCompared')) != ('PASS',plan,'ses_ddcdd167effe1eV28PIu3oGtEJ'):
 raise SystemExit('C6 did not return the actual new native plan/session')
catalog=result['nativeCatalogDiscovery']
if (catalog['afterSeq'],catalog['callEventID']) != (int(after),call):
 raise SystemExit('C6 catalog binding differs')
print(json.dumps({'schema':'sol-control-addendum-c6-run-r15','result':'PASS','nativePlanCompared':plan,
 'nativeSessionCompared':result['nativeSessionCompared'],'catalogCallEventID':call,'adapterDriverSHA256':driver,
 'readback':str(folder/'readback.json'),'readbackSHA256':hashlib.sha256(raw).hexdigest()}))
PY
