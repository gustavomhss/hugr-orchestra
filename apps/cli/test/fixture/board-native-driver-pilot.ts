import { expect } from "bun:test"
import { randomBytes } from "node:crypto"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { AppProcess } from "@orchestra/core/process"
import { Omni } from "@orchestra/core/omni"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"

const fixture=fileURLToPath(new URL("./board-native-reconcile-setup.ts",import.meta.url))
// Enter through prepare/finish's normal executable: the new scoped mode returns after actual HTTP start.
const entry=fileURLToPath(new URL("./board-native-reconcile.ts",import.meta.url))

export async function pilot(mode:"ready"|"clarify"|"cap-during"|"unknown"|"review"|"review-unknown"|"task-ready"|"task-unknown"|"task-review"|"task-review-unknown"|"task-grade"|"wp-start"|"wp-unknown"){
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
    ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_STAGE:"1",ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_RECONCILE:"1",
    ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_TASK_PLAN:"1",
    ...(mode==="task-ready"?{BOARD_NATIVE_TASK_START_FIXTURE:"ready",BOARD_NATIVE_TASK_RECONCILE_POSITIVE_FIXTURE:"1"}:mode==="task-unknown"?{BOARD_NATIVE_TASK_START_FIXTURE:"unknown",BOARD_NATIVE_TASK_RECONCILE_HELD_FIXTURE:"1"}:mode==="task-review"?{BOARD_NATIVE_TASK_REVIEW_START_FIXTURE:"review",BOARD_NATIVE_TASK_REVIEW_PREPARE_POSITIVE_FIXTURE:"1"}:mode==="task-review-unknown"?{BOARD_NATIVE_TASK_REVIEW_START_FIXTURE:"review-unknown",BOARD_NATIVE_TASK_REVIEW_PREPARE_POSITIVE_FIXTURE:"1"}:mode==="task-grade"?{BOARD_NATIVE_TASK_REVIEW_START_FIXTURE:"grade",BOARD_NATIVE_TASK_ACCEPT_POSITIVE_FIXTURE:"1"}:mode.startsWith("wp-")?{BOARD_NATIVE_TASK_REVIEW_START_FIXTURE:mode,BOARD_NATIVE_WP_CLOSE_POSITIVE_FIXTURE:"1"}:{BOARD_NATIVE_START_PLANNING_FIXTURE:mode}),
  }
  try{
    const binaries=Omni.locate()
    expectSpawn(import.meta.path)
    const result=await Effect.runPromise(Effect.gen(function*(){
      const processes=yield* AppProcess.Service
      return yield* processes.run(ChildProcess.make(process.execPath,["--no-env-file",entry,project,"--driver-omni",path.resolve(binaries.addon),path.resolve(binaries.supervisor)],{cwd:path.resolve(path.dirname(fixture),"../.."),env,extendEnv:false,stdin:"ignore",stdout:"pipe",stderr:"pipe"}),{timeout:mode.startsWith("wp-")?180_000:90_000,maxOutputBytes:16*1024*1024,maxErrorBytes:2*1024*1024,requireCompleteOutput:true})
    }).pipe(Effect.provide(LayerNode.compile(AppProcess.node)),Effect.scoped))
    const out=result.stdout.toString("utf8"),err=result.stderr.toString("utf8"),exit=result.exitCode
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
