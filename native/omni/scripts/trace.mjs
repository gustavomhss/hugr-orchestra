// Disposable attribution study, std only. No K4 verdict.
import { prepareInputs } from "./k4-agent-inputs.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpus, loadavg } from "node:os";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
const env = { ...process.env, GIT_OPTIONAL_LOCKS:"0", GIT_TERMINAL_PROMPT:"0" };
assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
assert.equal(env.GIT_CONFIG_COUNT,undefined);
const win = process.platform === "win32";
assert.equal(process.arch,win?"x64":"arm64");
const mode = win ? "parallel" : "series";
const out = resolve("qa/out/probe");
mkdirSync(out,{recursive:true});
const {commands,expected,git,commits}=prepareInputs(process.cwd(),env.RUNNER_TEMP,env);
const config = resolve(out,"inputs.json");
writeFileSync(config,JSON.stringify({phase:"control",mode,commands,expected}),{flag:"wx"});
const target = win ? ["target/release/omni-qa.exe","k4-agent"] : [process.execPath,"scripts/node-trace.mjs"];
const order = [0,1,1,0,1,0,0,1,1,0,0,1,0,1,1,0];
const info = { diagnosticOnly:true,head:env.GITHUB_SHA,run:env.GITHUB_RUN_ID,mode,git,commits,
  gitHash:createHash("sha256").update(readFileSync(git)).digest("hex"),
  cpus:cpus().map(c=>c.model),order,blocks:[] };
const snap=()=>({at:Date.now(),load:loadavg(),ticks:cpus().map(c=>c.times)});
for (const [i,treatment] of order.entries()) {
  const prefix=resolve(out,"block"+i);
  const profile=treatment?{...env,GIT_CONFIG_COUNT:"1",GIT_CONFIG_KEY_0:"grep.threads",GIT_CONFIG_VALUE_0:"1"}:env;
  const before=snap();
  const r=spawnSync(win?"python":"python3",["scripts/trace.py",prefix+".cpu",...target,config],
    {env:profile,encoding:"utf8",timeout:120000,maxBuffer:4*1024*1024});
  const after=snap();
  writeFileSync(prefix+".jsonl",r.stdout??"",{flag:"wx"});
  assert.equal(r.status,0,r.error?.message??r.stderr);
  const rows=r.stdout.trim().split("\n").map(s=>JSON.parse(s));
  assert.equal(rows.length,65);
  assert(rows.pop().end);
  assert(rows.every(row=>row.matched && row.pidNs.length===10 && (win?row.cycles:row.completeNs).length===10));
  info.blocks.push({i,treatment,before,after,cpu:JSON.parse(readFileSync(prefix+".cpu","utf8"))});
  writeFileSync(resolve(out,"trace.json"),JSON.stringify(info));
}
