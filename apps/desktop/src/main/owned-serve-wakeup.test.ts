import { expect, test } from "bun:test"
import { pollOwnedServeHealth, probeOwnedServeHealth } from "./owned-serve"

async function bounded<A>(promise: Promise<A>, phase: string) {
  return Promise.race([promise, Bun.sleep(4000).then(() => { throw new Error(`timed out: ${phase}`) })])
}

async function fixture(version = "1.2.3") {
  const password = "fixture-password"
  const authorization = `Basic ${Buffer.from(`orchestra:${password}`).toString("base64")}`
  const first = Promise.withResolvers<void>()
  const state = { requests: 0, inFlight: 0, maxInFlight: 0, authorization: [] as (string | null)[] }
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      state.requests++
      state.authorization.push(request.headers.get("authorization"))
      if (request.headers.get("authorization") !== authorization) return new Response(null, { status: 401 })
      if (state.requests === 1) {
        first.resolve()
        return new Promise<Response>((resolve) => {
          request.signal.addEventListener("abort", () => resolve(new Response(null, { status: 503 })), { once: true })
        })
      }
      return Response.json({ healthy: true, version })
    },
  })
  const check = async (signal: AbortSignal) => {
    state.inFlight++
    state.maxInFlight = Math.max(state.maxInFlight, state.inFlight)
    try {
      return await probeOwnedServeHealth(Number(server.url.port), password, signal, "1.2.3")
    } finally {
      state.inFlight--
    }
  }
  return { server, check, state, first: first.promise, authorization }
}

test("listener hint joins a stalled authenticated probe before retrying once", async () => {
  const test = await fixture()
  const stop = new AbortController()
  const hint = new AbortController()
  const ready = pollOwnedServeHealth(test.check, stop.signal, hint.signal)
  try {
    await bounded(test.first, "first request")
    hint.abort()
    hint.abort()
    await Promise.race([ready, Bun.sleep(2500).then(() => { throw new Error("hint did not wake the probe") })])
    expect(test.state.requests).toBe(2)
    expect(test.state.maxInFlight).toBe(1)
    expect(test.state.authorization).toEqual([test.authorization, test.authorization])
  } finally {
    stop.abort()
    test.server.stop(true)
    await bounded(ready.catch(() => {}), "probe cleanup")
  }
}, 10_000)

test("a listener hint cannot accept a different server version", async () => {
  const test = await fixture("1.2.2")
  const stop = new AbortController()
  const hint = new AbortController()
  const ready = pollOwnedServeHealth(test.check, stop.signal, hint.signal)
  try {
    await bounded(test.first, "first request")
    hint.abort()
    await expect(ready).rejects.toThrow("different health version than its manifest")
    expect(test.state.maxInFlight).toBe(1)
  } finally {
    stop.abort()
    test.server.stop(true)
    await bounded(ready.catch(() => {}), "probe cleanup")
  }
}, 10_000)

test("stopping a stalled probe prevents the hint from starting another", async () => {
  const test = await fixture()
  const stop = new AbortController()
  const hint = new AbortController()
  const ready = pollOwnedServeHealth(test.check, stop.signal, hint.signal)
  try {
    await bounded(test.first, "first request")
    stop.abort(new Error("stopped"))
    hint.abort()
    await expect(ready).rejects.toThrow("stopped")
    expect(test.state.requests).toBe(1)
    expect(test.state.inFlight).toBe(0)
  } finally {
    test.server.stop(true)
    await bounded(ready.catch(() => {}), "probe cleanup")
  }
}, 10_000)

test("without a hint the ordinary polling interval remains active", async () => {
  const stop = new AbortController()
  const hint = new AbortController()
  const attempts: AbortSignal[] = []
  await pollOwnedServeHealth(async (signal) => {
    attempts.push(signal)
    return attempts.length === 2
  }, stop.signal, hint.signal)
  expect(attempts).toHaveLength(2)
  expect(hint.signal.aborted).toBe(false)
})
