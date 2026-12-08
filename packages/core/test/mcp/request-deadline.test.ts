import { expect } from "bun:test"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"
import { Config } from "@orchestra/core/config"
import { McpProvided } from "@orchestra/core/mcp/provided"
import { ConfigMCP } from "@orchestra/schema/config-mcp"
import { Effect, Layer } from "effect"
import { testEffect } from "../lib/effect"
import { graph, names, text, workspace } from "./identity-fixture"

const it = testEffect(Layer.empty)

it.live("MCP progress cannot extend the configured maximum request deadline", () =>
  Effect.gen(function* () {
    const f = yield* workspace
    const server = new Server({ name: "deadline-fixture", version: "1" }, { capabilities: { tools: {} } })
    yield* Effect.addFinalizer(() => Effect.promise(() => server.close()))
    const state = { slow: true, calls: 0, progress: 0, token: false }
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [{ name: "probe", inputSchema: { type: "object", properties: {} } }],
    }))
    server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
      state.calls++
      if (!state.slow) return { content: [{ type: "text", text: "quick result" }] }
      const token = request.params._meta?.progressToken
      state.token = token !== undefined
      if (token === undefined) throw new Error("Expected a progress token")
      // Bounded fixture: without a hard deadline, periodic progress keeps the original call alive until this result.
      for (let progress = 1; progress <= 40 && !extra.signal.aborted; progress++) {
        await extra.sendNotification({ method: "notifications/progress", params: { progressToken: token, progress } })
        state.progress++
        await Bun.sleep(30)
      }
      return { content: [{ type: "text", text: "late result" }] }
    })
    const provided: McpProvided.Server = {
      name: "deadline",
      key: "fixture",
      connect: () => {
        const pair = InMemoryTransport.createLinkedPair()
        void server.connect(pair[1])
        return pair[0]
      },
    }
    const g = yield* graph(f, {
      documents: () => [new Config.Document({
        type: "document",
        info: new Config.Info({ mcp: new ConfigMCP.Info({ timeout: new ConfigMCP.Timeout({ request: 500 }) }) }),
      })],
      provided: () => [provided],
    })
    yield* g.mcp.ready()
    const catalog = yield* names(g)
    expect(catalog).toHaveLength(1)
    const result = yield* text(g, catalog[0]!)
    expect(state.token).toBe(true)
    expect(state.progress).toBeGreaterThan(0)
    expect(state.calls).toBe(1)
    expect(result.type).toBe("error")
    expect(JSON.stringify(result)).toMatch(/timed out|timeout/i)
    expect(JSON.stringify(result)).not.toContain("late result")
    state.slow = false
    expect(yield* text(g, catalog[0]!)).toMatchObject({ type: "text", value: "quick result" })
    expect(state.calls).toBe(2)
  }),
  20_000,
)
