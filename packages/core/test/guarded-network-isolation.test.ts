import { expect, test } from "bun:test"
import path from "node:path"
import { Effect, Layer } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { HttpGuardedClient } from "../src/effect/http-guarded-client"
import { Global } from "../src/global"
import { AppProcess } from "../src/process"
import { SkillDiscovery } from "../src/skill/discovery"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"

test("a paused guarded lookup preserves the proxy of concurrent requests and child processes", async () => {
  expectSpawn(import.meta.path)
  const names = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "NO_PROXY", "no_proxy"]
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]))
  const proof = await Effect.runPromise(Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    return yield* processes.run(ChildProcess.make(process.execPath,
      [path.join(import.meta.dir, "fixture/guarded-network-isolation.ts")]), { timeout: "10 seconds" })
  }).pipe(Effect.scoped, Effect.provide(AppNodeBuilder.build(AppProcess.node))))
  expect(proof.exitCode, proof.stderr.toString()).toBe(0)
  expect(JSON.parse(proof.stdout.toString())).toEqual({
    proxyHits: ["http://provider.example.test/request", "http://child-provider.example.test/request"], childExitCode: 0,
  })
  expect(Object.fromEntries(names.map((name) => [name, process.env[name]]))).toEqual(previous)
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("parent-network-intact") })
  try {
    expect(await (await fetch(server.url, { signal: AbortSignal.timeout(5_000) })).text()).toBe("parent-network-intact")
  } finally {
    await server.stop(true)
  }
}, 15_000)

test("skill discovery refuses a public-named redirect whose dial resolves privately", async () => {
  await using cache = await tmpdir()
  const hits: string[] = []
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request): Response {
    hits.push(request.url)
    return new Response(null, { status: 302, headers: {
      location: `http://redirect.example.test:${server.port}/index.json`,
    } })
  } })
  const layer = AppNodeBuilder.build(SkillDiscovery.node, [
    [Global.node, Global.layerWith({ cache: cache.path })],
    [HttpGuardedClient.node, Layer.succeed(HttpGuardedClient.GuardedFetch, {
      makeSession: (deps) => HttpGuardedClient.makeSessionValue({ ...deps,
        lookup: async () => [{ address: "127.0.0.1", family: 4 }] }),
    })],
  ])
  try {
    const result = await Effect.runPromise(Effect.gen(function* () {
      const discovery = yield* SkillDiscovery.Service
      return yield* discovery.pull(`http://catalog.example.test:${server.port}/`)
    }).pipe(Effect.provide(layer)))
    expect(result).toEqual([])
    expect(hits).toHaveLength(1)
    expect(hits[0]).toContain("catalog.example.test")
  } finally {
    server.stop(true)
  }
}, 20_000)
