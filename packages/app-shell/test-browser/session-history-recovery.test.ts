import { expect, test } from "bun:test"
import { createEffect, createRoot } from "solid-js"
import { createServerSession } from "../src/context/server-session"
import { resyncAfterReconnect } from "../src/context/server-resync"
import { createHistoryRecovery, type HistoryRecoveryState } from "../src/context/session-history-recovery"
import { messageClient, page, v2User, v2Assistant } from "../src/context/server-session-test.fixture"

test("history converges after exhausted initial HTTP retries without navigation or another SSE reconnect", async () => {
  const seen: Array<string | undefined> = []
  const client = messageClient()
  let available = false
  let reads = 0
  const failed = Promise.withResolvers<void>()
  const recovered = Promise.withResolvers<void>()
  const [store, dispose] = createRoot((dispose) => {
    const store = createServerSession(client.sessionApi, {
      ...client.messageApi,
      list: async () => {
        reads++
        if (reads > 1 && !available) throw new Error("fixture history unavailable")
        return page([v2User("user"), v2Assistant("reply", 2, available ? "finished during gap" : "old")])
      },
    }, { todo: async () => [], retry: async (read) => read(), historyRecovery: { delays: [2, 3], backgroundDelay: 5 } })
    createEffect(() => {
      const state = store.resyncState("ses_child")?.status
      seen.push(state)
      if (state === "failed") failed.resolve()
      if (available && state === undefined) recovered.resolve()
    })
    return [store, dispose] as const
  })
  try {
    store.pin("ses_child")
    await store.sync("ses_child")
    await resyncAfterReconnect(store, {})
    await failed.promise
    expect(store.fresh("ses_child", 60_000)).toBe(false)
    expect(store.resyncState("ses_child")?.attempts).toBeGreaterThanOrEqual(3)
    available = true
    await recovered.promise
    expect(seen).toContain("recovering")
    expect(seen).toContain("failed")
    expect(store.resyncState("ses_child")).toBeUndefined()
    expect(store.data.session_message.ses_child?.at(-1)).toMatchObject({ content: [{ text: "finished during gap" }] })
  } finally { dispose() }
}, 5_000)

test("recovery is bounded and a deleted generation cannot clear a replacement's dirty state", async () => {
  const owners = new Map(["a", "b", "c"].map((id) => [id, {}]))
  const states = new Map<string, HistoryRecoveryState | undefined>()
  const requests: Array<{ id: string; gate: PromiseWithResolvers<void> }> = []
  const queue = createHistoryRecovery({
    owner: (id) => owners.get(id), changed: (id, state) => states.set(id, state),
    read: (id) => { const gate = Promise.withResolvers<void>(); requests.push({ id, gate }); return gate.promise },
  })
  try {
    const first = queue.mark(["a", "b", "c"])
    expect(requests.map((request) => request.id)).toEqual(["a", "b"])
    owners.set("a", {})
    const replacement = queue.mark(["a"])
    const generation = states.get("a")!.generation
    requests[0]!.gate.resolve()
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
    expect(states.get("a")?.generation).toBe(generation)
    expect(requests.filter((request) => request.id === "a")).toHaveLength(2)
    requests[1]!.gate.resolve()
    requests[2]!.gate.resolve()
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
    requests[3]!.gate.resolve()
    await Promise.all([first, replacement])
    expect([...states.values()].every((state) => state === undefined)).toBe(true)
    await queue.mark([])
  } finally { queue.dispose(); requests.forEach((request) => request.gate.resolve()) }
})
