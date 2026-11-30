import { expect, test } from "bun:test"
import { DateTime } from "effect"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionMessage } from "@orchestra/core/session/message"
import { TaskTool } from "@orchestra/core/tool/task"
import { MaestroReviewTools } from "../src/v2/tools/review"

const time = DateTime.makeUnsafe(1)
const prompt = SessionMessage.User.make({
  id: SessionMessage.ID.make("msg_review_entry"),
  type: "user",
  text: "Stage: entry. Return the entry record only; do not hunt.",
  time: { created: time },
})
const eligible = "```review-entry\n" + JSON.stringify({
  status: "eligible",
  context: { intent: "nothing found", acceptance: "nothing found", invariants: "nothing found", assumptions: "nothing found" },
  overlays: { confirmed: [], declined: [], added: [] },
  raise: null,
  slices: [],
}) + "\n```"
const blocked = "```review-entry\n" + JSON.stringify({
  status: "blocked",
  blocker: { kind: "missing-input", reason: "The acceptance criterion is missing." },
}) + "\n```"

function reply(id: string, text: string, fields: Partial<SessionMessage.Assistant> = {}) {
  return SessionMessage.Assistant.make({
    id: SessionMessage.ID.make(id),
    type: "assistant",
    agent: "lucy",
    model: { id: ModelV2.ID.make("fixture"), providerID: ProviderV2.ID.make("fixture") },
    content: [{ type: "text", id: id + "_text", text }],
    time: { created: time, completed: time },
    finish: "stop",
    ...fields,
  })
}

test("entry retry preserves its first terminal result when a forced drain appended an invalid reply", () => {
  const original = reply("msg_original_entry", eligible)
  const extra = reply("msg_forced_entry", "```review-context\n{}\n```")
  const messages = [prompt, original, extra]

  // This was the adapter's selection after its unconditional force-resume.
  expect(TaskTool.completedReply(messages, prompt.id)?.id).toBe(extra.id)
  expect(MaestroReviewTools.completedEntryReply(messages, prompt.id)).toEqual({
    status: "completed", messageID: original.id, text: eligible,
  })
})

test("the first terminal entry is selected before validation, never replaced by a later valid result", () => {
  const invalid = reply("msg_invalid_entry", "```review-context\n{}\n```")
  const later = reply("msg_later_eligible", eligible)
  expect(MaestroReviewTools.completedEntryReply([prompt, invalid, later], prompt.id)).toEqual({
    status: "invalid", messageID: invalid.id,
  })
})

test("a valid blocked entry stays blocked when a later reply says eligible", () => {
  const first = reply("msg_blocked_entry", blocked)
  expect(MaestroReviewTools.completedEntryReply([prompt, first, reply("msg_later_entry", eligible)], prompt.id)).toEqual({
    status: "completed", messageID: first.id, text: blocked,
  })
})

test("entry selection stops at the next user prompt and cannot adopt a finish reply", () => {
  const finish = SessionMessage.User.make({
    ...prompt, id: SessionMessage.ID.make("msg_review_finish"), text: "Stage: finish.",
  })
  const messages = [
    prompt,
    reply("msg_entry_tools", "Reading the acceptance criterion.", { finish: "tool-calls" }),
    finish,
    reply("msg_finish_reply", eligible),
  ]
  expect(MaestroReviewTools.completedEntryReply(messages, prompt.id)).toBeUndefined()
})

test("a later user prompt does not replace an already completed entry", () => {
  const first = reply("msg_entry_before_finish", eligible)
  const finish = SessionMessage.User.make({
    ...prompt, id: SessionMessage.ID.make("msg_later_finish"), text: "Stage: finish.",
  })
  expect(MaestroReviewTools.completedEntryReply([
    prompt, first, finish, reply("msg_blocked_finish", "No receipt."),
  ], prompt.id)).toEqual({ status: "completed", messageID: first.id, text: eligible })
})

test("a missing or unpromoted entry prompt still needs a real resume", () => {
  expect(MaestroReviewTools.completedEntryReply([], prompt.id)).toBeUndefined()
  expect(MaestroReviewTools.completedEntryReply([reply("msg_other_reply", eligible)], prompt.id)).toBeUndefined()
  expect(MaestroReviewTools.completedEntryReply([prompt], prompt.id)).toBeUndefined()
})

test.each([
  ["in-flight", { time: { created: time } }],
  ["tool-calls", { finish: "tool-calls" }],
  ["interrupted", { finish: undefined, error: { type: "unknown", message: "Provider turn interrupted" } }],
  ["unknown", { finish: "unknown" }],
] satisfies ReadonlyArray<readonly [string, Partial<SessionMessage.Assistant>]>)
("an %s entry without a terminal result still needs a real resume", (_, fields) => {
  expect(MaestroReviewTools.completedEntryReply([
    prompt, reply("msg_unfinished_entry", eligible, fields),
  ], prompt.id)).toBeUndefined()
})

test("an interrupted attempt followed by the first terminal entry uses that completed entry", () => {
  const interrupted = reply("msg_interrupted_entry", "", {
    finish: undefined, error: { type: "unknown", message: "Provider turn interrupted" },
  })
  const completed = reply("msg_resumed_entry", eligible)
  expect(MaestroReviewTools.completedEntryReply([prompt, interrupted, completed], prompt.id)).toEqual({
    status: "completed", messageID: completed.id, text: eligible,
  })
})

test.each([
  ["missing block", "Entry is eligible."],
  ["invalid schema", "```review-entry\n{}\n```"],
  ["multiple blocks", eligible + "\n" + eligible],
])
("a terminal entry with %s is refused instead of asking the provider for a different result", (_, text) => {
  const first = reply("msg_bad_entry", text)
  expect(MaestroReviewTools.completedEntryReply([prompt, first], prompt.id)).toEqual({
    status: "invalid", messageID: first.id,
  })
})

