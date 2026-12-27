import { Effect, Formatter, Logger, References, type LogLevel } from "effect"
import { chmodSync, closeSync, openSync, renameSync, statSync } from "fs"
import path from "path"
import { Global } from "../global"
import type { ExportSkipReason } from "../rivet-atlas"
import { runID } from "./shared"

function formatter(id: string = runID) {
  return Logger.map(Logger.formatStructured, (output) => {
    const messages = Array.isArray(output.message) ? output.message : [output.message]
    return [
      ["timestamp", output.timestamp],
      ["level", output.level],
      ["run", id],
      ...messages.flatMap((value) => (plain(value) ? flatten(value) : [["message", value] as const])),
      ...(output.cause === undefined ? [] : [["cause", output.cause] as const]),
      ...flatten(output.spans),
      ...flatten(output.annotations),
    ]
      .map(([key, value]) => `${key}=${format(value)}`)
      .join(" ")
  })
}

function flatten(
  input: Record<string, unknown>,
  prefix = "",
  seen = new WeakSet<object>(),
): Array<readonly [string, unknown]> {
  if (seen.has(input)) return [[prefix, "[Circular]"]]
  seen.add(input)
  const entries = Object.entries(input)
  if (entries.length === 0 && prefix) return [[prefix, input]]
  return entries.flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return plain(value) ? flatten(value, path, seen) : [[path, value] as const]
  })
}

function plain(input: unknown): input is Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return false
  const prototype = Object.getPrototypeOf(input)
  return prototype === Object.prototype || prototype === null
}

function format(input: unknown) {
  const value = typeof input === "string" ? input : Formatter.format(input)
  return /^[^\s="\\]+$/.test(value) ? value : JSON.stringify(value)
}

export function fileLogger(file = path.join(Global.Path.log, "orchestra.log"), id: string = runID) {
  prepare(file)
  // Do not set batchWindow to 0; it causes high idle CPU usage.
  return Logger.toFile(formatter(id), file, { flag: "a" })
}

// Logs can carry paths and prompts, so the file is owner-only. The previous log is kept as `.1` once the file passes the
// cap, which bounds the log directory at twice the cap; the cap is checked when the logger starts.
const MAX_LOG_BYTES = 10 * 1024 * 1024

function prepare(file: string) {
  if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG_BYTES) renameSync(file, file + ".1")
  closeSync(openSync(file, "a", 0o600))
  chmodSync(file, 0o600)
}

const stderrLogger = Logger.make((options) => process.stderr.write(formatter().log(options) + "\n"))

export function minimumLogLevel() {
  const value = process.env.ORCHESTRA_LOG_LEVEL?.toUpperCase()
  const levels = {
    DEBUG: "Debug",
    INFO: "Info",
    WARN: "Warn",
    ERROR: "Error",
  } as const satisfies Record<string, LogLevel.LogLevel>
  return value && value in levels ? levels[value as keyof typeof levels] : levels.INFO
}

// Membership is attached to the actual configured sink instance, never to
// its name, formatting, or the ambient collection of application loggers.
const localSinks = new WeakSet<object>()
function registered<L extends object>(sink: L): L {
  localSinks.add(sink)
  return sink
}

export function loggers(file?: string) {
  const localFile = fileLogger(file).pipe(Effect.map(registered))
  return process.env.ORCHESTRA_PRINT_LOGS === "1" ? [localFile, registered(stderrLogger)] : [localFile]
}

/** The explicit Rivet export diagnostic must never enter an OTLP/custom
 * sink or inherit another operation's annotations/spans. No configured
 * local sink means no event; never fall back to a default logger. */
export const localWarning = Effect.fnUntraced(function* (reason: ExportSkipReason | "unspecified") {
  const active = yield* Logger.CurrentLoggers
  const local = new Set([...active].filter((sink) => localSinks.has(sink)))
  if (!local.size) return
  yield* Effect.logWarning("rivet: explicit context export skipped", { reason }).pipe(
    Effect.provideService(Logger.CurrentLoggers, local),
    Effect.provideService(References.CurrentLogAnnotations, {}),
    Effect.provideService(References.CurrentLogSpans, []),
  )
})

export * as Logging from "./logging"
