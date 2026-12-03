import { expect, test } from "bun:test"
import { request } from "node:http"
import { pollOwnedServeHealth, probeOwnedServeHealth } from "./owned-serve"

async function bounded<A>(promise: Promise<A>, label: string) {
  return Promise.race([promise, Bun.sleep(2500).then(() => { throw new Error(`timeout: ${label}`) })])
}

test("diagnose authenticated response events and retry", async () => {
  const password = "fixture-password"
  const auth = `Basic ${Buffer.from(`orchestra:${password}`).toString("base64")}`
  const events: string[] = []
  const state = { mode: "good", count: 0 }
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) {
    state.count++
    events.push(`server:${state.count}:${state.mode}:${req.headers.get("authorization") === auth}`)
    if (req.headers.get("authorization") !== auth || state.mode === "401") return new Response(null, { status: 401 })
    if (state.mode === "stall") return new Promise<Response>((resolve) => {
      req.signal.addEventListener("abort", () => resolve(new Response(null, { status: 503 })), { once: true })
      setTimeout(() => resolve(new Response(null, { status: 503 })), 1500)
    })
    return Response.json({ healthy: true, version: state.mode === "wrong" ? "1.2.2" : "1.2.3" })
  } })
  const port = Number(server.url.port)
  try {
    for (const mode of ["good", "wrong", "401"]) {
      state.mode = mode
      const done = Promise.withResolvers<void>()
      const req = request({ hostname: "127.0.0.1", port, path: "/api/health", method: "GET", agent: false,
        auth: `orchestra:${password}` }, (response) => {
        events.push(`${mode}:response:${response.statusCode}:complete=${response.complete}`)
        response.on("data", () => events.push(`${mode}:data:complete=${response.complete}`))
        response.on("end", () => { events.push(`${mode}:end:complete=${response.complete}`); done.resolve() })
        response.on("close", () => events.push(`${mode}:response-close:complete=${response.complete}`))
        response.on("error", (error) => events.push(`${mode}:response-error:${error.name}`))
      })
      req.on("error", (error) => { events.push(`${mode}:request-error:${error.name}`); done.resolve() })
      req.on("close", () => events.push(`${mode}:request-close`))
      req.end()
      await bounded(done.promise, `raw ${mode}`).finally(() => req.destroy())
      await Bun.sleep(20)
    }
    for (const mode of ["good", "wrong", "401"]) {
      state.mode = mode
      const result = await bounded(probeOwnedServeHealth(port, password, new AbortController().signal, "1.2.3")
        .then((value) => String(value), (error: Error) => `error:${error.message}`), `probe ${mode}`)
      events.push(`probe:${mode}:${result}`)
    }
    state.mode = "stall"
    const entered = Promise.withResolvers<void>()
    const hint = new AbortController()
    const stop = new AbortController()
    const baseline = state.count
    const ready = pollOwnedServeHealth(async (signal) => {
      const observed = state.count
      const pending = probeOwnedServeHealth(port, password, signal, "1.2.3")
      if (observed === baseline) entered.resolve()
      const value = await pending
      events.push(`poll:result:${value}:count=${state.count}`)
      return value
    }, stop.signal, hint.signal)
    await entered.promise
    await Bun.sleep(100)
    state.mode = "good"
    hint.abort()
    try { await bounded(ready, "retry"); events.push("poll:ready") }
    catch (error) { events.push(`poll:error:${String(error)}`) }
    finally { stop.abort(); await bounded(ready.catch(() => {}), "cleanup").catch(() => {}) }
    expect(events.some((entry) => entry.startsWith("good:response:200"))).toBe(true)
  } finally {
    console.log("HTTP EVENT DIAGNOSTIC", JSON.stringify(events))
    server.stop(true)
  }
}, 20_000)
