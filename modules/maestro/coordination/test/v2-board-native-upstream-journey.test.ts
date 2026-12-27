import {test} from "bun:test"
import {Effect} from "effect"
import {journey,nativeBoardCase} from "./v2-upstream-journey-fixture"
test('native Board executes exact authority frame and retained planning turn with real runner and scripted no-tool provider',()=>Effect.runPromise(Effect.scoped(journey(nativeBoardCase))),30000)
