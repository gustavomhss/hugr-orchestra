import {Board as BoardSchema} from "@orchestra/schema/board"
import { afterAll, expect } from "bun:test"
import path from "node:path"
import { createHash } from "node:crypto"
import { asc, eq } from "drizzle-orm"
import { Effect, Exit, Layer, Redacted, Schema, Stream } from "effect"
import { Board } from "@orchestra/core/board/board"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { AgentV2 } from "@orchestra/core/agent"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { Credential } from "@orchestra/core/credential"
import { Global } from "@orchestra/core/global"
import { AppProcess } from "@orchestra/core/process"
import { makeGlobalNode } from "@orchestra/core/effect/app-node"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionV2, SessionStore } from "@orchestra/core/session"
import { SessionTable, SessionInputTable } from "@orchestra/core/session/sql"
import { NativeOutcome, type Writer, type NativeAction } from "@orchestra/schema/board"
import { SessionRunnerFixture } from "./session-runner-fixture"
import { sessionID, fragmentFixture } from "./session-runner-harness"
import { NativeSession } from "../src/board/native-session"
import { BoardNative } from "../src/board/native"
import { RefusedError } from "../src/board/shared"
import { RelayWorkflowBinding } from "../src/relay-workflow-binding"
import { RelayWorkflowTransition } from "../src/relay-workflow-transition"
import { RelayWorkflowEvaluator } from "../src/relay-workflow-evaluator"
import { LedgerVerify } from "@orchestra/relay/ledger/verify"
import {
  cleanup,
  entries,
  git,
  repo,
  run,
  scratch,
  write,
  type Env,
  type Requirements,
} from "@orchestra/relay/test/arm-harness"

afterAll(cleanup)
const model = { id: ModelV2.ID.make("fake-model"), providerID: ProviderV2.ID.make("fake") }
const owner: Writer = { kind: "owner", seat: null, sessionID: null, messageID: null, callID: null, model: null }
const key = "g1-fixture-key"
const failure = (message: string) => new RefusedError({ message })
// Test-only host verifier; default Board service refuses native commands.
let verify: BoardNative.NativeVerifier = () => Effect.fail(failure("no fixture evidence"))
let verifyClose: BoardNative.NativeClosureVerifier = () => Effect.fail(failure("no fixture closure evidence"))
const processNode = makeGlobalNode({
  service: AppProcess.Service,
  layer: Layer.mock(AppProcess.Service, {
    run: () => Effect.die("unexpected native G1 AppProcess spawn"),
    runStream: () => Stream.die("unexpected native G1 AppProcess stream"),
  }),
  deps: [],
})
const testBoard = makeGlobalNode({
  service: Board.Service,
  layer: Board.layerWith({
    poll: false,
    nativeVerify: (input, writer) => verify(input, writer),
    nativeVerifyClose: (input, writer, state) => verifyClose(input, writer, state),
  }),
  deps: [Database.node, EventV2.node, Credential.node, AppProcess.node, Global.node],
})
const f = SessionRunnerFixture.create({
  harness: {
    nodes: [Board.node],
    replacements: [
      [Board.node, testBoard],
      [AppProcess.node, processNode],
    ],
  },
})
const textSchema = Schema.Struct({ outcome: NativeOutcome, candidateRef: Schema.optional(Schema.String) })
const readGit = async (env: Env, ...args: string[]) => {
  const r = await git(env.work, env.home, ...args)
  if (r.exitCode !== 0) throw Error(`fixture git ${args[0]} failed`)
  return new TextDecoder().decode(r.stdout).trim()
}
const candidate = async (content: string) => {
  const env = await scratch()
  const [head] = await repo(env, [{ "delivery.txt": content + "\n" }])
  const tree = await readGit(env, "rev-parse", "HEAD^{tree}")
  expect(await readGit(env, "status", "--porcelain")).toBe("")
  return { env, head, tree, ref: `${head}:${tree}` }
}
type Candidate = Awaited<ReturnType<typeof candidate>>
const unchanged = async (c: Candidate) =>
  (await readGit(c.env, "rev-parse", "HEAD")) === c.head &&
  (await readGit(c.env, "rev-parse", "HEAD^{tree}")) === c.tree &&
  (await readGit(c.env, "status", "--porcelain")) === ""
const gate = async (
  c: Candidate,
  inputIDs: {
    project: string
    authority: string
    worker: string
    message: string
    planEvent: string
    card: string
    boardEvent: string
  },
) => {
  const { env } = c
  const sprint = JSON.stringify({
    gen: 1,
    retry_budget: 3,
    work_packages: [
      {
        id: "first",
        checklist: [
          { id: "delivery", cmd: "grep -q '^correct' delivery.txt" },
          { id: "candidate", host_check: "candidate-binding" },
        ],
      },
    ],
  })
  const binding = Schema.decodeUnknownSync(RelayArm.WorkflowBinding)({
    definition: {
      publication: {
        projectID: inputIDs.project,
        documentID: "doc",
        activeVersionID: "version",
        immutableVersionBodyChecksum: "1".repeat(64),
        livePublicationChecksum: "2".repeat(64),
      },
      materialization: {
        schemaIdentifier: "RelaySprint.Sprint",
        digest: RelayWorkflowBinding.digest(Buffer.from(sprint)),
        byteLength: Buffer.byteLength(sprint),
      },
      resolvedSkills: [],
      parameters: {},
      writePaths: [env.work],
    },
    planRevisionID: inputIDs.planEvent,
    executionSessionID: inputIDs.worker,
    authoritySessionID: inputIDs.authority,
    logicalTaskID: inputIDs.card,
  })
  const settlement = Schema.decodeUnknownSync(RelayArm.WorkflowSettlement)({
    assistantMessageID: inputIDs.message,
    expected: { position: "first", attempt: 0, ledgerSeq: -1 },
  })
  await write(env.arm, {
    "sprint.json": sprint,
    "meta.json": JSON.stringify({
      workdir: env.work,
      workflow: binding,
      project_id: binding.definition.publication.projectID,
      session_id: binding.executionSessionID,
    }),
    position: "first",
    counter: "0\n",
    state: "active",
  })
  const hostChecks = new Map<string, RelayArm.HostCheck>([
    [
      "candidate-binding",
      (request) =>
        Effect.promise(async () => ({
          name: "candidate-binding",
          status:
            request.sessionID === inputIDs.worker && request.revision === c.head && (await unchanged(c))
              ? ("pass" as const)
              : ("fail" as const),
          provenance: {
            source: "host-check" as const,
            projectID: inputIDs.project,
            sessionID: inputIDs.worker,
            eventID: inputIDs.boardEvent,
            revision: c.head,
            revisionKind: "git" as const,
          },
        })),
    ],
  ])
  const input: RelayWorkflowTransition.Input = {
    token: "tok",
    binding,
    settlement,
    hostChecks,
    revalidate: () =>
      Effect.gen(function* () {
        if (!(yield* Effect.promise(() => unchanged(c))))
          return yield* new RelayWorkflowBinding.Held({ reason: "G1_CANDIDATE_CHANGED" })
      }),
  }
  const transition = () =>
    run(
      env,
      Effect.gen(function* () {
        const ports = yield* Effect.context<Requirements>()
        const evaluator: RelayWorkflowTransition.Evaluator = {
          evaluate: (plain, boundary) =>
            RelayWorkflowEvaluator.native
              .evaluate({ ...plain, binding: input.binding, settlement: input.settlement }, boundary)
              .pipe(Effect.provide(ports)),
          reconcile: (pending, checkpoint) =>
            RelayWorkflowEvaluator.native.reconcile(pending, checkpoint).pipe(Effect.provide(ports)),
        }
        return yield* RelayWorkflowTransition.transition(input).pipe(
          Effect.provideService(RelayWorkflowTransition.NativeEvaluator, evaluator),
          Effect.result,
        )
      }),
      { key },
    )
  const result = await transition()
  expect(result._tag).toBe("Success")
  if (result._tag !== "Success") throw Error(JSON.stringify(result))
  expect(result.success.outcome).toBe("complete")
  expect(result.success.capture?.complete).toBe(true)
  expect(await transition()).toEqual(result)
  const ledger = path.join(env.arm, "ledger.jsonl")
  expect((await Effect.runPromise(LedgerVerify.verify(ledger, Redacted.make(key)))).exit).toBe(0)
  const dispositions = (await entries(env)).filter((e) => e.event === "workflow-disposition")
  expect(dispositions).toHaveLength(1)
  const disposition = dispositions[0]!
  expect(typeof disposition.h).toBe("string")
  const checkpoint = Schema.decodeUnknownSync(RelayArm.WorkflowCheckpoint)(disposition.checkpoint)
  expect(checkpoint.binding).toEqual(binding)
  expect(checkpoint.settlement).toEqual(settlement)
  expect(await unchanged(c)).toBe(true)
  return {
    candidate: c,
    ledger,
    hash: String(disposition.h),
    binding,
    settlement,
    ref: `relay:${String(disposition.h)}`,
  }
}

type Gate = Awaited<ReturnType<typeof gate>>
f.it.live(
  "G1 native Board + actual admitted sessions + real signed backend gate, bounded local vertical fixture",
  () =>
    Effect.gen(function* () {
      yield* f.setup
      const board = yield* Board.Service,
        sessions = yield* SessionV2.Service,
        store = yield* SessionStore.Service,
        agents = yield* AgentV2.Service,
        { db } = yield* Database.Service,
        ev = yield* EventV2.Service
      yield* agents.transform((d) => {
        for (const seat of ["maestro", "archie", "jimmy", "lucy", "backend", "general"])
          d.update(AgentV2.ID.make(seat), (a) => {
            a.mode = seat === "maestro" ? "primary" : "subagent"
            a.system = `Fixture seat ${seat}`
          })
      })
      yield* db
        .update(SessionTable)
        .set({ agent: "maestro", model })
        .where(eq(SessionTable.id, sessionID))
        .run()
        .pipe(Effect.orDie)
      const parent = yield* sessions.get(sessionID)
      const maestro: Writer = {
        kind: "seat",
        seat: "maestro",
        sessionID: parent.id,
        messageID: null,
        callID: null,
        model,
      }
      const makeSeat = Effect.fnUntraced(function* (seat: string) {
        return yield* sessions.create(
          { parentID: parent.id, agent: AgentV2.ID.make(seat), model, location: parent.location },
          { inheritParentPlacement: true },
        )
      })
      const archie = yield* makeSeat("archie"),
        jimmy = yield* makeSeat("jimmy"),
        lucy1 = yield* makeSeat("lucy"),
        lucy2 = yield* makeSeat("lucy"),
        backend = yield* makeSeat("backend"),
        lucy3 = yield* makeSeat("lucy"),
        lucy4 = yield* makeSeat("lucy"),
        general = yield* makeSeat("general")
      const asWriter = (child: typeof archie, messageID: string | null = null): Writer => ({
        kind: "seat",
        seat: child.agent!,
        sessionID: child.id,
        messageID,
        callID: null,
        model: child.model!,
      })
      yield* board.project({ key: "NAT", name: "Native fixture", reason: "Authorized disposable local G1" })
      yield* board.issue({ project: "NAT", title: "Verified delivery", reason: "G1" })
      yield* board.issue({ project: "NAT", title: "Dependent", depends_on: ["NAT-1"], reason: "G1 dependency" })
      const snapshot = yield* board.snapshot("NAT"),
        projectID = snapshot.project.id,
        cardID = snapshot.issues.find((i) => i.number === 1)!.id
      const aggregate = `board-native:${projectID}`
      const campaignID=BoardSchema.CampaignID.make("bcp_g1_closure_fixture"),dependentID=snapshot.issues.find(i=>i.number===2)!.id
      // Controlled scope seed; actual signed closure path below remains unchanged.
      yield* ev.publish(BoardSchema.Event.NativeScopeEvent,{aggregateID:aggregate,projectID,commandID:"g1-controlled-campaign-scope",actor:owner,action:{kind:"campaign-create",campaignID,title:"Bounded fixture",authoritySessionID:parent.id,memberWPIDs:[cardID,dependentID],acquiredWPIDs:[cardID],budgetUsd:null}})
      expect(BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,projectID)).claims.get(cardID)).toBe(campaignID)

      let n = 0
      const command = Effect.fnUntraced(function* (action: NativeAction, writer: Writer, number = 1) {
        const current = yield* board.nativeState("NAT", number)
        const input: BoardNative.NativeInput = {
          project: "NAT",
          number,
          commandID: `cmd-${++n}`,
          expectedRevision: current?.revision ?? -1,
          action,
        }
        const state = yield* board.nativeCommand(input, writer)
        return { input, writer, state }
      })
      const getEvent = Effect.fnUntraced(function* (commandID: string) {
        const rows = yield* db
          .select()
          .from(EventV2.EventTable)
          .where(eq(EventV2.EventTable.aggregate_id, aggregate))
          .orderBy(asc(EventV2.EventTable.seq))
          .all()
          .pipe(Effect.orDie)
        const row = rows.find((r) => r.data.commandID === commandID)
        if (!row) return yield* Effect.die("missing real board event")
        return row
      })
      const observations = new Map<string, { intent: NativeSession.Delivery; guard: Effect.Effect<void> }>(),
        gates = new Map<string, Gate>()
      let finalGate: Gate | undefined
      verify = (input, w) =>
        Effect.gen(function* () {
          if (input.action.kind !== "result" || !w.messageID) return yield* failure("no completed message identity")
          const a = input.action,
            observation = observations.get(w.messageID)
          if (!observation || a.sessionID !== w.sessionID) return yield* failure("unbound reply")
          const actual = yield* NativeSession.completed(db, store, observation.intent, observation.guard).pipe(
            Effect.orDie,
          )
          if (!actual || actual.replyID !== w.messageID || actual.sessionID !== a.sessionID)
            return yield* failure("wrong exact prompt/reply")
          const raw = actual.reply.content.findLast((p) => p.type === "text")
          if (!raw || raw.type !== "text") return yield* failure("no typed seat output")
          const typed = Schema.decodeUnknownSync(Schema.fromJsonString(textSchema))(raw.text)
          if (typed.outcome !== a.outcome || typed.candidateRef !== a.candidateRef)
            return yield* failure("wrong typed result")
          if (a.outcome === "backend-ready") {
            const g = gates.get(actual.replyID)
            if (
              !g ||
              g.ref !== a.receiptRef ||
              g.candidate.ref !== a.candidateRef ||
              g.binding.executionSessionID !== a.sessionID ||
              !(yield* Effect.promise(() => unchanged(g.candidate))) ||
              (yield* LedgerVerify.verify(g.ledger, Redacted.make(key))).exit !== 0
            )
              return yield* failure("missing signed exact Relay receipt")
            const records = yield* Effect.promise(() => entries(g.candidate.env))
            if (!records.some((e) => e.event === "workflow-disposition" && e.h === g.hash))
              return yield* failure("missing anchored disposition")
          } else if (a.receiptRef !== actual.replyID) return yield* failure("wrong review/discovery receipt")
          if (
            a.outcome === "integration-ready" &&
            (!finalGate ||
              finalGate.candidate.ref !== a.candidateRef ||
              !(yield* Effect.promise(() => unchanged(finalGate!.candidate))))
          )
            return yield* failure("candidate changed before integration")
          return {
            kind: "result" as const,
            outcome: typed.outcome,
            sessionID: actual.sessionID,
            receiptRef: a.receiptRef,
            ...(typed.candidateRef ? { candidateRef: typed.candidateRef } : {}),
          }
        }).pipe(Effect.catchDefect(() => Effect.fail(failure("invalid fixture receipt"))))
      const bind = (child: typeof archie) =>
        command({ kind: "bind", seat: child.agent!, sessionID: child.id, model: child.model! }, maestro)
      const send = Effect.fnUntraced(function* (child: typeof archie, outcome: NativeOutcome, candidateRef?: string) {
        const text = JSON.stringify({ outcome, ...(candidateRef ? { candidateRef } : {}) })
        const current = yield* board.nativeState("NAT", 1)
        const rows = yield* db
          .select()
          .from(EventV2.EventTable)
          .where(eq(EventV2.EventTable.aggregate_id, aggregate))
          .all()
          .pipe(Effect.orDie)
        const event = rows.find((r) => r.data.issueID === cardID && r.data.revision === current?.revision)
        if (!event) return yield* Effect.die("No committed Board delivery intent")
        const { intent, guard } = yield* NativeSession.committedDelivery(db, board, store, event.id)
        if (outcome === "discovery-request") {
          expect(Exit.isFailure(yield* Effect.exit(NativeSession.admit(sessions, store, { ...intent }, guard)))).toBe(
            true,
          )
          const originalModel = intent.binding.model.id
          Object.assign(intent.binding.model, { id: "tampered-model" })
          expect(Exit.isFailure(yield* Effect.exit(NativeSession.admit(sessions, store, intent, guard)))).toBe(true)
          Object.assign(intent.binding.model, { id: originalModel })
          const historical = yield* NativeSession.historicalDelivery(db, store, event.id)
          expect(
            Exit.isFailure(yield* Effect.exit(NativeSession.admit(sessions, store, historical.intent, Effect.void))),
          ).toBe(true)
          yield* board.hold("NAT", 1, { hold: true })
          expect(Exit.isFailure(yield* Effect.exit(NativeSession.committedDelivery(db, board, store, event.id)))).toBe(
            true,
          )
          expect(Exit.isFailure(yield* Effect.exit(NativeSession.admit(sessions, store, intent, guard)))).toBe(true)
          yield* board.hold("NAT", 1, { hold: false })
        }
        f.response = fragmentFixture("text", `g1-${event.id}`, [text]).completeEvents
        const count = f.requests.length
        const first = yield* NativeSession.admit(sessions, store, intent, guard)
        yield* Effect.gen(function* () {
          while (f.requests.length < count + 1) yield* Effect.yieldNow
        }).pipe(Effect.timeout("5 seconds"))
        yield* sessions.wait(child.id)
        const reply = yield* NativeSession.completed(db, store, intent, guard)
        if (!reply) return yield* Effect.die("missing actual completed seat reply")
        expect((yield* NativeSession.admit(sessions, store, intent, guard)).id).toBe(first.id)
        yield* sessions.wait(child.id)
        expect(f.requests.length).toBe(count + 1)
        observations.set(reply.replyID, { intent, guard })
        return { reply, event }
      })
      const settle = Effect.fnUntraced(function* (
        child: typeof archie,
        sent: { reply: { replyID: string } },
        outcome: NativeOutcome,
        candidateRef?: string,
        receiptRef?: string,
      ) {
        return yield* command(
          {
            kind: "result",
            outcome,
            sessionID: child.id,
            receiptRef: receiptRef ?? sent.reply.replyID,
            ...(candidateRef ? { candidateRef } : {}),
          },
          asWriter(child, sent.reply.replyID),
        )
      })
      yield* command({ kind: "adopt" }, maestro)
      expect(Exit.isFailure(yield* Effect.exit(command({ kind: "adopt" }, maestro, 2)))).toBe(true)
      expect(
        Exit.isFailure(
          yield* Effect.exit(board.move({ project: "NAT", number: 1, stage: "shipped", reason: "must not bypass" })),
        ),
      ).toBe(true)
      yield* bind(archie)
      expect(Exit.isFailure(yield* Effect.exit(bind(archie)))).toBe(true)
      const discovered = yield* send(archie, "discovery-request")
      yield* settle(archie, discovered, "discovery-request")
      yield* bind(jimmy)
      const research = yield* send(jimmy, "discovery-ready")
      yield* settle(jimmy, research, "discovery-ready")
      const pa = yield* send(archie, "plan-ready", "plan-A")
      yield* settle(archie, pa, "plan-ready", "plan-A")
      yield* bind(lucy1)
      const rp1 = yield* send(lucy1, "review-fix", "plan-A")
      yield* settle(lucy1, rp1, "review-fix", "plan-A")
      const pb = yield* send(archie, "plan-ready", "plan-B")
      const plan = yield* settle(archie, pb, "plan-ready", "plan-B")
      const planEvent = yield* getEvent(plan.input.commandID)
      expect(Exit.isFailure(yield* Effect.exit(NativeSession.committedDelivery(db, board, store, planEvent.id)))).toBe(
        true,
      )
      yield* bind(lucy2)
      const rp2 = yield* send(lucy2, "review-pass", "plan-B")
      yield* settle(lucy2, rp2, "review-pass", "plan-B")
      yield* bind(backend)
      yield* board.question({
        action: "ask",
        project: "NAT",
        issue: 1,
        text: "Delivery choice",
        options: [
          { id: "a", label: "A", consequence: "Implement A" },
          { id: "b", label: "B", consequence: "Implement B" },
        ],
        recommended: "a",
        blocking: true,
        reason: "Recorded external decision",
      })
      const question = (yield* board.snapshot("NAT")).questions[0]!
      yield* command({ kind: "decision-request", questionID: question.id, text: question.text }, asWriter(backend))
      expect(
        Exit.isFailure(
          yield* Effect.exit(
            command(
              {
                kind: "result",
                outcome: "backend-ready",
                sessionID: backend.id,
                receiptRef: "forged",
                candidateRef: "none",
              },
              asWriter(backend),
            ),
          ),
        ),
      ).toBe(true)
      yield* board.answer("NAT", question.id, { option: "a" })
      const decision = (yield* board.decisions("NAT"))[0]!
      expect(
        Exit.isFailure(
          yield* Effect.exit(
            command(
              { kind: "decision-resolve", questionID: question.id, decisionID: decision.id, text: "forged choice" },
              owner,
            ),
          ),
        ),
      ).toBe(true)
      yield* command(
        {
          kind: "decision-resolve",
          questionID: question.id,
          decisionID: decision.id,
          text: decision.text ?? decision.chosen,
        },
        owner,
      )
      // Candidates are created by fixture; signed gate binds the real Session reply.
      const ca = yield* Effect.promise(() => candidate("correct candidate A"))
      const ba = yield* send(backend, "backend-ready", ca.ref)
      expect(Exit.isFailure(yield* Effect.exit(settle(backend, ba, "backend-ready", ca.ref, "forged-gate")))).toBe(true)
      const ga = yield* Effect.promise(() =>
        gate(ca, {
          project: projectID,
          authority: parent.id,
          worker: backend.id,
          message: ba.reply.replyID,
          planEvent: planEvent.id,
          card: cardID,
          boardEvent: ba.event.id,
        }),
      )
      gates.set(ba.reply.replyID, ga)
      yield* settle(backend, ba, "backend-ready", ca.ref, ga.ref)
      yield* bind(lucy3)
      const rc1 = yield* send(lucy3, "review-fix", ca.ref)
      yield* settle(lucy3, rc1, "review-fix", ca.ref)
      const cb = yield* Effect.promise(() => candidate("correct candidate B"))
      const bb = yield* send(backend, "backend-ready", cb.ref)
      const gb = yield* Effect.promise(() =>
        gate(cb, {
          project: projectID,
          authority: parent.id,
          worker: backend.id,
          message: bb.reply.replyID,
          planEvent: planEvent.id,
          card: cardID,
          boardEvent: bb.event.id,
        }),
      )
      gates.set(bb.reply.replyID, gb)
      const settled = yield* settle(backend, bb, "backend-ready", cb.ref, gb.ref)
      expect(settled.state.backendRef).toBe(gb.ref)
      expect(yield* board.nativeCommand(settled.input, settled.writer)).toEqual(settled.state)
      expect(Exit.isFailure(yield* Effect.exit(bind(lucy1)))).toBe(true)
      yield* bind(lucy4)
      const rc2 = yield* send(lucy4, "review-pass", cb.ref)
      yield* settle(lucy4, rc2, "review-pass", cb.ref)
      finalGate = gb
      yield* bind(general)
      const integrated = yield* send(general, "integration-ready", cb.ref)
      yield* settle(general, integrated, "integration-ready", cb.ref)
      verifyClose = (input, w, state) =>
        Effect.gen(function* () {
          const a = input.action
          if (
            a.kind !== "close" ||
            w.kind !== "owner" ||
            !finalGate ||
            a.candidateRef !== finalGate.candidate.ref ||
            a.receiptRef !== state.integrationRef ||
            !(yield* Effect.promise(() => unchanged(finalGate!.candidate))) ||
            (yield* LedgerVerify.verify(finalGate.ledger, Redacted.make(key))).exit !== 0
          )
            return yield* failure("Stale integration candidate")
          return a
        })
      const deliveryPath = path.join(cb.env.work, "delivery.txt")
      const beforeBytes = yield* Effect.promise(() => Bun.file(deliveryPath).text())
      const beforeLedger = yield* Effect.promise(() => Bun.file(gb.ledger).text())
      yield* Effect.promise(() => Bun.write(deliveryPath, "correct but unreviewed changed bytes\n"))
      expect(yield* Effect.promise(() => readGit(cb.env, "rev-parse", "HEAD"))).toBe(cb.head)
      expect(
        Exit.isFailure(
          yield* Effect.exit(
            command({ kind: "close", candidateRef: cb.ref, receiptRef: integrated.reply.replyID }, owner),
          ),
        ),
      ).toBe(true)
      expect((yield* board.nativeState("NAT", 1))?.column).toBe("integration")
      expect(Exit.isFailure(yield* Effect.exit(command({ kind: "adopt" }, maestro, 2)))).toBe(true)
      expect(yield* Effect.promise(() => Bun.file(gb.ledger).text())).toBe(beforeLedger)
      yield* Effect.promise(() => Bun.write(deliveryPath, beforeBytes))
      yield* board.hold("NAT", 1, { hold: true })
      expect(
        Exit.isFailure(
          yield* Effect.exit(
            command({ kind: "close", candidateRef: cb.ref, receiptRef: integrated.reply.replyID }, owner),
          ),
        ),
      ).toBe(true)
      yield* board.hold("NAT", 1, { hold: false })
      expect(
        Exit.isFailure(
          yield* Effect.exit(
            command({ kind: "close", candidateRef: cb.ref, receiptRef: integrated.reply.replyID }, maestro),
          ),
        ),
      ).toBe(true)
      expect(BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,projectID)).claims.get(cardID)).toBe(campaignID)
      const closed = yield* command(
        { kind: "close", candidateRef: cb.ref, receiptRef: integrated.reply.replyID },
        owner,
      )
      expect(closed.state.column).toBe("finished")
      const closedProjection=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,projectID))
      expect(closedProjection.claims.has(cardID)).toBe(false)
      expect(closedProjection.campaigns.get(campaignID)?.acquiredWPIDs).toEqual([cardID])

      expect((yield* command({ kind: "adopt" }, maestro, 2)).state.column).toBe("archie-plan")
      expect((yield* sessions.messages({ sessionID: parent.id })).filter((m) => m.type === "user")).toHaveLength(0)
      expect(
        (yield* db
          .select()
          .from(SessionInputTable)
          .where(eq(SessionInputTable.session_id, backend.id))
          .all()
          .pipe(Effect.orDie)).length,
      ).toBe(2)
      expect(
        (yield* db
          .select()
          .from(SessionInputTable)
          .where(eq(SessionInputTable.session_id, archie.id))
          .all()
          .pipe(Effect.orDie)).length,
      ).toBe(3)
      const rows = yield* db
        .select()
        .from(EventV2.EventTable)
        .where(eq(EventV2.EventTable.aggregate_id, aggregate))
        .orderBy(asc(EventV2.EventTable.seq))
        .all()
        .pipe(Effect.orDie)
      expect(rows.filter((r) => (r.data.action as NativeAction).kind === "message")).toHaveLength(0)
      const serialized = rows.map((r) => ({
        id: r.id,
        aggregateID: r.aggregate_id,
        seq: r.seq,
        type: r.type,
        data: r.data,
      }))
      expect(rows.map((r) => r.seq)).toEqual(rows.map((_, i) => i))
      const requestCount = f.requests.length
      yield* ev.remove(aggregate)
      yield* ev.replayAll(serialized, { publish: false })
      yield* ev.replayAll(serialized, { publish: false })
      expect(yield* board.nativeState("NAT", 1)).toEqual(closed.state)
      const replayProjection=BoardNative.projectedProject(yield* BoardNative.readProjectJournalEntries(db,projectID))
      expect(replayProjection.claims.has(cardID)).toBe(false)
      expect(replayProjection.campaigns.get(campaignID)).toEqual(closedProjection.campaigns.get(campaignID))

      expect(f.requests.length).toBe(requestCount)
      expect((yield* ev.verifySealWindow({ aggregateID: aggregate, fromSeq: 0, toSeq: rows.length - 1 })).status).toBe(
        "VERIFIED_WINDOW",
      )
    }),
  120000,
)

f.it.live(
  "G1 explicit owner test-only non-Git report uses actual sessions and verified report bytes, no backend or review",
  () =>
    Effect.gen(function* () {
      yield* f.setup
      const board = yield* Board.Service,
        sessions = yield* SessionV2.Service,
        store = yield* SessionStore.Service,
        agents = yield* AgentV2.Service,
        { db } = yield* Database.Service
      yield* agents.transform((d) => {
        for (const seat of ["maestro", "archie", "jimmy", "general"])
          d.update(AgentV2.ID.make(seat), (a) => {
            a.mode = seat === "maestro" ? "primary" : "subagent"
            a.system = `Fixture role ${seat}`
          })
      })
      yield* db
        .update(SessionTable)
        .set({ agent: "maestro", model })
        .where(eq(SessionTable.id, sessionID))
        .run()
        .pipe(Effect.orDie)
      const parent = yield* sessions.get(sessionID)
      const maestro: Writer = {
        kind: "seat",
        seat: "maestro",
        sessionID: parent.id,
        messageID: null,
        callID: null,
        model,
      }
      const makeSeat = Effect.fnUntraced(function* (seat: string) {
        return yield* sessions.create(
          { parentID: parent.id, agent: AgentV2.ID.make(seat), model, location: parent.location },
          { inheritParentPlacement: true },
        )
      })
      const archie = yield* makeSeat("archie"),
        jimmy = yield* makeSeat("jimmy"),
        general = yield* makeSeat("general")
      const asWriter = (child: typeof archie, messageID: string | null = null): Writer => ({
        kind: "seat",
        seat: child.agent!,
        sessionID: child.id,
        messageID,
        callID: null,
        model: child.model!,
      })
      yield* board.project({ key: "RPT", name: "Report fixture", reason: "G1 non-Git" })
      yield* board.issue({ project: "RPT", title: "Bounded report", type: "chore", reason: "G1" })
      const projectID = (yield* board.snapshot("RPT")).project.id,
        aggregate = `board-native:${projectID}`
      let n = 0
      const command = Effect.fnUntraced(function* (action: NativeAction, writer: Writer) {
        const current = yield* board.nativeState("RPT", 1)
        const input: BoardNative.NativeInput = {
          project: "RPT",
          number: 1,
          commandID: `report-${++n}`,
          expectedRevision: current?.revision ?? -1,
          action,
        }
        const state = yield* board.nativeCommand(input, writer)
        return { input, state }
      })
      const observations = new Map<string, { intent: NativeSession.Delivery; guard: Effect.Effect<void> }>()
      const reportSchema = Schema.Struct({
        outcome: NativeOutcome,
        candidateRef: Schema.optional(Schema.String),
        report: Schema.optional(Schema.String),
      })
      const digest = (value: string) => createHash("sha256").update(value).digest("hex")
      let provedReport: { candidateRef: string; report: string; replyID: string } | undefined
      verify = (input, w) =>
        Effect.gen(function* () {
          if (input.action.kind !== "result" || !w.messageID) return yield* failure("No exact report reply")
          const a = input.action,
            observation = observations.get(w.messageID)
          if (!observation || a.sessionID !== w.sessionID || a.receiptRef !== w.messageID)
            return yield* failure("Missing bound report receipt")
          const actual = yield* NativeSession.completed(db, store, observation.intent, observation.guard).pipe(
            Effect.orDie,
          )
          if (!actual || actual.replyID !== w.messageID || actual.sessionID !== a.sessionID)
            return yield* failure("Wrong report reply")
          const raw = actual.reply.content.findLast((p) => p.type === "text")
          if (!raw || raw.type !== "text") return yield* failure("No report text")
          const typed = Schema.decodeUnknownSync(Schema.fromJsonString(reportSchema))(raw.text)
          if (typed.outcome !== a.outcome || typed.candidateRef !== a.candidateRef)
            return yield* failure("Wrong typed report outcome")
          if (a.outcome === "discovery-ready") {
            // Independent deterministic owner-authorized criterion for fixture.
            if (
              !typed.report ||
              digest(typed.report) !== a.candidateRef ||
              typed.report !== "facts: 2\nlimitations: synthetic fixture\n"
            )
              return yield* failure("Report criterion failed")
            provedReport = { candidateRef: a.candidateRef!, report: typed.report, replyID: actual.replyID }
          }
          if (
            a.outcome === "integration-ready" &&
            (!provedReport ||
              provedReport.candidateRef !== a.candidateRef ||
              digest(provedReport.report) !== a.candidateRef)
          )
            return yield* failure("Missing qualified report bytes")
          return {
            kind: "result" as const,
            outcome: typed.outcome,
            sessionID: actual.sessionID,
            receiptRef: actual.replyID,
            ...(typed.candidateRef ? { candidateRef: typed.candidateRef } : {}),
          }
        }).pipe(Effect.catchDefect(() => Effect.fail(failure("Invalid fixture report"))))
      expect(
        Exit.isFailure(yield* Effect.exit(command({ kind: "adopt", template: "report-test-only" }, maestro))),
      ).toBe(true)
      yield* board.question({
        action: "ask",
        project: "RPT",
        issue: 1,
        text: "Authorize report-test-only G1 template",
        options: [
          {
            id: "report-test-only",
            label: "Deterministic report acceptance",
            consequence: "No Git, backend, or separate review required",
          },
          { id: "standard", label: "Standard flow", consequence: "Review and backend required" },
        ],
        recommended: "report-test-only",
        blocking: true,
        reason: "Owner chooses specific fixture policy",
      })
      const q = (yield* board.snapshot("RPT")).questions[0]!
      yield* board.answer("RPT", q.id, { option: "report-test-only" })
      const d = (yield* board.decisions("RPT"))[0]!
      yield* command({ kind: "adopt", template: "report-test-only", policyDecisionID: d.id }, maestro)
      const send = Effect.fnUntraced(function* (
        child: typeof archie,
        payload: { outcome: NativeOutcome; candidateRef?: string; report?: string },
      ) {
        const before = yield* board.nativeState("RPT", 1)
        const made =
          before?.bindings[child.agent!] === child.id
            ? yield* command(
                {
                  kind: "message",
                  toSeat: child.agent!,
                  text: "Retry the report with the required deterministic criterion",
                },
                maestro,
              )
            : yield* command({ kind: "bind", seat: child.agent!, sessionID: child.id, model: child.model! }, maestro)
        const rows = yield* db
          .select()
          .from(EventV2.EventTable)
          .where(eq(EventV2.EventTable.aggregate_id, aggregate))
          .all()
          .pipe(Effect.orDie)
        const event = rows.find((r) => r.data.commandID === made.input.commandID)!
        expect(event).toBeDefined()
        const { intent, guard } = yield* NativeSession.committedDelivery(db, board, store, event.id)
        const count = f.requests.length
        f.response = fragmentFixture("text", `rpt-${n}`, [JSON.stringify(payload)]).completeEvents
        yield* NativeSession.admit(sessions, store, intent, guard)
        yield* Effect.gen(function* () {
          while (f.requests.length < count + 1) yield* Effect.yieldNow
        }).pipe(Effect.timeout("5 seconds"))
        yield* sessions.wait(child.id)
        const reply = yield* NativeSession.completed(db, store, intent, guard)
        if (!reply) return yield* Effect.die("Missing actual report reply")
        observations.set(reply.replyID, { intent, guard })
        return {
          reply,
          action: {
            kind: "result" as const,
            outcome: payload.outcome,
            sessionID: child.id,
            receiptRef: reply.replyID,
            ...(payload.candidateRef ? { candidateRef: payload.candidateRef } : {}),
          },
          writer: asWriter(child, reply.replyID),
        }
      })
      const initialCount = f.requests.length
      const first = yield* send(archie, { outcome: "discovery-request" })
      yield* command(first.action, first.writer)
      const bad = "facts: 0\nlimitations: synthetic fixture\n",
        incorrect = yield* send(jimmy, { outcome: "discovery-ready", report: bad, candidateRef: digest(bad) })
      expect(Exit.isFailure(yield* Effect.exit(command(incorrect.action, incorrect.writer)))).toBe(true)
      expect((yield* board.nativeState("RPT", 1))?.column).toBe("jimmy-discovery")
      const report = "facts: 2\nlimitations: synthetic fixture\n",
        ref = digest(report),
        delivered = yield* send(jimmy, { outcome: "discovery-ready", report, candidateRef: ref })
      expect((yield* command(delivered.action, delivered.writer)).state.column).toBe("integration")
      const integrated = yield* send(general, { outcome: "integration-ready", candidateRef: ref })
      yield* command(integrated.action, integrated.writer)
      verifyClose = (input, w, state) =>
        Effect.gen(function* () {
          const a = input.action
          if (
            a.kind !== "close" ||
            w.kind !== "owner" ||
            !provedReport ||
            a.candidateRef !== provedReport.candidateRef ||
            a.receiptRef !== state.integrationRef ||
            digest(provedReport.report) !== a.candidateRef
          )
            return yield* failure("Missing exact qualified report")
          return a
        })
      const closed = yield* command({ kind: "close", candidateRef: ref, receiptRef: integrated.reply.replyID }, owner)
      expect(closed.state.column).toBe("finished")
      expect(closed.state.template).toBe("report-test-only")
      expect(closed.state.bindings.backend).toBeUndefined()
      expect(closed.state.bindings.lucy).toBeUndefined()
      expect(f.requests.length - initialCount).toBe(4)
    }),
  60000,
)
