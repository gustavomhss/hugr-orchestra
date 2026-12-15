// One run, 40 distinct technical measurements and ten distinct Lean jobs.
// Original verdicts and every interval remain individually binding.
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {targets,digest} from "../lean-impact/verify.mjs";
import {source,control,gates,runners} from "./admission.mjs";
import {leanMarginReplay} from "./lean-margin-replay.mjs";

const env = process.env;
const verified = gates();
const head = env.GITHUB_SHA, run = env.GITHUB_RUN_ID;
const read = name=>readFileSync("records/"+name);
const jobs = JSON.parse(read("jobs.json"));
const report = {source,control,head,run,attempt:env.GITHUB_RUN_ATTEMPT,proof:env.ADMISSION_HASH,
  technical:[],lean:[],errors:[],pass:false};
const ids = new Set(), raw = new Set(verified.raw);
function claim(name, runner, hash) {
  const group = jobs.filter(j=>j.name===name);
  assert.equal(group.length,1,name);
  const [job] = group;
  assert.deepEqual([String(job.run_id),job.head_sha,job.status,job.conclusion,job.runner_group_name],
    [run,head,"completed","success","GitHub Actions"],name);
  assert(job.labels.includes(runner));
  assert(Number.isSafeInteger(job.id) && !ids.has(job.id) && !verified.jobs.includes(job.id));
  ids.add(job.id);
  if (hash !== undefined) {
    assert.match(hash,/^[0-9a-f]{64}$/);
    assert(!raw.has(hash),"reused samples");
    raw.add(hash);
  }
  return job.id;
}
function requireMargin(r,n) {
  assert(r.pass && r.status==="pass");
  assert.equal(r.metrics.length,n);
  for (const m of r.metrics) {
    assert(m.status==="pass" && m.point<0 && m.high<0 && m.bands.length===3);
    assert(m.bands.every(b=>b.hi<0));
  }
}
function checkAdmission(admission,cell,target,replica) {
  assert.deepEqual(admission,{cell,samples:verified.samples[cell],bindings:verified.bindings[target],
    control,source,replica,proof:env.ADMISSION_HASH});
}
function tech(target,replica,language,mode) {
  const cell = [target,language,mode].join("-");
  const name = replica+"-"+cell;
  const bytes = read("margin-audit-"+name+"/audit.json");
  const {identity:i,result:r,error} = JSON.parse(bytes);
  assert.equal(error,undefined);
  const origin = {target,replica,language,mode,head,candidate:source,run,attempt:"1"};
  for (const [key,value] of Object.entries(origin)) assert.equal(i[key],value);
  checkAdmission(i.admission,cell,target,replica);
  assert.equal(i.result,digest(JSON.stringify(r.run,null,2)+"\n"));
  assert.equal(i.host.hosted,"github-hosted");
  assert.deepEqual([r.run.phase,r.run.language,r.run.mode,r.run.samples,r.run.synthetic],
    ["margin",language,mode,verified.samples[cell],undefined]);
  requireMargin(r,22);
  const prefix = "Margin "+name+" / ";
  const prepare = claim(prefix+"prepare","ubuntu-24.04");
  const measure = claim(prefix+"measure",runners[target],r.run.rawHash);
  const audit = claim(prefix+"audit","ubuntu-24.04");
  report.technical.push({cell,replica,prepare,measure,audit,hash:r.run.rawHash,host:i.host,receipt:digest(bytes),
    metrics:r.metrics});
}
function lean(target,replica) {
  const name = replica+"-"+target;
  const r = leanMarginReplay("records/margin-lean-"+name,source);
  const x = r.run;
  assert.deepEqual([x.workflowSHA,x.run,x.replica,x.target],[head,run,replica,target]);
  checkAdmission(x.admission,target+"-lean",target,replica);
  for (const [k,v] of Object.entries(verified.leanInputs[target])) assert.equal(x[k],v,k);
  requireMargin(r,6);
  const measure = claim("Lean "+name,runners[target],x.rawHash);
  report.lean.push({target,replica,measure,hash:x.rawHash,host:x.cpu,image:x.image,version:x.imageVersion,metrics:r.metrics});
}
function check(name,fn) {
  try {fn();}
  catch(e) {report.errors.push({name,error:e.message.slice(0,800)});}
}
for (const target of targets) for (const replica of ["A","B"]) {
  for (const language of ["node","rust"]) for (const mode of ["series","parallel"]) {
    check([replica,target,language,mode].join("-"),()=>tech(target,replica,language,mode));
  }
  check(replica+"-"+target+"-lean",()=>lean(target,replica));
}
report.pass = report.errors.length===0 && ids.size===130 && raw.size===75 &&
  report.technical.length===40 && report.lean.length===10;
writeFileSync("margin.json",JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log({technical:report.technical.length,leanFlows:report.lean.length*3,errors:report.errors});
assert(report.pass,"margin unproven");
