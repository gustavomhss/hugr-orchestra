import { describe, expect, test } from "bun:test"
import type { RelayDocument } from "./client"
import { bounds, fitView, toCanvas, viewInset } from "./geometry"
import { chain, flowFromDocument, START, walkHook } from "./graph"
import { copyDocument, hookDocument, hookPresets } from "./presets"

const node = (id: string, type: string, x: number, parameters: Record<string, unknown> = {}) => ({
  id,
  name: id,
  type,
  typeVersion: 2,
  position: [x, 240] as const,
  parameters,
})
const link = (name: string) => ({ main: [[{ node: name, type: "main" as const, index: 0 as const }]] })
const profile = (): RelayDocument => ({
  id: "relay-tdd_feature",
  name: "Relay · tdd_feature",
  description: "A shipped workflow",
  nodes: [
    node("start", START, 16, { relayBrief: "Sample objective", relayRetryBudget: 3 }),
    node("context", "relay.inject", 240, { text: "Sample task", file: "", retained: { revision: 1 } }),
    node("write", "relay.execute", 464, { instructions: "Use the sample protocol", skill: "" }),
    node("gate", "relay.gate", 688, { checklist: '[{"id":"tests","cmd":"bun test"}]' }),
    node("review", "relay.review", 912, { instructions: "Review the changes", skill: "review" }),
    node("finish", "relay.gate", 1136, { checklist: '[{"id":"review","judge":"Review is complete"}]' }),
  ],
  connections: {
    start: link("context"),
    context: link("write"),
    write: link("gate"),
    gate: link("review"),
    review: link("finish"),
  },
  nodeGroups: [
    { id: "implement", name: "Implement", description: "Implement carefully", nodeIds: ["context", "write", "gate"] },
    { id: "review", name: "Review", description: "Review carefully", nodeIds: ["review", "finish"] },
  ],
  tags: [],
  meta: { relay: { schema: 1, kind: "workflow", profile: "tdd_feature", names: { write: "write" } } },
  isArchived: false,
  active: false,
  activeVersionId: null,
  createdAt: "2026-10-06T12:00:00Z",
  updatedAt: "2026-10-06T12:00:00Z",
  versionId: "v1",
  versionCounter: 1,
  checksum: "c".repeat(64),
  activeVersion: null,
  runnable: true,
  publishedCounter: undefined,
  updated: undefined,
})

describe("new document layouts", () => {
  test("a shipped workflow copy is compact without changing the source or losing its authoring data", () => {
    const source = profile()
    const original = structuredClone(source)
    const copy = copyDocument(source, "My workflow")
    const flow = flowFromDocument(
      { nodes: copy.nodes!, connections: copy.connections!, nodeGroups: copy.nodeGroups },
      "workflow",
    )
    const before = flowFromDocument(source, "workflow")
    expect(bounds(flow.nodes.map(toCanvas)).w).toBeLessThan(bounds(before.nodes.map(toCanvas)).w)
    expect(new Set(copy.nodes!.map((node) => node.position.join(","))).size).toBe(6)
    expect(chain(flow).map((node) => node.id)).toEqual(["start", "context", "write", "gate", "review", "finish"])
    expect(copy.connections).toBe(source.connections)
    expect(copy.nodeGroups).toBe(source.nodeGroups)
    expect(copy.nodes!.map((node) => node.typeVersion)).toEqual(source.nodes.map((node) => node.typeVersion))
    expect(copy.nodes!.find((node) => node.id === "start")?.parameters).toEqual({ relayBrief: "", relayRetryBudget: 3 })
    expect(copy.nodes!.find((node) => node.id === "context")?.parameters).toEqual({
      text: "",
      file: "",
      retained: { revision: 1 },
    })
    expect(copy.nodes!.find((node) => node.id === "write")?.parameters).toEqual({ instructions: "", skill: "" })
    expect(
      copy.nodes!.filter((node) => ["gate", "review", "finish"].includes(node.id)).map((node) => node.parameters),
    ).toEqual(
      source.nodes.filter((node) => ["gate", "review", "finish"].includes(node.id)).map((node) => node.parameters),
    )
    expect(copy.meta?.relay?.names).toEqual(source.meta.relay?.names)
    expect(copy.meta?.relay?.profile).toBeUndefined()
    expect(source).toEqual(original)
  })

  test("duplicating a user's workflow preserves the original nodes and positions", () => {
    const source: RelayDocument = { ...profile(), meta: { relay: { schema: 1, kind: "workflow" } } }
    const copy = copyDocument(source, "Another copy")
    expect(copy.nodes).toBe(source.nodes)
    expect(copy.connections).toBe(source.connections)
    expect(copy.nodeGroups).toBe(source.nodeGroups)
  })

  test("a profile marker on a hook never applies the workflow layout", () => {
    const source: RelayDocument = { ...profile(), meta: { relay: { schema: 1, kind: "hook", profile: "custom" } } }
    const copy = copyDocument(source, "Hook copy")
    expect(copy.nodes!.map((node) => node.position)).toEqual(source.nodes.map((node) => node.position))
  })

  test("Ask stays legible as four nodes and keeps the push, delete and harmless-command paths", () => {
    const preset = hookPresets(undefined).find((item) => item.id === "ask-shell")!
    const fields = hookDocument("Ask", preset, (key) => key)
    const flow = flowFromDocument({ nodes: fields.nodes!, connections: fields.connections! }, "hook")
    expect(flow.nodes).toHaveLength(4)
    expect(flow.edges).toHaveLength(4)
    expect(
      fitView(bounds(flow.nodes.map(toCanvas)), { w: 1000, h: 650 }, viewInset(false, false)).k,
    ).toBeGreaterThanOrEqual(0.9)
    const push = walkHook(flow, {
      operation: "command",
      timing: "before",
      tool: "bash",
      command: "git push origin main",
    })
    expect(push.path).toEqual(["event", "push", "ask"])
    expect(push.actions.map((node) => node.type)).toEqual(["relay.hookApprove"])
    const remove = walkHook(flow, { operation: "command", timing: "before", tool: "bash", command: "rm -rf build/" })
    expect(remove.path).toEqual(["event", "push", "delete", "ask"])
    expect(remove.actions.map((node) => node.type)).toEqual(["relay.hookApprove"])
    const harmless = walkHook(flow, { operation: "command", timing: "before", tool: "bash", command: "git status" })
    expect(harmless.path).toEqual(["event", "push", "delete"])
    expect(harmless.actions).toEqual([])
  })
})
