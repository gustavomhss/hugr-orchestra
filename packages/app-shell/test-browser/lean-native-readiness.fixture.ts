import { Deferred, Effect, Fiber, Stream, type Duration } from "effect"
import type { ChildProcessHandle } from "effect/unstable/process/ChildProcessSpawner"

// Fixture diagnostics only. Keep the caller's real listening marker, exact deadline, and owned child scope.
export function installedLeanReadiness(
  server: ChildProcessHandle, logs: string[], deadline: Duration.Input, secrets: string[],
) {
  return Effect.gen(function* () {
    const listening = yield* Deferred.make<string>()
    const captured = yield* Effect.forkScoped(server.all.pipe(Stream.decodeText, Stream.splitLines, Stream.runForEach((line) => {
      logs.push(line)
      if (logs.length > 140) logs.shift()
      const url = line.match(/listening on (http:\/\/\S+)/)?.[1]
      return url ? Deferred.succeed(listening, url) : Effect.void
    })))
    const fail = (reason: string) => {
      let tail = logs.slice(-40).join("\n")
      for (const secret of secrets) if (secret) tail = tail.replaceAll(secret, "[fixture secret]")
      return Effect.die(new Error("Lean native installed CLI startup " + reason + "\n" + tail.slice(-6000)))
    }
    // Drain the real merged output before labeling a definite exit. The original readiness deadline bounds both branches.
    const exited = server.exitCode.pipe(Effect.flatMap((code) =>
      Fiber.await(captured).pipe(Effect.flatMap(() => fail("exited before readiness (" + Number(code) + ")")))))
    return yield* Effect.raceFirst(Deferred.await(listening), exited).pipe(Effect.timeoutOrElse({
      duration: deadline, orElse: () => fail("readiness timeout"),
    }))
  })
}
