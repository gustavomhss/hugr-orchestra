import { expect, test } from "bun:test"
import { LLMClient, LLMEvent, Model, type LLMRequest } from "@orchestra/llm"
import { route } from "@orchestra/llm/protocols/openai-chat"
import { DateTime, Effect, Layer, Stream, Tracer } from "effect"
import { AgentV2 } from "../src/agent"
import { Config } from "../src/config"
import { Database } from "../src/database/database"
import { AppNodeBuilder } from "../src/effect/app-node-builder"
import { LayerNodePlatform } from "../src/effect/app-node-platform"
import { LayerNode } from "../src/effect/layer-node"
import { EventV2 } from "../src/event"
import { SessionTrace } from "../src/observability/session"
import { Project } from "../src/project"
import { ProjectTable } from "../src/project/sql"
import { AbsolutePath } from "../src/schema"
import { AuxiliaryContext } from "../src/session/auxiliary-context"
import { SessionCompaction } from "../src/session/compaction"
import { SessionEvent } from "../src/session/event"
import { SessionMeeting } from "../src/session/meeting"
import { MeetingConsolidation } from "../src/session/meeting-consolidation"
import { SessionMessage } from "../src/session/message"
import { SessionProjector } from "../src/session/projector"
import { Prompt } from "../src/session/prompt"
import { PromptEstimate } from "../src/session/prompt-estimate"
import { createAuxiliary } from "../src/session/runner/auxiliary"
import { SessionRunnerModel } from "../src/session/runner/model"
import { SessionTitle } from "../src/session/runner/title"
import { SessionSchema } from "../src/session/schema"
import { SessionTable } from "../src/session/sql"
import { SessionStore } from "../src/session/store"
import { SessionSubagentModels } from "../src/session/subagent-models"
import { testEffect } from "./lib/effect"

const operations = ["generate", "title", "compaction", "meeting"] as const
const spanName = "SessionContext.auxiliary"
const secret = "private-marker-synthetic"
const id = SessionSchema.ID.make("ses_auxiliary_context")
const model = Model.make({ id: "fixture", provider: "fake", route: route.with({ limits: { context: 32768, output: 2000 } }) })
const replies = ["one-off result", "Generated title", "Saved summary", '{"summary":"Synthetic card","items":[],"people":[]}']

// Stub only the provider boundary. Exercise all four real callers, SQLite projection, model governance, and lifecycle.
// A snapshot at stream() entry proves observation precedes the call, not just that a span eventually appeared.
for (const brokenTracer of [false, true]) {
  const spans: Tracer.Span[] = []
  const calls: { request: LLMRequest; fields: Record<string, unknown> | undefined }[] = []
  const tracer = Tracer.make({ span: (options) => {
    if (options.name === spanName && brokenTracer) throw new Error("collector unavailable")
    const span = new Tracer.NativeSpan(options)
    if (span.name === spanName) spans.push(span)
    return span
  } })
  const client = LLMClient.Service.of({
    prepare: () => Effect.die("unused"),
    generate: () => Effect.die("unused"),
    stream: (request) => {
      const span = spans.shift()
      calls.push({ request, fields: span && Object.fromEntries(span.attributes) })
      return Stream.make(LLMEvent.textDelta({ id: "reply", text: replies[calls.length - 1] ?? "extra call" }))
    },
  })
  const it = testEffect(AppNodeBuilder.build(LayerNode.group([
    Database.node, EventV2.node, SessionProjector.node, SessionStore.node, AgentV2.node,
    SessionCompaction.node, SessionMeeting.node, MeetingConsolidation.node,
    SessionRunnerModel.node, SessionSubagentModels.node,
  ]), [
    [LayerNodePlatform.llmClient, Layer.succeed(LLMClient.Service, client)],
    // Compaction needs its configuration, not a real Location or the owner's files and policies.
    [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed([]) }))],
    [SessionRunnerModel.node, SessionRunnerModel.layerWith(() => Effect.succeed(model))],
  ]))

  it.live(brokenTracer ? "a broken observer cannot block any auxiliary stream" : "each auxiliary request is measured at dispatch", () =>
    Effect.gen(function* () {
      const database = yield* Database.Service
      const db = database.db
      const events = yield* EventV2.Service
      const store = yield* SessionStore.Service
      const agents = yield* AgentV2.Service
      const models = yield* SessionRunnerModel.Service
      const subagentModels = yield* SessionSubagentModels.Service
      const compaction = yield* SessionCompaction.Service
      const meetings = yield* SessionMeeting.Service
      const consolidation = yield* MeetingConsolidation.Service
      yield* db.insert(ProjectTable).values({ id: Project.ID.global, worktree: AbsolutePath.make("/project"), sandboxes: [] }).run()
      yield* db.insert(SessionTable).values({
        id, project_id: Project.ID.global, slug: "test", directory: "/project",
        title: "New session - 2026-01-01T00:00:00.000Z", version: "test",
      }).run()
      yield* events.publish(SessionEvent.Prompted, {
        sessionID: id, messageID: SessionMessage.ID.make("msg_auxiliary_context"), timestamp: DateTime.makeUnsafe(0),
        prompt: Prompt.make({ text: secret }), delivery: "steer",
      })
      yield* agents.transform((draft) => draft.update(AgentV2.ID.make("title"), (agent) => { agent.system = "Name the session" }))
      const session = yield* store.get(id)
      if (!session) return yield* Effect.die("required fixture session missing")
      const deps = { db, events, store, agents, models, subagentModels, llm: client }
      const auxiliary = createAuxiliary({ ...deps, compaction, getSession: () => Effect.succeed(session) })
      expect(yield* auxiliary.generate({ sessionID: id, prompt: "One-off instruction" })).toBe(replies[0])
      const name = SessionTitle.make(deps)
      yield* name(id)
      expect((yield* store.get(id))?.title).toBe(replies[1])
      yield* name(id) // Already named: no extra observation or request.
      expect(yield* auxiliary.compact(id)).toBe(true)
      const meeting = yield* meetings.start({ sessionID: id, title: "Meeting", consent: "announced", retention: "ephemeral" })
      yield* meetings.append({ meetingID: meeting.id, segments: [
        { id: "seg_context", track: "me", text: secret, startMs: 1, endMs: 10 },
      ] })
      yield* meetings.stop({ meetingID: meeting.id })
      yield* consolidation.run(meeting.id)
      const detail = yield* meetings.get({ meetingID: meeting.id })
      expect(detail.card.summary).toBe("Synthetic card")
      expect(detail.segments).toHaveLength(0)
      expect(calls).toHaveLength(4)
      expect(spans).toHaveLength(0)
      expect(calls.map(({ request }) => request.generation?.maxTokens)).toEqual([undefined, 64, 2000, 4096])
      expect(calls.every(({ request }) => request.model === model && request.tools.length === 0)).toBe(true)
      expect(JSON.stringify(calls[0]!.request.messages.at(-1))).toContain("One-off instruction")
      expect(JSON.stringify(calls[1]!.request.system)).toContain("Name the session")
      expect(JSON.stringify(calls[1]!.request.messages)).toContain("Generate a title for this conversation")
      expect(JSON.stringify(calls[2]!.request.messages)).toContain("<conversation>")
      expect(JSON.stringify(calls[3]!.request.messages)).toContain(`[1] me: ${secret}`)
      for (const [index, { request, fields }] of calls.entries()) {
        if (brokenTracer) { expect(fields).toBeUndefined(); continue }
        const estimate = PromptEstimate.make()
        const { system, tools, messages } = request
        expect(fields).toEqual({
          "orchestra.context.operation": operations[index], "orchestra.context.envelope": "core-request",
          "orchestra.context.instructions": estimate(system), "orchestra.context.tools": estimate(tools),
          "orchestra.context.history": estimate(messages), "orchestra.context.estimated": estimate({ system, tools, messages }),
        })
      }
    }).pipe(Effect.withTracer(tracer)),
  )
}

test("opaque envelopes retain only the allowlisted class, never a false zero or exception detail", async () => {
  const spans: Tracer.Span[] = []
  const tracer = Tracer.make({ span: (options) => {
    const span = new Tracer.NativeSpan(options)
    if (span.name === spanName) spans.push(span)
    return span
  } })
  const opaque = { system: [], tools: [], messages: [{ toJSON() { throw new Error(secret) } }] }
  await Effect.runPromise(Effect.forEach(operations, (operation) => AuxiliaryContext.observe(operation, opaque)).pipe(Effect.withTracer(tracer)))
  expect(spans.map((span) => Object.fromEntries(span.attributes))).toEqual(operations.map((operation) => ({
    "orchestra.context.operation": operation, "orchestra.context.envelope": "core-request",
  })))
  expect(SessionTrace.attributes({ "orchestra.context.operation": secret })).toEqual({})
})
