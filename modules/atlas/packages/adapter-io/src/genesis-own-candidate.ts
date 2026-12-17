import { join } from "node:path"
import { createHash } from "node:crypto"
import { readGenesisJSON, readGenesisKnowledge } from "./genesis-knowledge.js"
import { checkCandidate, sourceKey, sourcePath } from "./genesis-own-check.js"
import { readMembers } from "./own-review.js"
import { headSha, runGit } from "./run-git.js"

const max = 64 * 1024 * 1024
function committed(repo:string,head:string,path:string) {
  const rows=runGit(repo,["ls-tree","-z",head,"--",path]).split("\0").filter(Boolean)
  const row=rows.length===1?/^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/.exec(rows[0]!):null
  if(!row || row[2]!==path) throw Error("Source missing")
  const blob=row[1]!
  const bytes=new TextEncoder().encode(runGit(repo,["cat-file","blob",blob],{maxBuffer:max}))
  if(createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex")!==blob) throw Error("Invalid source")
  return {blob,bytes}
}
/** Evidence verification only; does not attest caller authority or generate a skill. */
export async function readRefreshEvidence(repo:string,active:{generation:string;scopes:Parameters<typeof readGenesisKnowledge>[0]},mounts:Parameters<typeof readGenesisKnowledge>[1]) {
  try {
    const head=headSha(repo)
    if(!head || !/^[a-f0-9]{40}$/.test(head)) throw Error()
    const inv=committed(repo,head,"docs/atlas-ownership/inventory.json")
    const {members}=readMembers(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(inv.bytes)))
    if(!members.get("apps/cli")?.has(sourcePath)) throw Error()
    const blob=committed(repo,head,sourcePath)
    if (new Set(mounts.map(m=>m.scope)).size!==mounts.length) throw Error()
    const docs=await readGenesisKnowledge(active.scopes,mounts)
    const refs=docs.filter(d=>d.key===sourceKey).map(({scope,key,manifest,artifact,result,receipt})=>({scope,key,manifest,artifact,result,receipt}))
    if (refs.length!==1) throw Error()
    const matched=mounts.find(m=>m.scope===refs[0]!.scope && m.manifest===refs[0]!.manifest)
    if (!matched) throw Error()
    const candidate=await checkCandidate(active.generation,refs,hash=>{
      if(!/^[0-9a-f]{64}$/.test(hash)) throw Error()
      return readGenesisJSON(join(matched.root,".atlas","cas",hash.slice(0,2),hash),max)
    },{head,...blob})
    if(headSha(repo)!==head) throw Error()
    return candidate
  } catch { throw Error("Genesis review candidate unavailable") }
}
