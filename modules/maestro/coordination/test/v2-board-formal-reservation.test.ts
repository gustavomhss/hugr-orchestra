import {afterAll,test} from "bun:test"
import {Effect} from "effect"
import {cleanup} from "@orchestra/relay/test/arm-harness"
import {runPhase as run} from "./v2-board-formal-outer"
afterAll(cleanup)
const formalPlan=(...args:Parameters<typeof run>)=>Effect.runPromise(Effect.scoped(run(...args)))
test("campaign delegated Task native grant to pristine Relay arm without direct owner approval",()=>formalPlan(true,true),30000)

for(const race of ['grant','reserve','create'] as const)test('tasks-v3 owner revision fences '+race,()=>formalPlan(true,true,true,false,false,false,race),30000)

test('tasks-v3 composed preparation reconciles native input ACK without wake',()=>formalPlan(true,true,true,false,false,false,undefined,true),60000)

test("tasks-v3 exact native mandate proof currency and retained receipt races",()=>formalPlan(true,true,true,false,false,false,'proof'),30000)
