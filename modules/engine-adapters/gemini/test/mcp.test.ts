import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js"
import { AgentV2 } from "@orchestra/core/agent"
import { Project } from "@orchestra/core/project"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionMessage } from "@orchestra/core/session/message"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionSchema } from "@orchestra/core/session/schema"
import { MaestroArsenal } from "@orchestra/core/tool/maestro-arsenal"
import { Tool } from "@orchestra/core/tool/tool"
import { ToolDefinition, ToolOutput } from "@orchestra/llm"
import { DateTime, Deferred, Effect, Exit, Fiber, Schema, Scope } from "effect"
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

// Real local MCP transport, native Tool schemas and Arsenal handlers. Only the
// caller's Session, roster attestation, permission floor and Turn settlement glue
// are fixtures. No provider, persisted Session, Task dispatch or check execution.
test("Gemini MCP preserves scoped planning handoff bytes and refuses cross-session receipt reuse", async () => {
  const { describe, execute } = MaestroArsenal.names
  const agent = AgentV2.ID.make("archie")
  const projectID = Project.ID.make("a".repeat(40))
  const calls: string[] = []
  const grant = { enabled: true }
  const completed: string[] = []
  // applicationTools binds one makeHandlers receipt cache across these turns.
  const tools = MaestroArsenal.applicationTools((context) => Effect.succeed<MaestroArsenal.Host>({
    directory: "/fixture", stateDirectory: "/fixture-state", projectID,
    nativeMaestro: false, nativeUpstream: context.agent === agent,
    ask: (action, resources) => grant.enabled && (action === describe || action === execute) &&
      resources.length === 1 && ["plan-handoff", "plan-proof-map"].includes(resources[0])
      ? Effect.void : Effect.fail(new Tool.Failure({ message: "Outside planning fixture scope" })),
    authorize: () => Effect.die("Unexpected effect in pure planning operation"),
    outputBudget: () => Effect.succeed({ maxLines: 1000, maxBytes: 32768 }),
    afterExecute: (name) => Effect.sync(() => { completed.push(name) }),
  }))
  const definitions = [Tool.definition(describe, tools[describe]), Tool.definition(execute, tools[execute])]
  const planning = (id: string): Turn => {
    const current = turn((call) => {
      calls.push(call.id)
      if (call.name !== describe && call.name !== execute) return Effect.die("Tool was not offered")
      return Tool.settle(tools[call.name], { type: "tool-call", ...call }, {
        sessionID: SessionSchema.ID.make(id), agent,
        assistantMessageID: SessionMessage.ID.make("msg_planning"), toolCallID: call.id,
      }).pipe(Effect.match({
        onFailure: (error): Settlement => ({ result: { type: "error", value: error.message } }),
        onSuccess: (output): Settlement => ({ result: ToolOutput.toResultValue(output), output }),
      }))
    }, definitions, id)
    return { ...current, session: { ...current.session, projectID } }
  }

  const demand = {
    target: "task", coverage: "complete", baselineSha: "a".repeat(40),
    goal: "Preserve exports.", exclusions: "No API changes.", reads: ["labels.mjs"], writes: ["export.mjs"],
    items: [{ id: "AC-1", source: "spec:1", instruction: "Preserve café labels.", test: "node labels.mjs" }],
    slices: [{
      id: "labels", title: "Normalize labels", reads: ["labels.mjs"], writes: ["export.mjs"], covers: ["AC-1"],
      inputs: [], output: { id: "rows", description: "Normalized records" }, stop: "Report divergent labels.",
    }],
  }
  const envelope = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
    content: Schema.Array(Schema.Struct({ type: Schema.Literal("text"), text: Schema.String })),
  })))
  const proposal = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
    scope: Schema.Literal("proposal-only"), target: Schema.Literal("task"),
    artifact: Schema.String, sha256: Schema.String, identity: Schema.Literal("unknown"),
    links: Schema.Array(Schema.Struct({ item: Schema.String, instruction: Schema.String })),
  })))
  const digest = (body: string) => createHash("sha256").update(body, "utf8").digest("hex")
  await run(Effect.gen(function* () {
    const options = { governed: ExecutionHost.governedPlaybookGate() }
    const active = planning("ses_planning")
    const owner = yield* GeminiMcp.open(active, options)
    const { client } = yield* connect(owner.descriptor)
    const invoke = (name: string, args: Record<string, unknown>, refused = false) => Effect.promise(async () => {
      const result = await client.callTool({ name, arguments: args })
      expect(result.isError === true).toBe(refused)
      return text(result)
    })
    yield* owner.activate
    expect((yield* Effect.promise(() => client.listTools())).tools.map((item) => item.name)).toEqual([describe, execute])
    const compose = { name: "plan-handoff", arguments: demand }
    expect(yield* invoke(execute, compose, true)).toContain("Describe this Arsenal capability")
    expect(yield* invoke(describe, { name: "plan-wind-tunnel" }, true)).toContain("Outside planning fixture scope")
    const descriptor = Schema.decodeUnknownSync(Schema.UnknownFromJsonString)
    expect(descriptor(yield* invoke(describe, { name: compose.name }))).toMatchObject({ name: compose.name, effects: [] })
    const packet = proposal(envelope(yield* invoke(execute, compose)).content[0].text)
    expect(packet.artifact).toContain("[AC-1] Preserve café labels.")
    expect(packet.links).toEqual([{ item: "AC-1", instruction: "[AC-1] Preserve café labels." }])
    expect(packet.sha256).toBe(digest(packet.artifact))
    expect(Buffer.byteLength(packet.artifact)).toBeGreaterThan(packet.artifact.length)

    const proof = (artifact: string) => ({
      name: "plan-proof-map", arguments: {
        artifact, target: packet.target, coverage: demand.coverage, links: packet.links, expectedSha256: packet.sha256,
        items: demand.items.map(({ id, test }) => ({ id, test })),
      },
    })
    expect(yield* invoke(execute, proof(packet.artifact), true)).toContain("Describe this Arsenal capability")
    expect(descriptor(yield* invoke(describe, { name: "plan-proof-map" }))).toMatchObject({ name: "plan-proof-map", effects: [] })
    const inspect = (artifact: string) => invoke(execute, proof(artifact)).pipe(
      Effect.map((body) => descriptor(envelope(body).content[0].text)),
    )
    expect(yield* inspect(packet.artifact)).toEqual({
      scope: "declaration-only", target: "task", coverage: "complete", sha256: packet.sha256, identity: "matched",
      rows: [{ id: "AC-1", instruction: "quoted", oracle: "quoted" }],
    })
    const changed = packet.artifact.replace("café", "cafe")
    expect(yield* inspect(changed)).toEqual({
      scope: "declaration-only", target: "task", coverage: "complete", sha256: digest(changed), identity: "stale",
      rows: [{ id: "AC-1", instruction: "absent", oracle: "unassociated" }],
    })
    // An existing describe receipt cannot replace a current permission.
    grant.enabled = false
    expect(yield* invoke(execute, proof(packet.artifact), true)).toContain("Outside planning fixture scope")
    grant.enabled = true
    yield* owner.receipt

    const other = yield* GeminiMcp.open(planning("ses_other_planning"), options)
    const second = yield* connect(other.descriptor)
    yield* other.activate
    const request = { name: execute, arguments: proof(packet.artifact) }
    const rejected = yield* Effect.promise(() => second.client.callTool(request))
    expect(rejected.isError).toBe(true)
    expect(text(rejected)).toContain("Describe this Arsenal capability")
    yield* other.receipt

    const terminal = yield* GeminiMcp.open({ ...active, terminal: true }, options)
    const third = yield* connect(terminal.descriptor)
    yield* terminal.activate
    expect((yield* Effect.promise(() => third.client.listTools())).tools).toEqual([])
    expect((yield* Effect.promise(() => third.client.callTool(request))).isError).toBe(true)
    yield* terminal.receipt
    expect(calls).toHaveLength(10)
    expect(new Set(calls).size).toBe(10)
    expect(completed).toEqual(["plan-handoff", "plan-proof-map", "plan-proof-map"])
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
