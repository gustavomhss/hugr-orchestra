export * as SessionHooks from "./hooks"

import { type Context, Effect } from "effect"
import { existsSync } from "fs"
import type { PromptInput } from "@orchestra/schema/prompt-input"
import type { Database } from "../database/database"
import type { ToolSafety } from "../tool-safety"
import { PromptBlockedError } from "./error"
import { SessionInput } from "./input"
import type { SessionMessage } from "./message"
import type { SessionSchema } from "./schema"
import type { SessionStore } from "./store"

export function make<E>(services: {
  readonly store: SessionStore.Interface
  readonly placement: Context.Service.Shape<typeof SessionStore.PlacementService>
  readonly data: string
  readonly db: Database.Interface["db"]
  readonly get: (sessionID: SessionSchema.ID) => Effect.Effect<SessionSchema.Info, E>
}) {
  // Only a project with an installed hook profile needs Location services at admission.
  const run = Effect.fnUntraced(function* (
    session: SessionSchema.Info,
    event: Pick<ToolSafety.SessionEvent, "operation" | "text" | "messageID">,
  ) {
    const { RelayHookInstall } = yield* Effect.promise(() => import("../relay-hook-install"))
    if (!existsSync(RelayHookInstall.file(services.data, session.projectID))) return
    const { ToolRegistry } = yield* Effect.promise(() => import("../tool/registry"))
    return {
      session,
      notes: yield* services.placement.provideLocation(session, ToolRegistry.Service.use((registry) =>
        registry.session({ ...event, sessionID: session.id, ...(session.agent ? { agent: session.agent } : {}) }),
      )),
    }
  })

  const prompt = Effect.fnUntraced(function* (input: {
    readonly id: SessionMessage.ID
    readonly sessionID: SessionSchema.ID
    readonly prompt: PromptInput.Prompt
  }) {
    const session = yield* services.get(input.sessionID)
    // Durable message IDs are reconciled during admission, without asking again.
    if ((yield* SessionInput.find(services.db, input.id)) || (yield* services.store.message(input.id))) return
    return yield* run(session, { operation: "prompt", text: input.prompt.text, messageID: input.id }).pipe(
      Effect.catch((error) => {
        const cause = error as { _tag?: string; reason?: string; message?: string }
        const denied = cause._tag === "ToolSafety.Denied"
        return new PromptBlockedError({
          sessionID: session.id,
          reason: (denied ? cause.reason : undefined) ?? "relay-hook-location-acquisition",
          detail: (denied ? cause.message : undefined) ?? "Prompt hooks could not be evaluated.",
        })
      }),
    )
  })

  return { run, prompt }
}
