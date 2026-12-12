import { expect } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises"
import { createHash } from "node:crypto"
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
import { SystemContext, SystemContextRegistry } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { LLMClient, LLMError, TransportReason, type LLMClientShape } from "@orchestra/llm"
import { Deferred, Effect, Exit, Fiber, Layer, Schema, Stream } from "effect"
import { ZCodeHost } from "../src/host"
import { ZCodeInstructionProfile } from "../src/instruction-profile"
import { ZCodeTurn } from "../src/turn"
import { native, options, ref, sessionId, uuid } from "./fixture/delivery"
import { processGone, transportFixture, type RecordedRequest } from "./fixture/transport"

const id = "fixture-zcode-transport"
const stateKey = "fixtureZCodeTransport"
const seat = AgentV2.ID.make("fixture-zcode-transport-seat")
const profile = ["stream", "cancel", "session-identity", "context-delivery", "resume", "model-selection", "reasoning-selection", "orchestra-tools"] as const
const counters = { turns: 0, native: 0, resolves: 0, spawns: 0, toolFinalizers: 0 }
const transportErrors: string[] = []
const invocation = { invalidWorkspaceKey: false, textOnly: false, terminal: false, expectedTools: ["echo"] }
const executions: string[] = []
const governed = ExecutionHost.governedPlaybookGate()
let peer: Awaited<ReturnType<typeof transportFixture>> | undefined
let barrier: { entered: Deferred.Deferred<void>; release: Deferred.Deferred<void> } | undefined
let instructionProfile: ZCodeInstructionProfile.Options | undefined

const processes = Layer.effect(AppProcess.Service, Effect.gen(function* () {
  const actual = yield* AppProcess.Service
  return AppProcess.Service.of({
    ...actual,
    spawn: (command) => Effect.suspend(() => {
      counters.spawns++
      return actual.spawn(command)
    }),
  })
})).pipe(Layer.provide(AppNodeBuilder.build(AppProcess.node)))

// Only this test registry admits the scripted peer. The real GLM descriptor remains unqualified.
const witness: ExecutionHost.Interface = {
  id, stateKey, providerID: ref.providerID,
  capabilities: { documented: profile, qualified: profile },
  describeModel: ({ ref: requested }) => Effect.succeed(
    requested?.providerID === ref.providerID && requested.id === ref.id && requested.variant === ref.variant
      ? { status: "ready" }
      : { status: "unsupported", reason: "host-model-unsupported" },
  ),
  stream: (turn) => Stream.unwrap(Effect.gen(function* () {
    counters.turns++
    expect(turn.tools.map((tool) => tool.name)).toEqual(invocation.expectedTools)
    expect(turn.terminal === true).toBe(invocation.terminal)
    expect(turn.model).toEqual(ref)
    const active = peer
    if (!active) return yield* Effect.die("The GLM peer was not selected")
    const stored = yield* turn.state.get
    const requested = {
      ...options(counters.turns, stored === undefined),
      workspace: { workspacePath: active.directory, workspaceKey: invocation.invalidWorkspaceKey ? "unsupported-local-identity" : active.directory },
      executable: active.executable, cwd: active.directory, env: active.env,
      ...(instructionProfile ? { instructionProfile } : {}),
    }
    return (invocation.textOnly ? ZCodeTurn.stream(turn, requested) : ZCodeTurn.streamWithTools(turn, requested, governed)).pipe(
      Stream.provide(processes),
      Stream.mapError((error) => {
        transportErrors.push(error instanceof Error ? error.message : String(error))
        return new LLMError({
          module: "ZCodeTransportFixture", method: "stream", reason: new TransportReason({ message: "Fixture transport failed" }),
        })
      }),
    )
  })),
}

const it = Harness.make({
  replacements: [[Database.node, Database.layerFromPath(":memory:")]],
  client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("Unexpected native preparation"),
    stream: (() => { counters.native++; return Stream.die("Unexpected native fallback") }) as unknown as LLMClientShape["stream"],
    generate: () => Effect.die("Unexpected native generation"),
  })),
  models: SessionRunnerModel.layerWith(() => Effect.sync(() => { counters.resolves++ }).pipe(
    Effect.andThen(Effect.die("Unexpected native model resolution")),
  )),
  echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
    echo: Tool.make({
      description: "Echo the requested text",
      input: Schema.Struct({ text: Schema.String }),
      output: Schema.Struct({ text: Schema.String }),
      toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
      execute: ({ text }) => Effect.gen(function* () {
        executions.push(text)
        const owned = barrier
        if (owned) {
          yield* Deferred.succeed(owned.entered, undefined)
          yield* Deferred.await(owned.release)
        }
        return { text }
      }).pipe(Effect.ensuring(Effect.sync(() => { counters.toolFinalizers++ }))),
    }),
  }))),
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.succeed(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
  hosts: Layer.succeed(ExecutionHost.Service, ExecutionHost.of([witness])),
})

const setup = (mode: string) => Effect.gen(function* () {
  counters.turns = counters.native = counters.resolves = counters.spawns = counters.toolFinalizers = 0
  transportErrors.length = 0
  invocation.invalidWorkspaceKey = false
  invocation.textOnly = mode === "text-only"
  invocation.terminal = mode === "terminal"
  invocation.expectedTools = invocation.terminal ? [] : ["echo"]
  executions.length = 0
  barrier = undefined
  instructionProfile = undefined
  peer = undefined
  yield* Harness.setup
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(seat, (agent) => {
    agent.engine = id
    agent.mode = "all"
    agent.permissions = []
    delete agent.system
    delete agent.steps
    if (mode === "terminal") agent.steps = 1
  }))
  const sessions = yield* SessionV2.Service
  yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seat })
  yield* sessions.switchModel({ sessionID: Harness.sessionID, model: ref })
  const active = yield* Effect.acquireRelease(
    Effect.promise(() => transportFixture(mode)),
    (owned) => Effect.promise(() => owned[Symbol.asyncDispose]()),
  )
  peer = active
  // Join the real runner before deleting the peer's control files, also after assertion failures.
  yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
  return { sessions, active }
})

it.live.skipIf(process.platform !== "linux")("GLM isolated profile preserves canonical context and removes both owned sources after each turn", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("normal")
  instructionProfile = active.instructionProfile
  yield* Effect.promise(() => active.expectProfile(true))
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const agents = yield* AgentV2.Service
  const registry = yield* SystemContextRegistry.Service
  const context = { value: "version-a" }
  const key = SystemContext.Key.make("fixture/instruction-profile")
  yield* registry.register({ key, load: Effect.succeed(SystemContext.make({
    key, codec: Schema.String, load: Effect.sync(() => context.value),
    baseline: (value) => `CANONICAL_BASELINE:${value}`,
    update: (previous, value) => `CANONICAL_DELTA:${previous}->${value}`,
  })) })
  yield* agents.transform((draft) => draft.update(seat, (agent) => { agent.system = "CANONICAL_SEAT:first" }))

  const first = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "First isolated instructions" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const initial = (yield* Effect.promise(active.profiles))[0]!
  expect(initial.text).toContain("CANONICAL_SEAT:first")
  expect(initial.text).toContain("CANONICAL_BASELINE:version-a")
  expect(initial.text).not.toContain("CANONICAL_DELTA:")
  expect(existsSync(initial.file)).toBe(false)
  const saved = yield* state.get
  expect(saved).toMatchObject({ instructionProfile: expect.stringMatching(/^[a-f0-9]{64}$/) })
  expect(saved).not.toHaveProperty("pendingDelivery")

  context.value = "version-b"
  yield* agents.transform((draft) => draft.update(seat, (agent) => { agent.system = "CANONICAL_SEAT:updated" }))
  const second = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Update isolated instructions" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const refreshed = (yield* Effect.promise(active.profiles))[1]!
  expect(refreshed.file).toBe(initial.file)
  expect(refreshed.text).toContain("CANONICAL_SEAT:updated")
  expect(refreshed.text).not.toContain("CANONICAL_SEAT:first")
  expect(refreshed.text).toContain("CANONICAL_BASELINE:version-a")
  expect(refreshed.text).toContain("CANONICAL_DELTA:version-a->version-b")
  expect(existsSync(refreshed.file)).toBe(false)

  // The next process must also receive an already-acknowledged delta, not an empty incremental fragment.
  const third = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Keep the same context on resume" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const profiles = yield* Effect.promise(active.profiles)
  expect(profiles).toHaveLength(3)
  expect(profiles.map((entry) => entry.home)).toEqual([initial.home, initial.home, initial.home])
  expect(profiles[2]!.text).toContain("CANONICAL_BASELINE:version-a")
  expect(profiles[2]!.text.split("CANONICAL_DELTA:version-a->version-b")).toHaveLength(2)
  expect(profiles[2]!.text).toContain("CANONICAL_SEAT:updated")
  expect(profiles.every((entry) => entry.cwd === active.directory && !existsSync(entry.file))).toBe(true)
  expect(profiles.every((entry) => !existsSync(path.join(entry.home, ".zcode", "cli", "config.json")))).toBe(true)
  expect(existsSync(active.instructionProfile.credentialsFile)).toBe(false)
  expect(existsSync(active.instructionProfile.builtinProviderConfig)).toBe(false)
  expect(existsSync(active.instructionProfile.personalProviderConfig)).toBe(false)
  const requests = yield* Effect.promise(active.requests)
  const commands = submitted(requests)
  expect(commands.map((entry) => entry.sessionId)).toEqual([sessionId, sessionId, sessionId])
  expect(commands.map((entry) => JSON.parse(entry.payload.text).history.filter((item: { type: string }) => item.type === "user")
    .map((item: { id: string }) => item.id))).toEqual([[first.id], [second.id], [third.id]])
  for (const command of commands) {
    const envelope = JSON.parse(command.payload.text)
    expect(envelope.format).toBe("orchestra-text-qualification-v1")
    expect(envelope).not.toHaveProperty("seatInstructions")
    expect(envelope).not.toHaveProperty("context")
    expect(command.payload.text).not.toContain("CANONICAL_")
  }
  expect((yield* state.get) as { instructionProfile: string }).toMatchObject({ instructionProfile: (saved as { instructionProfile: string }).instructionProfile })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  expect(counters.spawns).toBe(3)
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
  yield* Effect.forEach(descriptors(requests), closed)
}), 60_000)

;(["relative", "oversize", "occupied", "config-occupied"] as const).forEach((failure) => {
  it.live.skipIf(process.platform !== "linux")(`GLM ${failure} instruction profile fails before handoff and preserves input for corrected setup`, () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const { sessions, active } = yield* setup("normal")
    instructionProfile = active.instructionProfile
    yield* Effect.promise(() => active.expectProfile(true))
    const configured = ZCodeInstructionProfile.snap(active.instructionProfile, active.env, Harness.sessionID, sessionId,
      { workspacePath: active.directory, workspaceKey: active.directory })
    const { db } = yield* Database.Service
    const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
    const agents = yield* AgentV2.Service
    if (failure === "relative") instructionProfile = { ...active.instructionProfile, root: "relative-profile" }
    if (failure === "oversize") yield* agents.transform((draft) => draft.update(seat, (agent) => {
      agent.system = "é".repeat(ZCodeInstructionProfile.MAX_INSTRUCTION_BYTES / 2 + 1)
    }))
    const collision = failure === "occupied" ? { file: configured.file, text: "EXISTING_OWNER_INSTRUCTIONS" }
      : failure === "config-occupied" ? { file: configured.configFile, text: "EXISTING_OWNER_CONFIGURATION" } : undefined
    if (collision) yield* Effect.promise(async () => {
      await mkdir(path.dirname(collision.file), { recursive: true })
      await writeFile(collision.file, collision.text)
    })
    const first = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Retain this input before instruction setup" }), resume: false })
    expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
    expect(counters.turns).toBe(1)
    expect(counters.spawns).toBe(0)
    expect(yield* state.get).toBeUndefined()
    expect(yield* Effect.promise(active.profiles)).toEqual([])
    expect(existsSync(active.env.FIXTURE_PID_FILE)).toBe(false)
    expect(yield* SessionInput.find(db, first.id)).toMatchObject({ id: first.id })
    if (collision) {
      expect(yield* Effect.promise(() => readFile(collision.file, "utf8"))).toBe(collision.text)
      yield* Effect.promise(() => unlink(collision.file))
    }
    expect(existsSync(configured.file)).toBe(false)
    expect(existsSync(configured.configFile)).toBe(false)

    instructionProfile = active.instructionProfile
    yield* agents.transform((draft) => draft.update(seat, (agent) => { agent.system = "CORRECTED_PROFILE_INSTRUCTIONS" }))
    const second = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Use the corrected instruction setup" }), resume: false })
    yield* sessions.resume(Harness.sessionID)
    const profiles = yield* Effect.promise(active.profiles)
    expect(profiles).toHaveLength(1)
    expect(profiles[0]!.text).toContain("CORRECTED_PROFILE_INSTRUCTIONS")
    expect(existsSync(configured.file)).toBe(false)
    expect(existsSync(configured.configFile)).toBe(false)
    expect(counters.spawns).toBe(1)
    expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
    const requests = yield* Effect.promise(active.requests)
    expect(submitted(requests).map((entry) => JSON.parse(entry.payload.text).history.filter((item: { type: string }) => item.type === "user")
      .map((item: { id: string }) => item.id))).toEqual([[first.id, second.id]])
    expect(yield* state.get).not.toHaveProperty("pendingDelivery")
    yield* Effect.forEach(descriptors(requests), closed)
  }), 60_000)
})

it.live.skipIf(process.platform !== "linux")("GLM bound instruction profile refuses removal and path changes before another process or metadata write", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("normal")
  instructionProfile = active.instructionProfile
  yield* Effect.promise(() => active.expectProfile(true))
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Bind the isolated profile" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const saved = yield* state.get
  const requests = yield* Effect.promise(active.requests)
  const profiles = yield* Effect.promise(active.profiles)
  for (const replacement of [undefined, { ...active.instructionProfile, root: path.join(active.directory, "another-profile-root") },
    { ...active.instructionProfile, credentialsFile: path.join(active.directory, "another-credential-source") }]) {
    instructionProfile = replacement
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Do not change the bound instruction profile" }), resume: false })
    expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
    expect(yield* state.get).toEqual(saved)
    expect(yield* Effect.promise(active.requests)).toEqual(requests)
    expect(yield* Effect.promise(active.profiles)).toEqual(profiles)
    expect(counters.spawns).toBe(1)
  }
  expect(profiles.every((entry) => !existsSync(entry.file))).toBe(true)
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
  yield* Effect.forEach(descriptors(requests), closed)
}), 60_000)

it.live.skipIf(process.platform !== "linux")("GLM v1 isolated conversation refuses native-policy migration before files or handoff", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("normal")
  instructionProfile = active.instructionProfile
  yield* Effect.promise(() => active.expectProfile(true))
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Establish the existing native conversation" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const saved = yield* state.get
  const requests = yield* Effect.promise(active.requests)
  const profiles = yield* Effect.promise(active.profiles)
  const configured = ZCodeInstructionProfile.snap(active.instructionProfile, active.env, Harness.sessionID, sessionId,
    { workspacePath: active.directory, workspaceKey: active.directory })
  // Persist the historical v1 recipe, which did not bind native configuration bytes.
  const paths = {
    root: path.resolve(active.instructionProfile.root),
    storageRoot: path.resolve(active.instructionProfile.storageRoot),
    sessionDatabase: path.resolve(active.instructionProfile.sessionDatabase),
    credentialsFile: path.resolve(active.instructionProfile.credentialsFile),
    builtinProviderConfig: path.resolve(active.instructionProfile.builtinProviderConfig),
    personalProviderConfig: path.resolve(active.instructionProfile.personalProviderConfig),
  }
  const scope = [Harness.sessionID, sessionId, active.directory, active.directory]
  const legacy = { ...(saved as Record<string, unknown>), instructionProfile: createHash("sha256")
    .update(JSON.stringify({ version: 1, configuration: "isolated", paths, scope })).digest("hex") }
  expect(configured.identity).not.toBe(legacy.instructionProfile)
  expect(configured.home).toBe(path.join(paths.root, createHash("sha256").update(JSON.stringify(scope)).digest("hex")))
  yield* state.update(() => legacy)
  yield* Effect.promise(() => Promise.all([
    writeFile(configured.file, "PRIOR_OWNER_INSTRUCTIONS"),
    writeFile(configured.configFile, "PRIOR_OWNER_CONFIGURATION"),
  ]))
  const pending = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Preserve the old native policy binding" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  expect(transportErrors).toEqual(["ZCode qualification: instruction profile changed for the native conversation"])
  expect(yield* state.get).toEqual(legacy)
  expect(yield* Effect.promise(active.requests)).toEqual(requests)
  expect(yield* Effect.promise(active.profiles)).toEqual(profiles)
  expect(yield* Effect.promise(() => readFile(configured.file, "utf8"))).toBe("PRIOR_OWNER_INSTRUCTIONS")
  expect(yield* Effect.promise(() => readFile(configured.configFile, "utf8"))).toBe("PRIOR_OWNER_CONFIGURATION")
  expect(yield* SessionInput.find(db, pending.id)).toMatchObject({ id: pending.id })
  expect(counters.spawns).toBe(1)
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
  yield* Effect.forEach(descriptors(requests), closed)
}), 60_000)

it.live.skipIf(process.platform !== "linux")("GLM legacy conversation refuses adding an instruction profile before handoff", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("normal")
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Keep the existing user-channel route" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const saved = yield* state.get
  expect(saved).not.toHaveProperty("instructionProfile")
  const requests = yield* Effect.promise(active.requests)
  expect(JSON.parse(submitted(requests)[0]!.payload.text)).toHaveProperty("seatInstructions")
  instructionProfile = active.instructionProfile
  yield* Effect.promise(() => active.expectProfile(true))
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Do not change context ownership on resume" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  expect(yield* state.get).toEqual(saved)
  expect(yield* Effect.promise(active.requests)).toEqual(requests)
  expect(yield* Effect.promise(active.profiles)).toEqual([])
  expect(counters.spawns).toBe(1)
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
  yield* Effect.forEach(descriptors(requests), closed)
}), 60_000)

it.live.skipIf(process.platform !== "linux")("GLM cancellation removes both owned profile sources after process cleanup and retains pending identity", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("cancel")
  instructionProfile = active.instructionProfile
  yield* Effect.promise(() => active.expectProfile(true))
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const entered = yield* Deferred.make<void>()
  const release = yield* Deferred.make<void>()
  barrier = { entered, release }
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Interrupt the isolated profile turn" }), resume: false })
  const running = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
  yield* Deferred.await(entered).pipe(Effect.timeout("10 seconds"))
  const profiles = yield* Effect.promise(active.profiles)
  expect(profiles).toHaveLength(1)
  expect(existsSync(profiles[0]!.file)).toBe(true)
  const configFile = path.join(profiles[0]!.home, ".zcode", "cli", "config.json")
  expect(JSON.parse(yield* Effect.promise(() => readFile(configFile, "utf8")))).toEqual({
    plugins: { enabled: false }, hooks: { enabled: false, events: {} }, features: { mcp: false },
  })
  expect(yield* state.get).toMatchObject({
    instructionProfile: expect.stringMatching(/^[a-f0-9]{64}$/),
    pendingDelivery: { instructionHash: createHash("sha256").update(profiles[0]!.text).digest("hex") },
  })
  yield* sessions.interrupt(Harness.sessionID)
  expect(Exit.isFailure(yield* Fiber.join(running))).toBe(true)
  expect(existsSync(profiles[0]!.file)).toBe(false)
  expect(existsSync(configFile)).toBe(false)
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
  expect(counters.toolFinalizers).toBe(1)
  const pending = yield* state.get
  expect(pending).toHaveProperty("pendingDelivery.instructionProfile")
  expect(pending).not.toHaveProperty("delivery")
  const requests = yield* Effect.promise(active.requests)
  yield* Effect.forEach(descriptors(requests), closed)
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Preserve the unresolved isolated turn" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  expect(yield* state.get).toEqual(pending)
  expect(yield* Effect.promise(active.requests)).toEqual(requests)
  expect(yield* Effect.promise(active.profiles)).toEqual(profiles)
  expect(counters.spawns).toBe(1)
}), 60_000)

type Descriptor = { readonly type: string; readonly name: string; readonly url: string; readonly headers: { name: string; value: string }[] }
function descriptors(requests: readonly RecordedRequest[]) {
  return requests.flatMap(({ request }) => {
    const params = request.params as { mcpServers?: Descriptor[] }
    return request.method === "session/create" || request.method === "session/resume" ? params.mcpServers ?? [] : []
  })
}
function submitted(requests: readonly RecordedRequest[]) {
  return requests.filter(({ request }) => request.method === "v4/command" && request.params.type === "sendText")
    .map(({ request }) => request.params as { sessionId: string; commandId: string; payload: { text: string; modelSelection: unknown } })
}
const closed = (descriptor: Descriptor) => Effect.promise(async () => {
  const refused = await fetch(descriptor.url, { signal: AbortSignal.timeout(2_000) }).then(() => false, () => true)
  expect(refused).toBe(true)
})

it.live.skipIf(process.platform !== "linux")("GLM invalid local identity has no handoff and corrected configuration can execute", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("normal")
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  invocation.invalidWorkspaceKey = true
  const first = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Retain input after configuration refusal" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  expect(yield* state.get).toBeUndefined()
  expect(counters.spawns).toBe(0)
  expect(executions).toEqual([])
  expect(existsSync(active.env.FIXTURE_PID_FILE)).toBe(false)
  expect(yield* SessionInput.find(db, first.id)).toMatchObject({ id: first.id })

  invocation.invalidWorkspaceKey = false
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Use the corrected local identity" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect(yield* state.get).toMatchObject({ sessionId, lastCommandId: uuid(2), delivery: { version: 1, exceptions: [] } })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  expect(counters.spawns).toBe(1)
  expect(counters.native).toBe(0)
  expect(counters.resolves).toBe(0)
  expect(executions).toEqual(["fixture mcp echo"])
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
  yield* closed(descriptors(yield* Effect.promise(active.requests))[0]!)
}), 60_000)

it.live.skipIf(process.platform !== "linux")("GLM real runner resumes the exact native session with fresh MCP and settles each tool once", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("normal")
  const { db } = yield* Database.Service
  const events = yield* EventV2.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const first = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "First GLM tool turn" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect(yield* state.get).toMatchObject({ sessionId, lastCommandId: uuid(1), delivery: { version: 1, exceptions: [] } })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  const firstRequests = yield* Effect.promise(active.requests)
  const firstMcp = descriptors(firstRequests)[0]!
  expect(firstRequests.find(({ request }) => request.method === "session/create")?.request).toEqual({
    id: uuid(1001), method: "session/create", params: {
      sessionId, workspace: { workspacePath: active.directory, workspaceKey: active.directory },
      mcpServers: [firstMcp], toolAllowlist: ["mcp__orchestra__echo"], persistence: "deferred",
    },
  })
  yield* closed(firstMcp)

  const second = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Resume GLM tool turn" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const requests = yield* Effect.promise(active.requests)
  const pids = yield* Effect.promise(active.pids)
  expect(pids).toHaveLength(2)
  expect(new Set(pids).size).toBe(2)
  expect(pids.every(processGone)).toBe(true)
  const methods = (pid: number) => requests.filter((entry) => entry.pid === pid).map(({ request }) => request.method)
  expect(methods(pids[0]!)).toEqual(["runtime/capabilities", "session/create", "v4/conversation/subscribe", "v4/command", "v4/commands/query"])
  expect(methods(pids[1]!)).toEqual(["runtime/capabilities", "session/resume", "v4/conversation/subscribe", "v4/command", "v4/commands/query"])
  const resumed = requests.find(({ request }) => request.method === "session/resume")!.request
  expect(typeof resumed.id).toBe("number")
  const endpoints = descriptors(requests)
  expect(endpoints).toHaveLength(2)
  expect(endpoints[0]).toMatchObject({ type: "http", name: "orchestra" })
  expect(endpoints[1]).toMatchObject({ type: "http", name: "orchestra" })
  expect(endpoints[1]?.headers).not.toEqual(endpoints[0]?.headers)
  expect(resumed.params).toEqual({
    sessionId, workspace: { workspacePath: active.directory, workspaceKey: active.directory },
    mcpServers: [endpoints[1]], toolAllowlist: ["mcp__orchestra__echo"],
  })
  yield* closed(endpoints[1]!)
  const commands = submitted(requests)
  expect(commands.map((command) => command.sessionId)).toEqual([sessionId, sessionId])
  expect(commands.map((command) => command.payload.modelSelection)).toEqual([native, native])
  expect(commands.map((command) => JSON.parse(command.payload.text).history.filter((entry: { type: string }) => entry.type === "user")
    .map((entry: { id: string }) => entry.id))).toEqual([[first.id], [second.id]])
  expect((yield* SessionInput.find(db, first.id))?.promotedSeq).toEqual(expect.any(Number))
  expect((yield* SessionInput.find(db, second.id))?.promotedSeq).toEqual(expect.any(Number))
  const messages = yield* sessions.messages({ sessionID: Harness.sessionID })
  const contents = messages.flatMap((message) => message.type === "assistant" ? message.content : [])
  const calls = contents.filter((part) => part.type === "tool")
  expect(calls).toHaveLength(2)
  expect(new Set(calls.map((call) => call.id)).size).toBe(2)
  expect(calls.some((call) => call.id.startsWith("native-observation-"))).toBe(false)
  calls.forEach((call) => expect(call).toMatchObject({ name: "echo", state: { status: "completed" },
    provider: { executed: true, metadata: { orchestra: { executor: "orchestra" } } } }))
  expect(contents.filter((part) => part.type === "text").map((part) => part.text)).toEqual(["MCP reply: fixture mcp echo", "MCP reply: fixture mcp echo"])
  const through = yield* EventV2.latestSequence(db, Harness.sessionID)
  const persisted = yield* events.durable({ aggregateID: Harness.sessionID }).pipe(
    Stream.takeUntil((event) => event.durable?.seq === through), Stream.runCollect,
  )
  const settlements = persisted.filter((event) => event.type === SessionEvent.Tool.Called.type || event.type === SessionEvent.Tool.Success.type || event.type === SessionEvent.Tool.Failed.type)
  expect(settlements.map((event) => event.type)).toEqual([
    SessionEvent.Tool.Called.type, SessionEvent.Tool.Success.type, SessionEvent.Tool.Called.type, SessionEvent.Tool.Success.type,
  ])
  expect(executions).toEqual(["fixture mcp echo", "fixture mcp echo"])
  expect(counters).toEqual({ turns: 2, native: 0, resolves: 0, spawns: 2, toolFinalizers: 2 })
  expect(yield* state.get).toMatchObject({ sessionId, lastCommandId: uuid(2), delivery: { exceptions: [] } })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  expect(yield* ExecutionHost.state(db, Harness.sessionID, ZCodeHost.STATE_KEY).get).toBeUndefined()
}), 60_000)

it.live.skipIf(process.platform !== "linux")("GLM resume refreshes the explicit allowlist after Core permissions remove a tool", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("normal")
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Use the current echo offer" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(seat, (agent) => {
    agent.permissions = [{ action: "echo", resource: "*", effect: "deny" }]
  }))
  invocation.expectedTools = []
  yield* Effect.promise(() => active.offer([]))
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Continue after echo is removed" }), resume: false })
  yield* sessions.resume(Harness.sessionID)

  const requests = yield* Effect.promise(active.requests)
  const setupRequests = requests.filter(({ request }) => request.method === "session/create" || request.method === "session/resume")
  expect(setupRequests.map(({ request }) => request.method)).toEqual(["session/create", "session/resume"])
  expect(setupRequests.map(({ request }) => request.params.toolAllowlist)).toEqual([["mcp__orchestra__echo"], []])
  const endpoints = descriptors(requests)
  expect(endpoints).toHaveLength(2)
  expect(endpoints[1]?.headers).not.toEqual(endpoints[0]?.headers)
  yield* Effect.forEach(endpoints, closed)
  const pids = yield* Effect.promise(active.pids)
  expect(pids).toHaveLength(2)
  expect(pids.every(processGone)).toBe(true)
  const contents = (yield* sessions.messages({ sessionID: Harness.sessionID, order: "asc" })).flatMap((message) => message.type === "assistant" ? message.content : [])
  expect(contents.filter((part) => part.type === "tool")).toHaveLength(1)
  expect(contents.filter((part) => part.type === "text").map((part) => part.text)).toEqual([
    "MCP reply: fixture mcp echo", "Fixture text without tools",
  ])
  expect(executions).toEqual(["fixture mcp echo"])
  expect(counters).toEqual({ turns: 2, native: 0, resolves: 0, spawns: 2, toolFinalizers: 1 })
  expect(yield* state.get).toMatchObject({ sessionId, lastCommandId: uuid(2), delivery: { exceptions: [] } })
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
}), 60_000)

;(["terminal", "text-only"] as const).forEach((mode) => {
  it.live.skipIf(process.platform !== "linux")(`GLM ${mode} turn uses an explicit empty tool allowlist`, () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    // terminal uses the actual Core step limit; text-only uses the private stream without MCP.
    const { sessions, active } = yield* setup(mode)
    const { db } = yield* Database.Service
    const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Complete with text only" }), resume: false })
    yield* sessions.resume(Harness.sessionID)
    // Text-only peers include ordinary legacy turn-started/completed notices around the V4 evidence.
    expect(transportErrors).toEqual([])
    const requests = yield* Effect.promise(active.requests)
    expect(requests.map(({ request }) => request.method)).toEqual([
      "runtime/capabilities", "session/create", "v4/conversation/subscribe", "v4/command", "v4/commands/query",
    ])
    const bootstrap = requests.find(({ request }) => request.method === "session/create")!.request
    expect(bootstrap.id).toBe(uuid(1001))
    expect(bootstrap.params.toolAllowlist).toEqual([])
    const endpoints = descriptors(requests)
    expect(endpoints).toHaveLength(mode === "text-only" ? 0 : 1)
    if (mode === "text-only") expect(bootstrap.params.mcpServers).toEqual([])
    yield* Effect.forEach(endpoints, closed)
    const contents = (yield* sessions.messages({ sessionID: Harness.sessionID })).flatMap((message) => message.type === "assistant" ? message.content : [])
    expect(contents.filter((part) => part.type === "tool")).toHaveLength(0)
    expect(contents.filter((part) => part.type === "text").map((part) => part.text)).toEqual(["Fixture text without tools"])
    expect(executions).toEqual([])
    expect(counters).toEqual({ turns: 1, native: 0, resolves: 0, spawns: 1, toolFinalizers: 0 })
    expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
    expect(yield* state.get).toMatchObject({ sessionId, lastCommandId: uuid(1), delivery: { exceptions: [] } })
    expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  }), 60_000)
})

it.live.skipIf(process.platform !== "linux")("GLM refused bootstrap preserves its protocol error and holds input without replay", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("bootstrap-refused")
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Require the exact bootstrap identity" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  expect(transportErrors).toEqual(["ZCode did not prepare the exact native conversation"])
  const requests = yield* Effect.promise(active.requests)
  expect(requests.map(({ request }) => request.method)).toEqual(["runtime/capabilities", "session/create"])
  expect(submitted(requests)).toEqual([])
  expect(requests[1]?.request.id).toBe(uuid(1001))
  expect(requests[1]?.request.params.toolAllowlist).toEqual(["mcp__orchestra__echo"])
  const pending = yield* state.get
  expect(pending).toMatchObject({ sessionId, pendingDelivery: {
    commandId: uuid(1), bootstrap: { method: "session/create", requestId: uuid(1001) },
  } })
  expect(pending).not.toHaveProperty("pendingDelivery.draftCommandId")
  expect(pending).not.toHaveProperty("delivery")
  expect(pending).not.toHaveProperty("lastCommandId")
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
  yield* closed(descriptors(requests)[0]!)
  expect((yield* sessions.messages({ sessionID: Harness.sessionID })).some((message) => message.type === "assistant" && message.finish === "stop")).toBe(false)

  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Preserve the unresolved bootstrap" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  expect(yield* state.get).toEqual(pending)
  expect(yield* Effect.promise(active.requests)).toEqual(requests)
  expect(counters.spawns).toBe(1)
  expect(counters.toolFinalizers).toBe(0)
  expect(counters.native).toBe(0)
  expect(counters.resolves).toBe(0)
  expect(executions).toEqual([])
}), 60_000)

it.live.skipIf(process.platform !== "linux")("GLM real runner publishes text before the peer releases its terminal", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("hold")
  const { db } = yield* Database.Service
  const events = yield* EventV2.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const published = yield* Stream.toPull(events.subscribe(SessionEvent.Text.Delta).pipe(
    Stream.filter((event) => event.data.sessionID === Harness.sessionID),
  ))
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Publish incrementally" }), resume: false })
  const running = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
  expect((yield* published.pipe(Effect.timeout("10 seconds"))).map((event) => event.data.delta)).toEqual(["MCP reply: fixture mcp echo"])
  expect((yield* sessions.active).has(Harness.sessionID)).toBe(true)
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(false)
  expect(yield* state.get).toMatchObject({ sessionId, pendingDelivery: { commandId: uuid(1) } })
  expect(yield* state.get).not.toHaveProperty("delivery")
  expect((yield* sessions.messages({ sessionID: Harness.sessionID })).some((message) => message.type === "assistant" && message.finish === "stop")).toBe(false)
  yield* Effect.promise(active.release)
  expect(Exit.isSuccess(yield* Fiber.join(running))).toBe(true)
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
  yield* closed(descriptors(yield* Effect.promise(active.requests))[0]!)
}), 60_000)

it.live.skipIf(process.platform !== "linux")("GLM terminal receipt waits for the real Core tool before delivery acknowledgment", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, active } = yield* setup("early-terminal")
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
  const entered = yield* Deferred.make<void>()
  const release = yield* Deferred.make<void>()
  barrier = { entered, release }
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Wait for Core settlement" }), resume: false })
  const running = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
  yield* Deferred.await(entered).pipe(Effect.timeout("10 seconds"))
  yield* Effect.promise(active.release)
  yield* Effect.gen(function* () {
    while (!existsSync(`${active.env.FIXTURE_RELEASE}.sealed`)) yield* Effect.sleep("5 millis")
  }).pipe(Effect.timeout("10 seconds"))
  expect(counters.toolFinalizers).toBe(0)
  expect(yield* state.get).toMatchObject({ sessionId, pendingDelivery: { commandId: uuid(1) } })
  expect(yield* state.get).not.toHaveProperty("delivery")
  expect((yield* sessions.active).has(Harness.sessionID)).toBe(true)
  expect((yield* sessions.messages({ sessionID: Harness.sessionID })).some((message) => message.type === "assistant" && message.finish === "stop")).toBe(false)
  yield* Deferred.succeed(release, undefined)
  expect(Exit.isSuccess(yield* Fiber.join(running))).toBe(true)
  expect(counters.toolFinalizers).toBe(1)
  expect(executions).toEqual(["fixture mcp echo"])
  expect(yield* state.get).not.toHaveProperty("pendingDelivery")
  expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
  yield* closed(descriptors(yield* Effect.promise(active.requests))[0]!)
}), 60_000)

;(["cancel", "unknown"] as const).forEach((mode) => {
  it.live.skipIf(process.platform !== "linux")(`GLM ${mode} joins cleanup and keeps exact unresolved input without replay`, () => Effect.gen(function* () {
    expectSpawn(import.meta.path)
    const { sessions, active } = yield* setup(mode)
    const { db } = yield* Database.Service
    const state = ExecutionHost.state(db, Harness.sessionID, stateKey)
    const entered = yield* Deferred.make<void>()
    const release = yield* Deferred.make<void>()
    if (mode === "cancel") barrier = { entered, release }
    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Retain uncertain GLM input" }), resume: false })
    const running = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
    if (mode === "cancel") {
      yield* Deferred.await(entered).pipe(Effect.timeout("10 seconds"))
      expect(counters.toolFinalizers).toBe(0)
      yield* sessions.interrupt(Harness.sessionID)
    }
    expect(Exit.isFailure(yield* Fiber.join(running))).toBe(true)
    expect(counters.toolFinalizers).toBe(1)
    expect((yield* sessions.active).has(Harness.sessionID)).toBe(false)
    expect((yield* Effect.promise(active.pids)).every(processGone)).toBe(true)
    const requests = yield* Effect.promise(active.requests)
    yield* closed(descriptors(requests)[0]!)
    const pending = yield* state.get
    expect(pending).toMatchObject({ sessionId, pendingDelivery: {
      commandId: uuid(1), bootstrap: { method: "session/create", requestId: uuid(1001) },
    } })
    expect(pending).not.toHaveProperty("pendingDelivery.draftCommandId")
    expect(pending).not.toHaveProperty("delivery")
    expect((yield* sessions.messages({ sessionID: Harness.sessionID })).some((message) => message.type === "assistant" && message.finish === "stop")).toBe(false)

    yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Next durable input" }), resume: false })
    expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
    expect(yield* state.get).toEqual(pending)
    expect(yield* Effect.promise(active.requests)).toEqual(requests)
    expect(counters.spawns).toBe(1)
    expect(counters.native).toBe(0)
    expect(counters.resolves).toBe(0)
    expect(executions).toEqual(["fixture mcp echo"])
  }), 60_000)
})
