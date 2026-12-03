export * as ClaudeCodeContribution from "./contribution"

import type { Host } from "@orchestra/core/host"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { makeLocationNode } from "@orchestra/core/effect/app-node"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { Effect, Layer, Semaphore, Stream } from "effect"
import { ClaudeCodeSDK } from "../sdk"
import { ClaudeCodeAccountV2 } from "./account"
import { ClaudeCodeCatalog } from "./catalog"
import { ClaudeCodeDescriptor } from "./descriptor"

// Each Location owns one lazy host, so its governance and pending background turns persist across streams.
export const make = Effect.gen(function* () {
  const sdk = yield* ClaudeCodeSDK.Service
  const env = yield* ClaudeCodeSDK.Environment
  const account = yield* ClaudeCodeAccount.Service
  const host = successfulOnce(Effect.gen(function* () {
    const { ClaudeCodeHost } = yield* Effect.promise(() => import("./host"))
    return yield* ClaudeCodeHost.make.pipe(
      Effect.provideService(ClaudeCodeSDK.Service, sdk),
      Effect.provideService(ClaudeCodeSDK.Environment, env),
      Effect.provideService(ClaudeCodeAccount.Service, account),
    )
  }))
  return {
    id: ClaudeCodeDescriptor.ID,
    stateKey: ClaudeCodeDescriptor.STATE_KEY,
    describeModel: ClaudeCodeDescriptor.describeModel(account),
    stream: (turn) => Stream.unwrap(host.pipe(Effect.map((loaded) => loaded.stream(turn)))),
  } satisfies ExecutionHost.Interface
})

/** Serialize initialization, retaining only a successful value. Interruptions and defects leave the next caller free to retry. */
export function successfulOnce<A, E, R>(load: Effect.Effect<A, E, R>) {
  const semaphore = Semaphore.makeUnsafe(1)
  const state: { result?: { value: A } } = {}
  return semaphore.withPermit(Effect.suspend(() => state.result
    ? Effect.succeed(state.result.value)
    : load.pipe(Effect.tap((value) => Effect.sync(() => { state.result = { value } }))),
  ))
}

export const node = makeLocationNode({
  service: ExecutionHost.Service,
  layer: Layer.effect(ExecutionHost.Service, make.pipe(Effect.map((host) => ExecutionHost.of([host])))),
  deps: [ClaudeCodeSDK.node, ClaudeCodeAccount.node],
})

export const contribution: Host.Contribution = {
  id: "engine-claude-code",
  replacements: [[ExecutionHost.node, node], [ClaudeCodeAccount.node, ClaudeCodeAccountV2.node]],
  references: ClaudeCodeCatalog.layer,
}
