import { expect, test } from "bun:test"
import { ClientError, Orchestra } from "@orchestra/client"
import { runTurn } from "./turn"
import { turnFetch } from "./turn-transport"

const sessionID = "ses_transport"
const prompt = { id: "msg_turn" }
const event = {
  id: "evt_turn",
  type: "session.next.prompted",
  data: { timestamp: 1, sessionID, messageID: prompt.id, prompt: { text: "test" } },
  durable: { aggregateID: sessionID, seq: 1, version: 1 },
}

// Use the generated client and real sockets. CI shortens Bun's idle timer only
// for this test process. The native attempt always uses the normal environment.
test.skipIf(process.env.BUN_CONFIG_HTTP_IDLE_TIMEOUT !== "2")(
  "a silent turn survives the Bun idle cutoff without submitting twice",
  async () => {
    const counts = { submit: 0, wait: 0, events: 0, delivered: 0 }
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      idleTimeout: 0,
      async fetch(req) {
        const path = new URL(req.url).pathname
        if (path.endsWith("/history")) return Response.json({ data: counts.submit ? [event] : [], hasMore: false })
        if (path === "/api/permission/request") return Response.json({ location: {}, data: [] })
        if (path.endsWith("/event")) {
          counts.events++
          await Bun.sleep(9000)
          return new Response("", { headers: { "content-type": "text/event-stream" } })
        }
        if (path.endsWith("/wait")) {
          if (path.includes(sessionID)) counts.wait++
          await Bun.sleep(10000)
          return new Response(null, { status: 204 })
        }
        return new Response("unexpected", { status: 400 })
      },
    })
    try {
      const baseUrl = server.url.toString()
      const client = Orchestra.make({ baseUrl, fetch: turnFetch })
      const original = Orchestra.make({ baseUrl })
      const signal = AbortSignal.timeout(18000)
      const control = original.sessions.wait({ sessionID: "ses_original" }, { signal }).catch((error) => error)
      const unowned = client.sessions.wait({ sessionID: "ses_unowned" }).catch((error) => error)
      const turn = runTurn(client, {
        sessionID, signal,
        submit: async () => { counts.submit++; return prompt },
        onEvent: () => { counts.delivered++ },
        onPermission: async () => "reject",
      })
      expect(await turn).toBe(true)
      expect(await control).toMatchObject({ reason: "Transport", cause: { name: "TimeoutError", code: 23 } })
      expect(await unowned).toMatchObject({ reason: "Transport" })
      expect(counts).toEqual({ submit: 1, wait: 1, events: 1, delivered: 1 })
    } finally {
      server.stop(true)
    }
  },
  25000,
)

test("a caller can still cancel a silent session wait", async () => {
  const controller = new AbortController()
  const seen = Promise.withResolvers<void>()
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch() {
      seen.resolve()
      await Bun.sleep(1500)
      return new Response(null, { status: 204 })
    },
  })
  try {
    const client = Orchestra.make({ baseUrl: server.url.toString(), fetch: turnFetch })
    const wait = client.sessions.wait({ sessionID }, { signal: controller.signal })
    await seen.promise
    controller.abort()
    await expect(wait).rejects.toThrow()
  } finally {
    server.stop(true)
  }
})

test.each(["wait", "event"] as const)("reports the failing %s channel without leaking its error body", async (stage) => {
  const client = Orchestra.make({
    baseUrl: "http://127.0.0.1",
    fetch: Object.assign(async (request: string | Request | URL) => {
      const path = new URL(String(request)).pathname
      if (path.endsWith("/" + stage)) throw Object.assign(new Error("private detail"), { code: "ECONNRESET" })
      if (path.endsWith("/history")) return Response.json({ data: [], hasMore: false })
      if (path.endsWith("/event")) return new Response("", { headers: { "content-type": "text/event-stream" } })
      if (path.endsWith("/wait")) return new Response(null, { status: 204 })
      return Response.json({ location: {}, data: [] })
    }, { preconnect: fetch.preconnect }),
  })
  const failure = await runTurn(client, {
    sessionID,
    submit: async () => prompt,
    onEvent: () => {},
    onPermission: async () => "reject",
  }).catch((error) => error)
  expect(failure.message).toBe("Transport during session " + (stage === "wait" ? "wait" : "events") + " (ECONNRESET)")
  expect(failure.cause.cause.message).toBe("private detail")
})

test("a Bun timeout retains the channel and numeric cause without exposing request details", async () => {
  const client = Orchestra.make({
    baseUrl: "http://127.0.0.1",
    fetch: Object.assign(async (request: string | Request | URL) => {
      const path = new URL(String(request)).pathname
      if (path.endsWith("/history")) return Response.json({ data: [], hasMore: false })
      if (path.endsWith("/event")) return new Response("", { headers: { "content-type": "text/event-stream" } })
      return Response.json({ location: {}, data: [] })
    }, { preconnect: fetch.preconnect }),
  })
  const cause = new DOMException("private detail", "TimeoutError")
  const failure = await runTurn(client, {
    sessionID,
    submit: async () => { throw new ClientError("Transport", { cause }) },
    onEvent: () => {},
    onPermission: async () => "reject",
  }).catch((error) => error)
  expect(failure.message).toBe("Transport during turn submission (TimeoutError)")
  expect(failure.cause.cause).toBe(cause)
})
