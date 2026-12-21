import { describe, expect, test } from "bun:test"
import { mkdtemp } from "fs/promises"
import { tmpdir } from "os"
import path from "path"
import { NodeServices } from "@effect/platform-node"
import { Effect } from "effect"

// Isolate the daemon even when another test has already loaded the process-wide state path.
const state = await mkdtemp(path.join(tmpdir(), "daemon-port-"))
const { Daemon } = await import("../src/services/daemon")

const run = <A>(effect: Effect.Effect<A, unknown, import("../src/services/daemon").Service>) =>
  effect.pipe(Effect.provide(Daemon.layerAt(state)), Effect.provide(NodeServices.layer), Effect.runPromise)

describe("daemon startOn", () => {
  test("points at a server that already answers on the port, without starting one", async () => {
    const seen: string[] = []
    const server = Bun.serve({
      port: 0,
      fetch: (request) => {
        seen.push(`${request.method} ${new URL(request.url).pathname} ${request.headers.get("authorization")?.slice(0, 6)}`)
        return Response.json({ healthy: true, version: "x" })
      },
    })
    try {
      const url = await run(
        Effect.gen(function* () {
          const daemon = yield* Daemon.Service
          return yield* daemon.startOn(server.port!)
        }),
      )
      expect(url).toBe(`http://127.0.0.1:${server.port}`)
      expect(seen).toEqual(["GET /api/health Basic "])
    } finally {
      server.stop(true)
    }
  })
})

test("Desktop discovery accepts only a healthy registration for this version and database", async () => {
  const { InstallationVersion } = await import("@orchestra/core/installation/version")
  const { rm, writeFile } = await import("node:fs/promises")
  const database = path.join(state, "orchestra.db")
  const file = path.join(state, "server.json")
  const visits: string[] = []
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      visits.push(new URL(request.url).pathname)
      return Response.json({ healthy: true, version: InstallationVersion })
    },
  })
  const url = server.url.origin
  const owner = { id: "fixture", pid: process.pid, database, version: InstallationVersion, url }
  const inspect = () => run(Effect.gen(function* () {
    const daemon = yield* Daemon.Service
    return yield* daemon.status(database)
  }))
  try {
    await run(Effect.gen(function* () {
      const daemon = yield* Daemon.Service
      yield* daemon.password()
    }))
    for (const mismatch of [
      { database: undefined }, { database: ":memory:" }, { database: database + ".other" },
      { version: "different" }, { id: undefined }, { url: url + "/unexpected" },
      { url: "http://127.0.0.1:65536" }, { url: "http://example.invalid:4096" },
    ]) {
      await writeFile(file, JSON.stringify({ ...owner, ...mismatch }))
      expect(await inspect()).toBeUndefined()
    }
    expect(visits).toEqual([])
    await writeFile(file, JSON.stringify(owner))
    expect(await inspect()).toBe(url)
    expect(visits).toEqual(["/api/health"])
    expect(await Bun.file(file).json()).toEqual(owner)
  } finally {
    server.stop(true)
    await rm(file, { force: true })
  }
})
