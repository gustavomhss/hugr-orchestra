import {afterAll,test} from "bun:test"
import {Effect} from "effect"
import {cleanup} from "@orchestra/relay/test/arm-harness"
import {runPhase as run} from "./v2-board-formal-outer"
afterAll(cleanup)
// Measured Windows native integration envelope (runs 52181635533, 52323016912); not a product deadline.
const windowsIntegrationTimeout=process.platform==='win32'?60_000:30_000
const formalPlan=(...args:Parameters<typeof run>)=>Effect.runPromise(Effect.scoped(run(...args)))
test("campaign delegated Task native grant to pristine Relay arm without direct owner approval",()=>formalPlan(true,true,false,false,false,false,undefined,false,'continuous','initial-approved'),30000)

test("tasks-v2 campaign proposal guards, generation and exact replay before authorization",()=>formalPlan(true,true,false,false,false,false,undefined,false,'v2-campaign-proposal-matrix','initial-approved'),30000)
test("tasks-v2 campaign grant and reservation custody, interrupted child binding and pristine arm controls",()=>formalPlan(true,true,false,false,false,false,undefined,false,'v2-campaign-grant-reserve-matrix','initial-approved'),windowsIntegrationTimeout)
test("tasks-v2 campaign native queued admission, revocation and stale-generation refusal",()=>formalPlan(true,true,false,false,false,false,undefined,false,'v2-campaign-queue-generation-matrix','initial-approved'),windowsIntegrationTimeout)
test("tasks-v2 campaign exact queue cap, native admission ACK loss and no-wake custody",()=>formalPlan(true,true,false,false,false,false,undefined,false,'v2-campaign-queue-fault-matrix','initial-approved'),windowsIntegrationTimeout)

test("tasks-v2 owner compatibility authorizes exact Task reservation and pristine Relay arm",()=>formalPlan(true,false,false,false,false,false,undefined,false,'continuous','initial-approved'),windowsIntegrationTimeout)
test("tasks-v2 explicit owner proposal and grant reservation custody before pristine arm",()=>formalPlan(true,false,false,false,false,false,undefined,false,'v2-owner-compatibility-matrix','initial-approved'),windowsIntegrationTimeout)

for(const race of ['grant','reserve','create'] as const)test('tasks-v3 owner revision fences '+race,()=>formalPlan(true,true,true,false,false,false,race,false,'continuous','initial-approved'),windowsIntegrationTimeout)

test('tasks-v3 composed preparation reconciles native input ACK without wake',()=>formalPlan(true,true,true,false,false,false,undefined,true,'continuous','initial-approved'),60000)

test("tasks-v3 exact native mandate proof currency and retained receipt races",()=>formalPlan(true,true,true,false,false,false,'proof',false,'continuous','initial-approved'),windowsIntegrationTimeout)

test("tasks-v3 retained native plan review final currency and row identity remain exact",()=>formalPlan(true,true,true,false,false,false,'review-proof',false,'continuous','initial-approved'),30000)
