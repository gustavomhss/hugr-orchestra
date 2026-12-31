/** Disposable Git/REST test fixture only. Never an actual activation. */
import { mkdirSync,realpathSync,writeFileSync } from "node:fs"
import path from "node:path"
import { ScopedGit,canonical,legacyPath,sha256 } from "./scoped-git"
import { identity } from "./scoped-owner"
import { activationPath } from "./scoped-activation"
const repo={id:identity.repoID,full_name:identity.repo,owner:{id:identity.ownerID,login:identity.owner,type:"User"}}
const pr=2345,prID=666666,cutoff="OWNER_AUTHORIZED_FINAL_REQUEST_AFTER_FRESH_OBSERVATION"
const when=(sec:number)=>"2026-12-30T21:00:"+String(sec).padStart(2,"0")+"Z"
function run(git:ScopedGit,...args:string[]) {
  const r=Bun.spawnSync([git.binary,...args],{cwd:git.cwd,env:{...process.env,GIT_CONFIG_GLOBAL:process.platform==="win32"?"NUL":"/dev/null",GIT_CONFIG_NOSYSTEM:"1"}})
  if(r.exitCode!==0)throw new Error("fixture Git failed: "+r.stderr.toString())
  return r.stdout.toString().trim()
}
function put(git:ScopedGit,file:string,raw:string) {
  const p=path.join(git.cwd,file);mkdirSync(path.dirname(p),{recursive:true});writeFileSync(p,raw)
}
function commit(git:ScopedGit,message:string) {run(git,"add","-A");run(git,"commit","-qm",message);return run(git,"rev-parse","HEAD")}
export function syntheticActivationComparison(merge:string,base:string) {
  return {url:"https://api.github.com/repos/"+identity.repo+"/compare/"+merge+"..."+base,base_commit:{sha:merge},merge_base_commit:{sha:merge},
    status:merge===base?"identical":"ahead",behind_by:0,ahead_by:merge===base?0:1}
}
/** Test-only synthetic readback. Never use these fabricated API receipts in a
 * hosted authorization adapter. Original Git bytes, commits and merge parents
 * are actual objects in a disposable fixture, not mocked. This helper is also
 * suitable for the separate operator/selection test fixtures. */
export function prepareSyntheticActivation(git:ScopedGit,parent:string,strictDigest:string,options:{
  recordRaw?:(raw:string)=>string;decisionRaw?:(raw:string)=>string;preexisting?:boolean
}={}) {
  run(git,"checkout","--detach","--force","-q",parent)
  const record={version:1,repository:identity.repoID,owner:identity.ownerID,pr,prID,ruleset:strictDigest,cutoff}
  const raw=options.recordRaw?.(canonical(record)+"\n")??canonical(record)+"\n"
  if(options.preexisting){put(git,activationPath,canonical(record)+"\n");parent=commit(git,"preexisting old record")}
  put(git,activationPath,raw);put(git,"docs/activation-evidence-fixture.md","synthetic exact V1 governance evidence\n")
  const draft=commit(git,"activation evidence draft")
  const diffSHA256=sha256(git.read("diff","--binary","--full-index","--no-renames","--no-ext-diff","--no-color",parent,draft,"--",".",":(exclude)"+legacyPath))
  const decision={version:1,base:parent,diffSHA256,invariants:["WM02"],reason:"Synthetic exact V1 activation proposal only",replacementEvidence:["fixture receipt"]}
  const decisionRaw=options.decisionRaw?.(JSON.stringify(decision,null,2)+"\n")??JSON.stringify(decision,null,2)+"\n"
  put(git,legacyPath,decisionRaw);run(git,"add","-A");run(git,"commit","--amend","--no-edit","-q")
  const head=run(git,"rev-parse","HEAD"),tree=run(git,"rev-parse",head+"^{tree}"),base=run(git,"commit-tree",tree,"-p",parent,"-p",head,"-m","synthetic normal activation merge")
  run(git,"checkout","--detach","--force","-q",base)
  const label="wm-approved:"+sha256(decisionRaw).slice(0,32)
  const snapshot={pull:{number:pr,id:prID,node_id:"synthetic-activation-pr",state:"closed",merged:true,draft:false,merged_at:when(20),merge_commit_sha:base,
    merged_by:repo.owner,base:{sha:parent,ref:"dev",repo},head:{sha:head,ref:"activation-fixture",repo}},
    labelPages:[[{id:111,name:label}]],eventPages:[[
      {id:112,node_id:"label-event",event:"labeled",created_at:when(10),actor:repo.owner,label:{name:label},commit_id:null},
      {id:113,node_id:"merge-event",event:"merged",created_at:when(20),actor:repo.owner,commit_id:base},
      {id:114,node_id:"close-event",event:"closed",created_at:when(21),actor:repo.owner,commit_id:null},
      {id:115,node_id:"delete-event",event:"head_ref_deleted",created_at:when(22),actor:repo.owner,commit_id:null}
    ]],comparison:syntheticActivationComparison(base,base)}
  const expected={recordSHA256:sha256(raw),pr,prID,merge:base,decisionSHA256:sha256(decisionRaw),ownerEventID:112,cutoff}
  return {base,parent,head,tree,draft,record,raw,decision,decisionRaw,label,snapshot,receipt:expected}
}


// Test-only scope. Real Git commands retain exact argv, cwd and environment;
// only the process deadline is bounded. No result is mocked, and the global
// function is restored on every synchronous return or throw. The caller must
// not use concurrent/asynchronous fixture bodies.
let fixtureActive=false
export function withBoundedGitFixture<T>(body:()=>T,cap=30_000):T {
  if(fixtureActive||!Number.isSafeInteger(cap)||cap<=0||cap>30_000)throw Error("invalid bounded Git fixture scope")
  const git=Bun.which("git")
  if(!git)throw Error("fixture requires actual Git")
  const canonical=realpathSync(git),original=Bun.spawnSync
  let infrastructure:string|undefined
  function rejectInfrastructure(reason:string) {
    infrastructure ??= reason
    return new Error("Git fixture infrastructure failure: "+infrastructure)
  }
  const bounded=((...args:unknown[])=>{
    const command=args[0],first=Array.isArray(command)?command[0]:undefined
    if(typeof first==="string"&&/(?:^|[\\/])git(?:\.exe)?$/i.test(first)) {
      if(first!==git&&first!==canonical)throw rejectInfrastructure("unexpected Git fixture executable")
      const opts=args[1]===undefined?{}:args[1]
      if(!opts||typeof opts!=="object"||Array.isArray(opts))throw rejectInfrastructure("invalid Git fixture spawn options")
      const previous=(opts as {timeout?:number}).timeout
      if(previous!==undefined&&(!Number.isSafeInteger(previous)||previous<0))throw rejectInfrastructure("invalid Git fixture subprocess timeout")
      const timeout=previous===undefined||previous===0?cap:Math.min(previous,cap)
      const start=performance.now()
      try {
        const result=Reflect.apply(original,Bun,[command,{...opts,timeout},...args.slice(2)])
        // A process kill/timeout is infrastructure failure, NOT a semantic
        // refusal. A generic negative expect may swallow it; retain a sticky
        // witness so the entire fixture fails even after such a catch.
        if(typeof result.exitCode!=="number"||result.signalCode!=null||
          (!result.success&&performance.now()-start>=timeout))
          rejectInfrastructure("Git subprocess terminated, invalid exit, or deadline exceeded")
        return result
      } catch(error) {
        rejectInfrastructure("Git subprocess spawn threw")
        throw error
      }
    }
    return Reflect.apply(original,Bun,args)
  }) as typeof Bun.spawnSync
  fixtureActive=true
  try {
    Bun.spawnSync=bounded
    const value=body()
    if(infrastructure)throw rejectInfrastructure(infrastructure)
    if(value&&typeof (value as {then?:unknown}).then==="function")throw Error("bounded Git fixture must be synchronous")
    return value
  } catch(error) {
    if(infrastructure)throw rejectInfrastructure(infrastructure)
    throw error
  } finally {
    Bun.spawnSync=original
    fixtureActive=false
  }
}
