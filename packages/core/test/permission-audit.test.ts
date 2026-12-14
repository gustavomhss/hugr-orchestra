import { expect } from "bun:test"
import path from "path"
import { symlink, unlink } from "node:fs/promises"
import { eq } from "drizzle-orm"
import { Deferred, Effect, Fiber, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import { Location } from "@orchestra/core/location"
import { PermissionV2 } from "@orchestra/core/permission"
import { PermissionSaved } from "@orchestra/core/permission/saved"
import { ProjectTable } from "@orchestra/core/project/sql"
import { SessionV2 } from "@orchestra/core/session"
import { SessionTable } from "@orchestra/core/session/sql"
import { SessionStore } from "@orchestra/core/session/store"
import { BashTool } from "@orchestra/core/tool/bash"
import { GlobTool } from "@orchestra/core/tool/glob"
import { GrepTool } from "@orchestra/core/tool/grep"
import { ReadTool } from "@orchestra/core/tool/read"
import { WriteTool } from "@orchestra/core/tool/write"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { Omni } from "../src/omni"
import { ReadReferences } from "../src/tool/read-references"
import { ReadSharing } from "../src/tool/read-sharing"
import { tmpdir } from "./fixture/tmpdir"
import { tempLocationLayer } from "./fixture/location"
import { expectSpawn } from "./fixture/omni-expect"
import { toolIdentity } from "./lib/tool"
import { testEffect } from "./lib/effect"

const sessionID = SessionV2.ID.make("ses_permission_audit")
const agentID = AgentV2.ID.make("audit")
const it = testEffect(
  AppNodeBuilder.build(
    LayerNode.group([
      Location.node,
      Database.node,
      EventV2.node,
      SessionStore.node,
      PermissionSaved.node,
      AgentV2.node,
      PermissionV2.node,
      ToolRegistry.node,
      ToolRegistry.toolsNode,
      BashTool.node,
      GlobTool.node,
      GrepTool.node,
      ReadTool.node,
      ReadReferences.node,
      WriteTool.node,
      FSUtil.node,
    ]),
    [
      [Location.node, tempLocationLayer],
      [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
    ],
  ),
)

function sessionRules(rules: PermissionV2.Ruleset, id = sessionID) {
  return Effect.gen(function* () {
    const database = yield* Database.Service
    yield* database.db
      .update(SessionTable)
      .set({
        permission: rules.map((rule) => ({
          permission: rule.action,
          pattern: rule.resource,
          action: rule.effect,
        })),
      })
      .where(eq(SessionTable.id, id))
      .run()
      .pipe(Effect.orDie)
  })
}

function setup(agentRules: PermissionV2.Ruleset, rules: PermissionV2.Ruleset = []) {
  return Effect.gen(function* () {
    const database = yield* Database.Service
    const location = yield* Location.Service
    const agents = yield* AgentV2.Service
    yield* database.db
      .insert(ProjectTable)
      .values({ id: location.project.id, worktree: location.directory, sandboxes: [] })
      .onConflictDoNothing()
      .run()
      .pipe(Effect.orDie)
    yield* database.db
      .insert(SessionTable)
      .values({
        id: sessionID,
        project_id: location.project.id,
        directory: location.directory,
        slug: "permission-audit",
        title: "permission audit",
        version: "test",
        agent: agentID,
      })
      .run()
      .pipe(Effect.orDie)
    yield* agents.transform((draft) =>
      draft.update(agentID, (agent) => {
        agent.permissions = [...agentRules]
      }),
    )
    yield* sessionRules(rules)
    const fs = yield* FSUtil.Service
    yield* fs.ensureDir(path.join(location.directory, "private"))
    yield* fs.writeFileString(path.join(location.directory, "private", "secret.txt"), "PRIVATE_SENTINEL")
  })
}

it.live(
  "Session-specific deny keeps shipped read visible but prevents reading and writing private files despite saved allow",
  () =>
    Effect.gen(function* () {
      yield* setup(
        [{ action: "*", resource: "*", effect: "allow" }],
        [
          { action: "read", resource: "private/**", effect: "deny" },
          { action: "edit", resource: "private/**", effect: "deny" },
        ],
      )
      const saved = yield* PermissionSaved.Service
      const location = yield* Location.Service
      yield* saved.add({ projectID: location.project.id, action: "read", resources: ["*"] })
      yield* saved.add({ projectID: location.project.id, action: "edit", resources: ["*"] })
      const registry = yield* ToolRegistry.Service
      const store = yield* SessionStore.Service
      const tools = yield* registry.materialize(yield* store.permissions(sessionID))
      expect(tools.definitions.some((tool) => tool.name === "read")).toBe(true)
      const read = yield* tools.settle({
        sessionID,
        ...toolIdentity,
        agent: agentID,
        call: {
          type: "tool-call",
          name: "read",
          id: "deny-read",
          input: { path: "private/secret.txt" },
        },
      })
      expect(read.result.type).toBe("error")
      expect(JSON.stringify(read)).not.toContain("PRIVATE_SENTINEL")
      const write = yield* tools.settle({
        sessionID,
        ...toolIdentity,
        agent: agentID,
        call: {
          type: "tool-call",
          name: "write",
          id: "deny-write",
          input: { path: "private/secret.txt", content: "changed" },
        },
      })
      expect(write.result.type).toBe("error")
      const fs = yield* FSUtil.Service
      expect(yield* fs.readFileString(path.join(location.directory, "private/secret.txt"))).toBe("PRIVATE_SENTINEL")
    }),
)

it.live("a real Session handoff does not transfer read or external-directory approval", () =>
  Effect.gen(function* () {
    yield* setup([{ action: "*", resource: "*", effect: "allow" }])
    const database = yield* Database.Service
    const location = yield* Location.Service
    const sessions = yield* SessionStore.Service
    const registry = yield* ToolRegistry.Service
    const references = yield* ReadReferences.Service
    const saved = yield* PermissionSaved.Service
    const external = yield* Effect.acquireRelease(
      Effect.promise(() => tmpdir()),
      (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
    )
    const file = path.join(external.path, "pages.txt")
    yield* Effect.promise(() => Bun.write(file, "source page\nrecipient page"))
    const child = SessionV2.ID.make("ses_permission_recipient")
    yield* database.db.insert(SessionTable).values({
      id: child, parent_id: sessionID, project_id: location.project.id, directory: location.directory,
      slug: "recipient", title: "recipient", version: "test", agent: agentID,
    }).run().pipe(Effect.orDie)
    const tools = yield* registry.materialize()
    const first = yield* tools.settle({
      ...toolIdentity, sessionID, agent: agentID,
      call: { type: "tool-call", name: "read", id: "first-page", input: { path: file, limit: 1 } },
    })
    expect(first.result.type).toBe("text")
    expect(String(first.result.value)).toContain("source page")
    const page = Schema.Struct({ read: Schema.Struct({ next: Schema.Struct({ ref: Schema.String }) }) })
    const ref = Schema.decodeUnknownSync(page)(first.output?.structured).read.next.ref
    const handoff = ReadReferences.invocation({ sessionID, callID: "handoff" })
    const transferred = yield* ReadSharing.transfer({ references, sessions, location, from: sessionID, to: child, text: ref })
      .pipe(Effect.provideService(ReadReferences.CurrentInvocation, handoff))
    yield* references.finish(handoff, true)
    expect(transferred.shared).toEqual([ref])

    const next = (id: string) => tools.settle({
      ...toolIdentity, sessionID: child, agent: agentID,
      call: { type: "tool-call", name: "read", id, input: { ref } },
    })
    for (const action of ["external_directory", "read"]) {
      yield* saved.add({ projectID: location.project.id, action, resources: ["*"] })
      yield* database.db.update(SessionTable)
        .set({ permission: [{ permission: action, pattern: "*", action: "deny" }] })
        .where(eq(SessionTable.id, child)).run().pipe(Effect.orDie)
      const refused = yield* next("denied-" + action)
      expect(refused.result.type).toBe("error")
      expect(String(refused.result.value)).toContain("deny rules: " + action)
      expect(JSON.stringify(refused)).not.toContain("recipient page")
    }
    yield* database.db.update(SessionTable).set({ permission: [] })
      .where(eq(SessionTable.id, child)).run().pipe(Effect.orDie)
    const allowed = yield* next("approved")
    expect(allowed.result.type).toBe("text")
    expect(String(allowed.result.value)).toContain("recipient page")
  }),
)

for (const name of ["write", "bash", "grep", "glob"] as const) {
  it.live(`concurrent ${name} calls honor the current Session deny despite a shared project grant`, () =>
    Effect.gen(function* () {
      if (name !== "write") expectSpawn(import.meta.path)
      const action = name === "write" ? "edit" : name
      yield* setup([{ action, resource: "*", effect: "ask" }])
      const database = yield* Database.Service
      const location = yield* Location.Service
      const saved = yield* PermissionSaved.Service
      const registry = yield* ToolRegistry.Service
      const fs = yield* FSUtil.Service
      const permission = yield* PermissionV2.Service
      const child = SessionV2.ID.make("ses_permission_child")
      yield* database.db.insert(SessionTable).values({
        id: child, parent_id: sessionID, project_id: location.project.id, directory: location.directory,
        slug: "child", title: "child", version: "test", agent: agentID,
      }).run().pipe(Effect.orDie)
      const resource = (file: string) => {
        if (name === "write") return file
        if (name === "bash") return `echo granted > ${file}`
        return name === "grep" ? "PRIVATE" : "*.txt"
      }
      const decision = (id: typeof sessionID, file: string) => permission.evaluate({
        sessionID: id, agent: agentID, action, resources: [resource(file)],
      })
      expect(yield* decision(child, "blocked-" + child + ".txt")).toBe("ask")
      yield* saved.add({ projectID: location.project.id, action, resources: ["*"] })

      // Hold the materialization fixed while swapping the Session rules.
      const tools = yield* registry.materialize()
      const invoke = (id: typeof sessionID, file: string) => tools.settle({
        ...toolIdentity, sessionID: id, agent: agentID,
        call: {
          type: "tool-call", id: name + "-" + file, name,
          input: name === "write" ? { path: file, content: "granted" }
            : name === "bash" ? { command: resource(file) }
            : { path: "private", pattern: resource(file) },
        },
      })
      for (const denied of [child, sessionID]) {
        const allowed = denied === child ? sessionID : child
        yield* sessionRules([{ action, resource: "*", effect: "deny" }], denied)
        yield* sessionRules([], allowed)
        const target = "allowed-" + allowed + ".txt"
        const blocked = "blocked-" + denied + ".txt"
        expect(yield* decision(allowed, target)).toBe("allow")
        expect(yield* decision(denied, blocked)).toBe("deny")
        const before = Omni.snapshot()
        const pair = yield* Effect.all({
          accepted: invoke(allowed, target),
          refused: invoke(denied, blocked),
        }, { concurrency: 2 })
        expect(pair.accepted.result.type).not.toBe("error")
        expect(pair.refused.result.type).toBe("error")
        if (name === "grep" || name === "glob") {
          const sentinel = name === "grep" ? "PRIVATE_SENTINEL" : "secret.txt"
          expect(String(pair.accepted.result.value)).toContain(sentinel)
          expect(JSON.stringify(pair.refused)).not.toContain(sentinel)
          // Search errors are generic. Measure a separate refusal without a concurrent allowed spawn.
          const after = Omni.snapshot()
          expect(after.spawns).toBeGreaterThan(before.spawns)
          const isolated = yield* invoke(denied, "isolated-" + blocked)
          expect(isolated.result.type).toBe("error")
          expect(JSON.stringify(isolated)).not.toContain(sentinel)
          expect(Omni.snapshot()).toEqual(after)
          continue
        }
        expect(String(pair.refused.result.value)).toContain("deny rules: " + action)
        if (name === "bash") expect(pair.accepted.output?.structured).toMatchObject({ exit: 0 })
        expect((yield* fs.readFileString(path.join(location.directory, target))).trim()).toBe("granted")
        expect(yield* fs.exists(path.join(location.directory, blocked))).toBe(false)
      }
    }),
  )
}

// Real native searches, not the missing-ripgrep fixture. Use only disposable Linux paths.
for (const name of ["grep", "glob"] as const) {
  it.live.skipIf(process.platform !== "linux")(`native ${name} honors external-directory denial despite a project grant`, () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      yield* setup([
        { action: "external_directory", resource: "*", effect: "ask" },
        { action: name, resource: "*", effect: "allow" },
      ])
      const location = yield* Location.Service
      const saved = yield* PermissionSaved.Service
      const registry = yield* ToolRegistry.Service
      const fs = yield* FSUtil.Service
      const external = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
      )
      const directory = yield* fs.realPath(external.path)
      const file = "external-only.txt"
      const sentinel = "BOUNDARY-external"
      yield* fs.writeFileString(path.join(directory, file), sentinel)
      yield* saved.add({ projectID: location.project.id, action: "external_directory", resources: [path.join(directory, "*")] })
      const tools = yield* registry.materialize()
      const invoke = (id: string) => tools.settle({
        ...toolIdentity, sessionID, agent: agentID,
        call: { type: "tool-call", name, id, input: { path: directory, pattern: name === "grep" ? "BOUNDARY" : "*.txt" } },
      })
      const accepted = yield* invoke("external-allowed")
      expect(accepted.result.type).toBe("text")
      expect(String(accepted.result.value)).toContain(name === "grep" ? sentinel : file)
      yield* sessionRules([{ action: "external_directory", resource: "*", effect: "deny" }])
      const before = Omni.snapshot()
      const refused = yield* invoke("external-denied")
      expect(refused.result.type).toBe("error")
      expect(JSON.stringify(refused)).not.toContain(sentinel)
      expect(JSON.stringify(refused)).not.toContain(file)
      expect(Omni.snapshot()).toEqual(before)
    }),
  )

  it.live.skipIf(process.platform !== "linux")(`native ${name} refuses a search root changed during consent`, () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      yield* setup([
        { action: "external_directory", resource: "*", effect: "deny" },
        { action: name, resource: "*", effect: "ask" },
      ])
      const location = yield* Location.Service
      const registry = yield* ToolRegistry.Service
      const fs = yield* FSUtil.Service
      const permission = yield* PermissionV2.Service
      const events = yield* EventV2.Service
      const external = yield* Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (dir) => Effect.promise(() => dir[Symbol.asyncDispose]()),
      )
      const link = path.join(location.directory, "search-root")
      yield* fs.writeFileString(path.join(location.directory, "private", "internal-only.txt"), "BOUNDARY-internal")
      yield* fs.writeFileString(path.join(external.path, "external-only.txt"), "BOUNDARY-external")
      yield* Effect.promise(() => symlink(path.join(location.directory, "private"), link))
      const tools = yield* registry.materialize()
      const invoke = (id: string, changed: boolean) => Effect.scoped(Effect.gen(function* () {
        const asked = yield* Deferred.make<PermissionV2.Request>()
        const unsubscribe = yield* events.listen((event) =>
          event.type === PermissionV2.Event.Asked.type
            ? Deferred.succeed(asked, Schema.decodeUnknownSync(PermissionV2.Request)(event.data)).pipe(Effect.asVoid)
            : Effect.void,
        )
        yield* Effect.addFinalizer(() => unsubscribe)
        const waiting = yield* tools.settle({
          ...toolIdentity, sessionID, agent: agentID,
          call: { type: "tool-call", name, id, input: { path: "search-root", pattern: name === "grep" ? "BOUNDARY" : "*.txt" } },
        }).pipe(Effect.forkChild)
        const request = yield* Effect.raceFirst(
          Deferred.await(asked),
          Fiber.join(waiting).pipe(Effect.andThen(Effect.fail(new Error("search did not wait for consent")))),
        )
        expect(request.action).toBe(name)
        if (changed) yield* Effect.promise(async () => {
          await unlink(link)
          await symlink(external.path, link)
        })
        const before = Omni.snapshot()
        yield* permission.reply({ requestID: request.id, reply: "once" })
        const result = yield* Fiber.join(waiting)
        if (!changed) {
          expect(result.result.type).toBe("text")
          expect(String(result.result.value)).toContain(name === "grep" ? "BOUNDARY-internal" : "internal-only.txt")
          expect(Omni.snapshot().spawns).toBeGreaterThan(before.spawns)
        } else {
          expect(result.result.type).toBe("error")
          expect(JSON.stringify(result)).not.toContain("BOUNDARY-external")
          expect(JSON.stringify(result)).not.toContain("external-only.txt")
          expect(Omni.snapshot()).toEqual(before)
        }
      }))
      yield* invoke("stable-consent", false)
      yield* invoke("changed-consent", true)
    }),
  )
}

it.effect("Session allow overrides agent ask while missing-agent deny remains closed", () =>
  Effect.gen(function* () {
    yield* setup(
      [{ action: "read", resource: "*", effect: "ask" }],
      [{ action: "read", resource: "*", effect: "allow" }],
    )
    const permission = yield* PermissionV2.Service
    const input = { sessionID, action: "read", resources: ["private/secret.txt"] }
    expect(yield* permission.evaluate(input)).toBe("allow")
    yield* permission.authorize(input)
    expect(yield* permission.list()).toEqual([])
    expect(yield* permission.evaluate({ ...input, agent: AgentV2.ID.make("missing-audit-agent") })).toBe("deny")
  }),
)

for (const explicit of [false, true]) {
  for (const reply of ["once", "always"] as const) {
    it.live(
      `Session deny introduced during ${explicit ? "explicit" : "ordinary"} Ask prevents ${reply} and saves no grant`,
      () =>
        Effect.gen(function* () {
          yield* setup([{ action: "edit", resource: "*", effect: "ask" }])
          const permission = yield* PermissionV2.Service
          const events = yield* EventV2.Service
          const saved = yield* PermissionSaved.Service
          const asked = yield* Deferred.make<PermissionV2.Request>()
          const replies: unknown[] = []
          const executed: string[] = []
          const unsubscribe = yield* events.listen((event) => {
            if (event.type === PermissionV2.Event.Asked.type)
              return Deferred.succeed(asked, Schema.decodeUnknownSync(PermissionV2.Request)(event.data)).pipe(
                Effect.asVoid,
              )
            if (event.type === PermissionV2.Event.Replied.type)
              return Effect.sync(() => {
                replies.push(event.data)
              })
            return Effect.void
          })
          yield* Effect.addFinalizer(() => unsubscribe)
          const input = { sessionID, agent: agentID, action: "edit", resources: ["private/secret.txt"], save: ["*"] }
          const fiber = yield* (explicit ? permission.askExplicit(input) : permission.authorize(input)).pipe(
            Effect.andThen(
              Effect.sync(() => {
                executed.push("executed")
              }),
            ),
            Effect.result,
            Effect.forkChild,
          )
          const request = yield* Deferred.await(asked)
          yield* sessionRules([{ action: "edit", resource: "private/**", effect: "deny" }])
          yield* permission.reply({ requestID: request.id, reply })
          const result = yield* Fiber.join(fiber)
          expect(result).toMatchObject({ _tag: "Failure", failure: { _tag: "PermissionV2.BlockedError" } })
          expect(executed).toEqual([])
          expect(yield* saved.list()).toEqual([])
          expect(yield* permission.list()).toEqual([])
          expect(replies).toEqual([{ sessionID, requestID: request.id, reply: "reject" }])
        }),
    )
  }
}

it.live("explicit intent still requires a live reply despite Session and saved allow", () =>
  Effect.gen(function* () {
    yield* setup(
      [{ action: "edit", resource: "*", effect: "allow" }],
      [{ action: "edit", resource: "*", effect: "allow" }],
    )
    const permission = yield* PermissionV2.Service
    const events = yield* EventV2.Service
    const saved = yield* PermissionSaved.Service
    const location = yield* Location.Service
    yield* saved.add({ projectID: location.project.id, action: "edit", resources: ["*"] })
    const before = yield* saved.list()
    const asked = yield* Deferred.make<PermissionV2.Request>()
    const unsubscribe = yield* events.listen((event) =>
      event.type === PermissionV2.Event.Asked.type
        ? Deferred.succeed(asked, Schema.decodeUnknownSync(PermissionV2.Request)(event.data)).pipe(Effect.asVoid)
        : Effect.void,
    )
    yield* Effect.addFinalizer(() => unsubscribe)
    const fiber = yield* permission
      .askExplicit({ sessionID, action: "edit", resources: ["private/secret.txt"], save: ["*"] })
      .pipe(Effect.result, Effect.forkChild)
    const request = yield* Effect.raceFirst(
      Deferred.await(asked),
      Fiber.join(fiber).pipe(Effect.andThen(Effect.fail(new Error("explicit intent skipped its live reply")))),
    )
    expect(request.save).toBeUndefined()
    yield* permission.reply({ requestID: request.id, reply: "always" })
    expect(yield* Fiber.join(fiber)).toMatchObject({ _tag: "Success" })
    expect(yield* saved.list()).toEqual(before)
  }),
)

it.live("removing a Session during Ask declines its approval without saving a grant", () =>
  Effect.gen(function* () {
    yield* setup([{ action: "edit", resource: "*", effect: "ask" }])
    const permission = yield* PermissionV2.Service
    const events = yield* EventV2.Service
    const database = yield* Database.Service
    const saved = yield* PermissionSaved.Service
    const asked = yield* Deferred.make<PermissionV2.Request>()
    const replies: unknown[] = []
    const unsubscribe = yield* events.listen((event) => {
      if (event.type === PermissionV2.Event.Asked.type)
        return Deferred.succeed(asked, Schema.decodeUnknownSync(PermissionV2.Request)(event.data)).pipe(Effect.asVoid)
      if (event.type === PermissionV2.Event.Replied.type)
        return Effect.sync(() => {
          replies.push(event.data)
        })
      return Effect.void
    })
    yield* Effect.addFinalizer(() => unsubscribe)
    const fiber = yield* permission
      .authorize({ sessionID, action: "edit", resources: ["private/secret.txt"], save: ["*"] })
      .pipe(Effect.result, Effect.forkChild)
    const request = yield* Deferred.await(asked)
    yield* database.db.delete(SessionTable).where(eq(SessionTable.id, sessionID)).run().pipe(Effect.orDie)
    yield* permission.reply({ requestID: request.id, reply: "always" })
    expect(yield* Fiber.join(fiber)).toMatchObject({ _tag: "Failure", failure: { _tag: "PermissionV2.DeclinedError" } })
    expect(yield* permission.list()).toEqual([])
    expect(yield* saved.list()).toEqual([])
    expect(replies).toEqual([{ sessionID, requestID: request.id, reply: "reject" }])
  }),
)
