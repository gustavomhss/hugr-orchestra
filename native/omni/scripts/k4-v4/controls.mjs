// Join the first v4 controls after all isolated replays. The caller supplies the
// attempt-one Actions job inventory and artifacts from this run only.
import assert from "node:assert/strict";
import {readFileSync, readdirSync, writeFileSync} from "node:fs";
import {join} from "node:path";
import {digest, targets} from "../lean-impact/verify.mjs";
import {capacity} from "./capacity.mjs";
import {leanReplay} from "./lean-replay.mjs";

const labels = {
  "darwin-x64":"macos-15-intel", "darwin-arm64":"macos-15", "linux-x64-gnu":"ubuntu-24.04",
  "win32-arm64-msvc":"windows-11-arm", "win32-x64-msvc":"windows-2022",
};
const {GITHUB_RUN_ID:run, GITHUB_SHA:head, GITHUB_RUN_ATTEMPT:attempt} = process.env;
assert.equal(attempt,"1");
assert.equal(process.env.GITHUB_REPOSITORY,"gustavomhss/hugr-orchestra");
const root = process.argv[2];
const read = (...path) => readFileSync(join(root,...path));
const json = (...path) => JSON.parse(read(...path));
const plan = capacity();
assert(plan.allFit);
const jobs = json("jobs.json");
const report = {schema:"omni-k4-v4-calibration", run, head, attempt, design:plan.design,
  protocol:digest(readFileSync(new URL("../../docs/k4-v4.md",import.meta.url))),
  technical:[], lean:[], errors:[], pass:false};
const ids = new Set(), unique = new Set();
const bindings = {};
function pin(target,key,hash) {
  assert.match(hash,/^[0-9a-f]{64}$/);
  const bound = bindings[target] ??= {};
  bound[key] ??= hash;
  assert.equal(hash,bound[key],"different " + key + " for " + target);
}
function sample(hash) {
  assert.match(hash,/^[0-9a-f]{64}$/);
  assert(!unique.has(hash),"duplicate observations");
  unique.add(hash);
}
function job(name,runner) {
  const matches = jobs.filter(j=>j.name===name);
  assert.equal(matches.length,1,"missing or duplicate job " + name);
  const [j] = matches;
  assert.deepEqual([String(j.run_id),j.head_sha,j.status,j.conclusion,j.runner_group_name],
    [run,head,"completed","success","GitHub Actions"],name);
  assert(j.labels.includes(runner) && Number.isSafeInteger(j.id) && !ids.has(j.id),name);
  ids.add(j.id);
  return j.id;
}
function technical(target,language,mode) {
  const cell = [target,language,mode].join("-");
  const folder = "k4-audit-control-"+cell;
  const origin = {kind:"control",cell,target,language,mode,head,run,attempt};
  const manifest = json(folder,"manifest.json");
  assert.deepEqual(manifest.origin,origin);
  assert.equal(manifest.protocol,report.protocol);
  assert.equal(manifest.design,report.design);
  assert.equal(manifest.samples,plan.cells.find(c=>c.cell===cell).pairs);
  assert.deepEqual(json(folder,"capacity.json"),plan);
  const {identity,parity,eligibleForCalibration,result} = json(folder,"audit.json");
  assert.deepEqual(identity.origin,origin);
  assert.equal(identity.manifest,digest(read(folder,"manifest.json")));
  const r = result.run;
  assert.equal(identity.result,digest(JSON.stringify(r,null,2)+"\n"));
  assert.deepEqual([r.samples,r.phase,r.language,r.mode,r.synthetic,r.status],
    [manifest.samples,"control",language,mode,undefined,0]);
  assert(eligibleForCalibration && result.pass && result.status==="pass" && r.pass && result.negative.pass);
  assert.equal(result.metrics.length,22);
  assert(result.metrics.every(m=>m.status==="pass" && m.high<=0 && m.bands.length===3));
  assert.equal(result.negative.metrics.filter(m=>m.status==="excess").length,4);
  assert.equal(r.result.negative.replayedSamples,manifest.samples);
  sample(r.rawHash);
  pin(target,"node",identity.host.node);
  pin(target,"qa",manifest.binary);
  pin(target,language==="rust"?"qa":"node",r.binaryHash);
  pin(target,"git",r.gitHash);
  pin(target,"commits",digest(JSON.stringify(r.commits)));
  pin(target,"reference",parity);
  const prefix = "K4 "+cell+" / ";
  const prepare = job(prefix+"prepare","ubuntu-24.04");
  const measure = job(prefix+"measure",labels[target]);
  const audit = job(prefix+"audit","ubuntu-24.04");
  report.technical.push({cell,prepare,measure,audit,samples:r.samples,hash:r.rawHash,host:identity.host,
    receipt:digest(read(folder,"audit.json"))});
}
function lean(target) {
  const result = leanReplay(join(root,"k4-lean-"+target),head);
  const r = result.run;
  assert.deepEqual([r.workflowSHA,r.run,r.target,r.phase],[head,run,target,"control"]);
  assert(result.pass && result.negative.pass && result.metrics.length===6);
  assert.equal(plan.cells.find(c=>c.cell===target+"-lean").pairs,1000);
  sample(r.rawHash);
  pin(target,"node",r.nodeHash);
  pin(target,"addon",r.addonHash);
  pin(target,"supervisor",r.supervisorHash);
  const measure = job("Lean "+target,labels[target]);
  report.lean.push({target,measure,hash:r.rawHash,host:r.cpu,metrics:result.metrics,negative:result.negative});
}
function check(cell,fn) {
  try { fn(); }
  catch (error) { report.errors.push({cell,error:error.message.slice(0,1000)}); }
}
for (const target of targets) {
  for (const lang of ["rust","node"]) for (const mode of ["parallel","series"]) {
    check([target,lang,mode].join("-"),()=>technical(target,lang,mode));
  }
  check(target+"-lean",()=>lean(target));
}
const entries = readdirSync(root).filter(n=>n.startsWith("k4-"));
report.bindings = bindings;
report.pass = !report.errors.length && entries.length===25 && report.technical.length===20 &&
  report.lean.length===5 && ids.size===65 && unique.size===25;
writeFileSync(join(root,"calibration.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log({technical:report.technical.length,leanFlows:3*report.lean.length,pass:report.pass,errors:report.errors});
assert(report.pass,"calibration incomplete or failed, do not start margin");
