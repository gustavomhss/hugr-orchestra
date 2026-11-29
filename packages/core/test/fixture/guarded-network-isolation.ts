import assert from "node:assert/strict"
import { Effect, Fiber } from "effect"
import { HttpClientRequest } from "effect/unstable/http"
import { ChildProcess } from "effect/unstable/process"
import { AppNodeBuilder } from "../../src/effect/app-node-builder"
import { HttpGuardedClient } from "../../src/effect/http-guarded-client"
import { AppProcess } from "../../src/process"

// The proxy belongs to this process: Bun may retain proxy state after an environment
// variable is restored, so this proof must not initialize the shared test runner's fetch.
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
  assert.equal(process.env.HTTP_PROXY, proxy.url.origin)
  assert.equal(process.env.NO_PROXY, "")
  assert.equal(await (await fetch("http://provider.example.test/request", { signal: AbortSignal.timeout(5_000) })).text(),
    "through-proxy")
  assert.equal(proxyHits.length, 1)
  // The concurrent child receives only the proxy subset; no unrelated credentials
  // enter that process or its diagnostic output.
  const inherited = Object.fromEntries(names.map((name) => [name, process.env[name] ?? ""]))
  const child = await Effect.runPromise(Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    return yield* processes.run(ChildProcess.make(process.execPath, ["--eval", `
      const response = await fetch("http://child-provider.example.test/request", { signal: AbortSignal.timeout(5000) });
      process.stdout.write(JSON.stringify({ body: await response.text(),
        proxy: process.env.HTTP_PROXY, noProxy: process.env.NO_PROXY }));
    `], { env: inherited, extendEnv: false }), { timeout: "5 seconds" })
  }).pipe(Effect.scoped, Effect.provide(AppNodeBuilder.build(AppProcess.node))))
  assert.equal(child.exitCode, 0)
  assert.deepEqual(JSON.parse(child.stdout.toString()), { body: "through-proxy", proxy: proxy.url.origin, noProxy: "" })
  assert.deepEqual(proxyHits, ["http://provider.example.test/request", "http://child-provider.example.test/request"])
  assert.deepEqual(Object.fromEntries(names.map((name) => [name, process.env[name] ?? ""])), inherited)
  await Effect.runPromise(session.close)
  release.resolve()
  await Effect.runPromise(Fiber.interrupt(fiber))
  assert.equal(proxyHits.length, 2)
  assert.equal(process.env.HTTP_PROXY, proxy.url.origin)
  process.stdout.write(JSON.stringify({ proxyHits, childExitCode: child.exitCode }))
} finally {
  release.resolve()
  await Effect.runPromise(session.close)
  await Effect.runPromise(Fiber.interrupt(fiber))
  for (const name of names) {
    if (previous[name] === undefined) delete process.env[name]
    else process.env[name] = previous[name]
  }
  await proxy.stop(true)
}
