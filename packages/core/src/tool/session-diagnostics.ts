export * as SessionDiagnosticsTool from "./session-diagnostics"

import { ToolFailure } from "@orchestra/llm"
import { Effect, Layer, Schema } from "effect"
import { Database } from "../database/database"
import { makeLocationNode } from "../effect/app-node"
import { Location } from "../location"
import { PermissionV2 } from "../permission"
import { SessionDiagnostics } from "../session/diagnostics"
import { SessionSchema } from "../session/schema"
import { ToolPermissionFailure } from "./permission-failure"
import { ToolRegistry } from "./registry"
import { Tool } from "./tool"
import { Tools } from "./tools"

export const name = "session_diagnostics"
export const Input = Schema.Struct({
  includeChildren: Schema.optional(Schema.Boolean).annotate({ description: "Include descendants in this project's current location (default true)." }),
})
export const Output = Schema.Struct({
  rootSessionID: SessionSchema.ID,
  includeChildren: Schema.Boolean,
  sessionLimit: Schema.Number,
  sessionsTruncated: Schema.Boolean,
  unavailableSessions: Schema.Number,
  sessions: Schema.Array(SessionDiagnostics.Summary),
})

const layer = Layer.effectDiscard(Effect.gen(function* () {
  const tools = yield* Tools.Service
  const permission = yield* PermissionV2.Service
  const location = yield* Location.Service
  const database = yield* Database.Service
  const scope = { projectID: location.project.id, directory: location.directory, workspaceID: location.workspaceID }
  yield* tools.register({
    [name]: Tool.make({
      description: "Inspect bounded native session diagnostics: recorded token usage, provider/catalog cost, completed turn durations, model and tool counts, failures and unknown coverage. Includes only this session and authorized descendants in the same location. No transcript or tool content. Do not treat incomplete accounting as zero, summed durations as elapsed time, or repeated calls as retries.",
      input: Input,
      output: Output,
      toModelOutput: ({ output }) => [{ type: "text", text: JSON.stringify(output) }],
      execute: (input, context) => Effect.gen(function* () {
        const source = { type: "tool" as const, messageID: context.assistantMessageID, callID: context.toolCallID }
        const assert = (sessionID: SessionSchema.ID) => permission.assert({ sessionID, agent: context.agent,
          action: name, resources: [sessionID], save: [sessionID], source })
        yield* assert(context.sessionID)
        if (!(yield* SessionDiagnostics.locate(context.sessionID, scope)))
          return yield* Effect.fail(new ToolFailure({ message: "The current session is unavailable in this location." }))
        const includeChildren = input.includeChildren ?? true
        const queue = [context.sessionID]
        const seen = new Set(queue)
        const sessions: SessionDiagnostics.Summary[] = []
        const coverage = { sessionsTruncated: false, unavailableSessions: 0 }
        for (const sessionID of queue) {
          if (sessionID !== context.sessionID) yield* assert(sessionID)
          const summary = yield* SessionDiagnostics.collect({ sessionID, scope })
          if (!summary) {
            coverage.unavailableSessions++
            continue
          }
          sessions.push(summary)
          if (!includeChildren) continue
          const remaining = SessionDiagnostics.LIMITS.sessions - queue.length
          // One extra candidate covers a corrupt ancestry cycle without hiding an omitted unvisited child.
          const children = yield* SessionDiagnostics.children(sessionID, scope, remaining + 1)
          for (const child of children) {
            if (seen.has(child.sessionID)) continue
            if (queue.length >= SessionDiagnostics.LIMITS.sessions) {
              coverage.sessionsTruncated = true
              break
            }
            seen.add(child.sessionID)
            queue.push(child.sessionID)
          }
        }
        return { rootSessionID: context.sessionID, includeChildren, sessionLimit: SessionDiagnostics.LIMITS.sessions,
          ...coverage, sessions }
      }).pipe(Effect.provideService(Database.Service, database),
        Effect.mapError((error) => ToolPermissionFailure.of(error) ?? new ToolFailure({ message: "The current session is unavailable in this location." }))),
    }),
  }).pipe(Effect.orDie)
}))

export const node = makeLocationNode({ name: "tool/session-diagnostics", layer,
  deps: [ToolRegistry.node, PermissionV2.node, Location.node, Database.node] })
