import {afterAll,test} from "bun:test"
import {Effect} from "effect"
import {cleanup} from "@orchestra/relay/test/arm-harness"
import {runPhase as run} from "./v2-board-legacy-outer"
afterAll(cleanup)
// Measured Windows native integration envelope (run 52181635533); not a product deadline.
const windowsIntegrationTimeout=process.platform==='win32'?60_000:30_000
test("real Board dispatch and recorded proposal compose with native approval and reservation: complete",()=>Effect.runPromise(Effect.scoped(run("complete"))),windowsIntegrationTimeout)
