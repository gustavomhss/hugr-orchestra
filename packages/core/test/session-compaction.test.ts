import { expect, test } from "bun:test"
import { SessionCompaction } from "@orchestra/core/session/compaction"

test("compaction prompt preserves detailed work state and relevant files", () => {
  const prompt = SessionCompaction.buildPrompt({ context: ["conversation history"] })

  expect(prompt).toStartWith(
    "Here is the conversation so far:\n\n<conversation>\nconversation history\n</conversation>",
  )
  expect(prompt.indexOf("</conversation>")).toBeLessThan(prompt.indexOf("Create a new anchored summary"))
  expect(prompt).toContain("conversation history in the <conversation> tags above")
  expect(prompt).toContain("## Work State\n### Completed")
  expect(prompt).toContain("### Active")
  expect(prompt).toContain("### Blocked")
  expect(prompt).toContain("## Relevant Files")
})

test("compaction prompt gives update instructions for a prior summary", () => {
  const prompt = SessionCompaction.buildPrompt({
    context: ["new conversation"],
    previousSummary: "existing summary",
  })

  expect(prompt.indexOf("<conversation>")).toBeLessThan(prompt.indexOf("<prior-summary>"))
  expect(prompt.indexOf("</prior-summary>")).toBeLessThan(prompt.indexOf("The <prior-summary> summarizes"))
  expect(prompt).toContain(
    "Carry forward objectives, constraints, user directives, decisions, and parallel workstreams from the <prior-summary>",
  )
  expect(prompt).toContain('Move completed work from "Active" to "Completed".')
  expect(prompt).toContain('Update "Objective" and "Next Move" to reflect the current work state.')
})

test("compaction describes tool media without embedding base64", () => {
  const base64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB"
  const serialized = SessionCompaction.serializeToolContent([
    { type: "text", text: "Image read successfully" },
    {
      type: "file",
      uri: `data:image/png;base64,${base64}`,
      mime: "image/png",
      name: "pixel.png",
    },
  ])

  expect(serialized).toBe("Image read successfully\n[Attached image/png: pixel.png]")
  expect(serialized).not.toContain(base64)
})

test("a carried prompt measure reuses the unchanged prefix and remeasures when the prefix changes or the budget is near", () => {
  const estimate = (value: unknown) => JSON.stringify(value).length
  const request = (messages: { id: string; text: string }[]) => ({
    system: "system",
    tools: [] as [],
    messages: messages.map((message) => ({ id: message.id, role: "user" as const, content: [{ type: "text" as const, text: message.text }] })),
  })
  const base = SessionCompaction.measurePrompt(
    estimate,
    request([
      { id: "a", text: "hello" },
      { id: "b", text: "kept" },
      { id: "c", text: "tail" },
    ]),
    undefined,
    100_000,
  )
  const grown = SessionCompaction.measurePrompt(
    estimate,
    request([
      { id: "a", text: "hello" },
      { id: "b", text: "kept" },
      { id: "c", text: "tail" },
      { id: "d", text: "new" },
    ]),
    base.measured,
    100_000,
  )
  expect(grown.measured.messageTokens[0]).toBe(base.measured.messageTokens[0])
  expect(grown.measured.messageTokens[1]).toBe(base.measured.messageTokens[1])
  expect(grown.tokens).toBeGreaterThan(base.tokens)
  const replaced = SessionCompaction.measurePrompt(
    estimate,
    request([{ id: "z", text: "other" }]),
    grown.measured,
    100_000,
  )
  expect(replaced.measured.ids).toEqual(["z"])
  const whole = request([
    { id: "a", text: "hello" },
    { id: "b", text: "kept" },
    { id: "c", text: "tail" },
    { id: "d", text: "new" },
  ])
  const near = SessionCompaction.measurePrompt(estimate, whole, base.measured, 1)
  expect(near.tokens).toBe(estimate({ system: whole.system, messages: whole.messages, tools: whole.tools }))
})

test("usable context is the window minus the reserve, and an input cap lowers it", () => {
  expect(SessionCompaction.usable(undefined, 200_000, 32_000, 20_000)).toBe(168_000)
  expect(SessionCompaction.usable({}, 200_000, 8_000, 20_000)).toBe(180_000)
  // The provider rejects a prompt above `input` even when the window is larger.
  expect(SessionCompaction.usable({ input: 100_000 }, 200_000, 32_000, 20_000)).toBe(80_000)
  // A cap above the window changes nothing.
  expect(SessionCompaction.usable({ input: 500_000 }, 200_000, 32_000, 20_000)).toBe(168_000)
})
