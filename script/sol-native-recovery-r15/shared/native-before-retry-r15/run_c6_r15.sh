#!/usr/bin/env bash
# Prepared only. Run on the qualified Actions Linux host with its actual job/Omni environment.
set -euo pipefail
umask 077

if [[ $# != 4 ]]; then
  echo 'Usage: run_c6_r15.sh RECOVERY_ROOT REAL_PLAN_ID PRE_ADMISSION_SEQ REAL_CATALOG_CALL_EVENT_ID' >&2
  exit 2
fi
c6_root=$(realpath -e -- "$1")
c6_plan=$2
c6_after=$3
c6_call=$4
[[ $c6_plan =~ ^evt_maestro_plan_revision_[a-f0-9]{64}$ ]]
[[ $c6_after =~ ^[1-9][0-9]*$ && $c6_call =~ ^evt_[A-Za-z0-9_]+$ ]]
[[ $c6_after -eq 7704 ]]
[[ ${GITHUB_ACTIONS:-} == true && ${RUNNER_OS:-} == Linux ]]
: "${GITHUB_RUN_ID:?Supply the actual current Actions run ID}"
: "${GITHUB_RUN_ATTEMPT:?Supply the actual current Actions attempt}"
: "${HUGR_OMNI_ADDON:?Use the qualified host Omni environment}"
: "${HUGR_OMNI_SUPERVISOR:?Use the qualified host Omni environment}"
command -v bun >/dev/null
command -v strace >/dev/null
export ORCHESTRA_REVIEW_CI_JOB_ID
ORCHESTRA_REVIEW_CI_JOB_ID=$(cat "$c6_root/operator/actions-job-id")
[[ $ORCHESTRA_REVIEW_CI_JOB_ID =~ ^[1-9][0-9]*$ ]]
export GIT_OPTIONAL_LOCKS=0 ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER=strict
export ORCHESTRA_SOL_CATALOG_AFTER_SEQ="$c6_after"
export ORCHESTRA_SOL_CATALOG_CALL_EVENT="$c6_call"
unset ORCHESTRA_SOL_NATIVE_BINDING_NEGATIVE ORCHESTRA_SOL_NATIVE_SESSION_NEGATIVE ORCHESTRA_SOL_MATERIALIZATION_NEGATIVE
c6_runtime="$c6_root/runtime"
[[ $(git -C "$c6_runtime" rev-parse HEAD) == 541ca9da4779a96a11eb6e0df36ec3c9aaf14127 ]]
c6_fixture="$c6_runtime/modules/maestro/coordination/test/fixture"
python3 - "$c6_fixture" <<'PY'
import hashlib,pathlib,sys
root=pathlib.Path(sys.argv[1])
pins={
 'verify-sol-materialization-case.sh':'b77d34c80b4bbb77d56860ee8e7be9e0c253a86847908f00593c7b1abef44cca',
 'verify-sol-materialization.ts':'b0e728628af58761ca6b4ac00f650384e1a1695bc8ebefe8265c94f271f27557',
 'verify-sol-workflow-catalog.ts':'f00f47a5ee17eedebe074769c2d72841342f9cdf817efedb3fcbe47ba46d63bb',
 'verify-sol-materialization-artifact.py':'d8faae79aa2dc650de66dd09b2cc21cd27b70136f075e7c7c8c5410a70096883',
}
for name,wanted in pins.items():
 if hashlib.sha256((root/name).read_bytes()).hexdigest()!=wanted:
  raise SystemExit('Installed C6 source pin mismatch: '+name)
PY
c6_output=$(mktemp -d "$c6_root/operator/native-c2-round-r15/c6-output.XXXXXX")
c6_authoring=$(mktemp -d "$c6_root/operator/native-c2-round-r15/c6-authoring.XXXXXX")
trap 'rm -rf -- "$c6_authoring"' EXIT
cp -- "$c6_root/operator/native-c2-round-r15/c6/manifest.json" "$c6_output/manifest.json"
python3 - "$c6_root/data/orchestra/relay/6d2de99a197af9c167f4291bc31321b4dd341c0c/authoring.sqlite3" "$c6_authoring/authoring.sqlite3" <<'PY'
import pathlib,sqlite3,sys
source,target=map(pathlib.Path,sys.argv[1:])
with sqlite3.connect(source.as_uri()+'?mode=ro',uri=True,timeout=5) as original,sqlite3.connect(target) as copy:
 original.backup(copy)
 if copy.execute('PRAGMA quick_check').fetchone()!=('ok',):
  raise SystemExit('Authoring snapshot failed integrity readback')
PY
bash "$c6_fixture/verify-sol-materialization-case.sh" \
  "$c6_output/manifest.json" \
  6a7e94fe555c6a52f88a949d7572ab6b3d5ca34f \
  "$c6_authoring" "$c6_root/orchestra.sqlite" "$c6_plan" \
  ses_ddcdd167effe1eV28PIu3oGtEJ \
  > "$c6_output/readback.partial.json" 2> "$c6_output/stderr.log"
mv -- "$c6_output/readback.partial.json" "$c6_output/readback.json"
python3 - "$c6_output" "$c6_plan" "$c6_after" "$c6_call" <<'PY'
import hashlib,json,pathlib,sys
directory=pathlib.Path(sys.argv[1])
plan,after,call=sys.argv[2:]
raw=(directory/'readback.json').read_bytes()
result=json.loads(raw)
if (result.get('result'),result.get('nativePlanCompared'),result.get('nativeSessionCompared'))!=('PASS',plan,'ses_ddcdd167effe1eV28PIu3oGtEJ'):
 raise SystemExit('C6 returned no matching native positive receipt')
catalog=result['nativeCatalogDiscovery']
if (catalog['afterSeq'],catalog['callEventID'])!=(int(after),call):
 raise SystemExit('C6 returned different catalog pins')
(directory/'catalog-proof.json').write_text(json.dumps(catalog,ensure_ascii=False)+'\n')
print(json.dumps({'result':'PASS','nativePlanCompared':plan,'nativeSessionCompared':result['nativeSessionCompared'],'runtimeHead':result['manifestControl']['runtimeHead'],'readback':str(directory/'readback.json'),'readbackSHA256':hashlib.sha256(raw).hexdigest(),'catalogProof':str(directory/'catalog-proof.json')}))
PY
