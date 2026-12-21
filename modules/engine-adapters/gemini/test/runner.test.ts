import { expect } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { EventV2 } from "@orchestra/core/event"
import { AppProcess } from "@orchestra/core/process"
import { SessionV2 } from "@orchestra/core/session"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionInput } from "@orchestra/core/session/input"
import { Prompt } from "@orchestra/core/session/prompt"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { SystemContextRegistry } from "@orchestra/core/system-context/registry"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { LLMClient, LLMError, TransportReason, type LLMClientShape } from "@orchestra/llm"
import { Deferred, Effect, Exit, Fiber, Layer, Schema, Stream } from "effect"
import { GeminiHost } from "../src/host"
import { GeminiInstructionProfile } from "../src/instruction-profile"
import { GeminiTurn } from "../src/turn"
import { fixture, gone } from "./fixture/process"
import { mapping, ref } from "./fixture/selection"

const providerID = ref.providerID
const account = { observe: Effect.succeed(ExecutionHost.UNKNOWN_ACCOUNT), login: "unsupported" } as const
const privateHost = GeminiHost.make(account, providerID)
const profile = ["stream", "cancel", "session-identity", "context-delivery", "resume", "model-selection", "reasoning-selection"] as const
const observations = { spawns: 0, instructionReceipts: 0 }
// Count calls to the real process service; every spawn still uses AppProcess/Omni.
const processes = Layer.effect(AppProcess.Service, Effect.gen(function* () {
  const actual = yield* AppProcess.Service
  return AppProcess.Service.of({
    ...actual,
    spawn: (command) => Effect.suspend(() => {
      observations.spawns++
      return actual.spawn(command)
    }),
  })
})).pipe(Layer.provide(AppNodeBuilder.build(AppProcess.node)))
const id = "fixture-gemini-runner"
const stateKey = "fixtureGeminiRunner"
const seat = AgentV2.ID.make("fixture-gemini-seat")
let peer: Awaited<ReturnType<typeof fixture>> | undefined
let instructionProfile: GeminiInstructionProfile.Options | undefined
const counters = { turns: 0, native: 0, resolves: 0 }
const toolExecutions: string[] = []
let toolBarrier: { entered: Deferred.Deferred<void>; release: Deferred.Deferred<void> } | undefined

// A fixture-only, incremental witness of the existing runner port. The peer is the
// local ACP fixture, not a vendor executable or real subscription. The production
// descriptor stays unqualified; this synthetic host cannot enable any product host.
const witness: ExecutionHost.Interface = {
  id, stateKey, providerID,
  capabilities: { documented: profile, qualified: profile },
  describeModel: ({ ref: requested }) => Effect.succeed(
    requested?.providerID === ref.providerID && requested.id === ref.id && requested.variant === ref.variant
      ? { status: "ready" }
      : { status: "unsupported", reason: "host-model-unsupported" },
  ),
  stream: (turn) => Stream.unwrap(Effect.gen(function* () {
    counters.turns++
    expect(turn.tools).toEqual([])
    expect(turn.model).toEqual(ref)
    const active = peer
    if (!active) return yield* Effect.die("Fixture peer not selected")
    return GeminiTurn.stream(observeInstructionCleanup(turn, active), {
      executable: active.executable, cwd: active.directory, env: active.env, mapping, instructionProfile,
    }).pipe(
      Stream.provide(processes),
      Stream.mapError(() => new LLMError({
        module: "GeminiRunnerFixture", method: "stream", reason: new TransportReason({ message: "Fixture delivery failed" }),
      })),
    )
  })),
}

const mcpID = "fixture-gemini-mcp-runner"
const mcpStateKey = "fixtureGeminiMcpRunner"
const mcpProfile = [...profile, "orchestra-tools"] as const
const mcpGoverned = ExecutionHost.governedPlaybookGate()
const mcpWitness: ExecutionHost.Interface = {
  ...witness, id: mcpID, stateKey: mcpStateKey,
  capabilities: { documented: mcpProfile, qualified: mcpProfile },
  stream: (turn) => Stream.unwrap(Effect.gen(function* () {
    counters.turns++
    expect(turn.tools.map((tool) => tool.name)).toEqual(["echo"])
    expect(turn.model).toEqual(ref)
    const active = peer
    if (!active) return yield* Effect.die("Fixture peer not selected")
    return GeminiTurn.streamWithTools(observeInstructionCleanup(turn, active), {
      executable: active.executable, cwd: active.directory, env: active.env, mapping, instructionProfile,
    }, mcpGoverned).pipe(
      Stream.provide(processes),
      Stream.mapError(() => new LLMError({
        module: "GeminiRunnerMcpFixture", method: "stream", reason: new TransportReason({ message: "Fixture MCP delivery failed" }),
      })),
    )
  })),
}

const it = Harness.make({
  replacements: [[Database.node, Database.layerFromPath(":memory:")]],
  client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("Unexpected native preparation"),
    stream: (() => {
      counters.native++
      return Stream.die("Unexpected native fallback")
    }) as unknown as LLMClientShape["stream"],
    generate: () => Effect.die("Unexpected native generation"),
  })),
  models: SessionRunnerModel.layerWith(() => Effect.sync(() => { counters.resolves++ }).pipe(
    Effect.andThen(Effect.die("Unexpected native model resolution")),
  )),
  echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
    echo: Tool.make({
      description: "Echo text",
      input: Schema.Struct({ text: Schema.String }),
      output: Schema.Struct({ text: Schema.String }),
      toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
      execute: ({ text }) => Effect.gen(function* () {
        toolExecutions.push(text)
        const barrier = toolBarrier
        if (barrier) {
          yield* Deferred.succeed(barrier.entered, undefined)
          yield* Deferred.await(barrier.release)
        }
        return { text }
      }),
    }),
  }))),
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.succeed(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
  hosts: Layer.succeed(ExecutionHost.Service, ExecutionHost.of([privateHost, witness, mcpWitness])),
})

const setup = (engine: string) => Effect.gen(function* () {
  counters.turns = counters.native = counters.resolves = 0
  observations.spawns = 0
  observations.instructionReceipts = 0
  toolExecutions.length = 0
  toolBarrier = undefined
  peer = undefined
  instructionProfile = undefined
  yield* Harness.setup
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(seat, (agent) => {
    agent.engine = engine
    agent.mode = "all"
  }))
  const sessions = yield* SessionV2.Service
  yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seat })
  yield* sessions.switchModel({ sessionID: Harness.sessionID, model: ref })
  yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
  return sessions
})

const usePeer = (mode: string) => Effect.acquireRelease(
  Effect.promise(() => fixture(mode)),
  (owned) => Effect.promise(() => owned[Symbol.asyncDispose]()),
)

const useInstructions = (active: Awaited<ReturnType<typeof fixture>>) => Effect.gen(function* () {
  instructionProfile = active.instructionProfile
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(seat, (agent) => { agent.system = "Scoped Gemini fixture instructions" }))
})

function observeInstructionCleanup(turn: ExecutionHost.Turn, active: Awaited<ReturnType<typeof fixture>>) {
  if (!instructionProfile) return turn
  const configured = GeminiInstructionProfile.snap(instructionProfile, turn.session.id, {
    executable: active.executable, cwd: active.directory, canonical: turn.model, native: mapping.native,
  })
  return {
    ...turn,
    state: {
      get: turn.state.get,
      update: (fn: Parameters<typeof turn.state.update>[0]) => turn.state.update((current) => {
        const next = fn(current)
        const before = current as Record<string, unknown> | undefined
        const after = next as Record<string, unknown>
        if (before?.pendingDelivery !== undefined && after.pendingDelivery === undefined) {
          // Observe the real Core metadata write, not an emitted terminal or a helper receipt.
          expect(existsSync(configured.file)).toBe(false)
          expect(gone(Number(readFileSync(active.env.FIXTURE_PID_FILE, "utf8")))).toBe(true)
          observations.instructionReceipts++
        }
        return next
      }),
    },
  }
}

it.live.skipIf(process.platform !== "linux")("Gemini real runner updates the owned rule source on exact cold resume and joins cleanup before acknowledgment", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const sessions = yield* setup(id)
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const active = yield* usePeer("normal")
  peer = active
  yield* useInstructions(active)
  yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
  const originalEnv = { ...active.env }
  const projectRules = path.join(active.directory, "AGENTS.md")
  yield* Effect.promise(() => writeFile(projectRules, "Independent project rules remain unchanged"))
  const agents = yield* AgentV2.Service
  const registry = yield* SystemContextRegistry.Service
  const context = { value: "version-a" }
  const key = SystemContext.Key.make("fixture/gemini-instructions")
  yield* registry.register({ key, load: Effect.succeed(SystemContext.make({
    key, codec: Schema.String, load: Effect.sync(() => context.value),
    baseline: (value) => `GEMINI_BASELINE:${value}`,
    update: (previous, value) => `GEMINI_DELTA:${previous}->${value}`,
  })) })
  yield* agents.transform((draft) => draft.update(seat, (agent) => { agent.system = "GEMINI_SEAT:first" }))
  const first = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "First isolated Gemini input" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const initial = (yield* Effect.promise(active.profiles))[0]!
  expect(initial.text).toContain("GEMINI_SEAT:first")
  expect(initial.text).toContain("GEMINI_BASELINE:version-a")
  expect(initial.text).not.toContain("GEMINI_DELTA:")
  expect(existsSync(initial.file)).toBe(false)
  const saved = yield* state.get
  expect(saved).toMatchObject({ instructionProfile: expect.stringMatching(/^[a-f0-9]{64}$/) })
  expect(saved).not.toHaveProperty("pendingDelivery")
  expect(observations.instructionReceipts).toBe(1)

  context.value = "version-b"
  yield* agents.transform((draft) => draft.update(seat, (agent) => { agent.system = "GEMINI_SEAT:updated" }))
  const second = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Second isolated Gemini input" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const refreshed = (yield* Effect.promise(active.profiles))[1]!
  expect(refreshed.file).toBe(initial.file)
  expect(refreshed.text).toContain("GEMINI_SEAT:updated")
  expect(refreshed.text).not.toContain("GEMINI_SEAT:first")
  expect(refreshed.text).toContain("GEMINI_BASELINE:version-a")
  expect(refreshed.text).toContain("GEMINI_DELTA:version-a->version-b")

  // Every cold process needs the complete current projection even after its delta was acknowledged.
  const third = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Retain current Gemini context" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const profiles = yield* Effect.promise(active.profiles)
  expect(profiles).toHaveLength(3)
  expect(profiles[2]!.text).toBe(refreshed.text)
  expect(profiles.every((entry) => entry.file === initial.file && entry.cwd === active.directory && !existsSync(entry.file))).toBe(true)
  expect(profiles.map((entry) => entry.args)).toEqual(Array.from({ length: 3 }, () => ["acp", "--add-dir", initial.directory]))
  expect(profiles.map((entry) => entry.sessionId)).toEqual(Array.from({ length: 3 }, () => "fixture-process-conversation"))
  expect(yield* Effect.promise(() => readFile(projectRules, "utf8"))).toBe("Independent project rules remain unchanged")
  expect(active.env).toEqual(originalEnv)
  const requests = yield* Effect.promise(active.requests)
  expect(requests.filter((request) => request.method === "session/new" || request.method === "session/resume")
    .map((request) => [request.method, request.params.cwd, request.params.sessionId])).toEqual([
    ["session/new", active.directory, undefined],
    ["session/resume", active.directory, "fixture-process-conversation"],
    ["session/resume", active.directory, "fixture-process-conversation"],
  ])
  const prompts = requests.filter((request) => request.method === "session/prompt")
  expect(prompts.map((request) => JSON.parse(request.params.prompt[0].text).history
    .filter((entry: { type: string }) => entry.type === "user").map((entry: { id: string }) => entry.id)))
    .toEqual([[first.id], [second.id], [third.id]])
  for (const request of prompts) {
    const envelope = JSON.parse(request.params.prompt[0].text)
    expect(envelope).not.toHaveProperty("seatInstructions")
    expect(envelope).not.toHaveProperty("context")
    expect(request.params.prompt[0].text).not.toContain("GEMINI_")
  }
  const pids = yield* Effect.promise(active.pids)
  expect(new Set(pids).size).toBe(3)
  expect(pids.every(gone)).toBe(true)
  expect(observations).toEqual({ spawns: 3, instructionReceipts: 3 })
  expect((yield* state.get) as { instructionProfile: string }).toMatchObject({ instructionProfile: (saved as { instructionProfile: string }).instructionProfile })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  expect(yield* ExecutionHost.state(db, Harness.sessionID, GeminiHost.STATE_KEY).get).toBeUndefined()
}), 60_000)

;([true, false] as const).forEach((initiallyEnabled) => {
  it.live.skipIf(process.platform !== "linux")(`Gemini existing conversation refuses instruction profile changes (initially ${initiallyEnabled ? "enabled" : "disabled"})`, () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const sessions = yield* setup(id)
    const { db } = yield* Database.Service
    const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
    const active = yield* usePeer("normal")
    peer = active
    if (initiallyEnabled) yield* useInstructions(active)
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Bind the native Gemini conversation" }), resume: false })
    yield* sessions.resume(Harness.sessionID)
    const saved = yield* state.get
    const requests = yield* Effect.promise(active.requests)
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Keep the instruction source identity" }), resume: false })
    const replacements = initiallyEnabled
      ? [undefined, { root: `${active.instructionProfile.root}-changed` }]
      : [active.instructionProfile]
    for (const replacement of replacements) {
      instructionProfile = replacement
      expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
      expect(yield* state.get).toEqual(saved)
      expect(yield* Effect.promise(active.requests)).toEqual(requests)
      expect(observations.spawns).toBe(1)
      expect(existsSync(`${active.instructionProfile.root}-changed`)).toBe(false)
    }
    expect(gone(yield* Effect.promise(active.pid))).toBe(true)
  }), 60_000)
})

;(["24,000-byte", "include", "file-reference"] as const).forEach((failure) => {
  it.live.skipIf(process.platform !== "linux")(`Gemini ${failure} rule refusal occurs before process creation or uncertain handoff`, () => Effect.gen(function* () {
    const sessions = yield* setup(id)
    const { db } = yield* Database.Service
    const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
    const active = yield* usePeer("normal")
    peer = active
    yield* useInstructions(active)
    const agents = yield* AgentV2.Service
    yield* agents.transform((draft) => draft.update(seat, (agent) => {
      agent.system = failure === "24,000-byte" ? "é".repeat(12_001)
        : failure === "include" ? "@[rules](../shared.md)" : "Read @src/config.ts"
    }))
    const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Preserve this Gemini input" }), resume: false })
    expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
    expect(yield* state.get).toBeUndefined()
    expect(observations).toEqual({ spawns: 0, instructionReceipts: 0 })
    expect(existsSync(active.instructionProfile.root)).toBe(false)
    expect(existsSync(active.env.FIXTURE_PID_FILE)).toBe(false)
    expect(yield* SessionInput.find(db, input.id)).toMatchObject({ id: input.id })
  }), 30_000)
})

it.live.skipIf(process.platform !== "linux")("real runner settles the ACP peer's MCP call once and returns its Core result", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const sessions = yield* setup(mcpID)
  const { db } = yield* Database.Service
  const events = yield* EventV2.Service
  const active = yield* usePeer("mcp")
  peer = active
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Use the scoped Core echo tool" }), resume: false })
  yield* sessions.resume(Harness.sessionID)

  expect(toolExecutions).toEqual(["fixture mcp echo"])
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  const contents = messages.flatMap((message) => message.type === "assistant" ? message.content : [])
  const tools = contents.filter((part) => part.type === "tool")
  expect(tools).toHaveLength(1)
  expect(tools[0]).toMatchObject({
    name: "echo", state: { status: "completed" },
    provider: { executed: true, metadata: { orchestra: { executor: "orchestra" } } },
  })
  expect(tools[0]?.id).not.toBe("fixture-acp-observation")
  const through = yield* EventV2.latestSequence(db, Harness.sessionID)
  const persisted = yield* events.durable({ aggregateID: Harness.sessionID }).pipe(
    Stream.takeUntil((event) => event.durable?.seq === through), Stream.runCollect,
  )
  const settlements = persisted.filter((event) => event.type === SessionEvent.Tool.Called.type || event.type === SessionEvent.Tool.Success.type || event.type === SessionEvent.Tool.Failed.type)
  expect(settlements.map((event) => event.type)).toEqual([SessionEvent.Tool.Called.type, SessionEvent.Tool.Success.type])
  expect(settlements.map((event) => event.data)).toEqual([
    expect.objectContaining({ callID: tools[0]?.id, tool: "echo", input: { text: "fixture mcp echo" } }),
    expect.objectContaining({ callID: tools[0]?.id, structured: { text: "fixture mcp echo" } }),
  ])
  expect(contents.filter((part) => part.type === "text").map((part) => part.text)).toEqual(["MCP reply: fixture mcp echo"])
  expect(messages.filter((message) => message.type === "assistant" && message.finish === "stop")).toHaveLength(1)
  expect((yield* SessionInput.find(db, input.id))?.promotedSeq).toEqual(expect.any(Number))
  const state = yield* ExecutionHost.state(db, Harness.sessionID, mcpStateKey).get
  expect(state).toMatchObject({ sessionId: "fixture-process-conversation", delivery: { version: 1, through: expect.any(Number), exceptions: [] } })
  expect(state).not.toHaveProperty("pendingDelivery")
  const requests = yield* Effect.promise(active.requests)
  expect(requests.map((request) => request.method)).toEqual(["initialize", "session/new", "session/prompt"])
  expect(requests[1].params.mcpServers).toHaveLength(1)
  expect(requests[1].params.mcpServers[0]).toMatchObject({ type: "http", name: "orchestra" })
  expect(gone(yield* Effect.promise(active.pid))).toBe(true)
  expect(observations.spawns).toBe(1)
  expect(counters).toEqual({ turns: 1, native: 0, resolves: 0 })
  expect(yield* ExecutionHost.state(db, Harness.sessionID, GeminiHost.STATE_KEY).get).toBeUndefined()
}), 60_000)

it.live.skipIf(process.platform !== "linux")("real runner waits for an admitted MCP settlement before acknowledging the ACP terminal", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const sessions = yield* setup(mcpID)
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, mcpStateKey)
  const active = yield* usePeer("mcp-terminal")
  peer = active
  yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
  const entered = yield* Deferred.make<void>()
  const release = yield* Deferred.make<void>()
  toolBarrier = { entered, release }
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Settle the admitted tool before acknowledging" }), resume: false })
  const running = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
  yield* Deferred.await(entered).pipe(Effect.timeout("10 seconds"))
  yield* Effect.promise(active.release)
  yield* Effect.gen(function* () {
    while (!existsSync(`${active.env.FIXTURE_RELEASE}.sealed`)) yield* Effect.sleep("5 millis")
  }).pipe(Effect.timeout("10 seconds"))

  // The peer has observed the sealed MCP endpoint, so the ACP terminal was consumed while Core is retained.
  const pending = yield* state.get
  expect(structuredClone(pending)).toMatchObject({ sessionId: "fixture-process-conversation", pendingDelivery: expect.any(String) })
  expect(pending).not.toHaveProperty("delivery")
  expect((yield* sessions.messages({ sessionID: Harness.sessionID })).some((message) => message.type === "assistant" && message.finish === "stop")).toBe(false)
  expect((yield* sessions.active).has(Harness.sessionID)).toBe(true)
  expect(toolExecutions).toEqual(["fixture mcp echo"])

  yield* Deferred.succeed(release, undefined)
  expect(Exit.isSuccess(yield* Fiber.join(running))).toBe(true)
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  const tools = messages.flatMap((message) => message.type === "assistant" ? message.content : []).filter((part) => part.type === "tool")
  expect(tools).toHaveLength(1)
  expect(tools[0]).toMatchObject({ name: "echo", state: { status: "completed" } })
  expect(messages.filter((message) => message.type === "assistant" && message.finish === "stop")).toHaveLength(1)
  expect(yield* state.get).toMatchObject({ sessionId: "fixture-process-conversation", delivery: { version: 1, through: expect.any(Number), exceptions: [] } })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  expect((yield* SessionInput.find(db, input.id))?.promotedSeq).toEqual(expect.any(Number))
  expect(toolExecutions).toEqual(["fixture mcp echo"])
  expect(gone(yield* Effect.promise(active.pid))).toBe(true)
  expect(observations.spawns).toBe(1)
  expect(counters).toEqual({ turns: 1, native: 0, resolves: 0 })
}), 60_000)

it.live.skipIf(process.platform !== "linux")("real runner persists Gemini fixture delivery and resumes the same conversation without replay", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const sessions = yield* setup(id)
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const first = yield* usePeer("select")
  peer = first
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "First runner prompt" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect((yield* SessionInput.find(db, input.id))?.promotedSeq).toEqual(expect.any(Number))
  const firstState = yield* state.get
  expect(firstState).toMatchObject({
    sessionId: "fixture-process-conversation", delivery: { version: 1, through: expect.any(Number), exceptions: [] },
  })
  expect(firstState).not.toHaveProperty("pendingDelivery")
  const firstRequests = yield* Effect.promise(first.requests)
  expect(firstRequests.map((request) => request.method)).toEqual(["initialize", "session/new", "session/set_config_option", "session/set_config_option", "session/prompt"])
  expect(firstRequests.slice(2, 4).map((request) => request.params)).toEqual([
    { sessionId: "fixture-process-conversation", configId: "model-selector", value: "fixture-pro" },
    { sessionId: "fixture-process-conversation", configId: "thinking-selector", value: "high" },
  ])
  const firstPrompt = JSON.parse(firstRequests[4].params.prompt[0].text)
  expect(firstPrompt.history).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: input.id, text: "First runner prompt" }),
  ]))
  expect(gone(yield* Effect.promise(first.pid))).toBe(true)

  const second = yield* usePeer("normal")
  peer = second
  const next = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Second runner prompt" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect((yield* SessionInput.find(db, next.id))?.promotedSeq).toEqual(expect.any(Number))
  const secondRequests = yield* Effect.promise(second.requests)
  expect(secondRequests.map((request) => request.method)).toEqual(["initialize", "session/resume", "session/prompt"])
  expect(secondRequests[1].params.sessionId).toBe("fixture-process-conversation")
  const secondPrompt = JSON.parse(secondRequests[2].params.prompt[0].text)
  expect(secondPrompt.history.filter((message: { type: string }) => message.type === "user").map((message: { id: string }) => message.id)).toEqual([next.id])
  expect(yield* state.get).toMatchObject({ sessionId: "fixture-process-conversation", delivery: { exceptions: [] } })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  expect(messages.flatMap((message) => message.type === "assistant" ? message.content : [])
    .filter((part) => part.type === "text").map((part) => part.text)).toEqual(["fixture answer", "fixture answer"])
  expect(gone(yield* Effect.promise(second.pid))).toBe(true)
  expect(counters).toEqual({ turns: 2, native: 0, resolves: 0 })
  expect(yield* ExecutionHost.state(db, Harness.sessionID, GeminiHost.STATE_KEY).get).toBeUndefined()
}), 60_000)

it.live.skipIf(process.platform !== "linux")("real runner keeps the Gemini instruction file while text is live and closes it before the terminal receipt", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const sessions = yield* setup(id)
  const { db } = yield* Database.Service
  const events = yield* EventV2.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const active = yield* usePeer("hold")
  peer = active
  yield* useInstructions(active)
  yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
  // Acquire the actual Core subscription before starting the runner. The barrier is not the
  // adapter's emit callback; Text.Delta is live publication, while Text.Ended is durable.
  const published = yield* Stream.toPull(events.subscribe(SessionEvent.Text.Delta).pipe(
    Stream.filter((event) => event.data.sessionID === Harness.sessionID),
  ))
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Publish before the terminal" }), resume: false })
  const running = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
  const partial = yield* published.pipe(Effect.timeout("10 seconds"))
  expect(partial.map((event) => event.data.delta)).toEqual(["fixture answer"])
  const source = (yield* Effect.promise(active.profiles))[0]!
  expect(existsSync(source.file)).toBe(true)
  expect(observations.instructionReceipts).toBe(0)
  expect((yield* sessions.active).has(Harness.sessionID)).toBe(true)
  expect(gone(yield* Effect.promise(active.pid))).toBe(false)
  expect(yield* state.get).toMatchObject({ sessionId: "fixture-process-conversation", pendingDelivery: expect.any(String) })
  expect(yield* state.get).not.toHaveProperty("delivery")
  expect((yield* sessions.messages({ sessionID: Harness.sessionID }))
    .some((message) => message.type === "assistant" && message.finish === "stop")).toBe(false)

  yield* Effect.promise(active.release)
  expect(Exit.isSuccess(yield* Fiber.join(running))).toBe(true)
  expect(existsSync(source.file)).toBe(false)
  expect(observations.instructionReceipts).toBe(1)
  expect((yield* SessionInput.find(db, input.id))?.promotedSeq).toEqual(expect.any(Number))
  expect(yield* state.get).toMatchObject({
    sessionId: "fixture-process-conversation", delivery: { version: 1, through: expect.any(Number), exceptions: [] },
  })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  expect(messages.flatMap((message) => message.type === "assistant" ? message.content : [])
    .filter((part) => part.type === "text").map((part) => part.text)).toEqual(["fixture answer continued"])
  expect(messages.filter((message) => message.type === "assistant" && message.finish === "stop")).toHaveLength(1)
  expect(gone(yield* Effect.promise(active.pid))).toBe(true)
  expect((yield* Effect.promise(active.requests)).map((request) => request.method))
    .toEqual(["initialize", "session/new", "session/prompt"])
  expect(observations.spawns).toBe(1)
  expect(counters).toEqual({ turns: 1, native: 0, resolves: 0 })
  expect(yield* ExecutionHost.state(db, Harness.sessionID, GeminiHost.STATE_KEY).get).toBeUndefined()
}), 60_000)

;(["exit", "cancel"] as const).forEach((mode) => {
  it.live.skipIf(process.platform !== "linux")(`real runner cleans the Gemini rule source after peer ${mode} and preserves uncertain delivery without replay`, () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const sessions = yield* setup(id)
    const { db } = yield* Database.Service
    const events = yield* EventV2.Service
    const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
    const active = yield* usePeer(mode)
    peer = active
    yield* useInstructions(active)
    // Register after the fixture so exceptional test cleanup joins the runner before removing its files.
    yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
    const published = yield* Stream.toPull(events.subscribe(SessionEvent.Text.Delta).pipe(
      Stream.filter((event) => event.data.sessionID === Harness.sessionID),
    ))
    const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Uncertain runner prompt" }), resume: false })
    const running = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
    if (mode === "cancel") {
      // The Core has published the partial response while the peer still holds its terminal.
      const partial = yield* published.pipe(Effect.timeout("10 seconds"))
      expect(partial.map((event) => event.data.delta)).toEqual(["fixture answer"])
      expect((yield* Effect.promise(active.profiles)).every((entry) => existsSync(entry.file))).toBe(true)
      expect(gone(yield* Effect.promise(active.pid))).toBe(false)
      expect((yield* sessions.active).has(Harness.sessionID)).toBe(true)
      const handed = yield* state.get
      expect(handed).toMatchObject({ sessionId: "fixture-process-conversation", pendingDelivery: expect.any(String) })
      yield* sessions.interrupt(Harness.sessionID)
      expect((yield* sessions.active).has(Harness.sessionID)).toBe(false)
      expect(yield* state.get).toEqual(handed)
    }
    const failed = yield* Fiber.join(running)
    expect(Exit.isFailure(failed)).toBe(true)
    expect((yield* Effect.promise(active.profiles)).every((entry) => !existsSync(entry.file))).toBe(true)
    expect(observations.instructionReceipts).toBe(0)
    expect((yield* SessionInput.find(db, input.id))?.promotedSeq).toEqual(expect.any(Number))
    const pending = yield* state.get
    expect(pending).toMatchObject({ sessionId: "fixture-process-conversation", pendingDelivery: expect.any(String) })
    expect(pending).not.toHaveProperty("delivery")
    expect(pending).not.toHaveProperty("delivered")
    const pid = yield* Effect.promise(active.pid)
    expect(gone(pid)).toBe(true)
    const requests = yield* Effect.promise(active.requests)
    expect(requests.map((request) => request.method)).toEqual(["initialize", "session/new", "session/prompt"])
    const prompt = JSON.parse(requests[2].params.prompt[0].text)
    expect(prompt.history.filter((message: { type: string }) => message.type === "user").map((message: { id: string }) => message.id)).toEqual([input.id])
    expect(observations.spawns).toBe(1)

    const next = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Retain the next runner prompt" }), resume: false })
    const refused = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
    expect(Exit.isFailure(refused)).toBe(true)
    // Inbox promotion is not a vendor acknowledgment: the next input remains durable but is never sent.
    expect(yield* SessionInput.find(db, next.id)).toMatchObject({ id: next.id, prompt: { text: "Retain the next runner prompt" } })
    expect(yield* state.get).toEqual(pending)
    expect(yield* Effect.promise(active.requests)).toEqual(requests)
    expect(yield* Effect.promise(active.pid)).toBe(pid)
    expect(observations.spawns).toBe(1)
    const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
    expect(messages.flatMap((message) => message.type === "assistant" ? message.content : [])
      .filter((part) => part.type === "text").map((part) => part.text)).toEqual(mode === "cancel" ? ["fixture answer"] : [])
    expect(messages.some((message) => message.type === "assistant" && message.finish === "stop")).toBe(false)
    expect(counters).toEqual({ turns: 2, native: 0, resolves: 0 })
    expect(yield* ExecutionHost.state(db, Harness.sessionID, GeminiHost.STATE_KEY).get).toBeUndefined()
  }), 60_000)
})

it.live("the actual unqualified Gemini descriptor keeps the input pending in the real runner", () => Effect.gen(function* () {
  const sessions = yield* setup(GeminiHost.ID)
  const { db } = yield* Database.Service
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Keep this input pending" }), resume: false })
  const exit = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit)
  expect(Exit.isFailure(exit)).toBe(true)
  expect((yield* SessionInput.find(db, input.id))?.promotedSeq).toBeUndefined()
  expect((yield* sessions.messages({ sessionID: Harness.sessionID })).filter((message) => message.type === "user")).toEqual([])
  expect(yield* ExecutionHost.state(db, Harness.sessionID, GeminiHost.STATE_KEY).get).toBeUndefined()
  expect(counters).toEqual({ turns: 0, native: 0, resolves: 0 })
}), 30_000)
