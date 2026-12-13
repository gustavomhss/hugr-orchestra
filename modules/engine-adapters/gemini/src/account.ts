export * as GeminiAccount from "./account"

import path from "node:path"
import { RequestError } from "@agentclientprotocol/sdk"
import { AppProcess } from "@orchestra/core/process"
import { CliObservation } from "@orchestra/engine-common/cli-observation"
import { InstalledRuntime } from "@orchestra/engine-common/installed-runtime"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { Effect } from "effect"

export interface Options extends Omit<CliObservation.Options, "executable"> {
  /** An owner override is authoritative. Otherwise use only absolute owner PATH entries. */
  readonly executable?: string
}

export interface Observation {
  readonly account: ExecutionHost.AccountObservation
  readonly version?: string
  readonly reason?: "not-installed" | "invalid-executable" | "invalid-cwd" | "version-unavailable" |
    "session-unobserved" | "authentication-required" | "session-unavailable" | "closed"
}

export interface SessionBinding {
  readonly executable: string
  readonly cwd: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly coreSessionID?: string
  readonly nativeSessionID?: string
}

/** Only the managed process calls this observer; it does not admit a prompt or authorize a tool. */
export interface SessionObserver {
  readonly begin: (binding: SessionBinding) => Effect.Effect<{
    readonly accepted: (nativeSessionID: string) => void
    readonly rejected: (error: unknown) => void
    readonly close: () => void
  }, Error>
}

const unknown: Observation = { account: ExecutionHost.UNKNOWN_ACCOUNT, reason: "session-unobserved" }

/** Discover and identify the installed CLI. No quota JSON, ACP conversation or credentials are read. */
export function observe(options: Options): Effect.Effect<Observation, never, AppProcess.Service> {
  return installation(options).pipe(Effect.map((result) => result.observation))
}

/**
 * One owner captures installation once. Polls never spawn an ACP conversation: a bound, managed
 * new/resume attempt supplies authentication evidence when the existing turn actually opens it.
 */
export function make(options: Options) {
  const discovered = installation(options)
  return Effect.gen(function* () {
    const initial = yield* discovered
    const invocation = initial.invocation
    let observation = initial.observation
    let closed = false
    yield* Effect.addFinalizer(() => Effect.sync(() => { closed = true }))
    const observer: SessionObserver = {
      begin: (binding) => Effect.sync(() => {
        if (closed || !invocation) throw new Error("Gemini native installation is unavailable")
        if (binding.executable !== invocation.executable || binding.cwd !== invocation.cwd ||
            !sameEnvironment(binding.env, invocation.env) || !identity(binding.coreSessionID) ||
            (binding.nativeSessionID !== undefined && !identity(binding.nativeSessionID)))
          throw new Error("Gemini account observation does not match the owned Session invocation")
        const expected = binding.nativeSessionID
        let settled = false
        let ended = false
        return {
          accepted: (nativeSessionID: string) => {
            if (closed || ended || settled) throw new Error("Gemini Session observation is no longer active")
            if (!identity(nativeSessionID) || (expected !== undefined && nativeSessionID !== expected))
              throw new Error("Gemini account observation returned a different native Session")
            settled = true
            observation = {
              account: { installation: "installed", authentication: "signed-in" },
              version: initial.observation.version,
            }
          },
          rejected: (error: unknown) => {
            if (closed || ended || settled) return
            settled = true
            // AcpProcess wraps the SDK error once. Do not accept a matching arbitrary JSON object,
            // stderr text, nested provider message or an error from the subsequent model turn.
            const cause = error instanceof Error ? error.cause : undefined
            const authenticationRequired = cause instanceof RequestError &&
              cause.code === -32000 && cause.message === "Authentication required"
            observation = {
              account: { installation: "installed", authentication: authenticationRequired ? "signed-out" : "unknown" },
              version: initial.observation.version,
              reason: authenticationRequired ? "authentication-required" : "session-unavailable",
            }
          },
          close: () => { ended = true },
        }
      }),
    }
    return {
      observe: Effect.sync(() => closed ? ExecutionHost.UNKNOWN_ACCOUNT : observation.account),
      inspect: Effect.sync((): Observation => closed ? { ...unknown, reason: "closed" } : observation),
      invocation,
      observer,
      // The native terminal login remains native. This port does not invent a browser/code receipt.
      login: "unsupported" as const,
    }
  })
}

function installation(options: Options) {
  const fixed = { executable: options.executable, cwd: options.cwd, env: { ...options.env } }
  return Effect.gen(function* () {
    if (!path.isAbsolute(fixed.cwd)) return {
      observation: { account: ExecutionHost.UNKNOWN_ACCOUNT, reason: "invalid-cwd" } as Observation,
      invocation: undefined,
    }
    const found = yield* InstalledRuntime.resolve({
      name: process.platform === "win32" ? "agy.exe" : "agy",
      executable: fixed.executable,
      environment: fixed.env,
    })
    if (found.status === "unavailable") return {
      observation: {
        account: { installation: found.reason === "not-installed" ? "uninstalled" : "unknown", authentication: "unknown" },
        reason: found.reason,
      } as Observation,
      invocation: undefined,
    }
    const invocation = Object.freeze({ executable: found.executable, cwd: fixed.cwd, env: found.env })
    const raw = yield* CliObservation.read(invocation, ["--version"])
    const version = raw === undefined ? undefined
      : /^(?:(?:agy|Antigravity CLI)(?: version)?\s+)?v?(\d{1,5}\.\d{1,5}\.\d{1,5})$/i.exec(raw.trim())?.[1]
    return version ? {
      observation: {
        account: { installation: "installed", authentication: "unknown" },
        version, reason: "session-unobserved",
      } as Observation,
      invocation,
    } : {
      observation: {
        account: { installation: "installed", authentication: "unknown" }, reason: "version-unavailable",
      } as Observation,
      invocation: undefined,
    }
  })
}

function sameEnvironment(first: SessionBinding["env"], second: SessionBinding["env"]) {
  const entries = Object.entries(first).filter(([, value]) => value !== undefined)
  return entries.length === Object.keys(second).length && entries.every(([name, value]) => second[name] === value)
}

function identity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 512 &&
    value === value.trim() && !/[\x00-\x1f\x7f]/.test(value)
}

