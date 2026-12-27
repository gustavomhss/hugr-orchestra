import {afterAll,test} from "bun:test"
import {Effect} from "effect"
import {cleanup} from "@orchestra/relay/test/arm-harness"
import {runPhase as run} from "./v2-board-legacy-outer"
afterAll(cleanup)
test("real Board dispatch and recorded proposal compose with native approval and reservation: complete",()=>Effect.runPromise(Effect.scoped(run("complete"))),30000)
