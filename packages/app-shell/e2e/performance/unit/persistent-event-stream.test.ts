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
    expect(stream.snapshot().connections).toBe(0)
    const response = await fetch(`${stream.origin}/api/event`, { signal: abort.signal })
    expect(response.status).toBe(200)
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
