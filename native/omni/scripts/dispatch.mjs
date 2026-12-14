// Diagnostic only. All six permutations of normal, excluding CPU 0 and excluding CPU 3.
// Only investigate further if excluding 0 beats both alternatives on sixth PID >3ms counts,
// all-position >3ms counts and does not raise batch p95 vs normal on either host. No K4 verdict.
import { prepareInputs } from "./k4-agent-inputs.mjs";
import { settle } from "./k4-isolation.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpus, release } from "node:os";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
const env = { ...process.env, GIT_OPTIONAL_LOCKS:"0", GIT_TERMINAL_PROMPT:"0" };
assert.equal(env.GITHUB_RUN_ATTEMPT, "1");
assert.equal(process.arch,"x64");
assert.equal(process.platform,"win32");
assert.equal(cpus().length,4);
const out = resolve("qa/out/dispatch");
mkdirSync(out,{recursive:true});
const {commands,expected,git,commits}=prepareInputs(process.cwd(),env.RUNNER_TEMP,env);
const config = resolve(out,"inputs.json");
writeFileSync(config,JSON.stringify({phase:"control",mode:"parallel",commands,expected}),{flag:"wx"});
const binary = resolve("target/release/omni-qa.exe");
const hash = path=>createHash("sha256").update(readFileSync(path)).digest("hex");
const order = [0,14,7, 14,7,0, 7,0,14, 7,14,0, 0,7,14, 14,0,7];
const info = { diagnosticOnly:true,head:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,kernel:release(),image:env.ImageVersion,
  git,commits,gitHash:hash(git),bin:hash(binary),input:hash(config),
  cpus:cpus().map(c=>c.model),order,setup:[],blocks:[] };
const save=()=>writeFileSync(resolve(out,"trace.json"),JSON.stringify(info,null,2));
assert.equal(info.bin,"e56207e2d305a1d1bcef6f93b7b8e07c1c3aa75ba25afb99ae50794d8e6d6684");
assert.equal(info.gitHash,"e7a4965b06aa75ac8f1ed6799e19567c30a268e4f12412e748d162c04414d0f0");
save();
await settle(info.setup);
for (const [i,mask] of order.entries()) {
  const prefix=resolve(out,"block"+i);
  const before=Date.now();
  const r=spawnSync("python",["scripts/trace.py",prefix+".cpu",binary,"k4-agent",config],
    {env:{...env,TRACE_MASK:String(mask)},encoding:"utf8",timeout:120000,maxBuffer:4*1024*1024});
  const after=Date.now();
  writeFileSync(prefix+".jsonl",r.stdout??"",{flag:"wx"});
  assert.equal(r.status,0,r.error?.message??r.stderr);
  const rows=r.stdout.trim().split("\n").map(s=>JSON.parse(s));
  assert.equal(rows.length,65);
  assert(rows.pop().end);
  for (const [j,row] of rows.entries()) {
    assert.equal(row.pair,Math.floor(j/2));
    assert.equal(row.arm,["probe","std","std","probe"][j%4]);
    assert(row.matched && row.pidNs.length===10 && row.dispatch.length===10);
    assert(row.pidNs.every(ns=>ns>0) && row.totalNs>=row.pidNs.reduce((a,b)=>a+b));
    for (const [a,b,count,cycles] of row.dispatch) {
      assert(a>=0 && b>=0 && a<4 && b<4 && count>=0 && cycles>0);
      if(mask) assert((mask & (1<<a)) && (mask & (1<<b)));
    }
  }
  const cpu=JSON.parse(readFileSync(prefix+".cpu","utf8"));
  info.blocks.push({i,mask,before,after,cpu,hash:hash(prefix+".jsonl")});
  console.log({i,mask,cpu});
  save();
}
assert.equal(info.bin,hash(binary));
assert.equal(info.gitHash,hash(git));
assert.equal(info.input,hash(config));
