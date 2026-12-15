// Read the single prospective experiment. Do not use the control verdict to select data.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {basename} from "node:path";
import {sources} from "../k4-agent.mjs";
import {judgeAgent} from "../k4-agent-judge.mjs";
import {settled} from "../k4-isolation.mjs";
import {projection} from "./capacity.mjs";
import {grid,sample,sizes} from "./precision.mjs";

const env=process.env;
assert.equal(env.GITHUB_RUN_ATTEMPT,"1");
assert.equal(env.GITHUB_REPOSITORY,"gustavomhss/hugr-orchestra");
const digest=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
const json=file=>JSON.parse(readFileSync(file,"utf8"));
const previous="docs/evidence/qualification-2026-12-03/runs/509bab99/design.json";
const original=digest(previous);
assert.equal(original,"cd800c84b9656e63ac5f2dcc7cc7a434427cb836bf6156d1632490d3411fd01b");
const protocol=digest("docs/k4-v4.md");
assert.equal(protocol,"41ed8ebb30679d097dd27003dec56a84c751b44d1dd6b0b0991d9860591bebb5");
const jobs=json("jobs.json");
const files=Object.fromEntries(sources.map(path=>[path,digest(path)]));
const inputs=[];
const binaries={
  node:"25cc84c694014b6c97991915ce3916c331344d7f8f15f73544ae59c05b0778db",
  rust:"3ca74b93ab1a0d8682b88885984adcc86011ca339442be5ee22bbd929aa96582",
};
function series(language){
  const matches=jobs.filter(job=>job.name==="Intel sizing "+language);
  assert.equal(matches.length,1);
  const [job]=matches;
  assert.equal(String(job.run_id),env.GITHUB_RUN_ID);
  assert.equal(job.head_sha,env.GITHUB_SHA);
  assert.equal(job.status,"completed");
  assert(job.labels.includes("macos-15-intel"));
  const root="records/sizing-intel-"+language+"/";
  const path=root+"out/k4-control/";
  const host=json(root+"out-intel-host.json");
  assert.deepEqual([host.hosted,host.version,host.language,host.run,host.attempt,host.sha,host.machine,host.node],
    ["github-hosted","v22.23.5",language,env.GITHUB_RUN_ID,"1",env.GITHUB_SHA,"x86_64",binaries.node]);
  assert(/^Intel/i.test(host.model) && ["","0"].includes(host.translated) && ["","0"].includes(host.hardwareArm));
  const receipt=json(path+"receipt.json");
  assert.deepEqual([receipt.schema,receipt.source,receipt.target,receipt.platform,receipt.arch,receipt.node,
    receipt.run,receipt.attempt,receipt.phase,receipt.mode,receipt.language,receipt.runs.length],
    ["hugr-omni-k4-control-v2",env.GITHUB_SHA,"darwin-x64","darwin","x64",host.version,
      env.GITHUB_RUN_ID,"1","control","series",language,1]);
  assert.deepEqual(receipt.hashes,files);
  assert.deepEqual(receipt.cpu.map(x=>x.trim()),[host.model]);
  const [r]=receipt.runs;
  const prefix=path+"control-"+language+"-series";
  assert.deepEqual(json(prefix+".result.json"),r);
  assert.deepEqual([r.language,r.mode,r.phase,r.status,r.binaryHash,r.error,receipt.error],
    [language,"series","control",0,binaries[language],undefined,undefined]);
  assert.deepEqual(r.commits,{semver:"3e64fdbfce78bfbd2eb97bdbdc50ce4d62c9831b",
    commander:"bd4ae263f6966183f3c9e8b105fb5ae3c568c047"});
  assert.match(r.gitHash,/^[a-f0-9]{64}$/);
  assert.equal(digest(prefix+".json"),r.configHash);
  assert.equal(digest(prefix+".jsonl"),r.rawHash);
  assert(settled(r.setup));
  assert.equal(r.before.usage.length,r.setup[0].idle.length);
  assert.equal(r.after.usage.length,r.before.usage.length);
  const config=json(prefix+".json");
  assert.equal(config.commands.length,10);
  assert.equal(config.expected.length,10);
  const commands=config.commands.map(({program,args,cwd})=>{
    assert.equal(program,r.git);
    return {args,repository:basename(cwd)};
  });
  const rows=readFileSync(prefix+".jsonl","utf8").trimEnd().split(/\r?\n/).map(line=>JSON.parse(line));
  const verdict=judgeAgent(rows,"control","series");
  assert.deepEqual(verdict,r.result);
  assert.equal(verdict.pass,r.pass);
  assert.equal(verdict.pass,receipt.pass);
  const milliseconds=Date.parse(r.finished)-Date.parse(r.started);
  assert(Number.isSafeInteger(milliseconds) && milliseconds>0);
  assert(rows.slice(0,2060).reduce((sum,row)=>sum+row.totalNs,0)<=(milliseconds+1)*1e6);
  const measured=rows.slice(60,2060);
  const columns=Array.from({length:11},(_,i)=>{
    const arm=key=>measured.filter(row=>row.arm===key).map(row=>i ? row.pidNs[i-1] : row.totalNs);
    return {name:i?"pid["+(i-1)+"]":"total",kind:i?"pid":"total",standard:arm("std"),probe:arm("probe")};
  });
  inputs.push({job:job.id,language,receipt:digest(path+"receipt.json"),raw:r.rawHash,git:r.gitHash,
    milliseconds,aa:verdict.baselinePass,negative:verdict.negative.pass,
    failures:verdict.metrics.filter(m=>!m.pass)});
  const setupMs=Date.parse(r.before.time)-Date.parse(r.started);
  const seriesMs=milliseconds-setupMs;
  return {setupMs,seriesMs,cell:"darwin-x64-"+language+"-series",run:receipt.run,columns,milliseconds,
    workload:{commands,expected:config.expected}};
}

const records=["node","rust"].map(series);
assert.notEqual(inputs[0].job,inputs[1].job);
assert.notEqual(inputs[0].raw,inputs[1].raw);
assert.deepEqual(records[0].workload,records[1].workload);
const groups=Map.groupBy(records,r=>r.cell);
const base=json(previous);
assert.equal(base.cells.length,25);
assert.deepEqual(base.cells.filter(c=>!c.fits).map(c=>c.cell).sort(),[...groups.keys()].sort());
const report={kind:"Intel prospective sizing only",protocol,original,inputs,source:env.GITHUB_SHA,
  run:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT,cells:[]};
for (const [cell,items] of groups) {
  const ms=Math.max(...items.map(r=>r.milliseconds));
  assert(Number.isFinite(ms) && ms>0);
  const budget=n=>items.map(i=>projection(i.setupMs,i.seriesMs,n)).reduce((a,b)=>a.vmMs>=b.vmMs?a:b);
  const trials=[];
  for(const n of grid) {
    const timing=budget(n);
    const rawMinutes=timing.rawMinutes;
    const plannedMinutes=timing.vmMs/60000;
    const limiting=[];
    for(const r of items) {
      for(const size of sizes) {
        const ratios=sample(r.columns,n,size,true);
        const worst=ratios.reduce((a,b)=>a.ratio>=b.ratio?a:b);
        assert(Number.isFinite(worst.ratio));
        limiting.push({run:r.run,size,...worst});
      }
    }
    const worst=limiting.reduce((a,b)=>a.ratio>=b.ratio?a:b);
    trials.push({n,timing,rawMinutes,plannedMinutes,worst,limiting});
    if (worst.ratio<1) break;
  }
  const last=trials.at(-1);
  const required=last.worst.ratio<1 ? last.n : null;
  const fits=required!==null && last.plannedMinutes<=360;
  const feasiblePairs=grid.filter(n=>budget(n).fits).at(-1)??0;
  console.log(cell,required,feasiblePairs,fits,last.worst);
  report.cells.push({cell,ms,required,feasiblePairs,fits,trials});
}
report.plan=base.cells.map(previous=>{
  const cell=report.cells.find(c=>c.cell===previous.cell)??previous;
  return {cell:cell.cell,pairs:cell.required,fits:cell.fits,retained:previous===cell};
});
assert.equal(report.plan.filter(c=>c.retained).length,23);
report.allFit=report.plan.every(c=>c.fits);
writeFileSync("intel-design.json",JSON.stringify(report,null,2)+"\n",{flag:"wx"});
