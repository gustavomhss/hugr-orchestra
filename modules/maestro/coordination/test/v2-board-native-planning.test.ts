import { AgentV2 } from "@orchestra/core/agent"
import { randomUUID } from "node:crypto"
import { expect, test } from "bun:test"
import { DateTime, Effect, Exit, Schema } from "effect"
import { eq } from "drizzle-orm"
import { Board } from "@orchestra/core/board/board"
import { BoardNative } from "@orchestra/core/board/native"
import { NativeSession } from "@orchestra/core/board/native-session"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { Project } from "@orchestra/core/project"
import { ProjectTable } from "@orchestra/core/project/sql"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionV2, SessionStore, SessionSubagentModels, SessionInput } from "@orchestra/core/session"
import { SessionInputTable, SessionTable, SessionMessageTable } from "@orchestra/core/session/sql"
import { SessionMessage } from "@orchestra/core/session/message"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { AppProcess } from "@orchestra/core/process"
import { BoardNativePlanning } from "../src/v2/board-native-planning"
import { BoardNativeAdmission } from "../src/v2/board-native-admission"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { UpstreamProvenanceV2 } from "../src/v2/workflow/upstream-provenance"
import { boardExecutionLayer, noSpawnProcessNode, session, worktree } from "./fixture/v2-governance"

test(
  "captured intention stages exact real planning child, logical binding and queued input once, without provider execution",
  () =>
    Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const directory = yield* worktree
          yield* Effect.gen(function* () {
            const { db } = yield* Database.Service,
              events = yield* EventV2.Service,
              store = yield* SessionStore.Service,
              sessions = yield* SessionV2.Service,
              models = yield* SessionSubagentModels.Service,
              board = yield* Board.Service
            const project = Project.ID.make("board-planning-fixture")
            yield* db
              .insert(ProjectTable)
              .values({ id: project, worktree: AbsolutePath.make(directory), sandboxes: [] })
              .run()
              .pipe(Effect.orDie)
            const authority = yield* session({ directory, agent: "maestro" })
            const model = {
              id: ModelV2.ID.make("fixture-model"),
              providerID: ProviderV2.ID.make("fixture-provider"),
              variant: ModelV2.VariantID.make("fixture"),
            }
            yield* db
              .update(SessionTable)
              .set({ project_id: project, model })
              .where(eq(SessionTable.id, authority))
              .run()
              .pipe(Effect.orDie)
            yield* board.project({
              key: "PLN",
              name: "Exact planning",
              repo: project,
              reason: "Disposable local fixture",
            })
            const snap = yield* board.snapshot("PLN")
            const text = "Full captured intention.\n\n" + "Detail, not a summary. ".repeat(50) + "\nEnd marker."
            const cap = yield* board.nativeCapture(project, {
              projectID: snap.project.id,
              commandID: randomUUID(),
              title: "Intent",
              body: text,
              epic: null,
            })
            if (!cap.issue) return yield* Effect.die("Missing capture")
            const other = yield* board.nativeCapture(project, {
              projectID: snap.project.id,
              commandID: randomUUID(),
              title: "Another intent",
              body: "Not authorized for first card",
              epic: null,
            })
            const services = { db, events, store, board, sessions, models }
            const input = {
              boardProjectID: snap.project.id,
              issueID: cap.issue.id,
              captureActivityID: cap.activity,
              authoritySessionID: authority,
              model,
            }
            const denied = (effect: Effect.Effect<unknown, unknown, never>) =>
              Effect.exit(effect).pipe(Effect.map(Exit.isFailure))
            expect(
              yield* denied(BoardNativePlanning.stage(services, { ...input, captureActivityID: other.activity })),
            ).toBe(true)
            expect(yield* board.nativeState("PLN", cap.issue.number)).toBeUndefined()
            const computed = SessionV2.ID.make(
              BoardNative.planningSessionID(input.boardProjectID, input.issueID, authority),
            )
            const parent = yield* store.get(authority)
            if (!parent) return yield* Effect.die("Parent missing")
            expect(
              yield* denied(
                sessions.create({
                  id: computed,
                  parentID: authority,
                  agent: AgentV2.ID.make("archie"),
                  model,
                  location: parent.location,
                }),
              ),
            ).toBe(true)
            const prepared = yield* BoardNativePlanning.stage(services, input)
            expect(prepared.child.id).toBe(computed)
            expect(prepared.child.parentID).toBe(authority)
            expect(prepared.child.projectID).toBe(project)
            expect(prepared.child.model).toEqual(model)
            expect(prepared.route.intent.body).toBe(BoardNative.planningPrompt("Intent", text))
            expect(prepared.route.intent.body).toContain("End marker.")
            expect(prepared.logical.taskId).toBe(
              UpstreamProvenanceV2.boardTaskID(input.boardProjectID, input.issueID, computed),
            )
            const msg = NativeSession.promptID(prepared.route.intent)
            expect(prepared.admitted.id).toBe(msg)
            expect((yield* SessionInput.find(db, msg))?.promotedSeq).toBeUndefined()
            const again = yield* BoardNativePlanning.stage(services, input)
            expect(again.child.id).toBe(computed)
            expect(again.admitted.id).toBe(msg)
            expect(again.logical).toEqual(prepared.logical)
            const native = yield* board.nativeState("PLN", cap.issue.number)
            expect(native?.revision).toBe(2)
            expect(native?.column).toBe("archie-plan")
            expect(native?.bindings.archie).toBe(computed)
            const journal = yield* board.nativeJournal(project, input.issueID)
            expect(journal.entries.map((r) => r.kind)).toEqual(["adopt", "reserve-seat", "bind"])
            expect(JSON.stringify(journal)).not.toContain("End marker.")
            expect(JSON.stringify(journal)).not.toContain(computed)
            const inputs = yield* db
              .select()
              .from(SessionInputTable)
              .where(eq(SessionInputTable.session_id, computed))
              .all()
              .pipe(Effect.orDie)
            expect(inputs).toHaveLength(1)
            const raw = {
              sessionID: computed,
              id: msg,
              prompt: { text: prepared.route.intent.body },
              delivery: "queue" as const,
              resume: false,
            }
            const taskRow = yield* db
              .select()
              .from(EventV2.EventTable)
              .where(eq(EventV2.EventTable.aggregate_id, computed))
              .all()
              .pipe(Effect.orDie)
            const bindingRow = taskRow.find((row) => row.type.startsWith("maestro.task.bound"))
            if (!bindingRow || !bindingRow.data || typeof bindingRow.data !== "object")
              return yield* Effect.die("Task binding missing")
            yield* db
              .update(EventV2.EventTable)
              .set({ data: { ...bindingRow.data, taskId: "tsk_board_wrong" } })
              .where(eq(EventV2.EventTable.id, bindingRow.id))
              .run()
              .pipe(Effect.orDie)
            expect(yield* denied(sessions.prompt(raw))).toBe(true)
            yield* db
              .update(EventV2.EventTable)
              .set({ data: bindingRow.data })
              .where(eq(EventV2.EventTable.id, bindingRow.id))
              .run()
              .pipe(Effect.orDie)
            expect(yield* denied(sessions.prompt(raw))).toBe(true)

            expect(yield* denied(sessions.prompt({ ...raw, prompt: { text: "Changed intent" } }))).toBe(true)
            expect(yield* denied(sessions.prompt({ ...raw, id: SessionMessage.ID.create() }))).toBe(true)
            expect(yield* denied(sessions.prompt({ ...raw, delivery: "steer" }))).toBe(true)
            expect(yield* denied(sessions.prompt({ ...raw, resume: true }))).toBe(true)
            expect(yield* denied(sessions.resume(computed))).toBe(true)
            expect(yield* denied(sessions.remove(computed))).toBe(true)
            expect(yield* denied(sessions.remove(authority))).toBe(true)
            expect(yield* denied(sessions.archive({ sessionID: computed, archived: true }))).toBe(true)

            expect(
              yield* denied(sessions.generate({ sessionID: computed, prompt: "Unauthorized second prompt" })),
            ).toBe(true)
            expect(yield* denied(sessions.shell({ sessionID: computed, command: "true" }))).toBe(true)
            expect(
              yield* denied(sessions.synthetic({ sessionID: computed, text: "Changed context", resume: false })),
            ).toBe(true)
            expect(yield* denied(sessions.fork({ sessionID: computed }))).toBe(true)
            expect(
              yield* denied(
                sessions.create({ parentID: computed, agent: AgentV2.ID.make("general"), model, location: parent.location }),
              ),
            ).toBe(true)
            expect(yield* denied(sessions.switchAgent({ sessionID: computed, agent: "general" }))).toBe(true)
            expect(
              yield* denied(BoardNativePlanning.stage(services, { ...input, model: { ...model, variant: ModelV2.VariantID.make("changed") } })),
            ).toBe(true)
            const eventID = prepared.route.intent.eventID
            const frame = yield* BoardNativeAdmission.stageAuthority(services, eventID)
            expect(
              yield* denied(
                sessions.prompt({
                  sessionID: authority,
                  id: frame.messageID,
                  prompt: { text: "Forged Board frame" },
                  delivery: "queue",
                  resume: false,
                }),
              ),
            ).toBe(true)
            expect(
              yield* denied(
                sessions.prompt({
                  sessionID: authority,
                  id: SessionMessage.ID.make("msg_board_frame_" + "a".repeat(64)),
                  prompt: { text: "Forged Board frame" },
                  delivery: "queue",
                  resume: true,
                }),
              ),
            ).toBe(true)

            expect((yield* BoardNativeAdmission.stageAuthority(services, eventID)).messageID).toBe(frame.messageID)
            const requestID = EventV2.ID.make(BoardNative.frameRequestID(frame.messageID))
            const requestRow = yield* db
              .select()
              .from(EventV2.EventTable)
              .where(eq(EventV2.EventTable.id, requestID))
              .get()
              .pipe(Effect.orDie)
            if (!requestRow) return yield* Effect.die("Missing exact durable request")
            const originalRequest = Schema.decodeUnknownSync(MaestroEvent.Admission.BoardRequested.data)(
              requestRow.data,
            )
            yield* db
              .update(EventV2.EventTable)
              .set({ data: { ...originalRequest, prompt: "different preserved payload" } })
              .where(eq(EventV2.EventTable.id, requestID))
              .run()
              .pipe(Effect.orDie)
            expect(
              yield* denied(
                sessions.prompt(
                  {
                    sessionID: authority,
                    id: frame.messageID,
                    prompt: { text: originalRequest.prompt },
                    delivery: "queue",
                    resume: false,
                  },
                  { beforeCommit: Effect.void, beforeReconcile: Effect.void },
                ),
              ),
            ).toBe(true)
            yield* db
              .update(EventV2.EventTable)
              .set({ data: requestRow.data })
              .where(eq(EventV2.EventTable.id, requestID))
              .run()
              .pipe(Effect.orDie)
            expect((yield* BoardNativeAdmission.stageAuthority(services, eventID)).messageID).toBe(frame.messageID)
            expect(
              yield* db
                .select()
                .from(EventV2.EventTable)
                .where(eq(EventV2.EventTable.id, requestID))
                .all()
                .pipe(Effect.orDie),
            ).toHaveLength(1)

            expect(yield* denied(BoardNativeAdmission.settle(services, eventID))).toBe(true)
            expect(yield* denied(BoardNativeAdmission.verify(services, eventID))).toBe(true)
            expect(yield* SessionInput.promoteNextQueued(db, events, authority)).toBe(true)
            expect(yield* denied(BoardNativeAdmission.settle(services, eventID))).toBe(true)
            const assessment = {
              kind: "work",
              goal: "Intent",
              known: [{ text: "Captured explicit intention", source: "stakeholder" }],
              proposals: [],
              unknowns: [],
              uncertainty: "Bounded fixture",
              activeWorkEffect: "none",
              reason: "Can draft",
            }
            const complete = (messageID: SessionMessage.ID, assessment: unknown) =>
              Effect.gen(function* () {
                const user = yield* db
                  .select()
                  .from(SessionMessageTable)
                  .where(eq(SessionMessageTable.id, messageID))
                  .get()
                  .pipe(Effect.orDie)
                if (!user) return yield* Effect.die("Promoted Board frame missing")
                const reply = SessionMessage.Assistant.make({
                  id: SessionMessage.ID.create(),
                  type: "assistant",
                  agent: "maestro",
                  model,
                  finish: "stop",
                  time: { created: DateTime.makeUnsafe(100), completed: DateTime.makeUnsafe(101) },
                  content: [
                    {
                      type: "text",
                      id: "txt_assessment",
                      text: ["```board-admission", JSON.stringify(assessment), "```"].join("\n"),
                    },
                  ],
                })
                const { id, type, ...data } = Schema.encodeSync(SessionMessage.Message)(reply)
                yield* db
                  .insert(SessionMessageTable)
                  .values({ id: reply.id, session_id: authority, type, seq: user.seq + 1, time_created: 100, data })
                  .run()
                  .pipe(Effect.orDie)
                return reply.id
              })
            const replyID = yield* complete(frame.messageID, assessment)
            const receipt = yield* BoardNativeAdmission.settle(services, eventID)
            expect(receipt.record.outcome).toBe("READY_TO_DRAFT")
            expect(receipt.record.replyID).toBe(replyID)
            expect(receipt.record.messageID).toBe(frame.messageID)
            expect(receipt.record.captureActivityID).toBe(cap.activity)
            expect(yield* BoardNativeAdmission.settle(services, eventID)).toEqual(receipt)
            expect((yield* BoardNativeAdmission.verify(services, eventID, receipt.id)).record).toEqual(receipt.record)
            expect(yield* denied(BoardNativeAdmission.verify(services, eventID, "evt_unrelated"))).toBe(true)
            if (!other.issue) return yield* Effect.die("Missing second capture")
            const second = yield* BoardNativePlanning.stage(services, {
              ...input,
              issueID: other.issue.id,
              captureActivityID: other.activity,
            })
            const secondEvent = second.route.intent.eventID
            const blocked = yield* BoardNativeAdmission.stageAuthority(services, secondEvent)
            expect(yield* SessionInput.promoteNextQueued(db, events, authority)).toBe(true)
            yield* complete(blocked.messageID, {
              ...assessment,
              unknowns: ["Missing required access"],
              reason: "Material blocker",
            })
            expect((yield* BoardNativeAdmission.settle(services, secondEvent)).record.outcome).toBe("CLARIFY")
            expect(yield* denied(BoardNativeAdmission.verify(services, secondEvent))).toBe(true)
            expect(yield* denied(BoardNativeAdmission.verify(services, secondEvent, receipt.id))).toBe(true)
            expect(yield* denied(sessions.resume(computed))).toBe(true)
            yield* board.hold("PLN", cap.issue.number, { hold: true })
            expect(yield* denied(BoardNativePlanning.stage(services, input))).toBe(true)
            expect(yield* denied(sessions.prompt(raw))).toBe(true)
            const messages = yield* db
              .select()
              .from(SessionMessageTable)
              .where(eq(SessionMessageTable.session_id, computed))
              .all()
              .pipe(Effect.orDie)
            expect(messages).toHaveLength(0)
            expect(
              yield* db
                .select()
                .from(SessionInputTable)
                .where(eq(SessionInputTable.session_id, computed))
                .all()
                .pipe(Effect.orDie),
            ).toHaveLength(1)
          }).pipe(
            Effect.provide(boardExecutionLayer(directory, undefined, [], [[AppProcess.node, noSpawnProcessNode]])),
          )
        }),
      ),
    ),
  30000,
)
