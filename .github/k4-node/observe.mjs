// One independent Windows diagnostic. No K4 workload runner, candidate, score or admission.
import assert from "node:assert/strict";
import {spawn, spawnSync} from "node:child_process";
import {once} from "node:events";
import {hrtime} from "node:process";
import {cpus} from "node:os";
import {createHash} from "node:crypto";
import {existsSync,mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {resolve,dirname,join} from "node:path";
import {prepareInputs} from "../../native/omni/scripts/k4-agent-inputs.mjs";
import {settle,snapshot} from "../../native/omni/scripts/k4-isolation.mjs";

const e=process.env;
assert.deepEqual([process.platform,process.arch,process.version,e.HOST_KIND,e.GITHUB_RUN_ATTEMPT],
  ["win32","x64","v22.23.5","github-hosted","1"]);
assert.equal(e.GITHUB_REPOSITORY,"gustavomhss/hugr-orchestra");
const env={...e,GIT_OPTIONAL_LOCKS:"0",GIT_TERMINAL_PROMPT:"0"};
const hash=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
const {commands,expected,git,commits}=prepareInputs(resolve("native/omni"),e.RUNNER_TEMP,env);
const versions=spawnSync(git,["--version"],{env,windowsHide:true,timeout:30000});
assert(versions.status===0 && versions.stdout.length && !versions.stderr.length);
const profile={eligible:false,kind:"Node Git lifecycle only",run:e.GITHUB_RUN_ID,head:e.GITHUB_SHA,
  attempt:e.GITHUB_RUN_ATTEMPT,instance:e.RUNNER_NAME,image:e.ImageOS,imageVersion:e.ImageVersion,
  cpu:[...new Set(cpus().map(x=>x.model.trim()))],nodeHash:hash(process.execPath),
  gitHash:hash(git),git:versions.stdout.toString().trim(),commits,setup:[]};
// Only compare the two previously observed binaries and their version controls.
const wrapper=["cmd","bin"].map(d=>join(dirname(git),"..","..",d,"git.exe"))
  .find(file=>existsSync(file) && hash(file)==="eb67dcd0f977339831558d5cbd0e8896c3b3b78eef50f707df403830e2c6e696");
assert(wrapper);
profile.paths=[git,wrapper];
profile.wrapperHash=hash(wrapper);
assert.equal(profile.gitHash,"e7a4965b06aa75ac8f1ed6799e19567c30a268e4f12412e748d162c04414d0f0");
assert.equal(profile.wrapperHash,"eb67dcd0f977339831558d5cbd0e8896c3b3b78eef50f707df403830e2c6e696");
assert.equal(profile.nodeHash,"247e9693d316da9857e44990e5e11709f596f18112251b8026ec6eed80bdf38a");
const order=[["full","wrapper","version","wrapperVersion"],["wrapper","wrapperVersion","full","version"],
  ["wrapperVersion","version","wrapper","full"],["version","full","wrapperVersion","wrapper"]];
const base=hrtime.bigint();
const now=()=>Number(hrtime.bigint()-base);
async function pipe(input) {
  const chunks=[];
  for await (const chunk of input) chunks.push(chunk);
  const bytes=Buffer.concat(chunks);
  return {bytes,at:now()};
}
async function finish(child,ts) {
  const [exit,out,err]=await Promise.all([once(child,"exit").then(([code,signal])=>({code,signal,at:now()})),
    pipe(child.stdout),pipe(child.stderr)]);
  return {exit,out,err,ts:{...ts,exit:exit.at,out:out.at,err:err.at,complete:now()}};
}
async function batch(round,mode) {
  const jobs=[];
  const start=now();
  for (const [i,{cwd,args}] of commands.entries()) {
    const argv=mode.toLowerCase().endsWith("version")?["--version"]:args;
    const exe=mode.startsWith("wrapper")?wrapper:git;
    const open=now();
    const child=spawn(exe,argv,{cwd,env,windowsHide:true,stdio:["ignore","pipe","pipe"]});
    const pid=now();
    assert(child.pid>0);
    jobs.push(finish(child,{i,open,pid}));
  }
  const ready=now();
  const outputs=await Promise.all(jobs);
  const end=now();
  const events=outputs.map(({exit,out,err,ts},i)=>{
    assert.equal(exit.code,0);
    assert.equal(exit.signal,null);
    assert.equal(err.bytes.length,0);
    assert(out.bytes.equals(mode.toLowerCase().endsWith("version")?versions.stdout:Buffer.from(expected[i].stdout)));
    assert(ts.open<=ts.pid && ts.pid<=ready && ready<=Math.min(ts.exit,ts.out,ts.err));
    assert(Math.max(ts.exit,ts.out,ts.err)<=ts.complete && ts.complete<=end);
    return ts;
  });
  const last=name=>Math.max(...events.map(t=>t[name]));
  const exit=last("exit");
  return {round,mode,start,elapsed:end-start,launch:ready-start,waitExit:exit-ready,afterExit:end-exit,
    pipesAfterExit:Math.max(0,last("out")-exit,last("err")-exit),events};
}
const records=[];
const folder="node-observation/";
mkdirSync(folder);
const save=(name,data)=>writeFileSync(folder+name,data,{flag:"wx"});
try {
  await settle(profile.setup);
  profile.before=snapshot();
  for(let round=0;round<120;round++) {
    for(const mode of order[round%order.length]) records.push(await batch(round,mode));
  }
  profile.after=snapshot();
  assert.equal(hash(git),profile.gitHash);
  assert.equal(hash(wrapper),profile.wrapperHash);
  assert.equal(records.length,480);
  profile.groups={};
  for(const mode of order[0]) {
    const rows=records.filter(r=>r.mode===mode);
    assert.equal(rows.length,120);
    assert(rows.every((r,i)=>r.round===i && r.launch+r.waitExit+r.afterExit===r.elapsed));
    const sorted=rows.toSorted((x,y)=>x.elapsed-y.elapsed);
    const avg=(a,key)=>a.reduce((s,r)=>s+r[key],0)/a.length;
    const delta=Object.fromEntries(["elapsed","launch","waitExit","afterExit","pipesAfterExit"]
      .map(key=>[key,avg(sorted.slice(113),key)-avg(sorted.slice(0,60),key)]));
    const lastExit=Array(10).fill(0);
    for(const r of rows) lastExit[r.events.reduce((a,b)=>a.exit>=b.exit?a:b).i]++;
    profile.groups[mode]={median:sorted[59].elapsed,p95:sorted[113].elapsed,
      pipesAfterExitP95:rows.map(x=>x.pipesAfterExit).sort((a,b)=>a-b)[113],delta,lastExit};
  }
  profile.complete=true;
} finally {
  save("events.jsonl",records.map(x=>JSON.stringify(x)).join("\n")+"\n");
  profile.hash=hash(folder+"events.jsonl");
  save("summary.json",JSON.stringify(profile,null,2)+"\n");
  console.log(profile.groups);
}
