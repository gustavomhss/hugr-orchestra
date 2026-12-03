/** @jsxImportSource @opentui/solid */
import { expect, test } from "bun:test"
import { tmpdir } from "../../../fixture/fixture"
import { createFetch, directory, json } from "../../../fixture/tui-sdk"
import { mount, wait } from "./sync-fixture"

const request = { id: "per_auto_recovery", sessionID: "ses_auto_recovery", action: "read", resources: ["a.ts"] }

async function fixture(input: {
  path: string
  source?: "hydration" | "event"
  reply: (attempt: number) => Response | Promise<Response>
}) {
  const state = { reads: 0, streams: 0, pending: true, replies: [] as unknown[] }
  const stream = Promise.withResolvers<ReadableStreamDefaultController<Uint8Array>>()
  const routes = createFetch((url) => {
    if (url.pathname === "/api/question/request") return json({ data: [] })
    if (url.pathname === "/api/mcp/resource") return json({ location: { directory }, data: { resources: [] } })
  })
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(http) {
      const url = new URL(http.url)
      if (url.pathname === "/api/event") {
        state.streams++
        return new Response(new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({
              id: "evt_auto_connected", type: "server.connected", data: {},
            })}\n\n`))
            stream.resolve(controller)
          },
        }), { headers: { "content-type": "text/event-stream" } })
      }
      if (url.pathname === "/api/permission/request") {
        state.reads++
        // A stale list after the ACK must not redeliver the accepted decision.
        return json({ data: input.source === "event" ? [] : [request] })
      }
      if (url.pathname === `/api/session/${request.sessionID}/permission/${request.id}/reply`) {
        state.replies.push(await http.json())
        const response = await input.reply(state.replies.length)
        if (response.ok) state.pending = false
        return response
      }
      return routes.fetch(http)
    },
  })
  const mounted = await mount(undefined, input.path, { auto: true }, { url: server.url.origin }).catch((error) => {
    server.stop(true)
    throw error
  })
  const controller = await stream.promise
  const emit = (type: "permission.v2.asked" | "permission.v2.replied") => controller.enqueue(
    new TextEncoder().encode(`data: ${JSON.stringify({
      id: `evt_auto_${type}`, type, location: { directory },
      data: type === "permission.v2.asked"
        ? { ...request, timestamp: 1 }
        : { sessionID: request.sessionID, requestID: request.id, reply: "once", timestamp: 2 },
    })}\n\n`),
  )
  if (input.source === "event") emit("permission.v2.asked")
  return { state, mounted, emit, server }
}

test.each(["hydration", "event"] as const)(
  "auto mode retries one failed %s permission without a new event or hydration",
  async (source) => {
    await using tmp = await tmpdir()
    await Bun.write(`${tmp.path}/kv.json`, "{}")
    const control = await fixture({
      path: tmp.path, source,
      reply: (attempt) => new Response(null, { status: attempt === 1 ? 503 : 204 }),
    })
    try {
      await wait(() => control.state.replies.length === 1)
      expect(control.state.pending).toBe(true)
      const reads = control.state.reads
      await wait(() => control.state.replies.length === 2)
      await wait(() => !control.state.pending)
      expect(control.state.reads).toBe(reads)
      expect(control.state.replies).toEqual([{ reply: "once" }, { reply: "once" }])
      expect(control.mounted.mounts.count).toBe(1)
      expect(control.state.streams).toBe(1)
      expect(control.mounted.sync.data.permission[request.sessionID] ?? []).toEqual([])
      await control.mounted.sync.bootstrap({ fatal: false })
      await Bun.sleep(600)
      expect(control.state.replies).toHaveLength(2)
    } finally {
      control.mounted.app.renderer.destroy()
      control.server.stop(true)
    }
  },
  10_000,
)

test("auto mode treats a lost reply ACK followed by PermissionNotFound as settled", async () => {
  await using tmp = await tmpdir()
  await Bun.write(`${tmp.path}/kv.json`, "{}")
  const control = await fixture({
    path: tmp.path,
    reply: (attempt) => attempt === 1 ? new Response(null, { status: 503 }) : json({
      _tag: "PermissionNotFoundError", requestID: request.id, message: "already settled",
    }, { status: 404 }),
  })
  try {
    await wait(() => control.state.replies.length === 2)
    await control.mounted.sync.bootstrap({ fatal: false })
    await Bun.sleep(600)
    expect(control.state.replies).toEqual([{ reply: "once" }, { reply: "once" }])
    expect(control.mounted.sync.data.permission[request.sessionID] ?? []).toEqual([])
  } finally {
    control.mounted.app.renderer.destroy()
    control.server.stop(true)
  }
}, 10_000)

test("auto mode stops retrying when SessionLocation reports the reply target no longer exists", async () => {
  await using tmp = await tmpdir()
  await Bun.write(`${tmp.path}/kv.json`, "{}")
  const control = await fixture({
    path: tmp.path,
    // SessionLocationMiddleware runs before the permission handler. A deleted Session has this distinct 404.
    reply: (attempt) => attempt === 1 ? new Response(null, { status: 503 }) : json({
      _tag: "SessionNotFoundError", sessionID: request.sessionID, message: `Session not found: ${request.sessionID}`,
    }, { status: 404 }),
  })
  try {
    await wait(() => control.state.replies.length === 2)
    // No settlement event was delivered. Even a stale hydration must not revive the retired decision.
    await control.mounted.sync.bootstrap({ fatal: false })
    await Bun.sleep(650)
    expect(control.state.streams).toBe(1)
    expect(control.mounted.mounts.count).toBe(1)
    expect(control.state.replies).toEqual([{ reply: "once" }, { reply: "once" }])
    expect(control.mounted.sync.data.permission[request.sessionID] ?? []).toEqual([])
  } finally {
    control.mounted.app.renderer.destroy()
    control.server.stop(true)
  }
}, 10_000)

test.each(["dispose", "settlement"] as const)("auto mode cancels retry after %s", async (end) => {
  await using tmp = await tmpdir()
  await Bun.write(`${tmp.path}/kv.json`, "{}")
  const response = Promise.withResolvers<Response>()
  const control = await fixture({ path: tmp.path, reply: () => response.promise })
  try {
    await wait(() => control.state.replies.length === 1)
    if (end === "dispose") control.mounted.app.renderer.destroy()
    if (end === "settlement") {
      control.emit("permission.v2.replied")
      await wait(() => control.mounted.received.some((event) => event.payload.type === "permission.v2.replied"))
    }
    response.resolve(new Response(null, { status: 503 }))
    await Bun.sleep(650)
    expect(control.state.replies).toEqual([{ reply: "once" }])
  } finally {
    response.resolve(new Response(null, { status: 503 }))
    if (end !== "dispose") control.mounted.app.renderer.destroy()
    control.server.stop(true)
  }
}, 10_000)

test.each(["dispose", "settlement"] as const)("auto mode cancels scheduled retry on %s", async (end) => {
  await using tmp = await tmpdir()
  await Bun.write(`${tmp.path}/kv.json`, "{}")
  const control = await fixture({ path: tmp.path, reply: () => new Response(null, { status: 503 }) })
  try {
    await wait(() => control.state.replies.length === 1)
    await Bun.sleep(50)
    if (end === "dispose") control.mounted.app.renderer.destroy()
    if (end === "settlement") {
      control.emit("permission.v2.replied")
      await wait(() => control.mounted.received.some((event) => event.payload.type === "permission.v2.replied"))
    }
    await Bun.sleep(650)
    expect(control.state.replies).toEqual([{ reply: "once" }])
  } finally {
    if (end !== "dispose") control.mounted.app.renderer.destroy()
    control.server.stop(true)
  }
}, 10_000)
