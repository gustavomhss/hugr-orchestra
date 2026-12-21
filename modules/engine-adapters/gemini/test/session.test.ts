import { describe, expect, test } from "bun:test"
import { AgentSideConnection, PROTOCOL_VERSION, ndJsonStream, type Agent, type McpServer, type SessionConfigOption, type SessionNotification } from "@agentclientprotocol/sdk"
import { GeminiSession } from "../src/session"
import { AcpOutput } from "@orchestra/engine-common/acp-output"

function fixture(options: {
  resume?: boolean
  version?: number
  foreign?: boolean
  fail?: boolean
  config?: boolean
  ignoreSelection?: boolean
  drift?: boolean
  thought?: boolean
  unsupported?: boolean
  cancel?: "cancelled" | "end_turn"
  http?: boolean
  sse?: boolean
} = {}) {
  const toAgent = new TransformStream<Uint8Array, Uint8Array>()
  const toClient = new TransformStream<Uint8Array, Uint8Array>()
  const requests: { method: string; params: unknown }[] = []
  const updates: SessionNotification[] = []
  const decisions: unknown[] = []
  const identity = "fixture-conversation"
  const entered = Promise.withResolvers<void>()
  const cancelled = Promise.withResolvers<void>()
  let model = "fixture-flash"
  let thoughtLevel = "low"
  const configOptions = (): SessionConfigOption[] => [
    {
      id: "model-selector", category: "model", name: "Model", type: "select", currentValue: model,
      options: [{ value: "fixture-flash", name: "Flash" }, { value: "fixture-pro", name: "Pro" }],
    },
    {
      id: "thinking-selector", category: "thought_level", name: "Thinking", type: "select", currentValue: thoughtLevel,
      options: [{ group: "levels", name: "Levels", options: [
        { value: "low", name: "Low" },
        ...(model === "fixture-pro" ? [{ value: "high", name: "High" }] : []),
      ] }],
    },
  ]
  const peer = new AgentSideConnection(
    (connection): Agent => ({
      async initialize(params) {
        requests.push({ method: "initialize", params })
        return {
          protocolVersion: options.version ?? PROTOCOL_VERSION,
          agentCapabilities: {
            ...(options.resume === false ? {} : { sessionCapabilities: { resume: {} } }),
            mcpCapabilities: { http: options.http, sse: options.sse },
          },
          authMethods: [],
        }
      },
      async newSession(params) {
        requests.push({ method: "new", params })
        return { sessionId: identity, ...(options.config ? { configOptions: configOptions() } : {}) }
      },
      async resumeSession(params) {
        requests.push({ method: "resume", params })
        return options.config ? { configOptions: configOptions() } : {}
      },
      async setSessionConfigOption(params) {
        requests.push({ method: "setConfig", params })
        if (!options.ignoreSelection && typeof params.value === "string") {
          if (params.configId === "model-selector") model = params.value
          if (params.configId === "thinking-selector") thoughtLevel = params.value
        }
        return { configOptions: configOptions() }
      },
      async authenticate() {},
      async prompt(params) {
        requests.push({ method: "prompt", params })
        if (options.fail) throw new Error("provider failed")
        entered.resolve()
        if (options.cancel) {
          await cancelled.promise
          return { stopReason: options.cancel }
        }
        if (options.drift) {
          model = "fixture-flash"
          await connection.sessionUpdate({
            sessionId: params.sessionId,
            update: { sessionUpdate: "config_option_update", configOptions: configOptions() },
          })
        }
        const permission = await connection.requestPermission({
          sessionId: params.sessionId,
          toolCall: { toolCallId: "call-1" },
          options: [
            { optionId: "allow", kind: "allow_always", name: "Always allow" },
            { optionId: "deny", kind: "reject_once", name: "Deny" },
          ],
        })
        decisions.push(permission)
        if (options.thought) await connection.sessionUpdate({
          sessionId: params.sessionId,
          update: { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "fixture thought" } },
        })
        if (options.unsupported) await connection.sessionUpdate({
          sessionId: params.sessionId,
          update: { sessionUpdate: "agent_message_chunk", content: { type: "image", data: "AA==", mimeType: "image/png" } },
        })
        await connection.sessionUpdate({
          sessionId: options.foreign ? "unrelated" : params.sessionId,
          update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "hello" } },
        })
        return { stopReason: "end_turn" }
      },
      async cancel(params) {
        requests.push({ method: "cancel", params })
        cancelled.resolve()
      },
    }),
    ndJsonStream(toClient.writable, toAgent.readable),
  )
  const open = (resumeID?: string, selection: { model?: string; thoughtLevel?: string; mcpServers?: McpServer[] } = {},
    observe?: (update: SessionNotification) => void) =>
    GeminiSession.open({
      input: toClient.readable,
      output: toAgent.writable,
      cwd: "/fixture/project",
      resumeID,
      ...selection,
      onUpdate: (update) => { updates.push(update); observe?.(update) },
    })
  return { open, peer, identity, requests, updates, decisions, entered: entered.promise }
}

describe("Gemini ACP qualification transport", () => {
  test("negotiates capabilities, sends a prompt and refuses every permission request", async () => {
    const f = fixture()
    const session = await f.open()
    expect(session.id).toBe(f.identity)
    expect(f.requests[0]).toMatchObject({ method: "initialize", params: { protocolVersion: PROTOCOL_VERSION, clientCapabilities: {} } })
    expect(f.requests[1]).toMatchObject({ method: "new", params: { cwd: "/fixture/project", mcpServers: [] } })
    expect(await session.prompt("Hello")).toMatchObject({ stopReason: "end_turn" })
    expect(f.requests[2]).toMatchObject({ method: "prompt", params: { sessionId: f.identity, prompt: [{ type: "text", text: "Hello" }] } })
    expect(f.updates).toEqual([{ sessionId: f.identity, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "hello" } } }])
    expect(f.decisions).toEqual([{ outcome: { outcome: "selected", optionId: "deny" } }])
  })

  test("resumes only the requested identity and never creates a replacement", async () => {
    const f = fixture()
    const session = await f.open("recorded-id")
    expect(session.id).toBe("recorded-id")
    expect(f.requests.map((request) => request.method)).toEqual(["initialize", "resume"])
    expect(f.requests[1]).toMatchObject({ params: { sessionId: "recorded-id", cwd: "/fixture/project" } })
  })

  test("missing resume support fails before creating a new session", async () => {
    const f = fixture({ resume: false })
    await expect(f.open("recorded-id")).rejects.toThrow("does not advertise session resume")
    expect(f.requests.map((request) => request.method)).toEqual(["initialize"])
  })

  test("refuses unadvertised MCP transports before creating or resuming a conversation", async () => {
    for (const type of ["http", "sse"] as const) {
      for (const resumeID of [undefined, "recorded-id"]) {
        const f = fixture()
        await expect(f.open(resumeID, { mcpServers: [{ type, name: "orchestra", url: "http://127.0.0.1:1234/mcp", headers: [] }] }))
          .rejects.toThrow(`does not advertise MCP ${type} transport`)
        expect(f.requests.map((request) => request.method)).toEqual(["initialize"])
      }
    }
  })

  test("passes the exact HTTP MCP descriptor on new and resumed conversations only when supported", async () => {
    const descriptor: McpServer = {
      type: "http", name: "orchestra", url: "http://127.0.0.1:1234/mcp",
      headers: [{ name: "Authorization", value: "Bearer fixture-only" }],
    }
    for (const resumeID of [undefined, "recorded-id"]) {
      const f = fixture({ http: true })
      await f.open(resumeID, { mcpServers: [descriptor] })
      expect(f.requests[1]).toEqual({
        method: resumeID ? "resume" : "new",
        params: { cwd: "/fixture/project", mcpServers: [descriptor], ...(resumeID ? { sessionId: resumeID } : {}) },
      })
    }
  })

  test("rejects incompatible protocol versions before session setup", async () => {
    const f = fixture({ version: PROTOCOL_VERSION + 1 })
    await expect(f.open()).rejects.toThrow("Unsupported Gemini ACP protocol version")
    expect(f.requests.map((request) => request.method)).toEqual(["initialize"])
  })

  test("a foreign session notification poisons the connection and is never published", async () => {
    const f = fixture({ foreign: true })
    const session = await f.open()
    await expect(session.prompt("one")).rejects.toThrow("failed qualification")
    expect(f.updates).toHaveLength(0)
    await expect(session.prompt("two")).rejects.toThrow("unavailable")
    expect(f.requests.filter((request) => request.method === "prompt")).toHaveLength(1)
  })

  test("a rejected provider prompt is never retried on the same connection", async () => {
    const f = fixture({ fail: true })
    const session = await f.open()
    await expect(session.prompt("one")).rejects.toThrow()
    await expect(session.prompt("two")).rejects.toThrow("unavailable")
    expect(f.requests.filter((request) => request.method === "prompt")).toHaveLength(1)
  })

  test("selects exact model and thinking IDs on a resumed conversation in dependency order", async () => {
    const f = fixture({ config: true })
    const session = await f.open("recorded-id", { model: "fixture-pro", thoughtLevel: "high" })
    expect(session.id).toBe("recorded-id")
    expect(f.requests.filter((request) => request.method === "setConfig")).toEqual([
      { method: "setConfig", params: { sessionId: "recorded-id", configId: "model-selector", value: "fixture-pro" } },
      { method: "setConfig", params: { sessionId: "recorded-id", configId: "thinking-selector", value: "high" } },
    ])
    expect(session.configOptions.map((option) => option.currentValue)).toEqual(["fixture-pro", "high"])
    expect(await session.prompt("selected")).toMatchObject({ stopReason: "end_turn" })
  })

  test("does not send a prompt if the requested model is absent or not confirmed", async () => {
    const missing = fixture({ config: true })
    await expect(missing.open(undefined, { model: "Pro" })).rejects.toThrow("does not offer the requested model")
    expect(missing.requests.map((request) => request.method)).toEqual(["initialize", "new"])
    const ignored = fixture({ config: true, ignoreSelection: true })
    await expect(ignored.open(undefined, { model: "fixture-pro" })).rejects.toThrow("did not confirm")
    expect(ignored.requests.map((request) => request.method)).toEqual(["initialize", "new", "setConfig"])
    const unsupported = fixture()
    await expect(unsupported.open(undefined, { model: "fixture-pro" })).rejects.toThrow("no unambiguous model selector")
    expect(unsupported.requests.map((request) => request.method)).toEqual(["initialize", "new"])
  })

  test("rejects model drift instead of publishing a reply from an unintended model", async () => {
    const f = fixture({ config: true, drift: true })
    const session = await f.open(undefined, { model: "fixture-pro" })
    await expect(session.prompt("one")).rejects.toThrow("failed qualification")
    expect(f.updates).toHaveLength(0)
    await expect(session.prompt("two")).rejects.toThrow("unavailable")
  })

  test("cancellation settles the active prompt and prevents conversation reuse", async () => {
    const f = fixture({ cancel: "cancelled" })
    const session = await f.open()
    const prompt = session.prompt("one")
    await f.entered
    await expect(session.prompt("concurrent")).rejects.toThrow("already prompting")
    await session.cancel()
    await session.cancel()
    expect(await prompt).toMatchObject({ stopReason: "cancelled" })
    expect(f.requests.filter((request) => request.method === "cancel")).toEqual([
      { method: "cancel", params: { sessionId: f.identity } },
    ])
    await expect(session.prompt("two")).rejects.toThrow("unavailable")
  })

  test("a normal completion after cancellation is not accepted as a successful turn", async () => {
    const f = fixture({ cancel: "end_turn" })
    const session = await f.open()
    const prompt = session.prompt("one")
    await f.entered
    await session.cancel()
    await expect(prompt).rejects.toThrow("outcome must be reconciled")
    await expect(session.prompt("two")).rejects.toThrow("unavailable")
  })

  test("without a reject option the permission decision cancels rather than allows", () => {
    expect(GeminiSession.refusePermission({
      sessionId: "session",
      toolCall: { toolCallId: "tool" },
      options: [{ optionId: "allow", kind: "allow_once", name: "Allow once" }],
    })).toEqual({ outcome: { outcome: "cancelled" } })
  })
})


test("the actual ACP peer feeds canonical ordered output through the shared text projector", async () => {
  const f = fixture({ thought: true })
  const events: unknown[] = []
  const output = AcpOutput.make({ sessionID: f.identity, blockPrefix: "gemini-fixture", emit: (event) => events.push(event) })
  const session = await f.open(undefined, {}, output.update)
  const reply = await session.prompt("qualification")
  output.finish(reply.stopReason)
  expect(events).toEqual([
    { type: "step-start", index: 0 },
    { type: "reasoning-start", id: "gemini-fixture:1" },
    { type: "reasoning-delta", id: "gemini-fixture:1", text: "fixture thought" },
    { type: "reasoning-end", id: "gemini-fixture:1" },
    { type: "text-start", id: "gemini-fixture:2" },
    { type: "text-delta", id: "gemini-fixture:2", text: "hello" },
    { type: "text-end", id: "gemini-fixture:2" },
    { type: "step-finish", index: 0, reason: "stop", usage: undefined },
  ])
  expect(f.decisions).toEqual([{ outcome: { outcome: "selected", optionId: "deny" } }])
})

test("an unsupported ACP chunk invalidates both the projection and the actual transport without replay", async () => {
  const f = fixture({ thought: true, unsupported: true })
  const events: unknown[] = []
  const output = AcpOutput.make({ sessionID: f.identity, blockPrefix: "gemini-failure", emit: (event) => events.push(event) })
  const session = await f.open(undefined, {}, output.update)
  await expect(session.prompt("qualification")).rejects.toThrow("failed qualification")
  output.fail("transport failed")
  expect(events).toContainEqual(expect.objectContaining({ type: "provider-error", retryable: false }))
  expect(events).not.toContainEqual(expect.objectContaining({ type: "step-finish" }))
  expect(events).not.toContainEqual(expect.objectContaining({ type: "text-delta" }))
  await expect(session.prompt("retry")).rejects.toThrow("unavailable")
  expect(f.requests.filter((request) => request.method === "prompt")).toHaveLength(1)
})

