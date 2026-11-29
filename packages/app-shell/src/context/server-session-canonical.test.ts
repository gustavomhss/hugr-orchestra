import { describe, expect, test } from "bun:test"
import type { SessionMessageAssistant } from "../session-types"
import { createNativeEventAdapter } from "./server-event-native"
import { create, deferredPage, messageClient, page, v2User } from "./server-session-test.fixture"

const assistant = (type: "text" | "reasoning", ids: string[]): SessionMessageAssistant => ({
  id: "reply", type: "assistant", agent: "build", model: { id: "model", providerID: "provider" },
  time: { created: 2 }, content: ids.map((id) => ({ id, type, text: id })),
})

for (const type of ["text", "reasoning"] as const) describe(`canonical ${type} identity`, () => {
  const native = (phase: string, id: string, value = "") => ({
    id: `${phase}-${id}-${value}`, type: `session.next.${type}.${phase}`,
    data: { timestamp: 3, sessionID: "ses_child", assistantMessageID: "reply", [`${type}ID`]: id,
      ...(phase === "delta" ? { delta: value } : { text: value }) },
  })

  test("a new connection appends B after snapshot A without changing A", async () => {
    const store = create(messageClient(page([v2User("user"), assistant(type, ["A"])])))
    await store.sync("ses_child")
    const adapt = createNativeEventAdapter()
    for (const event of [native("started", "B"), native("delta", "B", "par"), native("ended", "B", "B")])
      store.applyV2(adapt(event)!)
    expect(store.data.part.reply?.map((part) => ({ id: part.id, text: "text" in part ? part.text : "" }))).toEqual([{ id: "A", text: "A" }, { id: "B", text: "B" }])
  })

  test("ended B updates only B in snapshot A+B and missing started still inserts C", async () => {
    const store = create(messageClient(page([v2User("user"), assistant(type, ["A", "B"])])))
    await store.sync("ses_child")
    const adapt = createNativeEventAdapter()
    store.applyV2(adapt(native("ended", "B", "B-final"))!)
    store.applyV2(adapt(native("ended", "C", "C"))!)
    expect(store.data.part.reply?.map((part) => [part.id, "text" in part ? part.text : ""])).toEqual([
      ["A", "A"], ["B", "B-final"], ["C", "C"],
    ])
  })

  test("a stale HTTP snapshot cannot overwrite a concurrent canonical terminal event", async () => {
    const pending = deferredPage()
    const client = messageClient(page([v2User("user"), assistant(type, ["A", "B"])]), pending.promise)
    const store = create(client)
    await store.sync("ses_child")
    const refresh = store.sync("ses_child", { force: true })
    await client.requested(2)
    store.applyV2(createNativeEventAdapter()(native("ended", "B", "live-final"))!)
    pending.resolve(page([v2User("user"), assistant(type, ["A", "B"])]))
    await refresh
    expect(store.data.part.reply?.map((part) => [part.id, "text" in part ? part.text : ""])).toEqual([
      ["A", "A"], ["B", "live-final"],
    ])
  })
})
