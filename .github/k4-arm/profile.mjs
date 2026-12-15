// Stage-by-stage telemetry only. Never create a K4 receipt.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {resolve} from "node:path";
import {prepareInputs} from "../../native/omni/scripts/k4-agent-inputs.mjs";
import {snapshot,settle} from "../../native/omni/scripts/k4-isolation.mjs";

const e=process.env;
const hash=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
assert.deepEqual([e.GITHUB_RUN_ATTEMPT,e.HOST_KIND,process.arch,process.version],["1","github-hosted","arm64","v22.23.5"]);
assert.equal(process.platform,e.SYSTEM);
const bin=resolve("native/omni/target/release/arm_observe"+(process.platform==="win32"?".exe":""));
const env={...e,GIT_OPTIONAL_LOCKS:"0",GIT_TERMINAL_PROMPT:"0"};
const config=prepareInputs(resolve("native/omni"),e.RUNNER_TEMP,env);
const v=spawnSync(config.git,["--version"],{cwd:config.commands[0].cwd,env,timeout:30000});
assert(v.status===0 && !v.stderr.length && v.stdout.length);
config.version={code:0,stdout:[...v.stdout],stderr:[]};
const proof={kind:"diagnostic",eligible:false,run:e.GITHUB_RUN_ID,sha:e.GITHUB_SHA,attempt:e.GITHUB_RUN_ATTEMPT,
  platform:process.platform,arch:process.arch,image:e.ImageOS,imageVersion:e.ImageVersion,
  git:hash(config.git),binary:hash(bin),commits:config.commits,setup:[]};
mkdirSync("arm-profile");
const save=(file,data)=>writeFileSync("arm-profile/"+file,data,{flag:"wx"});
try {
  await settle(proof.setup);
  proof.before=snapshot();
  const child=spawnSync(bin,[],{input:JSON.stringify(config),encoding:"utf8",env,timeout:600000,maxBuffer:8*1024*1024});
  proof.after=snapshot();
  save("events.jsonl",child.stdout??"");
  if(child.error)throw child.error;
  assert.equal(child.status,0,child.stderr);
  assert.equal(child.stderr,"");
  assert.equal(hash(bin),proof.binary);
  assert.equal(hash(config.git),proof.git);
  proof.hash=hash("arm-profile/events.jsonl");
  const rows=child.stdout.trimEnd().split(/\r?\n/).map(x=>JSON.parse(x));
  assert.equal(rows.length,512);
  const groups={"10":[],"5":[],"1":[],version:[]};
  rows.forEach(({round,sample:s},i)=>{
    assert.equal(round,Math.floor(i/4));
    assert.equal(s.events.length,10);
    for(const [b,p,w,d] of s.events) assert(b<=p&&p<=w&&w<=d&&d<=s.elapsed);
    groups[s.version?"version":s.width].push({round,...s});
  });
  const rank=(list,p)=>list.toSorted((a,b)=>a-b)[Math.ceil(list.length*p)-1];
  proof.summary={};
  for(const [group,items] of Object.entries(groups)){
    assert.equal(items.length,128);
    assert(items.every((s,i)=>s.round===i));
    const parts=items.flatMap(s=>s.events.map(([b,p,w,d])=>[p-b,w-p,d-w,d-b]));
    const dist=x=>[.5,.95].map(q=>rank(x,q));
    proof.summary[group]={batch:dist(items.map(s=>s.elapsed)),parts:[0,1,2,3].map(i=>dist(parts.map(x=>x[i]))),
      byPosition:Array.from({length:10},(_,i)=>[0,1,2,3].map(j=>dist(parts.filter((_,k)=>k%10===i).map(x=>x[j]))))};
    const second=items.map(s=>s.events[5][1]-s.events[5][0]);
    console.log(JSON.stringify({group,batch:proof.summary[group].batch,parts:proof.summary[group].parts,second:dist(second)}));
  }
  proof.complete=true;
} finally {
  save("summary.json",JSON.stringify(proof,null,2)+"\n");
}
