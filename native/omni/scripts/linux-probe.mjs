import { prepareInputs } from "./k4-agent-inputs.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpus, availableParallelism } from "node:os";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" };
const out = resolve("qa/out/probe");
mkdirSync(out, {recursive:true});
const base = prepareInputs(process.cwd(), env.RUNNER_TEMP, env);
const isolated = { ...env, GIT_CONFIG_NOSYSTEM:"1", GIT_CONFIG_GLOBAL:"/dev/null",
  GIT_CONFIG_COUNT:"4", GIT_CONFIG_KEY_0:"grep.threads", GIT_CONFIG_VALUE_0:"1",
  GIT_CONFIG_KEY_1:"index.threads", GIT_CONFIG_VALUE_1:"1", GIT_CONFIG_KEY_2:"gc.auto", GIT_CONFIG_VALUE_2:"0",
  GIT_CONFIG_KEY_3:"maintenance.auto", GIT_CONFIG_VALUE_3:"false" };
const ram = prepareInputs(process.cwd(), "/dev/shm", isolated);
assert.deepEqual(ram.expected, base.expected);
const inputs = [base, base, ram];
const profiles = ["original", "git", "ram"];
const info = { cpus: cpus().map(c=>c.model), available: availableParallelism(), git:base.git,
  commits:base.commits, profiles, blocks:[], status:readFileSync("/proc/self/status","utf8").match(/^Cpus_allowed_list:.*$/m)[0] };
function snapshot() {
  return Object.fromEntries(["/proc/pressure/cpu","/proc/loadavg","/sys/fs/cgroup/cpu.stat","/sys/fs/cgroup/cpu.max"]
    .map((f)=>{try{return [f,readFileSync(f,"utf8")]}catch{return [f,null]}}));
}
// Symmetric order. Every block is recorded. These instrumented observations never enter K4.
for (const p of [0,1,2,2,1,0,1,2,0,0,2,1]) {
  const { commands, expected } = inputs[p];
  const file = resolve(out,"block" + info.blocks.length);
  writeFileSync(file+".json", JSON.stringify({mode:"parallel",phase:"control",commands,expected}));
  const before = snapshot();
  const r = spawnSync("target/release/omni-qa",["k4-agent",file+".json"],
    {env:p===0?env:isolated,encoding:"utf8",timeout:60_000,maxBuffer:4*1024*1024});
  const after = snapshot();
  writeFileSync(file+".jsonl",r.stdout??"");
  assert.equal(r.status,0,r.error?.message??r.stderr);
  const rows = r.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.equal(rows.length,129);
  assert(rows.pop().end);
  assert(rows.every(row=>row.matched && row.waitNs.length===10));
  info.blocks.push({profile:profiles[p],before,after});
  writeFileSync(out+"/linux.json",JSON.stringify(info));
}
