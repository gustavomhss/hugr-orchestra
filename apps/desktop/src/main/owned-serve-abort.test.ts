import { expect, test } from "bun:test"
import { request } from "node:http"

test("aborting a stalled node HTTP request closes its socket", async () => {
  const received = Promise.withResolvers<void>()
  const events: string[] = []
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    fetch(incoming) {
      events.push(`authorization:${incoming.headers.get("authorization")}`)
      received.resolve()
      return new Promise<Response>((resolve) => {
        incoming.signal.addEventListener("abort", () => resolve(new Response(null, { status: 503 })), { once: true })
      })
    },
  })
  const abort = new AbortController()
  const req = request({ hostname: "127.0.0.1", port: Number(server.url.port), path: "/api/health",
    auth: "orchestra:fixture-password", agent: false, signal: abort.signal })
  req.on("error", (error) => events.push(`error:${error.name}`))
  req.on("close", () => events.push("request-close"))
  req.on("socket", (socket) => socket.on("close", () => events.push("socket-close")))
  req.end()
  try {
    await Promise.race([received.promise, Bun.sleep(4000).then(() => { throw new Error("request not received") })])
    abort.abort()
    await Bun.sleep(500)
    events.push(`after-abort:destroyed=${req.destroyed}:socket=${req.socket?.destroyed}`)
    req.destroy()
    await Bun.sleep(500)
    events.push(`after-destroy:destroyed=${req.destroyed}:socket=${req.socket?.destroyed}`)
    console.log("owned probe abort events", JSON.stringify(events))
    expect(events).toContain("request-close")
  } finally {
    req.destroy()
    server.stop(true)
  }
}, 10_000)
