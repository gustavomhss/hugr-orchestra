// Fixed v4 quantities are immutable. Recalculate only the scheduling envelope.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {settled} from "../k4-isolation.mjs";

const root = new URL("../../docs/evidence/qualification-2026-12-03/runs/",import.meta.url);
const intel = "ae10bdb3/";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const design = "02db444f2d3e39f1936520c9699629770e020248444d8b130db41a9739c158c0";
const prior = "89afd9c4c24daaaeb858b2c0a16792bb7cfdccf5324e2d1f3cc531369164ed8b";
const original = "cd800c84b9656e63ac5f2dcc7cc7a434427cb836bf6156d1632490d3411fd01b";
const read = (file,hash) => {
  const bytes=readFileSync(new URL(file,root));
  assert.equal(sha(bytes),hash,file);
  return JSON.parse(bytes);
};
export const minutes=Object.freeze({prepare:5,transfer:15,audit:10,job:360,settle:5});
const minute=60_000;
const referencePairs=1030;
const samples=48_000;
export function projection(setupMs, seriesMs, count) {
  assert(Number.isSafeInteger(count) && count>0);
  assert(Number.isSafeInteger(setupMs) && setupMs>=15_000);
  assert(Number.isSafeInteger(seriesMs) && seriesMs>0);
  // Retain any measured overrun above the nominal five-minute ceiling.
  const onceMs=Math.max(minutes.settle*minute,setupMs);
  const scaled=seriesMs*(count+30);
  const numerator=scaled+onceMs*referencePairs;
  assert(Number.isSafeInteger(numerator*13));
  const observedMinutes=(setupMs+scaled/referencePairs)/minute;
  const rawMinutes=numerator/(referencePairs*minute);
  const reservedMs=Math.ceil(13*numerator/(10*referencePairs));
  const vmMs=reservedMs+minutes.transfer*minute;
  const externalMs=(minutes.prepare+minutes.audit)*minute;
  const fits=vmMs<=minutes.job*minute;
  return {setupMs,seriesMs,onceMs,observedMinutes,rawMinutes,reservedMs,vmMs,externalMs,
    totalMs:vmMs+externalMs,spareMs:minutes.job*minute-vmMs,fits};
}

export function estimate(setupMs, seriesMs, count=samples) {
  assert.equal(count,samples);
  return projection(setupMs,seriesMs,count);
}

export function capacity() {
  const plan=read(intel+"sizing-intel-report/intel-design.json",prior);
  const frozen=read("661ca4bf/frozen.json",design);
  assert.equal(frozen.prior,prior);
  assert.equal(frozen.forecast,"49617642503");
  assert.equal(frozen.protocol,"9c5c7e6e84fcac5183559c696fcad031c021245f95f268e440ff2fbb846d7f8d");
  assert.equal(plan.original,original);
  const base=read("509bab99/design.json",original);
  const jobs=read(intel+"sizing-intel-report/jobs.json","fbf19a0c46742005cb673615d7ae0178edeaf5cb8b6ce49e078e6e0e9d11a9e2");
  assert.equal(plan.run,"49460472222");
  const cells=plan.plan.map(({cell,pairs,retained})=>{
    assert(Number.isSafeInteger(pairs) && pairs>0);
    if(retained){
      const entry=base.cells.find(c=>c.cell===cell);
      assert(entry.fits && entry.required===pairs);
      return {cell,pairs,retained,fits:true,minutes:entry.trials.at(-1).plannedMinutes};
    }
    const [,language]=/^darwin-x64-(node|rust)-series$/.exec(cell);
    const input=plan.inputs.find(r=>r.language===language);
    const job=jobs.find(j=>j.id===input.job);
    assert.equal(job.head_sha,plan.source);
    assert.equal(job.name,"Intel sizing "+language);
    const path=intel+"sizing-intel-"+language+"/out/k4-control/";
    const r=read(path+"receipt.json",input.receipt);
    assert.equal(r.attempt,"1");
    assert.equal(r.run,plan.run);
    assert.equal(r.source,plan.source);
    assert.equal(r.runs.length,1);
    const [run]=r.runs;
    assert(settled(run.setup));
    assert.equal(run.rawHash,input.raw);
    const raw=readFileSync(new URL(path+run.name+".jsonl",root));
    assert.equal(sha(raw),input.raw);
    assert.equal(raw.toString().trimEnd().split("\n").length,2063);
    const fixed=Date.parse(run.before.time)-Date.parse(run.started);
    const work=Date.parse(run.finished)-Date.parse(run.before.time);
    assert.equal(fixed+work,input.milliseconds);
    assert(Math.abs(fixed-(run.setup.at(-1).ms-run.setup[0].ms))<1000);
    const measuredTransferMs=Date.parse(job.completed_at)-Date.parse(job.started_at)-input.milliseconds;
    assert(measuredTransferMs>=0 && measuredTransferMs<=minutes.transfer*minute);
    const budget=estimate(fixed,work,pairs);
    return {cell,pairs,retained,job:input.job,rawHash:input.raw,measuredTransferMs,...budget};
  });
  assert.equal(cells.length,25);
  assert.equal(new Set(cells.map(c=>c.cell)).size,25);
  assert.equal(cells.filter(c=>c.retained).length,23);
  const approved={"darwin-arm64-rust-parallel":8000,"win32-arm64-msvc-rust-parallel":12000,
    "win32-arm64-msvc-rust-series":16000};
  assert.deepEqual(Object.keys(frozen.receipts).sort(),Object.keys(approved).sort());
  for (const [cell,pairs] of Object.entries(approved)) {
    const c=cells.find(row=>row.cell===cell);
    const file="661ca4bf/k4-estimate-"+cell+"/plan.json";
    const r=read(file,frozen.receipts[cell]);
    assert.deepEqual([r.runId,r.cell,r.m,r.estimate,r.planningOnly],[frozen.forecast,cell,c.pairs,pairs,true]);
    const budget=r.capacity.find(b=>b.n===pairs);
    assert(budget.fits && budget.childMs<=338*minute && budget.vmMs<=minutes.job*minute);
    Object.assign(c,{pairs,retained:false,forecast:r.runId,minutes:budget.vmMs/minute,
      vmMs:budget.vmMs,spareMs:minutes.job*minute-budget.vmMs,fits:budget.fits});
  }
  assert.deepEqual(Object.fromEntries(cells.map(c=>[c.cell,c.pairs])),frozen.samples);
  const next="7a4f2b35d049f5fa7c3718e8021e553f3c97dc5e97aa40b2cc1891a282b9ebaf";
  const latest=read("7f8f3406/frozen.json",next);
  assert.equal(latest.prior,design);
  assert.equal(latest.protocol,sha(readFileSync(new URL("../../docs/k4-v4.md",import.meta.url))));
  const cell="win32-x64-msvc-node-parallel";
  const r=read("7f8f3406/k4-estimate-"+cell+"/plan.json",latest.receipts[cell]);
  assert.equal(latest.forecast,"49666500761");
  assert.equal(r.analysis,"7f8f34069df94ee50df841e8e038be16de0c5330");
  assert.deepEqual([r.runId,r.attempt,r.cell,r.estimate,r.planningOnly],[latest.forecast,"1",cell,8000,true]);
  assert.deepEqual([r.draws,r.reps,r.required],[4096,512,487]);
  const ids=["49464405182","49621513285"];
  assert.deepEqual(r.sources.map(x=>x.runId),ids);
  assert.deepEqual(r.trials.map(t=>t.n),[1000,2000,4000,8000]);
  for(const t of r.trials){
    assert.deepEqual(t.results.map(x=>x.source),ids);
    for(const result of t.results){
      assert.equal(result.n,t.n);
      assert.deepEqual(result.groups.map(x=>x.size),[10,20,50]);
      assert(result.groups.every(g=>Number.isInteger(g.count) && g.count>=0 && g.count<=512));
      assert.equal(result.meetsTarget,result.groups.every(g=>g.count>=487));
    }
    assert.equal(t.results.every(x=>x.meetsTarget),t.n===r.estimate);
  }
  const c=cells.find(x=>x.cell===cell);
  assert.equal(c.pairs,1000);
  const budget=r.capacity.find(x=>x.n===r.estimate);
  assert(budget.fits && budget.childMs<=338*minute && budget.vmMs<=minutes.job*minute);
  for(const h of r.sources){
    const b=projection(h.setupMs,h.measuredMs,r.estimate);
    assert(h.m===1000 && b.fits && b.vmMs<=budget.vmMs);
    assert(Math.ceil(13*h.measuredMs*(r.estimate+30)/10300)<=budget.childMs);
  }
  Object.assign(c,{pairs:r.estimate,retained:false,forecast:r.runId,minutes:budget.vmMs/minute,
    vmMs:budget.vmMs,spareMs:minutes.job*minute-budget.vmMs,fits:budget.fits});
  assert.deepEqual(Object.fromEntries(cells.map(x=>[x.cell,x.pairs])),latest.samples);
  return {kind:"capacity only",original,prior,design:next,minutes,cells,allFit:cells.every(x=>x.fits)};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const report=capacity();
  writeFileSync("capacity.json",JSON.stringify(report,null,2)+"\n",{flag:"wx"});
  console.log(report.cells.filter(c=>!c.retained));
  assert(report.allFit,"K4 capacity unresolved");
}
