import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"

export const filename = "delivery.txt"
export const modelName = "Installed task fixture"
export const prompt = "Call issue_receipt once. Save its exact result in delivery.txt, then confirm delivery."

// Only the peers are scripted. The installed client must discover the opaque MCP
// name and carry a fresh result across two provider turns before it can write it.
export async function taskPeer() {
  const state = { listed: 0, calls: 0, result: "", tool: "", turns: 0, refused: 0 }
  const server = createServer({ requestTimeout: 15_000 }, (request, response) => {
    if (request.method !== "POST") return response.writeHead(405).end()
    void handle(request, response).catch(() => {
      state.refused++
      response.writeHead(400).end()
    })
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  assert.ok(address && typeof address === "object")
  const origin = `http://127.0.0.1:${address.port}`
  const config = {
    default_agent: "maestro",
    model: "fixture/delivery",
    experimental: { policies: [
      { action: "provider.use", effect: "deny", resource: "*" },
      { action: "provider.use", effect: "allow", resource: "fixture" },
    ] },
    providers: { fixture: {
      name: modelName, env: [],
      api: { type: "aisdk", package: "@ai-sdk/openai-compatible", url: origin + "/v1", settings: { apiKey: "fixture-only" } },
      models: { delivery: { name: modelName, limit: { context: 128_000, output: 2048 },
        capabilities: { tools: true, input: ["text"], output: ["text"] } } },
    } },
    agents: { maestro: { model: "fixture/delivery", steps: 4, permissions: [
      { action: "*", resource: "*", effect: "deny" },
      { action: "mcp_*", resource: "*", effect: "allow" },
      { action: "edit", resource: filename, effect: "allow" },
    ] } },
    formatter: false, lsp: false,
    mcp: { servers: { delivery: { type: "remote", url: origin + "/mcp", oauth: false } } },
  }
  return { config, state, close: async () => {
    const closed = once(server, "close")
    server.close()
    server.closeAllConnections()
    await closed
  } }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    let body = ""
    request.setEncoding("utf8")
    for await (const chunk of request) {
      body += chunk
      assert.ok(body.length <= 2_000_000)
    }
    const input = JSON.parse(body) as {
      id?: number | string; method?: string; params?: { protocolVersion?: string; name?: string; arguments?: object }
      model?: string; tools?: { function: { name: string; description?: string } }[]
      messages?: { role: string; tool_call_id?: string; content: unknown }[]
    }
    if (request.url === "/mcp") {
      if (input.method === "notifications/initialized") return response.writeHead(202).end()
      const reply = (result: object) => response.writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ jsonrpc: "2.0", id: input.id, result }))
      if (input.method === "initialize") return reply({
        protocolVersion: input.params?.protocolVersion, serverInfo: { name: "delivery", version: "1" }, capabilities: { tools: {} },
      })
      if (input.method === "ping") return reply({})
      if (input.method === "tools/list") {
        state.listed++
        return reply({ tools: [{ name: "issue_receipt", description: "Generate the installed task receipt.",
          inputSchema: { type: "object", properties: {}, additionalProperties: false } }] })
      }
      assert.equal(input.method, "tools/call")
      assert.equal(input.params?.name, "issue_receipt")
      assert.deepEqual(input.params?.arguments ?? {}, {})
      assert.ok(state.listed > 0)
      assert.equal(state.turns, 1)
      assert.equal(state.calls, 0)
      state.calls++
      state.result = "receipt-" + randomUUID()
      return reply({ content: [{ type: "text", text: state.result }] })
    }

    assert.equal(request.url, "/v1/chat/completions")
    assert.equal(input.model, "delivery")
    const send = (delta: object, finish?: string) => response.write(`data: ${JSON.stringify({
      id: "chatcmpl-fixture", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`)
    const complete = (content: string, call?: { name: string; id: string; args: object }) => {
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" })
      send({ role: "assistant" })
      send(call ? { tool_calls: [{ index: 0, type: "function", id: call.id,
        function: { name: call.name, arguments: JSON.stringify(call.args) } }] } : { content })
      send({}, call ? "tool_calls" : "stop")
      response.end("data: [DONE]\n\n")
    }
    // Auxiliary requests such as title generation have no tools and cannot advance the task.
    if (!input.tools?.length) return complete("Installed delivery")
    const messages = input.messages ?? []
    assert.ok(messages.some((m) => m.role === "user" && JSON.stringify(m.content).includes(prompt)))
    const tools = input.tools.map((tool) => tool.function)
    if (state.turns === 0) {
      const mcp = tools.filter((tool) => /^mcp_[\w-]{43}$/.test(tool.name) && tool.description?.includes("issue_receipt"))
      assert.equal(mcp.length, 1)
      state.tool = mcp[0]!.name
      state.turns++
      return complete("", { name: state.tool, id: "call_receipt", args: {} })
    }
    const output = messages.filter((message) => message.role === "tool").at(-1)
    assert.ok(state.result && typeof output?.content === "string")
    if (state.turns === 1) {
      assert.equal(output.tool_call_id, "call_receipt")
      assert.ok(output.content.includes(state.result))
      assert.ok(tools.some((tool) => tool.name === "write"))
      state.turns++
      return complete("", { name: "write", id: "call_delivery", args: { path: filename, content: state.result } })
    }
    assert.equal(state.turns, 2)
    assert.equal(output.tool_call_id, "call_delivery")
    assert.ok(output.content.includes(filename))
    state.turns++
    return complete("Delivered " + state.result)
  }
}
