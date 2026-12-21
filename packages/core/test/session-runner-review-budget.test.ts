import { expect } from "bun:test"
import { Effect } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import { SessionV2 } from "@orchestra/core/session"
import { Prompt } from "@orchestra/core/session/prompt"
import { SessionStore } from "@orchestra/core/session/store"
import { fragmentFixture, sessionID } from "./session-runner-harness"
import { SessionRunnerFixture } from "./session-runner-fixture"

const fixture = SessionRunnerFixture.create()
const { it, requests } = fixture
const scope = {
  skills: { entry: "review", allow: [] },
  tools: ["echo"],
  budgets: { toolCalls: 15, loads: 2 },
  quickPR: { entryTools: 5 },
}
const charge = { type: "tool", name: "echo" } as const

const reply = (text: string) => Effect.gen(function* () {
  const session = yield* SessionV2.Service
  fixture.response = fragmentFixture("text", "answer", ["response"]).completeEvents
  yield* session.prompt({ sessionID, prompt: Prompt.make({ text }), resume: false })
  requests.length = 0
  yield* session.resume(sessionID)
  expect(requests).toHaveLength(1)
  const request = requests[0]!
  expect(request.tools).toEqual([])
  expect(request.toolChoice).toMatchObject({ type: "none" })
  return JSON.stringify(request.messages.at(-1))
})

it.effect("quick PR intake reserves ten calls and both terminal prompts preserve their stage", () =>
  Effect.gen(function* () {
    yield* fixture.setup
    const store = yield* SessionStore.Service
    yield* store.narrow(sessionID, scope)
    const intake = yield* Effect.forEach(Array.from({ length: 12 }), () => store.charge(sessionID, charge), { concurrency: 12 })
    expect(intake.filter((r) => r.admitted)).toHaveLength(5)
    const entry = yield* reply("Entry")
    expect(entry).toContain("review-entry")
    expect(entry).not.toContain("MAXIMUM STEPS REACHED")
    const state = yield* store.advancePR(sessionID, "finish")
    expect(state.toolCalls).toBe(5)
    expect(state.deviations).toHaveLength(7)
    expect(state.scope).toEqual(scope)
    for (let i = 0; i < 10; i++) expect((yield* store.charge(sessionID, charge)).admitted).toBe(true)
    expect((yield* store.charge(sessionID, charge)).admitted).toBe(false)
    const finish = yield* reply("Finish")
    expect(finish).toContain("review-result")
    expect(finish).toContain("blocked")
    expect(finish).not.toContain("MAXIMUM STEPS REACHED")
    expect(yield* store.scope(sessionID)).toMatchObject({ prStage: "limited", toolCalls: 15 })
    expect(yield* store.advancePR(sessionID, "finish").pipe(Effect.flip)).toMatchObject({ reason: "invalid-scope" })
  }))

it.effect("a provider step limit also seals the PR finish with unused calls", () =>
  Effect.gen(function* () {
    yield* fixture.setup
    const agents = yield* AgentV2.Service
    yield* agents.transform((edit) => edit.update(AgentV2.ID.make("maestro"), (agent) => { agent.steps = 1 }))
    const store = yield* SessionStore.Service
    yield* store.narrow(sessionID, scope)
    yield* store.advancePR(sessionID, "finish")
    expect(yield* reply("Finish")).toContain("review-result")
    expect(yield* store.scope(sessionID)).toMatchObject({ prStage: "limited", toolCalls: 0 })
    expect((yield* store.charge(sessionID, charge)).admitted).toBe(false)
  }))

it.effect("unrelated scopes retain their generic limit", () =>
  Effect.gen(function* () {
    yield* fixture.setup
    const store = yield* SessionStore.Service
    yield* store.narrow(sessionID, { skills: scope.skills, tools: scope.tools, budgets: { loads: 0, toolCalls: 1 } })
    expect(yield* store.advancePR(sessionID, "finish").pipe(Effect.flip)).toMatchObject({ reason: "invalid-scope" })
    yield* store.charge(sessionID, charge)
    expect(yield* reply("review-entry and review-result")).toContain("MAXIMUM STEPS REACHED")
  }))
