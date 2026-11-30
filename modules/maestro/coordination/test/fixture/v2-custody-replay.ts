import { deepStrictEqual, equal, match, notEqual } from "node:assert/strict"
import { lstat } from "node:fs/promises"
import path from "node:path"
import { and, eq, inArray } from "drizzle-orm"
import { Effect, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { SessionSchema } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { MaestroApprovalTools } from "../../src/v2/tools/approval"
import { toolsLayer } from "./v2-governance"

const input = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  directory: Schema.String,
  nativeDatabase: Schema.String,
  globalData: Schema.String,
  sessionID: SessionSchema.ID,
  input: Schema.Unknown,
  parentPID: Schema.Number,
})))(await Bun.stdin.text())
notEqual(process.pid, input.parentPID)

await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
  const database = yield* Database.Service
  const registry = yield* ToolRegistry.Service
  const agents = yield* AgentV2.Service
  yield* agents.transform((draft) => draft.update(AgentV2.defaultID, () => {}))
  const presentations = database.db.select().from(EventV2.EventTable).where(and(
    eq(EventV2.EventTable.aggregate_id, input.sessionID),
    eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Approval.Presented.type, 1)),
  )).all().pipe(Effect.orDie)
  const before = yield* presentations
  equal(before.length, 1)
  const decisions = database.db.select().from(EventV2.EventTable).where(and(
    eq(EventV2.EventTable.aggregate_id, input.sessionID),
    inArray(EventV2.EventTable.type, [
      EventV2.versionedType(MaestroEvent.Approval.Decided.type, 1),
      EventV2.versionedType(MaestroEvent.Authorization.Granted.type, 1),
    ]),
  )).all().pipe(Effect.orDie)
  equal((yield* decisions).length, 0)
  const lock = path.join(process.env.ORCHESTRA_REVIEW_CI_DIRECTORY!, ".workflow-custody.lock")
  const original = yield* Effect.promise(() => lstat(lock, { bigint: true }))
  equal(original.isDirectory(), true)
  const tools = yield* registry.materialize([{ action: "*", resource: "*", effect: "allow" }])
  const replay = yield* tools.settle({
    sessionID: input.sessionID,
    agent: AgentV2.defaultID,
    assistantMessageID: SessionMessage.ID.make("msg_present"),
    call: { type: "tool-call", id: "call_present", name: MaestroApprovalTools.names.present, input: input.input },
  })
  equal(replay.result.type, "error")
  if (replay.result.type !== "error" || typeof replay.result.value !== "string")
    throw new Error("The fresh process rendered a native approval replay")
  match(replay.result.value, /WORKFLOW_HOSTED_CUSTODY_BUSY/)
  const kept = yield* Effect.promise(() => lstat(lock, { bigint: true }))
  deepStrictEqual([kept.dev, kept.ino], [original.dev, original.ino])
  deepStrictEqual(yield* presentations, before)
  equal((yield* decisions).length, 0)
  console.log(JSON.stringify({ status: "BUSY", pid: process.pid, presentations: 1, rendered: false }))
}).pipe(Effect.provide(toolsLayer(input.directory, [], {
  nativeDatabase: input.nativeDatabase, globalData: input.globalData,
})))))
