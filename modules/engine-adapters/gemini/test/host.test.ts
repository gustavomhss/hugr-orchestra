import { expect, test } from "bun:test"
import { appendFile, mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { ModelV2 } from "@orchestra/core/model"
import { AppProcess } from "@orchestra/core/process"
import { ProviderV2 } from "@orchestra/core/provider"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Effect, Exit } from "effect"
import { GeminiHost } from "../src/host"
import { GeminiProcess } from "../src/process"
import { GeminiRuntime } from "../src/runtime"
import { fixture, gone } from "./fixture/process"

const providerID = ProviderV2.ID.google
// This exact base ID exists in models.dev and was observed in native 1.5.29. The peer
// remains a controlled protocol fixture; using the ID is not live model/account evidence.
const ref = ModelV2.Ref.make({ providerID, id: ModelV2.ID.make("gemini-3.8-flash") })
const model = () => ({ ...ModelV2.Info.empty(providerID, ref.id),
  capabilities: { tools: true, input: ["text"], output: ["text"] } }) satisfies ModelV2.Info
const processes = AppNodeBuilder.build(AppProcess.node)
const run = <A, E>(effect: Effect.Effect<A, E, AppProcess.Service>) => Effect.runPromise(effect.pipe(Effect.provide(processes)))

async function configured(mode = "normal", version = "1.5.29") {
  const peer = await fixture(mode)
  const home = path.join(peer.directory, "native-home")
  const settings = path.join(home, ".gemini", "antigravity-cli", "settings.json")
  await mkdir(path.dirname(settings), { recursive: true })
  await writeFile(settings, JSON.stringify({ toolPermission: "strict" }))
  return { peer, home, options: { executable: peer.executable, cwd: peer.directory,
    env: { ...peer.env, HOME: home, FIXTURE_VERSION: version, FIXTURE_NATIVE_MODEL: ref.id } },
    [Symbol.asyncDispose]: () => peer[Symbol.asyncDispose](),
  }
}

test.skipIf(process.platform !== "linux")("Gemini host admits exact configured setup with unknown authentication and permits recheck after a native sign-in refusal", async () => {
  expectSpawn(import.meta.path)
  await using f = await configured("auth-required")
  await run(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* GeminiRuntime.make(f.options)
    const processService = yield* AppProcess.Service
    const host = GeminiHost.make(runtime.account, providerID, {
      runtime: { ...runtime, root: path.join(f.peer.directory, "product") }, directory: "/canonical", processes: processService,
    })
    expect(ExecutionHost.qualified(host)).toBe(true)
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "unknown" })
    expect(yield* host.describeModel({})).toEqual({ status: "ready" })
    expect(yield* host.describeModel({ ref, model: model() })).toEqual({ status: "ready" })
    expect(GeminiHost.selection(ref, providerID)).toEqual({ canonical: ref, native: { model: ref.id } })
    const cwd = path.join(f.peer.directory, "owned-session")
    yield* Effect.promise(() => mkdir(cwd))
    const bound = yield* runtime.bind({ cwd, coreSessionID: "core-first-turn" })
    const result = yield* GeminiProcess.withSession({ ...bound, coreSessionID: "core-first-turn", model: ref.id,
      onUpdate: () => {} }, () => Effect.die("An authentication refusal cannot admit a prompt")).pipe(Effect.exit)
    expect(Exit.isFailure(result)).toBe(true)
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-out" })
    expect(yield* host.describeModel({ ref, model: model() })).toEqual({ status: "ready" })
    expect((yield* Effect.promise(f.peer.requests)).map((item) => item.method)).toEqual(["initialize", "session/new"])
    expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"], ["acp"]])
    expect(gone(yield* Effect.promise(f.peer.pid))).toBe(true)
  })))
})

test.skipIf(process.platform !== "linux")("Gemini host refuses unsupported canonical options without inventing model aliases or thinking variants", async () => {
  expectSpawn(import.meta.path)
  await using f = await configured()
  await run(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* GeminiRuntime.make(f.options)
    const processService = yield* AppProcess.Service
    const host = GeminiHost.make(runtime.account, providerID, {
      runtime: { ...runtime, root: path.join(f.peer.directory, "product") }, directory: "/canonical", processes: processService,
    })
    const unsupportedModel = { status: "unsupported", reason: "host-model-unsupported" } as const
    const unsupportedOptions = { status: "unsupported", reason: "host-options-unsupported" } as const
    expect(yield* host.describeModel({ ref, model: model() })).toEqual({ status: "ready" })
    expect(yield* host.describeModel({ ref: { ...ref, providerID: ProviderV2.ID.openai }, model: model() })).toEqual(unsupportedModel)
    expect(yield* host.describeModel({ ref, model: { ...model(), id: ModelV2.ID.make("different-model") } })).toEqual(unsupportedModel)
    expect(yield* host.describeModel({ ref: { ...ref, variant: ModelV2.VariantID.make("high") }, model: model() })).toEqual(unsupportedOptions)
    expect(yield* host.describeModel({ ref, model: { ...model(), api: { ...model().api,
      settings: { generation: { temperature: 0.2 } } } } })).toEqual(unsupportedOptions)
    expect(yield* host.describeModel({ ref, model: { ...model(), request: { headers: {}, body: { fixtureOption: true } } } }))
      .toEqual(unsupportedOptions)
    expect(yield* host.describeModel({ ref, model: { ...model(), request: { headers: {}, body: {}, variant: "high" },
      variants: [{ id: ModelV2.VariantID.make("high"), headers: {}, body: {} }] } })).toEqual(unsupportedOptions)
    // Identity mapping preserves the exact requested ID; it never strips a preview suffix.
    const preview = { ...ref, id: ModelV2.ID.make("gemini-3.1-pro-preview") }
    expect(GeminiHost.selection(preview, providerID)?.native.model).toBe(ModelV2.ID.make("gemini-3.1-pro-preview"))
    expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"]])
  })))
})

test.skipIf(process.platform !== "linux")("the global Gemini owner derives exact session cwd bindings and refuses an executable changed after its version observation", async () => {
  expectSpawn(import.meta.path)
  await using f = await configured()
  await run(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* GeminiRuntime.make(f.options)
    const firstCwd = path.join(f.peer.directory, "first")
    const secondCwd = path.join(f.peer.directory, "second")
    yield* Effect.promise(() => Promise.all([mkdir(firstCwd), mkdir(secondCwd)]))
    const first = yield* runtime.bind({ cwd: firstCwd, coreSessionID: "core-first" })
    const second = yield* runtime.bind({ cwd: secondCwd, coreSessionID: "core-second" })
    expect(first.env.HOME).toBe(f.home)
    expect(second.env).toEqual(first.env)
    expect(first.cwd).toBe(firstCwd)
    expect(second.cwd).toBe(secondCwd)
    expect(Exit.isFailure(yield* second.observer.begin({ ...second, coreSessionID: "core-first" }).pipe(Effect.exit))).toBe(true)
    expect(Exit.isFailure(yield* runtime.account.observer.begin({ ...first, coreSessionID: "core-first" }).pipe(Effect.exit))).toBe(true)
    yield* GeminiProcess.withSession({ ...first, coreSessionID: "core-first", model: ref.id, onUpdate: () => {} },
      (session) => Effect.succeed(session.id))
    expect(yield* runtime.account.observe).toEqual({ installation: "installed", authentication: "signed-in" })
    expect(gone(yield* Effect.promise(f.peer.pid))).toBe(true)
    yield* Effect.promise(() => appendFile(f.peer.executable, "\n# owner replaced the installed launcher\n"))
    const changed = yield* GeminiProcess.withSession({ ...second, coreSessionID: "core-second", onUpdate: () => {} },
      () => Effect.die("Changed executable cannot start")).pipe(Effect.exit)
    expect(Exit.isFailure(changed)).toBe(true)
    expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"], ["acp"]])
  })))
})

test.skipIf(process.platform !== "linux")("Gemini runtime refuses a different CLI version before opening ACP", async () => {
  expectSpawn(import.meta.path)
  await using f = await configured("normal", "1.5.30")
  await run(Effect.scoped(Effect.gen(function* () {
    const runtime = yield* GeminiRuntime.make(f.options)
    expect((yield* runtime.inspect).policy).toBe("version-unsupported")
    const options = runtime.turnOptions({ canonical: ref, native: { model: ref.id } })!
    const result = yield* GeminiProcess.withSession({
      executable: options.executable, cwd: options.cwd, env: options.env, observer: options.observer,
      coreSessionID: "unsupported-version", onUpdate: () => {} }, () => Effect.die("Unsupported CLI cannot start")).pipe(Effect.exit)
    expect(Exit.isFailure(result)).toBe(true)
    expect(yield* Effect.promise(f.peer.commands)).toEqual([["--version"]])
  })))
})
