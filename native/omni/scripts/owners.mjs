// Diagnostic only. Predeclared ABBA, two 512-batch observations per environment.
// Reject a general change unless BOTH machines see fewer >3 ms calls across all
// positions, no increase at 5 or 6, and no increase in the p95 of the full batch.
// Each trace must be complete. Never use these times as calibration or margin.
import assert from "node:assert/strict";
import {execFileSync,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {createReadStream,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {createInterface} from "node:readline";
import {cpus,release} from "node:os";
import {dirname,join,resolve} from "node:path";
import {prepareInputs} from "./k4-agent-inputs.mjs";
import {settle} from "./k4-isolation.mjs";
import {correlate} from "./schedule.mjs";

const original={...process.env,GIT_OPTIONAL_LOCKS:"0",GIT_TERMINAL_PROMPT:"0"};
assert.equal(original.GITHUB_RUN_ATTEMPT,"1");
assert.equal(process.arch,"x64");
assert.equal(process.platform,"win32");
assert.equal(cpus().length,4);
const out=resolve("qa/out/owners");
mkdirSync(out,{recursive:true});
const {commands,expected,git,commits}=prepareInputs(process.cwd(),original.RUNNER_TEMP,original);
const config=resolve(out,"inputs.json");
writeFileSync(config,JSON.stringify({phase:"control",mode:"parallel",commands,expected}),{flag:"wx"});
const binary=resolve("target/release/omni-qa.exe");
const tool=resolve("target/release/switches.exe");
const hash=path=>createHash("sha256").update(readFileSync(path)).digest("hex");
const identity=()=>({gitHash:hash(git),bin:hash(binary),tool:hash(tool),input:hash(config)});
const initial=identity();
assert.equal(initial.bin,"93d1c3cda38effa1bb80200a02b12551b1d68bb021bc1aa74814c49ad36aabef");
assert.equal(initial.tool,"17418cf44655ec12bbfd1accd706d8720a0aacd85e36b3b27f5721d0bdb47f79");
assert.equal(initial.gitHash,"e7a4965b06aa75ac8f1ed6799e19567c30a268e4f12412e748d162c04414d0f0");
const root=process.env.SystemRoot;
assert(root);
const keys=/^(?:RUNNER_TRACKING_ID|ALLUSERSPROFILE|APPDATA|CommonProgramFiles.*|COMPUTERNAME|COMSPEC|HOMEDRIVE|HOMEPATH|HOME|LANG.*|LC_.*|LOCALAPPDATA|NUMBER_OF_PROCESSORS|OS|PATHEXT|PROCESSOR_.*|PROGRAMDATA|PROGRAMFILES.*|PUBLIC|SYSTEMDRIVE|SYSTEMROOT|TEMP|TMP|TMPDIR|TZ|USERDOMAIN|USERNAME|USERPROFILE|WINDIR|XDG_.*|GIT_.*|MSYSTEM.*|MSYS.*|TERM)$/i;
const clean=Object.fromEntries(Object.entries(original).filter(([key])=>keys.test(key)));
clean.PATH=[dirname(git),resolve(dirname(git),"../../usr/bin"),join(root,"System32"),root].join(";");
function size(env) {
  return {variables:Object.keys(env).length,utf16:1+Object.entries(env).reduce((n,[k,v])=>n+k.length+v.length+2,0)};
}
assert(size(clean).utf16<size(original).utf16);
for (const env of [original,clean]) {
  for (const [i,{program,args,cwd}] of commands.entries()) {
    const r=spawnSync(program,args,{env,cwd,timeout:30000,windowsHide:true,maxBuffer:4*1024*1024});
    assert(!r.error && r.status===expected[i].code && r.stdout.equals(Buffer.from(expected[i].stdout)) &&
      r.stderr.equals(Buffer.from(expected[i].stderr)),"different reference output for command "+i);
  }
}
const info={diagnosticOnly:true,head:original.GITHUB_SHA,run:original.GITHUB_RUN_ID,kernel:release(),
  image:original.ImageVersion,git,commits,...initial,cpus:cpus().map(c=>c.model),blocks:[],
  environments:{original:size(original),clean:size(clean)},order:["original","clean","clean","original"]};
const save=()=>writeFileSync(resolve(out,"trace.json"),JSON.stringify(info,null,2));
const call=(...args)=>execFileSync(tool,args,{encoding:"utf8",timeout:120000,stdio:["ignore","pipe","inherit"]});
const consume=(src,dest)=>Number(call("consume",src,dest).trim());
const temp=mkdtempSync(resolve(original.RUNNER_TEMP,"switches-"));
const file=(n,ext)=>resolve(out,n+"."+ext);
const saveLines=(n,ext,rows)=>{
  const path=file(n,ext);
  writeFileSync(path,rows.map(r=>JSON.stringify(r)).join("\n")+"\n",{flag:"wx"});
  return hash(path);
};

async function observe(n,env,block) {
  const log=resolve(temp,n+".etl");
  const table=resolve(temp,n+".txt");
  await settle(block.setup);
  save();
  call("start",log);
  let r;
  try {
    r=spawnSync(binary,["k4-agent",config],{env,encoding:"utf8",timeout:240000,maxBuffer:8*1024*1024});
  } finally {
    call("stop",log);
  }
  const raw=file(n,"batches.jsonl");
  writeFileSync(raw,r.stdout??"",{flag:"wx"});
  block.raw=hash(raw);
  block.after=identity();
  save();
  assert.deepEqual(initial,block.after);
  assert.equal(r.status,0,r.error?.message??r.stderr);
  const rows=r.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.equal(rows.length,513);
  assert(rows.pop().end);
  const {tid,host}=rows[0];
  const hz=consume(log,table);
  assert.equal(hz,info.check.hz);
  const switches=[];
  const audit=[];
  const lo=rows[0].events[0][0],hi=rows.at(-1).events.at(-1)[1];
  for await (const line of createInterface({input:createReadStream(table)})) {
    const v=line.split(" ").map(Number);
    assert(v.length===10 && v.every(Number.isSafeInteger));
    const [at,cpu,from,p,to,q,reason,state,oldPriority,newPriority]=v;
    if(at>=lo && at<=hi) switches.push(v);
    if((from===tid && p===host) || (to===tid && q===host)) {
      audit.push([at,cpu,from===tid && p===host,to===tid && q===host,reason,state,oldPriority,newPriority]);
    }
  }
  // Preserve launcher-only transitions even outside measured intervals and even on failure.
  block.audit=saveLines(n,"timeline.jsonl",audit);
  save();
  switches.sort((a,b)=>a[0]-b[0]);
  const result=correlate(switches,rows,hz);
  block.totals=result.totals;
  block.slices=saveLines(n,"slices.jsonl",result.intervals);
  block.transitions=saveLines(n,"transitions.jsonl",result.transitions);
  block.faults=result.faults;
  console.log(n,block.name,block.totals);
  save();
  rmSync(log);
  rmSync(table);
}

try {
  save();
  const sample=resolve(temp,"check.etl"),sampleTable=resolve(temp,"check.txt");
  call("start",sample);
  let child;
  try { child=spawnSync(tool,["names"],{stdio:"ignore",timeout:10000}); }
  finally { call("stop",sample); }
  assert(child.status===0 && child.pid>0);
  const hz=consume(sample,sampleTable);
  assert(Number.isSafeInteger(hz) && hz>0);
  const lines=readFileSync(sampleTable,"utf8").trim().split("\n");
  assert(lines.some(s=>s.split(" ").length===10 && Number(s.split(" ")[5])===child.pid));
  info.check={hz,switches:lines.length};
  for(const [n,name] of info.order.entries()){
    const block={n,name,setup:[]};
    info.blocks.push(block);
    await observe(n,name==="clean"?clean:original,block);
  }
  info.final=identity();
  save();
  assert.deepEqual(info.final,initial);
  for(const {totals:t} of info.blocks) {
    assert(t.calls===5120 && t.matched>0 && t.unpaired===0 && t.errors===0 && t.matched===t.switched);
  }
} finally {
  rmSync(temp,{recursive:true,force:true});
}
