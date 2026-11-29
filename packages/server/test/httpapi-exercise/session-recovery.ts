import { SessionRecovery } from "@orchestra/schema/session-recovery"
import { Effect, Schema } from "effect"
import { array, check, object, stable } from "./assertions"
import { http, route } from "./dsl"
import type { Scenario, ScenarioContext } from "./types"

const statusPath = "/api/session/{sessionID}/recovery"
const reconcilePath = statusPath + "/reconcile"
const note = "Reviewed the interrupted execution; the external outcome cannot be verified."
const evidence = "The external service is unavailable; no success or failure receipt was observed."
const missingID = "ses_httpapi_recovery_missing"

export const sessionRecoveryScenarios: Scenario[] = [
  http.protected.get(statusPath, "v2.session.recovery.idle")
    .withBasicAuth()
    .seeded((ctx) => ctx.session())
    .at((ctx) => ({ path: route(statusPath, { sessionID: ctx.state.id }), headers: ctx.headers() }))
    .json(200, (body, ctx) => {
      check(stable(decode(body)) === stable({ sessionID: ctx.state.id, state: "idle", wakePending: false }),
        "a new Session must have no interrupted attempt or invented review")
    }),
  http.protected.get(statusPath, "v2.session.recovery.held")
    .withBasicAuth()
    .seeded(seedHeld)
    .at((ctx) => ({ path: route(statusPath, { sessionID: ctx.state.id }), headers: ctx.headers() }))
    .json(200, (body, ctx) => {
      check(stable(decode(body)) === stable(ctx.state.before), "GET must preserve the exact durable hold")
    }),
  ...(["GET", "POST"] as const).map((method) =>
    (method === "GET" ? http.protected.get : http.protected.post)(
      method === "GET" ? statusPath : reconcilePath, `v2.session.recovery.${method.toLowerCase()}.missing`,
    ).withBasicAuth()
      .at((ctx) => ({
        path: route(method === "GET" ? statusPath : reconcilePath, { sessionID: missingID }),
        headers: ctx.headers(),
        ...(method === "POST" ? { body: { attemptID: "missing-attempt", action: "stop", note, tools: [] } } : {}),
      }))
      .json(404, (body) => {
        object(body)
        check(body._tag === "SessionNotFoundError" && body.sessionID === missingID,
          "a missing Session must return the declared error without creating recovery state")
      }, "status"),
  ),
  ...(["stale", "incomplete", "invalid"] as const).map((failure) =>
    http.protected.post(reconcilePath, `v2.session.recovery.reconcile.${failure}`)
      .withBasicAuth()
      .seeded(seedHeld)
      .at((ctx) => ({
        path: route(reconcilePath, { sessionID: ctx.state.id }), headers: ctx.headers(),
        body: { ...ctx.state.review,
          ...(failure === "stale" ? { attemptID: "different-attempt" }
            : failure === "incomplete" ? { tools: [] } : { note: " " }),
        },
      }))
      .jsonEffect(failure === "stale" ? 409 : 400, (body, ctx) => Effect.gen(function* () {
        object(body)
        check(body._tag === (failure === "stale" ? "ConflictError" : "InvalidRequestError"),
          "the rejected review must return its declared error")
        const read = yield* ctx.observe("get", route(statusPath, { sessionID: ctx.state.id }))
        check(read.status === 200 && stable(decode(read.body)) === stable(ctx.state.before),
          "a stale, incomplete or malformed review must not alter the journal")
      }), "status"),
  ),
  http.protected.post(reconcilePath, "v2.session.recovery.reconcile.stop")
    .withBasicAuth()
    .mutating()
    .seeded(seedHeld)
    .at((ctx) => ({ path: route(reconcilePath, { sessionID: ctx.state.id }), headers: ctx.headers(), body: ctx.state.review }))
    .jsonEffect(200, (body, ctx) => Effect.gen(function* () {
      const status = decode(body)
      check(status.state === "idle" && !status.wakePending && status.continuation === undefined,
        "stop must release the hold without scheduling another provider turn")
      check(status.review?.id === ctx.state.review.attemptID && status.review.phase === "resolved" &&
        status.review.resolution === "stop" && status.review.note === note,
      "the response must retain the reviewed attempt, decision and note")
      check(stable(status.review.tools) === stable([{ callID: ctx.state.callID, name: "external_write", executor: "host",
        outcome: "unknown", source: "operator", evidence }]),
      "operator observations must remain unknown and must never become runtime success receipts")
      const read = yield* ctx.observe("get", route(statusPath, { sessionID: ctx.state.id }))
      check(read.status === 200 && stable(decode(read.body)) === stable(status), "GET must observe the committed review")
      const messages = yield* ctx.observe("get", `/api/session/${ctx.state.id}/message`)
      check(messages.status === 200, "reviewed transcript must remain readable")
      object(messages.body)
      array(messages.body.data)
      check(!messages.body.data.some((message) => {
        object(message)
        return message.id === ctx.state.pendingID
      }), "stop must leave the admitted inbox prompt unpromoted")
      check(JSON.stringify(messages.body.data).includes(note), "the review must be projected into the real transcript")
      const retry = yield* ctx.observe("post", route(reconcilePath, { sessionID: ctx.state.id }), ctx.state.review)
      check(retry.status === 409, "a second review must not replay the resolved attempt")
      const afterRetry = yield* ctx.observe("get", route(statusPath, { sessionID: ctx.state.id }))
      check(afterRetry.status === 200 && stable(decode(afterRetry.body)) === stable(status),
        "a repeated review must leave the committed evidence unchanged")
    }), "status"),
]

function decode(body: unknown) {
  return Schema.decodeUnknownSync(Schema.Struct({ data: SessionRecovery.Status }))(body).data
}

function seedHeld(ctx: ScenarioContext) {
  return Effect.gen(function* () {
    const session = yield* ctx.session()
    const held = yield* ctx.holdRecovery(session.id)
    const pendingID = "msg_httpapi_recovery_pending"
    const admitted = yield* ctx.observe("post", `/api/session/${session.id}/prompt`, {
      id: pendingID, prompt: { text: "This queued prompt must wait for an explicit later instruction." },
      delivery: "queue", resume: false,
    })
    check(admitted.status === 200, `the held Session must admit a queued prompt without executing it: ${admitted.text}`)
    const response = yield* ctx.observe("get", route(statusPath, { sessionID: session.id }))
    check(response.status === 200, "the journal-backed hold must be readable through HTTP")
    const before = decode(response.body)
    check(before.state === "held" && before.attempt?.id === held.attemptID && before.attempt.phase === "held",
      "seed must create a real held execution attempt")
    check(stable(before.attempt.tools) === stable([{ callID: held.callID, name: "external_write", executor: "host", outcome: "unknown" }]),
      "seed must leave a tool without a runtime receipt")
    const review: SessionRecovery.Reconcile = { attemptID: held.attemptID, action: "stop", note,
      tools: [{ callID: held.callID, outcome: "unknown", evidence }] }
    for (const auth of ["missing", "invalid"] as const) {
      const read = yield* ctx.observe("get", route(statusPath, { sessionID: session.id }), undefined, auth)
      check(read.status === 401, "recovery evidence must require valid authentication")
      const denied = yield* ctx.observe("post", route(reconcilePath, { sessionID: session.id }), review, auth)
      check(denied.status === 401, "a complete review without valid authentication must be refused")
    }
    const unchanged = yield* ctx.observe("get", route(statusPath, { sessionID: session.id }))
    check(unchanged.status === 200 && stable(decode(unchanged.body)) === stable(before),
      "unauthenticated reads and writes must not alter the held attempt or its evidence")
    return { id: session.id, callID: held.callID, pendingID, review, before }
  })
}
