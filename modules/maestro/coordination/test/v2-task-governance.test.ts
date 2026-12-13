import { expect, test } from "bun:test"
import path from "node:path"
import { ToolFailure } from "@orchestra/llm"
import { Effect, Layer, Schema, type Scope } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { eq } from "drizzle-orm"
import { Board } from "@orchestra/core/board/board"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { EventV2 } from "@orchestra/core/event"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { roster } from "@orchestra/maestro/roster"
import { Seats } from "@orchestra/maestro/seats"
import { MaestroGovernanceV2 } from "../src/v2/governance"
import { CallerGateV2 } from "../src/v2/governance/caller"
import { GovernanceInputV2 } from "../src/v2/governance/input"
import { WorkflowGateV2 } from "../src/v2/governance/workflow"
import { ResumeAdmissionV2 } from "../src/v2/governance/resume-admission"
import { WriteRootsV2 } from "../src/v2/governance/write-roots"
import { admit, event, governanceLayer, session, worktree } from "./fixture/v2-governance"

const run = <A, E>(
  body: (directory: string) => Effect.Effect<A, E, Layer.Success<ReturnType<typeof governanceLayer>> | Scope.Scope>,
  entries: Config.Entry[] = [],
) =>
  Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const directory = yield* worktree
        return yield* body(directory).pipe(Effect.provide(governanceLayer(directory, undefined, entries)))
      }),
    ),
  )

const refusal = <R>(effect: Effect.Effect<unknown, ToolFailure, R>) =>
  Effect.flip(effect).pipe(Effect.map((error) => error.message))

const workflowBound = EventV2.versionedType(MaestroEvent.Task.WorkflowBound.type, 1)

const resumeAdmitted = Effect.gen(function* () {
  const database = yield* Database.Service
  const rows = yield* database.db.select().from(EventV2.EventTable)
    .where(eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Task.ResumeAdmitted.type, 1))).all().pipe(Effect.orDie)
  return rows.map((row) => row.data as ResumeAdmissionV2.Recorded)
})

test("Task carries legacy governance fields, so a recorded legacy call decodes on V2", () =>
  run(() =>
    Effect.gen(function* () {
      const governance = yield* TaskGovernance.Service
      expect(Object.keys(governance.input).sort()).toEqual(
        ["allowedDomains", "authorizationID", "background", "card", "effort", "governed", "memoryUnit", "workflow", "writePaths"],
      )
      expect(governance.input).toBe(GovernanceInputV2.fields)
      expect(governance.roster).toBe(MaestroGovernanceV2.roster)
    }),
  ))

test("a Task's card links the teammate and its Session and moves the card to Building, once", () =>
  run((directory) =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      yield* board.project({ key: "CRD", name: "Cards", reason: "Start." })
      yield* board.issue({ project: "CRD", title: "Code", reason: "Plan." })
      yield* board.issue({ project: "CRD", title: "Reviewed", reason: "Plan." })
      yield* board.move({ project: "CRD", number: 2, stage: "building", reason: "Started." })
      yield* board.issue({ project: "CRD", number: 2, pr: 4, reason: "PR is up." })
      yield* board.move({ project: "CRD", number: 2, stage: "review", reason: "PR is up." })

      expect(yield* admit({ directory, caller: "custom", target: "general", extra: { card: "CRD-1" } })).toEqual({})
      const card = (yield* board.snapshot("CRD")).issues[0]
      expect(card).toMatchObject({ stage: "building", seat: "general" })
      expect(card?.sessionID).toStartWith("ses_")
      // An exact retry changes nothing; a card past Building keeps its stage.
      yield* admit({ directory, caller: "custom", target: "general", extra: { card: "CRD-1" } })
      yield* admit({ directory, caller: "custom", target: "general", extra: { card: "CRD-2" } })
      expect((yield* board.snapshot("CRD")).issues.map((issue) => issue.stage)).toEqual(["building", "review"])
      expect((yield* board.activity("CRD")).filter((row) => row.action === "issue.move")).toHaveLength(3)

      expect(yield* refusal(admit({ directory, caller: "custom", target: "general", extra: { card: "CRD-9" } })))
        .toStartWith("Task denied: card CRD-9:")
      expect(yield* refusal(admit({ directory, caller: "custom", target: "general", extra: { card: "crd-1" } })))
        .toBe("Task denied: governance-input-invalid")
    }),
  ))

test("a plain Task to an agent that is not a seat delegates exactly as allowAll", () =>
  run((directory) =>
    Effect.gen(function* () {
      expect(yield* admit({ directory, caller: "custom", target: "general" })).toEqual({})
      // jimmy-only and Atlas-only fields are ignored for other teammates.
      expect(yield* admit({ directory, caller: "custom", target: "general", extra: { effort: "deep", memoryUnit: { kind: "task", id: "t" } } }))
        .toEqual({})
    }),
  ))

test("a native seat starts only what its own profile allows", () =>
  run((directory) =>
    Effect.gen(function* () {
      expect(yield* refusal(admit({ directory, caller: "lucy", target: "general" }))).toBe("Task denied: lucy may not start general")
      // An agent that is not a seat keeps core's own checks only.
      expect(yield* admit({ directory, caller: "custom", target: "general" })).toEqual({})
    }),
  ))

test("each phase without a V2 host refuses the call with its reason, never skipping the check", () =>
  run((directory) =>
    Effect.gen(function* () {
      const cases = [
        // Without the process Session service a background result has no way back.
        [{ background: true, writePaths: [] }, "background-unavailable"],
      ] as const
      for (const [extra, reason] of cases)
        expect(yield* refusal(admit({ directory, caller: "maestro", target: "general", extra }))).toStartWith(`Task denied: ${reason}:`)
      // The research seat is admitted under its dispatch allowance (v2-research.test.ts), never refused.
      expect((yield* admit({ directory, caller: "maestro", target: "jimmy" })).permissions).toBeDefined()
      // An upstream proposal settles only in the foreground.
      expect(yield* refusal(admit({ directory, caller: "maestro", target: "archie", extra: { background: true } })))
        .toStartWith("Task denied: upstream-settlement-unavailable:")
      // `background: false` is the foreground Task every runtime has.
      expect(yield* admit({ directory, caller: "custom", target: "general", extra: { background: false } })).toEqual({})
    }),
  ))

test("authorized and governed Tasks run their reservation checks instead of a blanket refusal", () =>
  run((directory) =>
    Effect.gen(function* () {
      expect(yield* refusal(admit({ directory, caller: "maestro", target: "general", extra: { authorizationID: "evt_authorization" } })))
        .toStartWith("MaestroDispatchRejected: authorization-not-found.")
      const governed = {
        sessionID: "s", projectID: "p", memberID: "maestro", approvalMessageID: "m", planRevisionID: "r",
        revisionHash: "h", validationRecordID: "v", validationHash: "h", contextHash: "h", policyHash: "h", taskHash: "h",
      }
      expect(yield* refusal(admit({ directory, caller: "maestro", target: "general", extra: { governed } })))
        .toBe("Governed Task denied: request-context-mismatch")
    }),
  ))

test("a Session bound to a workflow step neither starts a Task nor resumes as plain work", () =>
  run((directory) =>
    Effect.gen(function* () {
      const parentID = yield* session({ directory, agent: "maestro" })
      yield* event(WorkflowGateV2.eventID(parentID), parentID, workflowBound)
      expect(yield* refusal(admit({ directory, caller: "maestro", target: "general", parentID })))
        .toBe("Tool safety HOLD: WORKFLOW_NESTED_TASK_REFUSED")

      const caller = yield* session({ directory, agent: "maestro" })
      const child = yield* session({ directory, agent: "general", parentID: caller })
      yield* event(WorkflowGateV2.eventID(child), child, workflowBound)
      expect(yield* refusal(admit({ directory, caller: "maestro", target: "general", parentID: caller, extra: { task_id: child } })))
        .toBe("Tool safety HOLD: WORKFLOW_TASK_BINDING_REQUIRED")

      const other = yield* session({ directory, agent: "maestro" })
      yield* event(WorkflowGateV2.eventID(other), other, "maestro.task.bound.1")
      expect(yield* refusal(admit({ directory, caller: "maestro", target: "general", parentID: other })))
        .toBe("Tool safety HOLD: WORKFLOW_TASK_BINDING_MISMATCH")
    }),
  ))

test("an Atlas seat's memoryUnit joins its resume admission to the prompt once, as the earlier runtime renders it", () =>
  run((directory) =>
    Effect.gen(function* () {
      const parentID = yield* session({ directory, agent: "maestro" })
      const call = { directory, caller: "custom", target: "backend", parentID, extra: { memoryUnit: { kind: "task", id: "t" } } }
      const first = yield* admit(call)
      // The fixture worktree has no HEAD, so the store is unavailable and the seat is told to return an `atlas` blocker.
      expect(first.prompt?.text).toStartWith('p\n\nAtlas Memory resume of your task "t": no checkpoint was admitted (store-unavailable:')
      expect(first.prompt?.text).toContain("return a `atlas` blocker naming `store-unavailable`")
      // An exact retry of the call admits the same prompt from the stored record.
      expect(yield* admit(call)).toEqual(first)
      const records = yield* resumeAdmitted
      expect(records).toHaveLength(1)
      expect(records[0]?.resumeRef).toBeUndefined()
      expect(records[0]?.atlasResume).toMatchObject({
        schema: "atlas-resume-admission-v1",
        residency: "admitted",
        key: { memoryOwner: "backend", logicalResumeID: `${parentID}/call_governance_fixture`, kind: "task", id: "t" },
        verdict: { ok: false, refusal: "store-unavailable" },
      })
      expect(first.prompt?.text).toEndWith(records[0]?.atlasResume?.text ?? "missing")
    }),
  ))

test("a resumed child records its resume marker and leaves the prompt alone", () =>
  run((directory) =>
    Effect.gen(function* () {
      const parentID = yield* session({ directory, agent: "maestro" })
      const childID = yield* session({ directory, agent: "general", parentID })
      expect(yield* admit({ directory, caller: "maestro", target: "general", parentID, extra: { task_id: childID } })).toEqual({})
      expect(yield* resumeAdmitted).toEqual([
        { executionSessionID: childID, promptID: expect.any(String), resumeRef: `${parentID}/call_governance_fixture` },
      ])
      // The reader returns the marker only to the child's own parent and only for the prompt it was written for.
      const database = yield* Database.Service
      const [record] = yield* resumeAdmitted
      const at = (parent: string | undefined, promptID = record!.promptID) =>
        ResumeAdmissionV2.readResumeRef(database.db, { childID, promptID, parentID: parent })
      expect(yield* at(parentID)).toBe(`${parentID}/call_governance_fixture`)
      expect(yield* at("ses_foreign")).toBeUndefined()
      expect(yield* at(undefined)).toBeUndefined()
      expect(yield* at(parentID, "msg_other")).toBeUndefined()
      // A fresh child that is not an Atlas seat records nothing.
      yield* admit({ directory, caller: "custom", target: "general", extra: { memoryUnit: { kind: "task", id: "t" } } })
      expect(yield* resumeAdmitted).toHaveLength(1)
    }),
  ))

const areas = Schema.decodeUnknownSync(Config.Document)({
  type: "document",
  info: { agents: { backend: { areas: ["packages/core"] }, custom: { areas: ["apps/*/src"] }, rosie: { areas: ["docs"] } } },
})

test("Maestro's fresh dispatch names a card for a building seat, and never one that shipped or was cut", () =>
  run((directory) =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      yield* board.project({ key: "CRD", name: "Cards", reason: "Start." })
      yield* board.issue({ project: "CRD", title: "Code", reason: "Plan." })
      yield* board.issue({ project: "CRD", title: "Done", reason: "Plan." })
      yield* board.move({ project: "CRD", number: 2, stage: "cut", reason: "Dropped." })
      expect(yield* refusal(admit({ directory, caller: "maestro", target: "backend", extra: { writePaths: [] } })))
        .toStartWith("Task denied: card-required: `backend`")
      expect((yield* admit({ directory, caller: "maestro", target: "backend", extra: { card: "CRD-1", writePaths: [] } })).permissions)
        .toEqual([{ action: WriteRootsV2.PERMISSION, resource: "*", effect: "deny" }])
      expect(yield* refusal(admit({ directory, caller: "maestro", target: "backend", extra: { card: "CRD-2" } })))
        .toBe("Task denied: card CRD-2: CRD-2 is cut; open a new card for new work.")
      // The planner and the research seat take no card.
      expect((yield* admit({ directory, caller: "maestro", target: "jimmy" })).permissions).toBeDefined()
    }),
  ))

test("an unstaffed seat refuses fresh calls from every caller and preserves continuations", () => {
  const seat = { ...Seats.all.billy, staffed: false }
  for (const caller of ["maestro", "custom"]) {
    expect(CallerGateV2.seatFailure(seat, { caller, continuing: false })?.message)
      .toBe("Task denied: seat-unstaffed: `billy` is not staffed yet.")
    expect(CallerGateV2.seatFailure(seat, { caller, continuing: true })).toBeUndefined()
  }
})

test("advisory seats admit read-only work, resume the right child and cannot delegate", () =>
  run((directory) =>
    Effect.gen(function* () {
      for (const target of ["billy", "frankie"]) {
        expect(yield* refusal(admit({ directory, caller: target, target: "general" })))
          .toBe(`Task denied: ${target} may not start general`)
        for (const caller of ["maestro", "custom"]) {
          const parentID = yield* session({ directory, agent: caller })
          const child = yield* session({ directory, agent: target, parentID })
          expect(yield* admit({ directory, caller, target, parentID, extra: { writePaths: ["src"] } })).toEqual({})
          expect(yield* admit({ directory, caller, target, parentID, extra: { task_id: child } })).toEqual({})
          expect(yield* refusal(admit({ directory, caller, target, parentID, extra: { task_id: "tsk_missing" } })))
            .toBe("Task resume denied: unknown-task")
        }
      }
    }),
  ))

test("frontend and documentation dispatches require a card and bind only the requested writes", () =>
  run((directory) =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      yield* board.project({ key: "CRD", name: "Cards", reason: "Start." })
      for (const [target, file, card] of [["patty", "view.tsx", "CRD-1"], ["rosie", "manual.md", "CRD-2"]]) {
        yield* board.issue({ project: "CRD", title: file, reason: "Plan." })
        const input = { directory, caller: "maestro", target }
        expect(yield* refusal(admit(input))).toStartWith(`Task denied: card-required: \`${target}\``)
        expect((yield* admit({ ...input, extra: { card } })).permissions)
          .toEqual([{ action: WriteRootsV2.PERMISSION, resource: "*", effect: "deny" }])
        expect((yield* admit({ ...input, extra: { card, writePaths: [file] } })).permissions).toEqual([
          { action: WriteRootsV2.PERMISSION, resource: "*", effect: "deny" },
          { action: WriteRootsV2.PERMISSION, resource: path.join(directory, file), effect: "allow" },
        ])
        expect(yield* refusal(admit({ ...input, extra: { card, writePaths: ["../outside"] } })))
          .toStartWith("Task denied: write-path")
      }
      expect((yield* board.snapshot("CRD")).issues.map((issue) => issue.seat)).toEqual(["patty", "rosie"])
    }),
  ))

test("a resumed dispatch that names a cut card does not return is cut", () =>
  run((directory) =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      yield* board.project({ key: "CRD", name: "Cards", reason: "Start." })
      yield* board.issue({ project: "CRD", title: "Dropped", reason: "Plan." })
      yield* board.move({ project: "CRD", number: 1, stage: "cut", reason: "Dropped." })
      const parentID = yield* session({ directory, agent: "custom" })
      const child = yield* session({ directory, agent: "general", parentID })
      expect(yield* admit({ directory, caller: "custom", target: "general", parentID, extra: { task_id: child, card: "CRD-1" } })).toEqual({})
      expect((yield* board.snapshot("CRD")).issues[0]).toMatchObject({ stage: "cut", seat: "general", sessionID: child })
    }),
  ))

test("a resumed writer cannot reassign a shipped or cut card to another session or seat", () =>
  run((directory) =>
    Effect.gen(function* () {
      const board = yield* Board.Service
      yield* board.project({ key: "CRD", name: "Cards", reason: "Start." })
      const parentID = yield* session({ directory, agent: "maestro" })
      for (const [target, stage, number] of [["patty", "cut", 1], ["rosie", "shipped", 3]] as const) {
        const child = yield* session({ directory, agent: target, parentID })
        const other = yield* session({ directory, agent: target, parentID })
        const card = `CRD-${number}`
        const resume = (task_id: typeof child, ref = card) =>
          admit({ directory, caller: "maestro", target, parentID, extra: { task_id, card: ref } })
        yield* board.issue({ project: "CRD", title: card, seat: target, session: child, reason: "Assigned." })
        yield* board.move({ project: "CRD", number, stage, reason: "Closed." })
        const mismatch = `CRD-${number + 1}`
        yield* board.issue({ project: "CRD", title: mismatch, seat: "backend", session: child, reason: "Stale seat." })
        yield* board.move({ project: "CRD", number: number + 1, stage, reason: "Closed." })
        const activity = yield* board.activity("CRD")
        yield* resume(child)
        expect(yield* refusal(resume(other))).toStartWith(`Task denied: card ${card}: ${card} is ${stage}`)
        expect(yield* refusal(resume(child, mismatch))).toStartWith(`Task denied: card ${mismatch}: ${mismatch} is ${stage}`)
        expect(yield* board.activity("CRD")).toEqual(activity)
        expect((yield* board.snapshot("CRD")).issues.find((issue) => issue.number === number))
          .toMatchObject({ stage, seat: target, sessionID: child })
      }
    }),
  ))

test("the task roster lists every non-direct seat by id and routing, and no default display name", () => {
  const listed = MaestroGovernanceV2.roster
  const seats = Object.values(Seats.all).filter((seat) => !seat.direct)
  const lines = listed.split("\n")
  expect(lines).toHaveLength(seats.length)
  for (const seat of seats) {
    const line = lines.find((item) => item.startsWith(`- \`${seat.id}\`: `))
    expect(line).toContain(`- \`${seat.id}\`: ${seat.routing}`)
    expect(line?.includes("Not staffed.")).toBe(!Seats.staffed(seat))
  }
  expect(listed).not.toContain("`live`")
  for (const member of roster) expect(listed).not.toContain(member.displayName)
})

test("Maestro binds an agent outside the seats that can write to the write paths it states", () =>
  run((directory) =>
    Effect.gen(function* () {
      const agents = yield* AgentV2.Service
      yield* agents.transform((draft) => {
        draft.update(AgentV2.ID.make("explore"), (agent) => {
          agent.permissions = [
            { action: "*", resource: "*", effect: "deny" },
            { action: "bash", resource: "*", effect: "allow" },
          ]
        })
        draft.update(AgentV2.ID.make("reviewer"), (agent) => {
          agent.permissions = [
            { action: "*", resource: "*", effect: "deny" },
            { action: "read", resource: "*", effect: "allow" },
          ]
        })
      })
      expect(yield* refusal(admit({ directory, caller: "maestro", target: "general" })))
        .toStartWith("Task denied: write-paths-required: `general` can write;")
      expect(yield* admit({ directory, caller: "maestro", target: "general", extra: { writePaths: ["notes.md"] } })).toEqual({
        permissions: [
          { action: WriteRootsV2.PERMISSION, resource: "*", effect: "deny" },
          { action: WriteRootsV2.PERMISSION, resource: path.join(directory, "notes.md"), effect: "allow" },
        ],
      })
      // A read-only shell and an agent that cannot write need no paths.
      expect(yield* admit({ directory, caller: "maestro", target: "explore" })).toEqual({})
      expect(yield* admit({ directory, caller: "maestro", target: "reviewer" })).toEqual({})
    }),
  ))

test("Maestro's write paths stay out of another staffed teammate's areas", () =>
  run(
    (directory) =>
      Effect.gen(function* () {
        const denied = (target: string, writePaths: string[]) =>
          refusal(admit({ directory, caller: "maestro", target, extra: { writePaths } }))
        expect(yield* denied("general", ["./packages/core/src/a.ts"]))
          .toBe("Task denied: area-owned: `packages/core/src/a.ts` is in `backend`'s areas (`packages/core`); dispatch `backend` for it.")
        expect(yield* denied("general", ["packages"])).toStartWith("Task denied: area-owned: `packages` is in `backend`'s areas")
        expect(yield* denied("general", ["apps/cli/src/main.ts"])).toStartWith("Task denied: area-owned: `apps/cli/src/main.ts` is in `custom`'s areas (`apps/*/src`)")
        expect(yield* denied("general", ["apps/"])).toStartWith("Task denied: area-owned: `apps` is in `custom`'s areas")
        expect(yield* denied("general", ["docs/guide.md"])).toStartWith("Task denied: area-owned: `docs/guide.md` is in `rosie`'s areas")
        // Paths beside an area and the target's own areas are free.
        for (const writePaths of [["apps/cli/test"], ["packages/corex"]])
          expect((yield* admit({ directory, caller: "maestro", target: "general", extra: { writePaths } })).permissions).toBeDefined()
        expect((yield* admit({ directory, caller: "maestro", target: "custom", extra: { writePaths: ["apps/cli/src"] } })).permissions)
          .toBeDefined()
      }),
    [areas],
  ))

test("Maestro rechecks ownership when rebinding a resumed specialist's write paths without requiring a new card", () =>
  run(
    (directory) =>
      Effect.gen(function* () {
        const parentID = yield* session({ directory, agent: "maestro" })
        for (const [target, file] of [["patty", "views/page.tsx"], ["rosie", "docs/guide.md"]]) {
          const child = yield* session({
            directory, agent: target, parentID,
            permission: [
              { permission: WriteRootsV2.PERMISSION, pattern: "*", action: "deny" },
              { permission: WriteRootsV2.PERMISSION, pattern: path.join(directory, "old"), action: "allow" },
            ],
          })
          const resume = (writePaths?: string[]) =>
            admit({ directory, caller: "maestro", target, parentID, extra: { task_id: child, ...(writePaths ? { writePaths } : {}) } })
          expect(yield* refusal(resume([file, "./packages/core/a.ts"])))
            .toStartWith("Task denied: area-owned: `packages/core/a.ts` is in `backend`'s areas")
          expect(yield* refusal(resume(["apps/site/src/view.tsx"])))
            .toStartWith("Task denied: area-owned: `apps/site/src/view.tsx` is in `custom`'s areas")
          expect(WriteRootsV2.read((yield* resume([file])).permissions)).toEqual([path.join(directory, file)])
          expect(WriteRootsV2.read((yield* resume()).permissions)).toEqual([])
        }
      }),
    [areas],
  ))
