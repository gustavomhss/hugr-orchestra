export * as RequestMetrics from "./metrics"

import { Cause, Clock, Duration, Effect, Exit, Metric } from "effect"

type WaitKind = "capacity" | "rate_limit" | "provider_retry"

const boundaries = [1, 5, 10, 25, 50, 100, 250, 500, 1_000, 5_000, 10_000, 30_000, 60_000, 300_000, 900_000]

/** Measure actual waiting, including interruption, separately from response consumption. */
export const wait = <A, E, R>(kind: WaitKind, effect: Effect.Effect<A, E, R>) => Effect.gen(function* () {
  const clock = yield* Clock.Clock
  const started = clock.currentTimeNanosUnsafe()
  return yield* effect.pipe(Effect.onExit((exit) => {
    const elapsed = clock.currentTimeNanosUnsafe() - started
    const outcome = Exit.isSuccess(exit) ? "completed" : Cause.hasInterruptsOnly(exit.cause) ? "cancelled" : "failed"
    // Construct against the current registry: Effect's metric objects cache their first registry's metadata.
    // Clear ambient attributes so caller/session/credential context cannot create secret or unbounded labels.
    return Metric.update(Metric.timer("orchestra.llm.request.wait.duration", {
      description: "Time actually spent waiting for local capacity or an HTTP retry",
      attributes: { kind, outcome },
      boundaries,
    }), Duration.nanos(elapsed < 0n ? 0n : elapsed)).pipe(
      Effect.provideService(Metric.CurrentMetricAttributes, {}),
    )
  }))
})

/** Count observed provider failures, not local validation, transport cancellation, or queue rejection. */
export const providerError = (source: "http_status" | "stream") => Effect.suspend(() =>
  Metric.update(Metric.counter("orchestra.llm.provider.errors", {
    description: "Provider HTTP error responses and normalized provider-error stream events",
    incremental: true,
    attributes: { source },
  }), 1).pipe(Effect.provideService(Metric.CurrentMetricAttributes, {})),
)
