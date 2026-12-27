import {afterAll,test} from "bun:test"
import {Effect} from "effect"
import {cleanup} from "@orchestra/relay/test/arm-harness"
import {runPhase as run} from "./v2-board-legacy-outer"
afterAll(cleanup)
test("real Board dispatch and recorded proposal compose with native approval and reservation: revoke",()=>Effect.runPromise(Effect.scoped(run("revoke"))),30000)
