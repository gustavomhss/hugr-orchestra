export * as MaestroGovernanceV2 from "./governance"

import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { ToolFailure } from "@orchestra/llm"
import { and, eq, sql } from "drizzle-orm"
import { Effect, Layer, Option, Schema } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { Board } from "@orchestra/core/board/board"
import {BoardNative} from "@orchestra/core/board/native"
import {BoardPlanningSession} from "@orchestra/core/board/planning-session"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { makeLocationNode } from "@orchestra/core/effect/app-node"
import { EventV2 } from "@orchestra/core/event"
import { FSUtil } from "@orchestra/core/fs-util"
import { GitCli } from "@orchestra/core/git-cli"
import { Location } from "@orchestra/core/location"
import { ResearchAllowance } from "@orchestra/core/research/allowance"
import { ResearchRecords } from "@orchestra/core/research/records"
import { SessionInput, SessionMessage, SessionSchema, SessionStore } from "@orchestra/core/session"
import { SkillV2 } from "@orchestra/core/skill"
import { BashTool } from "@orchestra/core/tool/bash"
import { TaskTool } from "@orchestra/core/tool/task"
import { TaskGovernance } from "@orchestra/core/tool/task-governance"
import { ToolSafety } from "@orchestra/core/tool-safety"
import { ToolSafetySandbox } from "@orchestra/core/tool-safety-sandbox"
import { Wildcard } from "@orchestra/core/util/wildcard"
import { MaestroEvent } from "@orchestra/schema/maestro-event"
import { Seats } from "../seats"
import { SessionAuthority } from "../session-authority"
import { UpstreamResult } from "../upstream-result"
import { GovernanceBackgroundV2 } from "./governance/background"
import { CallerGateV2 } from "./governance/caller"
import { DiscoveryResultV2 } from "./governance/discovery-result"
import { GovernanceDispatchV2 } from "./governance/dispatch"
import { GovernanceInputV2 } from "./governance/input"
import { LogicalTaskV2 } from "./governance/logical-task"
import { GovernanceRecordsV2 } from "./governance/records"
import { ReviewResultV2 } from "./governance/review-result"
import { GovernanceReservationV2 } from "./governance/reservation"
import { ResearchDispatchV2 } from "./governance/research"
import { UnsupportedV2 } from "./governance/unsupported"
import { WorkResultV2 } from "./governance/work-result"
import { WorkflowGateV2 } from "./governance/workflow"
import { BoardWorkflowMandate } from "@orchestra/core/board/workflow-mandate"
import { WorkflowAdmissionV2 } from "./governance/workflow-admission"
import { WriteRootsV2 } from "./governance/write-roots"
import { MaestroAtlasSourceV2 } from "./atlas-source"
import { ResumeAdmissionV2 } from "./governance/resume-admission"
import { MaestroSeats } from "./seats-service"
import { MaestroTeamV2 } from "./team-source"
import { MaestroWorkflowHostV2 } from "./workflow/host"

const decode = Schema.decodeUnknownOption(GovernanceInputV2.Input)
const decodeReserved = Schema.decodeUnknownSync(MaestroEvent.Dispatch.ReservedV2.data)

// One line per native seat (id and routing) for callers who do not get Maestro's team list. A direct seat is never listed.
export const roster = Object.values(Seats.all)
  .flatMap((seat) =>
    seat.direct || !seat.routing
      ? []
      : [`- \`${seat.id}\`: ${seat.routing}${Seats.staffed(seat) ? "" : " Not staffed."}`],
  )
  .join("\n")

/**
 * Maestro's Task governance on V2, in the earlier runtime's phase order: the caller seat's native profile, the phases whose host is not
 * on V2 yet (refused, never skipped), the workflow holds, logical-task resume, the authorized and governed
 * reservations with their write-once child, then a write-roots seat's bound scope over the parent's inherited rules as
 * the child's rules. Each reserved
 * child is revalidated (dispatch) or consumes its approval (governed) once, before its first provider turn. A plain
 * Task otherwise delegates exactly as core's `allowAll`.
 */
export const make = Effect.gen(function* () {
  const seats = yield* MaestroSeats.Service
  const store = yield* SessionStore.Service
  const database = yield* Database.Service
  const location = yield* Location.Service
  const fs = yield* FSUtil.Service
  const events = yield* EventV2.Service
  const git = yield* GitCli.Service
  const config = yield* Config.Service
  const skills = yield* SkillV2.Service
  const allowances = yield* ResearchAllowance.Service
  const records = yield* ResearchRecords.Service
  const board = yield* Board.Service
  const sessions = yield* GovernanceBackgroundV2.Sessions
  const host = yield* MaestroWorkflowHostV2.Capture
  const background = yield* GovernanceBackgroundV2.make(events)
  // The roster loads lazily (see `seats.ts`); where it cannot load no agent is a seat, so no profile is read.
  const rosterModule = yield* Effect.tryPromise(() => import("../roster")).pipe(Effect.option)
  const profiles = rosterModule._tag === "Some" ? rosterModule.value.nativeProfiles : {}
  const canonical = (id: string): string => (rosterModule._tag === "Some" ? rosterModule.value.canonicalMemberId(id) : id)
  const services = { db: database.db, store, events, canonical, allowances, location, atlas: { config, git, fs, skills } }
  const seatOf = (id: string) => (seats.has(canonical(id)) ? Seats.all[canonical(id)] : undefined)

  return TaskGovernance.Service.of({
    input: GovernanceInputV2.fields,
    roster,
    frontier: (query) => Effect.gen(function* () {
      const { MaestroFrontierFacts } = yield* Effect.tryPromise(() => import("./governance/frontier"))
      return yield* MaestroFrontierFacts.make({ db: database.db, location })(query)
    }).pipe(Effect.catch(() => Effect.succeed([]))),
    admit: (admission) =>
      Effect.gen(function* () {
        const decoded = decode(admission.input)
        if (decoded._tag === "None") return yield* new ToolFailure({ message: "Task denied: governance-input-invalid" })
        const input = decoded.value
        const parent = admission.parent
        const caller = admission.context.agent
        const target = admission.target.id
        const memberID = canonical(target)
        const seat = seatOf(target)
        yield* CallerGateV2.check(seats, profiles, caller, target)
        yield* WorkflowGateV2.check(database, { parentID: parent.id, taskID: input.task_id, workflow: !!input.workflow })
        const workflow = input.workflow
          ? yield* WorkflowAdmissionV2.before({ ...services, database }, { task: input, workflow: input.workflow, parent })
          : undefined
        const reserved = input.authorizationID !== undefined || input.governed !== undefined
        const resumed = yield* LogicalTaskV2.resolveResume(services, {
          taskID: input.task_id,
          strict: reserved || !!seat?.strictResume,
          parentSessionID: parent.id,
          projectID: parent.projectID,
          memberID,
        })
        const continuing = !!(reserved || workflow || resumed)
        const failure = seat && CallerGateV2.seatFailure(seat, { caller, continuing, card: input.card })
        if (failure) return yield* failure
        // Every child starts from the rules core's TaskTool inherits from the parent (the earlier runtime's childPermissions); a resumed
        // child keeps its own recorded rules. A reserved child is created by its reservation, so its rules are the
        // snapshot, which therefore must already hold the inherited rules.
        const base = !reserved && resumed
          ? yield* store.permissions(resumed.id)
          : TaskTool.inheritedPermissions(yield* store.permissions(parent.id), TaskTool.primaryTools(yield* config.entries()))
        // An ordinary resumed writer adopts the new dispatch's roots, so check current area ownership again.
        // Reserved and workflow calls have their own approval checks.
        const manual = caller === AgentV2.defaultID && !reserved && !workflow
        const bound = manual && !resumed && !seat && writes(admission.target)
        if (bound && input.writePaths === undefined)
          return yield* new ToolFailure({
            message: `Task denied: write-paths-required: \`${target}\` can write; pass \`writePaths\` with the files or directories it may change, or \`[]\` for read-only work.`,
          })
        const owned = manual && (!resumed || seat?.writeRoots)
          ? ownedArea(target, input.writePaths ?? [], MaestroTeamV2.areas(yield* config.entries()))
          : undefined
        if (owned)
          return yield* new ToolFailure({
            message: `Task denied: area-owned: \`${owned.file}\` is in \`${owned.owner}\`'s areas (\`${owned.area}\`); dispatch \`${owned.owner}\` for it.`,
          })
        const scoped = seat?.writeRoots || bound ? yield* WriteRootsV2.bind(fs, admission.location ?? location, input.writePaths, base) : base
        // The research seat runs under the allowance this call binds (the earlier runtime's ResearchExecution.enter); the child reads it
        // back on every provider turn and tool call, since fiber context does not reach the Session executor.
        const permissions = seat?.research
          ? ResearchDispatchV2.bind(scoped, {
              callID: admission.context.toolCallID,
              effort: input.effort,
              allowedDomains: input.allowedDomains,
            })
          : scoped
        const snapshot = permissions.map((rule) => ({ permission: rule.action, pattern: rule.resource, action: rule.effect }))

        const authorized = input.authorizationID === undefined
          ? undefined
          : yield* authorize(input.authorizationID)
        const governed = input.governed === undefined
          ? undefined
          : yield* GovernanceReservationV2.reserve(services, {
              governed: input.governed,
              subagentType: input.subagent_type,
              prompt: input.prompt,
              model: input.model,
              taskID: resumed?.id ?? authorized?.childSessionID,
              sessionID: parent.id,
              projectID: parent.projectID,
              caller,
              callID: admission.context.toolCallID,
              target,
              permission: snapshot,
              workflow: workflow && { workflowBinding: workflow.revision.workflowBinding, writePaths: input.writePaths ?? [] },
            })
        const reservedID = governed?.childSessionID ?? authorized?.childSessionID
        const reservedChild = reservedID ? SessionSchema.ID.make(reservedID) : undefined
        // An authorized workflow child that already holds its binding resumes its step (the earlier runtime's continuation).
        const continuation = workflow && reservedChild
          ? (yield* WorkflowAdmissionV2.bound(database.db, reservedChild)) !== undefined
          : false
        if (reservedChild) yield* requireReservedChild(reservedChild, snapshot, authorized !== undefined && !continuation)
        if (workflow && reservedChild)
          yield* WorkflowAdmissionV2.admit(services, {
            ...workflow,
            host,
            parentID: parent.id,
            childID: reservedChild,
            governed: governed !== undefined,
            authorizationID: input.authorizationID,
            call: admission.context,
            continuation,
          })
        // Core resumes a `task_id` that is already the child's Session ID; only a resolved logical task names it here.
        const childID = reservedChild ?? (resumed && resumed.id !== input.task_id ? resumed.id : undefined)
        const skillsText = input.authorizationID === undefined
          ? []
          : yield* GovernanceDispatchV2.groundedSkills(services, input.authorizationID)
        // The child core's Task prompts: the governance's, the resumed one, or core's own for this call.
        const child = childID ?? resumed?.id ?? TaskTool.taskChildID(admission.context)
        if (input.card) yield* claim(input.card, child, memberID, continuing)
        const atlasOwner = input.memoryUnit ? MaestroAtlasSourceV2.owner(memberID, seats) : undefined
        const added = yield* ResumeAdmissionV2.admit(
          { db: database.db, events, git, location },
          {
            childID: child,
            promptID: TaskTool.taskPromptID(admission.context, child),
            parentID: parent.id,
            callID: admission.context.toolCallID,
            assistantMessageID: admission.context.assistantMessageID,
            resumed: resumed !== undefined,
            member: atlasOwner,
            unit: input.memoryUnit,
            history: atlasOwner
              ? (yield* store
                  .entries(child)
                  .pipe(Effect.mapError((error) => new ToolFailure({ message: error.message, error })))).map(
                  (entry) => entry.message,
                )
              : [],
          },
        )
        const text = [input.prompt, ...skillsText, ...(added?.atlasResume ? [added.atlasResume.text] : [])]

        if (input.background === true) {
          if (seat?.workResult === UpstreamResult.SCHEMA)
            return yield* UnsupportedV2.refuse(
              "upstream-settlement-unavailable",
              "an upstream proposal in the background needs the upstream settlement",
            )
          if (Option.isNone(sessions))
            return yield* UnsupportedV2.refuse(
              "background-unavailable",
              "a background Task's result has no way back to this Session",
            )
          yield* background.register(
            GovernanceBackgroundV2.watch({
              parentID: parent.id,
              childID: child,
              description: input.description,
              context: admission.context,
            }),
            sessions.value,
          )
        }
        return {
          ...(childID ? { childID } : {}),
          ...(seat?.writeRoots || seat?.research || bound || reserved ? { permissions } : {}),
          ...(text.length > 1 ? { prompt: { text: text.join("\n\n") } } : {}),
          ...(input.background === true ? { background: true } : {}),
        }

        // The card follows the dispatch, so Maestro's board never waits on Maestro remembering to write it.
        function claim(card: string, session: string, seat: string, continuation: boolean) {
          const at = card.indexOf("-")
          const project = card.slice(0, at)
          const number = Number(card.slice(at + 1))
          return Effect.gen(function* () {
            const issue = (yield* board.snapshot(project)).issues.find((item) => item.number === number)
            if (!issue) return yield* new ToolFailure({ message: `${card} is not on the board.` })
            // A continuation can link a legacy unassigned card, but never reassign a closed card.
            const changed = issue.seat !== seat || issue.sessionID !== session
            const assigned = issue.seat !== null || issue.sessionID !== null
            if ((issue.stage === "shipped" || issue.stage === "cut") && (!continuation || (assigned && changed)))
              return yield* new ToolFailure({ message: `${card} is ${issue.stage}; open a new card for new work.` })
            if (changed)
              yield* board.issue({ project, number, seat, session, reason: `Dispatched to ${seat}.` })
            if (issue.stage === "backlog" || issue.stage === "ready")
              yield* board.move({ project, number, stage: "building", reason: `Dispatched to ${seat}.` })
          }).pipe(Effect.mapError((error) => new ToolFailure({ message: `Task denied: card ${card}: ${error.message}` })))
        }

        function authorize(authorizationID: string) {
          return Effect.gen(function* () {
            if (caller !== AgentV2.defaultID)
              return yield* new ToolFailure({ message: "Authorized Task requires Maestro" })
            const why = GovernanceDispatchV2.mismatch(
              yield* GovernanceRecordsV2.readAuthorization(database.db, authorizationID, canonical),
              {
                sessionID: parent.id,
                memberID,
                subagentType: input.subagent_type,
                prompt: input.prompt,
                model: input.model,
              },
            )
            if (why) return yield* new ToolFailure({ message: why })
            const reservation = yield* GovernanceDispatchV2.reserve(services, {
              sessionID: parent.id,
              authorizationID,
              permission: snapshot,
            })
            if (resumed && resumed.id !== reservation.childSessionID)
              return yield* new ToolFailure({ message: "Task denied: reservation-child-mismatch" })
            return reservation
          })
        }

        function requireReservedChild(id: SessionSchema.ID, rules: typeof snapshot, dispatch: boolean) {
          return Effect.gen(function* () {
            const existing = yield* store.get(id)
            if (!existing) return
            if (existing.parentID !== parent.id || canonical(existing.agent ?? AgentV2.defaultID) !== memberID)
              return yield* new ToolFailure({ message: "Task denied: reservation-child-mismatch" })
            const recorded = (yield* store.permissions(existing.id)).map((rule) => ({
              permission: rule.action,
              pattern: rule.resource,
              action: rule.effect,
            }))
            if (!isDeepStrictEqual(recorded, rules))
              return yield* new ToolFailure({ message: "Task denied: reservation-child-permission-mismatch" })
            // An authorization dispatches once: only the call that reserved its child (or its exact retry) prompts it.
            if (dispatch && !(yield* SessionInput.find(database.db, TaskTool.taskPromptID(admission.context, existing.id))))
              return yield* UnsupportedV2.refuse(
                "authorized-replay-unavailable",
                "a reserved dispatch child is prompted only by the Task call that reserved it",
              )
          })
        }
      }),
    beforeTurn: (session) =>
      Effect.gen(function* () {
        if(BoardNative.isWPIntegrationSession(session.id)){const permit=yield* BoardPlanningSession.checkRun(database.db,session.id).pipe(Effect.mapError(e=>new ToolFailure({message:e.message})));if(permit?.kind!=="general")return yield* new ToolFailure({message:"WP General integration authority missing"});return}
        if(yield* BoardWorkflowMandate.isTaskReserved(database.db,session.id)){yield* WorkflowAdmissionV2.taskTurn(services,session);return}
        if (Option.isSome(sessions)) yield* background.start(sessions.value, session.id)
        if (!session.parentID) return
        // Only a child's first provider turn is gated; every later turn already ran under the same checks.
        // A refused turn leaves its input pending, so a promoted input means an earlier turn already passed this gate.
        if ((yield* SessionInput.promotedAfter(database.db, session.id, -1)).length === 0) yield* firstTurn(session)
        yield* WorkflowAdmissionV2.turn(services, session)
        // Every provider turn of a research child is charged to its dispatch allowance.
        yield* ResearchDispatchV2.turn(services, session)
      }),
    settle: input => settleReply({child:input.child,reply:input.reply,promptID:TaskTool.taskPromptID(input.context,input.child.id)}),
    settleRecorded: (input) => Effect.gen(function*(){
      const child=yield* store.get(input.executionSessionID)
      if(!child || !child.parentID || !child.agent || !child.model || !seatOf(child.agent) || child.time.archived!==undefined || !SessionStore.matchesLocation(child,location)) return yield* new ToolFailure({message:"Board-native seat binding changed"})
      const authority=yield* SessionAuthority.make(store.get)(child.id,child.projectID).pipe(Effect.mapError(error=>new ToolFailure({message:`Board-native authority denied: ${error.reason}`})))
      const root=yield* store.get(authority.rootID)
      if(authority.rootID!==input.authoritySessionID||!root||root.agent!==AgentV2.defaultID||root.time.archived!==undefined) return yield* new ToolFailure({message:"Board-native authority mismatch"})
      const admission=yield* SessionInput.find(database.db,input.promptID)
      if(!admission||admission.sessionID!==child.id||admission.delivery!=="queue"||admission.promotedSeq===undefined) return yield* new ToolFailure({message:"Board-native input not promoted"})
      const history=yield* store.entries(child.id).pipe(Effect.mapError(error=>new ToolFailure({message:error.message,error})))
      const reply=TaskTool.completedReply(history.map(entry=>entry.message),input.promptID)
      if(!reply||reply.id!==input.replyID||reply.agent!==child.agent||!isDeepStrictEqual(reply.model,child.model)) return yield* new ToolFailure({message:"Board-native reply not exact"})
      return yield* settleReply({child,reply,promptID:input.promptID})
    }),
  })

  function settleReply(input:{child:SessionSchema.Info;reply:SessionMessage.Assistant;promptID:SessionMessage.ID}) {
    return Effect.gen(function*(){
    const settled: TaskGovernance.Settlement = { text: input.reply.content.flatMap(part => part.type === "text" ? [part.text] : []).join("\n") }
    const seat = seatOf(input.child.agent ?? AgentV2.defaultID)
    const schema = seat?.workResult
    if (!seat || !schema) return settled
    if (schema === UpstreamResult.SCHEMA) {
      const card = UpstreamResult.parse(settled.text)
      return card ? { ...settled, structured: { upstreamResult: card } } : settled
    }
    // The earlier runtime's SeatWork.track: the seat's work result rides with the Task result, host facts included.
    const authority = yield* SessionAuthority.make(store.get)(input.child.id, input.child.projectID).pipe(
      Effect.mapError((error) => new ToolFailure({ message: `Task binding denied: ${error.reason}` })),
    )
    const binding = yield* LogicalTaskV2.read(services, input.child.id)
    const loader = yield* ToolSafety.RuntimeProfileLoader
    const project = loader
      ? yield* loader().pipe(Effect.mapError((error) => new ToolFailure({ message: error.message, error })))
      : yield* ToolSafety.RuntimeProfile
    const history = yield* store
      .entries(input.child.id)
      .pipe(Effect.mapError((error) => new ToolFailure({ message: error.message, error })))
    const roots = WorkResultV2.effective(WriteRootsV2.read(yield* store.permissions(input.child.id)), project, {
      // A child Task placed in another worktree works at that worktree's root.
      directory: input.child.location.directory,
      worktree: input.child.location.directory !== location.directory
        ? input.child.location.directory
        : location.vcs?.type === "git" ? location.project.directory : location.directory,
    })
    // The earlier runtime reports the shell fact beside the roots: the worst one the child's commands met, else this host's status.
    const shell = roots
      ? (ToolSafety.shellFact(input.child.id) ?? (yield* ToolSafetySandbox.status().pipe(Effect.provideService(FSUtil.Service, fs))))
      : undefined
    const workResult = WorkResultV2.assemble({
      seat: { ...seat, workResult: schema },
      reply: input.reply,
      history: history.map((entry) => entry.message),
      executionSessionID: input.child.id,
      authoritySessionID: authority.rootID,
      taskId: binding?.taskId,
      writeRoots: roots,
      shell,
      resumeRef: yield* ResumeAdmissionV2.readResumeRef(database.db, {
        childID: input.child.id,
        promptID: input.promptID,
        parentID: input.child.parentID,
      }),
    })
    if (schema === ReviewResultV2.SCHEMA) {
      const review = ReviewResultV2.assemble(workResult, settled.text)
      return { ...settled, blocked: review.terminal.reason === "blocked", structured: { [WorkResultV2.KEY]: review } }
    }
    const blocked = workResult.terminal.reason === "blocked"
    if (schema !== "discovery-work-result-v1") return { ...settled, blocked, structured: { [WorkResultV2.KEY]: workResult } }
    // The research seat's result comes from the dispatch's closed inquiry card, never from the worker's text.
    const discovery = yield* DiscoveryResultV2.assemble({ records, database }, workResult, input.child)
    return { ...settled, blocked, text: DiscoveryResultV2.report(settled.text, discovery), structured: { [WorkResultV2.KEY]: discovery } }
    })
  }

  // A child's first provider turn: its reservation is revalidated or consumed, and a strict-resume seat binds its task.
  function firstTurn(session: SessionSchema.Info) {
    return Effect.gen(function* () {
      const dispatch = session.id.startsWith(GovernanceDispatchV2.CHILD_PREFIX)
      const governed = session.id.startsWith(GovernanceReservationV2.CHILD_PREFIX)
      if (dispatch) {
        const bound=yield* WorkflowAdmissionV2.bound(database.db,session.id)
        if(bound&&"origin" in bound)return
        yield* revalidateDispatch(session.id)
      }
      if (governed) yield* GovernanceReservationV2.consume(services, session.id)
      const member = canonical(session.agent ?? AgentV2.defaultID)
      if (!seatOf(member)?.strictResume && !(yield* WorkflowGateV2.bound(database, session.id))) return
      const authority = yield* SessionAuthority.make(store.get)(session.id, session.projectID).pipe(
        Effect.mapError((error) => new ToolFailure({ message: `Task binding denied: ${error.reason}` })),
      )
      yield* LogicalTaskV2.ensure(services, {
        executionSessionID: session.id,
        authoritySessionID: authority.rootID,
        projectID: session.projectID,
        memberID: member,
        ...LogicalTaskV2.origin(dispatch || governed ? session.id : undefined, governed),
      })
    })
  }

  // Before the dispatch child's first provider call its reservation must still replay with the child's own rules, and
  // the recorded context must still describe the tree (the earlier runtime's beforeModel revalidation).
  function revalidateDispatch(childSessionID: string) {
    return Effect.gen(function* () {
      const row = yield* database.db
        .select({ data: EventV2.EventTable.data })
        .from(EventV2.EventTable)
        .where(
          and(
            eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Dispatch.ReservedV2.type, 2)),
            sql`json_extract(${EventV2.EventTable.data}, '$.childSessionID') = ${childSessionID}`,
          ),
        )
        .get()
        .pipe(Effect.orDie)
      if (!row) return yield* GovernanceDispatchV2.rejected("authorization-not-found")
      const reservation = decodeReserved(row.data)
      yield* GovernanceDispatchV2.reserve(services, {
        sessionID: reservation.sessionID,
        authorizationID: reservation.authorizationID,
        permission: (yield* store.permissions(SessionSchema.ID.make(reservation.childSessionID))).map((rule) => ({
          permission: rule.action,
          pattern: rule.resource,
          action: rule.effect,
        })),
        requireCurrent: true,
      })
    })
  }
})

// Whether an agent outside the seats can change files: it holds `edit`, or a shell that is not read-only, unless a
// blanket deny closes that action and no later rule reopens it.
function writes(agent: AgentV2.Info) {
  return ["edit", ...(BashTool.READ_ONLY_SHELL.has(agent.id) ? [] : ["bash"])].some((action) => {
    const matching = agent.permissions.filter((rule) => Wildcard.match(action, rule.action))
    const blanket = matching.findLastIndex((rule) => rule.resource === "*" && rule.effect === "deny")
    return blanket === -1 || matching.slice(blanket + 1).some((rule) => rule.effect !== "deny")
  })
}

// The first write path inside another staffed teammate's `agents.<id>.areas`: that work belongs to that teammate.
function ownedArea(target: string, writePaths: readonly string[], areas: ReadonlyMap<string, readonly string[]>) {
  const owned = [...areas].filter(([id]) => {
    const seat = Seats.find(id)
    return id !== target && (!seat || Seats.staffed(seat))
  })
  return writePaths.map(normalized).flatMap((file) =>
    owned.flatMap(([owner, list]) =>
      list.map(normalized).filter((area) => overlaps(area, file)).map((area) => ({ file, owner, area })),
    ),
  )[0]
}

function normalized(file: string) {
  return path.posix.normalize(file.replaceAll("\\", "/")).replace(/^\.\//, "").replace(/\/+$/, "") || "."
}

// A glob area overlaps a path that lies inside one of its matches, or a path that holds the glob's base directory.
function overlaps(area: string, file: string) {
  const wild = area.search(/[*?[{]/)
  if (wild === -1) return FSUtil.overlaps(area, file)
  const glob = new Bun.Glob(area)
  const parts = file.split("/")
  return (
    FSUtil.contains(file, area.slice(0, wild).replace(/[^/]*$/, "") || ".") ||
    parts.some((_, index) => glob.match(parts.slice(0, index + 1).join("/")))
  )
}

export const node = makeLocationNode({
  service: TaskGovernance.Service,
  layer: Layer.effect(TaskGovernance.Service, make),
  deps: [
    MaestroSeats.node,
    SessionStore.node,
    Database.node,
    Location.node,
    FSUtil.node,
    EventV2.node,
    GitCli.node,
    Config.node,
    SkillV2.node,
    ResearchAllowance.node,
    ResearchRecords.node,
    Board.node,
    GovernanceBackgroundV2.sessionsNode,
    MaestroWorkflowHostV2.captureNode,
  ],
})

/** Task governance and the write-roots ToolSafety, after the Arsenal's replacements (a later replacement wins). */
export const replacements = [
  [TaskGovernance.node, node],
  [ToolSafety.node, WriteRootsV2.safetyNode],
] as const
