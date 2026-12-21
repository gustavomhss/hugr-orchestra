import path from "node:path"
import fs from "node:fs/promises"
import { describe, expect } from "bun:test"
import { DateTime, Deferred, Effect, Exit, Fiber, Layer, Option, Schema } from "effect"
import { adjust } from "effect/testing/TestClock"
import { Config } from "@orchestra/core/config"
import { ConfigToolOutput } from "@orchestra/core/config/tool-output"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { PermissionV2 } from "@orchestra/core/permission"
import { Project } from "@orchestra/core/project"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionSchema } from "@orchestra/core/session/schema"
import { SessionStore } from "@orchestra/core/session/store"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { FileReads } from "../src/tool/file-reads"
import { ReadReferences } from "../src/tool/read-references"
import { ReadSharing } from "../src/tool/read-sharing"
import { ReadTool } from "../src/tool/read"
import { ToolRegistry } from "../src/tool/registry"
import { location } from "./fixture/location"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool, toolIdentity } from "./lib/tool"

const it = testEffect(Layer.empty)
const parent = SessionSchema.ID.make("ses_read_parent")
const child = SessionSchema.ID.make("ses_read_child")
const outsider = SessionSchema.ID.make("ses_read_outsider")
const Navigation = Schema.Struct({
  read: Schema.Struct({
    replay: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
    next: Schema.Struct({ ref: Schema.String }).pipe(Schema.optional),
    baseline: Schema.Struct({ id: Schema.String }).pipe(Schema.optional),
  }),
})
const Page = Schema.Struct({ type: Schema.Literal("retained-page"), content: Schema.String })
const Fragment = Schema.fromJsonString(Schema.Struct({ text: Schema.String }))
const call = (input: unknown, id: string, sessionID = parent) => ({
  sessionID, ...toolIdentity, call: { type: "tool-call" as const, id, name: "read", input },
})

describe("explicit read evidence handoffs", () => {
  it.live("shares retained bytes with a child, reauthorizes first, and permits scoped recovery continuation", () =>
    withTools((f) => Effect.gen(function* () {
      const text = "original row 😀 0123456789\n".repeat(80)
      yield* Effect.promise(() => Bun.write(path.join(f.root, "source.txt"), text))
      const first = yield* settleTool(f.registry, call({ path: "source.txt" }, "first"))
      const initial = Schema.decodeUnknownSync(Navigation)(first.output?.structured).read
      const replay = initial.replay!.ref
      const baseline = initial.baseline!.id
      expect(replay).toMatch(/^readref_/)
      const original = yield* f.refs.resolve(replay, parent)
      expect(Exit.isFailure(yield* f.refs.resolve(replay, child).pipe(Effect.exit))).toBe(true)
      const handed = yield* handoff(f, parent, child, "Read this exact evidence: " + replay)
      expect(handed).toEqual({ shared: [replay], unavailable: [], contextPresence: "unverified" })
      expect((yield* f.refs.resolve(replay, child)).expiresAt).toBe(original.expiresAt)
      expect(Exit.isFailure(yield* f.refs.resolveBaseline(baseline, child).pipe(Effect.exit))).toBe(true)
      expect(Exit.isFailure(yield* f.refs.resolve(replay, outsider).pipe(Effect.exit))).toBe(true)

      f.controls.denied = child
      const before = f.controls.loads
      const refused = yield* settleTool(f.registry, call({ ref: replay }, "denied", child))
      expect(refused.result.type).toBe("error")
      expect(String(refused.result.value)).toMatch(/deny|blocked/i)
      expect(f.controls.loads).toBe(before)
      expect(f.requests.at(-1)).toMatchObject({ action: "read", sessionID: child, resources: ["source.txt"] })

      f.controls.denied = undefined
      yield* Effect.promise(() => Bun.write(path.join(f.root, "source.txt"), "changed live source"))
      const pieces: string[] = []
      let next: string | undefined = replay
      for (let index = 0; next && index < 20; index++) {
        expect((yield* f.refs.resolve(next, child)).shared).toBe(true)
        const settled: ToolRegistry.Settlement = yield* settleTool(f.registry, call({ ref: next }, "replay-" + index, child))
        expect(settled.result.type).toBe("text")
        const notice = String(settled.result.value).split("\n")[0]!
        expect(notice).toContain("Embedded IDs keep access/expiry")
        expect(Buffer.byteLength(notice, "utf8")).toBeLessThanOrEqual(255)
        const page = Schema.decodeUnknownSync(Page)(settled.output?.structured)
        expect(Schema.decodeUnknownSync(Fragment)(String(settled.result.value).split("\n").at(-1)!).text).toBe(page.content)
        pieces.push(page.content)
        expect(Schema.decodeUnknownSync(Navigation)(settled.output?.structured).read.baseline).toBeUndefined()
        next = Schema.decodeUnknownSync(Navigation)(settled.output?.structured).read.next?.ref
      }
      expect(next).toBeUndefined()
      expect(pieces.length).toBeGreaterThan(1)
      expect(pieces.join("")).toBe(text)
    })),
  )

  it.live("checks the original external directory before loading a shared replay after a source kind change", () =>
    withTools((f) => Effect.acquireUseRelease(Effect.promise(() => tmpdir()), (external) => Effect.gen(function* () {
      const source = path.join(external.path, "source")
      yield* Effect.promise(() => Bun.write(source, "retained row 😀\n".repeat(180)))
      const first = yield* settleTool(f.registry, call({ path: source }, "first"))
      const replay = Schema.decodeUnknownSync(Navigation)(first.output?.structured).read.replay!.ref
      expect((yield* handoff(f, parent, child, replay)).shared).toEqual([replay])
      const original = f.requests.find((request) => request.action === "external_directory")!.resources[0]!
      yield* Effect.promise(async () => {
        await fs.unlink(source)
        await fs.mkdir(source)
      })
      f.controls.deniedExternal = original
      const before = f.controls.loads
      const refused = yield* settleTool(f.registry, call({ ref: replay }, "external-denial", child))
      expect(refused.result.type).toBe("error")
      expect(f.requests.at(-1)).toMatchObject({ action: "external_directory", sessionID: child, resources: [original] })
      expect(f.controls.loads).toBe(before)
      f.controls.deniedExternal = undefined
      const restored = yield* settleTool(f.registry, call({ ref: replay }, "external-allow", child))
      expect(Schema.decodeUnknownSync(Page)(restored.output?.structured).content).toContain("retained row")
    }), (external) => Effect.promise(() => external[Symbol.asyncDispose]()))),
  )

  it.live("shares a baseline only by its distinct token and never grants unrelated handles or references", () =>
    withTools((f) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(f.root, "small.txt"), "old"))
      const read = yield* settleTool(f.registry, call({ path: "small.txt" }, "baseline"))
      const id = Schema.decodeUnknownSync(Navigation)(read.output?.structured).read.baseline!.id
      expect((yield* handoff(f, parent, child, id)).shared).toEqual([id])
      const resolved = yield* f.refs.resolveBaseline(id, child)
      const naked = ReadReferences.invocation({ sessionID: child, callID: "naked-artifact" })
      expect(Exit.isFailure(yield* f.refs.load(resolved.operation.artifact).pipe(
        Effect.provideService(ReadReferences.CurrentInvocation, naked), Effect.exit,
      ))).toBe(true)
      yield* f.refs.finish(naked, false)
      const rebound = ReadReferences.invocation({ sessionID: parent, callID: "rebind-scope" })
      expect(Exit.isFailure(yield* f.refs.prepare(rebound, {
        ...resolved.operation, scope: { kind: "lines", offset: 1, count: 1, normalization: "literal" },
      }).pipe(Effect.provideService(ReadReferences.CurrentInvocation, rebound), Effect.exit))).toBe(true)
      yield* f.refs.finish(rebound, false)
      yield* Effect.promise(() => Bun.write(path.join(f.root, "small.txt"), "new"))
      const changed = yield* settleTool(f.registry, call({ path: "small.txt", select: { since: id } }, "compare", child))
      expect(changed.result.type).toBe("text")
      expect(String(changed.result.value)).toContain("old")
      expect(String(changed.result.value)).toContain("new")
      expect((yield* settleTool(f.registry, call({ ref: id }, "wrong-kind", child))).result.type).toBe("error")
    })),
  )

  it.live("rechecks both placements after a handoff, including recipient-owned replay continuations and baselines", () =>
    withTools((f) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(f.root, "source.txt"), "original row 😀 0123456789\n".repeat(80)))
      const first = yield* settleTool(f.registry, call({ path: "source.txt" }, "first"))
      const initial = Schema.decodeUnknownSync(Navigation)(first.output?.structured).read
      const replay = initial.replay!.ref
      const baseline = initial.baseline!.id
      expect((yield* handoff(f, parent, child, replay + " " + baseline)).shared).toEqual([replay, baseline])
      const firstPage = yield* settleTool(f.registry, call({ ref: replay }, "shared-first", child))
      expect(firstPage.result.type).toBe("text")
      const next = Schema.decodeUnknownSync(Navigation)(firstPage.output?.structured).read.next!.ref
      const originalParent = f.sessions.get(parent)!
      const originalChild = f.sessions.get(child)!
      const loads = f.controls.loads

      f.sessions.set(parent, { ...originalParent, location: { directory: AbsolutePath.make(f.root + "-moved") } })
      expect((yield* settleTool(f.registry, call({ ref: next }, "owner-moved", child))).result.type).toBe("error")
      expect((yield* settleTool(f.registry, call({ path: "source.txt", select: { since: baseline } }, "baseline-owner-moved", child))).result.type).toBe("error")
      expect(f.controls.loads).toBe(loads)
      f.sessions.set(parent, originalParent)
      f.sessions.set(child, { ...originalChild, projectID: Project.ID.make("another-project") })
      expect((yield* settleTool(f.registry, call({ ref: replay }, "recipient-moved", child))).result.type).toBe("error")
      expect(f.controls.loads).toBe(loads)
      f.sessions.set(child, originalChild)
      expect((yield* settleTool(f.registry, call({ ref: next }, "restored", child))).result.type).toBe("text")
      expect((yield* settleTool(f.registry, call({ path: "source.txt", select: { since: baseline } }, "baseline-restored", child))).result.type).toBe("text")
    })),
  )

  it.live("rechecks the shared owner after pending permission and holds its placement while loading", () =>
    withTools((f) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(f.root, "source.txt"), "original row 😀 0123456789\n".repeat(80)))
      const first = yield* settleTool(f.registry, call({ path: "source.txt" }, "first"))
      const initial = Schema.decodeUnknownSync(Navigation)(first.output?.structured).read
      const replay = initial.replay!.ref
      const baseline = initial.baseline!.id
      yield* handoff(f, parent, child, replay + " " + baseline)
      const originalParent = f.sessions.get(parent)!
      for (const input of [{ ref: replay }, { path: "source.txt", select: { since: baseline } }]) {
        const entered = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        f.controls.holdPermission = { entered, release }
        const loads = f.controls.loads
        const pending = yield* settleTool(f.registry, call(input, "pending-permission", child)).pipe(
          Effect.forkChild({ startImmediately: true }),
        )
        yield* Deferred.await(entered)
        f.sessions.set(parent, { ...originalParent, location: { directory: AbsolutePath.make(f.root + "-moved") } })
        yield* Deferred.succeed(release, undefined)
        expect((yield* Fiber.join(pending)).result.type).toBe("error")
        expect(f.controls.loads).toBe(loads)
        f.sessions.set(parent, originalParent)
        f.controls.holdPermission = undefined
      }
      const entered = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()
      f.controls.holdLoad = { entered, release }
      const pending = yield* settleTool(f.registry, call({ ref: replay }, "held-load", child)).pipe(
        Effect.forkChild({ startImmediately: true }),
      )
      yield* Deferred.await(entered)
      for (const id of [parent, child])
        expect(Option.isNone(yield* SessionStore.withPlacement(f.store, id, "move", Effect.void))).toBe(true)
      expect(Option.isSome(yield* SessionStore.withPlacement(f.store, outsider, "move", Effect.void))).toBe(true)
      yield* Deferred.succeed(release, undefined)
      expect((yield* Fiber.join(pending)).result.type).toBe("text")
      for (const id of [parent, child])
        expect(Option.isSome(yield* SessionStore.withPlacement(f.store, id, "move", Effect.void))).toBe(true)
    })),
  )

  it.live("a shared source page rechecks both placements after consent and releases both on refusal", () =>
    withTools((f) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(f.root, "pages.txt"), "one\ntwo\nthree"))
      const first = yield* settleTool(f.registry, call({ path: "pages.txt", limit: 1 }, "source-page"))
      const ref = Schema.decodeUnknownSync(Navigation)(first.output?.structured).read.next!.ref
      expect((yield* handoff(f, parent, child, ref)).shared).toEqual([ref])
      expect((yield* f.refs.resolve(ref, child)).operation.kind).toBe("continue")
      for (const id of [parent, child]) {
        const entered = yield* Deferred.make<void>()
        const release = yield* Deferred.make<void>()
        f.controls.holdPermission = { entered, release }
        const pending = yield* settleTool(f.registry, call({ ref }, "consent-" + id, child)).pipe(
          Effect.forkChild({ startImmediately: true }),
        )
        yield* Deferred.await(entered)
        const original = f.sessions.get(id)!
        f.sessions.set(id, { ...original, location: { directory: AbsolutePath.make(f.root + "-moved") } })
        yield* Deferred.succeed(release, undefined)
        const refused = yield* Fiber.join(pending)
        expect(refused.result.type).toBe("error")
        expect(String(refused.result.value)).toContain("unavailable in this session")
        expect(refused.output).toBeUndefined()
        f.sessions.set(id, original)
        f.controls.holdPermission = undefined

        const moving = yield* SessionStore.withPlacement(f.store, id, "move",
          settleTool(f.registry, call({ ref }, "moving-" + id, child)))
        if (Option.isNone(moving)) throw new Error("Refused read kept its placement")
        expect(moving.value.result.type).toBe("error")
        expect(moving.value.output).toBeUndefined()
        expect(Option.isSome(yield* SessionStore.withPlacement(f.store, parent, "move", Effect.void))).toBe(true)
      }
      const resumed = yield* settleTool(f.registry, call({ ref }, "source-resumed", child))
      expect(resumed.result.type).toBe("text")
      expect(String(resumed.result.value)).toContain("two")
      const third = Schema.decodeUnknownSync(Navigation)(resumed.output?.structured).read.next!.ref
      const derived = yield* f.refs.resolve(third, child)
      expect(derived.ownerSessionID).toBe(parent)
      expect(derived.expiresAt).toBe((yield* f.refs.resolve(ref, parent)).expiresAt)
      expect(Exit.isFailure(yield* f.refs.resolve(third, parent).pipe(Effect.exit))).toBe(true)
      const sender = f.sessions.get(parent)!
      f.sessions.set(parent, { ...sender, location: { directory: AbsolutePath.make(f.root + "-moved") } })
      const refused = yield* settleTool(f.registry, call({ ref: third }, "third-moved", child))
      expect(refused.result.type).toBe("error")
      expect(refused.output).toBeUndefined()
      f.sessions.set(parent, sender)
      const restored = yield* settleTool(f.registry, call({ ref: third }, "third-restored", child))
      expect(restored.result.type).toBe("text")
      expect(String(restored.result.value)).toContain("three")
    })),
  )

  it.live("refuses unrelated sessions and another workspace even when a token is known", () =>
    withTools((f) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(f.root, "pages.txt"), "one\ntwo"))
      const first = yield* settleTool(f.registry, call({ path: "pages.txt", limit: 1 }, "pages"))
      const ref = Schema.decodeUnknownSync(Navigation)(first.output?.structured).read.next!.ref
      expect((yield* handoff(f, parent, outsider, ref)).shared).toEqual([])
      f.sessions.set(child, { ...f.sessions.get(child)!, location: { directory: AbsolutePath.make(f.root + "-other") } })
      expect((yield* handoff(f, parent, child, ref)).shared).toEqual([])
      expect(Exit.isFailure(yield* f.refs.resolve(ref, child).pipe(Effect.exit))).toBe(true)
      f.sessions.set(child, { ...f.sessions.get(child)!, location: Schema.decodeUnknownSync(Location.Ref)({
        directory: f.root, workspaceID: "wrk_read_other",
      }) })
      expect((yield* handoff(f, parent, child, ref)).shared).toEqual([])
      f.sessions.set(child, { ...f.sessions.get(child)!, location: { directory: AbsolutePath.make(f.root) },
        projectID: Project.ID.make("another-project") })
      expect((yield* handoff(f, parent, child, ref)).shared).toEqual([])
      f.sessions.set(child, { ...f.sessions.get(child)!, location: { directory: AbsolutePath.make(f.root) }, parentID: parent,
        projectID: Project.ID.global,
        time: { ...f.sessions.get(child)!.time, archived: DateTime.makeUnsafe(1) },
      })
      expect((yield* handoff(f, parent, child, ref)).shared).toEqual([])
      f.sessions.set(child, { ...f.sessions.get(child)!, time: { ...f.sessions.get(child)!.time, archived: undefined } })
      const unseen = "readref_" + "f".repeat(32)
      expect((yield* handoff(f, parent, child, unseen)).unavailable).toEqual([unseen])
      expect(Exit.isFailure(yield* f.refs.resolve(ref, child).pipe(Effect.exit))).toBe(true)
      expect((yield* handoff(f, parent, child, ref)).shared).toEqual([ref])
      yield* Effect.promise(() => Bun.write(path.join(f.root, "pages.txt"), "replacement"))
      const stale = yield* settleTool(f.registry, call({ ref }, "stale-child", child))
      expect(stale.result.type).toBe("error")
      expect(String(stale.result.value)).toContain("source changed")
    })),
  )

  it.live("bounds recipients per reference without broadening access or extending expiry", () =>
    withTools((f) => Effect.gen(function* () {
      yield* Effect.promise(() => Bun.write(path.join(f.root, "pages.txt"), "one\ntwo"))
      const first = yield* settleTool(f.registry, call({ path: "pages.txt", limit: 1 }, "recipient-cap"))
      const ref = Schema.decodeUnknownSync(Navigation)(first.output?.structured).read.next!.ref
      const expiresAt = (yield* f.refs.resolve(ref, parent)).expiresAt
      for (let index = 0; index <= ReadReferences.MAX_RECIPIENTS; index++) {
        const recipient = SessionSchema.ID.make("ses_read_recipient_" + index)
        f.sessions.set(recipient, { ...f.sessions.get(child)!, id: recipient })
        const result = yield* handoff(f, parent, recipient, ref)
        if (index < ReadReferences.MAX_RECIPIENTS) {
          expect(result.shared).toEqual([ref])
          expect((yield* f.refs.resolve(ref, recipient)).expiresAt).toBe(expiresAt)
        } else {
          expect(result.unavailable).toEqual([ref])
          expect(Exit.isFailure(yield* f.refs.resolve(ref, recipient).pipe(Effect.exit))).toBe(true)
        }
      }
      expect((yield* handoff(f, parent, SessionSchema.ID.make("ses_read_recipient_0"), ref)).shared).toEqual([ref])
    })),
  )

  it.effect("preserves original expiry and refuses failed or expired candidates", () =>
    withTools((f) => Effect.gen(function* () {
      const owner = ReadReferences.invocation({ sessionID: parent, callID: "candidate" })
      const operation: ReadReferences.ContinueOperation = {
        kind: "continue", source: { canonical: "/source", resource: "source", kind: "file" },
        revision: { kind: "sha256", digest: "a".repeat(64) }, representation: "text-lines",
        requested: { offset: 1 }, maximum: { maxLines: 10, maxBytes: 1024 }, offset: 2, limit: 1,
      }
      const candidate = yield* f.refs.prepare(owner, operation).pipe(Effect.provideService(ReadReferences.CurrentInvocation, owner))
      expect((yield* handoff(f, parent, child, candidate)).shared).toEqual([])
      yield* f.refs.finish(owner, false)
      expect((yield* handoff(f, parent, child, candidate)).shared).toEqual([])
      const current = ReadReferences.invocation({ sessionID: parent, callID: "active" })
      const ref = yield* f.refs.prepare(current, operation).pipe(Effect.provideService(ReadReferences.CurrentInvocation, current))
      yield* f.refs.finish(current, true)
      const expiry = (yield* f.refs.resolve(ref, parent)).expiresAt
      yield* adjust(ReadReferences.TTL_MILLIS - 1)
      expect((yield* handoff(f, parent, child, ref)).shared).toEqual([ref])
      expect((yield* f.refs.resolve(ref, child)).expiresAt).toBe(expiry)
      yield* adjust(1)
      expect(Exit.isFailure(yield* f.refs.resolve(ref, child).pipe(Effect.exit))).toBe(true)
      expect((yield* handoff(f, child, parent, ref)).shared).toEqual([])
    })),
  )
})

type Controls = {
  limits: { maxLines: number; maxBytes: number }
  loads: number
  denied?: string
  deniedExternal?: string
  holdPermission?: { entered: Deferred.Deferred<void>; release: Deferred.Deferred<void> }
  holdLoad?: { entered: Deferred.Deferred<void>; release: Deferred.Deferred<void> }
}
type Fixture = {
  root: string
  registry: ToolRegistry.Interface
  refs: ReadReferences.Interface
  store: SessionStore.Interface
  requests: PermissionV2.AssertInput[]
  controls: Controls
  sessions: Map<SessionSchema.ID, SessionSchema.Info>
}

function handoff(f: Fixture, from: SessionSchema.ID, to: SessionSchema.ID, text: string) {
  return Effect.gen(function* () {
    const current = ReadReferences.invocation({ sessionID: parent, callID: "handoff" })
    const result = yield* ReadSharing.transfer({
      references: f.refs, sessions: { get: (id) => Effect.succeed(f.sessions.get(id)) },
      location: location({ directory: AbsolutePath.make(f.root) }), from, to, text,
    }).pipe(Effect.provideService(ReadReferences.CurrentInvocation, current))
    yield* f.refs.finish(current, true)
    return result
  })
}

function withTools<A, E, R>(body: (fixture: Fixture) => Effect.Effect<A, E, R>) {
  return Effect.acquireUseRelease(Effect.promise(() => tmpdir()), (tmp) => {
    const controls: Controls = { limits: { maxLines: 2_000, maxBytes: 50 * 1024 }, loads: 0 }
    const requests: PermissionV2.AssertInput[] = []
    const info = (id: SessionSchema.ID, parentID?: SessionSchema.ID): SessionSchema.Info => ({
      id, parentID, projectID: Project.ID.global, cost: 0, title: id,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
      location: { directory: AbsolutePath.make(tmp.path) },
    })
    const sessions = new Map([[parent, info(parent)], [child, info(child, parent)], [outsider, info(outsider)]])
    const replacements: LayerNode.Replacements = [
      [Global.node, Global.layerWith({ data: path.join(tmp.path, "state") })],
      [Location.node, Layer.succeed(Location.Service, location({ directory: AbsolutePath.make(tmp.path) }))],
      [Config.node, Layer.succeed(Config.Service, Config.Service.of({
        entries: () => Effect.sync(() => [new Config.Document({
          type: "document", info: new Config.Info({ tool_output: new ConfigToolOutput.Info({
            max_lines: controls.limits.maxLines, max_bytes: controls.limits.maxBytes,
          }) }),
        })]),
      }))],
      [PermissionV2.node, Layer.succeed(PermissionV2.Service, PermissionV2.Service.of({
        evaluate: () => Effect.die("unused"), authorize: () => Effect.die("unused"), askExplicit: () => Effect.die("unused"),
        assert: (input) => Effect.gen(function* () {
          requests.push(input)
          if (input.action === "read" && input.sessionID === child && controls.holdPermission) {
            yield* Deferred.succeed(controls.holdPermission.entered, undefined)
            yield* Deferred.await(controls.holdPermission.release)
          }
          if ((input.action === "read" && input.sessionID === controls.denied) ||
            (input.action === "external_directory" && input.resources[0] === controls.deniedExternal))
            return yield* new PermissionV2.BlockedError({ rules: [{ action: input.action, resource: "*", effect: "deny" }] })
        }),
        ask: () => Effect.die("unused"), reply: () => Effect.die("unused"), cancelSession: () => Effect.void,
        get: () => Effect.die("unused"), forSession: () => Effect.die("unused"), list: () => Effect.die("unused"),
      }))],
    ]
    const outputs = Layer.effect(ToolOutputStore.Service, Effect.gen(function* () {
      const real = yield* ToolOutputStore.Service
      return ToolOutputStore.Service.of({
        ...real,
        bound: (input) => Effect.gen(function* () {
          if (input.toolCallID === "first") controls.limits = { maxLines: 8, maxBytes: 1_024 }
          return yield* real.bound(input)
        }),
        load: (handle) => Effect.gen(function* () {
          controls.loads++
          if (controls.holdLoad) {
            yield* Deferred.succeed(controls.holdLoad.entered, undefined)
            yield* Deferred.await(controls.holdLoad.release)
          }
          return yield* real.load(handle)
        }),
      })
    })).pipe(Layer.provide(AppNodeBuilder.build(ToolOutputStore.node, replacements)))
    const sessionStore = Layer.effect(SessionStore.Service, Effect.gen(function* () {
      const real = yield* SessionStore.Service
      return SessionStore.Service.of({ ...real, get: (id) => Effect.succeed(sessions.get(id)) })
    })).pipe(Layer.provide(AppNodeBuilder.build(SessionStore.node, replacements)))
    return Effect.gen(function* () {
      return yield* body({
        root: tmp.path, registry: yield* ToolRegistry.Service, refs: yield* ReadReferences.Service, store: yield* SessionStore.Service,
        controls, requests, sessions,
      })
    }).pipe(Effect.provide(AppNodeBuilder.build(LayerNode.group([
      ToolRegistry.node, ToolRegistry.toolsNode, ReadReferences.node, ToolOutputStore.node,
      FileReads.node, LocationMutation.node, ReadTool.node, SessionStore.node,
    ]), [...replacements, [ToolOutputStore.node, outputs], [SessionStore.node, sessionStore]])))
  }, (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()))
}
