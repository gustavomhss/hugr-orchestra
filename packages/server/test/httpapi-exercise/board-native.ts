import { Effect } from "effect"
import { array, check, object, stable } from "./assertions"
import { http, route } from "./dsl"
import type { Scenario, ScenarioContext } from "./types"

const PROJECT = "/api/board/native/project/{coreProjectID}"
const ISSUE = PROJECT + "/issue/{issueID}"
const scopeFlag = "ORCHESTRA_EXPERIMENTAL_NATIVE_BOARD_SCOPE"
const scopeInitiallyEnabled = process.env[scopeFlag] === "1"
const missing = "httpapi-board-missing"
const taskID = "btk_" + "a".repeat(64)
const commandID = "00000000-0000-4000-8000-000000000001"
const scopeCommandID = "00000000-0000-4000-8000-000000000002"

type ProjectSeed = { coreProjectID: string; projectID: string }
type CardSeed = ProjectSeed & { issueID: string }

const projectPath = (s: ProjectSeed) => route(PROJECT, { coreProjectID: s.coreProjectID })
const issuePath = (s: CardSeed, suffix: string) => route(ISSUE + suffix, { coreProjectID: s.coreProjectID, issueID: s.issueID })
const capturePayload = (s: ProjectSeed) => ({
  projectID: s.projectID, commandID, title: "Owner native intention", body: "Exercise full intention.", epic: null,
})

function seedProject(ctx: ScenarioContext) {
  return ctx.project().pipe(Effect.flatMap((p) => ctx.seedBoard(p.id)))
}

function checkCaptured(body: unknown, s: ProjectSeed) {
  object(body)
  check(typeof body.activity === "string", "capture needs durable activity")
  object(body.issue)
  const wanted = capturePayload(s)
  check(typeof body.issue.id === "string", "capture needs canonical issue id")
  check(body.issue.title === wanted.title && body.issue.body === wanted.body &&
    body.issue.stage === "backlog" && body.issue.sessionID === null, "capture must remain owner proposal only")
  return { issueID: body.issue.id, activity: body.activity }
}

function seedCard(ctx: ScenarioContext) {
  return Effect.gen(function* () {
    const project = yield* seedProject(ctx)
    const response = yield* ctx.observe("POST", projectPath(project) + "/intent", capturePayload(project))
    check(response.status === 200, "fixture must create actual owner intention: " + response.text)
    const receipt = checkCaptured(response.body, project)
    return { ...project, issueID: receipt.issueID }
  })
}

function refused(body: unknown, message: string) {
  object(body)
  check(body._tag === "BoardRefusedError" && body.message === message,
    "expected exact BoardRefusedError " + message + "; got " + JSON.stringify(body))
}

function notFound(body: unknown, message: string) {
  object(body)
  check(body._tag === "BoardNotFoundError" && body.message === message, "expected exact BoardNotFoundError")
}

function emptyJournal(body: unknown, s: CardSeed) {
  object(body)
  check(body.coreProjectID === s.coreProjectID && body.projectID === s.projectID &&
    body.issueID === s.issueID && body.through === null && body.next === null, "journal scope/cursor mismatch")
  array(body.entries)
  check(body.entries.length === 0, "entry must not have invented native activity")
}

function checkBound(body: unknown, s: CardSeed) {
  object(body)
  check(body.kind === "bound" && body.coreProjectID === s.coreProjectID, "selected Board mismatch")
  object(body.project)
  check(body.project.id === s.projectID && body.project.key === "NAT", "selected Board identity mismatch")
  array(body.cards)
  check(body.cards.length === 1, "selected Board must contain exactly captured canonical WP")
  const card = body.cards[0]
  object(card)
  object(card.issue)
  check(card.issue.id === s.issueID && card.kind === "entry" && card.native === null,
    "selected WP must be entry, not execution")
}

function withScope<A>(enabled: boolean, run: Effect.Effect<A>) {
  return Effect.acquireUseRelease(
    Effect.sync(() => {
      const previous = process.env[scopeFlag]
      if (enabled) process.env[scopeFlag] = "1"
      else delete process.env[scopeFlag]
      return previous
    }),
    () => run,
    (previous) => Effect.sync(() => {
      if (previous === undefined) delete process.env[scopeFlag]
      else process.env[scopeFlag] = previous
    }),
  )
}

function checkScope(body: unknown, s: CardSeed, enabled: boolean) {
  object(body)
  check(body.coreProjectID === s.coreProjectID && body.through === null && body.reason === null,
    "scope read must be scoped and unmodified")
  array(body.authorities)
  array(body.candidates)
  check(body.authorities.length === 0, "no Maestro authority was created")
  if (!enabled) {
    check(body.availability === "disabled" && body.projectID === null && body.candidates.length === 0,
      "off switch must not expose scope options")
    return
  }
  check(body.availability === "available" && body.projectID === s.projectID && body.candidates.length === 1,
    "live scope should expose captured eligible issue")
  const candidate = body.candidates[0]
  object(candidate)
  check(candidate.issueID === s.issueID && candidate.claimable === true &&
    candidate.claimCampaignID === null && candidate.reason === null, "capture eligibility mismatch")
}

const scopePayload = (s: CardSeed) => ({
  projectID: s.projectID, commandID: scopeCommandID,
  action: { kind: "sprint-set", sprintID: null, expectedRevision: -1, title: "Exercise sprint", memberWPIDs: [s.issueID] },
})

function scopeReceipt(body: unknown, s: CardSeed) {
  object(body)
  check(body.kind === "sprint" && body.coreProjectID === s.coreProjectID && body.projectID === s.projectID &&
    typeof body.scopeID === "string" && typeof body.eventID === "string" && typeof body.through === "number",
    "scope write needs exact durable sprint receipt")
  return { scopeID: body.scopeID, through: body.through }
}

/** Without Maestro host, the qualified endpoints must refuse real decoded inputs, never fabricate progress. */
function disabledPost(suffix: string, name: string, message: string, details: Record<string, unknown>): Scenario {
  return http.protected.post(ISSUE + suffix, "v2.board." + name)
    .withBasicAuth()
    .seeded(seedCard)
    .at((ctx) => ({
      path: issuePath(ctx.state, suffix), headers: ctx.headers(),
      body: { projectID: ctx.state.projectID, ...details },
    }))
    .jsonEffect(409, (body, ctx) => Effect.gen(function* () {
      refused(body, message)
      const read = yield* ctx.observe("GET", projectPath(ctx.state))
      check(read.status === 200, "check refused write through real Board read")
      checkBound(read.body, ctx.state)
      object(read.body)
      check(read.body.through === null, "refusal must not advance project journal")
      const journal = yield* ctx.observe("GET", issuePath(ctx.state, "/journal"))
      check(journal.status === 200, "check refused write through real journal")
      emptyJournal(journal.body, ctx.state)
      const malformed = yield* ctx.observe("POST", issuePath(ctx.state, suffix), { projectID: ctx.state.projectID })
      check(malformed.status === 400, "malformed payload must be rejected by HttpApi schema")
    }), "status")
}

export const nativeBoardScenarios: Scenario[] = [
  http.protected.get(PROJECT + "/scope", "v2.board.nativeScopeOptions")
    .withBasicAuth().seeded(seedCard)
    .at((ctx) => ({ path: projectPath(ctx.state) + "/scope", headers: ctx.headers() }))
    .jsonEffect(200, (body, ctx) => Effect.gen(function* () {
      checkScope(body, ctx.state, scopeInitiallyEnabled)
      const other = yield* withScope(!scopeInitiallyEnabled, ctx.observe("GET", projectPath(ctx.state) + "/scope"))
      check(other.status === 200, "scope toggle read status")
      checkScope(other.body, ctx.state, !scopeInitiallyEnabled)
    })),

  http.protected.post(PROJECT + "/scope", "v2.board.nativeScope")
    .withBasicAuth().mutating().seeded(seedCard)
    .at((ctx) => ({ path: projectPath(ctx.state) + "/scope", headers: ctx.headers(), body: scopePayload(ctx.state) }))
    .jsonEffect(scopeInitiallyEnabled ? 200 : 409, (body, ctx) => Effect.gen(function* () {
      const s = ctx.state, request = projectPath(s) + "/scope", payload = scopePayload(s)
      if (scopeInitiallyEnabled) scopeReceipt(body, s)
      else refused(body, "Native campaign and sprint scope is disabled.")
      const disabled = yield* withScope(false, ctx.observe("POST", request, payload))
      check(disabled.status === 409, "disabled scope must refuse valid write")
      refused(disabled.body, "Native campaign and sprint scope is disabled.")
      yield* withScope(true, Effect.gen(function* () {
        const created = yield* ctx.observe("POST", request, payload)
        check(created.status === 200, "enabled scope must write real sprint: " + created.text)
        const receipt = scopeReceipt(created.body, s)
        const replay = yield* ctx.observe("POST", request, payload)
        check(replay.status === 200 && stable(replay.body) === stable(created.body), "scope retry duplicated event")
        const conflict = yield* ctx.observe("POST", request, { ...payload, action: { ...payload.action, title: "Conflict" } })
        check(conflict.status === 409, "scope idempotency must reject different content")
        refused(conflict.body, "Conflicting scope command id")
        const read = yield* ctx.observe("GET", projectPath(s))
        check(read.status === 200, "read real scope write")
        checkBound(read.body, s)
        object(read.body)
        check(read.body.through === receipt.through, "scope must advance project journal exactly")
        array(read.body.sprints)
        check(read.body.sprints.length === 1, "scope retry must not duplicate sprint")
        const sprint = read.body.sprints[0]
        object(sprint)
        check(sprint.sprintID === receipt.scopeID && sprint.title === payload.action.title &&
          stable(sprint.memberWPIDs) === stable([s.issueID]) && sprint.revision === 0, "scope projection differs")
        const journal = yield* ctx.observe("GET", issuePath(s, "/journal"))
        check(journal.status === 200, "scope-only event must not create a card entry")
        object(journal.body)
        check(journal.body.through === receipt.through, "shared project highwater differs")
        array(journal.body.entries)
        check(journal.body.entries.length === 0, "scope write must not create card events")
      }))
    }), "status"),

  http.protected.post(PROJECT + "/intent", "v2.board.nativeCapture")
    .withBasicAuth().mutating().seeded(seedProject)
    .at((ctx) => ({ path: projectPath(ctx.state) + "/intent", headers: ctx.headers(), body: capturePayload(ctx.state) }))
    .jsonEffect(200, (body, ctx) => Effect.gen(function* () {
      const s = ctx.state, request = projectPath(s) + "/intent", payload = capturePayload(s)
      const receipt = checkCaptured(body, s)
      const replay = yield* ctx.observe("POST", request, payload)
      check(replay.status === 200, "capture replay status")
      check(stable(checkCaptured(replay.body, s)) === stable(receipt), "capture retry must preserve canonical id/activity")
      const conflict = yield* ctx.observe("POST", request, { ...payload, body: "different" })
      check(conflict.status === 409, "same capture command with different content must refuse")
      refused(conflict.body, "Intention command already exists with different content.")
      const foreign = yield* ctx.observe("POST", route(PROJECT, { coreProjectID: missing }) + "/intent", payload)
      check(foreign.status === 409, "foreign selected project must refuse")
      refused(foreign.body, "Select a uniquely associated Orchestra project.")
      const read = yield* ctx.observe("GET", projectPath(s))
      check(read.status === 200, "read captured WP")
      checkBound(read.body, { ...s, issueID: receipt.issueID })
      const activity = yield* ctx.observe("GET", "/api/board/NAT/activity")
      check(activity.status === 200, "read captured owner activity")
      array(activity.body)
      const record = activity.body.find((entry) => !!entry && typeof entry === "object" && "id" in entry && entry.id === receipt.activity)
      object(record)
      check(record.actor === "owner" && record.action === "issue.create", "capture author is owner, not a seat")
    })),

  http.protected.get(PROJECT + "/insights", "v2.board.nativeInsights")
    .withBasicAuth().seeded(seedProject)
    .at((ctx) => ({ path: projectPath(ctx.state) + "/insights?period=day&timezone=UTC&scope=project", headers: ctx.headers() }))
    .jsonEffect(200, (body, ctx) => Effect.gen(function* () {
      object(body)
      check(body.kind === "unsupported" && body.coreProjectID === ctx.state.coreProjectID, "no telemetry host must be explicit")
      const bad = yield* ctx.observe("GET", projectPath(ctx.state) + "/insights?period=invalid&timezone=UTC&scope=project")
      check(bad.status === 400, "invalid analytics period must fail schema")
    })),

  http.protected.get(ISSUE + "/plan", "v2.board.nativePlan")
    .withBasicAuth().seeded(seedCard)
    .at((ctx) => ({ path: issuePath(ctx.state, "/plan") + "?through=0", headers: ctx.headers() }))
    .jsonEffect(200, (body, ctx) => Effect.gen(function* () {
      object(body)
      check(body.kind === "unsupported" && body.coreProjectID === ctx.state.coreProjectID &&
        body.issueID === ctx.state.issueID && body.through === 0 && body.projectID === null, "no plan host must be explicit")
      const bad = yield* ctx.observe("GET", issuePath(ctx.state, "/plan") + "?through=-1")
      check(bad.status === 400, "invalid historical checkpoint must fail schema")
    })),

  http.protected.get(ISSUE + "/planning", "v2.board.nativePlanning")
    .withBasicAuth().seeded(seedCard)
    .at((ctx) => ({ path: issuePath(ctx.state, "/planning"), headers: ctx.headers() }))
    .json(200, (body, ctx) => {
      object(body)
      check(body.coreProjectID === ctx.state.coreProjectID && body.issueID === ctx.state.issueID &&
        body.availability === "disabled" && body.projectID === null && body.preparation === null &&
        body.reason === null, "planning host must be explicitly disabled")
      array(body.authorities)
      check(body.authorities.length === 0, "no planning authority should be invented")
    }),

  disabledPost("/planning", "nativeStage", "Native planning staging is disabled.", { authoritySessionID: "ses_missing_authority" }),
  disabledPost("/planning/reconcile", "nativePlanningReconcile", "Native planning reconciliation is disabled.", { dispatchEventID: "evt_missing", expectedRevision: 0, checkpoint: "admission" }),
  disabledPost("/task/prepare", "nativeTaskPrepare", "Native Task preparation is disabled.", { taskID, planReviewEventID: "evt_missing", expectedTaskRevision: -1 }),
  disabledPost("/task/reconcile", "nativeTaskReconcile", "Native Task reconciliation is disabled.", { taskID, queueEventID: "evt_missing", expectedTaskRevision: 0 }),
  disabledPost("/task/review/prepare", "nativeTaskReviewPrepare", "Native Task review preparation is disabled.", { taskID, turnEventID: "evt_missing", expectedTaskRevision: 0 }),
  disabledPost("/task/review/reconcile", "nativeTaskReviewReconcile", "Native Task review reconciliation is disabled.", { taskID, reviewBindEventID: "evt_missing", expectedTaskRevision: 0 }),
  disabledPost("/task/grade/reconcile", "nativeTaskGradeReconcile", "Native Task grade reconciliation is disabled.", { taskID, reviewEventID: "evt_missing", expectedTaskRevision: 0 }),
  disabledPost("/task/accept", "nativeTaskAccept", "Native Task acceptance is disabled.", { taskID, gradeEventID: "evt_missing", expectedTaskRevision: 0 }),
  disabledPost("/integration/prepare", "nativeWPIntegrationPrepare", "Native WP integration preparation is disabled.", { taskID, acceptanceEventID: "evt_missing", expectedTaskRevision: 0 }),
  disabledPost("/integration/reconcile", "nativeWPAssessmentReconcile", "Native WP assessment reconciliation is disabled.", { queueEventID: "evt_missing", expectedRevision: 0 }),
  disabledPost("/integration/close", "nativeWPClose", "Native WP closure is disabled.", { assessmentEventID: "evt_missing", expectedRevision: 0 }),

  http.protected.get(PROJECT, "v2.board.nativeProject")
    .withBasicAuth().seeded(seedCard)
    .at((ctx) => ({ path: projectPath(ctx.state), headers: ctx.headers() }))
    .jsonEffect(200, (body, ctx) => Effect.gen(function* () {
      checkBound(body, ctx.state)
      object(body)
      check(body.through === null, "capture alone does not create native flow event")
      const foreign = yield* ctx.observe("GET", route(PROJECT, { coreProjectID: missing }))
      check(foreign.status === 200, "missing selected project has explicit typed read")
      object(foreign.body)
      check(foreign.body.kind === "missing" && foreign.body.coreProjectID === missing, "must not leak bound Board")
    })),

  http.protected.get(ISSUE + "/journal", "v2.board.nativeJournal")
    .withBasicAuth().seeded(seedCard)
    .at((ctx) => ({ path: issuePath(ctx.state, "/journal"), headers: ctx.headers() }))
    .jsonEffect(200, (body, ctx) => Effect.gen(function* () {
      emptyJournal(body, ctx.state)
      const future = yield* ctx.observe("GET", issuePath(ctx.state, "/journal") + "?through=999")
      check(future.status === 409, "future checkpoint must not silently change snapshot")
      refused(future.body, "Native Board journal cursor is outside its available prefix.")
      const foreign = yield* ctx.observe("GET", route(ISSUE + "/journal", { coreProjectID: missing, issueID: ctx.state.issueID }))
      check(foreign.status === 404, "foreign project must not expose journal")
      notFound(foreign.body, "No Board for the selected Orchestra project.")
    })),
]
