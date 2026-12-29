import {test} from "bun:test"
import {Effect} from "effect"
import {expectSpawn} from "@orchestra/core/test/fixture/omni-expect"
import {journey,nativeBoardCase,nativeBoardStageCase} from "./v2-upstream-journey-fixture"
test('native Board stage rejects foreign, held and changed authority and preserves exact queued replay and campaign policy',()=>{
  expectSpawn(import.meta.path)
  return Effect.runPromise(Effect.scoped(journey(nativeBoardStageCase)))
},30000)
test('native Board executes exact authority frame and retained planning turn with real runner and scripted no-tool provider',()=>{
  expectSpawn(import.meta.path)
  return Effect.runPromise(Effect.scoped(journey(nativeBoardCase)))
},30000)
