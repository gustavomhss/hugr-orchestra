import { expect } from "bun:test"
import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import fs from "node:fs/promises"
import path from "node:path"
import { AgentV2 } from "@orchestra/core/agent"
import { Catalog } from "@orchestra/core/catalog"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { ModelV2 } from "@orchestra/core/model"
import { AppProcess } from "@orchestra/core/process"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionV2 } from "@orchestra/core/session"
import { SessionInput } from "@orchestra/core/session/input"
import { Prompt } from "@orchestra/core/session/prompt"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { LLMClient, type LLMClientShape } from "@orchestra/llm"
import { Deferred, Effect, Exit, Fiber, Layer, Schema, Stream } from "effect"
import { ZCodeHost } from "../src/host"
import { ZCodeRuntime } from "../src/runtime"
import { RuntimeFixture } from "./fixture/runtime"
import { processGone, transportFixture, type RecordedRequest } from "./fixture/transport"

const directory = "/project"
const seat = AgentV2.ID.make("fixture-zcode-product-host")
const providerID = ProviderV2.ID.make("zai-coding-plan")
const ref = ModelV2.Ref.make({ providerID, id: ModelV2.ID.make("glm-5.4") })
const counters = { spawns: 0, native: 0, resolves: 0, tools: 0, finalizers: 0, acknowledgments: 0 }
type Peer = Awaited<ReturnType<typeof transportFixture>> & {
  root: string; nativeDataRoot: string; workspace: string; env: Record<string, string | undefined>
}
let active: Peer | undefined
let barrier: { entered: Deferred.Deferred<void>; release: Deferred.Deferred<void> } | undefined
function peer() {
  if (!active) throw new Error("The controlled product-host peer is not selected")
  return active
}

// Controlled registry input only, shared with runtime.test.ts. It is not account/entitlement evidence.
const account: ExecutionHost.AccountPort = {
  observe: Effect.succeed({ installation: "installed", authentication: "signed-in" }), login: "unsupported",
}
const runtime: ZCodeRuntime.Interface = {
  account, accountType: "zai",
  observe: Effect.succeed(ZCodeRuntime.decode(JSON.stringify(RuntimeFixture.report()), "zai")),
  get root() { return peer().root },
  get nativeDataRoot() { return peer().nativeDataRoot },
  invocation: Effect.sync(() => ({ executable: peer().executable, cwd: peer().directory, env: { ...peer().env } })),
}
const processes = Layer.effect(AppProcess.Service, Effect.gen(function* () {
  const actual = yield* AppProcess.Service
  return AppProcess.Service.of({ ...actual, spawn: (command) => Effect.suspend(() => {
    counters.spawns++
    return actual.spawn(command)
  }) })
})).pipe(Layer.provide(AppNodeBuilder.build(AppProcess.node)))
const hosts = Layer.effect(ExecutionHost.Service, Effect.gen(function* () {
  const processes = yield* AppProcess.Service
  const host = ZCodeHost.make(account, providerID, { runtime, directory, processes })
  return ExecutionHost.of([{ ...host, stream: (turn) => host.stream({ ...turn, state: {
    ...turn.state,
    update: (change) => turn.state.update((current) => {
      const next = change(current)
      const before = current as Record<string, unknown> | undefined
      const after = next as Record<string, unknown>
      if (before?.pendingDelivery !== undefined && after.pendingDelivery === undefined) {
        // Passive witness at the real Core metadata write, after the actual product host's scoped work.
        const owned = profiles().at(-1)!
        expect(existsSync(owned.file)).toBe(false)
        expect(existsSync(owned.configFile)).toBe(false)
        expect(processGone(owned.pid)).toBe(true)
        counters.acknowledgments++
      }
      return next
    }),
  } }) }])
})).pipe(Layer.provide(processes))

const it = Harness.make({
  replacements: [[Database.node, Database.layerFromPath(":memory:")]], nodes: [Catalog.node], hosts,
  client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("Unexpected API preparation"),
    stream: (() => { counters.native++; return Stream.die("Unexpected API fallback") }) as unknown as LLMClientShape["stream"],
    generate: () => Effect.die("Unexpected API generation"),
  })),
  models: SessionRunnerModel.layerWith(() => Effect.sync(() => { counters.resolves++ }).pipe(
    Effect.andThen(Effect.die("Unexpected API model resolution")),
  )),
  echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({
    echo: Tool.make({ description: "Echo the local fixture text", input: Schema.Struct({ text: Schema.String }),
      output: Schema.Struct({ text: Schema.String }), toModelOutput: ({ output }) => [{ type: "text", text: output.text }],
      execute: ({ text }) => Effect.gen(function* () {
        counters.tools++
        if (barrier) {
          yield* Deferred.succeed(barrier.entered, undefined)
          yield* Deferred.await(barrier.release)
        }
        return { text }
      }).pipe(Effect.ensuring(Effect.sync(() => { counters.finalizers++ }))),
    }),
  }))),
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.succeed(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
})

const setup = (mode: "normal" | "cancel", attribution = "enabled") => Effect.gen(function* () {
  Object.assign(counters, { spawns: 0, native: 0, resolves: 0, tools: 0, finalizers: 0, acknowledgments: 0 })
  active = undefined
  barrier = undefined
  const fixture = yield* Effect.acquireRelease(Effect.promise(() => transportFixture(mode)),
    (owned) => Effect.promise(() => owned[Symbol.asyncDispose]()))
  const root = path.join(fixture.directory, "product-runtime")
  const sessionRoot = path.join(root, "sessions", createHash("sha256")
    .update(JSON.stringify([Harness.sessionID, directory])).digest("hex"))
  const nativeDataRoot = path.join(fixture.directory, "native-account-owner")
  const workspace = path.join(sessionRoot, "workspace")
  active = { ...fixture, root, nativeDataRoot, workspace, env: { ...fixture.env, ZCODE_DATA_BASE_DIR: nativeDataRoot,
    FIXTURE_ATTRIBUTION_MODE: path.join(fixture.directory, "attribution-mode"),
    FIXTURE_ATTRIBUTION_WITNESS: path.join(fixture.directory, "attribution.jsonl"),
  } }
  yield* Effect.promise(() => Promise.all([
    fs.writeFile(active!.env.FIXTURE_ATTRIBUTION_MODE!, attribution),
    fs.writeFile(active!.env.FIXTURE_ATTRIBUTION_WITNESS!, ""),
    fs.writeFile(fixture.env.FIXTURE_PROFILE_MODE, "standalone"),
    fs.writeFile(fixture.env.FIXTURE_PROFILE_EXPECTED, JSON.stringify({
      root: path.join(sessionRoot, "profiles"), workspace, nativeDataRoot,
      storageRoot: path.join(sessionRoot, "storage"), sessionDatabase: path.join(sessionRoot, "sessions.sqlite"),
      personalProviderConfig: path.join(sessionRoot, "personal-provider.json"),
    })),
  ]))
  yield* Harness.setup
  const catalog = yield* Catalog.Service
  yield* catalog.transform((draft) => draft.model.update(providerID, ref.id, (model) => {
    model.enabled = true
    model.capabilities = { tools: true, input: ["text"], output: ["text"] }
  }))
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(seat, (agent) => {
    agent.engine = ZCodeHost.ID
    agent.mode = "all"
    agent.permissions = []
    agent.system = "FIXTURE_CANONICAL_PRODUCT_HOST_INSTRUCTIONS"
    delete agent.steps
  }))
  const sessions = yield* SessionV2.Service
  yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seat })
  yield* sessions.switchModel({ sessionID: Harness.sessionID, model: ref })
  yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
  const { db } = yield* Database.Service
  return { sessions, db, state: ExecutionHost.state(db, Harness.sessionID, ZCodeHost.STATE_KEY), active }
})

it.live.skipIf(process.platform !== "linux")("product GLM host streams through Core, attributes the actual input and joins its standalone profile before retirement", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, state, db, active } = yield* setup("normal")
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Run the controlled product host" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  const requests = yield* Effect.promise(active.requests)
  const command = submitted(requests)[0]!
  expect(command.commandId).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  expect(command.sessionId).toBe(ZCodeHost.nativeSessionID(Harness.sessionID))
  expect(command.payload.modelSelection).toEqual({
    providerId: "account:zai-individual-coding-plan", modelId: "GLM-5.4", options: { reasoningLevel: "high" },
  })
  expect(command.payload.text).not.toContain("FIXTURE_CANONICAL_")
  expect(JSON.parse(command.payload.text)).not.toHaveProperty("seatInstructions")
  const evidence = facts()
  expect(evidence.map((fact) => fact.status)).toEqual(["model_request_started", "model_request_completed"])
  expect(evidence.every((fact) => fact.sourceCommandId === command.commandId && fact.turnId === "turn_runtime_" + command.commandId)).toBe(true)
  const saved = yield* state.get
  expect(saved).toMatchObject({ sessionId: command.sessionId, lastCommandId: command.commandId,
    lastInputId: command.commandId, lastTurnId: "msg_" + command.commandId, delivery: { version: 1, exceptions: [] } })
  expect(saved).not.toHaveProperty("pendingDelivery")
  const cursor = saved as { delivery: { through: number } }
  const promoted = yield* SessionInput.find(db, input.id)
  expect(typeof promoted?.promotedSeq).toBe("number")
  expect(cursor.delivery.through).toBeGreaterThanOrEqual(promoted!.promotedSeq!)
  checkProfile(active)
  const contents = (yield* sessions.messages({ sessionID: Harness.sessionID })).flatMap((message) => message.type === "assistant" ? message.content : [])
  expect(contents.filter((part) => part.type === "text").map((part) => part.text)).toEqual(["MCP reply: fixture mcp echo"])
  expect(contents.filter((part) => part.type === "tool")).toHaveLength(1)
  expect(counters).toEqual({ spawns: 1, native: 0, resolves: 0, tools: 1, finalizers: 1, acknowledgments: 1 })
  yield* closed(requests)
}), 60_000)

it.live.skipIf(process.platform !== "linux")("product host requires request attribution even after the controlled peer completes its ordinary turn", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, state, active } = yield* setup("normal", "absent")
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Hold a turn whose request observation is absent" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  const requests = yield* Effect.promise(active.requests)
  const command = submitted(requests)[0]!
  expect(requests.at(-1)?.request.method).toBe("v4/commands/query")
  expect(facts()).toEqual([])
  const pending = yield* state.get
  expect(pending).toMatchObject({ pendingDelivery: { commandId: command.commandId } })
  expect(pending).not.toHaveProperty("delivery")
  expect(pending).not.toHaveProperty("lastInputId")
  checkProfile(active)
  expect(counters.acknowledgments).toBe(0)
  yield* closed(requests)
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Do not replay the unresolved turn" }), resume: false })
  expect(Exit.isFailure(yield* sessions.resume(Harness.sessionID).pipe(Effect.exit))).toBe(true)
  expect(yield* state.get).toEqual(pending)
  expect(yield* Effect.promise(active.requests)).toEqual(requests)
  expect(counters.spawns).toBe(1)
}), 60_000)

it.live.skipIf(process.platform !== "linux")("product host cancellation joins the Core tool and standalone profile while keeping delivery pending", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, state, active } = yield* setup("cancel")
  barrier = { entered: yield* Deferred.make<void>(), release: yield* Deferred.make<void>() }
  yield* sessions.prompt({ sessionID: Harness.sessionID, prompt: Prompt.make({ text: "Cancel the controlled product-host turn" }), resume: false })
  const running = yield* sessions.resume(Harness.sessionID).pipe(Effect.exit, Effect.forkChild)
  yield* Deferred.await(barrier.entered).pipe(Effect.timeout("10 seconds"))
  const pending = yield* state.get
  expect(pending).toHaveProperty("pendingDelivery.instructionProfile")
  expect(existsSync(profiles()[0]!.file)).toBe(true)
  yield* sessions.interrupt(Harness.sessionID)
  expect(Exit.isFailure(yield* Fiber.join(running))).toBe(true)
  expect(yield* state.get).toEqual(pending)
  expect(pending).not.toHaveProperty("delivery")
  checkProfile(active)
  expect(facts().map((fact) => fact.status)).toEqual(["model_request_started"])
  expect(counters).toEqual({ spawns: 1, native: 0, resolves: 0, tools: 1, finalizers: 1, acknowledgments: 0 })
  yield* closed(yield* Effect.promise(active.requests))
}), 60_000)

type ProfileWitness = { pid: number; home: string; file: string; configFile: string; config: unknown; text: string;
  cwd: string; environment: Record<string, string> }
function profiles(): ProfileWitness[] {
  return readFileSync(peer().env.FIXTURE_PROFILE_WITNESS!, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
}
function facts(): { status: string; sourceCommandId: string; turnId: string }[] {
  return readFileSync(peer().env.FIXTURE_ATTRIBUTION_WITNESS!, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
}
function checkProfile(active: Peer) {
  const owned = profiles()[0]!
  expect(owned.cwd).toBe(active.workspace)
  expect(owned.cwd).not.toBe(directory)
  expect(owned.environment.ZCODE_DATA_BASE_DIR).toBe(active.nativeDataRoot)
  expect(owned.home).not.toBe(active.nativeDataRoot)
  expect(owned.text).toContain("FIXTURE_CANONICAL_PRODUCT_HOST_INSTRUCTIONS")
  expect(owned.config).toEqual({ plugins: { enabled: false }, hooks: { enabled: false, events: {} }, features: { mcp: false } })
  expect(existsSync(owned.file)).toBe(false)
  expect(existsSync(owned.configFile)).toBe(false)
  expect(processGone(owned.pid)).toBe(true)
}
function submitted(requests: readonly RecordedRequest[]) {
  return requests.filter(({ request }) => request.method === "v4/command").map(({ request }) => request.params as {
    commandId: string; sessionId: string; payload: { text: string; modelSelection: unknown }
  })
}
const closed = (requests: readonly RecordedRequest[]) => Effect.promise(async () => {
  const bootstrap = requests.find(({ request }) => request.method === "session/create")!.request
  expect(bootstrap.params.toolAllowlist).toEqual(["mcp__orchestra__echo"])
  const servers = bootstrap.params.mcpServers as { url: string }[]
  expect(servers).toHaveLength(1)
  expect(await fetch(servers[0]!.url, { signal: AbortSignal.timeout(2_000) }).then(() => false, () => true)).toBe(true)
})
