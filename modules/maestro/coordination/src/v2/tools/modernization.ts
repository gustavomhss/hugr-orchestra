export * as MaestroModernizationTools from "./modernization"

import { Effect, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import type { Location } from "@orchestra/core/location"
import type { PermissionV2 } from "@orchestra/core/permission"
import { ToolPermissionFailure } from "@orchestra/core/tool/permission-failure"
import { Tool } from "@orchestra/core/tool/tool"
import { ModernizationCapture } from "../../modernization/capture"
import { ModernizationSchema } from "../../modernization/schema"
import type { MaestroChainTools } from "./chain"
import type { MaestroToolGate } from "./gate"

export const name = "maestro_assess_modernization"

export function tools(input: {
  readonly services: MaestroChainTools.Services
  readonly gate: MaestroToolGate.Gate
  readonly permission: PermissionV2.Interface
  readonly location: Location.Interface
}) {
  return {
    [name]: Tool.make({
      description: "Assess a modernization-evidence-v1 manifest relative to the current Git worktree root. Read-only, Maestro only. Pins current committed HEAD and baseline source, checks hashes, named rule/assertion/test links, JUnit/TRX outcomes, same-input exact output comparisons, ten fresh distinct inputs and a mutation canary. Returns retained-evidence consistency only: consistent, incomplete or contradictory. Imported reports do not authenticate execution, independence or behavioral equivalence; this is never release approval. Load maestro-modernization for the governed pilot workflow.",
      input: ModernizationSchema.Input,
      output: Schema.String,
      execute: (params, context) => Effect.gen(function* () {
        yield* input.gate(context, AgentV2.defaultID, "Modernization evidence assessment requires Maestro")
        const session = yield* input.services.store.get(context.sessionID)
        if (!session || session.projectID !== input.location.project.id ||
          session.location.directory !== input.location.directory || session.location.workspaceID !== input.location.workspaceID)
          return yield* new Tool.Failure({ message: "Modernization evidence requires the calling Session's current project and location", metadata: { reason: "modernization-location-mismatch" } })
        const source = { type: "tool" as const, messageID: context.assistantMessageID, callID: context.toolCallID }
        const authorize = (action: string, resources: readonly string[]) => input.permission.assert({
          action, resources: [...resources], sessionID: context.sessionID, agent: context.agent, source,
        }).pipe(Effect.mapError((error) => ToolPermissionFailure.of(error) ?? new Tool.Failure({ message: "Modernization evidence read was not permitted", error })))
        yield* authorize(name, [input.location.directory])
        const located = yield* input.services.atlas.git.run(["rev-parse", "--show-toplevel"], {
          cwd: input.location.directory, maxOutputBytes: 8192, timeout: "10 seconds",
          env: { GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "", GIT_TERMINAL_PROMPT: "0" },
        })
        if (located.exitCode !== 0 || located.truncated) return yield* new Tool.Failure({ message: "Modernization evidence requires a local Git worktree" })
        const root = yield* input.services.atlas.fs.realPath(located.stdout.toString("utf8").trimEnd())
        const result = yield* ModernizationCapture.read({
          git: input.services.atlas.git, root, manifest: params.manifest, authorize: (file) => authorize("read", [file]),
        })
        return JSON.stringify({ ...result, manifest: params.manifest })
      }).pipe(Effect.mapError((error) => error instanceof Tool.Failure ? error : new Tool.Failure({ message: "Modernization evidence acquisition unavailable", error }))),
    }),
  }
}
