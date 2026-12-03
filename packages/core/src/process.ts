import { Context, Duration, Effect, Fiber, Layer, Schema, Stream } from "effect"
import type { PlatformError } from "effect/PlatformError"
import { ChildProcess } from "effect/unstable/process"
import { ChildProcessSpawner } from "effect/unstable/process/ChildProcessSpawner"
import { ReportSignalExitCode } from "./child-process-common"
import { CrossSpawnSpawner } from "./cross-spawn-spawner"
import { makeGlobalNode } from "./effect/app-node"
import { Flag } from "./flag/flag"
import { Omni } from "./omni"
import { OmniSpawner } from "./omni-spawner"

export class AppProcessError extends Schema.TaggedErrorClass<AppProcessError>()("AppProcessError", {
  command: Schema.String,
  exitCode: Schema.optional(Schema.Number),
  stderr: Schema.optional(Schema.String),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    const detail =
      this.stderr?.trim() || (this.cause instanceof Error ? this.cause.message : this.cause && String(this.cause))
    const status = this.exitCode === undefined ? "" : ` (exit ${this.exitCode})`
    return `Command failed${status}: ${this.command}${detail ? `: ${detail}` : ""}`
  }
}

export interface RunOptions {
  /** Optional producer-owned hook; runs on raw chunks before capture limits. */
  readonly inspect?: (chunk: Uint8Array) => void
  readonly combineOutput?: boolean
  /** Drain output after POSIX signal termination and report the shell status (128 + signal number). */
  readonly reportSignalExitCode?: boolean
  readonly maxOutputBytes?: number
  readonly maxErrorBytes?: number
  /** Refuse incomplete output. Equal per-stream caps can be enforced by Omni's native collector. */
  readonly requireCompleteOutput?: boolean
  readonly signal?: AbortSignal
  readonly timeout?: Duration.Input
  /**
   * Memory cap for the whole process tree in resident bytes. Under omni the tree is killed above it and the call fails
   * with `OmniSpawner.MemoryExceeded` as the cause; the legacy spawner does not enforce it.
   */
  readonly maxRssBytes?: number
  readonly stdin?: string | Uint8Array | Stream.Stream<Uint8Array, PlatformError>
}

export interface RunStreamOptions {
  readonly signal?: AbortSignal
  readonly includeStderr?: boolean
  readonly okExitCodes?: ReadonlyArray<number>
  readonly maxErrorBytes?: number
}

export interface RunResult {
  readonly command: string
  readonly exitCode: number
  readonly output?: Buffer
  readonly stdout: Buffer
  readonly stderr: Buffer
  readonly outputTruncated?: boolean
  readonly stdoutTruncated: boolean
  readonly stderrTruncated: boolean
}

export type StreamTruncation = Pick<RunResult, "stdoutTruncated" | "stderrTruncated" | "outputTruncated">

export class TimedOut extends Error {
  constructor(readonly truncation: StreamTruncation) {
    super("Timed out")
  }
}

export type Interface = ChildProcessSpawner["Service"] & {
  /** Whether this service is backed by an active Omni spawner. */
  readonly omniEnabled?: boolean
  readonly run: (command: ChildProcess.Command, options?: RunOptions) => Effect.Effect<RunResult, AppProcessError>
  readonly runStream: (
    command: ChildProcess.Command,
    options?: RunStreamOptions,
  ) => Stream.Stream<string, AppProcessError>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/AppProcess") {}

export const requireSuccess = (result: RunResult): Effect.Effect<RunResult, AppProcessError> =>
  result.exitCode === 0
    ? Effect.succeed(result)
    : Effect.fail(
        new AppProcessError({
          command: result.command,
          exitCode: result.exitCode,
          stderr: result.stderr.toString("utf8"),
        }),
      )

export const requireExitIn =
  (codes: ReadonlyArray<number>) =>
  (result: RunResult): Effect.Effect<RunResult, AppProcessError> =>
    codes.includes(result.exitCode)
      ? Effect.succeed(result)
      : Effect.fail(
          new AppProcessError({
            command: result.command,
            exitCode: result.exitCode,
            stderr: result.stderr.toString("utf8"),
          }),
        )

const describeCommand = (command: ChildProcess.Command): string => {
  if (command._tag === "StandardCommand") {
    return command.args.length ? `${command.command} ${command.args.join(" ")}` : command.command
  }
  return `${describeCommand(command.left)} | ${describeCommand(command.right)}`
}

const wrapError = (description: string, cause: unknown): AppProcessError =>
  cause instanceof AppProcessError ? cause : new AppProcessError({ command: description, cause })

export const abortError = (signal: AbortSignal): Error => {
  const reason = signal.reason
  if (reason instanceof Error) return reason
  const err = new Error("Aborted")
  err.name = "AbortError"
  return err
}

export const waitForAbort = (signal: AbortSignal) =>
  Effect.callback<never, Error>((resume) => {
    if (signal.aborted) {
      resume(Effect.fail(abortError(signal)))
      return
    }
    const onabort = () => resume(Effect.fail(abortError(signal)))
    signal.addEventListener("abort", onabort, { once: true })
    return Effect.sync(() => signal.removeEventListener("abort", onabort))
  })

const normalizeStdin = (
  input: string | Uint8Array | Stream.Stream<Uint8Array, PlatformError>,
): Stream.Stream<Uint8Array, PlatformError> =>
  typeof input === "string"
    ? Stream.make(new TextEncoder().encode(input))
    : input instanceof Uint8Array
      ? Stream.make(input)
      : input

export const collectStream = <E>(
  stream: Stream.Stream<Uint8Array, E>,
  maxOutputBytes: number | undefined,
  onTruncate?: () => void,
) =>
  Stream.runFold(
    stream,
    () => ({ chunks: [] as Uint8Array[], bytes: 0, truncated: false }),
    (acc, chunk) => {
      if (maxOutputBytes === undefined) {
        acc.chunks.push(chunk)
        acc.bytes += chunk.length
        return acc
      }
      const remaining = maxOutputBytes - acc.bytes
      if (remaining > 0) acc.chunks.push(remaining >= chunk.length ? chunk : chunk.slice(0, remaining))
      acc.bytes += chunk.length
      if (!acc.truncated && acc.bytes > maxOutputBytes) {
        acc.truncated = true
        onTruncate?.()
      }
      return acc
    },
  ).pipe(Effect.map((x) => ({ buffer: Buffer.concat(x.chunks), truncated: x.truncated })))

/**
 * AppProcess over the spawner in context, for a mode of ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER: with omni on, run()
 * collects through omni itself where it can (R2-1).
 */
export const layerWith = (mode: typeof Flag.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER) => Layer.effect(
  Service,
  Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner
    const omni = mode === "off" ? undefined : yield* Effect.promise(() => Omni.load())

    const runCommand = (command: ChildProcess.Command, options?: RunOptions) => {
      const description = describeCommand(command)
      // A timeout interrupts the folds before they return their buffers.
      const truncation = { stdoutTruncated: false, stderrTruncated: false, outputTruncated: false }
      const inspected = (stream: Stream.Stream<Uint8Array, PlatformError>) => options?.inspect
        ? stream.pipe(Stream.tap((chunk) => Effect.try({
            try: () => options.inspect?.(chunk),
            catch: (cause) => wrapError(description, cause),
          }))) : stream
      const collect = Effect.scoped(
        Effect.gen(function* () {
          const handle = yield* spawner
            .spawn(command)
            .pipe(Effect.provideService(OmniSpawner.MemoryCap, options?.maxRssBytes))
          const exit = options?.reportSignalExitCode
            ? handle.exitCode.pipe(Effect.provideService(ReportSignalExitCode, true))
            : handle.exitCode
          if (options?.combineOutput) {
            const [output, exitCode] = yield* Effect.all(
              [
                collectStream(inspected(handle.all), options.maxOutputBytes, () => {
                  truncation.outputTruncated = true
                }),
                exit,
              ],
              { concurrency: "unbounded" },
            )
            return {
              command: description,
              exitCode,
              output: output.buffer,
              stdout: Buffer.alloc(0),
              stderr: Buffer.alloc(0),
              outputTruncated: output.truncated,
              stdoutTruncated: false,
              stderrTruncated: false,
            } satisfies RunResult
          }
          const [stdout, stderr, exitCode] = yield* Effect.all(
            [
              collectStream(inspected(handle.stdout), options?.maxOutputBytes, () => {
                truncation.stdoutTruncated = true
              }),
              collectStream(inspected(handle.stderr), options?.maxErrorBytes, () => {
                truncation.stderrTruncated = true
              }),
              exit,
            ],
            { concurrency: "unbounded" },
          )
          return {
            command: description,
            exitCode,
            stdout: stdout.buffer,
            stderr: stderr.buffer,
            stdoutTruncated: stdout.truncated,
            stderrTruncated: stderr.truncated,
          } satisfies RunResult
        }),
      )
      const timed = options?.timeout
        ? Effect.timeoutOrElse(collect, {
            duration: options.timeout,
            orElse: () => Effect.fail(new AppProcessError({ command: description, cause: new TimedOut(truncation) })),
          })
        : collect
      const aborted = options?.signal
        ? timed.pipe(
            Effect.raceFirst(
              waitForAbort(options.signal).pipe(Effect.mapError((cause) => wrapError(description, cause))),
            ),
          )
        : timed
      return aborted.pipe(
        Effect.flatMap((result) => options?.requireCompleteOutput &&
          (result.stdoutTruncated || result.stderrTruncated || result.outputTruncated)
          ? Effect.fail(new AppProcessError({ command: description, cause: new Error("Output limit exceeded") }))
          : Effect.succeed(result)),
        Effect.catch((cause) => Effect.fail(wrapError(description, cause))),
      )
    }

    const collect = (omni: OmniSpawner.Binding, command: ChildProcess.StandardCommand, options?: RunOptions) => {
      const description = describeCommand(command)
      const stdin = options?.stdin
      return OmniSpawner.collect(omni, command, {
        combineOutput: options?.combineOutput,
        signal: options?.signal,
        timeout: options?.timeout,
        maxRssBytes: options?.maxRssBytes,
        maxOutputBytes: options?.maxOutputBytes,
        stdin: typeof stdin === "string" || stdin instanceof Uint8Array ? stdin : undefined,
      }).pipe(
        Effect.map((result) =>
          options?.combineOutput
            ? ({
                command: description,
                exitCode: result.exitCode,
                output: result.stdout,
                stdout: Buffer.alloc(0),
                stderr: Buffer.alloc(0),
                outputTruncated: false,
                stdoutTruncated: false,
                stderrTruncated: false,
              } satisfies RunResult)
            : ({
                command: description,
                exitCode: result.exitCode,
                stdout: result.stdout,
                stderr: result.stderr,
                stdoutTruncated: false,
                stderrTruncated: false,
              } satisfies RunResult),
        ),
        Effect.catch((cause) =>
          Effect.fail(wrapError(description, options?.signal?.aborted ? abortError(options.signal) : cause)),
        ),
      )
    }

    const run = Effect.fn("AppProcess.run")(function* (command: ChildProcess.Command, options?: RunOptions) {
      if (omni && !options?.reportSignalExitCode && OmniSpawner.collectable(command, options))
        return yield* collect(omni, command, options)
      if (options?.stdin === undefined) return yield* runCommand(command, options)
      if (command._tag !== "StandardCommand") {
        return yield* new AppProcessError({
          command: describeCommand(command),
          cause: new Error("stdin option only supports StandardCommand; received PipedCommand"),
        })
      }
      const next = ChildProcess.make(command.command, command.args, {
        ...command.options,
        stdin: normalizeStdin(options.stdin),
      })
      return yield* runCommand(next, options)
    })

    const runStream = (
      command: ChildProcess.Command,
      options?: RunStreamOptions,
    ): Stream.Stream<string, AppProcessError> => {
      const description = describeCommand(command)
      const okExitCodes = options?.okExitCodes
      const built: Stream.Stream<string, AppProcessError | PlatformError> = Stream.unwrap(
        Effect.gen(function* () {
          const handle = yield* spawner.spawn(command)
          const stderrFiber = yield* Effect.forkScoped(
            collectStream(handle.stderr, options?.maxErrorBytes).pipe(Effect.map((x) => x.buffer.toString("utf8"))),
          )
          const source = options?.includeStderr === true ? handle.all : handle.stdout
          const lines = source.pipe(
            Stream.decodeText,
            Stream.splitLines,
            Stream.filter((line) => line.length > 0),
          )
          const tail = Stream.unwrap(
            Effect.gen(function* () {
              const code = yield* handle.exitCode
              if (okExitCodes && okExitCodes.length > 0 && !okExitCodes.includes(code)) {
                const stderr = yield* Fiber.join(stderrFiber)
                return Stream.fail(new AppProcessError({ command: description, exitCode: code, stderr }))
              }
              return Stream.empty
            }),
          )
          return Stream.concat(lines, tail) as Stream.Stream<string, AppProcessError | PlatformError>
        }),
      )
      const mapped = built.pipe(
        Stream.catch((cause): Stream.Stream<string, AppProcessError> => Stream.fail(wrapError(description, cause))),
      )
      if (!options?.signal) return mapped
      const signal = options.signal
      return mapped.pipe(
        Stream.interruptWhen(waitForAbort(signal).pipe(Effect.mapError((cause) => wrapError(description, cause)))),
      )
    }

    return Service.of({ ...spawner, omniEnabled: omni !== undefined && CrossSpawnSpawner.usesOmni(spawner), run, runStream })
  }),
)

// The flag is read once, when the layer is built.
const layer = Layer.unwrap(Effect.sync(() => layerWith(Flag.ORCHESTRA_EXPERIMENTAL_OMNI_SPAWNER)))

export const node = makeGlobalNode({ service: Service, layer: layer, deps: [CrossSpawnSpawner.node] })

export * as AppProcess from "./process"
