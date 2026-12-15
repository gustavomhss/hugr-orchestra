// Independent review of every receipt, without executing the measured workload.
import assert from "node:assert/strict";
import {appendFileSync,readFileSync,writeFileSync} from "node:fs";
import {digest,targets,lockHash} from "../lean-impact/verify.mjs";
import {capacity} from "./capacity.mjs";
import {control,source,protocol,design,runners} from "./admission.mjs";
import {leanReplay} from "./lean-replay.mjs";
import {replay} from "./replay.mjs";

const read = file => readFileSync("calibrated/"+file);
const json = file => JSON.parse(read(file));
const plan = capacity();
assert.equal(plan.design,design);
assert(plan.allFit);
assert.equal(digest(readFileSync(new URL("../../docs/k4-v4.md",import.meta.url))),protocol);
const full = json("k4-v4-calibration/calibration.json");
assert.deepEqual([full.schema,full.run,full.attempt,full.head,full.design,full.protocol,full.errors,full.pass],
  ["omni-k4-v4-calibration",control,"1",source,design,protocol,[],true]);
assert.equal(full.technical.length,20);
assert.equal(full.lean.length,5);
const jobs = json("jobs.json");
assert.equal(jobs.length,71);
for (const j of jobs) {
  assert.deepEqual([j.status,j.conclusion,String(j.run_id),j.head_sha,j.runner_group_name],
    ["completed","success",control,source,"GitHub Actions"]);
}
const used = new Set(), seen = new Set();
function job(id,name,runner) {
  assert(Number.isSafeInteger(id) && !used.has(id));
  const j = jobs.find(x=>x.id===id);
  assert.equal(j.name,name);
  assert(j.labels.includes(runner));
  used.add(id);
}
function original(hash) {
  assert.match(hash,/^[a-f0-9]{64}$/);
  assert(!seen.has(hash));
  seen.add(hash);
}
const samples = Object.fromEntries(plan.cells.map(c=>[c.cell,c.pairs]));
const leanInputs = {};
for (const target of targets) {
  const b = full.bindings[target];
  const qa = "qa-"+target+"-"+source+"/";
  assert.equal(read(qa+"head").toString().trim(),source);
  assert.equal(digest(read(qa+(target.startsWith("win32")?"omni-qa.exe":"omni-qa"))),b.qa);
  const lr = leanReplay("calibrated/k4-lean-"+target,source);
  const rec = full.lean.find(c=>c.target===target);
  job(rec.measure,"Lean "+target,runners[target]);
  assert(lr.pass && lr.negative.pass && lr.metrics.length===6);
  assert.deepEqual([lr.run.workflowSHA,lr.run.target,lr.run.run,lr.run.rawHash],[source,target,control,rec.hash]);
  assert.deepEqual(lr.metrics,rec.metrics);
  assert.deepEqual(lr.negative,rec.negative);
  assert.deepEqual([lr.run.nodeHash,lr.run.supervisorHash,lr.run.addonHash],[b.node,b.supervisor,b.addon]);
  original(rec.hash);
  leanInputs[target] = Object.fromEntries(["rgHash","gitHash","coreHash","cliHash","leanLockHash","bindingHash","namesHash"]
    .map(k=>[k,lr.run[k]]));
  for (const language of ["node","rust"]) for (const mode of ["series","parallel"]) {
    const cell = [target,language,mode].join("-");
    const entry = full.technical.find(c=>c.cell===cell);
    assert.equal(entry.samples,samples[cell]);
    const prefix = "K4 "+cell+" / ";
    job(entry.prepare,prefix+"prepare","ubuntu-24.04");
    job(entry.measure,prefix+"measure",runners[target]);
    job(entry.audit,prefix+"audit","ubuntu-24.04");
    const wire = "k4-wire-control-"+cell+"/", folder = "k4-audit-control-"+cell+"/";
    const audit = json(folder+"audit.json");
    assert.equal(digest(read(folder+"audit.json")),entry.receipt);
    assert.equal(audit.eligibleForCalibration,true);
    assert.deepEqual(json(wire+"identity.json"),audit.identity);
    assert.equal(digest(read(folder+"manifest.json")),audit.identity.manifest);
    const manifest = json(folder+"manifest.json");
    assert.deepEqual(manifest.origin,{kind:"control",cell,target,language,mode,head:source,run:control,attempt:"1"});
    assert.deepEqual(audit.identity.origin,manifest.origin);
    assert.deepEqual([manifest.binary,manifest.samples,manifest.design,manifest.protocol],[b.qa,samples[cell],design,protocol]);
    assert.deepEqual(audit.identity.host,entry.host);
    assert.equal(entry.host.node,b.node);
    const file = wire+"control-"+language+"-"+mode;
    assert.equal(digest(read(file+".result.json")),audit.identity.result);
    assert.equal(digest(JSON.stringify(json(file+".json").expected)),b.reference);
    const v = replay("calibrated/"+wire,language,mode,"control",samples[cell]);
    assert.deepEqual(v,audit.result);
    assert(v.pass && v.negative.pass && v.metrics.length===22 && v.run.synthetic===undefined);
    assert.deepEqual([v.run.rawHash,v.run.gitHash,v.run.binaryHash],[entry.hash,b.git,language==="rust"?b.qa:b.node]);
    original(entry.hash);
    console.log("Verified",cell,samples[cell]);
  }
}
assert(used.size===65 && seen.size===25);
const proof = {next:"margin",head:process.env.GITHUB_SHA,run:process.env.GITHUB_RUN_ID,source,control,design,
  protocol,lock:lockHash,technical:20,flows:15,jobs:[...used],raw:[...seen],samples,bindings:full.bindings,leanInputs,
  report:digest(read("k4-v4-calibration/calibration.json")),artifacts:digest(read("artifacts.json")),pass:true};
const bytes = JSON.stringify(proof,null,2)+"\n";
writeFileSync("admission.json",bytes,{flag:"wx"});
appendFileSync(process.env.GITHUB_OUTPUT,"hash="+digest(bytes)+"\n");
