import { expect, test } from "bun:test"
import { HostedDelivery, type ExecutionHost } from "@orchestra/core/session/runner"
import { ClaudeCodeDelivery } from "../src/v2/delivery"
import { user } from "./v2-host.fixture"

function history(values: ReadonlyArray<{ seq: number; id: string; type?: "system" | "synthetic" }>) {
  const entries = values.map((value) => ({
    seq: value.seq,
    message: { ...user(value.id, value.id), ...(value.type ? { type: value.type } : {}) } as unknown as ExecutionHost.Turn["history"][number],
  }))
  return { history: entries.map((entry) => entry.message), historyEntries: entries }
}

test("legacy delivered IDs migrate to a bounded contiguous sequence cursor", () => {
  const turn = history(Array.from({ length: 10_000 }, (_, index) => ({ seq: index, id: `msg_${index}` })))
  const stored = { sessionId: "existing", checklist: ["keep"], delivered: [...turn.history.map((message) => String(message.id)), "pruned-old-input"] }
  const selected = ClaudeCodeDelivery.select(turn, stored)
  expect(selected.pending).toEqual([])
  const settled = selected.acknowledge(stored, [])
  expect(settled).toEqual({ sessionId: "existing", checklist: ["keep"], delivery: { version: 1, through: 9_999, exceptions: [] } })
  expect(ClaudeCodeDelivery.select(history([...turn.historyEntries.map((entry) => ({ seq: entry.seq, id: entry.message.id })),
    { seq: 10_001, id: "msg_new" }]), settled).pending.map((message) => String(message.id))).toEqual(["msg_new"])
})

test("out-of-order consumed steers remain acknowledged until the earlier gap closes", () => {
  const turn = history([{ seq: 1, id: "msg_first" }, { seq: 2, id: "msg_gap" }, { seq: 3, id: "msg_steer" }])
  const selected = ClaudeCodeDelivery.select(turn, undefined)
  const outOfOrder = selected.acknowledge(undefined, ["msg_steer"])
  expect(outOfOrder).toMatchObject({ delivery: { through: -1, exceptions: ["msg_steer"] } })
  expect(ClaudeCodeDelivery.select(turn, outOfOrder).pending.map((message) => String(message.id))).toEqual(["msg_first", "msg_gap"])
  const partial = selected.acknowledge(outOfOrder, ["msg_first"])
  expect(partial).toMatchObject({ delivery: { through: 1, exceptions: ["msg_steer"] } })
  expect(selected.acknowledge(partial, ["msg_gap"])).toMatchObject({ delivery: { through: 3, exceptions: [] } })
})

test("an unsent system update fences the cursor while delivered user input remains deduplicated", () => {
  const turn = history([{ seq: 1, id: "msg_first" }, { seq: 2, id: "msg_system", type: "system" }, { seq: 3, id: "msg_next" }])
  const selected = ClaudeCodeDelivery.select(turn, undefined)
  const stored = selected.acknowledge(undefined, ["msg_first", "msg_next"])
  const next = ClaudeCodeDelivery.select(turn, stored)
  expect(next.pending).toEqual([])
  expect(next.unsent.map((message) => String(message.id))).toEqual(["msg_system"])
  expect(next.acknowledge(stored, ["msg_system"])).toMatchObject({ delivery: { through: 3, exceptions: [] } })
})

test("compaction and history pruning cannot replay a prefix whose anchor ID disappeared", () => {
  const turn = history([{ seq: 20, id: "msg_old_system", type: "system" }, { seq: 450, id: "msg_old_user" }, { seq: 700, id: "msg_summary", type: "synthetic" }, { seq: 710, id: "msg_new" }])
  const stored = { delivery: { version: 1, through: 500, exceptions: ["msg_summary"] } }
  const selected = ClaudeCodeDelivery.select(turn, stored)
  expect(selected.pending.map((message) => String(message.id))).toEqual(["msg_new"])
  expect(selected.updates.map((message) => String(message.id))).toEqual(["msg_old_system"])
  expect(selected.unsent).toEqual([])
  expect(selected.acknowledge(stored, ["msg_new"])).toMatchObject({ delivery: { through: 710, exceptions: [] } })
})

test("concurrent acknowledgements merge the state supplied to the serialized update", () => {
  const turn = history([{ seq: 1, id: "msg_a" }, { seq: 2, id: "msg_b" }])
  const selected = ClaudeCodeDelivery.select(turn, undefined)
  const first = selected.acknowledge(undefined, ["msg_b", "archive_not_in_initial_history"])
  const second = selected.acknowledge({ ...first, checklist: ["retained"] }, ["msg_a"])
  expect(second).toEqual({ checklist: ["retained"], delivery: { version: 1, through: 2, exceptions: ["archive_not_in_initial_history"] } })
})

test("an invalid persisted cursor fails closed rather than replaying an uncertain prefix", () => {
  expect(() => ClaudeCodeDelivery.select(history([{ seq: 1, id: "msg_a" }]), {
    delivery: { version: 1, through: "corrupt", exceptions: [] },
  })).toThrow("refusing to replay")
})


test("the compatibility entrypoint uses the same durable cursor as the shared helper", () => {
  const turn = history([{ seq: 2, id: "msg_one" }, { seq: 5, id: "msg_two" }])
  const stored = { sessionId: "legacy", delivered: ["msg_one"], unrelated: { retained: true } }
  const shared = HostedDelivery.select(turn, stored)
  const legacy = ClaudeCodeDelivery.select(turn, stored)
  expect(legacy.pending).toEqual(shared.pending)
  expect(legacy.unsent).toEqual(shared.unsent)
  expect(legacy.updates).toEqual(shared.updates)
  expect(legacy.acknowledge(stored, ["msg_two"])).toEqual(shared.acknowledge(stored, ["msg_two"]))
  expect(() => ClaudeCodeDelivery.select(turn, { delivery: { version: 2 } })).toThrow("Claude Code delivery cursor is invalid")
})
