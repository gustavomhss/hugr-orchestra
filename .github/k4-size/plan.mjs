// Offline analysis only. Pin the archived audit before reading its fields.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { judgeAgent } from "../../native/omni/scripts/k4-agent-judge.mjs";
import { settled } from "../../native/omni/scripts/k4-isolation.mjs";
import { grid, sizes, judge } from "../../native/omni/scripts/k4-v4/precision.mjs";

const hashes={
  "darwin-arm64-rust-parallel":"74b23846bba86723530184d9eb76882b7b73633c78f6e4e28d7f18033b71b531",
  "win32-arm64-msvc-rust-parallel":"1671e5cb4b5ab55342f627fcb9bc797c2d217464fcb50d7c25463676d075472c",
  "win32-arm64-msvc-rust-series":"e5f3dfb09321005b6af9c1fb475aeae043e03c49c420db6e6636ea74887caafe"
};
const cell=process.argv[2];
assert(Object.hasOwn(hashes,cell));
const path="native/omni/docs/evidence/qualification-2026-12-03/runs/5c6c4eca/"+cell+"/";
function verified(file,expected) {
  const bytes=readFileSync(path+file);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),expected);
  return bytes.toString("utf8");
}
const {result,identity}=JSON.parse(verified("audit.json",hashes[cell]));
const run=result.run, m=run.samples, delay=result.negative.injectedNs;
assert.deepEqual(JSON.parse(readFileSync(path+"identity.json","utf8")),identity);
assert.equal(identity.origin.cell,cell);
assert.equal(identity.origin.attempt,"1");
assert.equal(identity.origin.run,"49464405182");
assert.deepEqual(JSON.parse(verified(run.name+".result.json",identity.result)),run);
verified(run.name+".json",run.configHash);
assert.equal(run.phase,"control");
assert.equal(run.language,"rust");
assert(cell.endsWith("-rust-"+run.mode));
assert.equal(result.status,"inconclusive");
assert(settled(run.setup));
const rows=verified(run.name+".jsonl",run.rawHash).trimEnd().split(/\r?\n/).map(x=>JSON.parse(x));
assert.deepEqual(judgeAgent(rows,"control",run.mode,m),run.result);
assert.equal(run.result.negative.injectedNs,delay);
assert(result.negative.pass && run.result.negative.pass);
const measured=rows.slice(60,-3);
const raw=Array.from({length:m},(_,i)=>{
  const pair=measured.slice(2*i,2*i+2);
  if(pair[0].arm==="probe") pair.reverse();
  return pair.map(r=>[r.totalNs,...r.pidNs]);
});

function score(pairs,shift=0) {
  return judge(Array.from({length:11},(_,i)=>({
    name:i ? "pid["+(i-1)+"]" : "total", kind:i ? "pid" : "total",
    standard:pairs.map(p=>p[0][i]),
    probe:pairs.map(p=>p[1][i]+(i===0 || i===5 ? shift : 0))
  })),pairs.length,"control");
}
const metrics=score(raw);
assert.deepEqual(metrics,result.metrics);
assert.deepEqual(score(raw,delay),result.negative.metrics);
assert.deepEqual(metrics.filter(x=>x.status!=="pass").map(x=>x.name),["total.p95"]);
function check(ms) {
  const pass=ms.every((x,i)=>x.high<=0 && (![0,1,10,11].includes(i) || x.low+20*delay>0));
  const trace=ms.flatMap((_,i)=>{
    const x=ms[i^1];
    return [x.point,...x.bands.flatMap(b=>[b.lo,b.hi])];
  });
  return ["check",Number(pass),...trace].join(" ");
}
let state=0x38cf410b;
const simulated=[];
while(simulated.length<m) {
  state^=state<<13; state^=state>>>17; state^=state<<5;
  const code=Math.floor((state>>>0)/4294967296*(2*m/50));
  const start=(code>>>1)*50;
  for(const p of raw.slice(start,start+50)) simulated.push(code%2 ? [p[1],p[0]] : p);
}
const checks=[check(metrics),check(score(simulated))];
const input=[m+" "+delay,...raw.map(p=>p.flat().join(" "))].join("\n")+"\n";
const helper="/tmp/k4-planner";
assert.deepEqual(execFileSync(helper,[],{input,encoding:"utf8"}).trim().split("\n"),checks);
console.log("Archive, controls and both differential traces agree",cell,m);

const setupMs=Date.parse(run.before.time)-Date.parse(run.started);
const measuredMs=Date.parse(run.finished)-Date.parse(run.before.time);
assert(setupMs>0 && measuredMs>0);
const capacity=grid.filter(n=>n>=m).map(n=>{
  const scaled=measuredMs*(n+30), denom=m+30;
  const childMs=Math.ceil(13*scaled/(10*denom));
  const vmMs=900000+Math.ceil(13*(Math.max(setupMs,300000)*denom+scaled)/(10*denom));
  return {n,childMs,vmMs,fits:childMs<=338*60000 && vmMs<=360*60000};
});
const candidates=capacity.filter(x=>x.fits).map(x=>x.n);
assert(candidates.length);
function tail(pairs) {
  const q=values=>values.sort((a,b)=>a-b)[Math.ceil(0.95*values.length)-1];
  const stdNs=q(pairs.map(x=>x[0][0])), probeNs=q(pairs.map(x=>x[1][0]));
  return {pairs:pairs.length,stdNs,probeNs,deltaNs:probeNs-stdNs};
}
const sensitivity={
  quarters:Array.from({length:4},(_,j)=>tail(raw.slice(m*j/4,m*(j+1)/4))),
  probeFirst:tail(raw.filter((_,i)=>i%2===0)),stdFirst:tail(raw.filter((_,i)=>i%2===1))
};
const reps=512;
function rate(count,i) {
  assert(Number.isInteger(count) && count>=0 && count<=reps);
  const z=1.96,p=count/reps,d=1+z*z/reps;
  const c=(p+z*z/(2*reps))/d,r=z*Math.sqrt(p*(1-p)/reps+z*z/(4*reps*reps))/d;
  return {size:sizes[i],count,p,wilsonMC95:[Math.max(0,c-r),Math.min(1,c+r)]};
}
if(process.argv[3]==="prepare") writeFileSync("input.txt",input+candidates.join(" ")+"\n",{flag:"wx"});
if(process.argv[3]==="prepare") process.exit(0);
assert.equal(process.argv[3],"report");
const lines=readFileSync("results.txt","utf8").trim().split("\n");
assert.deepEqual(lines.splice(0,2),checks);
const trials=[];
let estimate=null;
for(const line of lines) {
  assert.equal(estimate,null);
  const [label,n,...counts]=line.split(" ");
  assert.equal(label,"trial");
  assert.equal(+n,candidates[trials.length]);
  assert.equal(counts.length,3);
  const groups=counts.map(Number).map(rate);
  trials.push({n:+n,groups});
  if(groups.every(g=>100*g.count>=95*reps)) estimate=+n;
}
assert(estimate || trials.length===candidates.length);
const report={cell,source:"49464405182",audit:hashes[cell],rawHash:run.rawHash,
  analysis:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,
  m,delay,setupMs,measuredMs,capacity,sensitivity,original:metrics[1],
  differentialChecks:checks,draws:4096,reps,trials,estimate,planningOnly:true};
writeFileSync("plan.json",JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log({cell,estimate});
