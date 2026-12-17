import { expect, test } from "bun:test"
import { mkdir, writeFile } from "node:fs/promises"
import { createHash } from "node:crypto"
import path from "node:path"
import { Effect } from "effect"
import { prepareAtlasGenesisRefreshCandidate } from "../src/atlas-genesis"
import type { AppProcess } from "../src/process"
import { tmpdir } from "./fixture/tmpdir"

test("attested candidate fails closed for missing, stale or mismatched operator binding", async () => {
  await using temp = await tmpdir()
  const project=path.join(temp.path,"project")
  await mkdir(project)
  const exe=path.join(temp.path,"orchestra-genesis")
  const config=path.join(temp.path,"operator.json")
  const executableSha256=createHash("sha256").update("synthetic-reader").digest("hex")
  const generation="a".repeat(64)
  const scopes=["orchestra.s1","orchestra.interfaces","orchestra.s3.agents","atlas-continuity-rag-genesis","s5-isolated-20261129"].map(scope=>({scope,manifest:"b".repeat(64),entry:"sample",result:"c".repeat(64),artifacts:1}))
  const mounts=scopes.map(s=>({scope:s.scope,manifest:s.manifest,root:project,candidate:"d".repeat(64)}))
  const binding={schema:"atlas-generation-request-binding/v1",requestSha256:"e".repeat(64),mounts}
  await writeFile(exe,"synthetic-reader")
  await writeFile(config,JSON.stringify({project,generation,carrier:project,executable:exe,executableSha256,request:path.join(project,"deliberately-absent.json")}))
  const prior=process.env.ORCHESTRA_ATLAS_GENESIS_CONFIG
  process.env.ORCHESTRA_ATLAS_GENESIS_CONFIG=config
  try {
    let responseScenariosChecked=0
    for (const [response,message] of [
      [{kind:"generation",generation,scopes},"Invalid Genesis generation response"],
      [{kind:"generation",generation:"f".repeat(64),scopes,requestBinding:binding},"Genesis carrier returned a different generation"],
      [{kind:"generation",generation,scopes,requestBinding:{...binding,mounts:[{...mounts[0]!,manifest:"f".repeat(64)},...mounts.slice(1)]}},"Genesis request binding mismatches active scopes"],
    ] as const) {
      let calls=0
      const processes={run:(command: { _tag:string; command:string; args:readonly string[] })=>{
        calls++
        expect(command._tag).toBe("StandardCommand")
        expect(command.command).toBe(exe)
        expect(command.args).toEqual(["generation-read",project,path.join(project,"deliberately-absent.json"),"--request-binding"])
        return Effect.succeed({exitCode:0,stdout:Buffer.from(JSON.stringify(response))})
      }} as unknown as AppProcess.Interface
      await expect(Effect.runPromise(prepareAtlasGenesisRefreshCandidate(project,processes))).rejects.toMatchObject({message})
      expect(calls).toBe(1)
      responseScenariosChecked++
    }
    expect(responseScenariosChecked).toBe(3)
    for (const [pin,message] of [
      [undefined,"Attested Genesis reading requires executable integrity verification"],
      ["0".repeat(64),"Genesis reader failed integrity verification"],
    ] as const) {
      await writeFile(config,JSON.stringify({project,generation,carrier:project,executable:exe,executableSha256:pin,request:path.join(project,"deliberately-absent.json")}))
      let calls=0
      const processes={run:()=>{calls++;throw new Error("pin should prevent execution")}} as unknown as AppProcess.Interface
      await expect(Effect.runPromise(prepareAtlasGenesisRefreshCandidate(project,processes))).rejects.toMatchObject({message})
      expect(calls).toBe(0)
    }
  } finally {
    if(prior===undefined) delete process.env.ORCHESTRA_ATLAS_GENESIS_CONFIG
    else process.env.ORCHESTRA_ATLAS_GENESIS_CONFIG=prior
  }
})
