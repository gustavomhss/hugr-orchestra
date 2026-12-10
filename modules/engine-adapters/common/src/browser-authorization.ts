export * as BrowserAuthorization from "./browser-authorization"

import { Effect, Exit, Fiber, Scope, Semaphore } from "effect"

export type Status = "pending" | "completed" | "failed" | "cancelled" | "expired"
type Terminal = Exclude<Status, "pending">
export type Receipt = { readonly id: string; readonly url: string }

export class AuthorizationError extends Error {
  constructor(readonly reason: "busy" | "closed" | "not-started" | "invalid-budget") {
    super("Official browser authorization: " + reason)
  }
}

/**
 * One ephemeral, scope-owned authorization slot per account service. The adapter still validates
 * its URL and native completion receipt. This is not an account observation, credential store,
 * Location registry or provider enablement. The caller must supply a service-owned Scope.
 */
export function make<R>(
  run: (onURL: (url: string) => void) => Effect.Effect<{ readonly status: "completed" }, unknown, R>,
  maxDurationMs = 310_000,
) {
  return Effect.gen(function* () {
    if (!Number.isSafeInteger(maxDurationMs) || maxDurationMs < 1 || maxDurationMs > 315_000)
      return yield* Effect.fail(new AuthorizationError("invalid-budget"))
    const owner = yield* Scope.Scope
    const gate = Semaphore.makeUnsafe(1)
    let closed = false
    yield* Effect.addFinalizer(() => Effect.sync(() => { closed = true }))

    const create = Effect.gen(function* () {
      const id = crypto.randomUUID()
      const issued = Promise.withResolvers<string>()
      const state: { url?: string; terminal?: Terminal; cancelRequested: boolean } = { cancelRequested: false }
      const worker = yield* Effect.suspend(() => run((url) => {
        if (state.cancelRequested || state.url !== undefined) return
        state.url = url
        issued.resolve(url)
      })).pipe(
        Effect.timeoutOrElse({
          duration: maxDurationMs,
          orElse: () => Effect.succeed({ status: "expired" as const }),
        }),
        Effect.interruptible,
        Effect.forkIn(owner),
      )
      return { id, issued, state, worker }
    })
    type Attempt = Effect.Success<typeof create>
    let current: Attempt | undefined

    // A terminal observation is published only after the worker's owned process scope has joined.
    const joined = (attempt: Attempt) => Fiber.await(attempt.worker).pipe(Effect.map((exit): Terminal => {
      if (attempt.state.terminal !== undefined) return attempt.state.terminal
      const outcome: Terminal = Exit.isSuccess(exit)
        ? exit.value.status === "expired" ? "expired" : attempt.state.url === undefined ? "failed" : "completed"
        : attempt.state.cancelRequested && exit.cause.reasons.length > 0 &&
          exit.cause.reasons.every((reason) => reason._tag === "Interrupt") ? "cancelled" : "failed"
      attempt.state.url = undefined
      attempt.state.terminal = outcome
      return outcome
    }))

    const cancel = (id: string) => gate.withPermit(Effect.gen(function* () {
      const attempt = current
      if (!attempt || attempt.id !== id) return undefined
      if (attempt.state.terminal !== undefined) return attempt.state.terminal
      attempt.state.cancelRequested = true
      yield* Fiber.interrupt(attempt.worker)
      return yield* joined(attempt)
    })).pipe(Effect.uninterruptible)

    const start = Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
      const attempt = yield* gate.withPermit(Effect.gen(function* () {
        if (closed) return yield* Effect.fail(new AuthorizationError("closed"))
        if (current && current.state.terminal === undefined)
          return yield* Effect.fail(new AuthorizationError("busy"))
        const next = yield* create
        current = next
        yield* joined(next).pipe(Effect.interruptible, Effect.forkIn(owner))
        return next
      }))
      // Race startup with a terminal failure, including exit before the URL. Only this request's
      // failed/interrupted startup may cancel its worker; another request cannot replace it.
      return yield* restore(Effect.raceFirst(
        Effect.promise(() => attempt.issued.promise),
        joined(attempt).pipe(Effect.flatMap((outcome) =>
          outcome === "completed"
            ? Effect.promise(() => attempt.issued.promise)
            : Effect.fail(new AuthorizationError("not-started")),
        )),
      ).pipe(Effect.flatMap((url) => Effect.suspend(() =>
        closed || current !== attempt || attempt.state.cancelRequested ||
          (attempt.state.terminal !== undefined && attempt.state.terminal !== "completed")
          ? Effect.fail(new AuthorizationError("not-started"))
          : Effect.succeed({ id: attempt.id, url } satisfies Receipt),
      )))).pipe(Effect.onExit((exit) =>
        Exit.isSuccess(exit) ? Effect.void : cancel(attempt.id).pipe(Effect.asVoid),
      ))
    }))

    return {
      start,
      status: (id: string) => Effect.sync((): Status | undefined =>
        current?.id === id ? current.state.terminal ?? "pending" : undefined),
      awaitResult: (id: string) => Effect.suspend(() =>
        current?.id === id ? joined(current) : Effect.succeed(undefined)),
      cancel,
    }
  })
}
