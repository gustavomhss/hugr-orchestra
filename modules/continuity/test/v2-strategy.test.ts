import { describe, expect, test } from "bun:test"
import path from "node:path"
import { mkdir, writeFile } from "node:fs/promises"
import { LLM, Message, ToolCallPart, ToolResultPart } from "@orchestra/llm"
import { Effect, Scope } from "effect"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { SessionStore, SessionSubagentModels, SessionV2 } from "@orchestra/core/session"
import { SessionProjector } from "@orchestra/core/session/projector"
import { ContinuityArchive } from "../src/v2/archive"
import { ContinuityMaskingV2 } from "../src/v2/masking"
import { ContinuityStrategy } from "../src/v2/strategy"
import { estimate } from "../src/masking-rules"
import { archiveDirectory, config, llm, model, recallTools, run, sessionID, step } from "./fixture"

const it = run(
  AppNodeBuilder.build(
    LayerNode.group([Database.node, EventV2.node, SessionProjector.node, SessionSubagentModels.node, SessionStore.node]),
  ),
)

const strategy = (entries: ReturnType<typeof config>,
  shared = ContinuityStrategy.state(ContinuityStrategy.settings(entries))) =>
  Effect.gen(function* () {
    return ContinuityStrategy.make({
      events: yield* EventV2.Service,
      llm: llm(() => "## Objective\n- continue"),
      subagentModels: yield* SessionSubagentModels.Service,
      store: yield* SessionStore.Service,
      config: entries,
      state: shared,
      scope: yield* Scope.Scope,
    })
  })

// Eight steps of ~1000-token outputs against a 10k window (hard limit 7000): masking the steps older than the last
// five brings the request under the limit; the oldest is a protected planning tool.
const history = () => [
  Message.user("start"),
  ...step(0, "todowrite", `TODO ${"t".repeat(4_000)}`),
  ...Array.from({ length: 7 }, (_, index) => step(index + 1, "bash", `OUT${index + 1} ${"x".repeat(4_000)}`)).flat(),
]

const results = (messages: readonly Message[]) =>
  new Map(
    messages.flatMap((message) =>
      message.content.flatMap((part) => (part.type === "tool-result" ? [[part.id, part] as const] : [])),
    ),
  )

describe("ContinuityStrategy settings", () => {
  test("trigger, enabled and hard limit follow the legacy rules", () => {
    expect(ContinuityStrategy.settings([])).toEqual({ enabled: true, trigger: 0.4 })
    expect(ContinuityStrategy.settings(config({ continuity: { trigger: 0.5 } }))).toEqual({ enabled: true, trigger: 0.5 })
    expect(ContinuityStrategy.settings(config({ continuity: { trigger: 0.9 } })).trigger).toBe(0.4)
    expect(ContinuityStrategy.settings(config({ continuity: { enabled: false } })).enabled).toBe(false)
    expect(ContinuityStrategy.hardLimit(model(10_000))).toBe(7_000)
    expect(ContinuityStrategy.hardLimit(model(10_000, 5_000))).toBe(5_000)
    expect(
      ContinuityStrategy.tokenCount({ input: 10, output: 5, reasoning: 1, cache: { read: 100, write: Number.NaN } }),
    ).toBe(116)
  })

  test("Rivet alias uses the exact same defaults, trigger bounds and enable switch", () => {
    expect(ContinuityStrategy.settings(config({ rivet: {} }))).toEqual({ enabled: true, trigger: 0.4 })
    expect(ContinuityStrategy.settings(config({ rivet: { enabled: false, trigger: 0.5 } })))
      .toEqual({ enabled: false, trigger: 0.5 })
    for (const trigger of [-1, 0, 0.7, 0.9])
      expect(ContinuityStrategy.settings(config({ rivet: { trigger } }))).toEqual({ enabled: true, trigger: 0.4 })
  })

  test("same-document aliases must agree after normalization or fail closed", () => {
    for (const aliases of [
      { continuity: {}, rivet: { enabled: true, trigger: 0.4 } },
      { continuity: { trigger: 0.9 }, rivet: {} },
    ]) expect(ContinuityStrategy.settings(config(aliases))).toEqual({ enabled: true, trigger: 0.4 })
    expect(ContinuityStrategy.settings(config({
      continuity: { enabled: false, trigger: 0.5 }, rivet: { enabled: false, trigger: 0.5 },
    }))).toEqual({ enabled: false, trigger: 0.5 })
    for (const aliases of [
      { continuity: { enabled: false }, rivet: { enabled: true } },
      { continuity: { enabled: true }, rivet: { enabled: false } },
      { continuity: { trigger: 0.5 }, rivet: { trigger: 0.6 } },
      { continuity: { enabled: false, trigger: 0.5 }, rivet: { enabled: false, trigger: 0.6 } },
    ]) expect(ContinuityStrategy.settings(config(aliases))).toEqual({ enabled: false, trigger: 0.4 })
  })

  test("priority chooses a whole document across both aliases, not an independent field or name merge", () => {
    const legacy = config({ continuity: { enabled: false, trigger: 0.5 } })
    const current = config({ rivet: { trigger: 0.6 } })
    const empty = config({})
    expect(ContinuityStrategy.settings([...legacy, ...current, ...empty])).toEqual({ enabled: true, trigger: 0.6 })
    expect(ContinuityStrategy.settings([...current, ...legacy, ...empty])).toEqual({ enabled: false, trigger: 0.5 })
    expect(ContinuityStrategy.settings([...legacy, ...config({ rivet: {} })])).toEqual({ enabled: true, trigger: 0.4 })
    const conflict = config({ continuity: { enabled: true }, rivet: { enabled: false } })
    expect(ContinuityStrategy.settings([...current, ...conflict, ...empty])).toEqual({ enabled: false, trigger: 0.4 })
    expect(ContinuityStrategy.settings([...conflict, ...current, ...empty])).toEqual({ enabled: true, trigger: 0.6 })
  })
})

describe("ContinuityStrategy.transform", () => {
  test("masks old tool output over the hard limit and archives it in the legacy format", () =>
    it(
      Effect.gen(function* () {
        const shared = ContinuityStrategy.state(ContinuityStrategy.settings([]))
        let lookups = 0
        // The observer must never enter the creating session() path.
        const tracked = { ...shared, session: (id: SessionV2.ID) => { lookups++; return shared.session(id) } }
        const compaction = yield* strategy([], tracked)
        const foreign = SessionV2.ID.make("ses_foreign_mask_observation")
        expect(compaction.maskedResult?.(sessionID, "call_1")).toBeUndefined()
        expect(compaction.maskedResult?.(foreign, "call_1")).toBeUndefined()
        expect(lookups).toBe(0)
        const messages = history()
        const view = yield* compaction.transform({ sessionID, messages, model: model(10_000), tools: recallTools })
        const masked = results(view)
        const original = results(messages)
        expect(compaction.maskedResult?.(sessionID, "call_1")).toBe(true)
        expect(compaction.maskedResult?.(sessionID, "call_2")).toBe(true)
        expect(compaction.maskedResult?.(sessionID, "call_0")).toBeUndefined()
        expect(compaction.maskedResult?.(sessionID, "call_7")).toBeUndefined()
        expect(compaction.maskedResult?.(sessionID, "no-such-call")).toBeUndefined()
        const afterTransform = lookups
        expect(compaction.maskedResult?.(foreign, "call_1")).toBeUndefined()
        expect(lookups).toBe(afterTransform)

        // Stored history is never changed.
        expect(original.get("call_1")?.result.value).toStartWith("OUT1 ")
        expect(masked.get("call_0")).toBe(original.get("call_0"))
        for (const call of ["call_3", "call_4", "call_5", "call_6", "call_7"])
          expect(masked.get(call)).toBe(original.get(call))
        const references = ["call_1", "call_2"].map((call) => {
          const value = String(masked.get(call)?.result.value)
          expect(value).toMatch(
            new RegExp(
              `^\\[masked tool result: bash command=cat file${call.slice(-1)} → completed, ~\\d+ tokens; scrubbed archive: context_recall \\{"reference":"[0-9a-f]{64}"\\}; stored: context_recall \\{"message_id":"msg_step_${call.slice(-1)}","part_id":"${call}"\\}\\]$`,
            ),
          )
          return /"reference":"([0-9a-f]{64})"/.exec(value)?.[1] ?? ""
        })

        const chunk = yield* ContinuityArchive.read(sessionID, references[0])
        expect(chunk?.first).toBe("msg_step_1")
        expect(chunk?.title).toBe("assistant message msg_step_1 (continuation 1/1)")
        expect(chunk?.markdown).toContain(`OUT1 ${"x".repeat(4_000)}`)
        const dir = archiveDirectory(sessionID)
        const index = yield* Effect.promise(() => Bun.file(path.join(dir, "index.json")).json())
        expect(index).toMatchObject({ version: 1, sessionID, references: [{ id: references[0] }, { id: references[1] }] })
        expect(yield* Effect.promise(() => Bun.file(path.join(dir, "memory.json")).json())).toEqual({
          version: 1,
          sessionID,
          entry: null,
          masks: [
            ["call_1", references[0]],
            ["call_2", references[1]],
          ],
        })

        // A fresh Location restores the masks and sends the same request.
        const restored = yield* strategy([])
        expect(restored.maskedResult?.(sessionID, "call_1")).toBeUndefined()
        // Without recall the observer does not load a persisted map either.
        expect(yield* restored.transform({ sessionID, messages, model: model(1_000_000), tools: [] })).toBe(messages)
        expect(restored.maskedResult?.(sessionID, "call_1")).toBeUndefined()
        expect(
          results(yield* restored.transform({ sessionID, messages, model: model(1_000_000), tools: recallTools })).get("call_1")?.result,
        ).toEqual(masked.get("call_1")?.result)
        expect(restored.maskedResult?.(sessionID, "call_1")).toBe(true)
        expect(restored.maskedResult?.(foreign, "call_1")).toBeUndefined()
        // A historical map entry still does NOT say the original is absent
        // from this actual request. Existing no-recall behavior wins.
        expect(yield* restored.transform({ sessionID, messages, model: model(10_000), tools: [] })).toBe(messages)
        expect(restored.maskedResult?.(sessionID, "call_1")).toBe(true)
      }),
    ))

  test("keeps full history when the seat cannot call context_recall", () =>
    it(
      Effect.gen(function* () {
        const compaction = yield* strategy([])
        const messages = history()
        expect(yield* compaction.transform({ sessionID, messages, model: model(10_000), tools: [] })).toBe(messages)
      }),
    ))

  test("relief masks only when the request offers context_recall", () =>
    it(
      Effect.gen(function* () {
        const target = model(10_000)
        const request = (tools: typeof recallTools) => LLM.request({ model: target, messages: history(), tools })
        const input = (tools: typeof recallTools) => ({ sessionID: SessionV2.ID.make("ses_recall_relief"), entries: [], model: target, request: request(tools) })
        const compaction = yield* strategy([])
        expect(yield* compaction.compactIfNeeded(input([]))).toBe(false)
        expect(yield* compaction.compactIfNeeded(input(recallTools))).toBe(true)
      }),
    ))

  test("leaves a request under the limit untouched", () =>
    it(
      Effect.gen(function* () {
        const compaction = yield* strategy([])
        const messages = [Message.user("hello"), ...step(1, "bash", "small")]
        expect(
          yield* compaction.transform({ sessionID: SessionV2.ID.make("ses_small"), messages, model: model(10_000), tools: recallTools }),
        ).toBe(messages)
      }),
    ))

  test("a failed archive load never gives the observer a usable mask membership", () =>
    it(Effect.gen(function* () {
      const id = SessionV2.ID.make("ses_broken_mask_observation")
      const root = archiveDirectory(id)
      yield* Effect.promise(async () => {
        await mkdir(root, { recursive: true })
        await writeFile(path.join(root, "memory.json"), "{broken")
      })
      const shared = ContinuityStrategy.state(ContinuityStrategy.settings([]))
      const compaction = yield* strategy([], shared)
      const messages = [Message.user("hello"), ...step(1, "bash", "small")]
      expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
      expect(yield* compaction.transform({ sessionID: id, messages, model: model(1_000_000), tools: recallTools })).toBe(messages)
      expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
      // Even a map entry in an attempted/failed-load state is not a
      // positive observation. Fixture only, no actual source is exposed.
      shared.session(id).masks.set("call_1", "a".repeat(64))
      expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
    })))

  for (const [name, info] of [
    ["legacy disable", { continuity: { enabled: false } }],
    ["Rivet disable", { rivet: { enabled: false } }],
    ["alias conflict", { continuity: { enabled: false }, rivet: { enabled: true } }],
  ] as const) {
    test(name + " uses the unmodified core compaction strategy", () =>
      it(
        Effect.gen(function* () {
          const compaction = yield* strategy(config(info))
          expect(compaction.maskedResult).toBeUndefined()
          const messages = history()
          expect(yield* compaction.transform({ sessionID, messages, model: model(10_000), tools: recallTools })).toBe(messages)
          yield* compaction.afterStep({
            sessionID,
            tokens: { input: 1_000_000, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
            model: undefined,
          })
        }),
      ))
  }
})

describe("ContinuityMaskingV2", () => {
  const call = ToolCallPart.make({ id: "call_err", name: "bash", input: { command: "make" } })
  test("a failed result keeps its first lines verbatim", () => {
    const lines = Array.from({ length: 30 }, (_, index) => `line ${index}`)
    const result = ToolResultPart.make({ id: "call_err", name: "bash", result: lines.join("\n"), resultType: "error" })
    const stub = ContinuityMaskingV2.stub(call, result, "a".repeat(64))
    expect(stub).toStartWith(lines.slice(0, 20).join("\n"))
    expect(stub).toContain("[masked 10 more lines: bash command=make → failed")
    expect(stub).not.toContain("line 20")
  })

  test("actual normalized media costs an attachment, not its base64, and is never masked", () => {
    const payload = "data:image/png;base64," + "A".repeat(64_000)
    const mediaCall = ToolCallPart.make({ id: "call_media", name: "screenshot", input: {} })
    const mediaResult = ToolResultPart.make({ id: "call_media", name: "screenshot", resultType: "content",
      result: [{ type: "file", mime: "image/png", uri: payload }] })
    const messages = [Message.make({ id: "msg_media", role: "assistant", content: [mediaCall] }), Message.tool(mediaResult),
      Message.user("next")]
    expect(ContinuityMaskingV2.urgent(messages, new Map())).toEqual([])
    const preserved = results(ContinuityMaskingV2.apply(messages, new Map([[mediaCall.id, "a".repeat(64)]]))).get(mediaCall.id)
    // Message normalization may copy the object. The physical native result
    // type, exact content and every URI byte must still be unchanged.
    expect(preserved).toEqual(mediaResult)
    if (preserved?.result.type !== "content") throw new Error("native media result changed type")
    expect(preserved.result.value).toHaveLength(1)
    const file = preserved.result.value[0]
    if (file?.type !== "file") throw new Error("native attachment changed type")
    expect(file.mime).toBe("image/png")
    expect(file.uri).toBe(payload)
    expect(Buffer.compare(Buffer.from(file.uri, "utf8"), Buffer.from(payload, "utf8"))).toBe(0)
    const size = estimate({ messages })
    expect(size).toBeGreaterThanOrEqual(1600)
    expect(size).toBeLessThan(2000)
    const ordinary = ToolResultPart.make({ id: mediaCall.id, name: mediaCall.name, resultType: "json",
      result: { type: "file", mime: "image/png", uri: payload } })
    expect(estimate({ messages: [Message.tool(ordinary)] })).toBeGreaterThan(10_000)
    const nativeError = ToolResultPart.make({ id: mediaCall.id, name: mediaCall.name, resultType: "error",
      result: { content: [{ type: "file", mime: "image/png", uri: payload }], error: { message: "failed" } } })
    expect(ContinuityMaskingV2.hasMedia(nativeError)).toBe(true)
  })

  test("ambiguous repeated call identity or mismatched tool name never projects a mask", () => {
    const messages = [...step(1, "bash", "a".repeat(4_000)), ...step(1, "bash", "b".repeat(4_000)), Message.user("next")]
    expect(ContinuityMaskingV2.urgent(messages, new Map())).toEqual([])
    const masks = new Map([["call_1", "a".repeat(64)]])
    expect(ContinuityMaskingV2.apply(messages, masks)).toEqual(messages)
  })

  test("urgent masking spares only the latest message", () => {
    const messages = [...step(1, "bash", "a".repeat(400)), ...step(2, "bash", "b".repeat(400))]
    expect(ContinuityMaskingV2.candidates(messages, new Map())).toEqual([])
    expect(ContinuityMaskingV2.urgent(messages, new Map()).map((item) => item.result.id)).toEqual(["call_1"])
  })
})
