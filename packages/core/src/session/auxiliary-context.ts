export * as AuxiliaryContext from "./auxiliary-context"

import { Effect } from "effect"
import { SessionTrace } from "../observability/session"
import { PromptEstimate } from "./prompt-estimate"

type Envelope = { readonly system: unknown; readonly messages: unknown; readonly tools: unknown }

/** Observe the normalized core input, not usage or a budget for the main turn. Never keep the request in span data. */
export const observe = (operation: SessionTrace.ContextOperation, request: Envelope) => {
  const classification = { "orchestra.context.operation": operation, "orchestra.context.envelope": "core-request" }
  return Effect.sync(() => {
    // This estimator's string cache dies with the call, including for ephemeral meeting transcripts.
    const estimate = PromptEstimate.make()
    const { system, messages, tools } = request
    return {
      ...classification,
      "orchestra.context.instructions": estimate(system),
      "orchestra.context.tools": estimate(tools),
      "orchestra.context.history": estimate(messages),
      "orchestra.context.estimated": estimate({ system, tools, messages }),
    }
  }).pipe(
    // An opaque request is still a real attempt. Missing estimates are not zero.
    Effect.catchDefect(() => Effect.succeed(classification)),
    Effect.flatMap((fields) => Effect.withSpan(Effect.void, "SessionContext.auxiliary", {
      attributes: SessionTrace.attributes(fields), captureStackTrace: false,
    })),
    // Telemetry cannot prevent the call; do not catch interruption or failures of the provider stream.
    Effect.catchDefect(() => Effect.void),
  )
}
