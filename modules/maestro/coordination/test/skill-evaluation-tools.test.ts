import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { eq } from "drizzle-orm"
import { DateTime, Deferred, Effect, Fiber, Layer, Option, Schema, type Scope } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { PermissionV2 } from "@orchestra/core/permission"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionMessage, SessionSchema, SessionStore } from "@orchestra/core/session"
import { SessionExecution } from "@orchestra/core/session/execution"
import { SessionEvent } from "@orchestra/core/session/event"
import { SessionProjector } from "@orchestra/core/session/projector"
import { SessionRunCoordinator } from "@orchestra/core/session/run-coordinator"
import { SessionInputTable, SessionMessageTable, SessionTable } from "@orchestra/core/session/sql"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { MaestroSeats } from "../src/v2/seats-service"
import { SkillEvaluationSchema } from "../src/v2/skills/evaluation-schema"
import { MaestroToolsV2 } from "../src/v2/tools"
import { MaestroToolGate } from "../src/v2/tools/gate"
import { MaestroSkillEvaluationTools } from "../src/v2/tools/skill-evaluate"
import { MaestroReviewTools } from "../src/v2/tools/review"

const parentID = SessionSchema.ID.make("ses_skill_parent")
const childID = SessionSchema.ID.make("ses_skill_child")
const projectID = Project.ID.make("skill-evaluation-project")
const allow = [{ action: "*", resource: "*", effect: "allow" as const }]
const temporary = (prefix: string) =>
  Effect.acquireRelease(
    Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), prefix))),
    (directory) => Effect.promise(() => fs.rm(directory, { recursive: true, force: true })),
  )
// The actual native coordinator owns exclusivity; this fixture must never start a model or runner.
const execution = Layer.effect(
  SessionExecution.Service,
  Effect.gen(function* () {
    const coordinator = yield* SessionRunCoordinator.make<SessionSchema.ID, never>({
      drain: () => Effect.die("Evaluation started execution"),
    })
    return SessionExecution.Service.of({
      active: coordinator.active,
      exclusive: coordinator.exclusive,
      resume: coordinator.run,
      wake: coordinator.wake,
      interrupt: coordinator.interrupt,
      withRunner: () => Effect.die("Evaluation acquired a runner"),
    })
  }),
)
const host = AppNodeBuilder.build(
  LayerNode.group([
    MaestroToolsV2.node,
    ToolRegistry.node,
    Database.node,
    AgentV2.node,
    Location.node,
    SessionExecution.node,
    SessionStore.node,
    PermissionV2.node,
    MaestroSeats.node,
    EventV2.node,
    SessionProjector.node,
  ]),
  [
    [Database.node, Database.layerFromPath(":memory:")],
    [
      Global.node,
      Layer.unwrap(temporary("skill-evaluation-data-").pipe(Effect.map((data) => Global.layerWith({ data })))),
    ],
    [
      Location.node,
      Layer.unwrap(
        temporary("skill-evaluation-location-").pipe(
          Effect.map((directory) =>
            Layer.succeed(
              Location.Service,
              Location.Service.of({
                directory: AbsolutePath.make(directory),
                project: { id: projectID, directory: AbsolutePath.make(directory) },
              }),
            ),
          ),
        ),
      ),
    ],
    [SessionExecution.node, execution],
    [
      MaestroReviewTools.executionNode,
      Layer.effect(MaestroReviewTools.Execution, SessionExecution.Service.pipe(Effect.map(Option.some))).pipe(
        Layer.provide(execution),
      ),
    ],
    [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
  ],
)
const encode = Schema.encodeSync(SessionMessage.Message)
const decode = Schema.decodeUnknownSync(SessionMessage.Message)
const write = (sessionID: SessionSchema.ID, seq: number, input: unknown) =>
  Effect.gen(function* () {
    const database = yield* Database.Service
    const { id, type, ...data } = encode(decode(input))
    yield* database.db
      .insert(SessionMessageTable)
      .values({ id: SessionMessage.ID.make(id), session_id: sessionID, type, seq, data })
      .run()
      .pipe(Effect.orDie)
  })
const setup = Effect.gen(function* () {
  const database = yield* Database.Service
  const location = yield* Location.Service
  const agents = yield* AgentV2.Service
  yield* database.db
    .insert(ProjectTable)
    .values({ id: projectID, worktree: location.directory, sandboxes: [] })
    .run()
    .pipe(Effect.orDie)
  yield* database.db
    .insert(SessionTable)
    .values(
      [parentID, childID].map((id) => ({
        id,
        project_id: projectID,
        directory: location.directory,
        parent_id: id === childID ? parentID : null,
        slug: id,
        title: id,
        version: "test",
        agent: "maestro",
      })),
    )
    .run()
    .pipe(Effect.orDie)
  yield* agents.transform((draft) =>
    ["maestro", "archie"].forEach((id) =>
      draft.update(AgentV2.ID.make(id), (agent) => {
        agent.permissions = [...allow]
      }),
    ),
  )
  yield* write(childID, 1, {
    id: "msg_skill_prompt",
    type: "user",
    text: "Private evaluation prompt",
    time: { created: 1000 },
  })
  yield* write(childID, 2, {
    id: "msg_skill_final",
    type: "assistant",
    agent: "general",
    model: { id: "fixture", providerID: "fixture" },
    finish: "stop",
    time: { created: 1100, completed: 1200 },
    content: [{ type: "text", id: "text", text: "Private final response" }],
    tokens: { input: 11, output: 7, reasoning: 0, cache: { read: 0, write: 0 } },
    usageKnown: true,
    cost: 0.01,
    costSource: "provider",
  })
})
const run = <A, E>(body: Effect.Effect<A, E, Layer.Success<typeof host> | Scope.Scope>) =>
  Effect.runPromise(Effect.scoped(setup.pipe(Effect.andThen(body), Effect.provide(host))))
const invoke = (input: unknown, agent = "maestro") =>
  Effect.gen(function* () {
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize(allow)
    return yield* materialized.settle({
      sessionID: parentID,
      agent: AgentV2.ID.make(agent),
      assistantMessageID: SessionMessage.ID.make("msg_skill_call"),
      call: { type: "tool-call", id: "evaluate", name: "maestro_evaluate_skills", input },
    })
  })
const call = (ids = [childID], agent = "maestro") =>
  invoke({ action: "inspect", skill: "example-skill", sessionIDs: ids }, agent)
const queued = Effect.gen(function* () {
  const database = yield* Database.Service
  yield* database.db
    .insert(SessionInputTable)
    .values({
      id: SessionMessage.ID.make("msg_queued"),
      session_id: childID,
      prompt: { text: "Queued follow-up" },
      delivery: "queue",
      admitted_seq: 3,
    })
    .run()
    .pipe(Effect.orDie)
})

test("a staged revert is not accepted as a fresh evaluation Session", () =>
  run(
    Effect.gen(function* () {
      const database = yield* Database.Service
      yield* database.db
        .update(SessionTable)
        .set({ revert: { messageID: SessionMessage.ID.make("msg_skill_prompt") } })
        .where(eq(SessionTable.id, childID))
        .run()
        .pipe(Effect.orDie)
      expect((yield* call()).result).toEqual({
        type: "error",
        value: "Skill evaluation: reverted execution is not a fresh evaluation Session",
      })
    }),
  ))

test("a committed revert stays disqualified after its projected history looks fresh again", () =>
  run(
    Effect.gen(function* () {
      const events = yield* EventV2.Service
      const store = yield* SessionStore.Service
      const before = yield* store.entries(childID)
      yield* events.publish(SessionEvent.RevertEvent.Committed, {
        sessionID: childID,
        messageID: SessionMessage.ID.make("msg_skill_prompt"),
        timestamp: DateTime.makeUnsafe(2000),
      })
      expect(yield* store.entries(childID)).toEqual([])
      for (const [index, entry] of before.entries())
        yield* write(childID, index + 5, {
          ...encode(entry.message),
          id: `msg_after_revert_${index}`,
        })
      expect((yield* store.entries(childID)).filter((entry) => entry.message.type === "user")).toHaveLength(1)
      expect((yield* call()).result).toEqual({
        type: "error",
        value: "Skill evaluation: reverted execution is not a fresh evaluation Session",
      })
    }),
  ))

test("a complete one-prompt history with imported negative sequences is disqualified", () =>
  run(
    Effect.gen(function* () {
      const database = yield* Database.Service
      yield* database.db
        .update(SessionMessageTable)
        .set({ seq: -2 })
        .where(eq(SessionMessageTable.id, SessionMessage.ID.make("msg_skill_prompt")))
        .run()
        .pipe(Effect.orDie)
      yield* database.db
        .update(SessionMessageTable)
        .set({ seq: -1 })
        .where(eq(SessionMessageTable.id, SessionMessage.ID.make("msg_skill_final")))
        .run()
        .pipe(Effect.orDie)
      expect((yield* call()).result).toEqual({
        type: "error",
        value: "Skill evaluation: imported or forked history is not a fresh evaluation Session",
      })
    }),
  ))

test("native inspection returns bounded evidence and accounting without transcript text or execution", () =>
  run(
    Effect.gen(function* () {
      const result = yield* call()
      expect(result.result.type).toBe("text")
      const report = JSON.parse(String(result.result.value))
      expect(report).toMatchObject({
        action: "inspect",
        skill: "example-skill",
        sessions: [
          {
            evidence: { issues: [], loaded: [] },
            diagnostics: {
              sessionID: childID,
              accounting: {
                knownUsageTurns: 1,
                unknownUsageTurns: 0,
                tokens: { input: 11, output: 7 },
              },
            },
          },
        ],
      })
      expect(result.result.value).not.toContain("Private evaluation prompt")
      expect(result.result.value).not.toContain("Private final response")
    }),
  ))

test("native ownership still refuses another seat under wildcard materialization", () =>
  run(
    Effect.gen(function* () {
      expect((yield* call([childID], "archie")).result).toEqual({
        type: "error",
        value: "Skill evaluation requires Maestro",
      })
    }),
  ))

for (const owner of [parentID, childID])
  test(`evaluation respects ${owner}'s read denial`, () =>
    run(
      Effect.gen(function* () {
        const database = yield* Database.Service
        yield* database.db
          .update(SessionTable)
          .set({ permission: [{ permission: "read", pattern: `session:${childID}`, action: "deny" }] })
          .where(eq(SessionTable.id, owner))
          .run()
          .pipe(Effect.orDie)
        expect((yield* call()).result.type).toBe("error")
      }),
    ))

for (const mode of ["self", "unrelated", "foreign-location", "foreign-project", "cycle", "nested"] as const)
  test(`evaluation refuses ${mode} histories`, () =>
    run(
      Effect.gen(function* () {
        const database = yield* Database.Service
        const location = yield* Location.Service
        if (mode === "unrelated" || mode === "cycle")
          yield* database.db
            .update(SessionTable)
            .set({ parent_id: mode === "cycle" ? childID : null })
            .where(eq(SessionTable.id, childID))
            .run()
            .pipe(Effect.orDie)
        if (mode === "foreign-location")
          yield* database.db
            .update(SessionTable)
            .set({ directory: path.join(location.directory, "other") })
            .where(eq(SessionTable.id, childID))
            .run()
            .pipe(Effect.orDie)
        if (mode === "foreign-project") {
          yield* database.db
            .insert(ProjectTable)
            .values({ id: Project.ID.global, worktree: location.directory, sandboxes: [] })
            .onConflictDoNothing()
            .run()
            .pipe(Effect.orDie)
          yield* database.db
            .update(SessionTable)
            .set({ project_id: Project.ID.global })
            .where(eq(SessionTable.id, childID))
            .run()
            .pipe(Effect.orDie)
        }
        if (mode === "nested")
          yield* database.db
            .insert(SessionTable)
            .values({
              id: SessionSchema.ID.make("ses_nested"),
              parent_id: childID,
              project_id: projectID,
              directory: location.directory,
              slug: "nested",
              title: "Nested",
              version: "test",
            })
            .run()
            .pipe(Effect.orDie)
        expect((yield* call(mode === "self" ? [parentID] : [childID])).result.type).toBe("error")
      }),
    ))

test("active and queued runs are held instead of scored", () =>
  run(
    Effect.gen(function* () {
      const service = yield* SessionExecution.Service
      const started = yield* Deferred.make<void>()
      const release = yield* Deferred.make<void>()
      yield* Effect.addFinalizer(() => Deferred.succeed(release, undefined).pipe(Effect.asVoid))
      const owner = yield* service
        .exclusive(childID, Deferred.succeed(started, undefined).pipe(Effect.andThen(Deferred.await(release))))
        .pipe(Effect.forkChild)
      yield* Deferred.await(started)
      expect((yield* call()).result).toEqual({ type: "error", value: "Skill evaluation: run is still active" })
      yield* Deferred.succeed(release, undefined)
      yield* Fiber.join(owner)
      yield* queued
      const result = yield* call()
      expect(result.result.type).toBe("error")
      expect(result.result.value).toContain("queued prompt")
    }),
  ))

for (const mode of ["messages", "bytes"] as const)
  test(`native capture refuses excessive ${mode} before evaluation`, () =>
    run(
      Effect.gen(function* () {
        if (mode === "bytes")
          yield* write(childID, 3, {
            id: "msg_large",
            type: "user",
            text: "é".repeat(SkillEvaluationSchema.LIMITS.messageBytes),
            time: { created: 1300 },
          })
        else
          for (const index of Array.from({ length: SkillEvaluationSchema.LIMITS.messages }, (_, i) => i))
            yield* write(childID, index + 3, {
              id: `msg_extra_${index}`,
              type: "user",
              text: "More",
              time: { created: 1300 },
            })
        const result = yield* call()
        expect(result.result.type).toBe("error")
        expect(result.result.value).toContain("exceeds the evaluation bounds")
      }),
    ))

test("the suite bound counts UTF-8 bytes before any run is collected", () =>
  run(
    Effect.gen(function* () {
      const result = yield* invoke({
        action: "compare",
        suite: {
          version: 1,
          skill: "example-skill",
          baselineSHA256: null,
          candidateSHA256: "0".repeat(64),
          cases: [
            {
              id: "large",
              split: "training",
              inputSHA256: "0".repeat(64),
              shouldTrigger: true,
              assertions: Array.from({ length: 16 }, (_, index) => ({
                id: `assertion-${index}`,
                kind: "contains",
                value: "é".repeat(4096),
              })),
              pairs: [{ baseline: childID, candidate: "ses_absent_candidate" }],
            },
          ],
        },
      })
      expect(result.result).toEqual({ type: "error", value: "Skill evaluation: suite exceeds the byte limit" })
    }),
  ))

test("an inbox admission during collection is detected even when retained messages stay identical", () =>
  run(
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const store = yield* SessionStore.Service
      const database = yield* Database.Service
      const permission = yield* PermissionV2.Service
      const location = yield* Location.Service
      const agents = yield* AgentV2.Service
      const seats = yield* MaestroSeats.Service
      const execution = yield* SessionExecution.Service
      // Decorate one native read to admit real durable input after capture; no evaluator or coordinator is replaced.
      yield* registry.register(
        MaestroSkillEvaluationTools.tools({
          database,
          permission,
          location,
          gate: MaestroToolGate.make(agents, seats),
          execution: Option.some(execution),
          store: {
            ...store,
            scope: (id) =>
              store.scope(id).pipe(Effect.tap(() => queued.pipe(Effect.provideService(Database.Service, database)))),
          },
        }),
      )
      const result = yield* call()
      expect(result.result.type).toBe("error")
      expect(result.result.value).toContain("queued prompt")
    }),
  ))
