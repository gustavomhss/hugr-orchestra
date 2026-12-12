import { expect, test } from "bun:test"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js"
import { Project } from "@orchestra/core/project"
import { AbsolutePath } from "@orchestra/core/schema"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionSchema } from "@orchestra/core/session/schema"
import { ToolDefinition } from "@orchestra/llm"
import { DateTime, Deferred, Effect, Exit, Fiber, Scope } from "effect"
import { GeminiMcp } from "../src/mcp"

type Turn = Parameters<typeof GeminiMcp.open>[0]
type Descriptor = Effect.Success<ReturnType<typeof GeminiMcp.open>>["descriptor"]
type Call = Parameters<Turn["execute"]>[0]
type Settlement = Effect.Success<ReturnType<Turn["execute"]>>
const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) => Effect.runPromise(Effect.scoped(effect))

test("Gemini MCP lists the current tools and refuses calls before handoff or outside the governed set", async () => {
  const calls: Call[] = []
  await run(Effect.gen(function* () {
    const owner = yield* GeminiMcp.open(turn((call) => Effect.sync((): Settlement => {
      calls.push(call)
      return { result: { type: "text", value: "accepted" } }
    }), [definition("echo"), definition("maestro_run")]), { governed: ExecutionHost.governedPlaybookGate() })
    const { client } = yield* connect(owner.descriptor)
    const listed = yield* Effect.promise(() => client.listTools())
    expect(listed.tools.map((tool) => tool.name)).toEqual(["echo", "maestro_run"])
    expect(listed.tools[0]?.inputSchema).toEqual({ ...definition("echo").inputSchema, type: "object" })
    expect((yield* Effect.promise(() => client.callTool({ name: "echo", arguments: { text: "too early" } }))).isError).toBe(true)
    expect(calls).toEqual([])

    yield* owner.activate
    for (const name of ["not-offered", "maestro_run"]) {
      expect((yield* Effect.promise(() => client.callTool({ name, arguments: { text: "refused" } }))).isError).toBe(true)
    }
    expect(calls).toEqual([])
    expect(text(yield* Effect.promise(() => client.callTool({ name: "echo", arguments: { text: "accepted" } })))).toBe("accepted")
    expect(calls.map((call) => ({ name: call.name, input: call.input }))).toEqual([{ name: "echo", input: { text: "accepted" } }])
    yield* owner.receipt
  }))
})

test("Gemini MCP unlocks governed calls only after the Core successfully loads the required skill", async () => {
  const calls: Call[] = []
  let loads = 0
  await run(Effect.gen(function* () {
    const skill = ToolDefinition.make({
      name: "skill", description: "Load a fixture skill",
      inputSchema: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false },
    })
    const owner = yield* GeminiMcp.open(turn((call) => Effect.sync((): Settlement => {
      calls.push(call)
      if (call.name === "skill" && ++loads === 1) return { result: { type: "error", value: "Skill was not loaded" } }
      return { result: { type: "text", value: call.name === "skill" ? "Skill loaded" : "Governed tool completed" } }
    }), [skill, definition("maestro_run")]), { governed: ExecutionHost.governedPlaybookGate() })
    const { client } = yield* connect(owner.descriptor)
    yield* owner.activate
    const governed = { name: "maestro_run", arguments: { text: "governed input" } }
    const load = { name: "skill", arguments: { name: ExecutionHost.GOVERNED_PLAYBOOK } }
    expect((yield* Effect.promise(() => client.callTool(governed))).isError).toBe(true)
    expect(calls).toEqual([])
    expect((yield* Effect.promise(() => client.callTool(load))).isError).toBe(true)
    expect((yield* Effect.promise(() => client.callTool(governed))).isError).toBe(true)
    expect(calls.map((call) => call.name)).toEqual(["skill"])
    expect((yield* Effect.promise(() => client.callTool(load))).isError).not.toBe(true)
    expect(text(yield* Effect.promise(() => client.callTool(governed)))).toBe("Governed tool completed")
    expect(calls.map((call) => call.name)).toEqual(["skill", "skill", "maestro_run"])
    // Discovery is stable; permission changes are enforced when each invocation is admitted.
    expect((yield* Effect.promise(() => client.listTools())).tools.map((tool) => tool.name)).toEqual(["skill", "maestro_run"])
    yield* owner.receipt
  }))
})

test("Gemini MCP returns successful and failed Core settlements without executing either call twice", async () => {
  const calls: Call[] = []
  await run(Effect.gen(function* () {
    const owner = yield* GeminiMcp.open(turn((call) => Effect.sync((): Settlement => {
      calls.push(call)
      if (call.name === "refuse") return { result: { type: "error", value: "Core refused the fixture" } }
      return {
        result: { type: "text", value: "Core completed the fixture" },
        output: { structured: { completed: true }, content: [{ type: "text", text: "Core completed the fixture" }] },
      }
    }), [definition("echo"), definition("refuse")]), { governed: ExecutionHost.governedPlaybookGate() })
    const { client } = yield* connect(owner.descriptor)
    yield* owner.activate
    const completed = yield* Effect.promise(() => client.callTool({ name: "echo", arguments: { text: "input" } }))
    const refused = yield* Effect.promise(() => client.callTool({ name: "refuse", arguments: { text: "input" } }))
    expect(completed.isError).not.toBe(true)
    expect(text(completed)).toBe("Core completed the fixture")
    expect(completed.structuredContent).toEqual({ completed: true })
    expect(refused.isError).toBe(true)
    expect(text(refused)).toContain("Core refused the fixture")
    expect(calls.map((call) => call.name)).toEqual(["echo", "refuse"])
    expect(calls.every((call) => typeof call.id === "string" && call.id.length > 0)).toBe(true)
    expect(new Set(calls.map((call) => call.id)).size).toBe(2)
    // A settled tool error is a known result; it does not make the turn's delivery uncertain.
    yield* owner.receipt
  }))
})

test("Gemini MCP exposes no tools on a terminal turn and rejects direct invocation", async () => {
  const calls: Call[] = []
  await run(Effect.gen(function* () {
    const owner = yield* GeminiMcp.open({ ...turn((call) => Effect.sync((): Settlement => {
      calls.push(call)
      return { result: { type: "text", value: "must not execute" } }
    })), terminal: true }, { governed: ExecutionHost.governedPlaybookGate() })
    const { client } = yield* connect(owner.descriptor)
    yield* owner.activate
    expect((yield* Effect.promise(() => client.listTools())).tools).toEqual([])
    expect((yield* Effect.promise(() => client.callTool({ name: "echo", arguments: { text: "late" } }))).isError).toBe(true)
    expect(calls).toEqual([])
    yield* owner.receipt
  }))
})

test("Gemini MCP cancellation interrupts the Core effect and joins its finalizer before refusing the receipt", async () => {
  const entered = Promise.withResolvers<void>()
  const finalized = Promise.withResolvers<void>()
  const controller = new AbortController()
  let calls = 0
  await run(Effect.gen(function* () {
    const owner = yield* GeminiMcp.open(turn(() => Effect.sync(() => { calls++; entered.resolve() }).pipe(
      Effect.andThen(Effect.never),
      Effect.ensuring(Effect.sync(() => finalized.resolve())),
    )), { governed: ExecutionHost.governedPlaybookGate() })
    const { client } = yield* connect(owner.descriptor)
    yield* owner.activate
    const pending = client.callTool({ name: "echo", arguments: { text: "wait" } }, undefined, { signal: controller.signal })
      .then(() => "completed", () => "cancelled")
    yield* Effect.promise(() => entered.promise).pipe(Effect.timeout("5 seconds"))
    controller.abort()
    yield* Effect.promise(() => finalized.promise).pipe(Effect.timeout("5 seconds"))
    expect(yield* Effect.promise(() => pending)).toBe("cancelled")
    expect((yield* Effect.promise(() => client.callTool({ name: "echo", arguments: { text: "after failure" } }))).isError).toBe(true)
    expect(calls).toBe(1)
    expect(Exit.isFailure(yield* owner.receipt.pipe(Effect.exit))).toBe(true)
  }))
}, 15_000)

test("Gemini MCP receipt seals new calls while joining the admitted Core settlement", async () => {
  const calls: Call[] = []
  await run(Effect.gen(function* () {
    const entered = yield* Deferred.make<void>()
    const release = yield* Deferred.make<void>()
    let settled = false
    const owner = yield* GeminiMcp.open(turn((call) => Effect.gen(function* () {
      calls.push(call)
      yield* Deferred.succeed(entered, undefined)
      yield* Deferred.await(release)
      return { result: { type: "text" as const, value: "joined" } }
    })), { governed: ExecutionHost.governedPlaybookGate() })
    const { client } = yield* connect(owner.descriptor)
    yield* owner.activate
    const pending = client.callTool({ name: "echo", arguments: { text: "admitted" } })
      .then((value) => ({ value }), (error: unknown) => ({ error }))
    yield* Deferred.await(entered).pipe(Effect.timeout("5 seconds"))
    const receipt = yield* owner.receipt.pipe(Effect.tap(() => Effect.sync(() => { settled = true })), Effect.forkChild)
    yield* Effect.yieldNow
    const late = yield* Effect.promise(() => client.callTool({ name: "echo", arguments: { text: "after terminal" } }))
    expect(late.isError).toBe(true)
    expect(settled).toBe(false)
    expect(calls).toHaveLength(1)
    yield* Deferred.succeed(release, undefined)
    yield* Fiber.join(receipt)
    const completed = yield* Effect.promise(() => pending)
    expect("value" in completed).toBe(true)
    if (!("value" in completed)) throw new Error("The admitted call did not settle")
    expect(text(completed.value)).toBe("joined")
    expect(settled).toBe(true)
    expect((yield* Effect.promise(() => client.callTool({ name: "echo", arguments: { text: "still closed" } }))).isError).toBe(true)
    expect(calls).toHaveLength(1)
  }))
}, 15_000)

test("Gemini MCP owner closure joins the active effect and cannot leave a callable endpoint", async () => {
  const entered = Promise.withResolvers<void>()
  let finalized = false
  await run(Effect.gen(function* () {
    const owner = yield* GeminiMcp.open(turn(() => Effect.sync(() => entered.resolve()).pipe(
      Effect.andThen(Effect.never),
      Effect.ensuring(Effect.sync(() => { finalized = true })),
    )), { governed: ExecutionHost.governedPlaybookGate() })
    const { client } = yield* connect(owner.descriptor)
    yield* owner.activate
    const pending = client.callTool({ name: "echo", arguments: { text: "wait" } })
      .then((result) => result.isError === true ? "refused" : "completed", () => "closed")
    yield* Effect.promise(() => entered.promise).pipe(Effect.timeout("5 seconds"))
    yield* owner.close
    expect(finalized).toBe(true)
    yield* owner.close
    const reachable = yield* Effect.promise(() => fetch(owner.descriptor.url, { signal: AbortSignal.timeout(2_000) })
      .then(() => true, () => false))
    expect(reachable).toBe(false)
    yield* Effect.promise(() => client.close())
    expect(["refused", "closed"]).toContain(yield* Effect.promise(() => pending).pipe(Effect.timeout("5 seconds")))
  }))
}, 15_000)

test("Gemini MCP owners keep calls and tokens isolated and reject unauthorized requests before execution", async () => {
  const calls: Array<{ owner: string; call: Call }> = []
  await run(Effect.gen(function* () {
    const first = yield* GeminiMcp.open(turn((call) => Effect.sync((): Settlement => {
      calls.push({ owner: "first", call })
      return { result: { type: "text", value: "first" } }
    }), [definition("echo")], "ses_mcp_first"), { governed: ExecutionHost.governedPlaybookGate() })
    const second = yield* GeminiMcp.open(turn((call) => Effect.sync((): Settlement => {
      calls.push({ owner: "second", call })
      return { result: { type: "text", value: "second" } }
    }), [definition("echo")], "ses_mcp_second"), { governed: ExecutionHost.governedPlaybookGate() })
    const a = yield* connect(first.descriptor)
    const b = yield* connect(second.descriptor)
    yield* first.activate
    yield* second.activate
    const unauthorized = yield* Effect.promise(() => fetch(second.descriptor.url, {
      method: "POST",
      headers: {
        ...headers(first.descriptor),
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...(b.transport.sessionId ? { "Mcp-Session-Id": b.transport.sessionId } : {}),
        ...(b.transport.protocolVersion ? { "MCP-Protocol-Version": b.transport.protocolVersion } : {}),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: "foreign-token", method: "tools/call", params: { name: "echo", arguments: { text: "refused" } } }),
    }))
    expect(unauthorized.status).toBe(401)
    yield* Effect.promise(() => unauthorized.body?.cancel() ?? Promise.resolve())
    expect(calls).toEqual([])
    expect(text(yield* Effect.promise(() => a.client.callTool({ name: "echo", arguments: { text: "a" } })))).toBe("first")
    expect(text(yield* Effect.promise(() => b.client.callTool({ name: "echo", arguments: { text: "b" } })))).toBe("second")
    expect(calls.map(({ owner, call }) => ({ owner, input: call.input }))).toEqual([
      { owner: "first", input: { text: "a" } }, { owner: "second", input: { text: "b" } },
    ])
    expect(new Set(calls.map(({ call }) => call.id)).size).toBe(2)
    yield* first.receipt
    yield* second.receipt
  }))
})

function definition(name: string) {
  return ToolDefinition.make({
    name, description: `Fixture ${name}`,
    inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
  })
}

function turn(execute: Turn["execute"], tools = [definition("echo")], id = "ses_mcp_test"): Turn {
  return {
    session: {
      id: SessionSchema.ID.make(id), projectID: Project.ID.global,
      title: "MCP fixture", location: { directory: AbsolutePath.make("/fixture") },
      cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
    },
    tools, execute,
  }
}

function headers(descriptor: Descriptor) {
  return Object.fromEntries(descriptor.headers.map((header) => [header.name, header.value]))
}

function connect(descriptor: Descriptor) {
  return Effect.gen(function* () {
    const client = yield* Effect.acquireRelease(
      Effect.sync(() => new Client({ name: "gemini-mcp-fixture", version: "1.0.0" }, { capabilities: {} })),
      (owned) => Effect.promise(() => owned.close()),
    )
    const transport = new StreamableHTTPClientTransport(new URL(descriptor.url), { requestInit: { headers: headers(descriptor) } })
    yield* Effect.promise(() => client.connect(transport))
    return { client, transport }
  })
}

function text(result: Awaited<ReturnType<Client["callTool"]>>) {
  return CallToolResultSchema.parse(result).content.filter((part) => part.type === "text").map((part) => part.text).join("")
}
