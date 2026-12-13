import { expect, test } from "bun:test"
import { createPersistentEventStream } from "../timeline/persistent-event-stream"

test("benchmark SSE keeps a real HTTP body open across heartbeats and closes every owned handle", async () => {
  const stream = await createPersistentEventStream()
  const abort = new AbortController()
  try {
    const preflight = await fetch(`${stream.origin}/api/event`, {
      method: "OPTIONS", headers: { origin: "http://127.0.0.1:3000", "access-control-request-headers": "authorization" },
    })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:3000")
    expect(preflight.headers.has("access-control-allow-credentials")).toBe(false)
    expect(stream.snapshot().connections).toBe(0)
    const response = await fetch(`${stream.origin}/api/event`, { signal: abort.signal })
    expect(response.status).toBe(200)
    expect(response.headers.has("access-control-allow-origin")).toBe(false)
    expect(response.headers.get("content-type")).toBe("text/event-stream")
    if (!response.body) throw new Error("SSE response has no body")
    const reader = response.body.getReader()
    expect(await frame(reader)).toBe('data: {"id":"evt_benchmark_connected_1","type":"server.connected","data":{}}\n\n')
    for (let index = 0; index < 2; index++) {
      const next = frame(reader)
      stream.heartbeat()
      expect(await next).toBe(": heartbeat\n\n")
    }
    expect(stream.snapshot()).toMatchObject({ connections: 1, peak: 1, active: 1, heartbeats: 1, listening: true })
    stream.assertSingleConnection()
  } finally {
    abort.abort()
    await stream.close()
  }
  expect(stream.snapshot()).toMatchObject({ closed: true, active: 0, sockets: 0, heartbeats: 0, listening: false })
  await stream.close()
})

test("benchmark SSE rejects unrelated browser origins before opening a stream", async () => {
  const stream = await createPersistentEventStream()
  try {
    for (const origin of ["null", "https://example.invalid", "http://localhost.example.invalid:3000"]) {
      for (const method of ["OPTIONS", "GET"]) {
        const response = await fetch(stream.origin + "/api/event", { method, headers: { origin } })
        expect(response.status).toBe(403)
        expect(response.headers.has("access-control-allow-origin")).toBe(false)
        expect(response.headers.has("access-control-allow-credentials")).toBe(false)
      }
    }
    expect(stream.snapshot().connections).toBe(0)
  } finally {
    await stream.close()
  }
})

test("benchmark SSE detects duplicate connections instead of silently accepting a reconnect storm", async () => {
  const stream = await createPersistentEventStream()
  const abort = new AbortController()
  try {
    const first = await fetch(`${stream.origin}/api/event`, { signal: abort.signal })
    const second = await fetch(`${stream.origin}/api/event`, { signal: abort.signal })
    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(stream.snapshot()).toMatchObject({ connections: 2, peak: 2, active: 2 })
    expect(() => stream.assertSingleConnection()).toThrow("must keep one SSE connection")
  } finally {
    // Exercise scope-owned shutdown while both clients still have live response bodies.
    try {
      await stream.close()
    } finally {
      abort.abort()
    }
  }
  expect(stream.snapshot()).toMatchObject({ active: 0, sockets: 0, heartbeats: 0, listening: false })
})

test("benchmark SSE delivers queued V2 events in order and retains one connection between batches", async () => {
  const batches: string[][] = []
  const events = Array.from({ length: 5 }, (_, index) => ({
    id: `evt_stream_delta_${index}`,
    type: "session.next.text.delta",
    location: { directory: "/benchmark" },
    data: {
      sessionID: "ses_benchmark",
      assistantMessageID: "msg_benchmark",
      textID: "text_benchmark",
      timestamp: 1700000000000 + index,
      delta: `chunk-${index}`,
    },
  }))
  const stream = await createPersistentEventStream({
    eventBatch: 2,
    onDeliver: (batch) => batches.push(batch.map((event) => event.id)),
  })
  const abort = new AbortController()
  try {
    stream.enqueue(events)
    expect(stream.pendingCount()).toBe(events.length)
    const response = await fetch(`${stream.origin}/api/event`, { signal: abort.signal })
    if (!response.body) throw new Error("SSE response has no body")
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let body = ""
    while (body.split("\n\n").length - 1 < events.length + 1) {
      const next = await reader.read()
      if (next.done) throw new Error("SSE body ended before queued events were delivered")
      body += decoder.decode(next.value, { stream: true })
    }
    expect(body.split("\n\n").filter(Boolean).map((line) => JSON.parse(line.slice("data: ".length)))).toEqual([
      { id: "evt_benchmark_connected_1", type: "server.connected", data: {} },
      ...events,
    ])
    expect(batches).toEqual([
      events.slice(0, 2).map((event) => event.id),
      events.slice(2, 4).map((event) => event.id),
      events.slice(4).map((event) => event.id),
    ])
    expect(stream.pendingCount()).toBe(0)
    expect(stream.snapshot()).toMatchObject({ connections: 1, active: 1, delivering: false })
    const heartbeat = frame(reader)
    stream.heartbeat()
    expect(await heartbeat).toBe(": heartbeat\n\n")
    stream.assertSingleConnection()
  } finally {
    abort.abort()
    await stream.close()
  }
  expect(stream.snapshot()).toMatchObject({ active: 0, sockets: 0, heartbeats: 0, delivering: false, listening: false })
})

test("closing benchmark SSE cancels a queued producer before a connection exists", async () => {
  const delivered: string[] = []
  const stream = await createPersistentEventStream({
    onDeliver: (batch) => delivered.push(...batch.map((event) => event.id)),
  })
  const event = { id: "evt_queued", type: "test.queued", data: {} }
  stream.enqueue(event)
  await stream.close()
  expect(delivered).toEqual([])
  expect(stream.snapshot()).toMatchObject({
    closed: true,
    connections: 0,
    active: 0,
    sockets: 0,
    heartbeats: 0,
    delivering: false,
    listening: false,
    pending: 1,
  })
  expect(() => stream.enqueue(event)).toThrow("closed benchmark SSE stream")
  await stream.close()
})

test("releasing queued events after close starts cannot publish into a cancelled connection", async () => {
  const delivered: string[] = []
  const stream = await createPersistentEventStream({
    onDeliver: (batch) => delivered.push(...batch.map((event) => event.id)),
  })
  const abort = new AbortController()
  try {
    const response = await fetch(`${stream.origin}/api/event`, { signal: abort.signal })
    if (!response.body) throw new Error("SSE response has no body")
    expect(await frame(response.body.getReader())).toBe(
      'data: {"id":"evt_benchmark_connected_1","type":"server.connected","data":{}}\n\n',
    )
    expect(stream.snapshot()).toMatchObject({ connections: 1, active: 1 })
    stream.enqueue({ id: "evt_cancelled", type: "test.cancelled", data: {} })
    expect(stream.pendingCount()).toBe(1)
    const closing = stream.close()
    stream.releaseAll()
    await closing
    expect(delivered).toEqual([])
    expect(stream.pendingCount()).toBe(1)
    expect(stream.snapshot()).toMatchObject({
      closed: true,
      active: 0,
      sockets: 0,
      heartbeats: 0,
      delivering: false,
      listening: false,
    })
    stream.assertSingleConnection()
  } finally {
    abort.abort()
    await stream.close()
  }
})

async function frame(reader: ReadableStreamDefaultReader<Uint8Array>) {
  const decoder = new TextDecoder()
  let output = ""
  while (!output.endsWith("\n\n")) {
    const next = await reader.read()
    if (next.done) throw new Error("SSE body ended before the expected frame")
    output += decoder.decode(next.value, { stream: true })
  }
  return output
}
