import {afterAll,test} from "bun:test"
import {Effect} from "effect"
import {cleanup} from "@orchestra/relay/test/arm-harness"
import {runPhase as run} from "./v2-board-formal-outer"
afterAll(cleanup)
// Measured Windows native integration envelope (run 52181635533); not a product deadline.
const windowsIntegrationTimeout=process.platform==='win32'?60_000:30_000
const formalPlan=(...args:Parameters<typeof run>)=>Effect.runPromise(Effect.scoped(run(...args)))
test("reserved Board author binds formal plan to exact native Maestro admission",()=>formalPlan(false),windowsIntegrationTimeout)

test("tasks-v2 exact Task contracts survive actual controlled FIX_FIRST and fresh approval",()=>formalPlan(true,false,false,false,false,false,undefined,false,'repair-proof'),windowsIntegrationTimeout)

test("tasks-v3 owner policy drift holds stale Lucy plan review before any controlled turn",()=>formalPlan(true,true,true,false,true),30000)

test('tasks-v2 recorded Lucy rejection remains held with exact historical review',()=>formalPlan(true,false,false,false,false,true),30000)

test('tasks-v3 actual owner-pinned plan FIX_FIRST then fresh independent approval preserves exact Task graph and workflow bindings',()=>formalPlan(true,true,true,false,false,false,undefined,false,'repair-proof'),windowsIntegrationTimeout)
