// Offline analysis only. Pin the archived audit before reading its fields.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync, execFile } from "node:child_process";
import { judgeAgent } from "../../native/omni/scripts/k4-agent-judge.mjs";
import { settled } from "../../native/omni/scripts/k4-isolation.mjs";
import { grid, sizes, judge } from "../../native/omni/scripts/k4-v4/precision.mjs";

const cell="win32-x64-msvc-node-parallel";
const pins=[
  {runId:"49464405182",head:"5c6c4eca4170d2bf00f192894f9f638e55d402fd",status:"pass",
    audit:"45fb1f6e192b107e1d4f63c0ebeaf617b5f08b3bd3a26adc99f0bc0427de843d",
    identityHash:"fa9ae2a2b013ccf12f11b119cea40c9d1c3ffd0b311431fac07bb9c26b47110e",
    rawHash:"3b120758a08148aaa5b10a8831f097d4f9db61286dad2e72c03cd26097dd11ac"},
  {runId:"49621513285",head:"a01f428613ff723700882f682bb8f5ee3bb29b79",status:"inconclusive",
    audit:"5ea97d5a34adb20c8f1ab423a904c7572b7ebb0a5d3238d79c54bdcefaea0386",
    identityHash:"8be3e0107533bcdecfca20f7530a6eacce6a186992712768b0f210385ec38459",
    rawHash:"c8a5b39d521589fb9a69f2bd5e86aea480a0c8735da974877a3af2c2866d0606"}
];
const helper="/tmp/k4-planner";
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const started=new Date().toISOString();
assert.equal(process.env.GITHUB_RUN_ATTEMPT,"1");
assert.deepEqual(sizes,[10,20,50]);
function archive(pin) {
  const path="native/omni/docs/evidence/qualification-2026-12-03/runs/"+pin.head.slice(0,8)+"/"+cell+"/";
  function verified(file,expected) {
    const bytes=readFileSync(path+file);
    assert.equal(hash(bytes),expected,file);
    return bytes.toString("utf8");
  }
  const {result,identity,eligibleForCalibration,parity}=JSON.parse(verified("audit.json",pin.audit));
  const run=result.run, m=run.samples, delay=result.negative.injectedNs;
  assert.deepEqual(JSON.parse(verified("identity.json",pin.identityHash)),identity);
  assert.deepEqual(identity.origin,{kind:"control",cell,target:"win32-x64-msvc",language:"node",
    mode:"parallel",head:pin.head,run:pin.runId,attempt:"1"});
  const manifest=JSON.parse(verified("manifest.json",identity.manifest));
  assert.deepEqual(manifest.origin,identity.origin);
  assert.equal(manifest.samples,m);
  assert.deepEqual([run.name,run.phase,run.language,run.mode,m,run.status,run.error],
    ["control-node-parallel","control","node","parallel",1000,0,undefined]);
  assert.equal(run.binaryHash,identity.host.node);
  assert.equal(run.rawHash,pin.rawHash);
  assert.equal(result.status,pin.status);
  assert.equal(result.pass,pin.status==="pass");
  assert.equal(eligibleForCalibration,result.pass);
  assert.deepEqual(JSON.parse(verified(run.name+".result.json",identity.result)),run);
  const config=JSON.parse(verified(run.name+".json",run.configHash));
  assert.equal(hash(JSON.stringify(config.expected)),parity);
  assert.deepEqual([config.phase,config.mode,config.samples],[run.phase,run.mode,m]);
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
  assert.deepEqual(metrics.filter(x=>x.status!=="pass").map(x=>x.name),result.pass ? [] : ["total.p95"]);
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
  assert.deepEqual(execFileSync(helper,[],{input,encoding:"utf8"}).trim().split("\n"),checks);
  console.log("Archive, controls and both differential traces agree",cell,pin.runId,m,pin.status);

  const setupMs=Date.parse(run.before.time)-Date.parse(run.started);
  const measuredMs=Date.parse(run.finished)-Date.parse(run.before.time);
  assert(setupMs>0 && measuredMs>0);
  const capacity=grid.filter(n=>n>=m && n<=48000).map(n=>{
    const scaled=measuredMs*(n+30), denom=m+30;
    const childMs=Math.ceil(13*scaled/(10*denom));
    const vmMs=900000+Math.ceil(13*(Math.max(setupMs,300000)*denom+scaled)/(10*denom));
    return {n,childMs,vmMs,fits:childMs<=338*60000 && vmMs<=360*60000};
  });
  function tail(pairs) {
    const q=values=>values.sort((a,b)=>a-b)[Math.ceil(0.95*values.length)-1];
    const stdNs=q(pairs.map(x=>x[0][0])), probeNs=q(pairs.map(x=>x[1][0]));
    return {pairs:pairs.length,stdNs,probeNs,deltaNs:probeNs-stdNs};
  }
  const sensitivity={
    quarters:Array.from({length:4},(_,j)=>tail(raw.slice(m*j/4,m*(j+1)/4))),
    probeFirst:tail(raw.filter((_,i)=>i%2===0)),stdFirst:tail(raw.filter((_,i)=>i%2===1))
  };
  return {input,checks,report:{...pin,eligibleForCalibration,identity,configHash:run.configHash,parity,
    m,delay,setupMs,measuredMs,capacity,sensitivity,original:metrics,negative:result.negative,
    differentialChecks:checks}};
}
const reps=512;
function rate(count,i) {
  assert(Number.isInteger(count) && count>=0 && count<=reps);
  const z=1.96,p=count/reps,d=1+z*z/reps;
  const c=(p+z*z/(2*reps))/d,r=z*Math.sqrt(p*(1-p)/reps+z*z/(4*reps*reps))/d;
  return {size:sizes[i],count,p,wilsonMC95:[Math.max(0,c-r),Math.min(1,c+r)]};
}

const histories=pins.map(archive);
const sources=histories.map(x=>x.report);
assert.equal(sources[0].parity,sources[1].parity);
assert.equal(sources[0].identity.host.node,sources[1].identity.host.node);
const capacity=sources[0].capacity.map(({n},i)=>{
  const budgets=sources.map(s=>s.capacity[i]);
  assert(budgets.every(x=>x.n===n));
  return {n,childMs:Math.max(...budgets.map(b=>b.childMs)),vmMs:Math.max(...budgets.map(b=>b.vmMs)),
    fits:budgets.every(b=>b.fits)};
});
const candidates=capacity.filter(x=>x.fits).map(x=>x.n);
assert.equal(candidates.at(-1),48000);
const required=Math.ceil(95*reps/100);
assert.equal(required,487);
const trials=[];

// One N per invocation prevents either simulator's individual stop from choosing N for the other.
async function evaluate({input,checks,report},n) {
  const begin=Date.now();
  const stdout=await new Promise((resolve,reject)=>{
    const child=execFile(helper,[],{encoding:"utf8"},(error,out,err)=>{
      if(error || err) reject(error ?? new Error(err));
      else resolve(out);
    });
    child.stdin.on("error",reject);
    child.stdin.end(input+n+"\n");
  });
  const lines=stdout.trim().split("\n");
  assert.equal(lines.length,3);
  assert.deepEqual(lines.slice(0,2),checks);
  const [label,size,...counts]=lines[2].split(" ");
  assert.deepEqual([label,size,counts.length],["trial",String(n),sizes.length]);
  assert(counts.every(x=>/^\d+$/.test(x)));
  const groups=counts.map(Number).map(rate);
  const result={source:report.runId,n,elapsedMs:Date.now()-begin,groups,
    meetsTarget:groups.every(g=>g.count>=required)};
  console.log(JSON.stringify(result));
  return result;
}

let estimate=null;
for(const n of candidates) {
  const begin=Date.now();
  console.log("Starting both archived series at N =",n);
  const results=await Promise.all(histories.map(h=>evaluate(h,n)));
  const meetsTarget=results.every(r=>r.meetsTarget);
  trials.push({n,elapsedMs:Date.now()-begin,results,meetsTarget});
  if(meetsTarget) {
    estimate=n;
    break;
  }
}
assert(estimate || trials.length===candidates.length);
const report={cell,analysis:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,
  attempt:process.env.GITHUB_RUN_ATTEMPT,started,finished:new Date().toISOString(),
  sources,capacity,draws:4096,reps,required,trials,estimate,planningOnly:true,
  simulator:hash(readFileSync(".github/k4-size/simulate.cpp")),
  nodeRunnerSupportsEstimate:estimate===null ? null : [1000,2000,4000,10000,12000,16000,24000,48000].includes(estimate)};
writeFileSync("plan.json",JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log({cell,estimate,planningOnly:true});
