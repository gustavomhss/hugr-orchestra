import { expect, test } from "bun:test"
import { randomBytes } from "node:crypto"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const fixture=fileURLToPath(new URL("./fixture/board-native-reconcile-setup.ts",import.meta.url))
// Enter through prepare/finish's normal executable: the new scoped mode returns after actual HTTP start.
const entry=fileURLToPath(new URL("./fixture/board-native-reconcile.ts",import.meta.url))

async function pilot(mode:"ready"|"clarify"|"cap-during"|"unknown"|"review"|"review-unknown"|"task-ready"|"task-unknown"|"task-review"|"task-review-unknown"|"task-grade"|"wp-start"|"wp-unknown"){
  const root=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),"board-plan-start-")))
  const home=path.join(root,"home"),project=path.join(root,"project"),credential=path.join(root,"key")
  await Promise.all([fs.mkdir(home),fs.mkdir(project)])
  await fs.writeFile(credential,randomBytes(32).toString("base64"),{mode:0o600,flag:"wx"})
  const env={
    PATH:process.env.PATH??"",HOME:home,USERPROFILE:home,
    XDG_CONFIG_HOME:path.join(home,"config"),XDG_CACHE_HOME:path.join(home,"cache"),XDG_DATA_HOME:path.join(project,"data"),XDG_STATE_HOME:path.join(home,"state"),
    TMPDIR:root,TMP:root,TEMP:root,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:path.join(home,".gitconfig"),
    ORCHESTRA_TEST_HOME:home,ORCHESTRA_CREDENTIAL_KEY_FILE:credential,ORCHESTRA_INHERIT_CREDENTIALS:"0",
    ORCHESTRA_DB:":memory:",ORCHESTRA_DISABLE_MODELS_FETCH:"true",ORCHESTRA_DISABLE_AUTOUPDATE:"true",ORCHESTRA_DISABLE_RIPGREP_DOWNLOAD:"1",
    ORCHESTRA_CHANNEL:"dev",CI:process.env.CI??"",ORCHESTRA_LOCAL_TESTS:process.env.ORCHESTRA_LOCAL_TESTS??"",ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER:"1",
    HUGR_OMNI_ADDON:process.env.HUGR_OMNI_ADDON??"",HUGR_OMNI_SUPERVISOR:process.env.HUGR_OMNI_SUPERVISOR??"",
    ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE:"1",ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE:"1",
    ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PLAN:"1",
    ...(mode==="task-ready"?{BOARD_NATIVE_TASK_START_FIXTURE:"ready",BOARD_NATIVE_TASK_RECONCILE_POSITIVE_FIXTURE:"1"}:mode==="task-unknown"?{BOARD_NATIVE_TASK_START_FIXTURE:"unknown",BOARD_NATIVE_TASK_RECONCILE_HELD_FIXTURE:"1"}:mode==="task-review"?{BOARD_NATIVE_TASK_REVIEW_START_FIXTURE:"review",BOARD_NATIVE_TASK_REVIEW_PREPARE_POSITIVE_FIXTURE:"1"}:mode==="task-review-unknown"?{BOARD_NATIVE_TASK_REVIEW_START_FIXTURE:"review-unknown",BOARD_NATIVE_TASK_REVIEW_PREPARE_POSITIVE_FIXTURE:"1"}:mode==="task-grade"?{BOARD_NATIVE_TASK_REVIEW_START_FIXTURE:"grade",BOARD_NATIVE_TASK_ACCEPT_POSITIVE_FIXTURE:"1"}:mode.startsWith("wp-")?{BOARD_NATIVE_TASK_REVIEW_START_FIXTURE:mode,BOARD_NATIVE_WP_CLOSE_POSITIVE_FIXTURE:"1"}:{BOARD_NATIVE_START_PLANNING_FIXTURE:mode}),
  }
  try{
    const child=Bun.spawn([process.execPath,"--no-env-file",entry,project],{cwd:path.resolve(path.dirname(fixture),"../.."),env,stdin:"ignore",stdout:"pipe",stderr:"pipe",timeout:mode.startsWith("wp-")?180_000:90_000})
    const [out,err,exit]=await Promise.all([new Response(child.stdout).text(),new Response(child.stderr).text(),child.exited])
    if(exit!==0)throw Error("Native planning start "+mode+" failed ("+exit+")\n"+err.slice(-10000)+"\n"+out.slice(-3500))
    const rows=out.split("\n").filter(x=>x.startsWith("BOARD_PLANNING_START "))
    expect(rows).toHaveLength(1)
    const receipt=JSON.parse(rows[0]!.slice("BOARD_PLANNING_START ".length))
    expect(receipt.omni.spawns).toBeGreaterThan(0)
    expect(receipt.omni.delegations).toBe(0)
    console.log('native Board start',JSON.stringify({mode,transportAttempts:receipt.transportAttempts,column:receipt.column,omni:receipt.omni,receiptKind:receipt.receipt?.kind,disposition:receipt.receipt?.disposition??receipt.receipt?.verdict??receipt.receipt?.outcome,...(receipt.realHostBlockers?{realHostBlockers:receipt.realHostBlockers}:{}),...(receipt.liveGradeHold?{liveGradeHold:receipt.liveGradeHold,pristine:receipt.pristine,controlledGrade:receipt.controlledGrade,accepted:receipt.accepted?.status}:{}),...(receipt.liveGrade?{liveGrade:receipt.liveGrade.outcome,accepted:receipt.acceptance?.status}:{}),...(receipt.closed?{closure:receipt.closed.kind,controlledGrade:receipt.controlledGrade,actualPackageCommands:receipt.actualPackageCommands}:{}),...(receipt.hold?{hold:receipt.hold}:{}),...(receipt.generalCalls?{generalCalls:receipt.generalCalls}:{})}))
    return receipt
  } finally { await fs.rm(root,{recursive:true,force:true}) }
}

test.skipIf(process.platform!=="linux")("explicit native Board HTTP start runs exact planning only once, returns retained outcomes and holds real cap changes",async()=>{
  const ready=await pilot("ready")
  expect(ready).toMatchObject({mode:"ready",actualHTTP:true,transportAttempts:2,receipt:{kind:"plan-ready"},lostAcknowledgmentRecovered:true,concurrentDuplicateTransport:false,duplicateTransport:false,column:"lucy-plan"})
  const clarify=await pilot("clarify")
  expect(clarify).toMatchObject({mode:"clarify",actualHTTP:true,transportAttempts:1,receipt:{kind:"admission-recorded",outcome:"CLARIFY"},lostAcknowledgmentRecovered:true,concurrentDuplicateTransport:false,duplicateTransport:false,column:"archie-plan"})
  const cap=await pilot("cap-during")
  expect(cap).toMatchObject({mode:"cap-during",actualHTTP:true,transportAttempts:2,heldBeforePlanning:true,capHeld:true,retainedAuthorityRecovered:true})
  const unknown=await pilot("unknown")
  expect(unknown).toMatchObject({mode:"unknown",actualHTTP:true,transportAttempts:1,planningPromoted:false,unknownNotRetried:true})
}, 180_000)

test.skipIf(process.platform!=="linux")("explicit native Board HTTP Lucy start records only the independent retained verdict or a genuine host blocker",async()=>{
  const review=await pilot("review")
  expect(review).toMatchObject({mode:"review",actualHTTP:true,controlledReview:true,runtimeAligned:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,receipt:{kind:"plan-review-recorded"}})
  expect(review.guardedTransports).toBe(review.transportAttempts)
  if(review.receipt.disposition==="blocked"){expect(review.column).toBe("lucy-plan");expect(review.blockers.length).toBeGreaterThan(0)}
  else{expect(review.receipt.disposition).toBe("pass");expect(review.column).toBe("backend")}
  const unknown=await pilot("review-unknown")
  expect(unknown).toMatchObject({mode:"review-unknown",actualHTTP:true,transportAttempts:3,guardedTransports:3,unknownNotRetried:true,column:"lucy-plan"})
},180_000)

test.skipIf(process.platform!=="linux")("explicit native Board HTTP Task start preserves delegated authority, local-tool scope and retained uncertainty",async()=>{
  const ready=await pilot("task-ready")
  expect(ready).toMatchObject({mode:"task-ready",actualHTTP:true,transportAttempts:4,guardedTransports:2,controlledPlanApproval:true,exactChildCustody:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,column:"backend",receipt:{kind:"task-turn-recorded",status:"recorded-ungraded"}})
  const unknown=await pilot("task-unknown")
  expect(unknown).toMatchObject({mode:"task-unknown",actualHTTP:true,transportAttempts:3,guardedTransports:1,controlledPlanApproval:true,exactChildCustody:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,column:"backend",receipt:{kind:"task-turn-held",status:"outcome-unconfirmed"}})
},180_000)

test.skipIf(process.platform!=="linux")("explicit native Board HTTP immutable Task review retains independent blocked and uncertain outcomes",async()=>{
 const review=await pilot("task-review")
 expect(review).toMatchObject({mode:"task-review",actualHTTP:true,runtimeAligned:true,lostAcknowledgmentRecovered:true,duplicateTransport:false,column:"backend"})
 expect(["task-review-blocked","task-review-recorded"]).toContain(review.receipt.kind)
 if(review.receipt.kind==="task-review-blocked")expect(review.realHostBlockers.length).toBeGreaterThan(0)
 else expect(review.controlledVerdict).toBe(true)
 const unknown=await pilot("task-review-unknown")
 expect(unknown).toMatchObject({mode:"task-review-unknown",actualHTTP:true,unknownNotRetried:true,runtimeAligned:true,column:"backend"})
},180_000)
test.skipIf(process.platform!=="linux")("explicit native Board HTTP Task grade uses real sandbox and official signed acceptance proof",async()=>{
 const grade=await pilot("task-grade")
 expect(grade).toMatchObject({mode:"task-grade",actualHTTP:true,column:"backend"})
 if(grade.liveGradeHold){expect(grade.liveGradeHold).toBeTruthy();if(grade.pristine){expect(grade.controlledGrade).toBe(true);expect(grade.receipt.kind).toBe("task-grade-recorded");expect(grade.accepted.status).toBe("accepted")}}
 else expect(grade.controlledGrade).toBe(false)
},180_000)

test.skipIf(process.platform!=="linux")("explicit native Board HTTP General assessment requires retained signed chain and separate official closure",async()=>{
 const ready=await pilot("wp-start")
 expect(ready).toMatchObject({mode:"wp-start",actualHTTP:true,column:"finished",controlledGrade:true,controlledGeneral:true,actualPackageCommands:0,generalCalls:1,lostAcknowledgmentRecovered:true,receipt:{kind:"wp-assessment-recorded",verdict:"ready",coverage:"declared-controls-only"},closed:{kind:"wp-officially-closed",status:"officially-closed"}})
},240_000)
test.skipIf(process.platform!=="linux")("explicit native Board HTTP General uncertainty never automatically redispatches",async()=>{
 const unknown=await pilot("wp-unknown")
 expect(unknown).toMatchObject({mode:"wp-unknown",actualHTTP:true,column:"integration",unknownNotRetried:true,controlledGrade:true,controlledGeneral:true,generalCalls:1})
},240_000)
