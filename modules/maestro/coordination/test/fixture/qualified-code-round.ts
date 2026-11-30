import { expect } from "bun:test"
import { DateTime, Effect, Option } from "effect"
import { AgentV2 } from "@orchestra/core/agent"
import type { ModelV2 } from "@orchestra/core/model"
import type { SessionSchema, SessionV2 } from "@orchestra/core/session"
import type { SessionExecution } from "@orchestra/core/session/execution"
import { SessionMessage } from "@orchestra/core/session/message"
import { Tool } from "@orchestra/core/tool/tool"
import { MaestroReviewTools } from "../../src/v2/tools/review"
import { HOST_FACTS, HOST_OUTCOMES, eligibleEntry, fenced, line } from "./lucy-governed-data"

const method = "review-v2/code/standard"
const reviewer = AgentV2.ID.make("lucy")

/** Run the native review tools and analyzer, with only the cold-review model replies scripted. */
export const qualifiedCodeRound = Effect.fn("Fixture.qualifiedCodeRound")(function* (input: {
  readonly tools: Omit<Parameters<typeof MaestroReviewTools.tools>[0], "sessions" | "execution">
  readonly sessions: SessionV2.Interface
  readonly execution: SessionExecution.Interface
  readonly authoritySessionID: SessionSchema.ID
  readonly validationRecordID: string
  readonly workCard: string
  readonly hostedDigest: string
  readonly model: ModelV2.Ref
}) {
  const prompts = new Map<SessionSchema.ID, { id: SessionMessage.ID; text: string }>()
  const replies = new Map<SessionSchema.ID, SessionMessage.Message[]>()
  const lenses: string[] = []
  const recorder: { run?: (id: SessionSchema.ID, brief: string) => Effect.Effect<string> } = {}
  const records: string[] = []
  const tools = MaestroReviewTools.tools({
    ...input.tools,
    sessions: Option.some({
      ...input.sessions,
      prompt: (request, options) => input.sessions.prompt(request, options).pipe(Effect.tap(() => Effect.sync(() => {
        if (!request.id || request.resume !== false) throw new Error("Expected a native admitted review prompt")
        prompts.set(request.sessionID, { id: request.id, text: request.prompt.text })
      }))),
      messages: ({ sessionID }) => Effect.succeed(replies.get(sessionID) ?? []),
    }),
    execution: Option.some({
      ...input.execution,
      resume: (sessionID) => Effect.gen(function* () {
        const prompt = prompts.get(sessionID)
        if (!prompt) return yield* Effect.die("Review provider was called without a native prompt")
        prompts.delete(sessionID)
        const lens = /Stage: hunt, lens ([^,]+)/.exec(prompt.text)?.[1]
        if (lens) lenses.push(lens)
        const text = lens ? fenced("review-lens", { lens, candidates: [], observations: [], hunks: [], items: [] })
          : prompt.text.startsWith("Stage: entry.") ? eligibleEntry()
          : prompt.text.startsWith("Stage: finish.") && recorder.run ? yield* recorder.run(sessionID, prompt.text)
          : yield* Effect.die("Unexpected phase in the scripted code review")
        const now = yield* DateTime.now
        replies.set(sessionID, [
          ...(replies.get(sessionID) ?? []),
          SessionMessage.User.make({ id: prompt.id, type: "user", text: prompt.text, time: { created: now } }),
          SessionMessage.Assistant.make({
            id: SessionMessage.ID.make(`${prompt.id}_reply`), type: "assistant", agent: reviewer,
            model: input.model, content: [{ type: "text", id: "text", text }],
            time: { created: now, completed: now }, finish: "stop",
          }),
        ])
      }),
    }),
  })
  const invoke = (name: typeof MaestroReviewTools.names.request | typeof MaestroReviewTools.names.review,
    sessionID: SessionSchema.ID, agent: AgentV2.ID, value: unknown) => Tool.settle(tools[name], {
    type: "tool-call", id: `call_fixture_${name}`, name, input: value,
  }, { sessionID, agent, assistantMessageID: SessionMessage.ID.make(`msg_fixture_${name}`), toolCallID: `call_fixture_${name}` }).pipe(
    Effect.flatMap((output) => typeof output.structured === "string"
      ? Effect.succeed(output.structured)
      : Effect.die(`Native review tool ${name} did not return structured text`)),
  )
  recorder.run = (sessionID, brief) => Effect.gen(function* () {
    const facts: unknown = JSON.parse(brief.split(HOST_FACTS)[1]?.split("\n")[0] ?? "null")
    expect(facts).toMatchObject({ blockers: [], checks: expect.arrayContaining([
      expect.objectContaining({ id: "repo:bun run test:ci", status: "pass", reason: expect.stringContaining(`receipt ${input.hostedDigest}`) }),
      expect.objectContaining({ id: "tsc", lane: "build", status: "pass", workspaceExecuted: true }),
    ]) })
    expect(line(brief, "validationRecordID: ")).toBe(input.validationRecordID)
    expect(line(brief, "reviewMethodVersion: ")).toBe(method)
    const recorded = yield* invoke(MaestroReviewTools.names.review, sessionID, reviewer, {
      validationRecordID: input.validationRecordID, workCardHash: line(brief, "workCardHash: "),
      reviewMethodVersion: method, stage: "code", verdict: "APPROVE", findings: [],
      routingDigest: line(brief, "routingDigest: "), catalogDigest: line(brief, "catalogDigest: "),
      artifact: JSON.parse(line(brief, "artifact JSON: ") ?? "null"),
      checks: JSON.parse(line(brief, "checks JSON: ") ?? "null"),
      items: JSON.parse(brief.split(HOST_OUTCOMES)[1]?.split("\n")[0] ?? "null"),
    }).pipe(Effect.orDie)
    if (!recorded.startsWith("APPROVE: evt_maestro_review_"))
      return yield* Effect.die(`Native code review did not record an APPROVE: ${recorded}`)
    records.push(recorded)
    return recorded
  })
  const requested = yield* invoke(MaestroReviewTools.names.request, input.authoritySessionID, AgentV2.defaultID, {
    validationRecordID: input.validationRecordID, workCard: input.workCard,
    reviewMethodVersion: method, stage: "code", profile: "code", tier: "standard",
  })
  expect(lenses).toEqual(expect.arrayContaining(["correctness-logic", "tests", "security"]))
  expect(records).toHaveLength(1)
  expect(requested).toBe(records[0])
})
