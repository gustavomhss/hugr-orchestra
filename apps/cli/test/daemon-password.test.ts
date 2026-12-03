import fs from "fs/promises"
import { beforeEach, describe, expect, spyOn, test } from "bun:test"
import { mkdtemp } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { NodeFileSystem } from "@effect/platform-node"
import { Hash } from "@orchestra/core/util/hash"
import { Effect, FileSystem, Layer } from "effect"

// The daemon keeps its password under the state directory, so the test gives it a private one before it loads.
process.env.XDG_STATE_HOME = await mkdtemp(path.join(tmpdir(), "daemon-password-"))
const { Daemon } = await import("../src/services/daemon")
const { Global } = await import("@orchestra/core/global")
const { Flock } = await import("@orchestra/core/util/flock")

const passwordFile = path.join(Global.Path.state, "password")

// The real filesystem, recording the files the daemon renames into place and, when asked, planting a link where it
// is about to create a file, as an attacker who wins the race for the temp name would.
const watched = (renames: Array<{ from: string; mode: number }>, plant?: (file: string) => Promise<void>) =>
  Layer.effect(
    FileSystem.FileSystem,
    Effect.gen(function* () {
      const real = yield* FileSystem.FileSystem
      return FileSystem.FileSystem.of({
        ...real,
        writeFileString: (file, data, options) =>
          Effect.promise(async () => plant?.(file)).pipe(Effect.andThen(real.writeFileString(file, data, options))),
        rename: (from, to) =>
          Effect.promise(() => fs.stat(from)).pipe(
            Effect.tap((info) => Effect.sync(() => void renames.push({ from, mode: info.mode & 0o777 }))),
            Effect.andThen(real.rename(from, to)),
          ),
      })
    }),
  ).pipe(Layer.provide(NodeFileSystem.layer))

const password = (renames: Array<{ from: string; mode: number }>, value: string, plant?: (file: string) => Promise<void>) =>
  Effect.gen(function* () {
    const daemon = yield* Daemon.Service
    return yield* daemon.rotatePassword(value)
  }).pipe(Effect.provide(Daemon.layer.pipe(Layer.provide(watched(renames, plant)))), Effect.runPromise)

const posix = test.skipIf(process.platform === "win32")

describe("daemon password file", () => {
  beforeEach(async () => {
    await fs.rm(passwordFile, { force: true })
    await fs.rm(path.join(Global.Path.state, "server.json"), { force: true })
  })

  test("concurrent initializers publish one complete credential and read the winner", async () => {
    const gate = Promise.withResolvers<void>()
    const arrived: string[] = []
    let started = 0
    const initialize = () => Effect.gen(function* () {
      yield* Effect.promise(async () => {
        if (++started === 20) gate.resolve()
        await gate.promise
      })
      const daemon = yield* Daemon.Service
      return yield* daemon.password()
    }).pipe(Effect.provide(Daemon.layer.pipe(Layer.provide(watched([], async (file) => {
      arrived.push(file)
    })))), Effect.runPromise)
    const values = await Promise.all(Array.from({ length: 20 }, initialize))
    expect(arrived).toHaveLength(1)
    expect(new Set(values).size).toBe(1)
    expect(values[0]).toHaveLength(43)
    expect(await Bun.file(passwordFile).text()).toBe(values[0]!)
    expect((await fs.readdir(Global.Path.state)).filter((name) => name.endsWith(".tmp"))).toEqual([])
    if (process.platform !== "win32") expect((await fs.stat(passwordFile)).mode & 0o777).toBe(0o600)
    expect(await initialize()).toBe(values[0]!)
  })

  test("a read failure other than absence cannot replace the credential", async () => {
    await fs.mkdir(Global.Path.state, { recursive: true })
    await fs.writeFile(passwordFile, "kept", { mode: 0o600 })
    const failingRead = Layer.effect(FileSystem.FileSystem, Effect.gen(function* () {
      const real = yield* FileSystem.FileSystem
      return FileSystem.FileSystem.of({
        ...real,
        readFileString: (file, ...options) => real.readFileString(file === passwordFile ? Global.Path.state : file, ...options),
      })
    })).pipe(Layer.provide(NodeFileSystem.layer))
    await expect(Effect.gen(function* () {
      const daemon = yield* Daemon.Service
      return yield* daemon.password()
    }).pipe(Effect.provide(Daemon.layer.pipe(Layer.provide(failingRead))), Effect.runPromise)).rejects.toThrow()
    expect(await Bun.file(passwordFile).text()).toBe("kept")
  })

  test("does not rotate or erase registration when a live listener cannot authenticate health", async () => {
    await fs.mkdir(Global.Path.state, { recursive: true })
    await fs.writeFile(passwordFile, "kept", { mode: 0o600 })
    const server = Bun.serve({ hostname: "127.0.0.1", port: 0,
      fetch: () => new Response("temporarily unavailable", { status: 503 }) })
    const registration = JSON.stringify({ id: "retained", version: "fixture", pid: process.pid,
      url: server.url.origin })
    const file = path.join(Global.Path.state, "server.json")
    await fs.writeFile(file, registration, { mode: 0o600 })
    try {
      await expect(password([], "replacement")).rejects.toThrow("server-stop-unconfirmed")
      expect(await Bun.file(passwordFile).text()).toBe("kept")
      expect(await Bun.file(file).text()).toBe(registration)
      const status = await Effect.gen(function* () {
        const daemon = yield* Daemon.Service
        return yield* daemon.status()
      }).pipe(Effect.provide(Daemon.layer), Effect.provide(NodeFileSystem.layer), Effect.runPromise)
      expect(status).toBeUndefined()
      expect(await Bun.file(file).text()).toBe(registration)
    } finally {
      server.stop(true)
    }
  })

  test("an unregistered listener retains its credential through shutdown and blocks rotation", async () => {
    await password([], "kept")
    await Effect.gen(function* () {
      const daemon = yield* Daemon.Service
      const value = yield* daemon.listenerPassword()
      const server = yield* Effect.acquireRelease(
        Effect.sync(() => Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) =>
          new Response(null, { status: request.headers.get("x-fixture-password") === value ? 204 : 401 }) })),
        (server) => Effect.promise(async () => {
          const leases = await fs.readdir(path.join(Global.Path.state, "password-listeners"))
          server.stop(true)
          expect(leases).toHaveLength(1)
        }),
      )
      const rotated = yield* daemon.rotatePassword("replacement").pipe(Effect.exit)
      expect(rotated._tag).toBe("Failure")
      expect(String(rotated)).toContain("password-listener-active")
      expect(yield* Effect.promise(() => Bun.file(passwordFile).text())).toBe(value)
      const accepted = yield* Effect.promise(() => fetch(server.url, { headers: { "x-fixture-password": value } }))
      expect(accepted.status).toBe(204)
    }).pipe(Effect.scoped, Effect.provide(Daemon.layer), Effect.provide(NodeFileSystem.layer), Effect.runPromise)
    expect(await fs.readdir(path.join(Global.Path.state, "password-listeners"))).toEqual([])
    expect(await password([], "replacement")).toBe("replacement")
  })

  test("a startup waits for a paused rotation and then binds the newly published credential", async () => {
    await password([], "before")
    const lockDir = path.join(Global.Path.state, "locks")
    const lockFile = (key: string) => path.join(lockDir, `${Hash.fast(key)}.exclusive.sqlite`)
    const unrelatedKey = "daemon-password-test-unrelated"
    await Effect.runPromise(Flock.exclusive(unrelatedKey, { dir: lockDir }).pipe(Effect.scoped))
    const unrelatedBefore = await fs.stat(lockFile(unrelatedKey))
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const waited = Promise.withResolvers<void>()
    const rotating = password([], "after", async (file) => {
      if (!file.endsWith(".tmp")) return
      entered.resolve()
      await release.promise
    })
    let starting: Promise<string> | undefined
    let restoreObserver: (() => void) | undefined
    try {
      await Promise.race([entered.promise, rotating.then(() => { throw new Error("Rotation did not pause") })])
      const old = new Date(Date.now() - 3_600_000)
      await fs.utimes(lockFile("daemon-password"), old, old)
      const acquire = Flock.exclusive
      // Observe the real SQLite lock's contention callback; do not replace its acquisition decision.
      const observer = spyOn(Flock, "exclusive").mockImplementation((key, options = {}) => acquire(key, {
        ...options, onWait: async (event) => {
          waited.resolve()
          await options.onWait?.(event)
        },
      }))
      restoreObserver = () => observer.mockRestore()
      starting = Effect.gen(function* () {
        const daemon = yield* Daemon.Service
        return yield* daemon.listenerPassword()
      }).pipe(Effect.scoped, Effect.provide(Daemon.layer), Effect.provide(NodeFileSystem.layer), Effect.runPromise)
      await Promise.race([waited.promise, starting.then(() => { throw new Error("Startup did not wait for rotation") })])
      expect(await Bun.file(passwordFile).text()).toBe("before")
      release.resolve()
      expect(await rotating).toBe("after")
      expect(await starting).toBe("after")
      expect((await fs.stat(lockFile(unrelatedKey))).mtimeMs).toBe(unrelatedBefore.mtimeMs)
    } finally {
      release.resolve()
      await Promise.allSettled([rotating, starting])
      restoreObserver?.()
    }
  }, 15_000)

  test("canceling startup while rotation holds the mutex leaves no listener lease", async () => {
    await password([], "before")
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const waited = Promise.withResolvers<void>()
    const rotating = password([], "after", async (file) => {
      if (!file.endsWith(".tmp")) return
      entered.resolve()
      await release.promise
    })
    await entered.promise
    const acquire = Flock.exclusive
    const observer = spyOn(Flock, "exclusive").mockImplementation((key, options = {}) => acquire(key, {
      ...options, onWait: () => waited.resolve(),
    }))
    const abort = new AbortController()
    const starting = Effect.runPromise(Effect.gen(function* () {
      const daemon = yield* Daemon.Service
      return yield* daemon.listenerPassword()
    }).pipe(Effect.scoped, Effect.provide(Daemon.layer), Effect.provide(NodeFileSystem.layer)), { signal: abort.signal })
    try {
      await waited.promise
      abort.abort()
      await expect(starting).rejects.toThrow()
      const leases = await fs.readdir(path.join(Global.Path.state, "password-listeners")).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return []
        throw error
      })
      expect(leases).toEqual([])
      expect(await Bun.file(passwordFile).text()).toBe("before")
    } finally {
      abort.abort()
      release.resolve()
      await Promise.allSettled([rotating, starting])
      observer.mockRestore()
    }
    expect(await Bun.file(passwordFile).text()).toBe("after")
  }, 15_000)

  test("lock acquisition failures use a fixed reason without the supplied credential", async () => {
    await password([], "kept")
    const acquire = Flock.exclusive
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const owner = Effect.gen(function* () {
      yield* acquire("daemon-password", { dir: path.join(Global.Path.state, "locks") })
      entered.resolve()
      yield* Effect.promise(() => release.promise)
    }).pipe(Effect.scoped, Effect.runPromise)
    await entered.promise
    const observer = spyOn(Flock, "exclusive").mockImplementation((key, options = {}) => acquire(key, {
      ...options, timeoutMs: 100,
    }))
    try {
      const failure = await password([], "must-not-appear-in-error").catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(Error)
      if (!(failure instanceof Error)) throw new Error("Expected a fixed credential-lock failure")
      expect(failure.message).toBe("password-lock-unavailable")
      expect(await Bun.file(passwordFile).text()).toBe("kept")
    } finally {
      release.resolve()
      await owner
      observer.mockRestore()
    }
    expect(await password([], "after")).toBe("after")
  })

  test("is written through a random temp name and replaced whole", async () => {
    const renames: Array<{ from: string; mode: number }> = []
    await password(renames, "first")
    await password(renames, "second")

    expect(await Bun.file(passwordFile).text()).toBe("second")
    expect(renames.map((entry) => path.basename(entry.from))).not.toContain("password.tmp")
    expect(new Set(renames.map((entry) => entry.from)).size).toBe(2)
    expect((await fs.readdir(Global.Path.state)).filter((name) => name.endsWith(".tmp"))).toEqual([])
  })

  posix("is never readable by others, not even before the rename", async () => {
    const renames: Array<{ from: string; mode: number }> = []
    await password(renames, "secret")

    expect(renames.map((entry) => entry.mode)).toEqual([0o600])
    expect((await fs.stat(passwordFile)).mode & 0o777).toBe(0o600)
  })

  posix("does not follow a link planted at its temp path", async () => {
    const victim = path.join(Global.Path.state, "victim.txt")
    await Bun.write(victim, "untouched")
    await Bun.write(passwordFile, "kept")

    const renames: Array<{ from: string; mode: number }> = []
    await expect(
      password(renames, "attacker-chosen", async (file) => {
        if (file.endsWith(".tmp")) await fs.symlink(victim, file)
      }),
    ).rejects.toThrow()

    expect(await Bun.file(victim).text()).toBe("untouched")
    expect(await Bun.file(passwordFile).text()).toBe("kept")
    expect(renames).toEqual([])
  })
})
