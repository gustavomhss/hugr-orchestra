import { expect, test } from "bun:test"
import { ZCodeRequestAttribution } from "../src/request-attribution"

const identity = { sessionId: "native-session", commandId: "command",
  model: { providerId: "account:zai-individual-coding-plan", modelId: "GLM-5.4" } }
const completed = { version: 1, kind: "model.request.status", sessionId: identity.sessionId,
  sourceCommandId: identity.commandId, turnId: "turn_runtime", requestId: "native-request",
  querySource: "main_turn", providerId: identity.model.providerId, modelId: identity.model.modelId,
  status: "model_request_completed", transport: "anthropic-messages", attempt: 0, maxAttempts: 1 }

test("a completed native main request independently confirms the exact turn model", () => {
  const observed = ZCodeRequestAttribution.make(identity)
  observed.observe({ ...completed, status: "model_request_started" })
  expect(() => observed.complete(identity.commandId)).toThrow("completed native model request")
  observed.observe(completed)
  expect(() => observed.complete(identity.commandId)).not.toThrow()
})

test("title requests and another command/turn/model cannot supply the delivery attribution", () => {
  const title = ZCodeRequestAttribution.make(identity)
  title.observe({ ...completed, querySource: "session_title" })
  expect(() => title.complete(identity.commandId)).toThrow("completed native model request")
  for (const changes of [{ modelId: "GLM-5.3" }, { providerId: "api-key-provider" },
    { sourceCommandId: "another-command" }, { sourceCommandId: undefined }, { sessionId: "another-session" }])
    expect(() => ZCodeRequestAttribution.make(identity).observe({ ...completed, ...changes })).toThrow("attribution differs")
  const turn = ZCodeRequestAttribution.make(identity)
  turn.observe(completed)
  expect(() => turn.observe({ ...completed, requestId: "second-request", turnId: "another-runtime-turn" }))
    .toThrow("different native runtime turn")
})

test("native command attribution is sufficient when the documented optional turn id is absent", () => {
  const observed = ZCodeRequestAttribution.make(identity)
  const fact = { ...completed, turnId: undefined }
  observed.observe(fact)
  expect(() => observed.complete(identity.commandId)).not.toThrow()
  expect(() => observed.observe({ ...fact, sourceCommandId: undefined })).toThrow("attribution differs")
})

test("native runtime and V4 product turn IDs stay separate while actual admission binds attribution", () => {
  const observed = ZCodeRequestAttribution.make(identity)
  const productTurnId = "msg_product"
  expect(completed.turnId).not.toBe(productTurnId)
  observed.observe(completed)
  // Passing a product turn ID as admission evidence must fail; the current command's input ACK succeeds.
  expect(() => observed.complete(productTurnId)).toThrow("completed native model request")
  expect(() => observed.complete(identity.commandId)).not.toThrow()
})
