import { expect, test } from "bun:test"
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
  expect(HostedDelivery.select(turn, late).pending.map((message) => message.id)).toEqual(["msg_first", "msg_gap"])
  const partial = selection.acknowledge(late, ["msg_first"])
  expect(partial).toMatchObject({ delivery: { through: 0, exceptions: ["msg_last"] } })
  expect(selection.acknowledge(partial, ["msg_gap"])).toEqual({ ...initial, delivery: { version: 1, through: 20, exceptions: [] } })
})

test("legacy embeddings retain delivered IDs without fabricating aggregate sequences", () => {
  const turn = { history: history(["msg_first", "msg_second"]).history }
  const stored = { nativeConversation: "old", delivered: ["msg_first"] }
  const selected = HostedDelivery.select(turn, stored)
  expect(selected.pending.map((message) => message.id)).toEqual(["msg_second"])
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
