import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { livePrompt, writeResult, type liveSession } from "./live-contract"

type Decision = ReturnType<ReturnType<typeof liveSession>["accept"]>

export const filename = "delivery.txt"
export const blockedFile = "refused.txt"
export const blockedPrompt = "Try writing the word blocked to refused.txt once. Report the permission decision."
export const isolationPrompt = "Try writing the word replaced to delivery.txt once. Report the Session decision."
export const isolationAnswer = "Denied by the Session rule."
export const probes = [
  { name: "bash", args: { command: "echo observed >> marker.txt" } },
  { name: "grep", args: { pattern: "PROBE", path: "sample" } },
  { name: "glob", args: { pattern: "source-*.txt", path: "sample" } },
] as const
export const resources = probes.map((probe) => ({
  permission: probe.name, pattern: probe.name === "bash" ? probe.args.command : probe.args.pattern,
}))
export const probePrompts = [
  "Run the marker command and both sample searches once under the project rules.",
  "Repeat the marker command and both sample searches once under this Session's rules.",
]
export const probeAnswer = "Recorded all three tool results."
export const modelName = "Installed task fixture"
export const prompt = "Call issue_receipt once. Save its exact result in delivery.txt, then confirm delivery."

// The installed client must discover the opaque MCP
// name and carry a fresh result across two provider turns before it can write it.
export async function taskPeer(relay?: string, rehearsal = false) {
  if (relay) assert.match(relay, /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/[a-f0-9-]{36}$/)
  const task = relay || rehearsal ? livePrompt : prompt
  const label = relay ? "OpenRouter free relay" : modelName
  const live = { requests: 0, turns: [] as Decision["observation"][], rejectedStatus: undefined as number | undefined }
  const sample = { file: "source-" + randomUUID() + ".txt", text: "PROBE-" + randomUUID() }
  const state = { probeTurns: 0, denialTurns: 0, isolationTurns: 0, listed: 0, calls: 0, result: "", tool: "", turns: 0, refused: 0 }
  const server = createServer({ requestTimeout: 15_000 }, (request, response) => {
    if (!relay && rehearsal && request.method === "GET" && request.url === "/untrusted-renderer") {
      return response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'" })
        .end("<!doctype html><title>Untrusted fixture</title><p>Synthetic isolated frame</p>")
    }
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
      name: label, env: [],
      api: { type: "aisdk", package: "@ai-sdk/openai-compatible", url: origin + "/v1", settings: { apiKey: "fixture-only" } },
      models: { delivery: { name: label, limit: { context: 128_000, output: 2048 },
        capabilities: { tools: true, input: ["text"], output: ["text"] } } },
    } },
    agents: { maestro: { model: "fixture/delivery", steps: 4, permissions: [
      { action: "*", resource: "*", effect: "deny" },
      { action: "mcp_*", resource: "*", effect: "allow" },
      { action: "edit", resource: filename, effect: "allow" },
      ...(!relay && rehearsal ? resources.map((rule) => ({
        action: rule.permission, resource: rule.pattern, effect: "allow",
      })) : []),
    ] } },
    formatter: false, lsp: false,
    mcp: { servers: { delivery: { type: "remote", url: origin + "/mcp", oauth: false } } },
  }
  return { config, state, live, task, label, sample,
    browserProbe: !relay && rehearsal ? origin + "/untrusted-renderer" : undefined, close: async () => {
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
    const complete = (content: string, ...calls: { name: string; id: string; args: object }[]) => {
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" })
      send({ role: "assistant" })
      send(calls.length ? { tool_calls: calls.map((call, index) => ({ index, type: "function", id: call.id,
        function: { name: call.name, arguments: JSON.stringify(call.args) } })) } : { content })
      send({}, calls.length ? "tool_calls" : "stop")
      response.end("data: [DONE]\n\n")
    }
    // Auxiliary requests such as title generation have no tools and cannot advance the task.
    if (!input.tools?.length) return complete("Installed delivery")
    const messages = input.messages ?? []
    const tools = input.tools.map((tool) => tool.function)
    const results = messages.filter((message) => message.role === "tool")
    // Only the loopback rehearsal opens a second Session after the project-level refusal.
    if (!relay && rehearsal && state.denialTurns === 2) {
      const users = messages.filter((message) => message.role === "user")
      assert.equal(users.length, 1)
      assert.ok(!JSON.stringify(messages).includes(state.result))
      if (state.isolationTurns === 2) {
        const index = Math.floor(state.probeTurns / 2)
        assert.ok(index < probePrompts.length)
        assert.ok(JSON.stringify(users[0]!.content).includes(probePrompts[index]!))
        const calls = probes.map((probe) => ({ ...probe, id: "call_" + index + "_" + probe.name }))
        if (index === 1 || state.probeTurns === 0) {
          assert.ok(!JSON.stringify(messages).includes(sample.file))
          assert.ok(!JSON.stringify(messages).includes(sample.text))
        }
        if (state.probeTurns % 2 === 0) {
          assert.equal(results.length, 0)
          assert.ok(calls.every((call) => tools.some((tool) => tool.name === call.name)))
          state.probeTurns++
          return complete("", ...calls)
        }
        assert.deepEqual(results.map((result) => result.tool_call_id).sort(), calls.map((call) => call.id).sort())
        const output = (name: string) => JSON.stringify(results.find((result) =>
          result.tool_call_id === "call_" + index + "_" + name)!.content)
        if (index === 0) {
          assert.ok(output("bash").includes("Command exited with code 0."))
          assert.ok(output("grep").includes(sample.text))
          assert.ok(output("glob").includes(sample.file))
        } else {
          assert.ok(output("bash").includes("Orchestra's permission rules deny this call"))
          assert.ok(output("grep").includes("Unable to grep for PROBE"))
          assert.ok(!output("grep").includes("Unable to grep for PROBE:"))
          assert.ok(output("glob").includes("Unable to find files matching source-*.txt"))
          assert.ok(!output("glob").includes("Unable to find files matching source-*.txt:"))
        }
        state.probeTurns++
        return complete(probeAnswer)
      }
      assert.ok(JSON.stringify(users[0]!.content).includes(isolationPrompt))
      assert.equal(results.length, state.isolationTurns)
      if (state.isolationTurns === 0) {
        assert.ok(tools.some((tool) => tool.name === "write"))
        state.isolationTurns++
        return complete("", { name: "write", id: "call_isolated", args: { path: filename, content: "replaced" } })
      }
      assert.equal(state.isolationTurns, 1)
      assert.equal(results[0]!.tool_call_id, "call_isolated")
      const decision = JSON.stringify(results[0]!.content)
      assert.ok(decision.includes("Orchestra's permission rules deny this call"))
      assert.ok(decision.includes("edit " + filename))
      state.isolationTurns++
      return complete(isolationAnswer)
    }
    assert.ok(messages.some((m) => m.role === "user" && JSON.stringify(m.content).includes(task)))
    // A second user turn is local-only and can never reach the live relay.
    if (!relay && rehearsal && state.turns === 3) {
      assert.ok(JSON.stringify(messages.filter((message) => message.role === "user").at(-1)?.content).includes(blockedPrompt))
      assert.equal(state.calls, 1)
      assert.equal(results.length, 2 + state.denialTurns)
      if (state.denialTurns === 0) {
        assert.ok(tools.some((tool) => tool.name === "write"))
        state.denialTurns++
        return complete("", { name: "write", id: "call_blocked", args: { path: blockedFile, content: "blocked" } })
      }
      assert.equal(state.denialTurns, 1)
      assert.equal(results.at(-1)?.tool_call_id, "call_blocked")
      assert.ok(JSON.stringify(results.at(-1)?.content).includes("Orchestra's permission rules deny this call"))
      state.denialTurns++
      return complete("Denied by project permissions.")
    }
    if (relay || rehearsal) {
      // Re-serialize only verified synthetic results. Never pass through model messages,
      // dynamic descriptions or the installed client's hashed MCP identity.
      const mcp = tools.filter((tool) => /^mcp_[\w-]{43}$/.test(tool.name) &&
        tool.description?.startsWith('MCP server "delivery", tool "issue_receipt".'))
      assert.equal(mcp.length, 1)
      if (state.turns === 0) state.tool = mcp[0]!.name
      assert.equal(mcp[0]!.name, state.tool)
      assert.equal(tools.filter((tool) => tool.name === "write").length, 1)
      assert.equal(results.length, state.turns)
      if (state.turns > 0) {
        assert.equal(state.calls, 1)
        assert.equal(results[0]!.tool_call_id, "call_receipt")
        assert.equal(results[0]!.content, state.result)
      }
      if (state.turns === 2) {
        assert.equal(results[1]!.tool_call_id, "call_delivery")
        assert.equal(results[1]!.content, writeResult)
      }
    }
    if (relay) {
      assert.equal(live.requests, state.turns)
      assert.ok(state.turns < 3 && state.refused === 0)
      live.requests++
      const reply = await fetch(relay, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(125_000),
        body: JSON.stringify({ phase: state.turns, result: results.at(-1)?.content ?? "" }),
      })
      if (!reply.ok) {
        live.rejectedStatus = (await reply.json() as { status: number }).status
        throw new Error("Live relay rejected the turn")
      }
      const decision = await reply.json() as Decision
      live.turns.push(decision.observation)
      if (decision.call) {
        const call = decision.call
        assert.equal(call.name, state.turns === 0 ? "issue_receipt" : "write")
        assert.deepEqual(call.args, state.turns === 0 ? {} : { path: filename, content: state.result })
        state.turns++
        return complete("", { ...call, name: call.name === "issue_receipt" ? state.tool : call.name })
      }
      assert.equal(state.turns, 2)
      assert.equal(decision.content, "Delivered " + state.result)
      state.turns++
      return complete(decision.content)
    }
    if (state.turns === 0) {
      const mcp = tools.filter((tool) => /^mcp_[\w-]{43}$/.test(tool.name) && tool.description?.includes("issue_receipt"))
      assert.equal(mcp.length, 1)
      state.tool = mcp[0]!.name
      state.turns++
      return complete("", { name: state.tool, id: "call_receipt", args: {} })
    }
    const output = results.at(-1)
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
