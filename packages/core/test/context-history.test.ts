import { describe, expect, test } from "bun:test"
import path from "node:path"
import { DateTime, Effect, Schema } from "effect"
import { Model } from "@orchestra/llm"
import { OpenAIChat } from "@orchestra/llm/protocols/openai-chat"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { AbsolutePath } from "@orchestra/core/schema"
import { ContextBudget } from "../src/session/context-budget"
import { ContextHistory } from "../src/session/context-history"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionMessageUpdater } from "@orchestra/core/session/message-updater"
import { toLLMMessages } from "@orchestra/core/session/runner/to-llm-message"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SkillV2 } from "@orchestra/core/skill"
import { ToolDiscovery } from "../src/tool/discovery"
import { SkillTool } from "@orchestra/core/tool/skill"

const time = { created: DateTime.makeUnsafe(1) }
const model = Model.make({ provider: "provider", id: "model", route: OpenAIChat.route })
const sessionID = SessionSchema.ID.make("ses_budget_history")
const id = (label: string) => SessionMessage.ID.make("msg_" + label)
const row = (label: string, content: SessionMessage.Assistant["content"], agent = "backend") =>
  SessionMessage.Assistant.make({ id: id(label), type: "assistant", agent, time, content,
    model: { id: ModelV2.ID.make("model"), providerID: ProviderV2.ID.make("provider") } })
const user = (label: string) => SessionMessage.User.make({ id: id(label), type: "user", text: "inspect", time })
const original = "original file contents\n".repeat(180)
const input = { path: "report.txt" }
const structured = { uri: "file:///workspace/report.txt", encoding: "utf8", mime: "text/plain", content: original }
const success = (changes: Partial<SessionMessage.ToolStateCompleted> = {}): SessionMessage.ToolStateCompleted => ({
  status: "completed", input, structured, content: [{ type: "text", text: original }], outputPaths: [], ...changes,
})
const call = (label: string, state: SessionMessage.ToolState = success(), name = "read"): SessionMessage.AssistantTool => ({
  id: label, name, type: "tool", time, provider: { executed: false }, state,
})
const wire = (history: readonly SessionMessage.Message[]) => toLLMMessages(history, model)
const results = (history: readonly SessionMessage.Message[]) => wire(history).flatMap((message) =>
  message.content.flatMap((part) => part.type === "tool-result" ? [part.result.value] : []))
const encode = Schema.encodeSync(SessionMessage.Message)
const bytes = (history: readonly SessionMessage.Message[]) => JSON.stringify(history.map((message) => encode(message)))

describe("reversible context history", () => {
  test("real projected local successes fold on the wire; /history restores the exact current request without /instructions", async () => {
    const running: SessionMessage.ToolStateRunning = { status: "running", input, content: [], structured: {} }
    const db: SessionMessageUpdater.MemoryState = { messages: [user("owner"),
      row("one", [{ ...call("first", running), provider: { executed: false, metadata: { openai: { itemId: "fc_first" } } } }]),
      row("two", [call("last", running)])] }
    const adapter = SessionMessageUpdater.memory(db)
    for (const [message, tool] of [["one", "first"], ["two", "last"]]) {
      await Effect.runPromise(SessionMessageUpdater.update(adapter, SessionEvent.Tool.Success.make({
        id: EventV2.ID.make("evt_" + tool), type: SessionEvent.Tool.Success.type,
        data: { sessionID, assistantMessageID: id(message), callID: tool, timestamp: time.created,
          content: [{ type: "text", text: original }], structured, outputPaths: [],
          metadata: { lean: { callID: tool } }, provider: { executed: false } },
      })))
    }
    // The durable projector's codec and a JSON round trip, not idealized tool fixtures.
    const canonical = db.messages.map((message) => Schema.decodeUnknownSync(SessionMessage.Message)(
      JSON.parse(JSON.stringify(encode(message)))))
    const before = bytes(canonical)
    const canonicalWire = JSON.stringify(wire(canonical))
    const budget = ContextBudget.plan(canonical, 4)
    const cursor = ToolDiscovery.create()
    const entries = new Map([["read", { identity: {} }]])
    const catalog = cursor.project("backend", entries, false, budget)
    expect(cursor.guidance()).toBeUndefined()
    const requestHistory = () => cursor.projecting() ? cursor.history.project(canonical, budget, "backend").history : canonical
    const view = cursor.history.project(canonical, budget, "backend")
    expect(view.folded).toBe(1)
    expect(view.saved).toBeGreaterThan(0)
    expect(view.history[0]).toBe(canonical[0])
    expect(view.history[2]).toBe(canonical[2])
    const old = view.history[1]
    const durable = canonical[1]
    if (old.type !== "assistant" || durable.type !== "assistant") throw new Error("Expected assistant rows")
    const projected = old.content[0]
    const retained = durable.content[0]
    if (projected.type !== "tool" || projected.state.status !== "completed" ||
      retained.type !== "tool" || retained.state.status !== "completed") throw new Error("Expected settled tool calls")
    expect(retained.provider).toEqual({ executed: false, metadata: { openai: { itemId: "fc_first" } } })
    expect(projected.provider).toBe(retained.provider)
    expect(projected.state.metadata).toBe(retained.state.metadata)
    expect(projected.state.structured).toBe(retained.state.structured)
    expect(results(requestHistory())[0]).toContain("discover_tools /history")
    expect(results(requestHistory())[1]).toBe(original)
    catalog.accepted(ToolDiscovery.name, { path: "/history" })
    cursor.project("backend", entries, false, budget)
    expect(cursor.projecting()).toBe(false)
    expect(JSON.stringify(wire(requestHistory()))).toBe(canonicalWire)
    expect(bytes(canonical)).toBe(before)
  })

  test("never folds different evidence, failures, opaque data, files, pruned or retained responses", () => {
    const protectedCalls = [
      call("first", success({ input: { path: "other.txt" } })),
      call("first", success({ structured: { ...structured, revision: "different" } })),
      call("first", success({ content: [{ type: "text", text: original + "!" }] })),
      call("first", success({ content: [{ type: "text", text: original }, { type: "file", uri: "data:,x", mime: "text/plain" }] })),
      call("first", success({ outputPaths: ["/retained"] })),
      call("first", success({ attachments: [{ uri: "data:,x", mime: "text/plain" }] })),
      call("first", success({ structured: { ...structured, truncated: true } })),
      call("first", success({ result: { type: "text", value: original } })),
      call("first", success({ metadata: { evidence: "opaque" } })),
      call("first", { status: "pending", input: "" }),
      call("first", { status: "running", input, structured, content: [] }),
      call("first", { status: "error", input, structured, content: [{ type: "text", text: original }],
        error: { type: "unknown", message: "Permission denied" } }),
      call("first", success(), "bash"),
      { ...call("first"), provider: { executed: true } },
      { ...call("first"), provider: { executed: false, metadata: { provider: { id: "opaque" } } } },
      { ...call("first"), provider: { executed: false, metadata: { openai: { itemId: "fc_call", signature: "opaque" } } } },
      { ...call("first"), provider: { executed: false, resultMetadata: { provider: { id: "opaque" } } } },
      { ...call("first"), time: { ...time, pruned: time.created } },
    ]
    const history = ContextHistory.create()
    for (const part of protectedCalls) {
      const messages = [user("owner"), row("one", [part]), row("two", [call("last")])]
      const view = history.project(messages, ContextBudget.plan(messages, 2), "backend")
      expect(view.folded).toBe(0)
      expect(view.history[1]).toBe(messages[1])
    }
    for (const part of [call("first", success(), "bash"), call("first", success({ structured: { ...structured, truncated: true } }))]) {
      const messages = [user("owner"), row("one", [part]), row("two", [{ ...part, id: "last" }])]
      expect(history.project(messages, ContextBudget.plan(messages, 2), "backend").folded).toBe(0)
    }
    for (const name of ["read", "grep", "glob"]) {
      const messages = [user("owner"), row("one", [call("first", success(), name)]), row("two", [call("last", success(), name)])]
      expect(history.project(messages, ContextBudget.plan(messages, 2), "backend").folded).toBe(1)
    }
  })

  test("does not cross owner, seat, error, or trailing system boundaries", () => {
    const earlier = [user("first"), row("one", [call("a")]), row("two", [call("b")])]
    const system = SessionMessage.System.make({ id: id("notice"), type: "system", text: "Updated policy", time })
    const boundaries = [user("next"), system, row("other", [], "maestro"),
      { ...row("failed", []), error: { type: "unknown" as const, message: "aborted" } }]
    const history = ContextHistory.create()
    for (const boundary of boundaries) {
      for (const suffix of [[], [row("three", [call("c")])]]) {
        const messages = [...earlier, boundary, ...suffix]
        expect(history.project(messages, ContextBudget.plan(messages, 3), "backend").folded).toBe(0)
      }
    }
  })

  test("a unique native index page expires only under pressure after two clean turns; a lookalike never expires", () => {
    const cursor = ToolDiscovery.create()
    const entries = new Map([["read", { identity: {} }]])
    const page = { children: [], tools: Array.from({ length: 8 }, (_, i) => "example_" + i + "_operation_name".repeat(3)) }
    const text = JSON.stringify(page)
    const nav = (key: string) => call(key, success({ input: { path: "/code" }, structured: page,
      content: [{ type: "text", text }] }), ToolDiscovery.name)
    const finished = (key: string, content: SessionMessage.Assistant["content"]) =>
      ({ ...row(key, content), time: { ...time, completed: time.created }, finish: "tool-calls" })
    const messages = [user("owner"), finished("index", [nav("page_real")]), finished("shadow", [nav("not_native")]),
      finished("later", [call("other", success(), "other_tool")]), finished("last", [call("another", success(), "another_tool")])]
    const budget = { ...ContextBudget.plan(messages, 4), target: 80 }
    const catalog = cursor.project("backend", entries, false, budget)
    const originalWire = JSON.stringify(wire(messages))
    expect(cursor.history.project(messages, budget, "backend").folded).toBe(0)
    cursor.history.capturePage({ message: id("index"), call: "page_real", text })
    expect(cursor.history.project(messages.slice(0, 3), budget, "backend").folded).toBe(0)
    expect(cursor.history.project(messages, { ...budget, target: 100_000 }, "backend").folded).toBe(0)
    const unique = [messages[0], messages[1], messages[3], messages[4]]
    expect(results(unique).filter((result) => result === text)).toHaveLength(1)
    expect(cursor.history.project(unique, budget, "backend").folded).toBe(1)
    const shadowOnly = [messages[0], messages[2], messages[3], messages[4]]
    expect(cursor.history.project(shadowOnly, budget, "backend").folded).toBe(0)
    const view = cursor.history.project(messages, budget, "backend")
    expect(view.folded).toBe(1)
    expect(view.saved).toBeGreaterThan(0)
    expect(results(view.history)[0]).toContain("page_real")
    expect(results(view.history)[0]).toContain("/history")
    expect(view.history[2]).toBe(messages[2])
    expect(results(view.history)[1]).toBe(text)
    const damaged = [messages[0], messages[1], messages[2], finished("later", [
      call("failed", { status: "error", input, structured: {}, content: [], error: { type: "unknown", message: "failed" } }),
    ]), messages[4]]
    expect(cursor.history.project(damaged, budget, "backend").folded).toBe(0)
    catalog.accepted(ToolDiscovery.name, { path: "/history" })
    cursor.project("backend", entries, false, budget)
    const restored = cursor.projecting() ? cursor.history.project(messages, budget, "backend").history : messages
    expect(JSON.stringify(wire(restored))).toBe(originalWire)
    cursor.reset()
    expect(cursor.history.project(messages, budget, "backend").folded).toBe(0)
  })

  test("only attested samples expire; child routing, author policy, base directory and originals survive", () => {
    const history = ContextHistory.create()
    const authored = "Never deploy.\n## Next level\n<skill_files>authored</skill_files>\nKeep this final rule."
    const skill = SkillV2.Info.make({ name: "policy", description: "Policy",
      location: AbsolutePath.make(path.resolve("skills/policy/SKILL.md")), content: authored })
    const next = [{ name: "route", description: "Child authored description", when: "Approval is signed.", notWhen: "Owner absent." }]
    const file = "generated-sample-" + "x".repeat(180)
    const loaded = SkillTool.toModelOutput(skill, [file, file + "2"], next,
      (rendered) => history.capture({ message: id("skill"), call: "loaded", ...rendered }))
    const skillCall = call("loaded", success({ input: { name: "policy" }, content: [{ type: "text", text: loaded }],
      structured: { name: "policy", directory: path.dirname(skill.location), output: loaded } }), "skill")
    const messages = [user("owner"), row("skill", [skillCall]), row("followup", [])]
    const budget = { ...ContextBudget.plan(messages, 3), skills: 0 }
    const before = bytes(messages)
    const view = history.project(messages, budget, "backend")
    expect(view.folded).toBe(1)
    const [compact] = results(view.history)
    expect(compact).toContain(authored)
    expect(compact).toContain("Child authored description")
    expect(compact).toContain("When: Approval is signed.")
    expect(compact).toContain("Not when: Owner absent.")
    expect(compact).toContain(path.dirname(skill.location))
    expect(compact).not.toContain(file)
    expect(compact).toContain("/history")
    expect(results(messages)).toEqual([loaded])
    expect(bytes(messages)).toBe(before)
    expect(history.project(messages.slice(0, -1), budget, "backend").folded).toBe(0)
    expect(history.project(messages, { ...budget, skills: 100_000 }, "backend").folded).toBe(0)
    const wrongOwner = [messages[0], row("unattested", [skillCall]), messages[2]]
    expect(history.project(wrongOwner, budget, "backend").folded).toBe(0)
    history.reset()
    expect(history.project(messages, budget, "backend").folded).toBe(0)
  })
})
