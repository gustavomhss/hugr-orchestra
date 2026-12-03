import { describe, expect, test } from "bun:test"
import { Orchestra } from "@orchestra/client"
import { runTurn } from "./turn"
import { clientUrl, stubServer } from "./commands/handlers/test-support"

const prompted = {
  id: "evt_ancestry_1",
  type: "session.next.prompted",
  data: { timestamp: 1, sessionID: "ses_root", messageID: "msg_1", prompt: { text: "hello" } },
  durable: { aggregateID: "ses_root", seq: 1, version: 1 },
}
const permission = { id: "per_child", sessionID: "ses_child", action: "bash", resources: ["ls"] }
const unrelated = { id: "per_other", sessionID: "ses_other", action: "bash", resources: ["ls"] }

describe("permission ancestry recovery", () => {
  test.each(["positive", "child failure", "ancestor failure"] as const)(
    "answers the child's permission after %s and retains confirmed unrelated ancestry",
    async (mode) => {
      const controller = new AbortController()
      const state = { submitted: false, polls: 0, transientFailures: 0, decisions: 0, replies: 0, delivered: 0 }
      const lookups: Record<string, number> = {}
      const observed: unknown[] = []
      const server = stubServer(async (http) => {
        const url = new URL(http.url)
        if (url.pathname === "/api/session/ses_root/history")
          return Response.json({ data: state.replies > 0 ? [prompted] : [], hasMore: false })
        if (url.pathname === "/api/session/ses_root/event")
          return new Response("", { headers: { "content-type": "text/event-stream" } })
        if (url.pathname === "/api/session/ses_root/wait") return new Response(null, { status: 204 })
        if (url.pathname === "/api/permission/request") {
          state.polls++
          return Response.json({ location: {}, data: state.submitted && state.replies === 0 ? [unrelated, permission] : [] })
        }
        if (http.method === "GET" && url.pathname.startsWith("/api/session/")) {
          const id = url.pathname.split("/").at(-1)!
          lookups[id] = (lookups[id] ?? 0) + 1
          if (lookups[id] === 1 && ((mode === "child failure" && id === "ses_child") || (mode === "ancestor failure" && id === "ses_middle"))) {
            state.transientFailures++
            return new Response("temporary ancestry lookup failure", { status: 503 })
          }
          return Response.json({ data: {
            id,
            parentID: id === "ses_other" ? undefined : mode === "ancestor failure" && id === "ses_child" ? "ses_middle" : "ses_root",
          } })
        }
        if (http.method === "POST" && url.pathname === "/api/session/ses_child/permission/per_child/reply") {
          state.replies++
          observed.push(await http.json())
          return new Response(null, { status: 204 })
        }
        return new Response(`unexpected test route: ${url.pathname}`, { status: 404 })
      })
      const deadline = setTimeout(() => controller.abort(new Error("permission ancestry recovery deadline")), 3_000)
      try {
        const result = await runTurn(Orchestra.make({ baseUrl: clientUrl(server) }), {
          sessionID: "ses_root",
          signal: controller.signal,
          submit: async () => {
            state.submitted = true
            return { id: "msg_1" }
          },
          onEvent: (event) => {
            if (event.type === "session.next.prompted") state.delivered++
          },
          onPermission: async (request) => {
            expect(request.sessionID).toBe("ses_child")
            state.decisions++
            return "once"
          },
        }).catch((error: unknown) => error)
        expect(state.transientFailures).toBe(mode === "positive" ? 0 : 1)
        if (mode !== "positive") expect(state.polls).toBeGreaterThanOrEqual(2)
        expect(lookups.ses_other).toBe(1)
        expect(lookups.ses_child).toBe(mode === "positive" ? 1 : 2)
        if (mode === "ancestor failure") expect(lookups.ses_middle).toBe(2)
        expect(state.decisions).toBe(1)
        expect(state.replies).toBe(1)
        expect(observed).toEqual([{ reply: "once" }])
        expect(state.delivered).toBe(1)
        expect(result).toBe(true)
      } finally {
        clearTimeout(deadline)
        controller.abort()
        server.stop(true)
      }
    },
    10_000,
  )
})
