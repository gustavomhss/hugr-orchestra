import { expect, test } from "bun:test"
import { DateTime } from "effect"
import { ToolDefinition } from "@orchestra/llm"
import { ModelV2 } from "../src/model"
import { ProviderV2 } from "../src/provider"
import { ContextBudget } from "../src/session/context-budget"
import { SessionMessage } from "../src/session/message"
import { PromptEstimate } from "../src/session/prompt-estimate"

const time = { created: DateTime.makeUnsafe(0) }
const user = (id: string, text: string) => SessionMessage.User.make({ id: SessionMessage.ID.make(id), time, type: "user", text })
const assistant = (id: string, input: number, known = true) => SessionMessage.Assistant.make({
  id: SessionMessage.ID.make(id), type: "assistant", time, agent: "custom", content: [], usageKnown: known,
  model: { id: ModelV2.ID.make("m"), providerID: ProviderV2.ID.make("p") },
  tokens: { input, output: 3, reasoning: 4, cache: { read: 5, write: 6 } },
})
const schema = (name: string) => ToolDefinition.make({ name, description: name, inputSchema: { type: "object" } })

test("accounts from the last admitted input with disjoint usage, an explicit unknown count, and capacity reserve", () => {
  const plan = ContextBudget.plan([
    user("msg_old", "ignored"), assistant("msg_old_done", 20_000),
    user("msg_current", "Déploiement mcp_publish"), assistant("msg_done", 10), assistant("msg_unmeasured", 100_000, false),
  ], 3, { input: 900, context: 1000, output: 300 })
  expect(plan.start).toBe(2)
  expect(plan.spent).toBe(28)
  expect(plan.unknownTurns).toBe(1)
  expect(plan.terms).toEqual(new Set(["déploiement", "mcp_publish"]))
  expect(plan.target).toBe(700)
  expect(ContextBudget.plan([], 2, undefined, { text: "earlier-owner", spent: 123, unknownTurns: 2 })).toMatchObject({ spent: 123, unknownTurns: 2, terms: new Set(["earlier-owner"]), start: -1 })
  const reset = ContextBudget.plan([user("msg_new", "different")], 2, undefined, { text: "old", spent: 123, unknownTurns: 2 })
  expect(reset).toMatchObject({ spent: 0, unknownTurns: 0, terms: new Set(["different"]) })
  const bad = ContextBudget.plan([user("msg_bad", "credit"), assistant("msg_invalid", -1)], 2)
  expect(bad).toMatchObject({ spent: 0, unknownTurns: 1 })
  expect(ContextBudget.plan([], 5, { input: 0 }).target).toBe(0)
  expect(ContextBudget.plan([], 2, { context: Number.NaN, input: -1 }).target).toBe(ContextBudget.plan([], 2).target)
  expect(ContextBudget.plan([], 2, { context: 4, output: 5 }).target).toBe(0)
  expect(ContextBudget.plan([assistant("msg_costly", 100_000)], 3).target).toBeLessThan(ContextBudget.plan([], 3).target)
})

test("measures the serialized envelope, not just rounded component sums, and never exports request text", () => {
  const plan = ContextBudget.plan([], 1)
  const request = { system: ["policy"], messages: [{ role: "user", content: "private" }], tools: [schema("read")] }
  const metrics = ContextBudget.measure(plan, request)
  expect(Object.entries(metrics)).toContainEqual(["orchestra.context.estimated", PromptEstimate.make()(request)])
  expect(Object.keys(metrics)).not.toContain("orchestra.context.spent")
  expect(Object.values(metrics).every((value) => typeof value === "number")).toBe(true)
  expect(Object.keys(ContextBudget.measure(plan, { ...request, messages: [1n] }))).not.toContain("orchestra.context.estimated")
})

test("ranks authorized extension names independent of registration order and walks eligible dependency cycles", () => {
  const plan = ContextBudget.plan([user("msg_request", "mcp_lookup")], 3)
  const ids = ["mcp_lookup", "grep", "apply_patch", "read", "bash", "glob"]
  const choose = (entries: string[]) => [...ContextBudget.select(plan, new Set(entries), [], {
    recent: ["glob"], preferred: ["glob"],
  }, schema)]
  expect(choose(ids)).toEqual(choose(ids.toReversed()))
  expect(choose(ids)).toContain("mcp_lookup")
  expect(choose(ids)).toContain("read")
  expect(choose(ids)).toContain("apply_patch")
  expect(choose(ids).length).toBeLessThanOrEqual(5)
  expect(choose(["read", "bash"])).toEqual([])
  expect(choose(["glob", "mcp_lookup"])).toEqual(["mcp_lookup", "glob"])
})

test("explicitly opened admitted schemas survive a zero budget, but a missing name is never admitted", () => {
  const names = ["one", "two", "three", "four", "five", "six"]
  const plan = ContextBudget.plan([], 1, { input: 0 })
  expect([...ContextBudget.select(plan, new Set(names), [...names, "denied"], { recent: [], preferred: [] }, schema)]).toEqual(names)
  expect(ContextBudget.select(plan, new Set(names), [], { recent: [], preferred: names }, schema).size).toBe(0)
})

test("an ordinary extension seat sends fewer schema tokens and can still ask for the original over-budget leaf", () => {
  const names = Array.from({ length: 60 }, (_, i) => `mcp_family_${i}`)
  const original = new Map(names.map((name) => [name, ToolDefinition.make({
    name, description: name + ": " + "schema description ".repeat(12), inputSchema: { type: "object" },
  })]))
  const plan = ContextBudget.plan([user("msg_target", "mcp_family_42")], 1)
  const chosen = ContextBudget.select(plan, new Set(names), [], { recent: [], preferred: [] }, (id) => original.get(id))
  expect([...chosen]).toEqual(["mcp_family_42"])
  expect(plan.estimate([...chosen].map((id) => original.get(id)))).toBeLessThan(plan.estimate([...original.values()]))
  const explicit = ContextBudget.select(plan, new Set(names), ["mcp_family_58"], { recent: [], preferred: [] }, (id) => original.get(id))
  expect(explicit.has("mcp_family_58")).toBe(true)
})

test("uses bounded admitted catalog hints without materializing unrelated schemas or adding a new ID", () => {
  const plan = ContextBudget.plan([user("msg_plain", "Consultar inventário do armazém")], 1)
  const opaque = "mcp_0018abc"
  const ids = [opaque, "opaque_other"]
  const compiled: string[] = []
  const selected = ContextBudget.select(plan, new Set(ids), [], {
    recent: [], preferred: [], catalog: (id) => id === opaque ? { label: "stock", description: "inventário do armazém" }
      : { description: "a different function", label: "denied" },
  }, (id) => { compiled.push(id); return schema(id) })
  expect([...selected]).toEqual([opaque])
  expect(compiled).toEqual([opaque])
  expect(selected.has("denied")).toBe(false)
})

test("one native dependency must fit behind exact identities and meaningful MCP catalog matches", () => {
  const plan = { ...ContextBudget.plan([user("msg_intent", "Load review-procedure: board review, stock_snapshot, warehouse inventory")], 3),
    estimate: () => 1 }
  const names = ["board_bundle", "board_read", "board_request_review", "mcp_opaque_exact", "mcp_opaque_semantic", "skill"]
  const hints = {
    recent: [], preferred: ["board_read"], anchor: "skill", priority: ["board_read"],
    catalog: (id: string) => id === "mcp_opaque_exact" ? { label: "stock_snapshot", description: "" }
      : id === "mcp_opaque_semantic" ? { label: "warehouse_lookup", description: "warehouse inventory" }
      : { description: "board review" },
  }
  expect([...ContextBudget.select({ ...plan, tools: 3 }, new Set(names), [], hints, schema)])
    .toEqual(["mcp_opaque_exact", "mcp_opaque_semantic", "skill"])
  expect([...ContextBudget.select({ ...plan, tools: 2 }, new Set(names), [], hints, schema)])
    .toEqual(["mcp_opaque_exact", "mcp_opaque_semantic"])
  expect(ContextBudget.select({ ...plan, tools: 0 }, new Set(names), [], hints, schema).size).toBe(0)
  const denied = ContextBudget.select({ ...plan, tools: 10 }, new Set(names.filter((id) => id !== "skill")), [], hints, schema)
  expect(denied.has("skill")).toBe(false)
  expect(denied.size).toBeLessThanOrEqual(5)
})

test("role preference resolves only broad ties; exact intent stays first", () => {
  const plan = { ...ContextBudget.plan([user("msg_tie", "review")], 3), estimate: () => 1, tools: 1 }
  const names = new Set(["review_alpha", "review_zeta"])
  const hints = { recent: [], preferred: [], priority: ["review_zeta"] }
  expect([...ContextBudget.select(plan, names, [], hints, schema)]).toEqual(["review_zeta"])
  expect([...ContextBudget.select({ ...plan, terms: new Set(["review", "review_alpha"]) }, names, [], hints, schema)])
    .toEqual(["review_alpha"])
})
