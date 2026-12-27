import {afterAll,test} from "bun:test"
import {Effect} from "effect"
import {cleanup} from "@orchestra/relay/test/arm-harness"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import {runPhase as run} from "./v2-board-formal-outer"
afterAll(cleanup)
const formalPlan=(...args:Parameters<typeof run>)=>Effect.runPromise(Effect.scoped(run(...args)))
test("tasks-v3 exact reviewed selected workflow and physical Task scope with delegated stage",() => {
  expectSpawn(import.meta.path)
  return formalPlan(true,true,true,false,false,false,undefined,false,'continuous','repair-proof')
},600000)
