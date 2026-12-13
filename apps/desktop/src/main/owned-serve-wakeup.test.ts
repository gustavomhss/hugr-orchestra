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
  const probe = await fixture()
  const stop = new AbortController()
  const hint = new AbortController()
  const ready = pollOwnedServeHealth(probe.check, stop.signal, hint.signal)
  try {
    await bounded(probe.first, "first request")
    hint.abort()
    hint.abort()
    await Promise.race([ready, Bun.sleep(2500).then(() => { throw new Error("hint did not wake the probe") })])
    expect(probe.state.requests).toBe(2)
    expect(probe.state.maxInFlight).toBe(1)
    expect(probe.state.authorization).toEqual([probe.authorization, probe.authorization])
  } finally {
    stop.abort()
    probe.server.stop(true)
    await bounded(ready.catch(() => {}), "probe cleanup")
  }
}, 10_000)

test("listener hint retries after a partially received response closes", async () => {
  const first = Promise.withResolvers<void>()
  const hint = new AbortController()
  const stop = new AbortController()
  const state = { requests: 0, inFlight: 0, maxInFlight: 0 }
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    fetch(request) {
      state.requests++
      if (request.headers.get("authorization") !== `Basic ${Buffer.from("orchestra:fixture-password").toString("base64")}`)
        return new Response(null, { status: 401 })
      if (state.requests === 1) return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"healthy":'))
          first.resolve()
        },
      }), { headers: { "content-type": "application/json" } })
      return Response.json({ healthy: true, version: "1.2.3" })
    },
  })
  const ready = pollOwnedServeHealth(async (signal) => {
    state.inFlight++
    state.maxInFlight = Math.max(state.maxInFlight, state.inFlight)
    try {
      return await probeOwnedServeHealth(Number(server.url.port), "fixture-password", signal, "1.2.3")
    } finally {
      state.inFlight--
    }
  }, stop.signal, hint.signal)
  try {
    await bounded(first.promise, "partial response")
    await Bun.sleep(100)
    hint.abort()
    await bounded(ready, "partial response retry")
    expect(state.requests).toBe(2)
    expect(state.maxInFlight).toBe(1)
  } finally {
    stop.abort()
    server.stop(true)
    await bounded(ready.catch(() => {}), "partial response cleanup")
  }
}, 10_000)

test("a listener hint cannot accept a different server version", async () => {
  const probe = await fixture("1.2.2")
  const stop = new AbortController()
  const hint = new AbortController()
  const ready = pollOwnedServeHealth(probe.check, stop.signal, hint.signal)
  try {
    await bounded(probe.first, "first request")
    hint.abort()
    await expect(ready).rejects.toThrow("different health version than its manifest")
    expect(probe.state.maxInFlight).toBe(1)
  } finally {
    stop.abort()
    probe.server.stop(true)
    await bounded(ready.catch(() => {}), "probe cleanup")
  }
}, 10_000)

test("stopping a stalled probe prevents the hint from starting another", async () => {
  const probe = await fixture()
  const stop = new AbortController()
  const hint = new AbortController()
  const ready = pollOwnedServeHealth(probe.check, stop.signal, hint.signal)
  try {
    await bounded(probe.first, "first request")
    stop.abort(new Error("stopped"))
    hint.abort()
    await expect(ready).rejects.toThrow("stopped")
    expect(probe.state.requests).toBe(1)
    expect(probe.state.inFlight).toBe(0)
  } finally {
    probe.server.stop(true)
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

test("a completion racing the listener hint must be confirmed by a fresh check", async () => {
  const stop = new AbortController()
  const hint = new AbortController()
  const attempts: AbortSignal[] = []
  await pollOwnedServeHealth(async (signal) => {
    attempts.push(signal)
    if (attempts.length === 1) hint.abort()
    return true
  }, stop.signal, hint.signal)
  expect(attempts).toHaveLength(2)
  expect(attempts[0]?.aborted).toBe(true)
  expect(attempts[1]).toBe(stop.signal)
})

test("a late successful response cannot admit a stopped generation", async () => {
  const stop = new AbortController()
  const hint = new AbortController()
  hint.abort()
  await expect(pollOwnedServeHealth(async () => {
    stop.abort(new Error("generation stopped"))
    return true
  }, stop.signal, hint.signal)).rejects.toThrow("generation stopped")
})

test("an already cancelled health attempt never contacts the listener", async () => {
  const probe = await fixture()
  try {
    expect(await probe.check(AbortSignal.abort())).toBe(false)
    expect(probe.state.requests).toBe(0)
  } finally {
    probe.server.stop(true)
  }
})
