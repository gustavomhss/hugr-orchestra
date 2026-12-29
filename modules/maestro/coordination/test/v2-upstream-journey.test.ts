import {test} from "bun:test"
import {Effect} from "effect"
import {journey,wind,handoff} from "./v2-upstream-journey-fixture"
test("a native planning Task returns a partial wind-tunnel witness to Maestro without adoption", () =>
  Effect.runPromise(Effect.scoped(journey(wind))))

test("a native planning Task rejects stale bytes and returns the pinned Task proposal without dispatch", () =>
  Effect.runPromise(Effect.scoped(journey(handoff))))
