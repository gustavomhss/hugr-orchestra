import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { Cause, DateTime, Effect, Exit } from "effect"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { EventV2 } from "@orchestra/core/event"
import { ModelV2 } from "@orchestra/core/model"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { ProviderV2 } from "@orchestra/core/provider"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionEvent, SessionInput, SessionMessage, SessionWorkingMemoryHost as Host, SessionV2 } from "@orchestra/core/session"
import { SessionProjector } from "@orchestra/core/session/projector"
import { TaskTool } from "@orchestra/core/tool/task"
import { SessionContextEpochTable, SessionTable } from "@orchestra/core/session/sql"
import { prepareNativeWorkingMemory } from "../src/v2/working-memory/native-adapter"
import { canonical } from "../src/v2/working-memory/protocol"
import type { Caps } from "../src/v2/working-memory/types"

const layer = AppNodeBuilder.build(LayerNode.group([Database.node, EventV2.node, SessionProjector.node]),
  [[Database.node, Database.layerFromPath(":memory:")]])
const run = <A, E>(body: Effect.Effect<A, E, Database.Service | EventV2.Service>) =>
  Effect.runPromise(body.pipe(Effect.provide(layer), Effect.scoped))
const sessionID = SessionV2.ID.make("ses_native_memory")
const childID = SessionV2.ID.make("ses_native_child")
const mid = (id: string) => SessionMessage.ID.make("msg_" + id)
const timestamp = DateTime.makeUnsafe(10)
const model = { id: ModelV2.ID.make("model"), providerID: ProviderV2.ID.make("fixture") }
const caps: Caps = { producerBytes: 65536, artifactBytes: 262144, renderBytes: 65536,
  sourceBytes: 4 * 1024 * 1024, sources: 512, items: 128, ops: 128 }
const seed = Effect.gen(function* () {
  const database = yield* Database.Service
  const { db } = database
  const events = yield* EventV2.Service
  yield* db.insert(ProjectTable).values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] }).run()
  yield* db.insert(SessionTable).values([
    { id: sessionID, agent: "backend", parent_id: null }, { id: childID, agent: "reviewer", parent_id: sessionID },
  ].map((row) => ({ ...row, project_id: Project.ID.global, slug: row.id, directory: "/project", title: "memory", version: "test" }))).run()
  yield* db.insert(SessionContextEpochTable).values([sessionID, childID].map((id) => ({
    session_id: id, baseline: "", baseline_seq: 0, snapshot: {},
  }))).run()
  return { database, db, events }
})
type F = Effect.Success<typeof seed>
const prompt = (f: F, id: string, text: string, admitted = true) => Effect.gen(function* () {
  const data = { sessionID, messageID: mid(id), timestamp, prompt: { text }, delivery: "steer" as const }
  if (admitted) yield* f.events.publish(SessionEvent.PromptAdmitted, data)
  return yield* f.events.publish(SessionEvent.Prompted, data)
})
const started = (f: F, id: string) => f.events.publish(SessionEvent.Step.Started, { sessionID, assistantMessageID: mid(id), timestamp, agent: "backend", model })
const ended = (f: F, id: string) => f.events.publish(SessionEvent.Step.Ended, { sessionID, assistantMessageID: mid(id), timestamp,
  finish: "stop", cost: 0, tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } } })
const textPart = (f: F, id: string, text: string) => Effect.gen(function* () {
  const base = { sessionID, assistantMessageID: mid(id), timestamp, textID: "visible" }
  yield* f.events.publish(SessionEvent.Text.Started, base)
  yield* f.events.publish(SessionEvent.Text.Ended, { ...base, text })
})
const assistant = (f: F, id: string, text: string) => Effect.gen(function* () {
  const start = yield* started(f, id)
  yield* textPart(f, id, text)
  yield* ended(f, id)
  return { messageID: mid(id), seq: start.durable!.seq }
})
const completeTool = (f: F, id: string, name: string, input: Record<string, unknown>, structured: Record<string, unknown>, output: string) =>
  Effect.gen(function* () {
    // Fixed fixture identifiers only; journal matches the actual native published
    // call and terminal payload, not an independently fabricated result DTO.
    const start = yield* started(f, id)
    const callID = "call_" + id
    const base = { sessionID, assistantMessageID: mid(id), callID, timestamp }
    yield* f.events.publish(SessionEvent.Tool.Input.Started, { ...base, name })
    yield* f.events.publish(SessionEvent.Tool.Input.Ended, { ...base, text: JSON.stringify(input) })
    yield* f.events.publish(SessionEvent.Tool.Called, { ...base, tool: name, input, provider: { executed: false } })
    yield* f.db.run(`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at)
      values ('attempt_${id}','${sessionID}','dispatching',1,0,10)`)
    yield* f.db.run(`insert into session_execution_tool(attempt_id,call_id,name,executor,assistant_message_id)
      values ('attempt_${id}','${callID}','${name}','orchestra','${mid(id)}')`)
    yield* f.events.publish(SessionEvent.Tool.Success, { ...base, structured, content: [{ type: "text", text: output }],
      outputPaths: ["/SPILL_NOT_MUTATION"], provider: { executed: false } })
    yield* f.db.run(`update session_execution_tool set outcome='succeeded',source='runtime' where attempt_id='attempt_${id}'`)
    yield* f.db.run(`update session_execution_attempt set phase='settled' where id='attempt_${id}'`)
    yield* ended(f, id)
    return { messageID: mid(id), seq: start.durable!.seq }
  })
const prepare = (f: F, boundary: { messageID: string; seq: number }, limits = caps) =>
  prepareNativeWorkingMemory(f.db, { sessionID, boundary, caps: limits })
const response = (src: string, ops: unknown[] = []) => JSON.stringify({ now: { doing: "Record observed progress", next: "Verify next step", src: [src] }, ops })
const accept = <T extends { ok: true } | { ok: false; reason: string }>(result: T): Extract<T, { ok: true }> => {
  if (!result.ok) throw new Error(result.reason)
  return result as Extract<T, { ok: true }>
}
const question = { question: "Which?", header: "Choice", options: [{ label: "Keep", description: "Keep it" }, { label: "Change", description: "Change it" }] }
const digest = (value: unknown) => createHash("sha256").update(canonical(value), "utf8").digest("hex")

test("native cut, actual raw witness and historical-only reservations survive a delta without old raw retransmission", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* f.db.run(`insert into session_message(id,session_id,type,seq,time_created,time_updated,data)
      values ('msg_copied','${sessionID}','user',-7,1,1,'{"text":"COPIED_OWNER_NOT_AUTHORITY","time":{"created":1}}')`)
    yield* prompt(f, "legacy", "LEGACY_OWNER_NOT_AUTHORITY", false)
    yield* prompt(f, "owner", "  Never publish.\r\nOWNER_PRIVATE_TRAILER  ")
    yield* completeTool(f, "write", "write", { path: "/project/file.ts", content: "SOURCE_FILE_BYTES" },
      { operation: "write", target: "/project/file.ts", resource: "/project/file.ts", existed: false }, "Wrote file")
    yield* completeTool(f, "one_answer", "question", { questions: [question] }, { answers: [["Keep"]] }, "One selection received")
    yield* completeTool(f, "many_answers", "question", { questions: [question] }, { answers: [["Keep", "Change"]] }, "Two selections received")
    const start = yield* started(f, "boundary")
    yield* f.events.publish(SessionEvent.Reasoning.Started, { sessionID, assistantMessageID: mid("boundary"), timestamp, reasoningID: "hidden" })
    yield* f.events.publish(SessionEvent.Reasoning.Ended, { sessionID, assistantMessageID: mid("boundary"), timestamp, reasoningID: "hidden", text: "HIDDEN_REASONING" })
    yield* textPart(f, "boundary", "Ready")
    yield* ended(f, "boundary")
    yield* prompt(f, "outside", "OUTSIDE_OWNER_NOT_IN_CARRIER")
    const first = yield* prepare(f, { messageID: mid("boundary"), seq: start.durable!.seq })
    const carrier = JSON.parse(first.carrier)
    expect(Object.keys(carrier)).toEqual(["format", "owner", "boundary", "prior", "inventory", "sources"])
    expect(carrier.format).toBe("rivet-working-memory-input/v1")
    expect(carrier.owner).toEqual({ kind: "human", inputID: mid("outside"), outsideCut: true })
    expect(carrier.boundary.src).toEqual(["a1"])
    expect(carrier.sources.filter((source: { alias?: string }) => source.alias).map((source: { alias: string }) => source.alias))
      .toEqual(["u3", "t1", "t2", "u4", "t3", "a1"])
    for (const marker of ["COPIED_OWNER_NOT_AUTHORITY", "LEGACY_OWNER_NOT_AUTHORITY", "HIDDEN_REASONING",
      "OUTSIDE_OWNER_NOT_IN_CARRIER", "SPILL_NOT_MUTATION", "reservedAnswerAlias"]) expect(first.carrier).not.toContain(marker)
    expect(carrier.sources.find((source: { alias?: string }) => source.alias === "u3").text).toBe("  Never publish.\r\nOWNER_PRIVATE_TRAILER  ")
    expect(carrier.sources.find((source: { alias?: string }) => source.alias === "t1")).toMatchObject({
      input: { path: "/project/file.ts", content: "SOURCE_FILE_BYTES" }, extent: "stored-projection" })
    expect(carrier.sources.filter((source: { alias?: string }) => source.alias === undefined)
      .every((source: { extent: string }) => source.extent === "metadata")).toBe(true)
    expect(carrier.inventory).toEqual([{ kind: "artifact", path: "/project/file.ts", src: "t1" }])
    expect(first.apply("{")).toEqual({ ok: false, reason: "invalid-json" })
    expect(first.apply(response("a1", [{ op: "add", section: "rules", fields: { kind: "must", rule: "Not owner", quote: "Keep" }, src: ["u5"] }])))
      .toEqual({ ok: false, reason: "invalid-source" })
    const accepted = accept(first.apply(response("a1", [
      { op: "add", section: "rules", fields: { kind: "must_not", rule: "Never publish", quote: "Never publish." }, src: ["u3"] },
      { op: "add", section: "values", fields: { name: "Target", value: "/project/file.ts" }, src: ["t1"] },
      { op: "add", section: "findings", fields: { finding: "Selection received", why: "Observed", status: "confirmed" }, src: ["u4"] },
      { op: "add", section: "findings", fields: { finding: "Multiple selections received", why: "Observed", status: "confirmed" }, src: ["t3"] },
    ])))
    const firstInput = accepted.commitInput("manual")
    expect(accepted.artifact.coverage.aliasHighWater).toEqual({ u: 5, a: 1, t: 3 })
    expect(accepted.artifact.owner.alias).toBe("u6")
    expect(accepted.artifact.inventory).toEqual([{ kind: "artifact", path: "/project/file.ts", src: "t1" }])
    const owner = firstInput.fresh.rows.find((row) => row.id === mid("owner"))!
    expect(accepted.artifact.items[0].src[0].custodyDigest).toBe(digest(["orchestra-working-memory-custody-v1",
      owner.sessionID, owner.id, owner.seq, owner.type, null, owner.data]))
    const tool = firstInput.fresh.rows.find((row) => row.id === mid("write"))!
    expect(accepted.artifact.items[1].src[0].custodyDigest).toBe(digest(["orchestra-working-memory-custody-v1",
      tool.sessionID, tool.id, tool.seq, tool.type, "call_write", JSON.parse(tool.data).content[0]]))
    expect(firstInput.legacyOwners?.map((receipt) => receipt.id)).toEqual([mid("legacy")])
    expect(firstInput.owners.map((receipt) => receipt.id)).toEqual([mid("owner")])
    expect(firstInput.tools).toHaveLength(3)
    expect(firstInput.closures?.map((receipt) => receipt.row.id)).toEqual([mid("write"), mid("one_answer"), mid("many_answers"), mid("boundary")])
    expect(firstInput.providerTools).toEqual([])
    for (const wrong of [
      { ...firstInput, suffix: undefined },
      { ...firstInput, suffix: { ...firstInput.suffix!, rows: [] } },
      { ...firstInput, suffix: { ...firstInput.suffix!, range: { ...firstInput.suffix!.range, after: -1 } } },
      { ...firstInput, closures: [] },
      { ...firstInput, closures: undefined, providerTools: undefined },
      { ...firstInput, sourceLimits: undefined, closures: undefined, providerTools: undefined },
    ]) expect((yield* Effect.flip(Host.commit(f.database, f.events, wrong))).reason).toBe("invalid-checkpoint")
    const bound = yield* Host.commit(f.database, f.events, firstInput)
    expect(bound.anchor.kind).toBe("bound")
    if (bound.anchor.kind !== "bound") return yield* Effect.die("missing real typed marker")
    expect(bound.anchor.render).toBe(accepted.render)
    expect(bound.anchor.checkpoint.artifact).toEqual(accepted.artifact)
    const deltaBoundary = yield* assistant(f, "second", "Second boundary")
    const second = yield* prepare(f, deltaBoundary)
    expect(JSON.parse(second.carrier).sources.filter((source: { alias?: string }) => source.alias).map((source: { alias: string }) => source.alias))
      .toEqual(["u6", "a2"])
    expect(second.carrier).not.toContain("OWNER_PRIVATE_TRAILER")
    expect(second.carrier).not.toContain("SOURCE_FILE_BYTES")
    expect(second.carrier).not.toContain("HIDDEN_REASONING")
    expect(second.carrier).toContain("OUTSIDE_OWNER_NOT_IN_CARRIER")
    expect(second.apply(response("a2", [{ op: "add", section: "findings", fields: { finding: "Guess", why: "Hidden proof", status: "confirmed" }, src: ["t2"] }])))
      .toEqual({ ok: false, reason: "invalid-source" })
    const delta = accept(second.apply(response("a2")))
    const secondInput = delta.commitInput("auto")
    expect(secondInput.fresh.range.after).toBe(firstInput.fresh.range.through)
    expect(secondInput.retained.rows.map((row) => row.id)).toEqual([mid("owner"), mid("write"), mid("one_answer"), mid("many_answers"), mid("boundary")])
    expect(secondInput.retained.rows.some((row) => row.id === mid("outside"))).toBe(false)
    expect(delta.artifact.items).toEqual(accepted.artifact.items)
    expect(delta.artifact.owner).toEqual(accepted.artifact.owner)
    expect((yield* Host.commit(f.database, f.events, secondInput)).anchor.kind).toBe("bound")
  })))

test("native child recovery inventory is checked before publication, drops exact settled children, and never reads child raw", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Review the work.")
    const boundary = yield* completeTool(f, "task", "task", { subagent_type: "reviewer", prompt: "Review", description: "Review" },
      { sessionID: childID, sessionId: childID, parentSessionId: sessionID, agent: "reviewer", agentId: "reviewer",
        text: "Launched", background: true }, "Launched child")
    yield* f.db.run(`insert into session_message(id,session_id,type,seq,time_created,time_updated,data)
      values ('msg_child_private','${childID}','user',-2,1,1,'{"text":"CHILD_RAW_NEVER_EXPOSE","time":{"created":1}}')`)
    yield* f.db.run(`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at)
      values ('attempt_child','${childID}','dispatching',1,0,10)`)
    yield* f.db.run(`insert into session_execution_state(session_id,attempt_id) values ('${childID}','attempt_child')`)
    const prepared = yield* prepare(f, boundary)
    expect(prepared.carrier).not.toContain("CHILD_RAW_NEVER_EXPOSE")
    const accepted = accept(prepared.apply(response("t1")))
    expect(accepted.artifact.inventory).toEqual([{ kind: "delegation", taskID: childID, member: "reviewer", src: "t1", status: "running" }])
    const commit = accepted.commitInput("manual")
    yield* f.db.run("update session_execution_attempt set phase='held' where id='attempt_child'")
    expect((yield* Effect.flip(Host.commit(f.database, f.events, commit))).reason).toBe("stale-capture")
    expect((yield* Host.anchor(f.db, sessionID)).anchor.kind).toBe("none")
    const refreshed = accept((yield* prepare(f, boundary)).apply(response("t1")))
    expect(refreshed.artifact.inventory[0]).toMatchObject({ status: "waiting" })
    expect((yield* Host.commit(f.database, f.events, refreshed.commitInput("manual"))).anchor.kind).toBe("bound")
    const resume = yield* completeTool(f, "resume", "task", { subagent_type: "reviewer", prompt: "Continue", description: "Resume", task_id: childID },
      { sessionID: childID, sessionId: childID, parentSessionId: sessionID, agent: "reviewer", agentId: "reviewer",
        text: "Foreground reply" }, "Foreground result")
    const resumed = yield* prepare(f, resume)
    expect(JSON.parse(resumed.carrier).prior.inventory).toEqual(refreshed.artifact.inventory)
    expect(JSON.parse(resumed.carrier).inventory).toEqual([{ kind: "delegation", taskID: childID, member: "reviewer", src: "t2", status: "waiting" }])
    const latest = accept(resumed.apply(response("t2")))
    expect(latest.artifact.inventory).toEqual(JSON.parse(resumed.carrier).inventory)
    expect((yield* Host.commit(f.database, f.events, latest.commitInput("auto"))).anchor.kind).toBe("bound")
    yield* f.db.run("update session_execution_attempt set phase='settled' where id='attempt_child'")
    const next = yield* assistant(f, "after_task", "Verify outcome")
    const settled = yield* prepare(f, next)
    expect(JSON.parse(settled.carrier).prior.inventory).toEqual(latest.artifact.inventory)
    expect(JSON.parse(settled.carrier).inventory).toEqual([])
    expect(settled.carrier).not.toContain("CHILD_RAW_NEVER_EXPOSE")
    const completed = accept(settled.apply(response("a1")))
    expect(completed.artifact.inventory).toEqual([])
    expect(completed.commitInput("auto").delegations[0].status).toBe("idle")
    expect((yield* Host.commit(f.database, f.events, completed.commitInput("auto"))).anchor.kind).toBe("bound")
  })))

test("host preflight refusal, response rejection, and actual stale raw capture are separate", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Keep the scope.")
    const pending = yield* started(f, "pending")
    const boundary = { messageID: mid("pending"), seq: pending.durable!.seq }
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe("invalid-host")
    yield* textPart(f, "pending", "Ready")
    yield* ended(f, "pending")
    expect((yield* Effect.flip(prepare(f, boundary, { ...caps, sourceBytes: 10 }))).reason).toBe("limit-exceeded")
    expect((yield* Effect.flip(prepare(f, boundary, { ...caps, producerBytes: 10 }))).reason).toBe("limit-exceeded")
    const prepared = yield* prepare(f, boundary)
    expect(prepared.apply(response("a999"))).toEqual({ ok: false, reason: "invalid-source" })
    const accepted = accept(prepared.apply(response("a1")))
    yield* f.db.run("update session_message set data=json_set(data,'$.content[0].text','Other') where id='msg_pending'")
    expect((yield* Effect.flip(Host.commit(f.database, f.events, accepted.commitInput("manual")))).reason).toBe("stale-capture")
    expect((yield* Host.anchor(f.db, sessionID)).anchor.kind).toBe("none")
  })))

test("broken modern admission cannot be silently treated as opaque legacy", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "broken", "CORRUPT_MODERN")
    yield* prompt(f, "owner", "Current")
    const boundary = yield* assistant(f, "boundary", "Done")
    yield* f.db.run("update session_input set admitted_seq=promoted_seq where id='msg_broken'")
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe("invalid-owner")
  })))

test("actual native Task causal prompt is delegator evidence, not parent history or inferred human authority", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "parent_owner", "PARENT_PRIVATE")
    yield* started(f, "parent_task")
    const callID = "call_parent_task"
    const base = { sessionID, assistantMessageID: mid("parent_task"), callID, timestamp }
    const input = { description: "Review", prompt: "PARENT_TASK_PRIVATE", subagent_type: "reviewer" }
    yield* f.events.publish(SessionEvent.Tool.Input.Started, { ...base, name: "task" })
    yield* f.events.publish(SessionEvent.Tool.Input.Ended, { ...base, text: JSON.stringify(input) })
    yield* f.events.publish(SessionEvent.Tool.Called, { ...base, tool: "task", input, provider: { executed: false } })
    yield* f.db.run(`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at)
      values ('attempt_parent_task','${sessionID}','dispatching',1,0,10)`)
    yield* f.db.run(`insert into session_execution_tool(attempt_id,call_id,name,executor,assistant_message_id)
      values ('attempt_parent_task','${callID}','task','orchestra','${mid("parent_task")}')`)
    yield* f.events.publish(SessionEvent.Tool.Progress, { ...base, structured: { sessionId: childID, parentSessionId: sessionID, agentId: "reviewer" }, content: [] })
    const id = TaskTool.taskPromptID({ sessionID, assistantMessageID: mid("parent_task"), toolCallID: callID }, childID)
    const owner = { sessionID: childID, messageID: id, timestamp, prompt: { text: "Keep the review read-only." }, delivery: "queue" as const }
    yield* f.events.publish(SessionEvent.PromptAdmitted, owner)
    yield* f.events.publish(SessionEvent.Prompted, owner)
    const step = { sessionID: childID, assistantMessageID: mid("child_boundary"), timestamp }
    const start = yield* f.events.publish(SessionEvent.Step.Started, { ...step, agent: "reviewer", model })
    yield* f.events.publish(SessionEvent.Text.Started, { ...step, textID: "text" })
    yield* f.events.publish(SessionEvent.Text.Ended, { ...step, textID: "text", text: "Review complete." })
    yield* f.events.publish(SessionEvent.Step.Ended, { ...step, finish: "stop", cost: 0,
      tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } } })
    const prepared = yield* prepareNativeWorkingMemory(f.db, { sessionID: childID, boundary: { messageID: step.assistantMessageID, seq: start.durable!.seq }, caps })
    expect(JSON.parse(prepared.carrier).owner.kind).toBe("delegator")
    expect(prepared.carrier).not.toContain("PARENT_PRIVATE")
    expect(prepared.carrier).not.toContain("PARENT_TASK_PRIVATE")
    const accepted = accept(prepared.apply(response("a1", [
      { op: "add", section: "rules", fields: { kind: "must", rule: "Review read-only", quote: "Keep the review read-only." }, src: ["u1"] },
    ])))
    expect(accepted.artifact.owner.kind).toBe("delegator")
    expect(accepted.artifact.items[0].src[0].kind).toBe("delegator")
    expect((yield* Host.commit(f.database, f.events, accepted.commitInput("manual"))).anchor.kind).toBe("bound")
  })))

test("native provider-only and complex media results reserve ordinals while exact native failure remains citable", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Inspect and verify.")
    for (const mode of ["provider", "media", "failed"] as const) {
      const a = mid(mode), callID = "call_" + mode
      yield* started(f, mode)
      const base = { sessionID, assistantMessageID: a, callID, timestamp }
      const input = { path: "/" + mode + "_PRIVATE_INPUT" }
      yield* f.events.publish(SessionEvent.Tool.Input.Started, { ...base, name: "read" })
      yield* f.events.publish(SessionEvent.Tool.Input.Ended, { ...base, text: JSON.stringify(input) })
      yield* f.events.publish(SessionEvent.Tool.Called, { ...base, tool: "read", input, provider: { executed: mode === "provider" } })
      if (mode !== "provider") {
        yield* f.db.run(`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at)
          values ('attempt_${mode}','${sessionID}','dispatching',1,0,10)`)
        yield* f.db.run(`insert into session_execution_tool(attempt_id,call_id,name,executor,assistant_message_id)
          values ('attempt_${mode}','${callID}','read','orchestra','${a}')`)
      }
      if (mode === "failed") yield* f.events.publish(SessionEvent.Tool.Failed, { ...base,
        error: { type: "unknown", message: "E_READ_NATIVE" }, provider: { executed: false } })
      else yield* f.events.publish(SessionEvent.Tool.Success, { ...base, structured: {}, content: mode === "provider"
        ? [{ type: "text", text: "PROVIDER_PRIVATE_OUTPUT" }]
        : [{ type: "file", uri: "data:image/png;base64,MEDIA_PRIVATE_PAYLOAD", mime: "image/png" }],
        provider: { executed: mode === "provider" } })
      if (mode !== "provider") {
        yield* f.db.run(`update session_execution_tool set outcome='${mode === "failed" ? "failed" : "succeeded"}',source='runtime'
          where attempt_id='attempt_${mode}'`)
        yield* f.db.run(`update session_execution_attempt set phase='settled' where id='attempt_${mode}'`)
      }
      yield* ended(f, mode)
    }
    const boundary = yield* assistant(f, "boundary", "Inspection finished")
    const prepared = yield* prepare(f, boundary)
    for (const marker of ["PROVIDER_PRIVATE_OUTPUT", "MEDIA_PRIVATE_PAYLOAD", "provider_PRIVATE_INPUT", "media_PRIVATE_INPUT"])
      expect(prepared.carrier).not.toContain(marker)
    expect(JSON.parse(prepared.carrier).sources.filter((source: { alias?: string }) => source.alias).map((source: { alias: string }) => source.alias))
      .toEqual(["u1", "t3", "a1"])
    const accepted = accept(prepared.apply(response("a1", [
      { op: "add", section: "failures", fields: { tried: "Read", error: "E_READ_NATIVE", cause: "Read failed", lesson: "Verify the path" }, src: ["t3"] },
    ])))
    expect(accepted.artifact.coverage.aliasHighWater.t).toBe(3)
    expect(accepted.commitInput("manual").tools.map((receipt) => receipt.call.id)).toEqual(["call_media", "call_failed"])
    const commit = accepted.commitInput("manual")
    expect(commit.providerTools?.map((receipt) => receipt.call.id)).toEqual(["call_provider"])
    expect((yield* Effect.flip(Host.commit(f.database, f.events, { ...commit, providerTools: [] }))).reason).toBe("invalid-checkpoint")
    expect((yield* Host.commit(f.database, f.events, commit)).anchor.kind).toBe("bound")
  })))

test("unexpected preflight defect is not converted into a producer-response rejection", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Inspect.")
    const boundary = yield* assistant(f, "boundary", "Ready")
    const broken = { ...caps, get sourceBytes(): number { throw new Error("fixture internal failure") } }
    const result = yield* Effect.exit(prepare(f, boundary, broken))
    expect(Exit.isFailure(result) && Cause.hasDies(result.cause)).toBe(true)
    expect((yield* Host.anchor(f.db, sessionID)).anchor.kind).toBe("none")
  })))

// Instrument only the materialization methods of the actual database transaction.
// This is not a fake database or synthetic success: the real SQL preflight must
// refuse without any returned row containing the deliberately large native prompt.
type Db = Database.Interface["db"]
function observeMaterialization(db: Db, observe: (result: unknown) => void): Db {
  return new Proxy(db, {
    get(target, key) {
      const original = Reflect.get(target, key, target)
      if (typeof original !== "function") return original
      if (key === "transaction") return (body: (tx: Db) => unknown, options?: unknown) =>
        Reflect.apply(original, target, [(tx: Db) => body(observeMaterialization(tx, observe)), options])
      if (key === "get" || key === "all") return (...args: unknown[]) =>
        (Reflect.apply(original, target, args) as Effect.Effect<unknown, unknown>).pipe(
          Effect.tap((result) => Effect.sync(() => observe(result))))
      return original.bind(target)
    },
  })
}

test("tiny source budget refuses a physically stored huge current owner before raw SQL materialization", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    const marker = "LARGE_NATIVE_OWNER_PHYSICAL_BYTES_"
    yield* prompt(f, "large_owner", marker.repeat(4096))
    const boundary = yield* assistant(f, "boundary", "Ready")
    const stored = yield* f.db.get<{ bytes: number }>("select length(cast(data as blob)) as bytes from session_message where id='msg_large_owner'")
    expect(stored!.bytes).toBeGreaterThan(64 * 1024)
    let observations = 0
    let transfers = 0
    const observed = observeMaterialization(f.db, (result) => {
      observations++
      if (JSON.stringify(result)?.includes(marker)) transfers++
    })
    const outcome = yield* Effect.flip(prepareNativeWorkingMemory(observed, { sessionID, boundary, caps: { ...caps, sourceBytes: 8192 } }))
    expect(outcome.reason).toBe("limit-exceeded")
    expect(observations).toBeGreaterThan(0)
    expect(transfers).toBe(0)
    expect((yield* Host.anchor(f.db, sessionID)).anchor.kind).toBe("none")
  })))

test("forged completed assistant projection before capture needs exact durable settlement, not a completed timestamp", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Inspect.")
    const start = yield* started(f, "forged")
    yield* textPart(f, "forged", "Claimed completion")
    yield* f.db.run("update session_message set data=json_set(data,'$.time.completed',10) where id='msg_forged'")
    const boundary = { messageID: mid("forged"), seq: start.durable!.seq }
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe("invalid-row")
    yield* ended(f, "forged")
    const valid = accept((yield* prepare(f, boundary)).apply(response("a1")))
    expect(valid.commitInput("manual").closures?.[0].terminal.type).toBe("session.next.step.ended.2")
    expect((yield* Host.commit(f.database, f.events, valid.commitInput("manual"))).anchor.kind).toBe("bound")
  })))

test("a superseding StepStarted timestamp cannot close its predecessor without native settlement", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Inspect.")
    yield* started(f, "incomplete")
    yield* textPart(f, "incomplete", "Not yet settled")
    const boundary = yield* assistant(f, "next", "Finished")
    const row = yield* f.db.get<{ completed: number }>("select json_extract(data,'$.time.completed') as completed from session_message where id='msg_incomplete'")
    expect(row?.completed).toBe(10)
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe("invalid-row")
  })))

test("positive shell cutoff requires native Shell.Started/Ended, not a forged closed projection", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Inspect.")
    yield* f.events.publish(SessionEvent.Shell.Started, { sessionID, messageID: mid("shell"), callID: "shell_fixture", timestamp, command: "fixture" })
    yield* f.db.run("update session_message set data=json_set(data,'$.time.completed',10,'$.output','SHELL_RAW_PRIVATE') where id='msg_shell'")
    const boundary = yield* assistant(f, "boundary", "Ready")
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe("invalid-row")
    yield* f.events.publish(SessionEvent.Shell.Ended, { sessionID, callID: "shell_fixture", timestamp, output: "SHELL_RAW_PRIVATE" })
    const prepared = yield* prepare(f, boundary)
    expect(prepared.carrier).not.toContain("SHELL_RAW_PRIVATE")
    const accepted = accept(prepared.apply(response("a1")))
    expect(accepted.commitInput("manual").closures?.map((receipt) => receipt.terminal.type))
      .toEqual(["session.next.shell.ended.1", "session.next.step.ended.2"])
    expect((yield* Host.commit(f.database, f.events, accepted.commitInput("manual"))).anchor.kind).toBe("bound")
  })))

test("provider-executed projected terminal without a physical actual result is refused even though never citable", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Inspect.")
    yield* started(f, "provider_fake")
    const base = { sessionID, assistantMessageID: mid("provider_fake"), callID: "provider_fake", timestamp }
    yield* f.events.publish(SessionEvent.Tool.Input.Started, { ...base, name: "read" })
    yield* f.events.publish(SessionEvent.Tool.Input.Ended, { ...base, text: "{}" })
    yield* f.events.publish(SessionEvent.Tool.Called, { ...base, tool: "read", input: {}, provider: { executed: true } })
    yield* f.db.run("update session_message set data=json_set(data,'$.content[0].state.status','completed','$.content[0].time.completed',10) where id='msg_provider_fake'")
    yield* ended(f, "provider_fake")
    const boundary = yield* assistant(f, "boundary", "Ready")
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe("invalid-tool")
  })))

test("native edit and apply_patch latest typed resource is retained; spill path is never a mutation", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Edit and patch.")
    yield* completeTool(f, "edit", "edit", { path: "/project/shared.ts", oldString: "a", newString: "b" },
      { files: [{ file: "/project/shared.ts", additions: 1, deletions: 1 }], replacements: 1 }, "Edit completed")
    const boundary = yield* completeTool(f, "patch", "apply_patch", { patchText: "fixture" },
      { applied: [{ type: "update", resource: "/project/shared.ts", target: "/project/shared.ts" }],
        files: [{ file: "/project/shared.ts", additions: 1, deletions: 1 }] }, "Patch completed")
    const prepared = yield* prepare(f, boundary)
    expect(JSON.parse(prepared.carrier).inventory).toEqual([{ kind: "artifact", path: "/project/shared.ts", src: "t2" }])
    const accepted = accept(prepared.apply(response("t2")))
    expect(accepted.artifact.inventory).toEqual([{ kind: "artifact", path: "/project/shared.ts", src: "t2" }])
    expect((yield* Host.commit(f.database, f.events, accepted.commitInput("manual"))).anchor.kind).toBe("bound")
  })))

for (const fixture of [
  { name: "edit", input: { path: "/project/file" }, output: { files: [], replacements: 0 } },
  { name: "write", input: { path: "/project/file" }, output: { resource: "/project/file" } },
  { name: "apply_patch", input: { patchText: "fixture" }, output: { applied: [], files: [] } },
  { name: "task", input: { subagent_type: "reviewer" }, output: {
    sessionID: childID, sessionId: "ses_wrong_child", parentSessionId: sessionID, agent: "reviewer", agentId: "reviewer", text: "Malformed identity",
  } },
  { name: "task", input: { subagent_type: "reviewer", task_id: "ses_wrong_child" }, output: {
    sessionID: childID, sessionId: childID, parentSessionId: sessionID, agent: "reviewer", agentId: "reviewer", text: "Wrong resumed identity",
  } },
]) test("malformed native " + fixture.name + " " + ("task_id" in fixture.input ? "resume" : "output") + " refuses typed inventory", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Inspect.")
    const boundary = yield* completeTool(f, "malformed", fixture.name, fixture.input, fixture.output, "Misleading success")
    // Task identity/causality now refuses in the actual native receipt before
    // inventory interpretation; mutation schema refusals remain at preflight.
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe(fixture.name === "task" ? "invalid-tool" : "invalid-inventory")
    expect((yield* Host.anchor(f.db, sessionID)).anchor.kind).toBe("none")
  })))

test("actual failed Step has physical failure closure; a later event mutation during publication rolls back", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    yield* prompt(f, "owner", "Inspect.")
    const start = yield* started(f, "failed_step")
    yield* textPart(f, "failed_step", "Inspection interrupted")
    const failure = yield* f.events.publish(SessionEvent.Step.Failed, { sessionID, assistantMessageID: mid("failed_step"), timestamp,
      error: { type: "unknown", message: "NATIVE_STEP_FAILURE" } })
    const boundary = { messageID: mid("failed_step"), seq: start.durable!.seq }
    const prepared = yield* prepare(f, boundary)
    const accepted = accept(prepared.apply(response("a1")))
    const commit = accepted.commitInput("manual")
    expect(commit.closures?.[0].terminal.type).toBe("session.next.step.failed.2")
    expect(commit.closures?.[0].terminal.id).toBe(failure.id)
    const raw = yield* f.db.get<{ data: string }>(`select data from event where id='${failure.id}'`)
    // mutate only the exact durable closure during the actual marker transaction,
    // not the projected assistant; the closed host has to reject and roll it back.
    yield* f.events.project(SessionEvent.Compaction.EndedV2, () =>
      f.db.run(`update event set data=json_set(data,'$.error.message','FORGED_STEP_FAILURE') where id='${failure.id}'`)
        .pipe(Effect.orDie, Effect.asVoid))
    expect((yield* Effect.flip(Host.commit(f.database, f.events, commit))).reason).toBe("invalid-row")
    expect(yield* f.db.get<{ data: string }>(`select data from event where id='${failure.id}'`)).toEqual(raw)
    expect((yield* Host.anchor(f.db, sessionID)).anchor.kind).toBe("none")
    const marker = yield* f.db.get<{ count: number }>("select count(*) as count from event where type='session.next.compaction.ended.2'")
    expect(marker?.count).toBe(0)
  })))

const foreignChild = SessionV2.ID.make("ses_native_foreign")
type GovernedMode = "queued" | "promoted" | "retry" | "missing-progress" | "missing-admission" |
  "foreign-progress" | "foreign-admission" | "wrong-id" | "wrong-member" | "late-progress" | "changed-base" |
  "late-admission" | "progress-before-call-time" | "progress-after-admission-time"
const governed = (f: F, mode: GovernedMode) => Effect.gen(function* () {
  yield* prompt(f, "owner", "Inspect the delegated work.")
  yield* f.db.insert(SessionTable).values({ id: foreignChild, parent_id: sessionID, agent: "reviewer", project_id: Project.ID.global,
    slug: foreignChild, directory: "/project", title: "Foreign fixture", version: "test" }).run()
  const id = mid("governed_task"), callID = "call_governed"
  // One actual clock sample, with explicit millisecond offsets in the native
  // event fixture. Admission is projected from the real admitted event before
  // requesting its native wake; do not mix constant 10 with DateTime.now.
  const clock = DateTime.toEpochMillis(yield* DateTime.now)
  const instant = (offset = 0) => DateTime.makeUnsafe(clock + offset)
  const start = yield* f.events.publish(SessionEvent.Step.Started, { sessionID, assistantMessageID: id, timestamp: instant(), agent: "backend", model })
  const base = { sessionID, assistantMessageID: id, callID, timestamp: instant() }
  const input = { description: "Resume review", prompt: "Parent request for a review", subagent_type: "reviewer", task_id: "logical-review-41" }
  yield* f.events.publish(SessionEvent.Tool.Input.Started, { ...base, name: "task" })
  yield* f.events.publish(SessionEvent.Tool.Input.Ended, { ...base, text: JSON.stringify(input) })
  yield* f.events.publish(SessionEvent.Tool.Called, { ...base, tool: "task", input, provider: { executed: false } })
  yield* f.db.run(`insert into session_execution_attempt(id,session_id,phase,step,terminal,started_at)
    values ('attempt_governed','${sessionID}','dispatching',1,0,${clock})`)
  yield* f.db.run(`insert into session_execution_tool(attempt_id,call_id,name,executor,assistant_message_id)
    values ('attempt_governed','${callID}','task','orchestra','${id}')`)
  const progress = (offset: number) => f.events.publish(SessionEvent.Tool.Progress, { ...base, timestamp: instant(offset),
    structured: { sessionId: mode === "foreign-progress" ? foreignChild : childID, parentSessionId: sessionID,
      agentId: mode === "wrong-member" ? "foreign-member" : "reviewer",
      metadata: { hostAnnotation: "PROGRESS_PRIVATE_NON_EVIDENCE" } }, content: [] })
  if (mode !== "missing-progress" && mode !== "late-progress")
    yield* progress(mode === "progress-before-call-time" ? -1 : mode === "progress-after-admission-time" ? 1 : 0)
  const promptID = TaskTool.taskPromptID({ sessionID, assistantMessageID: id, toolCallID: callID }, childID)
  const admit = (offset: number) => Effect.gen(function* () {
    const child = mode === "foreign-admission" ? foreignChild : childID
    const childInput = { id: mode === "wrong-id" ? mid("unrelated_admission") : promptID,
      sessionID: child, prompt: { text: "CHILD_GOVERNED_PROMPT_PRIVATE" }, delivery: "queue" as const }
    yield* f.events.publish(SessionEvent.PromptAdmitted, { sessionID: child, messageID: childInput.id,
      timestamp: instant(offset), prompt: childInput.prompt, delivery: childInput.delivery })
    // Native exact admission reconciliation requests a wake without rewriting
    // the already admitted identity or creation timestamp.
    return yield* SessionInput.admit(f.db, f.events, childInput, undefined, true)
  })
  const admission = mode === "missing-admission" || mode === "late-admission" ? undefined : yield* admit(0)
  if (mode === "retry") yield* progress(1)
  const terminalOffset = mode === "retry" || mode === "progress-after-admission-time" ? 2 : 0
  const terminal = yield* f.events.publish(SessionEvent.Tool.Success, { ...base, timestamp: instant(terminalOffset),
    structured: { sessionID: childID, sessionId: childID, parentSessionId: sessionID, agent: "reviewer",
      agentId: "reviewer", text: "Selected execution child", background: true },
    content: [{ type: "text", text: "Native handoff result" }], provider: { executed: false } })
  // Actual native event order: late admission occurs only AFTER parent success,
  // with the exact deterministic ID and earlier genuine parent progress.
  if (mode === "late-admission") yield* admit(1)
  // Native background handoff may finish before child promotion. The projector
  // still requires the original admission creation timestamp on Prompted.
  if (mode === "promoted" && admission) yield* f.events.publish(SessionEvent.Prompted, { sessionID: childID, messageID: admission.id,
    timestamp: admission.timeCreated, prompt: admission.prompt, promptContext: admission.promptContext, delivery: admission.delivery })
  if (mode === "late-progress") yield* progress(1)
  yield* f.db.run("update session_execution_tool set outcome='succeeded',source='runtime' where attempt_id='attempt_governed'")
  yield* f.db.run("update session_execution_attempt set phase='settled' where id='attempt_governed'")
  yield* f.events.publish(SessionEvent.Step.Ended, { sessionID, assistantMessageID: id, timestamp: instant(terminalOffset + 2),
    finish: "stop", cost: 0, tokens: { input: 1, output: 1, reasoning: 0, cache: { read: 0, write: 0 } } })
  if (mode === "changed-base") yield* f.db.run("update session_message set data=json_set(data,'$.content[0].state.structured.text','Changed immutable result') where id='msg_governed_task'")
  return { boundary: { messageID: id, seq: start.durable!.seq }, promptID, clock, terminal }
})

for (const mode of ["queued", "promoted", "retry"] as const) test("actual governed logical Task resume uses indexed child causal " + mode + " receipt without exposing child prompt", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    const { boundary, promptID, clock } = yield* governed(f, mode)
    const observedRows: unknown[] = []
    const observed = observeMaterialization(f.db, (result) => observedRows.push(result))
    const prepared = yield* prepareNativeWorkingMemory(observed, { sessionID, boundary, caps })
    expect(JSON.stringify(observedRows)).not.toContain("CHILD_GOVERNED_PROMPT_PRIVATE")
    expect(prepared.carrier).not.toContain("CHILD_GOVERNED_PROMPT_PRIVATE")
    expect(prepared.carrier).not.toContain("PROGRESS_PRIVATE_NON_EVIDENCE")
    const accepted = accept(prepared.apply(response("t1")))
    const commit = accepted.commitInput("manual")
    const task = commit.tools[0]
    expect(task.call.state.status).toBe("completed")
    if (task.call.state.status !== "completed") return yield* Effect.die("expected physical completed Task")
    // Actual message-updater retains a root metadata annotation from Progress;
    // this is not in the actual native terminal Output and cannot change it.
    expect(task.call.state.structured.metadata).toEqual({})
    expect(task.terminalStructured?.metadata).toBeUndefined()
    expect(task.taskSelection?.output.sessionId).toBe(childID)
    expect(task.taskSelection?.causal?.admission.input.id).toBe(promptID)
    expect(task.taskSelection?.causal?.progress.map((item) => item.timestamp)).toEqual(mode === "retry" ? [clock, clock + 1] : [clock])
    expect(task.taskSelection?.causal?.admission.input.created).toBe(clock)
    expect(DateTime.toEpochMillis(task.call.time.ran!)).toBe(clock)
    expect(DateTime.toEpochMillis(task.call.time.completed!)).toBe(mode === "retry" ? clock + 2 : clock)
    expect(task.taskSelection?.causal?.admission.admitted.type).toBe("session.next.prompt.admitted.1")
    expect(task.taskSelection?.causal?.admission.promoted?.type).toBe(mode === "promoted" ? "session.next.prompted.1" : undefined)
    expect(task.taskSelection?.causal?.admission.projected?.id).toBe(mode === "promoted" ? promptID : undefined)
    expect(task.taskSelection?.causal?.admission.input.promotedSeq !== null).toBe(mode === "promoted")
    expect(JSON.stringify(task.taskSelection)).not.toContain("CHILD_GOVERNED_PROMPT_PRIVATE")
    expect(accepted.artifact.inventory).toEqual([{ kind: "delegation", taskID: childID, member: "reviewer",
      src: "t1", status: mode === "promoted" ? "unknown" : "queued" }])
    expect((yield* Host.commit(f.database, f.events, commit)).anchor.kind).toBe("bound")
  })))

for (const mode of ["missing-progress", "missing-admission", "foreign-progress", "foreign-admission", "wrong-id",
  "wrong-member", "late-progress", "changed-base", "progress-before-call-time", "progress-after-admission-time"] as const) test("governed Task refuses " + mode + " despite native terminal success", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    const { boundary } = yield* governed(f, mode)
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe("invalid-tool")
    expect((yield* Host.anchor(f.db, sessionID)).anchor.kind).toBe("none")
  })))

test("actual governed child admission scalar proof is rechecked after marker publication and rolls back mutation", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    const { boundary, promptID } = yield* governed(f, "queued")
    const accepted = accept((yield* prepare(f, boundary)).apply(response("t1")))
    const commit = accepted.commitInput("manual")
    const childAdmission = yield* f.db.get<{ prompt: string }>(`select prompt from session_input where id='${promptID}'`)
    yield* f.events.project(SessionEvent.Compaction.EndedV2, () =>
      f.db.run(`update session_input set prompt=json_set(prompt,'$.text','MUTATED_CHILD_BEFORE_BIND') where id='${promptID}'`)
        .pipe(Effect.orDie, Effect.asVoid))
    expect((yield* Effect.flip(Host.commit(f.database, f.events, commit))).reason).toBe("invalid-tool")
    expect(yield* f.db.get<{ prompt: string }>(`select prompt from session_input where id='${promptID}'`)).toEqual(childAdmission)
    expect((yield* Host.anchor(f.db, sessionID)).anchor.kind).toBe("none")
  })))

test("real terminal followed by exact deterministic child admission cannot be recast as a prior governed handoff", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    const { boundary, promptID, clock, terminal } = yield* governed(f, "late-admission")
    // The negative is not absence of either receipt: real physical parent
    // progress predates success and the exact child admission exists afterwards.
    const p = yield* f.db.get<{ seq: number; time: number }>(`select seq,json_extract(data,'$.timestamp') as time
      from event where aggregate_id='${sessionID}' and type='session.next.tool.progress.1'`)
    const a = yield* f.db.get<{ id: string; admittedSeq: number; created: number }>(`select id,admitted_seq as admittedSeq,time_created as created
      from session_input where session_id='${childID}' and id='${promptID}'`)
    const e = yield* f.db.get<{ type: string; created: number }>(`select type,json_extract(data,'$.timestamp') as created
      from event where aggregate_id='${childID}' and seq=${a!.admittedSeq}`)
    expect(p?.seq).toBeLessThan(terminal.durable!.seq)
    expect(p?.time).toBe(clock)
    expect(DateTime.toEpochMillis(terminal.data.timestamp)).toBe(clock)
    expect(a?.id).toBe(promptID)
    expect(a?.created).toBe(clock + 1)
    expect(e).toEqual({ type: "session.next.prompt.admitted.1", created: clock + 1 })
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe("invalid-tool")
    expect((yield* Host.anchor(f.db, sessionID)).anchor.kind).toBe("none")
  })))

test("numeric-looking text is not a native safe-integer progress timestamp", () =>
  run(Effect.gen(function* () {
    const f = yield* seed
    const { boundary, clock } = yield* governed(f, "queued")
    const original = yield* f.db.get<{ kind: string; value: number }>(`select json_type(data,'$.timestamp') as kind,
      json_extract(data,'$.timestamp') as value from event where aggregate_id='${sessionID}' and type='session.next.tool.progress.1'`)
    expect(original).toEqual({ kind: "integer", value: clock })
    yield* f.db.run(`update event set data=json_set(data,'$.timestamp','${clock}')
      where aggregate_id='${sessionID}' and type='session.next.tool.progress.1'`)
    const changed = yield* f.db.get<{ kind: string; value: string }>(`select json_type(data,'$.timestamp') as kind,
      json_extract(data,'$.timestamp') as value from event where aggregate_id='${sessionID}' and type='session.next.tool.progress.1'`)
    expect(changed).toEqual({ kind: "text", value: String(clock) })
    expect((yield* Effect.flip(prepare(f, boundary))).reason).toBe("invalid-tool")
  })))
