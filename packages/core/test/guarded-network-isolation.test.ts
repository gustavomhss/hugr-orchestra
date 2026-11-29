import { expect, test } from "bun:test"
import { Effect, Fiber, Layer } from "effect"
import { HttpClientRequest } from "effect/unstable/http"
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
  const entered = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  const proxyHits: string[] = []
  const proxy = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
    proxyHits.push(request.url)
    return new Response("through-proxy")
  } })
  const names = ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "NO_PROXY", "no_proxy"]
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]))
  for (const name of names) process.env[name] = /no_proxy/i.test(name) ? "" : proxy.url.origin
  const session = HttpGuardedClient.makeSessionValue({ lookup: async () => {
    entered.resolve()
    await release.promise
    return [{ address: "127.0.0.1", family: 4 }]
  } })
  const fiber = Effect.runFork(session.client.execute(HttpClientRequest.get(`http://guarded.example.test:${proxy.port}/`)))
  try {
    await entered.promise
    expect(process.env.HTTP_PROXY).toBe(proxy.url.origin)
    expect(process.env.NO_PROXY).toBe("")
    expect(await (await fetch("http://provider.example.test/request", { signal: AbortSignal.timeout(5_000) })).text())
      .toBe("through-proxy")
    expect(proxyHits).toHaveLength(1)
    // Read the inherited proxy subset while the guarded request is still paused. No unrelated
    // runner variables or credentials enter the child or its diagnostic output.
    const inherited = Object.fromEntries(names.map((name) => [name, process.env[name] ?? ""]))
    const child = await Effect.runPromise(Effect.gen(function* () {
      const processes = yield* AppProcess.Service
      return yield* processes.run(ChildProcess.make(process.execPath, ["--eval", `
        const response = await fetch("http://child-provider.example.test/request", { signal: AbortSignal.timeout(5000) });
        process.stdout.write(JSON.stringify({ body: await response.text(),
          proxy: process.env.HTTP_PROXY, noProxy: process.env.NO_PROXY }));
      `], { env: inherited, extendEnv: false }), { timeout: "5 seconds" })
    }).pipe(Effect.scoped, Effect.provide(AppNodeBuilder.build(AppProcess.node))))
    expect(child.exitCode).toBe(0)
    expect(JSON.parse(child.stdout.toString())).toEqual({ body: "through-proxy", proxy: proxy.url.origin, noProxy: "" })
    expect(proxyHits).toEqual(["http://provider.example.test/request", "http://child-provider.example.test/request"])
    expect(Object.fromEntries(names.map((name) => [name, process.env[name] ?? ""]))).toEqual(inherited)
    await Effect.runPromise(session.close)
    release.resolve()
    await Effect.runPromise(Fiber.interrupt(fiber))
    expect(proxyHits).toHaveLength(2)
    expect(process.env.HTTP_PROXY).toBe(proxy.url.origin)
  } finally {
    release.resolve()
    await Effect.runPromise(session.close)
    await Effect.runPromise(Fiber.interrupt(fiber))
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name]
      else process.env[name] = previous[name]
    }
    proxy.stop(true)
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
