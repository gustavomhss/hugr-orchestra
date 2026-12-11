import { expect, test } from "bun:test"
import { Effect } from "effect"
import { SessionMessage } from "@orchestra/core/session/message"
import { HostedDelivery, type ExecutionHost } from "@orchestra/core/session/runner"

function history(ids: readonly string[]) {
  const historyEntries = ids.map((id, seq) => ({
    seq: seq * 10,
    message: {
      id: SessionMessage.ID.make(id),
      type: "user" as const,
      text: id,
      files: [],
      agents: [],
      time: { created: 0 },
    } as unknown as ExecutionHost.Turn["history"][number],
  }))
  return { historyEntries, history: historyEntries.map((entry) => entry.message) }
}

test("shared cursor advances only across acknowledged input and preserves unrelated native metadata", () => {
  const turn = history(["msg_first", "msg_gap", "msg_last"])
  const initial = { nativeConversation: "fixture", vendorData: { marker: "preserve" } }
  const selection = HostedDelivery.select(turn, initial)
  const late = selection.acknowledge(initial, ["msg_last"])
  expect(late).toEqual({ ...initial, delivery: { version: 1, through: -1, exceptions: ["msg_last"] } })
  expect(HostedDelivery.select(turn, late).pending.map((message) => String(message.id))).toEqual(["msg_first", "msg_gap"])
  const partial = selection.acknowledge(late, ["msg_first"])
  expect(partial).toMatchObject({ delivery: { through: 0, exceptions: ["msg_last"] } })
  expect(selection.acknowledge(partial, ["msg_gap"])).toEqual({ ...initial, delivery: { version: 1, through: 20, exceptions: [] } })
})

test("legacy embeddings retain delivered IDs without fabricating aggregate sequences", () => {
  const turn = { history: history(["msg_first", "msg_second"]).history }
  const stored = { nativeConversation: "old", delivered: ["msg_first"] }
  const selected = HostedDelivery.select(turn, stored)
  expect(selected.pending.map((message) => String(message.id))).toEqual(["msg_second"])
  expect(selected.acknowledge(stored, ["msg_second"])).toEqual({ nativeConversation: "old", delivered: ["msg_first", "msg_second"] })
})

test("invalid cursor versions, sequence values and exception lists fail closed", () => {
  const turn = history(["msg_first"])
  for (const delivery of [
    null, { version: 2, through: 0, exceptions: [] }, { version: 1, through: -2, exceptions: [] },
    { version: 1, through: 0.5, exceptions: [] }, { version: 1, through: Number.MAX_SAFE_INTEGER + 1, exceptions: [] },
    { version: 1, through: 0, exceptions: [false] },
  ]) {
    expect(() => HostedDelivery.select(turn, { delivery })).toThrow("refusing to replay")
    expect(() => HostedDelivery.select(turn, {}).acknowledge({ delivery }, ["msg_first"])).toThrow("refusing to replay")
  }
})


function contextFixture(stored: unknown = {}) {
  const entries = history(["msg_first", "msg_update", "msg_last"]).historyEntries.map((entry) =>
    entry.message.id === "msg_update" ? { ...entry, message: { ...entry.message, type: "system" as const, text: "Board changed" } } : entry)
  const state: { value: unknown } = { value: stored }
  const archives: Parameters<ExecutionHost.Turn["memory"]["archive"]>[0][] = []
  const turn = {
    context: ["Baseline", "", "Workflow"],
    history: entries.map((entry) => entry.message),
    historyEntries: entries,
    state: {
      get: Effect.sync(() => state.value),
      update: (fn: (value: unknown) => unknown) => Effect.sync(() => { state.value = fn(state.value) }),
    },
    memory: {
      recall: Effect.succeed("Todos"),
      archive: (input: Parameters<ExecutionHost.Turn["memory"]["archive"]>[0]) => Effect.sync(() => { archives.push(input) }),
    },
  } satisfies Pick<ExecutionHost.Turn, "history" | "historyEntries" | "context" | "state" | "memory">
  return { state, turn, archives }
}

test("taking context reserves its native payload but does not acknowledge delivery", () => {
  const fixture = contextFixture({ nativeConversation: "legacy", custom: true })
  const delivery = HostedDelivery.prepare(fixture.turn, fixture.state.value)
  expect(delivery.pending.map((message) => String(message.id))).toEqual(["msg_first", "msg_last"])
  expect(delivery.takeContext()).toBe("Baseline\n\nWorkflow\n\nBoard changed")
  expect(delivery.takeContext()).toBeUndefined()
  expect(fixture.state.value).toEqual({ nativeConversation: "legacy", custom: true })
  // A new attempt without a saved receipt must offer exactly the same payload.
  expect(HostedDelivery.prepare(fixture.turn, fixture.state.value).takeContext()).toBe("Baseline\n\nWorkflow\n\nBoard changed")
  const settled = delivery.acknowledgeTurn(fixture.state.value)
  // Assert the exact persisted digest without an asymmetric matcher on the state reused below.
  expect(settled.contextHash).toBe("1487b19184e9a53d0d5d3a1bbc8f59de5bb6c97ef21ff57738b2edf896e86351")
  expect(settled).toEqual({ nativeConversation: "legacy", custom: true,
    contextHash: "1487b19184e9a53d0d5d3a1bbc8f59de5bb6c97ef21ff57738b2edf896e86351",
    delivery: { version: 1, through: 20, exceptions: [] } })
  const next = HostedDelivery.prepare(fixture.turn, settled)
  expect(next.pending).toEqual([])
  expect(next.takeContext()).toBeUndefined()
  expect(next.recall("Todos")).toBe("Baseline\n\nWorkflow\n\nBoard changed\n\nTodos")
  expect(HostedDelivery.prepare({ ...fixture.turn, context: ["New baseline"] }, settled).takeContext()).toBe("New baseline")
})

test("a prompt receipt without native context handoff cannot acknowledge the unsent system update", () => {
  const fixture = contextFixture()
  const delivery = HostedDelivery.prepare(fixture.turn, fixture.state.value)
  expect(delivery.recall()).toBe("Baseline\n\nWorkflow\n\nBoard changed")
  const settled = delivery.acknowledgeTurn(fixture.state.value)
  expect(settled).toEqual({ delivery: { version: 1, through: 0, exceptions: ["msg_last"] } })
  const next = HostedDelivery.prepare(fixture.turn, settled)
  expect(next.pending).toEqual([])
  expect(next.takeContext()).toBe("Baseline\n\nWorkflow\n\nBoard changed")
})

test("native archives are acknowledged independently; only confirmed steering IDs enter the turn receipt", async () => {
  const fixture = contextFixture({ nativeConversation: "fixture" })
  const delivery = HostedDelivery.prepare(fixture.turn, fixture.state.value)
  await Effect.runPromise(delivery.archive({ summary: "Earlier context", trigger: "auto", nativeSessionID: "fixture" }))
  expect(fixture.archives).toHaveLength(1)
  const archived = fixture.archives[0]?.messageID
  expect(archived).toBeDefined()
  expect(fixture.state.value).toEqual({ nativeConversation: "fixture", delivery: { version: 1, through: -1, exceptions: [archived] } })
  expect(HostedDelivery.prepare(fixture.turn, fixture.state.value).pending.map((message) => String(message.id))).toEqual(["msg_first", "msg_last"])
  delivery.recordConsumed(["msg_steer_confirmed", "msg_steer_confirmed"])
  delivery.takeContext()
  expect(delivery.acknowledgeTurn(fixture.state.value)).toMatchObject({
    nativeConversation: "fixture",
    delivery: { through: 20, exceptions: [archived, "msg_steer_confirmed"] },
  })
})
