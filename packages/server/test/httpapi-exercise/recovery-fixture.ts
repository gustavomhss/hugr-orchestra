import { Board } from "@orchestra/core/board/board"
import { Database } from "@orchestra/core/database/database"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import type { Host } from "@orchestra/core/host"
import { SessionRecovery } from "@orchestra/core/session/recovery"
import { SessionSchema } from "@orchestra/core/session/schema"
import { Effect, Exit, Layer } from "effect"
import { check } from "./assertions"

/** Seeds durable evidence through the real journal; no route, recovery service or response is replaced. */
export function recoveryFixture() {
  const state: { database?: Database.Interface; board?: Board.Interface } = {}
  const contribution: Host.Contribution = {
    id: "httpapi-recovery-evidence",
    // Declare both real service dependencies in the root graph. References are
    // intentionally restricted to the host's Context.Reference override services.
    nodes: [makeGlobalNode({
      name: "httpapi-recovery-evidence-capture",
      layer: Layer.effectDiscard(Effect.gen(function* () {
        state.database = yield* Database.Service
        state.board = yield* Board.Service
      })),
      deps: [Database.node, Board.node],
    })],
  }
  return {
    contribution,
    seedBoard: (coreProjectID: string) => Effect.gen(function* () {
      const board = state.board
      check(board !== undefined, "Board seed requires initialized HTTP application")
      yield* board.project({ key: "NAT", name: "Native exercise", repo: coreProjectID, reason: "Exercise fixture" })
      const project = yield* board.nativeProject(coreProjectID)
      check(project.kind === "bound", "Board seed must uniquely bind selected project")
      return { coreProjectID, projectID: project.project.id }
    }).pipe(Effect.orDie),
    hold: (id: string) => Effect.gen(function* () {
      check(state.database !== undefined, "recovery seed requires an initialized HTTP application")
      const db = state.database.db
      const attempt = yield* SessionRecovery.begin(db, SessionSchema.ID.make(id), 1)
      yield* SessionRecovery.dispatch(db, attempt)
      const callID = "httpapi-unobserved-call"
      yield* SessionRecovery.tool(db, attempt, { callID, name: "external_write", executor: "host" })
      check(yield* SessionRecovery.finish(db, attempt, Exit.fail("fixture interrupted before receiving a tool result")),
        "the real journal must retain a hold for the unobserved tool")
      return { attemptID: attempt.id, callID }
    }).pipe(Effect.orDie),
  }
}
