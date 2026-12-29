import {expect,test} from "bun:test"
import {realpath,mkdtemp,mkdir,writeFile,symlink,rm} from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import {Effect,Stream} from "effect"
import {Board} from "@orchestra/schema/board"
import {BoardNative as N} from "../src/board/native"
import {acceptedRepoSpelling} from "../src/board/native-contracts"
import type {GitCli} from "../src/git-cli"
import {ToolSafetySandbox} from "../src/tool-safety-sandbox"

test("Git repository spelling never broadens retained physical custody",()=>{
 const expected=String.raw`C:\Root\Repo\Child`
 for(const same of [
  "C:/Root/Repo/Child",String.raw`C:\Root\Repo\Child`,"c:/root/repo/child",
 ])expect(acceptedRepoSpelling(same,expected,"win32")).toBe(true)
 for(const bad of [
  "C:/Root/Repo/./Child","C:/Root/Repo/Other/../Child","C:/Root//Repo/Child","C:Root/Repo/Child",
  "/Root/Repo/Child","Root/Repo/Child","D:/Root/Repo/Child","C:/Root/Repo/Foreign",
  "C:/Root/Repo/Child/",
 ])expect(acceptedRepoSpelling(bad,expected,"win32")).toBe(false)
 expect(acceptedRepoSpelling("//server/share/Repo",String.raw`\\server\share\Repo`,"win32")).toBe(true)
 expect(acceptedRepoSpelling("//server/foreign/Repo",String.raw`\\server\share\Repo`,"win32")).toBe(false)
 expect(acceptedRepoSpelling("/root/repo","/root/repo","posix")).toBe(true)
 expect(acceptedRepoSpelling("/root/./repo","/root/repo","posix")).toBe(false)
})

for(const format of ["sha1","sha256"] as const)test(`actual ${format} accepted Git artifact binds both physical worktree and common directory without weakening bytes or direct ref`,async()=>{
 const temp=await realpath(await mkdtemp(path.join(os.tmpdir(),"board-accepted-artifact-")))
 try{
  const repo=path.join(temp,"repo"), childPath=path.join(temp,"child"), foreignPath=path.join(temp,"foreign")
  await mkdir(repo)
  const safe={...ToolSafetySandbox.environment(),HOME:temp,GIT_CONFIG_NOSYSTEM:"1",GIT_CONFIG_GLOBAL:"/dev/null",GIT_OPTIONAL_LOCKS:"0"}
  const spawn=(cwd:string,args:string[],stdin:Buffer|"ignore"="ignore",env:Record<string,string>=safe):GitCli.Result=>{
   const r=Bun.spawnSync(["git","--no-optional-locks","-c","core.fsmonitor=false","-c","core.autocrlf=false","-c","core.longpaths=true",...args],{cwd,env,stdin,stdout:"pipe",stderr:"pipe"})
   const stdout=Buffer.from(r.stdout),stderr=Buffer.from(r.stderr)
   return {exitCode:r.exitCode,stdout,stderr,truncated:false,text:()=>stdout.toString("utf8")}
  }
  const git=(cwd:string,args:string[],stdin:Buffer|"ignore"="ignore")=>{
   const r=spawn(cwd,args,stdin);if(r.exitCode)throw Error("fixture git "+args[0]+" failed: "+r.stderr.toString())
   return r.text().trim()
  }
  git(repo,["init","-q","-b","main","--object-format="+format])
  git(repo,["config","core.autocrlf","false"])
  await writeFile(path.join(repo,"delivery.txt"),"exact literal delivery\n")
  git(repo,["add","--","delivery.txt"])
  git(repo,["-c","user.name=Fixture","-c","user.email=fixture@local.invalid","-c","commit.gpgsign=false","commit","-qm","base"])
  const baseSHA=git(repo,["rev-parse","HEAD"]),tree=git(repo,["rev-parse","HEAD^{tree}"])
  git(repo,["worktree","add","--detach",childPath,baseSHA])
  git(repo,["worktree","add","--detach",foreignPath,baseSHA])
  const worktree=await realpath(childPath),foreign=await realpath(foreignPath),commonDirectory=await realpath(path.join(repo,".git"))
  const gradeEventID="fixture-grade",occurredAt=1766784000000,exact=N.taskAcceptedCommit({tree,baseSHA,gradeEventID,occurredAt})
  const acceptedRef=N.taskAcceptedRef({boardProjectID:"fixture-project",issueID:"fixture-issue",taskID:"fixture-task",mandateID:"fixture-mandate",gradeEventID})
  expect(git(worktree,["hash-object","-t","commit","-w","--stdin"],exact.bytes)).toBe(exact.commitSHA)
  git(worktree,["update-ref","--no-deref",acceptedRef,exact.commitSHA,"0".repeat(exact.commitSHA.length)])
  const proof={gradeEventID,candidateEventID:"fixture-candidate",reviewReceiptID:"fixture-review",baseSHA,tree,
   sha256:"a".repeat(64),candidateRef:"fixture-candidate-ref",commitSHA:exact.commitSHA,acceptedRef,
   gradeAnchor:"b".repeat(64),policy:"local-immutable-task-v1" as const} satisfies typeof Board.NativeTaskAcceptanceProof.Type
  const scope={worktree,commonDirectory,proof,occurredAt}
  // Exact actual Git calls for every check; no synthetic object, ref, type or commit output.
  const actual:Pick<GitCli.Interface,"run">={run:(args,opts)=>Effect.gen(function*(){
   const stdin=Stream.isStream(opts.stdin)?Buffer.concat((yield* Stream.runCollect(opts.stdin).pipe(Effect.orDie)).map(x=>Buffer.from(x))):"ignore" as const
   const r=spawn(opts.cwd,args,stdin,opts.env??safe),cap=opts.maxOutputBytes
   const truncated=cap!==undefined&&r.stdout.length>cap,stdout=truncated?r.stdout.subarray(0,cap):r.stdout
   return {...r,stdout,truncated,text:()=>stdout.toString("utf8")}
  })}
  const objects={tree,baseSHA,commit:{sha:exact.commitSHA,bytes:exact.bytes}}
  expect(await Effect.runPromise(N.verifyTaskGitObjects(actual,worktree,objects))).toBe(true)
  expect(await Effect.runPromise(N.verifyTaskGitObjects(actual,worktree,{tree,baseSHA}))).toBe(true)
  for(const altered of [{...objects,tree:baseSHA},{...objects,baseSHA:tree},{...objects,tree:"f".repeat(tree.length)},{...objects,commit:{sha:exact.commitSHA,bytes:Buffer.from("wrong")}}])
   expect(await Effect.runPromise(N.verifyTaskGitObjects(actual,worktree,altered))).toBe(false)
  const batchResult=(mutate:(r:GitCli.Result)=>GitCli.Result):Pick<GitCli.Interface,"run">=>({run:(args,opts)=>actual.run(args,opts).pipe(Effect.map(r=>args.includes("--batch-command")?mutate(r):r))})
  const replace=(r:GitCli.Result,stdout:Buffer)=>({...r,stdout,text:()=>stdout.toString("utf8")})
  for(const mutate of [
   (r:GitCli.Result)=>({...r,truncated:true}),
   (r:GitCli.Result)=>({...r,exitCode:1}),
   (r:GitCli.Result)=>replace(r,r.stdout.subarray(0,r.stdout.length-1)),
   (r:GitCli.Result)=>replace(r,Buffer.concat([r.stdout,Buffer.from("extra\n")])),
   (r:GitCli.Result)=>{const bytes=Buffer.from(r.stdout);bytes[0]=0xff;return replace(r,bytes)},
   (r:GitCli.Result)=>{const bytes=Buffer.from(r.stdout);bytes[r.stdout.indexOf(10)+1]^=1;return replace(r,bytes)},
   (r:GitCli.Result)=>{const bytes=Buffer.from(r.stdout);bytes[0]=bytes[0]===97?98:97;return replace(r,bytes)},
   (r:GitCli.Result)=>replace(r,Buffer.from(r.stdout.toString("utf8").replace(" commit "," blob "))),
   (r:GitCli.Result)=>replace(r,Buffer.from(r.stdout.toString("utf8").replace(/ commit \d+\n/," commit 0\n"))),
  ]){
   const broken=batchResult(mutate)
   expect(await Effect.runPromise(N.verifyTaskGitObjects(broken,worktree,objects))).toBe(false)
   expect((await Effect.runPromise(Effect.result(N.verifyTaskAcceptedArtifact(broken,scope))))._tag).toBe("Failure")
  }
  const result=await Effect.runPromise(N.verifyTaskAcceptedArtifact(actual,scope))
  expect(N.taskAcceptedArtifactMatches(result,scope)).toBe(true)
  expect(N.taskAcceptedArtifactMatches({},scope)).toBe(false)
  const reported=(which:"root"|"common",bytes:Buffer):Pick<GitCli.Interface,"run">=>({run:(args,opts)=>actual.run(args,opts).pipe(Effect.map(r=>{
   const match=which==="root"?args.includes("--show-toplevel"):args.includes("--git-common-dir")
   return match&&!r.exitCode?{...r,stdout:bytes,text:()=>bytes.toString("utf8")}:r
  }))})
  const pathBytes=(s:string)=>Buffer.from(s+"\n","utf8")
  const refuse=async(g:Pick<GitCli.Interface,"run">)=>expect((await Effect.runPromise(Effect.result(N.verifyTaskAcceptedArtifact(g,scope))))._tag).toBe("Failure")
  // Actual Windows Git's forward slash report resolves to the exact native directory, not a lexical alias.
  // Also exercise injected same-spelling reports without substituting any object/ref data.
  for(const [which,dir] of [["root",worktree],["common",commonDirectory]] as const){
   const same=process.platform==="win32"?dir.replaceAll("\\","/"):dir
   expect(N.taskAcceptedArtifactMatches(await Effect.runPromise(N.verifyTaskAcceptedArtifact(reported(which,pathBytes(same)),scope)),scope)).toBe(true)
   await refuse(reported(which,pathBytes(foreign)))
   await refuse(reported(which,pathBytes(path.basename(dir))))
   await refuse(reported(which,Buffer.from(dir+"\nextra\n")))
   await refuse(reported(which,Buffer.from(dir+"\0\n")))
   await refuse(reported(which,Buffer.from([0xff,0x0a])))
   await refuse(reported(which,pathBytes(dir+path.sep+".."+path.sep+path.basename(dir))))
  }
  const alias=path.join(temp,"alias")
  await symlink(worktree,alias,process.platform==="win32"?"junction":"dir")
  expect(await realpath(alias)).toBe(worktree)
  await refuse(reported("root",pathBytes(alias)))
  const aliasCommon=path.join(temp,"common-alias")
  await symlink(commonDirectory,aliasCommon,process.platform==="win32"?"junction":"dir")
  expect(await realpath(aliasCommon)).toBe(commonDirectory)
  await refuse(reported("common",pathBytes(aliasCommon)))
  // Existing refs are exact rows: packed or loose direct refs qualify, symbolic or descendant refs never do.
  const direct=()=>Effect.runPromise(N.verifyTaskDirectObjectRef(actual,worktree,acceptedRef,exact.commitSHA))
  expect(await direct()).toBe(true)
  git(worktree,["pack-refs","--all","--prune"])
  expect(await direct()).toBe(true)
  const alternate=N.taskAcceptedRef({boardProjectID:"fixture-project",issueID:"fixture-issue",taskID:"alternate-task",mandateID:"fixture-mandate",gradeEventID})
  git(worktree,["update-ref","--no-deref",alternate,exact.commitSHA,"0".repeat(exact.commitSHA.length)])
  git(worktree,["symbolic-ref",acceptedRef,alternate]);expect(await direct()).toBe(false)
  git(worktree,["symbolic-ref","--delete",acceptedRef]);expect(await direct()).toBe(false)
  git(worktree,["symbolic-ref",acceptedRef,alternate+"/missing"]);expect(await direct()).toBe(false)
  git(worktree,["symbolic-ref","--delete",acceptedRef])
  git(worktree,["update-ref","--no-deref",acceptedRef+"/child",exact.commitSHA,"0".repeat(exact.commitSHA.length)])
  expect(await direct()).toBe(false)
  git(worktree,["update-ref","--no-deref","-d",acceptedRef+"/child",exact.commitSHA])
  git(worktree,["update-ref","--no-deref",acceptedRef,exact.commitSHA,"0".repeat(exact.commitSHA.length)])
  expect(await direct()).toBe(true)
  const refResult=(mutate:(r:GitCli.Result)=>GitCli.Result):Pick<GitCli.Interface,"run">=>({run:(args,opts)=>actual.run(args,opts).pipe(Effect.map(r=>args.includes("for-each-ref")?mutate(r):r))})
  expect(await Effect.runPromise(N.verifyTaskDirectObjectRef(refResult(r=>replace(r,Buffer.from(r.stdout.toString("utf8").replace(/\r?\n$/,"\r\n")))),worktree,acceptedRef,exact.commitSHA))).toBe(true)
  for(const mutate of [(r:GitCli.Result)=>({...r,truncated:true}),(r:GitCli.Result)=>replace(r,Buffer.concat([r.stdout,Buffer.from("extra\n")])),(r:GitCli.Result)=>replace(r,Buffer.alloc(0))])
   expect(await Effect.runPromise(N.verifyTaskDirectObjectRef(refResult(mutate),worktree,acceptedRef,exact.commitSHA))).toBe(false)
  const candidateRef=N.taskCandidateRef({boardProjectID:"fixture-project",issueID:"fixture-issue",taskID:"fixture-task",mandateID:"fixture-mandate",turnEventID:"fixture-turn"})
  git(worktree,["update-ref","--no-deref",candidateRef,tree,"0".repeat(tree.length)])
  expect(await Effect.runPromise(N.verifyTaskDirectObjectRef(actual,worktree,candidateRef,tree))).toBe(true)
  expect(await Effect.runPromise(N.verifyTaskGitObjects(actual,worktree,{tree,baseSHA}))).toBe(true)
  // Same real repository/object store, wrong direct ref: actual Git mutation, not forged receipt output.
  git(worktree,["update-ref","--no-deref",acceptedRef,baseSHA,exact.commitSHA])
  await refuse(actual)
  git(worktree,["update-ref","--no-deref",acceptedRef,exact.commitSHA,baseSHA])
  expect(N.taskAcceptedArtifactMatches(await Effect.runPromise(N.verifyTaskAcceptedArtifact(actual,scope)),scope)).toBe(true)
  expect(git(worktree,["rev-parse","HEAD"])).toBe(baseSHA)
  expect(git(worktree,["status","--porcelain=v1"])).toBe("")
 }finally{await rm(temp,{recursive:true,force:true})}
},30_000)
