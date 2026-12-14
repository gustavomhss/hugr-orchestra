// Standalone diagnostic only. No K4 scoring or candidate execution.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { cpus, release } from "node:os";
import { resolve } from "node:path";
import { prepareInputs } from "./k4-agent-inputs.mjs";
import { settle } from "./k4-isolation.mjs";

const env = { ...process.env, GIT_OPTIONAL_LOCKS:"0", GIT_TERMINAL_PROMPT:"0" };
assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
assert.equal(process.arch,"x64");
assert.equal(process.platform,"win32");
assert.equal(cpus().length,4);
const out = resolve("qa/out/owners");
mkdirSync(out,{recursive:true});
const {commands,expected,git,commits}=prepareInputs(process.cwd(),env.RUNNER_TEMP,env);
const config = resolve(out,"inputs.json");
writeFileSync(config,JSON.stringify({phase:"control",mode:"parallel",commands,expected}),{flag:"wx"});
const binary=resolve("target/release/omni-qa.exe");
const tool=resolve("target/release/switches.exe");
const hash=path=>createHash("sha256").update(readFileSync(path)).digest("hex");
const info={diagnosticOnly:true,head:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,kernel:release(),
  image:env.ImageVersion,git,commits,gitHash:hash(git),bin:hash(binary),tool:hash(tool),
  input:hash(config),cpus:cpus().map(c=>c.model),setup:[]};
assert.equal(info.bin,"93d1c3cda38effa1bb80200a02b12551b1d68bb021bc1aa74814c49ad36aabef");
assert.equal(info.tool,"17418cf44655ec12bbfd1accd706d8720a0aacd85e36b3b27f5721d0bdb47f79");
assert.equal(info.gitHash,"e7a4965b06aa75ac8f1ed6799e19567c30a268e4f12412e748d162c04414d0f0");
const save=()=>writeFileSync(resolve(out,"trace.json"),JSON.stringify(info,null,2));
const call=(...args)=>execFileSync(tool,args,{encoding:"utf8",timeout:120000,stdio:["ignore","pipe","inherit"]});
const names=()=>new Map(call("names").trim().split(/\r?\n/).map(line=>line.split(" ")));
const temp=mkdtempSync(resolve(env.RUNNER_TEMP,"switches-"));
const log=resolve(temp,"session.etl");
const table=resolve(temp,"cs.txt");
const raw=resolve(out,"batches.jsonl");
const events=resolve(out,"slices.jsonl");
save();
try {
  // Verify the full writer -> reader path before the workload. Separate short trace, no Git.
  const consume=(src,dest)=>Number(call("consume",src,dest).trim());
  const sample=resolve(temp,"check.etl");
  const sampleTable=resolve(temp,"check.txt");
  call("start",sample);
  let child;
  try { child=spawnSync(tool,["names"],{stdio:"ignore",timeout:10000}); }
  finally { call("stop",sample); }
  assert(child.status===0 && child.pid>0);
  const hz=consume(sample,sampleTable);
  assert(Number.isSafeInteger(hz) && hz>0);
  const lines=readFileSync(sampleTable,"utf8").trim().split("\n");
  assert(lines.some(s=>s.split(" ").length===10 && Number(s.split(" ")[5])===child.pid),"missing known PID");
  info.check={hz,switches:lines.length};
  const before=names();
  await settle(info.setup);
  save();
  call("start",log);
  let r;
  try {
    r=spawnSync(binary,["k4-agent",config],{env,encoding:"utf8",timeout:240000,maxBuffer:8*1024*1024});
  } finally {
    call("stop",log);
  }
  const after=names();
  writeFileSync(raw,r.stdout??"",{flag:"wx"});
  assert.equal(r.status,0,r.error?.message??r.stderr);
  info.raw=hash(raw);
  const rows=r.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.equal(rows.length,513);
  assert(rows.pop().end);
  const {tid,host}=rows[0];
  const launches=[];
  for(const [i,row] of rows.entries()) {
    assert(row.matched && row.host===host && row.tid===tid && row.events.length===10);
    assert.equal(row.pair,Math.floor(i/2));
    assert.equal(row.arm,["probe","std","std","probe"][i%4]);
    assert.equal(row.dispatch.length,10);
    assert.equal(row.pidNs.length,10);
    assert.equal(new Set(row.events.map(e=>e[2])).size,10);
    for(const [j,[start,end,pid]] of row.events.entries()) {
      assert(start>0 && end>start && pid>0 && start>(launches.at(-1)?.end??0));
      launches.push({i,j,start,end,pid,ns:row.pidNs[j]});
    }
  }
  info.hz=consume(log,table);
  assert.equal(info.hz,hz);
  assert(Number.isSafeInteger(info.hz) && info.hz>0);
  const switches=[];
  for await (const line of createInterface({input:createReadStream(table)})) {
    const values=line.split(" ").map(Number);
    assert(values.length===10 && values.every(Number.isSafeInteger));
    if(values[0]>=launches[0].start && values[0]<=launches.at(-1).end) switches.push(values);
  }
  switches.sort((a,b)=>a[0]-b[0]);
  // Only classify in-batch Git PIDs to avoid attributing an unrelated reused ID to a Git task.
  function classify(pid,point,launch) {
    if(pid===0) return "idle";
    if(pid===host) return "qa";
    if(pid===4294967295) return "unknown";
    const index=rows[launch.i].events.findIndex(([start,,p])=>start<=point && p===pid);
    if(index>=0) return "git-"+(index+1);
    const key=String(pid);
    const name=before.get(key);
    return name && after.get(key)===name ? "external/"+name : "unresolved";
  }
  let cursor=0;
  const intervals=[];
  const totals={matched:0,preempted:0,unpaired:0,calls:0,switches:switches.length};
  for(const launch of launches) {
    const {start,end,i,j}=launch;
    while(cursor<switches.length && switches[cursor][0]<start) cursor++;
    let away=null;
    const slices=[];
    for(;cursor<switches.length && switches[cursor][0]<=end;cursor++) {
      const [at,cpu,from,oldPid,to,pid,reason,state,oldPriority,newPriority]=switches[cursor];
      if(to===tid && pid===host) {
        if(!away) { totals.unpaired++; continue; }
        away.resume=at;
        away.returnCpu=cpu;
        slices.push(away);
        away=null;
      }
      if(from===tid && oldPid===host) {
        if(away) totals.unpaired++;
        away={at,cpu,reason,state,oldPriority,newPriority,next:classify(pid,at,launch),segments:[]};
      }
      if(away && away.cpu===cpu) away.segments.push([at,classify(pid,at,launch)]);
    }
    if(away) totals.unpaired++;
    totals.calls++;
    totals.matched+=slices.length;
    totals.preempted+=slices.filter(s=>s.reason===32).length;
    intervals.push({i,j,slices});
  }
  info.totals=totals;
  console.log(info);
  writeFileSync(events,intervals.map(row=>JSON.stringify(row)).join("\n")+"\n",{flag:"wx"});
  info.events=hash(events);
  save();
  assert(totals.calls===5120 && totals.matched>0 && totals.unpaired===0);
  assert.equal(hash(binary),info.bin);
  assert.equal(hash(tool),info.tool);
  assert.equal(hash(git),info.gitHash);
  assert.equal(hash(config),info.input);
} finally {
  rmSync(temp,{recursive:true,force:true});
}
