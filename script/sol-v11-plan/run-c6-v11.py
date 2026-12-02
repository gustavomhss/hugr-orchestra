"""Run the already pinned C6 driver once on its actual Actions host."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
from v11_plan_support import REMOTE_GUARD, guard_payload, checked_current_bindings, OLD_PLAN

p = argparse.ArgumentParser()
p.add_argument("--bindings", required=True, type=Path)
p.add_argument("--expected-seq", required=True, type=int)
p.add_argument("--source-directory", required=True, type=Path)
p.add_argument("--out", required=True, type=Path)
a = p.parse_args()
os.umask(0o077)
b = json.loads(a.bindings.read_text())
checked_current_bindings(b)
assert a.expected_seq > b["catalogAfterSeq"] >= 7494 and b["planRevisionID"] != OLD_PLAN
assert b["runtimeRevision"] == '541ca9da4779a96a11eb6e0df36ec3c9aaf14127'
assert b["sessionID"] == "ses_ddcdd167effe1eV28PIu3oGtEJ"
assert re.fullmatch(r"evt_maestro_plan_revision_[a-f0-9]{64}", b["planRevisionID"])
assert isinstance(b["catalogAfterSeq"], int) and b["catalogAfterSeq"] >= 7494
assert re.fullmatch(r"evt_[A-Za-z0-9_]+", b["catalogCallEventID"])
for key in ("hostRun", "hostJob", "hostAttempt"):
    assert str(b[key]).isdigit() and int(b[key]) > 0
files = {}
for name, sha in {
    "run-c6-binding-v11.sh": '6fb4fad5517561274d748c4db14390048e7d13ce5288a141dfbf9da92d9798f1',
    "c6-manifest-v11.json": "249e909847a7ec63415f978dce38634b1168c6daaaa04c9614355a0585858eea",
}.items():
    raw = (a.source_directory / name).read_bytes()
    assert hashlib.sha256(raw).hexdigest() == sha
    files[name] = base64.b64encode(raw).decode()
payload = {"bindings": b, "files": files, **guard_payload(b), "phase": "c6",
           "expectedSequence": a.expected_seq, "expectedPlan": b["planRevisionID"]}
remote = "\nimport base64,datetime,hashlib,json,os,pathlib,sqlite3,subprocess,sys\nos.umask(0o077)\nroot=pathlib.Path('/home/runner/work/_temp/sol-native-recovery')\npayload=json.load(sys.stdin); b=payload['bindings']\n__V11_GUARD__\nv11_preflight()\nassert (root/'runtime-ready').is_file()\nassert (root/'operator/actions-job-id').read_text().strip()==str(b['hostJob'])\nassert subprocess.check_output(['git','-C',str(root/'runtime'),'rev-parse','HEAD'],text=True).strip()==b['runtimeRevision']\nwith sqlite3.connect((root/'orchestra.sqlite').as_uri()+'?mode=ro',uri=True) as db:\n assert db.execute('SELECT count(*) FROM session_input WHERE promoted_seq IS NULL').fetchone()[0]==0\n assert db.execute('SELECT count(*) FROM event WHERE id=? AND aggregate_id=?',(b['planRevisionID'],b['sessionID'])).fetchone()[0]==1\nfor name,encoded in payload['files'].items():\n assert name in ('run-c6-binding-v11.sh','c6-manifest-v11.json')\n target=root/'operator'/name; raw=base64.b64decode(encoded,validate=True)\n if target.exists(): assert target.read_bytes()==raw\n else:\n  with target.open('xb') as output: output.write(raw)\nmarker=root/'operator/c6-v11-attempt.json'\nmeta={'runID':int(b['hostRun']),'jobID':int(b['hostJob']),'attempt':int(b['hostAttempt']),'planRevisionID':b['planRevisionID'],'catalogAfterSeq':b['catalogAfterSeq'],'catalogCallEventID':b['catalogCallEventID'],'startedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'state':'running'}\nv11_preflight()\nwith marker.open('x') as output:\n json.dump(meta,output); output.write('\\n'); output.flush(); os.fsync(output.fileno())\nenv=os.environ.copy()\nenv.update(PATH='/home/runner/.bun/bin:'+env.get('PATH',''),GITHUB_ACTIONS='true',RUNNER_OS='Linux',GITHUB_RUN_ID=str(b['hostRun']),GITHUB_RUN_ATTEMPT=str(b['hostAttempt']),HUGR_OMNI_ADDON=str(root/'runtime/native/omni/target/release/libhugr_omni_node.so'),HUGR_OMNI_SUPERVISOR=str(root/'runtime/native/omni/target/release/hugr-omni-supervisor'))\nr=subprocess.run(['bash',str(root/'operator/run-c6-binding-v11.sh'),str(root),b['planRevisionID'],str(b['catalogAfterSeq']),b['catalogCallEventID']],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=1500)\n(root/'operator/c6-v11-wrapper.stdout').write_bytes(r.stdout)\n(root/'operator/c6-v11-wrapper.stderr').write_bytes(r.stderr)\nmeta.update(state='passed' if r.returncode==0 else 'failed',returnCode=r.returncode,endedAt=datetime.datetime.now(datetime.timezone.utc).isoformat())\nmarker.write_text(json.dumps(meta)+'\\n')\nif r.returncode!=0:\n print(json.dumps({'ok':False,'attempt':meta,'stderr':r.stderr.decode(errors='replace')[-1500:],'outputs':[str(p) for p in (root/'operator').glob('c6-recovery-v11.*')]}))\nelse:\n result=json.loads(r.stdout)\n raw=pathlib.Path(result['readback']).read_bytes()\n assert hashlib.sha256(raw).hexdigest()==result['readbackSHA256']\n print(json.dumps({'ok':True,'attempt':meta,'result':result,'readbackB64':base64.b64encode(raw).decode()}))\n"
remote = remote.replace("__V11_GUARD__", REMOTE_GUARD, 1)
base = Path("/Users/gustavoschneiter/Documents/HuGR/orchestra-sol-native-return/operator-state")
a.out.mkdir(parents=True, exist_ok=True, mode=0o700)
with (a.out / "c6-transport.private.stderr").open("xb") as errors:
    bootstrap = ("import hashlib,io,json,sys\nx=json.load(sys.stdin)\np=x['program']\n" +
        "assert hashlib.sha256(p.encode()).hexdigest()==" + repr(hashlib.sha256(remote.encode()).hexdigest()) +
        "\nsys.stdin=io.StringIO(json.dumps(x['payload']))\nexec(compile(p,'<c6-v9>','exec'))\n")
    r = subprocess.run([str(base / "sol-ratified-ssh"), str(b["hostRun"]), shlex.join(["python3", "-c", bootstrap])],
                       input=json.dumps({'program': remote, 'payload': payload}).encode(), stdout=subprocess.PIPE, stderr=errors, timeout=1600)
assert r.returncode == 0, "C6 transport failed; reconcile remote marker before any retry"
v = json.loads(r.stdout)
if v["ok"]:
    raw = base64.b64decode(v.pop("readbackB64"), validate=True)
    assert hashlib.sha256(raw).hexdigest() == v["result"]["readbackSHA256"]
    with (a.out / "c6-readback.json").open("xb") as output:
        output.write(raw)
    b["c6ReadbackSHA256"] = v["result"]["readbackSHA256"]
    with (a.out / "actual-bindings.json").open("x") as output:
        json.dump(b, output, indent=2); output.write("\n")
with (a.out / "c6-result.json").open("x") as output:
    json.dump(v, output); output.write("\n")
print(json.dumps(v))
raise SystemExit(0 if v["ok"] else 1)
