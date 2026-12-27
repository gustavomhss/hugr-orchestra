import {afterAll,test} from "bun:test"
import {Effect} from "effect"
import {cleanup} from "@orchestra/relay/test/arm-harness"
import {expectSpawn} from "@orchestra/core/test/fixture/omni-expect"
import {runPhase as run} from "./v2-board-formal-outer"
afterAll(cleanup)
test("tasks-v3 root native local result, candidate, cold review, signed grade and official acceptance adversarial matrix",()=>{
  expectSpawn(import.meta.path)
  return Effect.runPromise(Effect.scoped(run(true,true,true,false,false,false,undefined,false,'root-evidence-matrix','initial-approved')))
},600000)
