export * as ZCodeLogin from "./login"

import path from "node:path"
import { AppProcess } from "@orchestra/core/process"
import type { CliObservation } from "@orchestra/engine-common/cli-observation"
import { BrowserAuthorization } from "@orchestra/engine-common/browser-authorization"
import { Cause, Deferred, Effect, Stream } from "effect"
import { ChildProcess } from "effect/unstable/process"

export type Options = CliObservation.Options

type Reason = "unavailable" | "invalid-url" | "invalid-output" | "output-limit" | "not-completed" | "failed"
export class LoginError extends Error {
  constructor(readonly reason: Reason) { super("ZCode official login: " + reason) }
}

const MAX_STDOUT = 64 * 1024
const MAX_STDERR = 16 * 1024
const MARKER = "Open this URL to sign in:"
// Conservative documented production origins. Actual authorization URL compatibility is a live qualification gate.
const origins = new Set(["https://zcode.z.ai", "https://chat.z.ai"])

function invalid(reason: Reason): never { throw new LoginError(reason) }
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function safeURL(value: string) {
  if (!value || value.length > 8192 || /\s|[\x00-\x1f\x7f]/.test(value)) return invalid("invalid-url")
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" || url.username || url.password || !origins.has(url.origin))
      return invalid("invalid-url")
    return value
  } catch { return invalid("invalid-url") }
}

/** Parse only the pinned CLI's marker and following line. Never retain or expose arbitrary stderr. */
function parser() {
  const decoder = new TextDecoder("utf-8", { fatal: true })
  let tail = ""
  let count = 0
  let awaitingURL = false
  let published = false
  return {
    feed(chunk: Uint8Array) {
      count += chunk.byteLength
      if (count > MAX_STDERR) return invalid("output-limit")
      tail += decoder.decode(chunk, { stream: true })
      let result: string | undefined
      for (;;) {
        const newline = tail.indexOf("\n")
        if (newline < 0) break
        const line = tail.slice(0, newline).replace(/\r$/, "")
        tail = tail.slice(newline + 1)
        if (awaitingURL) {
          result = safeURL(line)
          awaitingURL = false
          published = true
        } else if (line === MARKER) {
          if (published) return invalid("invalid-output")
          awaitingURL = true
        }
      }
      return result
    },
    finish() {
      decoder.decode()
      if (awaitingURL || !published) return invalid("not-completed")
    },
  }
}

/** Success is a bounded, explicit native CLI receipt, never a cached account observation or entitlement. */
function complete(stdout: Buffer, exitCode: number, truncated: boolean) {
  if (truncated) return invalid("output-limit")
  if (exitCode !== 0) return invalid("not-completed")
  const decoded: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(stdout))
  if (!record(decoded) || decoded.status !== "ready" || decoded.provider !== "zai" ||
      decoded.browserOpened !== false || typeof decoded.model !== "string" || !decoded.model.trim() ||
      !record(decoded.user) || typeof decoded.user.user_id !== "string" || !decoded.user.user_id.trim())
    return invalid("invalid-output")
  // Deliberately do not project user identity, model, credentialsPath, configPath or raw JSON.
  return { status: "completed" as const }
}

/**
 * Private qualification seam for the documented official browser/polling flow. The caller owns explicit
 * initiation and the user gesture that opens the URL. No stdin code, no credential reads, no browser opener,
 * no OAuth implementation and no retries. The existing AppProcess scope owns and joins the whole process.
 * Only fixture execution is currently qualified; do not register this as a live product account port.
 */
export function run(options: Options, onURL: (url: string) => void) {
  return Effect.scoped(Effect.gen(function* () {
    if (!path.isAbsolute(options.executable) || !path.isAbsolute(options.cwd))
      return yield* Effect.fail(new LoginError("unavailable"))
    const processes = yield* AppProcess.Service
    if (!processes.omniEnabled) return yield* Effect.fail(new LoginError("unavailable"))
    const child = yield* processes.spawn(ChildProcess.make(options.executable, ["login", "zai", "--no-browser", "--json"], {
      cwd: options.cwd, env: options.env, extendEnv: false, shell: false,
      stdin: "ignore", stdout: "pipe", stderr: "pipe", forceKillAfter: "2 seconds",
    }))
    const issued = yield* Deferred.make<void>()
    const output = parser()
    const stderr = child.stderr.pipe(
      Stream.runForEach((chunk) => Effect.gen(function* () {
        const url = yield* Effect.try({ try: () => output.feed(chunk), catch: (error) =>
          error instanceof LoginError ? error : new LoginError("invalid-output") })
        if (url === undefined) return
        yield* Effect.try({ try: () => onURL(url), catch: () => new LoginError("failed") })
        yield* Deferred.succeed(issued, undefined)
      })),
      Effect.andThen(Effect.try({ try: () => output.finish(), catch: (error) =>
        error instanceof LoginError ? error : new LoginError("invalid-output") })),
    )
    const [stdout, , exitCode] = yield* Effect.all([
      AppProcess.collectStream(child.stdout, MAX_STDOUT),
      stderr,
      child.exitCode,
      Deferred.await(issued).pipe(Effect.timeout("20 seconds")),
    ], { concurrency: "unbounded" })
    return yield* Effect.try({
      try: () => complete(stdout.buffer, Number(exitCode), stdout.truncated),
      catch: (error) => error instanceof LoginError ? error : new LoginError("invalid-output"),
    })
  })).pipe(
    // The vendor polls for at most five minutes; bound the entire owned subprocess even when it stalls.
    Effect.timeout("315 seconds"),
    Effect.catchCause((cause) => {
      if (Cause.hasInterrupts(cause)) return Effect.failCause(cause).pipe(Effect.orDie)
      const error = Cause.squash(cause)
      return Effect.fail(error instanceof LoginError ? error : new LoginError("failed"))
    }),
  )
}

/** Fixture-only owner for a browser-only attempt; the future global account service must own its Scope. */
export function makeAuthorization(options: Options, maxDurationMs?: number) {
  return BrowserAuthorization.make((onURL) => run(options, onURL), maxDurationMs)
}
