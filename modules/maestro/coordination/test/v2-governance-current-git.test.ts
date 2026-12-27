import {expect,test} from "bun:test"
import fs from "node:fs/promises"
import path from "node:path"
import {Effect,Layer} from "effect"
import {AppNodeBuilder} from "@orchestra/core/effect/app-node-builder"
import {GitCli} from "@orchestra/core/git-cli"
import {expectSpawn} from "@orchestra/core/test/fixture/omni-expect"
import {GovernanceEvidenceV2} from "../src/v2/governance/evidence"
import {worktree} from "./fixture/v2-governance"

const gitLayer=AppNodeBuilder.build(GitCli.node) as Layer.Layer<GitCli.Service>
const pair=["rev-parse","--show-toplevel","--verify","HEAD"].join("\0")
const singleRoot=["rev-parse","--show-toplevel"].join("\0"),singleHead=["rev-parse","HEAD"].join("\0")
const replaced=(r:GitCli.Result,stdout:Buffer):GitCli.Result=>({...r,stdout,text:()=>stdout.toString("utf8")})

test("current Git evidence pairs only literal root and HEAD, preserving exact original fallback and dirty evidence",()=>{
 expectSpawn(import.meta.path)
 return Effect.runPromise(Effect.scoped(Effect.gen(function*(){
  const directory=yield* worktree,cli=yield* GitCli.Service
  const git=(...args:string[])=>cli.run(["-c","user.email=fixture@local.invalid","-c","user.name=Fixture","-c","commit.gpgsign=false",...args],{cwd:directory}).pipe(
   Effect.flatMap(r=>r.exitCode===0?Effect.succeed(r.text().trim()):Effect.die(new Error("fixture git "+args[0]+": "+r.stderr.toString()))))
  yield* git("init","-q","-b","main")
  yield* git("config","--local","core.autocrlf","false")
  // An unborn HEAD stays unavailable, not a guessed commit.
  expect(yield* GovernanceEvidenceV2.current(cli,directory)).toBeUndefined()
  yield* Effect.promise(async()=>{
   await fs.mkdir(path.join(directory,"nested"))
   await fs.writeFile(path.join(directory,"nested","a.txt"),"literal\n")
  })
  yield* git("add","nested/a.txt")
  yield* git("commit","-qm","base")
  const read=(cwd:string,mutation?:(r:GitCli.Result)=>GitCli.Result)=>Effect.gen(function*(){
   const calls:string[]=[]
   const traced:GitCli.Interface={...cli,run:(args,options)=>cli.run(args,options).pipe(Effect.map(r=>{
    const key=args.join("\0");calls.push(key)
    return key===pair&&mutation?mutation(r):r
   }))}
   const evidence=yield* GovernanceEvidenceV2.current(traced,cwd)
   return {evidence,calls}
  })
  const original=(cwd:string)=>read(cwd,r=>({...r,exitCode:1}))
  const fast=yield* read(directory), baseline=yield* original(directory)
  expect(fast.evidence).toEqual(baseline.evidence)
  expect(fast.evidence?.headSHA).toBe(yield* git("rev-parse","HEAD"))
  expect(fast.evidence?.branch).toBe("main")
  expect(fast.calls[0]).toBe(pair)
  expect(fast.calls.includes(singleRoot)).toBe(false)
  expect(fast.calls.includes(singleHead)).toBe(false)
  expect(baseline.calls.slice(0,3)).toEqual([pair,singleRoot,singleHead])
  const nested=yield* read(path.join(directory,"nested")), nestedBaseline=yield* original(path.join(directory,"nested"))
  expect(nested.evidence).toEqual(nestedBaseline.evidence)
  expect(nested.calls.slice(0,3)).toEqual([pair,singleRoot,singleHead])
  for(const destroy of [
   (r:GitCli.Result)=>({...r,truncated:true}),
   (r:GitCli.Result)=>replaced(r,Buffer.from([0xff,0x0a])),
   (r:GitCli.Result)=>replaced(r,Buffer.from(directory+"\nnot-a-sha\n")),
   (r:GitCli.Result)=>replaced(r,Buffer.from(directory+"\n"+fast.evidence!.headSHA)), // no final EOL
   (r:GitCli.Result)=>replaced(r,Buffer.from(directory+"\n"+fast.evidence!.headSHA+"\nextra\n")),
   (r:GitCli.Result)=>replaced(r,Buffer.from("relative\n"+fast.evidence!.headSHA+"\n")),
   (r:GitCli.Result)=>replaced(r,Buffer.from(directory+path.sep+"."+ "\n"+fast.evidence!.headSHA+"\n")),
   (r:GitCli.Result)=>replaced(r,Buffer.from("foreign"+directory+"\n"+fast.evidence!.headSHA+"\n")),
  ]){
   const fallback=yield* read(directory,destroy)
   expect(fallback.evidence).toEqual(baseline.evidence)
   expect(fallback.calls.slice(0,3)).toEqual([pair,singleRoot,singleHead])
  }
  yield* git("checkout","--detach","HEAD")
  const detached=yield* read(directory)
  expect(detached.evidence).toEqual((yield* original(directory)).evidence)
  expect(detached.evidence?.branch).toBe("DETACHED")
  yield* Effect.promise(async()=>{
   await fs.writeFile(path.join(directory,"nested","a.txt"),"changed\n")
   await fs.writeFile(path.join(directory,"new.txt"),"untracked\n")
  })
  const dirty=yield* read(directory)
  expect(dirty.evidence).toEqual((yield* original(directory)).evidence)
  expect(dirty.evidence?.changedPaths).toEqual(["nested/a.txt","new.txt"])
  expect(dirty.evidence?.untrackedFiles.map(x=>x.file)).toEqual(["new.txt"])
  expect(dirty.evidence?.diffSHA256).not.toBe(detached.evidence?.diffSHA256)
  expect(dirty.evidence?.headSHA).toBe(detached.evidence?.headSHA)
 }).pipe(Effect.provide(gitLayer))))
},30_000)
