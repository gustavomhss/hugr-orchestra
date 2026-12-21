import { Global } from "@orchestra/core/global"
import { InstallationVersion } from "@orchestra/core/installation/version"
import { Flock } from "@orchestra/core/util/flock"
import type { Orchestra } from "@orchestra/client"
import { ServerAuth } from "@orchestra/server/auth"
import { Context, Effect, FileSystem, Layer, Option, Schedule, Schema, Scope } from "effect"
import { HttpServer } from "effect/unstable/http"
import { randomBytes, randomUUID } from "crypto"
import { spawn } from "node:child_process"
import path from "path"
import { turnFetch } from "../turn-transport"

export interface Interface {
  readonly client: () => Effect.Effect<ReturnType<typeof Orchestra.make>, unknown>
  readonly transport: () => Effect.Effect<{ url: string; headers: RequestInit["headers"] }, unknown>
  readonly start: () => Effect.Effect<string, Error>
  /** Points at the server already answering on this local port, or starts a dedicated one there. */
  readonly startOn: (port: number) => Effect.Effect<string, Error>
  readonly status: (database?: string) => Effect.Effect<string | undefined>
  readonly stop: () => Effect.Effect<void, unknown>
  readonly password: () => Effect.Effect<string, unknown>
  /** Retains this process as a credential user until its listener scope has closed. */
  readonly listenerPassword: () => Effect.Effect<string, unknown, Scope.Scope>
  readonly rotatePassword: (value: string) => Effect.Effect<string, unknown>
  readonly register: (address: HttpServer.Address, database?: string) => Effect.Effect<void, unknown, Scope.Scope>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/cli/Daemon") {}

// macOS Intel qualification starts measured 13-22s. A 20s budget was the cliff.
const startDeadline = "45 seconds"

const Registration = Schema.Struct({
  id: Schema.optional(Schema.String),
  version: Schema.optional(Schema.String),
  database: Schema.optional(Schema.String),
  url: Schema.String,
  pid: Schema.Int.check(Schema.isGreaterThan(0)),
})
type Registration = typeof Registration.Type

// Only a registered local server using the very same store can take over a failed Desktop launch.
export function matchesDesktopOwner(info: Registration, database: string, version: string) {
  if (!info.id || info.version !== version || !path.isAbsolute(database) || info.database !== database) return false
  const port = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/.exec(info.url)?.[1]
  return port !== undefined && Number(port) <= 65535
}

function sameRegistration(left: Registration, right: Registration) {
  return left.id === right.id && left.version === right.version && left.url === right.url && left.pid === right.pid
}

export const layerAt = (directory: string) => Layer.effect(
  Service,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const file = path.join(directory, "server.json")
    const passwordFile = path.join(directory, "password")
    const listeners = path.join(directory, "password-listeners")
    const decodeRegistration = Schema.decodeUnknownEffect(Schema.fromJsonString(Registration))
    const credentialLock = <A, E, R>(body: Effect.Effect<A, E, R>) => Effect.scoped(Effect.gen(function* () {
      yield* Flock.exclusive("daemon-password", { dir: path.join(directory, "locks"), timeoutMs: 30_000 }).pipe(
        Effect.mapError(() => new Error("password-lock-unavailable")),
      )
      return yield* body
    }))

    const readPassword = fs.readFileString(passwordFile).pipe(
      Effect.flatMap((value) => value.length > 0 ? Effect.succeed(value) : Effect.fail(new Error("password-empty"))),
    )
    const getPassword = Effect.fnUntraced(function* () {
      const existing = yield* readPassword.pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(undefined)))
      if (existing !== undefined) return existing
      const generated = randomBytes(32).toString("base64url")
      const temp = `${passwordFile}.${randomUUID()}.tmp`
      yield* fs.makeDirectory(directory, { recursive: true })
      // Publish complete private bytes once. A losing initializer reads the winner rather than
      // replacing a credential another server may already have loaded.
      return yield* Effect.acquireUseRelease(
        fs.writeFileString(temp, generated, { flag: "wx", mode: 0o600 }),
        () => fs.link(temp, passwordFile).pipe(
          Effect.catchReason("PlatformError", "AlreadyExists", () => Effect.void),
          Effect.andThen(readPassword),
        ),
        () => fs.remove(temp).pipe(Effect.ignore),
      )
    })
    const password = () => credentialLock(getPassword())

    // A startup publishes its lease before reading the credential. Rotation holds the same mutex,
    // and cannot replace the bytes while this process is binding or serving, including startOn's
    // unregistered listeners. Scoped release runs after the listener's later-registered finalizers.
    const listenerPassword = () => Effect.gen(function* () {
      const listenerScope = yield* Effect.scope
      return yield* credentialLock(Effect.gen(function* () {
        yield* fs.makeDirectory(listeners, { recursive: true })
        const lease = path.join(listeners, `${process.pid}-${randomUUID()}.lease`)
        // Only publishing the lease is uninterruptible. Waiting for the mutex remains cancelable,
        // and the lease belongs to the listener scope rather than the short credential-lock scope.
        yield* Effect.acquireRelease(
          fs.writeFileString(lease, "", { flag: "wx", mode: 0o600 }),
          () => fs.remove(lease).pipe(Effect.ignore),
        ).pipe(Scope.provide(listenerScope))
        return yield* getPassword().pipe(Effect.onExit((exit) => exit._tag === "Failure"
          ? fs.remove(lease).pipe(Effect.ignore) : Effect.void))
      }))
    })

    const registration = Effect.fnUntraced(function* () {
      return yield* fs.readFileString(file).pipe(Effect.flatMap(decodeRegistration))
    })

    // Failure messages are fixed reason codes: `service start` reports the last
    // one, so they must never carry server output or the password.
    const healthy = Effect.fnUntraced(function* (database?: string) {
      const info = yield* registration().pipe(Effect.mapError(() => new Error("registration-unavailable")))
      if (database !== undefined && !matchesDesktopOwner(info, database, InstallationVersion))
        return yield* Effect.fail(new Error("desktop-owner-mismatch"))
      const value = yield* readPassword.pipe(Effect.mapError(() => new Error("password-unavailable")))
      const { ClientError, Orchestra } = yield* Effect.promise(() => import("@orchestra/client"))
      const client = Orchestra.make({ baseUrl: info.url, headers: ServerAuth.headers({ password: value }) })
      // The client throws on any non-success status where the legacy client resolved without data, so only
      // transport failures stay "unreachable"; every other failure keeps reporting "unhealthy".
      const response = yield* Effect.tryPromise({
        try: () => client.health.get({ signal: AbortSignal.timeout(2_000) }),
        catch: (cause) =>
          new Error(
            cause instanceof ClientError && cause.reason === "Transport" ? "health-unreachable" : "health-unhealthy",
          ),
      })
      if (response.healthy === true) return info
      return yield* Effect.fail(new Error("health-unhealthy"))
    })

    const compatible = Effect.fnUntraced(function* () {
      const info = yield* healthy()
      if (info.version === InstallationVersion) return info
      return yield* Effect.fail(new Error("version-mismatch"))
    })

    const signal = (pid: number, signal: NodeJS.Signals) =>
      Effect.try({ try: () => process.kill(pid, signal), catch: (cause) => cause }).pipe(Effect.ignore)

    const running = (pid: number) => Effect.try({
      try: () => { process.kill(pid, 0); return true },
      catch: (cause) => cause,
    }).pipe(Effect.catch((cause) => (cause as NodeJS.ErrnoException)?.code === "ESRCH"
      ? Effect.succeed(false) : Effect.fail(new Error("server-state-unavailable"))))

    const activeListeners = Effect.fnUntraced(function* () {
      const names = yield* fs.readDirectory(listeners).pipe(
        Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed([])),
      )
      return yield* Effect.forEach(names, (name) => Effect.gen(function* () {
        const match = /^([1-9][0-9]*)-[a-f0-9-]{36}\.lease$/.exec(name)
        const pid = Number(match?.[1])
        if (!match || !Number.isSafeInteger(pid)) return yield* Effect.fail(new Error("password-listener-invalid"))
        if (yield* running(pid)) return pid
        yield* fs.remove(path.join(listeners, name)).pipe(
          Effect.catchReason("PlatformError", "NotFound", () => Effect.void),
        )
        return undefined
      })).pipe(Effect.map((pids) => pids.filter((pid) => pid !== undefined)))
    })

    const awaitStopped = Effect.fnUntraced(function* (pid: number) {
      if (!(yield* running(pid))) return true
      return yield* Effect.fail(new Error(`Server process ${pid} is still running`))
    })

    const stopProcess = Effect.fnUntraced(function* (info: Registration) {
      const current = yield* healthy().pipe(Effect.option)
      if (Option.isNone(current) || !sameRegistration(current.value, info))
        return yield* Effect.fail(new Error("server-stop-unconfirmed"))

      yield* signal(info.pid, "SIGTERM")
      const stopped = yield* awaitStopped(info.pid).pipe(
        Effect.retry(Schedule.spaced("50 millis").pipe(Schedule.both(Schedule.recurs(100)))),
        Effect.option,
      )
      if (Option.isSome(stopped)) return

      const latest = yield* healthy().pipe(Effect.option)
      if (Option.isNone(latest) || !sameRegistration(latest.value, info))
        return yield* Effect.fail(new Error("server-stop-unconfirmed"))
      yield* signal(info.pid, "SIGKILL")
      yield* awaitStopped(info.pid).pipe(
        Effect.retry(Schedule.spaced("50 millis").pipe(Schedule.both(Schedule.recurs(100)))),
      )
    })

    const start = Effect.fn("cli.daemon.start")(function* () {
      const existing = yield* healthy().pipe(Effect.option)
      const found = Option.getOrUndefined(existing)
      const compiled = path.basename(process.execPath).replace(/\.exe$/, "") !== "bun"
      if (found?.version === InstallationVersion && compiled) return found.url
      if (found) yield* stopProcess(found).pipe(Effect.ignore)

      const launched = yield* launch(["serve", "--register"])
      const child = launched.child
      const started = launched.started

      return yield* compatible().pipe(
        // macOS Intel qualification starts measured 13-22s. A 20s budget was the
        // failure cliff, so the wait covers that miss and still ends a daemon
        // that never answers. An exited daemon ends the wait early.
        Effect.retry({
          schedule: Schedule.spaced("50 millis").pipe(Schedule.both(Schedule.during(startDeadline))),
          while: () => child.exit === undefined,
        }),
        Effect.map((info) => info.url),
        Effect.mapError((error) => new Error(
          `Failed to start server (${child.exit ? `exited ${child.exit}` : error.message}, ${Date.now() - started}ms)`,
        )),
      )
    })

    // A detached server of this same executable; the caller waits for it to answer. `child.exit` is set if it dies first.
    const launch = Effect.fnUntraced(function* (args: ReadonlyArray<string>) {
      const compiled = path.basename(process.execPath).replace(/\.exe$/, "") !== "bun"
      const entrypoint = compiled ? undefined : process.argv[1]
      if (!compiled && entrypoint === undefined) return yield* Effect.fail(new Error("Failed to resolve CLI entrypoint"))
      const started = Date.now()
      const child: { exit?: string } = {}
      yield* Effect.try({
        try: () => {
          const daemon = spawn(process.execPath, [...(entrypoint ? [entrypoint] : []), ...args], {
            detached: true,
            stdio: "ignore",
            windowsHide: true,
          })
          daemon.once("exit", (code, signal) => (child.exit = signal ? `signal=${signal}` : `code=${code}`))
          daemon.unref()
        },
        catch: (cause) => new Error("Failed to start server", { cause }),
      })
      return { child, started }
    })

    const startOn = Effect.fn("cli.daemon.startOn")(function* (port: number) {
      const url = `http://127.0.0.1:${port}`
      const { Orchestra } = yield* Effect.promise(() => import("@orchestra/client"))
      // A rotation can finish before the newly launched listener acquires its credential. Every
      // probe reads the current winner instead of retaining the pre-launch password in one client.
      const answering = Effect.gen(function* () {
        const value = yield* password().pipe(Effect.mapError(() => new Error("password-unavailable")))
        const client = Orchestra.make({ baseUrl: url, headers: ServerAuth.headers({ password: value }) })
        return yield* Effect.tryPromise({
          try: () => client.health.get({ signal: AbortSignal.timeout(2_000) }),
          catch: () => new Error("health-unreachable"),
        })
      })
      if (Option.isSome(yield* answering.pipe(Effect.option))) return url
      const launched = yield* launch(["serve", "--hostname", "127.0.0.1", "--port", String(port)])
      yield* answering.pipe(
        Effect.retry({
          schedule: Schedule.spaced("50 millis").pipe(Schedule.both(Schedule.during(startDeadline))),
          while: () => launched.child.exit === undefined,
        }),
        Effect.mapError(
          () => new Error(`Failed to start server on port ${port} (${launched.child.exit ?? "no answer"}, ${Date.now() - launched.started}ms)`),
        ),
      )
      return url
    })

    const transport = Effect.fn("cli.daemon.transport")(function* () {
      return { url: yield* start(), headers: ServerAuth.headers({ password: yield* password() }) }
    })

    const client = Effect.fn("cli.daemon.client")(function* () {
      const connection = yield* transport()
      const { Orchestra } = yield* Effect.promise(() => import("@orchestra/client"))
      return Orchestra.make({ baseUrl: connection.url, headers: connection.headers, fetch: turnFetch })
    })

    const status = Effect.fn("cli.daemon.status")(function* (database?: string) {
      const existing = yield* healthy(database).pipe(Effect.option)
      const found = Option.getOrUndefined(existing)
      if (found?.version === InstallationVersion) return found.url
      if (found) return undefined
      // Unavailable health is not evidence that a registered listener stopped.
      return undefined
    })

    const registered = () => registration().pipe(
      Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(undefined)),
    )
    const stopConfirmed = Effect.fnUntraced(function* () {
      const info = yield* registered()
      if (!info) return
      // A stale registration may point at a PID that has since been reused by
      // another process. Only signal it after authenticating; failures retain the registration.
      if (yield* running(info.pid)) yield* stopProcess(info)
      const current = yield* registered()
      if (current && !sameRegistration(current, info))
        return yield* Effect.fail(new Error("server-registration-changed"))
      if (current) yield* fs.remove(file)
    })
    const stop = () => credentialLock(stopConfirmed())

    const rotatePassword = Effect.fn("cli.daemon.rotatePassword")(function* (value: string) {
      if (value.length === 0) return yield* Effect.fail(new Error("password-empty"))
      return yield* credentialLock(Effect.gen(function* () {
        const info = yield* registered()
        if ((yield* activeListeners()).some((pid) => pid !== info?.pid))
          return yield* Effect.fail(new Error("password-listener-active"))
        yield* stopConfirmed()
        if ((yield* activeListeners()).length > 0)
          return yield* Effect.fail(new Error("password-listener-active"))
        yield* fs.makeDirectory(directory, { recursive: true })
        const temp = `${passwordFile}.${randomUUID()}.tmp`
        yield* Effect.acquireUseRelease(
          fs.writeFileString(temp, value, { flag: "wx", mode: 0o600 }),
          () => fs.rename(temp, passwordFile),
          () => fs.remove(temp).pipe(Effect.ignore),
        )
        return value
      }))
    })

    const register = Effect.fn("cli.daemon.register")(function* (address: HttpServer.Address, database?: string) {
      const id = randomUUID()
      const temp = file + "." + id + ".tmp"
      yield* fs.makeDirectory(directory, { recursive: true })
      yield* fs.writeFileString(
        temp,
        JSON.stringify({ id, version: InstallationVersion, database, url: HttpServer.formatAddress(address), pid: process.pid }),
        { flag: "wx", mode: 0o600 },
      )
      yield* fs.rename(temp, file).pipe(Effect.tapError(() => fs.remove(temp).pipe(Effect.ignore)))
      yield* registration().pipe(
        Effect.flatMap((info) => (info.id === id ? Effect.void : signal(process.pid, "SIGTERM"))),
        Effect.catch(() => signal(process.pid, "SIGTERM")),
        Effect.repeat(Schedule.spaced("10 seconds")),
        Effect.forkScoped,
      )
      yield* Effect.addFinalizer(() =>
        registration().pipe(
          Effect.flatMap((info) => (info.id === id ? fs.remove(file) : Effect.void)),
          Effect.ignore,
        ),
      )
    })

    return Service.of({ client, transport, start, startOn, status, stop, password, listenerPassword, rotatePassword, register })
  }),
)

export const layer = layerAt(Global.Path.state)

export * as Daemon from "./daemon"
