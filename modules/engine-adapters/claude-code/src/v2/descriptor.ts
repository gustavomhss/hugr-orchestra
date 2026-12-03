export * as ClaudeCodeDescriptor from "./descriptor"

import type { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { ModelExecutionOptions } from "@orchestra/core/model-execution-options"
import type { ExecutionHost } from "@orchestra/core/session/runner"
import { Cause, Effect } from "effect"

export const ID = "claude-code"
export const STATE_KEY = "claudeCode"
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const

export function describeModel(account: ClaudeCodeAccount.Interface) {
  return Effect.fn("ClaudeCodeHost.describeModel")(function* (
    input: Parameters<ExecutionHost.Interface["describeModel"]>[0],
  ) {
    if (input.ref) {
      const model = input.model
      if (
        input.ref.providerID !== "anthropic" ||
        !model ||
        model.providerID !== input.ref.providerID ||
        model.id !== input.ref.id
      )
        return { status: "unsupported" as const, reason: "host-model-unsupported" as const }
      if (!model.enabled) return { status: "unavailable" as const, reason: "host-unavailable" as const }
      const selected = yield* ModelExecutionOptions.selectVariant(model, input.ref.variant).pipe(
        Effect.flatMap((value) =>
          ModelExecutionOptions.options(value.model, value.variant).pipe(
            Effect.map((options) => ({ options, variant: value.variant })),
          ),
        ),
        Effect.catch(() => Effect.succeed(undefined)),
      )
      if (!selected) return { status: "unavailable" as const, reason: "host-options-unsupported" as const }
      const variant = selected.variant?.id
      if (
        (variant !== undefined && variant !== "default" && !EFFORTS.some((effort) => effort === variant)) ||
        selected.options.generation !== undefined ||
        Object.keys(selected.options.providerOptions).length > 0
      )
        return { status: "unsupported" as const, reason: "host-options-unsupported" as const }
    }
    return yield* account.account.pipe(
      Effect.map(
        (value): ExecutionHost.Decision =>
          value.signedIn ? { status: "ready" } : { status: "unavailable", reason: "host-unavailable" },
      ),
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.failCause(cause)
          : Effect.succeed({ status: "unavailable" as const, reason: "host-unavailable" as const }),
      ),
    )
  })
}
