import {afterAll,test} from "bun:test"
import {Effect} from "effect"
import {cleanup} from "@orchestra/relay/test/arm-harness"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import {runPhase as run} from "./v2-board-formal-outer"
afterAll(cleanup)
const formalPlan=(...args:Parameters<typeof run>)=>Effect.runPromise(Effect.scoped(run(...args)))
test("tasks-v3 exact owner policy drift holds official closure even after restored content",() => {
  expectSpawn(import.meta.path)
  return formalPlan(true,true,true,true,false,false,undefined,false,'continuous','initial-approved')
},600000)
