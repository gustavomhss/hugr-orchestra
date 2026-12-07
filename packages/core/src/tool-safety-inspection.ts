export * as ToolSafetyInspection from "./tool-safety-inspection"

import { Cause, Effect } from "effect"
import { Denied } from "./tool-safety-contract"
import { OutputInspector } from "./output-inspector"

/** Stateless boundary usable by native producers before retention, including plugin producers. */
export const inspect = (output: unknown, includeKeys = false) =>
  Effect.try({
    try: () => inspectValue(output, includeKeys),
    catch: () => new Denied({ reason: "output-inspection-acquisition" }),
  }).pipe(Effect.flatMap((reason) => (reason ? Effect.fail(new Denied({ reason })) : Effect.void)))

/** Recognized credential shapes only. Encodings, binary attachments and unknown providers are not confinement. */
function inspectValue(value: unknown, includeKeys: boolean, state = { seen: new Set<object>(), nodes: 0 }, depth = 0): string | undefined {
  state.nodes++
  if (depth > 64 || state.nodes > 10_000) return "output-inspection-budget"
  if (typeof value === "string") {
    return OutputInspector.reason(value)
  }
  if (!value || typeof value !== "object" || state.seen.has(value)) return
  state.seen.add(value)
  if (value instanceof Error) {
    const reason = inspectValue(value.message, includeKeys, state, depth + 1) ?? inspectValue(value.cause, includeKeys, state, depth + 1)
    if (reason) return reason
  }
  for (const [key, child] of Object.entries(value)) {
    const reason = (includeKeys ? OutputInspector.reason(key) : undefined) ?? inspectValue(child, includeKeys, state, depth + 1)
    if (reason) return reason
  }
}

/** Preserve interruption causes; replace secret-bearing failures/defects before any durable error projection. */
export const sanitizeFailure = <A, E, R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E | Denied, R> =>
  effect.pipe(
    Effect.catchCause((cause) =>
      Effect.gen(function* () {
        const reasons = yield* Effect.forEach(cause.reasons, (entry) =>
          Effect.gen(function* () {
            if (Cause.isInterruptReason(entry)) return Cause.fromReasons<E>([entry])
            const checked = yield* inspect(Cause.isFailReason(entry) ? entry.error : entry.defect).pipe(Effect.result)
            return checked._tag === "Failure" ? Cause.fail(checked.failure) : Cause.fromReasons<E>([entry])
          }),
        )
        return yield* Effect.failCause(
          Cause.fromReasons<E | Denied>(reasons.flatMap<Cause.Reason<E | Denied>>((entry) => entry.reasons)),
        )
      }),
    ),
  )
