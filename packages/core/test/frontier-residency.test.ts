import path from "node:path"
import { describe, expect, test } from "bun:test"
import { sql } from "drizzle-orm"
import { Effect } from "effect"
import { LLM, Message, Model } from "@orchestra/llm"
import { OpenAIChat } from "@orchestra/llm/protocols/openai-chat"
import { Database } from "../src/database/database"
import { EventV2 } from "../src/event"
import { SessionEvent } from "../src/session/event"
import { PermissionV2 } from "../src/permission"
import { FrontierRead } from "../src/tool/frontier-read"
import { FrontierResidency } from "../src/session/frontier-residency"
import type { FrontierContract } from "../src/session/frontier-contract"
import { tmpdir } from "./fixture/tmpdir"

const sessionID = "ses_frontier_residency", assistantMessageID = "msg_read", inputID = "msg_input", callID = "call_read"
const body = { type: "text" as const, value: "native acquired bytes\ncafé 🐾" }
const model = Model.make({ id: "fixture", provider: "fake",
  route: OpenAIChat.route.with({ limits: { context: 20000, output: 1000 } }) })
const wire = (...messages: Message[]) => LLM.request({ model, messages, tools: [] })
const assistant = (id = callID, executed = false) => Message.make({ id: assistantMessageID, role: "assistant",
  content: { type: "tool-call", id, name: "read", input: { path: "source.txt" }, providerExecuted: executed } })
const result = (value = body.value, id = callID, executed = false) => Message.tool({
  id, name: "read", result: { type: "text", value }, providerExecuted: executed,
})
const exact = wire(assistant(), result())
const call = { callID, assistantMessageID, tool: "read" }
type Db = Database.Interface["db"]
const seed = Effect.fnUntraced(function* (db: Db, directory: string) {
  yield* db.run(sql`insert into project(id,worktree,sandboxes,time_created,time_updated)
    values ('project_frontier',${directory},'[]',1,1)`)
  yield* db.run(sql`insert into session(id,project_id,slug,directory,title,version,agent,time_created,time_updated)
    values (${sessionID},'project_frontier','fixture',${directory},'fixture','1','maestro',1,1)`)
  yield* db.run(sql`insert into session_input(id,session_id,prompt,delivery,admitted_seq,promoted_seq,time_created)
    values (${inputID},${sessionID},'{"text":"fixture"}','queue',1,2,1)`)
  yield* db.run(sql`insert into event_sequence(aggregate_id,seq) values (${sessionID},3)`)
  yield* db.run(sql`insert into session_context_epoch(session_id,baseline,snapshot,baseline_seq)
    values (${sessionID},'baseline','{}',1)`)
  yield* db.run(sql`insert into session_message(id,session_id,type,seq,time_created,time_updated,data)
    values (${assistantMessageID},${sessionID},'assistant',3,1,1,'{}')`)
  yield* db.run(sql`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at,dispatched_at,finished_at)
    values ('prior',${sessionID},'settled',0,0,1,1,1),('next',${sessionID},'dispatching',1,0,2,2,null)`)
  yield* db.run(sql`insert into session_execution_tool(attempt_id,call_id,name,executor,assistant_message_id,outcome,source)
    values ('prior',${callID},'read','orchestra',${assistantMessageID},'succeeded','runtime')`)
})
function withFixture<A, E>(bodyFn: (f: ReturnType<typeof fixture>) => Effect.Effect<A, E>) {
  return (async () => {
    await using tmp = await tmpdir()
    // Await the database scope before disposing its temporary directory.
    return await Effect.runPromise(Effect.gen(function* () {
      const { db } = yield* Database.Service
      yield* seed(db, tmp.path)
      return yield* bodyFn(fixture(db, tmp.path))
    }).pipe(Effect.provide(Database.layerFromPath(path.join(tmp.path, "db.sqlite")))))
  })()
}
function fixture(db: Db, directory: string) {
  const cut: FrontierContract.Cut = { sessionID, inputID, inputSeq: 2, projectID: "project_frontier",
    directory, agentID: "maestro", epochSeq: 1, attemptID: "next" }
  const registryToken = {}, tool = FrontierRead.nativeRead({})
  FrontierRead.registration(tool, registryToken)
  let access: "allow" | "deny" | "ask" = "allow"
  let evaluated = 0, masks = 0
  let current: object | undefined = registryToken
  let evaluationHook: ((input: PermissionV2.AssertInput) => typeof access) | undefined
  const permission = PermissionV2.Service.of({
    evaluate: (input) => Effect.sync(() => {
      evaluated++
      expect(input).toMatchObject({ sessionID, agent: "maestro", action: "read", save: [] })
      if (input.source?.type === "tool") {
        expect(input.resources).toEqual([input.source.callID === callID ? "source.txt" : "second.txt"])
        expect(input.source.messageID).toBe(input.source.callID === callID ? assistantMessageID : "msg_second")
      }
      return evaluationHook?.(input) ?? access
    }),
    authorize: () => Effect.die("unused"), askExplicit: () => Effect.die("unused"),
    assert: () => Effect.die("no prompts"), ask: () => Effect.die("no prompts"),
    reply: () => Effect.die("unused"), cancelSession: () => Effect.void,
    get: () => Effect.die("unused"), forSession: () => Effect.die("unused"), list: () => Effect.die("unused"),
  })
  const digest = FrontierRead.resultDigest(body)!
  const proof: FrontierContract.ReadProof = { sessionID, agentID: "maestro", assistantMessageID, callID,
    registration: registryToken, resource: "source.txt", canonical: path.join(directory, "source.txt"),
    revision: "a".repeat(64), resultSHA256: digest.sha256, resultBytes: digest.bytes, kind: "original" }
  const tracker = FrontierResidency.make()
  const issue = (p = proof) => tracker.capture({ ...cut, attemptID: "prior" })(p)
  const maskedResult = (id: string) => { masks++; expect(id).toBe(callID); return true as const }
  const observe = (view = exact, override: Partial<Parameters<typeof tracker.observe>[0]> = {}) =>
    tracker.observe({ cut, wire: view, db, permissions: permission,
      configuredRules: [{ action: "read", resource: "*", effect: "allow" }],
      currentReadRegistration: () => current,
      maskedResult, ...override })
  return { db, cut, proof, issue, observe, tracker, evaluated: () => evaluated, masks: () => masks,
    access: (value: typeof access) => { access = value }, rebind: () => { current = {} },
    restore: () => { current = registryToken },
    onEvaluate: (hook?: typeof evaluationHook) => { evaluationHook = hook } }
}
describe("Frontier exact normalized wire observations", () => {
  test("accepts real unique assistant/tool role pair only; same bytes are not enough", () => {
    expect(FrontierResidency.wireResult(exact, call)).toEqual(body)
    const wrongRole = Message.make({ role: "user", content: result().content })
    const wrongAssistantID = Message.make({ id: "other", role: "assistant", content: assistant().content })
    for (const rejected of [wire(assistant(), wrongRole), wire(wrongAssistantID, result()),
      wire(assistant(), result(), result()), wire(assistant(), assistant(), result()),
      wire(assistant(), result(), wrongRole), wire(assistant(), result(body.value, "another")),
      wire(assistant(), result(body.value, callID, true)), wire(assistant(callID, true), result()),
      wire(result(), assistant()), wire(Message.user(body.value))])
      expect(FrontierResidency.wireResult(rejected, call)).toBeUndefined()
    expect(FrontierRead.resultDigest({ type: "text", value: "\ud800" })).toBeUndefined()
    expect(FrontierRead.resultDigest({ type: "text", value: "a".repeat(FrontierRead.MAX_RESULT_BYTES) })).toBeUndefined()
  })
  test("actual journal and owner permit original, CCP membership cannot trump exact bytes or establish originals", async () =>
    withFixture((f) => Effect.gen(function* () {
      f.issue()
      expect(yield* f.observe()).toMatchObject({ issued: 1, originalVisible: 1, knownMasked: 0 })
      expect(f.masks()).toBe(0)
      expect(yield* f.observe(wire(assistant()))).toMatchObject({ originalVisible: 0, notVisible: 1, knownMasked: 1 })
      expect(yield* f.observe(wire(assistant(), result("masked by CCP")))).toMatchObject({
        originalVisible: 0, notVisible: 1, knownMasked: 1,
      })
      expect(yield* f.observe(wire(assistant(), result(), result()))).toMatchObject({ unknown: 1, knownMasked: 0 })
      expect(f.masks()).toBe(2)
      expect(f.evaluated()).toBe(7)
    })),
  )
  for (const denied of ["ask", "deny", "rebind"] as const) {
    test("retired " + denied + " proof cannot resurrect when access returns", async () =>
      withFixture((f) => Effect.gen(function* () {
        f.issue()
        if (denied !== "rebind") f.access(denied)
        expect(yield* f.observe(wire(assistant()), denied === "rebind" ? { currentReadRegistration: () => ({}) } : {}))
          .toMatchObject({ originalVisible: 0, knownMasked: 0, accessUnavailable: 1 })
        f.access("allow")
        expect(yield* f.observe()).toMatchObject({ issued: 0, originalVisible: 0, knownMasked: 0 })
        f.issue()
        expect(yield* f.observe()).toMatchObject({ issued: 0, originalVisible: 0, knownMasked: 0 })
        expect(f.masks()).toBe(0)
      })),
    )
  }
  test("projection and reference remain distinct and never establish original", async () =>
    withFixture((f) => Effect.gen(function* () {
      f.issue({ ...f.proof, kind: "projection" })
      expect(yield* f.observe()).toMatchObject({ originalVisible: 0, projectionVisible: 1 })
      expect(yield* f.observe(wire(assistant()))).toMatchObject({ originalVisible: 0, notVisible: 1, knownMasked: 0 })
      f.tracker.clear()
      f.issue({ ...f.proof, kind: "reference" })
      expect(yield* f.observe()).toMatchObject({ originalVisible: 0, referenceVisible: 1 })
      expect(yield* f.observe(wire(assistant()))).toMatchObject({ originalVisible: 0, notVisible: 1, knownMasked: 0 })
      f.tracker.clear()
      f.issue({ ...f.proof, kind: "unknown" })
      expect(yield* f.observe(wire(assistant()))).toMatchObject({ originalVisible: 0, notVisible: 1, knownMasked: 0 })
      expect(f.masks()).toBe(0)
    })),
  )
  test("configured ask with saved-only live allow abstains and permanently retires proof", async () =>
    withFixture((f) => Effect.gen(function* () {
      f.issue()
      // The live evaluator would allow (as for a saved-only grant), but the
      // first profile qualifies only a configured canonical read allowance.
      expect(yield* f.observe(wire(assistant()), {
        configuredRules: [{ action: "read", resource: "source.txt", effect: "ask" }],
      })).toMatchObject({ issued: 1, originalVisible: 0, knownMasked: 0, accessUnavailable: 1 })
      expect(f.evaluated()).toBe(0)
      expect(f.masks()).toBe(0)
      expect(yield* f.observe()).toMatchObject({ issued: 0, originalVisible: 0, knownMasked: 0 })
      f.issue()
      expect(yield* f.observe()).toMatchObject({ issued: 0, originalVisible: 0, knownMasked: 0 })
    })),
  )
  test("registration rebind during asynchronous permission assessment permanently retires active proof", async () =>
    withFixture((f) => Effect.gen(function* () {
      f.issue()
      f.onEvaluate(() => { f.rebind(); return "allow" })
      expect(yield* f.observe(wire(assistant()))).toMatchObject({
        originalVisible: 0, knownMasked: 0, accessUnavailable: 1,
      })
      f.restore()
      f.onEvaluate()
      expect(yield* f.observe()).toMatchObject({ issued: 0, originalVisible: 0, knownMasked: 0 })
      expect(f.masks()).toBe(0)
    })),
  )
  test("later permission observation revocation prevents earlier and later positives in one final aggregate", async () =>
    withFixture((f) => Effect.gen(function* () {
      yield* f.db.run(sql`insert into session_message(id,session_id,type,seq,time_created,time_updated,data)
        values ('msg_second',${sessionID},'assistant',4,1,1,'{}')`)
      yield* f.db.run(sql`insert into session_execution_tool(attempt_id,call_id,name,executor,assistant_message_id,outcome,source)
        values ('prior','call_second','read','orchestra','msg_second','succeeded','runtime')`)
      f.issue()
      f.issue({ ...f.proof, resource: "second.txt", canonical: path.join(f.cut.directory, "second.txt"),
        assistantMessageID: "msg_second", callID: "call_second" })
      const both = wire(assistant(), result(), Message.make({ id: "msg_second", role: "assistant",
        content: { type: "tool-call", id: "call_second", name: "read", input: { path: "second.txt" }, providerExecuted: false } }),
        result(body.value, "call_second"))
      let revoked = false, aggregates = 0
      f.onEvaluate((input) => {
        if (input.source?.type === "tool") {
          if (input.source.callID === "call_second") revoked = true
          return "allow"
        }
        aggregates++
        expect(input.resources).toEqual(["source.txt", "second.txt"])
        return revoked ? "deny" : "allow"
      })
      expect(yield* f.observe(both)).toMatchObject({ issued: 2, originalVisible: 0, knownMasked: 0, accessUnavailable: 2 })
      expect(aggregates).toBe(1)
      f.onEvaluate()
      expect(yield* f.observe(both)).toMatchObject({ issued: 0, originalVisible: 0, knownMasked: 0 })
    })),
  )
  for (const [label, type] of [
    ["location", SessionEvent.Moved.type], ["agent", SessionEvent.AgentSwitched.type], ["model", SessionEvent.ModelSwitched.type],
  ] as const) {
    test("durable " + label + " away/back invalidates an identical current owner", async () =>
      withFixture((f) => Effect.gen(function* () {
        // An event at/before the actual promoted input does not block it.
        yield* f.db.run(sql`insert into event(id,aggregate_id,seq,type,data)
          values ('ev_before',${sessionID},2,${EventV2.versionedType(type, 1)},'{}')`)
        expect(yield* FrontierResidency.ownerUnchanged(f.db, f.cut)).toBe(true)
        f.issue()
        expect(yield* f.observe()).toMatchObject({ originalVisible: 1 })
        // Durable fixture of away/back: same current projection, two distinct
        // events after input. Include future-version header, not payload trust.
        yield* f.db.run(sql`update event_sequence set seq=5 where aggregate_id=${sessionID}`)
        yield* f.db.run(sql`insert into event(id,aggregate_id,seq,type,data)
          values ('ev_away',${sessionID},4,${EventV2.versionedType(type, 99)},'{}'),
            ('ev_back',${sessionID},5,${EventV2.versionedType(type, 1)},'{}')`)
        expect(yield* FrontierResidency.ownerUnchanged(f.db, f.cut)).toBe(false)
        expect(yield* f.observe()).toMatchObject({ issued: 0, originalVisible: 0, knownMasked: 0 })
        f.issue()
        expect(yield* f.observe()).toMatchObject({ issued: 0, originalVisible: 0, knownMasked: 0 })
        expect(f.evaluated()).toBe(2)
        expect(f.masks()).toBe(0)
      })),
    )
  }
  for (const reason of ["operator journal", "pending steer", "wrong input", "epoch", "compacted", "ambiguous"] as const) {
    test("no positive original or mask across " + reason, async () =>
      withFixture((f) => Effect.gen(function* () {
        f.issue()
        if (reason === "operator journal") yield* f.db.run(sql`update session_execution_tool set source='operator'`)
        if (reason === "pending steer") yield* f.db.run(sql`insert into session_input(id,session_id,prompt,delivery,admitted_seq,time_created)
          values ('msg_steer',${sessionID},'{"text":"steer"}','steer',4,1)`)
        if (reason === "epoch") yield* f.db.run(sql`update session_context_epoch set baseline_seq=4`)
        if (reason === "compacted") yield* f.db.run(sql`insert into session_message(id,session_id,type,seq,time_created,time_updated,data)
          values ('msg_checkpoint',${sessionID},'compaction',4,1,1,'{}')`)
        if (reason === "ambiguous") f.issue()
        expect(yield* f.observe(exact, reason === "wrong input" ? { cut: { ...f.cut, inputID: "msg_other" } } : {}))
          .toMatchObject({ originalVisible: 0, knownMasked: 0 })
        expect(f.evaluated()).toBe(0)
        expect(f.masks()).toBe(0)
      })),
    )
  }
})
