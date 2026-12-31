import { expect, test } from "bun:test"
import {
  expectedGuardJobs, nativePhaseNames, verifyNativePhaseReceipts,
  type NativePhaseContext, type NativePolicy,
} from "./scoped-native-topology"

// Structural fixtures only. Job pages and logs used to authorize a real run
// must come from an independently authenticated observer, not this fixture.
import manifest from "./mutations.json"

const repo = "gustavomhss/hugr-orchestra"
const selector = "rivet-working-memory-selection"
const aggregate = "rivet-working-memory-conformance"
const phases = ["base-run", "base-mutations", "replacement-contract", "replacement-run", "replacement-mutations"]
const hosts = ["ubuntu-24.04", "windows-latest"]
const nominal = (host: string, phase: string) => "rivet-working-memory-native (" + host + ", " + phase + ")"
const date = "2030-01-02T03:04:"
const names = (count: number) => hosts.flatMap(host => phases.slice(0,count).map(phase => nominal(host,phase)))
type Fields = Record<string, unknown>

function fixture(policy: NativePolicy="owner-decision", final=true) {
  const ctx: NativePhaseContext = {
    base:"1".repeat(40),head:"2".repeat(40),virtual:"3".repeat(40),
    baseJudgeTree:"4".repeat(40),replacementJudgeTree:"5".repeat(40),
    policy,runID:880,attempt:1,headBranch:"native-test",
  }
  const phaseCount = ["unchanged","bootstrap"].includes(policy) ? 2 : 5
  const phaseJobs = names(phaseCount)
  const all = ["guards",selector,...phaseJobs,aggregate]
  const jobs: Fields[] = all.map((name,i) => ({
    name,id:100+i,run_id:880,run_attempt:1,workflow_name:"guards",head_sha:ctx.head,head_branch:"native-test",
    html_url:"https://github.com/"+repo+"/actions/runs/880/job/"+(100+i),
    check_run_url:"https://api.github.com/repos/"+repo+"/check-runs/"+(900+i),
    labels:[phaseJobs.includes(name) ? hosts[Math.floor((i-2)/phaseCount)] : "ubuntu-latest"],runner_group_name:"GitHub Actions",
    started_at:date+"10Z",status:"completed",conclusion:"success",completed_at:date+"30Z",
  }))
  if (!final) Object.assign(jobs.at(-1)!,{status:"in_progress",conclusion:null,completed_at:null})
  const logs: Record<string,string> = {}
  for(const [h,host] of hosts.entries()) for(const [p,phase] of phases.slice(0,phaseCount).entries()) {
    const id = 102+h*phaseCount+p
    const platform = h ? "win32" : "linux"
    const tree = p<2 ? ctx.baseJudgeTree : ctx.replacementJudgeTree
    const terminal = p===2 ? "Supplemental replacement contract passed, exact "+ctx.virtual
      : phase.endsWith("mutations") ? "Rivet actual mutation conformance passed on "+platform+", exact "+ctx.virtual+", 12"
      : "Rivet actual conformance passed on "+platform+", exact "+ctx.virtual
    const marker = ["RIVET_NATIVE_PHASE_FINAL",host,phase,ctx.base,ctx.head,ctx.virtual,tree,policy,880,1].join(" ")
    const trips=phase.endsWith("mutations")?manifest.map(m=>date+"12.1234567Z "+JSON.stringify({
      mutation:m.id,patchSHA256:m.sha256,test:m.name,candidate:ctx.virtual,platform,qualification:"hosted",
      baseline:"pass",altered:"intended assertion failed",restored:"pass",
    })+"\r\n").join(""):""
    logs[id]=date+"10Z ##[group]Native phase\r\n"+trips+date+"15.1234567Z "+terminal+"\r\n"+date+"30.7012345Z "+marker+"\r\n"
  }
  const pages=[{total_count:jobs.length,jobs}]
  const verify=()=>verifyNativePhaseReceipts(ctx,pages,logs,final)
  return {ctx,pages,jobs,logs,verify,phaseJobs}
}

for(const [policy,n] of [["unchanged",2],["bootstrap",2],["owner-decision",5],["owner-scoped-v2",5]] as const) {
  for(const final of [false,true]) test(policy+" exact native receipts; final="+final,()=>{
    const f=fixture(policy,final)
    expect(nativePhaseNames(policy)).toEqual(names(n))
    expect(expectedGuardJobs(policy)).toEqual(["guards",selector,...names(n),aggregate])
    f.jobs.reverse() // API order is not an input to qualification.
    expect(f.verify()).toEqual(f.phaseJobs.map((name,i)=>({name,id:102+i,checkId:902+i})))
  })
}
test("page coverage, inventory, names and IDs are exact",()=>{
  const f=fixture(), count=f.jobs.length
  for(let i=0;i<count;i++) {
    const copy=fixture()
    copy.jobs.splice(i,1);copy.pages[0]!.total_count--
    expect(copy.verify).toThrow()
  }
  for(const change of [
    (x:typeof f)=>{x.pages[0]!.total_count++},
    (x:typeof f)=>{x.pages.push({total_count:count,jobs:[]})},
    (x:typeof f)=>{x.jobs[2]!.name=x.jobs[3]!.name},
    (x:typeof f)=>{x.jobs[2]!.name="unrecognized"},
    (x:typeof f)=>{x.jobs.push({...x.jobs[2]!,name:"surplus"});x.pages[0]!.total_count++},
    (x:typeof f)=>{Object.assign(x.jobs[3]!,{id:x.jobs[2]!.id,html_url:x.jobs[2]!.html_url})},
    (x:typeof f)=>{x.jobs[3]!.check_run_url=x.jobs[2]!.check_run_url},
  ]) {const copy=fixture();change(copy);expect(copy.verify).toThrow()}
})

test("true success, start, source identity, check URL and run attempt are mandatory",()=>{
  const incompatible: Fields[]=[
    {run_id:879},{run_attempt:2},{workflow_name:"other"},{head_sha:"9".repeat(40)},{head_branch:"foreign"},
    {status:"queued"},{conclusion:"skipped"},{conclusion:"cancelled"},{conclusion:"failure"},{started_at:null},
    {started_at:"2030-02-31T00:00:00Z"},{completed_at:date+"09Z"},{completed_at:null},
    {id:0},{id:1.5},{html_url:"https://github.com/"+repo+"/actions/runs/1/job/102"},
    {html_url:"https://github.com/foreign/repo/actions/runs/880/job/102"},
    {check_run_url:"https://api.github.com/repos/foreign/repo/check-runs/902"},
    {check_run_url:"https://api.github.com/repos/"+repo+"/check-runs/0902"},
    {check_run_url:"https://api.github.com/repos/"+repo+"/check-runs/9007199254740993"},
  ]
  for(const field of incompatible) {
    const f=fixture();Object.assign(f.jobs[2]!,field);expect(f.verify).toThrow()
  }
  const f=fixture()
  for(let i=0;i<f.jobs.length;i++) {const copy=fixture();copy.jobs[i]!.conclusion="skipped";expect(copy.verify).toThrow()}
})
test("pre-final aggregate must be the sole genuinely running job; final must be successful and complete",()=>{
  for(const state of [{status:"queued"},{conclusion:"success"},{completed_at:date+"30Z"},{started_at:null},
    {status:"completed",conclusion:"success",completed_at:date+"30Z"}]) {
    const f=fixture("unchanged",false);Object.assign(f.jobs.at(-1)!,state);expect(f.verify).toThrow()
  }
  const f=fixture("owner-decision",false)
  expect(()=>verifyNativePhaseReceipts(f.ctx,f.pages,f.logs,true)).toThrow()
  const g=fixture("owner-decision",false);g.jobs[0]!.status="in_progress";expect(g.verify).toThrow()
})
test("expected log IDs, keys, supported policy and immutable inputs do not coerce",()=>{
  for(const change of [
    (f:ReturnType<typeof fixture>)=>{delete f.logs["102"]},
    (f:ReturnType<typeof fixture>)=>{f.logs["0880"]=f.logs["102"]!},
    (f:ReturnType<typeof fixture>)=>{f.logs["100"]=f.logs["102"]!},
    (f:ReturnType<typeof fixture>)=>{f.logs["102"]=""},
    (f:ReturnType<typeof fixture>)=>{f.logs["102"]+="\0"},
    (f:ReturnType<typeof fixture>)=>{const a=f.logs["102"]!;f.logs["102"]=f.logs["107"]!;f.logs["107"]=a},
  ]) {const f=fixture();change(f);expect(f.verify).toThrow()}
  for(const x of [{runID:0},{runID:1.25},{attempt:2},{policy:"other"},{base:"bad"},{headBranch:""},
    {replacementJudgeTree:"bad"},{baseJudgeTree:"bad"},{virtual:"x".repeat(40)}]) {
    const f=fixture();expect(()=>verifyNativePhaseReceipts({...f.ctx,...x} as NativePhaseContext,f.pages,f.logs,true)).toThrow()
  }
})
test("receipt requires exact phase coordinates, unique driver and unique ordered final marker",()=>{
  const f=fixture()
  const log=f.logs["102"]!
  const [noise,driver,marker]=log.split("\r\n") as [string,string,string]
  const replacements=[
    [noise,driver], [noise,marker], [noise,driver,marker,marker], [noise,driver,driver,marker],
    [noise,marker,driver], [noise,driver,marker.replace("ubuntu-24.04","windows-latest")],
    [noise,driver,marker.replace("base-run","replacement-run")],
    [noise,driver,marker.replace(f.ctx.baseJudgeTree,f.ctx.replacementJudgeTree)],
    [noise,driver,marker.replace(f.ctx.base,"6".repeat(40))],[noise,driver,marker.replace(f.ctx.head,"6".repeat(40))],
    [noise,driver,marker.replace(f.ctx.virtual,"6".repeat(40))],[noise,driver,marker.replace("owner-decision","unchanged")],
    [noise,driver,marker.replace("880 1","881 1")],[noise,driver,marker.replace("880 1","880 2")],
    [noise,driver.replace("linux","win32"),marker],[noise,driver.replace(f.ctx.virtual,"6".repeat(40)),marker],
    [noise,driver.replace("actual conformance","actual mutation conformance"),marker],
    [noise,driver,driver.replace("Rivet actual conformance passed on linux","Supplemental replacement contract passed"),marker],
    [noise,driver.replace("15.1234567Z","09Z"),marker],[noise,driver,marker.replace("30.7012345Z","31Z")],
    [noise,driver,marker.replace("30.7012345Z","15.1234566Z")],
    [noise,driver,marker.replace(date+"30.7012345Z ","")],[noise,driver,marker+" extra"],
    [noise,driver,marker.replace("RIVET_NATIVE_PHASE_FINAL","echo RIVET_NATIVE_PHASE_FINAL")],
    [noise,driver,marker.replace("2030-01-02","2030-02-31")],
  ]
  for(const lines of replacements) {f.logs["102"]=lines.join("\r\n");expect(f.verify).toThrow()}
  const mutations=fixture()
  mutations.logs["103"]=mutations.logs["103"]!.replace(", 12",", 11")
  expect(mutations.verify).toThrow()
  const replacement=fixture()
  replacement.logs["104"]=replacement.logs["104"]!.replace(replacement.ctx.replacementJudgeTree,replacement.ctx.baseJudgeTree)
  expect(replacement.verify).toThrow()
})
test("authenticated native host labels and standard runner group must match every phase",()=>{
  const count=fixture().phaseJobs.length
  for(let i=0;i<count;i++) for(const row of [
    {labels:[i<5?"windows-latest":"ubuntu-24.04"]},{labels:[i<5?"ubuntu-24.04":"windows-latest","self-hosted"]},
    {labels:[]},{runner_group_name:"Other runners"},{runner_group_name:null},
  ]) {
    const f=fixture();Object.assign(f.jobs[i+2]!,row);expect(f.verify).toThrow()
  }
})
test("an oversized or silently substituted job log is never a receipt",()=>{
  const f=fixture("unchanged"); f.logs["102"]="x".repeat(64*1024*1024+1)
  expect(f.verify).toThrow()
  const g=fixture("owner-decision");Object.assign(g.logs,{"101":g.logs["102"]!});delete g.logs["102"]
  expect(g.verify).toThrow()
})

test("each actual mutation phase requires every ordered canonical frozen triplet",()=>{
  // Each role/host: remove any one row, duplicate, substitute pin, mix OS or
  // candidate, counterfeit status, reverse order, or place a row after terminal.
  for(const id of ["103","106","108","111"]) {
    const f=fixture(), all=f.logs[id]!.split("\r\n")
    expect(all.filter(line=>line.includes('{"mutation":')).length).toBe(12)
    for(let i=1;i<=12;i++) {
      f.logs[id]=all.filter((_,j)=>i!==j).join("\r\n")
      expect(f.verify).toThrow()
    }
    for(const replacement of [
      all[1]!.replace("WM01","WM02"), all[1]!.replace(manifest[0]!.sha256,"0".repeat(64)),
      all[1]!.replace(f.ctx.virtual,"9".repeat(40)), all[1]!.replace('"hosted"','"private"'),
      all[1]!.replace('"baseline":"pass"','"baseline":"fail"'),
      all[1]!.replace('"altered":"intended assertion failed"','"altered":"pass"'),
      all[1]!.replace('"restored":"pass"','"restored":"fail"'),
      all[1]!.replace(/"platform":"(linux|win32)"/u,(_,p)=>'"platform":"'+(p==="linux"?"win32":"linux")+'"'),
      all[1]!.replace(date+"12.1234567Z ",""),all[1]!+" ",
      all[1]!.replace('"mutation":','"mutation": '),
    ]) {
      f.logs[id]=[all[0],replacement,...all.slice(2)].join("\r\n");expect(f.verify).toThrow()
    }
    for(const changed of [
      [all[0],all[1],...all.slice(1)], [all[0],all[2],all[1],...all.slice(3)],
      [...all.slice(0,1),...all.slice(2,14),all[1],...all.slice(14)],
    ]) {f.logs[id]=changed.join("\r\n");expect(f.verify).toThrow()}
  }
  const f=fixture()
  f.logs["102"]=f.logs["103"]!.split("\r\n")[1]+"\r\n"+f.logs["102"]!
  expect(f.verify).toThrow()
})
