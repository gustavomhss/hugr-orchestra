import { createServer, type ServerResponse } from "node:http"
import type { Socket } from "node:net"

const paths = new Set(["/api/event", "/global/event", "/event"])

type EventPayload = { id: string; type: string; data: unknown; location?: { directory: string } }

/** A real HTTP response stays open; route.fulfill sends EOF and makes the SDK reconnect every 250 ms. */
export async function createPersistentEventStream<Payload extends EventPayload = EventPayload>(options: {
  eventBatch?: number
  batchIntervalMs?: number
  onDeliver?: (events: Payload[]) => void
} = {}) {
  const batchIntervalMs = options.batchIntervalMs ?? 16
  let eventBatch = options.eventBatch ?? 1
  if (!Number.isInteger(eventBatch) || eventBatch < 1) throw new Error("SSE eventBatch must be a positive integer")
  if (!Number.isFinite(batchIntervalMs) || batchIntervalMs <= 0)
    throw new Error("SSE batchIntervalMs must be positive")
  const pending: Payload[] = []
  let delivery: ReturnType<typeof setInterval> | undefined
  const responses = new Set<ServerResponse>()
  const sockets = new Set<Socket>()
  const heartbeats = new Set<ReturnType<typeof setInterval>>()
  const state = { connections: 0, peak: 0, closed: false }
  const heartbeat = () => responses.forEach((response) => response.write(": heartbeat\n\n"))
  const stopDelivery = () => {
    if (delivery !== undefined) clearInterval(delivery)
    delivery = undefined
  }
  const flush = () => {
    if (state.closed || !responses.size || [...responses].some((response) => response.writableNeedDrain)) return
    const batch = pending.splice(0, eventBatch)
    if (batch.length) {
      // Keep fixture HTTP snapshots coherent with the events actually sent, never with queued future deltas.
      options.onDeliver?.(batch)
      const body = batch.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("")
      responses.forEach((response) => response.write(body))
    }
    if (!pending.length) stopDelivery()
  }
  // Playwright projects use different loopback preview ports. This synthetic stream never needs cookies.
  const preview = process.env.PLAYWRIGHT_BASE_URL && new URL(process.env.PLAYWRIGHT_BASE_URL).origin
  const server = createServer((request, response) => {
    const origin = request.headers.origin
    if (origin !== undefined) {
      if (origin !== preview && !/^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/.test(origin)) {
        response.writeHead(403).end()
        return
      }
      response.setHeader("access-control-allow-origin", origin)
    }
    response.setHeader("access-control-allow-methods", "GET, OPTIONS")
    response.setHeader("access-control-allow-headers", request.headers["access-control-request-headers"] ?? "*")
    response.setHeader("vary", "origin")
    if (request.method === "OPTIONS") {
      response.writeHead(204).end()
      return
    }
    const path = new URL(request.url ?? "/", "http://localhost").pathname
    if (state.closed || request.method !== "GET" || !paths.has(path)) {
      response.writeHead(404).end()
      return
    }
    state.connections++
    responses.add(response)
    state.peak = Math.max(state.peak, responses.size)
    response.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    })
    response.flushHeaders()
    const event = { id: `evt_benchmark_connected_${state.connections}`, type: "server.connected", data: {} }
    response.write(path === "/api/event" ? `data: ${JSON.stringify(event)}\n\n`
      : path === "/global/event" ? `data: ${JSON.stringify({ payload: { id: event.id, type: event.type, properties: {} } })}\n\n`
        : ": connected\n\n")
    // Protocol traffic matches the real server's 15-second heartbeat; tests never synchronize on this timer.
    const timer = setInterval(() => response.write(": heartbeat\n\n"), 15_000)
    heartbeats.add(timer)
    response.once("close", () => {
      clearInterval(timer)
      heartbeats.delete(timer)
      responses.delete(response)
    })
  })
  server.on("connection", (socket) => {
    sockets.add(socket)
    socket.once("close", () => sockets.delete(socket))
  })
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject)
      resolve()
    })
  })
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Benchmark SSE listener has no TCP address")
  let closing: Promise<void> | undefined
  return {
    origin: `http://127.0.0.1:${address.port}`,
    heartbeat,
    batchIntervalMs,
    enqueue(payload: Payload | Payload[]) {
      if (state.closed) throw new Error("Cannot enqueue events on a closed benchmark SSE stream")
      pending.push(...(Array.isArray(payload) ? payload : [payload]))
      // This timer models the producer workload, not UI readiness; assertions observe rendered outcomes.
      if (pending.length && delivery === undefined) delivery = setInterval(flush, batchIntervalMs)
    },
    pendingCount: () => pending.length,
    releaseAll() {
      eventBatch = Math.max(eventBatch, pending.length)
      flush()
    },
    snapshot: () => ({
      ...state,
      active: responses.size,
      sockets: sockets.size,
      heartbeats: heartbeats.size,
      listening: server.listening,
      pending: pending.length,
      delivering: delivery !== undefined,
    }),
    assertSingleConnection() {
      if (state.connections !== 1 || state.peak !== 1)
        throw new Error(`A timeline benchmark page must keep one SSE connection: ${JSON.stringify(state)}`)
    },
    close() {
      if (closing) return closing
      state.closed = true
      stopDelivery()
      heartbeats.forEach(clearInterval)
      heartbeats.clear()
      closing = new Promise<void>((resolve, reject) => {
        // A response's close event can follow the socket/server events; retain ownership until all settle.
        const closed = [
          ...[...responses].map((response) => new Promise<void>((done) => response.once("close", done))),
          ...[...sockets].map((socket) => new Promise<void>((done) => socket.once("close", done))),
        ]
        server.close((error) => {
          if (error) return reject(error)
          void Promise.all(closed).then(() => resolve(), reject)
        })
        responses.forEach((response) => response.destroy())
        sockets.forEach((socket) => socket.destroy())
      })
      return closing
    },
  }
}
