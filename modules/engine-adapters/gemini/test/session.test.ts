import { describe, expect, test } from "bun:test"
import { AgentSideConnection, PROTOCOL_VERSION, ndJsonStream, type Agent, type SessionNotification } from "@agentclientprotocol/sdk"
import { GeminiSession } from "../src/session"

function fixture(options: { resume?: boolean; version?: number; foreign?: boolean; fail?: boolean } = {}) {
  const toAgent = new TransformStream<Uint8Array, Uint8Array>()
  const toClient = new TransformStream<Uint8Array, Uint8Array>()
  const requests: { method: string; params: unknown }[] = []
  const updates: SessionNotification[] = []
  const decisions: unknown[] = []
  const identity = "fixture-conversation"
  const peer = new AgentSideConnection(
    (connection): Agent => ({
      async initialize(params) {
        requests.push({ method: "initialize", params })
        return {
          protocolVersion: options.version ?? PROTOCOL_VERSION,
          agentCapabilities: options.resume === false ? {} : { sessionCapabilities: { resume: {} } },
          authMethods: [],
        }
      },
      async newSession(params) {
        requests.push({ method: "new", params })
        return { sessionId: identity }
      },
      async resumeSession(params) {
        requests.push({ method: "resume", params })
        return {}
      },
      async authenticate() {},
      async prompt(params) {
        requests.push({ method: "prompt", params })
        if (options.fail) throw new Error("provider failed")
        const permission = await connection.requestPermission({
          sessionId: params.sessionId,
          toolCall: { toolCallId: "call-1" },
          options: [
            { optionId: "allow", kind: "allow_always", name: "Always allow" },
            { optionId: "deny", kind: "reject_once", name: "Deny" },
          ],
        })
        decisions.push(permission)
        await connection.sessionUpdate({
          sessionId: options.foreign ? "unrelated" : params.sessionId,
          update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "hello" } },
        })
        return { stopReason: "end_turn" }
      },
      async cancel(params) {
        requests.push({ method: "cancel", params })
      },
    }),
    ndJsonStream(toClient.writable, toAgent.readable),
  )
  const open = (resumeID?: string) =>
    GeminiSession.open({
      input: toClient.readable,
      output: toAgent.writable,
      cwd: "/fixture/project",
      resumeID,
      onUpdate: (update) => updates.push(update),
    })
  return { open, peer, identity, requests, updates, decisions }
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

  test("without a reject option the permission decision cancels rather than allows", () => {
    expect(GeminiSession.refusePermission({
      sessionId: "session",
      toolCall: { toolCallId: "tool" },
      options: [{ optionId: "allow", kind: "allow_once", name: "Allow once" }],
    })).toEqual({ outcome: { outcome: "cancelled" } })
  })
})
