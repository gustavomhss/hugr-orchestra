import { describe, expect, test } from "bun:test"
import path from "node:path"
import { mkdir, writeFile } from "node:fs/promises"
import { LLM, LLMClient, Message, SystemPart, ToolCallPart, ToolResultPart } from "@orchestra/llm"
import { DateTime, Effect, Layer, Scope } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Config } from "@orchestra/core/config"
import { PermissionSaved, PermissionV2 } from "@orchestra/core/permission"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Harness } from "@orchestra/core/test/session-runner-harness"
import { ContinuityTools } from "../src/v2/tools"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { SessionCompaction, SessionEvent, SessionMessage, SessionSubagentModels, SessionV2, SessionWorkingMemoryHost as Host } from "@orchestra/core/session"
import { ContinuityArchive } from "../src/v2/archive"
import { ContinuityMaskingV2 } from "../src/v2/masking"
import { ContinuityStrategy } from "../src/v2/strategy"
import { estimate } from "../src/masking-rules"
import { archiveDirectory, config, llm, model, recallTools, run, seed, sessionID, step } from "./fixture"

const it = run(Harness.layer({
  client: Layer.succeed(LLMClient.Service, LLMClient.Service.of({
    prepare: () => Effect.die("no transport"), generate: () => Effect.die("no auxiliary"),
    stream: () => { throw new Error("archive masking must not call a producer") },
  })),
  models: SessionRunnerModel.layerWith(() => Effect.succeed(model(10_000))),
  echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register({}))),
  systemContext: Harness.systemContextLayer,
  skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
  realPermissions: true, nodes: [PermissionSaved.node, ContinuityTools.toolsNode, ContinuityStrategy.stateNode],
}))

// Scope/registration/permission are real production services. The synthetic
// message corpus below tests only archive transformation, never native memory
// or provenance. Positive access uses the installed actual canonical tool.
const recallAccess = Effect.fnUntraced(function* (id: SessionV2.ID) {
  yield* seed(id)
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => {
    draft.update(AgentV2.defaultID, (agent) => {
      agent.permissions = [{ action: "context_recall", resource: "*", effect: "allow" }]
    })
    draft.default(AgentV2.defaultID)
  })
  const registry = yield* ToolRegistry.Service
  const permission = yield* PermissionV2.Service
  const state = yield* ContinuityStrategy.Service
  const agent = yield* agents.select(undefined)
  const rules = [...(agent.info?.permissions ?? [])]
  const materialized = yield* registry.materialize(rules, { advertisedNames: ["context_recall"] })
  const registration = materialized.registrationIdentity("context_recall")
  if (!registration || registration !== state.native.currentRecall() || !materialized.definitions.some((tool) => tool.name === "context_recall"))
    return yield* Effect.die("actual canonical recall fixture unavailable")
  const current = Effect.gen(function* () {
    const fresh = yield* agents.select(undefined)
    return fresh.id === agent.id && PermissionV2.evaluate("context_recall", "*", fresh.info?.permissions ?? []).effect === "allow" &&
      (yield* permission.evaluate({ sessionID: id, agent: fresh.id, action: "context_recall", resources: ["*"], save: [] })) === "allow" &&
      registry.currentRegistrationIdentity("context_recall") === registration
  }).pipe(Effect.catch(() => Effect.succeed(false)))
  return { tools: materialized.definitions, recallAccess: { registration, current } satisfies SessionCompaction.RecallAccess }
})

const strategy = (entries: ReturnType<typeof config>,
  shared = ContinuityStrategy.state(ContinuityStrategy.settings(entries))) =>
  Effect.gen(function* () {
    const database = yield* Database.Service
    const actual = yield* ContinuityStrategy.Service
    return ContinuityStrategy.make({
      database,
      db: database.db,
      events: yield* EventV2.Service,
      llm: llm(() => "## Objective\n- continue"),
      subagentModels: yield* SessionSubagentModels.Service,
      config: entries,
      readConfig: (yield* Config.Service).entries,
      state: { ...shared, native: actual.native },
      scope: yield* Scope.Scope,
    })
  })

// Eight steps of ~1000-token outputs against a 10k window (hard limit 7000): masking the steps older than the last
// five brings the request under the limit; the oldest is a protected planning tool.
const history = () => [
  Message.user("start"),
  ...step(0, "todowrite", `TODO ${"t".repeat(4_000)}`),
  ...Array.from({ length: 7 }, (_, index) => step(index + 1, "bash", `OUT${index + 1} ${"x".repeat(4_000)}`)).flat(),
]

const results = (messages: readonly Message[]) =>
  new Map(
    messages.flatMap((message) =>
      message.content.flatMap((part) => (part.type === "tool-result" ? [[part.id, part] as const] : [])),
    ),
  )

describe("ContinuityStrategy settings", () => {
  test("trigger, enabled and hard limit follow the legacy rules", () => {
    expect(ContinuityStrategy.settings([])).toEqual({ enabled: true, trigger: 0.4 })
    expect(ContinuityStrategy.settings(config({ continuity: { trigger: 0.5 } }))).toEqual({ enabled: true, trigger: 0.5 })
    expect(ContinuityStrategy.settings(config({ continuity: { trigger: 0.9 } })).trigger).toBe(0.4)
    expect(ContinuityStrategy.settings(config({ continuity: { enabled: false } })).enabled).toBe(false)
    expect(ContinuityStrategy.hardLimit(model(10_000))).toBe(7_000)
    expect(ContinuityStrategy.hardLimit(model(10_000, 5_000))).toBe(5_000)
    expect(
      ContinuityStrategy.tokenCount({ input: 10, output: 5, reasoning: 1, cache: { read: 100, write: Number.NaN } }),
    ).toBe(116)
  })

  test("Rivet alias uses the exact same defaults, trigger bounds and enable switch", () => {
    expect(ContinuityStrategy.settings(config({ rivet: {} }))).toEqual({ enabled: true, trigger: 0.4 })
    expect(ContinuityStrategy.settings(config({ rivet: { enabled: false, trigger: 0.5 } })))
      .toEqual({ enabled: false, trigger: 0.5 })
    for (const trigger of [-1, 0, 0.7, 0.9])
      expect(ContinuityStrategy.settings(config({ rivet: { trigger } }))).toEqual({ enabled: true, trigger: 0.4 })
  })

  test("same-document aliases must agree after normalization or fail closed", () => {
    for (const aliases of [
      { continuity: {}, rivet: { enabled: true, trigger: 0.4 } },
      { continuity: { trigger: 0.9 }, rivet: {} },
    ]) expect(ContinuityStrategy.settings(config(aliases))).toEqual({ enabled: true, trigger: 0.4 })
    expect(ContinuityStrategy.settings(config({
      continuity: { enabled: false, trigger: 0.5 }, rivet: { enabled: false, trigger: 0.5 },
    }))).toEqual({ enabled: false, trigger: 0.5 })
    for (const aliases of [
      { continuity: { enabled: false }, rivet: { enabled: true } },
      { continuity: { enabled: true }, rivet: { enabled: false } },
      { continuity: { trigger: 0.5 }, rivet: { trigger: 0.6 } },
      { continuity: { enabled: false, trigger: 0.5 }, rivet: { enabled: false, trigger: 0.6 } },
    ]) expect(ContinuityStrategy.settings(config(aliases))).toEqual({ enabled: false, trigger: 0.4 })
  })

  test("priority chooses a whole document across both aliases, not an independent field or name merge", () => {
    const legacy = config({ continuity: { enabled: false, trigger: 0.5 } })
    const current = config({ rivet: { trigger: 0.6 } })
    const empty = config({})
    expect(ContinuityStrategy.settings([...legacy, ...current, ...empty])).toEqual({ enabled: true, trigger: 0.6 })
    expect(ContinuityStrategy.settings([...current, ...legacy, ...empty])).toEqual({ enabled: false, trigger: 0.5 })
    expect(ContinuityStrategy.settings([...legacy, ...config({ rivet: {} })])).toEqual({ enabled: true, trigger: 0.4 })
    const conflict = config({ continuity: { enabled: true }, rivet: { enabled: false } })
    expect(ContinuityStrategy.settings([...current, ...conflict, ...empty])).toEqual({ enabled: false, trigger: 0.4 })
    expect(ContinuityStrategy.settings([...conflict, ...current, ...empty])).toEqual({ enabled: true, trigger: 0.6 })
  })
})

describe("ContinuityStrategy.transform", () => {
  test("masks old tool output over the hard limit and archives it in the legacy format", () =>
    it(
      Effect.gen(function* () {
        const shared = ContinuityStrategy.state(ContinuityStrategy.settings([]))
        let lookups = 0
        // The observer must never enter the creating session() path.
        const tracked = { ...shared, session: (id: SessionV2.ID) => { lookups++; return shared.session(id) } }
        const compaction = yield* strategy([], tracked)
        const foreign = SessionV2.ID.make("ses_foreign_mask_observation")
        expect(compaction.maskedResult?.(sessionID, "call_1")).toBeUndefined()
        expect(compaction.maskedResult?.(foreign, "call_1")).toBeUndefined()
        expect(lookups).toBe(0)
        const messages = history()
        const access = yield* recallAccess(sessionID)
        const view = yield* compaction.transform({ sessionID, messages, model: model(10_000), ...access })
        const masked = results(view)
        const original = results(messages)
        expect(compaction.maskedResult?.(sessionID, "call_1")).toBe(true)
        expect(compaction.maskedResult?.(sessionID, "call_2")).toBe(true)
        expect(compaction.maskedResult?.(sessionID, "call_0")).toBeUndefined()
        expect(compaction.maskedResult?.(sessionID, "call_7")).toBeUndefined()
        expect(compaction.maskedResult?.(sessionID, "no-such-call")).toBeUndefined()
        const afterTransform = lookups
        expect(compaction.maskedResult?.(foreign, "call_1")).toBeUndefined()
        expect(lookups).toBe(afterTransform)

        // Stored history is never changed.
        expect(original.get("call_1")?.result.value).toStartWith("OUT1 ")
        expect(masked.get("call_0")).toBe(original.get("call_0"))
        for (const call of ["call_3", "call_4", "call_5", "call_6", "call_7"])
          expect(masked.get(call)).toBe(original.get(call))
        const references = ["call_1", "call_2"].map((call) => {
          const value = String(masked.get(call)?.result.value)
          expect(value).toMatch(
            new RegExp(
              `^\\[masked tool result: bash command=cat file${call.slice(-1)} → completed, ~\\d+ tokens; scrubbed archive: context_recall \\{"reference":"[0-9a-f]{64}"\\}; stored: context_recall \\{"message_id":"msg_step_${call.slice(-1)}","part_id":"${call}"\\}\\]$`,
            ),
          )
          return /"reference":"([0-9a-f]{64})"/.exec(value)?.[1] ?? ""
        })

        const chunk = yield* ContinuityArchive.read(sessionID, references[0])
        expect(chunk?.first).toBe("msg_step_1")
        expect(chunk?.title).toBe("assistant message msg_step_1 (continuation 1/1)")
        expect(chunk?.markdown).toContain(`OUT1 ${"x".repeat(4_000)}`)
        const dir = archiveDirectory(sessionID)
        const index = yield* Effect.promise(() => Bun.file(path.join(dir, "index.json")).json())
        expect(index).toMatchObject({ version: 1, sessionID, references: [{ id: references[0] }, { id: references[1] }] })
        expect(yield* Effect.promise(() => Bun.file(path.join(dir, "memory.json")).json())).toEqual({
          version: 1,
          sessionID,
          entry: null,
          masks: [
            ["call_1", references[0]],
            ["call_2", references[1]],
          ],
        })

        // A fresh Location restores the masks and sends the same request.
        const restored = yield* strategy([])
        expect(restored.maskedResult?.(sessionID, "call_1")).toBeUndefined()
        // Without recall the observer does not load a persisted map either.
        expect(yield* restored.transform({ sessionID, messages, model: model(1_000_000), tools: [] })).toBe(messages)
        expect(restored.maskedResult?.(sessionID, "call_1")).toBeUndefined()
        expect(
          results(yield* restored.transform({ sessionID, messages, model: model(1_000_000), ...access })).get("call_1")?.result,
        ).toEqual(masked.get("call_1")?.result)
        expect(restored.maskedResult?.(sessionID, "call_1")).toBe(true)
        expect(restored.maskedResult?.(foreign, "call_1")).toBeUndefined()
        // A historical map entry still does NOT say the original is absent
        // from this actual request. Existing no-recall behavior wins.
        expect(yield* restored.transform({ sessionID, messages, model: model(10_000), tools: [] })).toBe(messages)
        expect(restored.maskedResult?.(sessionID, "call_1")).toBe(true)
      }),
    ))

  test("keeps full history when the seat cannot call context_recall", () =>
    it(
      Effect.gen(function* () {
        const compaction = yield* strategy([])
        const messages = history()
        expect(yield* compaction.transform({ sessionID, messages, model: model(10_000), tools: [] })).toBe(messages)
      }),
    ))

  test("archive relief needs actual canonical recall; it never reports a memory checkpoint", () =>
    it(
      Effect.gen(function* () {
        const target = model(10_000)
        const request = (tools: typeof recallTools) => LLM.request({ model: target, messages: history(), tools })
        const id = SessionV2.ID.make("ses_recall_relief")
        yield* seed(id)
        const input = (tools: typeof recallTools) => ({ sessionID: id, entries: [], model: target, request: request(tools) })
        const compaction = yield* strategy([])
        expect(yield* compaction.compactIfNeeded(input([]))).toBe(false)
        // A same-name definition alone is neither a native receipt nor a
        // grant. No memory publication or disguised archive success.
        expect(yield* compaction.compactIfNeeded(input(recallTools))).toBe(false)
        const messages = history()
        expect(yield* compaction.transform({ sessionID: id, messages, model: target, tools: recallTools })).toBe(messages)
        const access = yield* recallAccess(id)
        expect(results(yield* compaction.transform({ sessionID: id, messages, model: target, ...access })).get("call_1")?.result.value)
          .toContain("scrubbed archive: context_recall")
      }),
    ))

  test("ordinary full-envelope pressure with auto disabled rebuilds only after new authorized archive masks", () =>
    it(Effect.gen(function* () {
      const id = SessionV2.ID.make("ses_full_envelope_relief")
      const access = yield* recallAccess(id)
      const entries = config({ compaction: { auto: false } })
      const shared = ContinuityStrategy.state(ContinuityStrategy.settings(entries))
      const compaction = yield* strategy(entries, shared)
      const target = model(20_000), messages = history()
      const system = [SystemPart.make("fixture context ".repeat(2_000))]
      const low = LLM.request({ model: target, messages, tools: access.tools })
      const request = LLM.request({ model: target, messages, system, tools: access.tools })
      const input = { sessionID: id, entries: [], model: target, request, recallAccess: access.recallAccess }
      expect(estimate(messages)).toBeLessThan(ContinuityStrategy.hardLimit(target))
      expect(estimate({ system: request.system, messages: request.messages, tools: request.tools })).toBeGreaterThan(ContinuityStrategy.hardLimit(target))
      expect(yield* compaction.compactIfNeeded({ ...input, request: low })).toBe(false)
      expect(shared.session(id).loaded).toBe(false)
      // Manual and actual provider-overflow recovery are not archive successes.
      expect(yield* compaction.compact(input)).toBe(false)
      expect(yield* compaction.compactAfterOverflow(input)).toBe(false)
      shared.session(id).requested = true
      expect(yield* compaction.compactIfNeeded(input)).toBe(false)
      expect(shared.session(id).loaded).toBe(false)
      expect(yield* compaction.compactIfNeeded(input)).toBe(true)
      const rebuilt = yield* compaction.transform({ sessionID: id, messages, model: target, ...access })
      expect(results(rebuilt).get("call_1")?.result.value).toContain("scrubbed archive: context_recall")
      expect(results(messages).get("call_1")?.result.value).toBe(`OUT1 ${"x".repeat(4_000)}`)
      const refs = yield* ContinuityArchive.readMasks(id)
      expect(refs.length).toBeGreaterThan(0)
      const ref = refs.find(([call]) => call === "call_1")?.[1]
      expect(ref).toBeDefined()
      expect((yield* ContinuityArchive.read(id, ref!))?.markdown).toContain(`OUT1 ${"x".repeat(4_000)}`)
      const next = LLM.request({ model: target, messages: rebuilt, system, tools: access.tools })
      expect(estimate({ system: next.system, messages: next.messages, tools: next.tools })).toBeLessThan(ContinuityStrategy.hardLimit(target))
      expect(yield* compaction.compactIfNeeded({ ...input, request: next })).toBe(false)
      const sessions = yield* SessionV2.Service
      const storedEvents = yield* sessions.history({ sessionID: id, limit: 16 })
      expect(storedEvents.hasMore).toBe(false)
      expect(storedEvents.events.filter((event) => event.type.startsWith("session.next.compaction."))).toEqual([])
    })))

  for (const race of ["permission", "inactive marker"] as const) for (const phase of ["archive", "mask"] as const) {
    test(`full-envelope relief refuses a real ${race} change after ${phase} publication`, () =>
      it(Effect.gen(function* () {
        const id = SessionV2.ID.make(`ses_full_envelope_${race === "permission" ? "denied" : "inactive"}_${phase}`)
        const access = yield* recallAccess(id)
        const entries = config({ compaction: { auto: false } })
        const shared = ContinuityStrategy.state(ContinuityStrategy.settings(entries))
        const compaction = yield* strategy(entries, shared)
        const sessions = yield* SessionV2.Service
        const events = yield* EventV2.Service
        const { db } = yield* Database.Service
        const permission = yield* PermissionV2.Service
        const target = model(20_000), messages = history()
        const request = LLM.request({ model: target, messages, system: [SystemPart.make("fixture context ".repeat(2_000))], tools: access.tools })
        let changed = false
        const current = Effect.gen(function* () {
          // Real archive or mask-map I/O has completed. Establish actual
          // durable revocation or inactive v2 marker before cache publication.
          const file = phase === "archive" ? "index.json" : "memory.json"
          if (!changed && (yield* Effect.promise(() => Bun.file(path.join(archiveDirectory(id), file)).exists()))) {
            changed = true
            if (race === "permission") {
              yield* sessions.setPermission({ sessionID: id, permission: [{ permission: "context_recall", pattern: "*", action: "deny" }] }).pipe(Effect.orDie)
              expect(yield* permission.evaluate({ sessionID: id, agent: AgentV2.defaultID, action: "context_recall", resources: ["*"], save: [] })).toBe("deny")
            } else {
              // The real .2 event without a checkpoint can never authorize
              // a bound projection, and is not a legacy plain marker.
              yield* events.publish(SessionEvent.Compaction.EndedV2, { sessionID: id, messageID: SessionMessage.ID.create(),
                timestamp: yield* DateTime.now, reason: "manual", text: "inactive fixture marker", recent: "" })
              expect(yield* Host.markerKind(db, id)).toBe("inactive")
            }
          }
          return yield* access.recallAccess.current
        }).pipe(Effect.orDie)
        const racedAccess = { registration: access.recallAccess.registration, current }
        expect(yield* compaction.compactIfNeeded({ sessionID: id, entries: [], model: target, request, recallAccess: racedAccess })).toBe(false)
        expect(changed).toBe(true)
        const archived = yield* ContinuityArchive.list(id)
        const source = archived.find((item) => item.first === "msg_step_1")
        expect(source).toBeDefined()
        expect((yield* ContinuityArchive.read(id, source!.id))?.markdown).toContain(`OUT1 ${"x".repeat(4_000)}`)
        expect(results(messages).get("call_1")?.result.value).toBe(`OUT1 ${"x".repeat(4_000)}`)
        const persisted = yield* ContinuityArchive.readMasks(id)
        if (phase === "archive") expect(persisted).toEqual([])
        else {
          // The local mask file is real, but its membership is dormant
          // until a later ordinary, authorized reload. Never erase evidence.
          expect(persisted.find(([call]) => call === "call_1")?.[1]).toBe(source!.id)
          expect(shared.session(id).loaded).toBe(false)
          expect(shared.session(id).masksLoaded).toBe(false)
          expect(shared.session(id).masks.has("call_1")).toBe(false)
        }
        expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
        expect(yield* compaction.transform({ sessionID: id, messages, model: target, tools: access.tools, recallAccess: racedAccess })).toBe(messages)
        expect(yield* ContinuityArchive.readMasks(id)).toEqual(persisted)
        expect(yield* ContinuityArchive.list(id)).toEqual(archived)
        if (phase === "mask" && race === "permission") {
          // Both callers start with an actual dormant, persisted map. Let
          // the real initial grant succeed, then revoke in the first
          // post-read authorization before either caller can adopt the map.
          const memoryFile = path.join(archiveDirectory(id), "memory.json")
          const indexFile = path.join(archiveDirectory(id), "index.json")
          const disk = yield* Effect.promise(() => Bun.file(memoryFile).text())
          const manifest = yield* Effect.promise(() => Bun.file(indexFile).text())
          for (const operation of ["transform", "relieve"] as const) {
            yield* sessions.setPermission({ sessionID: id, permission: [] })
            expect(yield* permission.evaluate({ sessionID: id, agent: AgentV2.defaultID, action: "context_recall", resources: ["*"], save: [] })).toBe("allow")
            let checks = 0
            const afterRead = Effect.gen(function* () {
              checks++
              if (checks === 2) {
                expect(shared.session(id).loaded).toBe(false)
                expect(shared.session(id).masksLoaded).toBe(false)
                expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
                yield* sessions.setPermission({ sessionID: id, permission: [{ permission: "context_recall", pattern: "*", action: "deny" }] }).pipe(Effect.orDie)
                expect(yield* permission.evaluate({ sessionID: id, agent: AgentV2.defaultID, action: "context_recall", resources: ["*"], save: [] })).toBe("deny")
              }
              return yield* access.recallAccess.current
            }).pipe(Effect.orDie)
            const cold = { registration: access.recallAccess.registration, current: afterRead }
            if (operation === "transform") {
              expect(yield* compaction.transform({ sessionID: id, messages, model: target, tools: access.tools, recallAccess: cold })).toBe(messages)
            } else {
              expect(yield* compaction.compactIfNeeded({ sessionID: id, entries: [], model: target, request, recallAccess: cold })).toBe(false)
            }
            expect(checks).toBe(2)
            expect(shared.session(id).loaded).toBe(false)
            expect(shared.session(id).masksLoaded).toBe(false)
            expect(shared.session(id).masks.size).toBe(0)
            expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
            expect(yield* Effect.promise(() => Bun.file(memoryFile).text())).toBe(disk)
            expect(yield* Effect.promise(() => Bun.file(indexFile).text())).toBe(manifest)
          }
          yield* sessions.setPermission({ sessionID: id, permission: [] })
          expect(yield* permission.evaluate({ sessionID: id, agent: AgentV2.defaultID, action: "context_recall", resources: ["*"], save: [] })).toBe("allow")
          const reopened = yield* compaction.transform({ sessionID: id, messages, model: target, tools: access.tools, recallAccess: racedAccess })
          expect(results(reopened).get("call_1")?.result.value).toContain(`"reference":"${source!.id}"`)
          expect(compaction.maskedResult?.(id, "call_1")).toBe(true)
          expect(Array.from(shared.session(id).masks, ([call, ref]) => [call, ref] as const)).toEqual(persisted)
          expect(yield* ContinuityArchive.readMasks(id)).toEqual(persisted)
          expect(yield* ContinuityArchive.list(id)).toEqual(archived)
          expect(yield* Effect.promise(() => Bun.file(memoryFile).text())).toBe(disk)
          expect(yield* Effect.promise(() => Bun.file(indexFile).text())).toBe(manifest)
        }
        const storedEvents = yield* sessions.history({ sessionID: id, limit: 16 })
        expect(storedEvents.hasMore).toBe(false)
        const terminals = storedEvents.events.filter((event) => event.type.startsWith("session.next.compaction."))
        expect(terminals.map((event) => [event.type, event.durable?.version])).toEqual(race === "permission" ? [] : [[SessionEvent.Compaction.EndedV2.type, 2]])
      })))
  }

  test("leaves a request under the limit untouched", () =>
    it(
      Effect.gen(function* () {
        const compaction = yield* strategy([])
        const messages = [Message.user("hello"), ...step(1, "bash", "small")]
        const id = SessionV2.ID.make("ses_small")
        const access = yield* recallAccess(id)
        expect(yield* compaction.transform({ sessionID: id, messages, model: model(10_000), ...access })).toBe(messages)
      }),
    ))

  test("a failed archive load never gives the observer a usable mask membership", () =>
    it(Effect.gen(function* () {
      const id = SessionV2.ID.make("ses_broken_mask_observation")
      const root = archiveDirectory(id)
      yield* Effect.promise(async () => {
        await mkdir(root, { recursive: true })
        await writeFile(path.join(root, "memory.json"), "{broken")
      })
      const shared = ContinuityStrategy.state(ContinuityStrategy.settings([]))
      const compaction = yield* strategy([], shared)
      const messages = [Message.user("hello"), ...step(1, "bash", "small")]
      expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
      const access = yield* recallAccess(id)
      expect(yield* compaction.transform({ sessionID: id, messages, model: model(1_000_000), ...access })).toBe(messages)
      expect(shared.session(id).loaded).toBe(false)
      expect(shared.session(id).masksLoaded).toBe(false)
      expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
      // Even a map entry in an attempted/failed-load state is not a
      // positive observation. Fixture only, no actual source is exposed.
      shared.session(id).masks.set("call_1", "a".repeat(64))
      expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
      // A failed read is not an empty known map: pressure must leave the
      // unavailable prior file unchanged rather than publish replacements.
      const pressure = history(), target = model(10_000)
      expect(yield* compaction.compactIfNeeded({ sessionID: id, model: target, entries: [],
        request: LLM.request({ model: target, messages: pressure, tools: access.tools }), recallAccess: access.recallAccess })).toBe(false)
      expect(yield* compaction.transform({ sessionID: id, messages: pressure, model: target, ...access })).toBe(pressure)
      expect(compaction.maskedResult?.(id, "call_1")).toBeUndefined()
      expect(yield* Effect.promise(() => Bun.file(path.join(root, "memory.json")).text())).toBe("{broken")
      expect(yield* Effect.promise(() => Bun.file(path.join(root, "index.json")).exists())).toBe(false)
    })))

  for (const [name, info] of [
    ["legacy disable", { continuity: { enabled: false } }],
    ["Rivet disable", { rivet: { enabled: false } }],
    ["alias conflict", { continuity: { enabled: false }, rivet: { enabled: true } }],
  ] as const) {
    test(name + " uses the unmodified core compaction strategy", () =>
      it(
        Effect.gen(function* () {
          const compaction = yield* strategy(config(info))
          expect(compaction.maskedResult).toBeUndefined()
          const messages = history()
          expect(yield* compaction.transform({ sessionID, messages, model: model(10_000), tools: recallTools })).toBe(messages)
          yield* compaction.afterStep({
            sessionID,
            tokens: { input: 1_000_000, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
            model: undefined,
          })
        }),
      ))
  }
})

describe("ContinuityMaskingV2", () => {
  const call = ToolCallPart.make({ id: "call_err", name: "bash", input: { command: "make" } })
  test("a failed result keeps its first lines verbatim", () => {
    const lines = Array.from({ length: 30 }, (_, index) => `line ${index}`)
    const result = ToolResultPart.make({ id: "call_err", name: "bash", result: lines.join("\n"), resultType: "error" })
    const stub = ContinuityMaskingV2.stub(call, result, "a".repeat(64))
    expect(stub).toStartWith(lines.slice(0, 20).join("\n"))
    expect(stub).toContain("[masked 10 more lines: bash command=make → failed")
    expect(stub).not.toContain("line 20")
  })

  test("actual normalized media costs an attachment, not its base64, and is never masked", () => {
    const payload = "data:image/png;base64," + "A".repeat(64_000)
    const mediaCall = ToolCallPart.make({ id: "call_media", name: "screenshot", input: {} })
    const mediaResult = ToolResultPart.make({ id: "call_media", name: "screenshot", resultType: "content",
      result: [{ type: "file", mime: "image/png", uri: payload }] })
    const messages = [Message.make({ id: "msg_media", role: "assistant", content: [mediaCall] }), Message.tool(mediaResult),
      Message.user("next")]
    expect(ContinuityMaskingV2.urgent(messages, new Map())).toEqual([])
    const preserved = results(ContinuityMaskingV2.apply(messages, new Map([[mediaCall.id, "a".repeat(64)]]))).get(mediaCall.id)
    // Message normalization may copy the object. The physical native result
    // type, exact content and every URI byte must still be unchanged.
    expect(preserved).toEqual(mediaResult)
    if (preserved?.result.type !== "content") throw new Error("native media result changed type")
    expect(preserved.result.value).toHaveLength(1)
    const file = preserved.result.value[0]
    if (file?.type !== "file") throw new Error("native attachment changed type")
    expect(file.mime).toBe("image/png")
    expect(file.uri).toBe(payload)
    expect(Buffer.compare(Buffer.from(file.uri, "utf8"), Buffer.from(payload, "utf8"))).toBe(0)
    const size = estimate({ messages })
    expect(size).toBeGreaterThanOrEqual(1600)
    expect(size).toBeLessThan(2000)
    const ordinary = ToolResultPart.make({ id: mediaCall.id, name: mediaCall.name, resultType: "json",
      result: { type: "file", mime: "image/png", uri: payload } })
    expect(estimate({ messages: [Message.tool(ordinary)] })).toBeGreaterThan(10_000)
    const nativeError = ToolResultPart.make({ id: mediaCall.id, name: mediaCall.name, resultType: "error",
      result: { content: [{ type: "file", mime: "image/png", uri: payload }], error: { message: "failed" } } })
    expect(ContinuityMaskingV2.hasMedia(nativeError)).toBe(true)
  })

  test("ambiguous repeated call identity or mismatched tool name never projects a mask", () => {
    const messages = [...step(1, "bash", "a".repeat(4_000)), ...step(1, "bash", "b".repeat(4_000)), Message.user("next")]
    expect(ContinuityMaskingV2.urgent(messages, new Map())).toEqual([])
    const masks = new Map([["call_1", "a".repeat(64)]])
    expect(ContinuityMaskingV2.apply(messages, masks)).toEqual(messages)
  })

  test("urgent masking spares only the latest message", () => {
    const messages = [...step(1, "bash", "a".repeat(400)), ...step(2, "bash", "b".repeat(400))]
    expect(ContinuityMaskingV2.candidates(messages, new Map())).toEqual([])
    expect(ContinuityMaskingV2.urgent(messages, new Map()).map((item) => item.result.id)).toEqual(["call_1"])
  })
})
