import { expect, test } from "bun:test"
import { createRequire } from "node:module"
import { CallToolResultSchema, ListToolsResultSchema } from "@modelcontextprotocol/sdk/types.js"
import { tool } from "@orchestra/plugin/tool"
import { z } from "zod/v4"

const requireHere = createRequire(import.meta.url)
const requireMcp = createRequire(requireHere.resolve("@modelcontextprotocol/sdk/types.js"))
const mcpZod = requireMcp("zod/v4") as typeof import("zod/v4")

type CollectionApi = Pick<typeof z, "array" | "string">
const entrypoints = [
  ["Core", z],
  ["Plugin tool schema", tool.schema],
  ["MCP SDK", mcpZod.z],
] satisfies Array<[string, CollectionApi]>

for (const [name, api] of entrypoints) {
  test(`${name} rejects a collection above its declared size before inspecting elements`, () => {
    let inspected = 0
    const collection = api.array(api.string().superRefine(() => { inspected++ })).max(2)

    // A small, ordinary boundary case proves the upstream early size-check contract.
    const oversized = collection.safeParse(["one", "two", "three"])
    expect(oversized.success).toBe(false)
    if (oversized.success) throw new Error("Expected the declared collection maximum to be enforced")
    expect(oversized.error.issues).toMatchObject([{ code: "too_big", maximum: 2 }])
    expect(inspected).toBe(0)

    const valid = collection.safeParse(["one", "two"])
    expect(valid).toMatchObject({ success: true, data: ["one", "two"] })
    expect(inspected).toBe(2)
    expect(collection.safeParse([1]).success).toBe(false)
  })
}

test("MCP SDK keeps ordinary tool-list and tool-result protocol validation", () => {
  const list = { tools: [{ name: "example", inputSchema: { type: "object", properties: { name: { type: "string" } } } }] }
  const result = { content: [{ type: "text", text: "ok" }] }
  expect(ListToolsResultSchema.safeParse(list)).toMatchObject({ success: true, data: list })
  expect(CallToolResultSchema.safeParse(result)).toMatchObject({ success: true, data: result })
  expect(ListToolsResultSchema.safeParse({ tools: [{ inputSchema: { type: "object" } }] }).success).toBe(false)
  expect(CallToolResultSchema.safeParse({ content: [{ type: "text" }] }).success).toBe(false)
})
