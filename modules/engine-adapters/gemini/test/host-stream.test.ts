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
import { Effect, Layer, Schema, Stream } from "effect"
import { GeminiHost } from "../src/host"
import { GeminiProductRuntime } from "../src/product-runtime"
import { GeminiRuntime } from "../src/runtime"
import { fixture, gone } from "./fixture/process"

const directory = "/project"
const seat = AgentV2.ID.make("fixture-gemini-product-host")
const providerID = ProviderV2.ID.google
const ref = ModelV2.Ref.make({ providerID, id: ModelV2.ID.make("gemini-3.8-flash") })
const counters = { acpSpawns: 0, api: 0, resolves: 0, tools: 0, finalizers: 0, acknowledgments: 0 }
type Peer = Awaited<ReturnType<typeof fixture>> & { root: string; home: string; workspace: string }
let active: Peer | undefined
let owner: Effect.Success<ReturnType<typeof GeminiRuntime.make>> | undefined
let readState: Effect.Effect<unknown> | undefined
function peer() {
  if (!active) throw new Error("The controlled product-host peer is not selected")
  return active
}
function runtimeOwner() {
  if (!owner) throw new Error("The controlled native account owner is not open")
  return owner
}

// The product factory uses its real runtime/account observer. Lazy access keeps fixture
// acquisition inside the test scope, after the Harness has constructed its host registry.
const runtime: GeminiProductRuntime.Interface = {
  account: { observe: Effect.suspend(() => runtimeOwner().account.observe), login: "unsupported" },
  inspect: Effect.suspend(() => runtimeOwner().inspect),
  bind: (binding) => Effect.suspend(() => runtimeOwner().bind(binding)),
  get root() { return peer().root },
}
const processes = Layer.effect(AppProcess.Service, Effect.gen(function* () {
  const actual = yield* AppProcess.Service
  // ACP uses spawn directly. The version observation uses the original run/Omni collector;
  // the peer's exact command log below independently witnesses both invocations.
  return AppProcess.Service.of({ ...actual, spawn: (command) => Effect.suspend(() => {
    counters.acpSpawns++
    return actual.spawn(command)
  }) })
})).pipe(Layer.provide(AppNodeBuilder.build(AppProcess.node)))
const hosts = Layer.effect(ExecutionHost.Service, Effect.gen(function* () {
  const processes = yield* AppProcess.Service
  const host = GeminiHost.make(runtime.account, providerID, { runtime, directory, processes })
  return ExecutionHost.of([{ ...host, stream: (turn) => host.stream({ ...turn, state: {
    ...turn.state,
    update: (change) => turn.state.update((current) => {
      const next = change(current)
      const before = current as Record<string, unknown> | undefined
      const after = next as Record<string, unknown>
      if (before?.pendingDelivery !== undefined && after.pendingDelivery === undefined) {
        // This witness observes the actual Core write after the product's scoped process,
        // MCP receipt and managed profile have all joined their cleanup.
        const owned = profiles().at(-1)!
        expect(existsSync(owned.file)).toBe(false)
        expect(existsSync(owned.ruleFile!)).toBe(false)
        expect(gone(owned.pid)).toBe(true)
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
    stream: (() => { counters.api++; return Stream.die("Unexpected API fallback") }) as unknown as LLMClientShape["stream"],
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
        if (!readState) return yield* Effect.die("The Core metadata witness is not ready")
        const pending = yield* readState
        expect(pending).toMatchObject({ sessionId: "fixture-process-conversation" })
        expect(pending).toHaveProperty("pendingDelivery")
        expect(pending).not.toHaveProperty("delivery")
        const owned = profiles()[0]!
        expect(existsSync(owned.file)).toBe(true)
        expect(existsSync(owned.ruleFile!)).toBe(true)
        expect(counters.acknowledgments).toBe(0)
        return { text }
      }).pipe(Effect.ensuring(Effect.sync(() => { counters.finalizers++ }))),
    }),
  }))),
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.succeed(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
})

const setup = Effect.gen(function* () {
  Object.assign(counters, { acpSpawns: 0, api: 0, resolves: 0, tools: 0, finalizers: 0, acknowledgments: 0 })
  active = undefined
  owner = undefined
  readState = undefined
  const local = yield* Effect.acquireRelease(Effect.promise(() => fixture("mcp")),
    (owned) => Effect.promise(() => owned[Symbol.asyncDispose]()))
  const root = path.join(local.directory, "product-runtime")
  const home = path.join(local.directory, "native-home")
  const settings = path.join(home, ".gemini", "antigravity-cli", "settings.json")
  const workspace = path.join(root, "sessions", createHash("sha256")
    .update(JSON.stringify([Harness.sessionID, directory])).digest("hex"), "workspace")
  yield* Effect.promise(async () => {
    await fs.mkdir(path.dirname(settings), { recursive: true })
    await fs.writeFile(settings, JSON.stringify({ toolPermission: "strict" }))
  })
  active = { ...local, root, home, workspace }
  owner = yield* GeminiRuntime.make({ executable: local.executable, cwd: home,
    env: { ...local.env, HOME: home, FIXTURE_MANAGED: "1", FIXTURE_NATIVE_MODEL: ref.id,
      AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
  }).pipe(Effect.provide(processes))
  yield* Harness.setup
  const catalog = yield* Catalog.Service
  yield* catalog.transform((draft) => draft.model.update(providerID, ref.id, (model) => {
    // Replace all catalog request/options fields so this controlled mapping cannot inherit
    // a real catalog generation option, variant or provider override.
    Object.assign(model, ModelV2.Info.empty(providerID, ref.id), {
      capabilities: { tools: true, input: ["text"], output: ["text"] },
    })
  }))
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(seat, (agent) => {
    agent.engine = GeminiHost.ID
    agent.mode = "all"
    agent.permissions = []
    agent.system = "FIXTURE_CANONICAL_GEMINI_PRODUCT_INSTRUCTIONS"
    delete agent.steps
  }))
  const sessions = yield* SessionV2.Service
  yield* sessions.switchAgent({ sessionID: Harness.sessionID, agent: seat })
  yield* sessions.switchModel({ sessionID: Harness.sessionID, model: ref })
  yield* Effect.addFinalizer(() => sessions.interrupt(Harness.sessionID).pipe(Effect.asVoid))
  const { db } = yield* Database.Service
  const state = ExecutionHost.state(db, Harness.sessionID, GeminiHost.STATE_KEY)
  readState = state.get
  return { sessions, db, state, active }
})

it.live.skipIf(process.platform !== "linux")("product Gemini host admits first setup, selects the exact model and grants only its owned Core MCP request before joined retirement", () => Effect.gen(function* () {
  expectSpawn(import.meta.path)
  const { sessions, db, state, active } = yield* setup
  expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "unknown" })
  const input = yield* sessions.prompt({ sessionID: Harness.sessionID,
    prompt: Prompt.make({ text: "Run the controlled Gemini product host" }), resume: false })
  yield* sessions.resume(Harness.sessionID)
  expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-in" })
  const requests = yield* Effect.promise(active.requests)
  const setupRequest = requests.find((request) => request.method === "session/new")!
  expect(setupRequest.params.cwd).toBe(active.workspace)
  expect(setupRequest.params.mcpServers).toHaveLength(1)
  expect(setupRequest.params.mcpServers[0]).toMatchObject({ name: "orchestra", type: "http" })
  expect(requests.filter((request) => request.method === "session/set_config_option").map((request) => request.params))
    .toEqual([{ sessionId: "fixture-process-conversation", configId: "mode", value: "default" }])
  const prompts = requests.filter((request) => request.method === "session/prompt")
  expect(prompts).toHaveLength(1)
  const envelopeText = prompts[0]!.params.prompt[0].text as string
  expect(envelopeText).not.toContain("FIXTURE_CANONICAL_")
  expect(JSON.parse(envelopeText)).not.toHaveProperty("seatInstructions")
  expect(JSON.parse(envelopeText)).not.toHaveProperty("context")
  const owned = profiles()[0]!
  expect(owned.cwd).toBe(active.workspace)
  expect(owned.cwd).not.toBe(directory)
  expect(owned.nativeHome).toBe(active.home)
  expect(owned.agentName).toMatch(/^orchestra-core-[a-f0-9]{32}$/)
  expect(owned.args).toEqual(["acp", "--add-dir", owned.directory, "--agent", owned.agentName!])
  expect(owned.ruleFile).toBe(path.join(owned.directory, "AGENTS.md"))
  expect(owned.ruleText).toContain("FIXTURE_CANONICAL_GEMINI_PRODUCT_INSTRUCTIONS")
  expect(owned.text).not.toContain("FIXTURE_CANONICAL_")
  expect(owned.text).toContain(`  - ${JSON.stringify(owned.ruleFile)}`)
  expect(owned.text).toContain("inheritCustomizations: false")
  expect(owned.text).toContain("tools: []")
  expect(existsSync(owned.file)).toBe(false)
  expect(existsSync(owned.ruleFile!)).toBe(false)
  expect(gone(owned.pid)).toBe(true)
  const permissions = readFileSync(active.env.FIXTURE_PERMISSIONS, "utf8").trim().split("\n").map((line) => JSON.parse(line))
  expect(permissions).toHaveLength(1)
  expect(permissions[0].params.toolCall).toMatchObject({ name: "mcp_orchestra_echo",
    args: { text: "fixture mcp echo" }, rawInput: { text: "fixture mcp echo" } })
  const saved = yield* state.get
  expect(saved).toMatchObject({ sessionId: "fixture-process-conversation", delivery: { version: 1, exceptions: [] } })
  expect(saved).toHaveProperty("instructionProfile")
  expect(saved).not.toHaveProperty("pendingDelivery")
  const promoted = yield* SessionInput.find(db, input.id)
  expect(typeof promoted?.promotedSeq).toBe("number")
  expect((saved as { delivery: { through: number } }).delivery.through).toBeGreaterThanOrEqual(promoted!.promotedSeq!)
  const contents = (yield* sessions.messages({ sessionID: Harness.sessionID }))
    .flatMap((message) => message.type === "assistant" ? message.content : [])
  expect(contents.filter((part) => part.type === "text").map((part) => part.text)).toEqual(["MCP reply: fixture mcp echo"])
  expect(contents.filter((part) => part.type === "tool")).toHaveLength(1)
  expect(counters).toEqual({ acpSpawns: 1, api: 0, resolves: 0, tools: 1, finalizers: 1, acknowledgments: 1 })
  expect(yield* Effect.promise(active.commands)).toEqual([["--version"], owned.args])
  expect(yield* Effect.promise(() => fetch(setupRequest.params.mcpServers[0].url,
    { signal: AbortSignal.timeout(2_000) }).then(() => false, () => true))).toBe(true)
}), 60_000)

type ProfileWitness = Awaited<ReturnType<Peer["profiles"]>>[number]
function profiles(): ProfileWitness[] {
  return readFileSync(peer().env.FIXTURE_PROFILES, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
}
