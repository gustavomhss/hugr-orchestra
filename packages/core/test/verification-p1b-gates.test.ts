// Installed composition (not a fake reserved callback) classifies every attempt
// before provider/title/compaction/leaf effects. Protected store outcomes are
// explicit fixture decisions; B1's authenticated durable semantics have own suite.
import { expect } from "bun:test"
import { eq } from "drizzle-orm"
import { Effect, Layer, Schema, Stream } from "effect"
import { LLMClient, Message, Model } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { AgentV2 } from "@orchestra/core/agent"
import { AgentPrompt } from "@orchestra/core/agent/prompt"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { PermissionV2 } from "@orchestra/core/permission"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionRunner } from "@orchestra/core/session/runner"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { SessionMessage } from "@orchestra/core/session/message"
import { SessionCompaction } from "@orchestra/core/session/compaction"
import { SessionInput } from "../src/session/input"
import { SessionRecovery } from "../src/session/recovery"
import { SessionExecutionAttemptTable } from "../src/session/recovery.sql"
import { SkillGuidance } from "@orchestra/core/skill/guidance"
import { SystemContext } from "@orchestra/core/system-context"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Tool } from "@orchestra/core/tool/tool"
import { BashTool } from "@orchestra/core/tool/bash"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { Pty } from "@orchestra/core/pty"
import * as P1 from "../src/session/runner/verification-host"
import { disabled } from "../src/session/runner/verification-custody-runtime"
import { make } from "../src/session/runner/verification-p1b-compose"
import type { EvidenceReader, PrivateStore, ReservationResult } from "../src/session/runner/verification-p1b-contract"
import { Harness, fragmentFixture, sessionID } from "./session-runner-harness"

const no = () => Effect.die("Unexpected protected effect")
const reader: EvidenceReader = { retainTest: no, retainRead: no, verifyRetained: no, read: no }
for (const mode of ["default-off", "absent", "absent-ineligible", "held", "held-ineligible", "held-missing-registration", "held-pending-steer", "absent-previous-steer", "late-steer", "db-unknown", "default-transform-crash", "absent-transform-crash"] as const) {
  const counts = { provider: 0, reserves: 0, aux: 0, permission: 0, leaf: 0, transform: 0, afterStep: 0, promotions: 0 }
  let injectSteer: Effect.Effect<void> = Effect.void
  let probeDb: Database.Interface["db"] | undefined, transformPhase: string | undefined
  const crash = mode.endsWith("transform-crash"), defaultOff = mode === "default-off" || mode === "default-transform-crash"
  const store: PrivateStore = {
    reserve: () => Effect.suspend(() => {
      counts.reserves++
      if (mode === "db-unknown") return Effect.die("fixture protected DB unavailable")
      return Effect.succeed({ kind: mode.startsWith("absent") ? "absent" : "held" } satisfies ReservationResult)
    }),
    admit: no, current: no, executionCurrent: no, recordD1: no, lookupD1: no, append: no,
    confirmPublication: no, lookupCommittedEvidence: no, cancelAdmission: no, revoke: no, settlementCurrent: no,
    authorizePromotion: () => Effect.gen(function* () {
      counts.promotions++
      if (mode === "late-steer") { yield* injectSteer; return true }
      return mode === "absent-previous-steer"
    }),
  }
  const port = make({ custody: disabled, privateStore: store, reader, image: no, inspect: no })
  const client = Layer.mock(LLMClient.Service, { stream: () => {
    counts.provider++
    return Stream.fromIterable(fragmentFixture("text", "ordinary", ["ordinary fixture"]).completeEvents)
  }, prepare: () => Effect.die("Unexpected actual transport") })
  const f = Harness.make({
    client, models: SessionRunnerModel.layerWith(() => Effect.succeed(Model.make({ id: "fake", provider: "fake",
      route: route.with({ limits: { context: 100_000, output: 5_000 } }) }))),
    echo: Layer.effectDiscard(ToolRegistry.Service.use((registry) => registry.register(Object.fromEntries(
      Array.from({ length: 10 }, (_, i) => ["gate_fixture_" + i, Tool.make({ description: "Inert fixture", input: Schema.Struct({}), output: Schema.Struct({}),
        execute: () => Effect.sync(() => { counts.leaf++; throw new Error("unexpected tool") }) })]))))),
    permissions: Layer.mock(PermissionV2.Service, { assert: () => Effect.sync(() => { counts.permission++; throw new Error("unexpected permission") }) }),
    nodes: mode === "held-missing-registration" ? [] : [BashTool.node, LocationMutation.node, Pty.node],
    systemContext: Harness.systemContextLayer, skillGuidance: Layer.mock(SkillGuidance.Service, { load: () => Effect.succeed(SystemContext.empty) }),
    replacements: [
      [P1.node, Layer.succeed(P1.Service, P1.Service.of(defaultOff ? {} : { port }))],
      [SessionCompaction.node, Layer.succeed(SessionCompaction.Service, SessionCompaction.Service.of({
        compact: () => Effect.die("Unexpected fixture manual compaction"),
        compactAfterOverflow: () => Effect.die("Unexpected fixture overflow compaction"),
        compactIfNeeded: () => Effect.sync(() => { counts.aux++; return false }),
        transform: ({ messages }) => Effect.gen(function* () {
          counts.transform++
          if (crash) {
            if (!probeDb) return yield* Effect.die("fixture DB missing")
            const attempts = yield* probeDb.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.session_id, sessionID)).all().pipe(Effect.orDie)
            expect(attempts).toHaveLength(1); transformPhase = attempts[0]?.phase
            return yield* Effect.die("fixture strategy crashed before provider dispatch")
          }
          return [...messages, Message.assistant("fixture mutated history")]
        }),
        afterStep: () => Effect.sync(() => { counts.afterStep++ }),
      }))],
    ],
  })
  f.effect("actual installed verification composition gate: " + mode, () => Effect.gen(function* () {
    yield* Harness.setup
    const db = (yield* Database.Service).db, events = yield* EventV2.Service, sessions = yield* SessionV2.Service
    probeDb = db
    yield* (yield* AgentV2.Service).transform((draft) => draft.update(AgentV2.defaultID, (info) => {
      info.native = true; info.system = AgentPrompt.maestro; info.mode = "primary"; info.steps = mode.endsWith("ineligible") ? 1 : 20
    }))
    yield* sessions.prompt({ id: SessionMessage.ID.make("msg_gate_fixture"), sessionID,
      prompt: Prompt.make({ text: "fixture original" }), delivery: "queue", resume: false })
    if (mode === "held-pending-steer" || mode === "absent-previous-steer" || mode === "late-steer") {
      expect(yield* events.transact(SessionInput.promoteNextQueued(db, events, sessionID))).toBe(true)
      yield* sessions.prompt({ id: SessionMessage.ID.make("msg_gate_steer"), sessionID,
        prompt: Prompt.make({ text: "new input" }), delivery: mode === "late-steer" ? "queue" : "steer", resume: false })
      injectSteer = SessionInput.admit(db, events, { id: SessionMessage.ID.make("msg_gate_racing_steer"), sessionID,
        prompt: Prompt.make({ text: "racing steer" }), delivery: "steer" }, undefined, false).pipe(Effect.orDie, Effect.asVoid)
    }
    const run = (yield* SessionRunner.Service).run({ sessionID, force: true })
    if (crash) {
      yield* run.pipe(Effect.exit)
      expect(transformPhase).toBe("preparing"); expect(counts.transform).toBe(1)
      expect(counts.reserves).toBe(defaultOff ? 0 : 1); expect(counts.provider).toBe(0); expect(counts.aux).toBe(0); expect(counts.afterStep).toBe(0)
      const attempts = yield* db.select().from(SessionExecutionAttemptTable).where(eq(SessionExecutionAttemptTable.session_id, sessionID)).all().pipe(Effect.orDie)
      expect(attempts).toHaveLength(1)
      expect(attempts[0]).toMatchObject({ phase: "settled", reason: "failed" })
      expect(yield* SessionRecovery.continuation(db, sessionID)).toBeUndefined()
      return
    }
    yield* run
    const ordinary = mode === "default-off" || mode.startsWith("absent")
    expect(counts.provider).toBe(ordinary ? 1 : 0)
    expect(counts.aux).toBe(ordinary ? 1 : 0)
    expect(counts.transform).toBe(ordinary ? 1 : 0)
    if (!ordinary) expect(counts.afterStep).toBe(0)
    expect(counts.reserves).toBe(mode === "default-off" || mode === "held-pending-steer" || mode === "late-steer" ? 0 : 1)
    expect(counts.promotions).toBe(["held-pending-steer", "absent-previous-steer", "late-steer"].includes(mode) ? 1 : 0)
    expect(counts.permission).toBe(0); expect(counts.leaf).toBe(0)
    if (mode === "held-pending-steer" || mode === "late-steer") expect(yield* SessionInput.hasPending(db, sessionID, "steer")).toBe(true)
  }))
}
