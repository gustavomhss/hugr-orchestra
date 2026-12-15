import { describe, expect } from "bun:test"
import { Effect, Layer, Schema, Stream } from "effect"
import { LLM, Message, ToolCallPart } from "@orchestra/llm"
import { LLMClient, RequestExecutor } from "@orchestra/llm/route"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { SessionRunnerModel } from "@orchestra/core/session/runner/model"
import { ReadToolInput, WriteResult } from "@orchestra/schema/board"
import { AgentV2 } from "@orchestra/core/agent"
import { Board } from "@orchestra/core/board/board"
import { BoardTools } from "@orchestra/core/board/tools"
import { ReviewSettings } from "../src/review/settings"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { SessionV2 } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { Model } from "@orchestra/schema/model"
import { Provider } from "@orchestra/schema/provider"
import { testEffect } from "./lib/effect"
import { executeTool, toolDefinitions, toolIdentity } from "./lib/tool"

const it = testEffect(
  AppNodeBuilder.build(LayerNode.group([BoardTools.node, Board.node, ToolRegistry.node, ToolRegistry.toolsNode]), [
    [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
  ]),
)

const sessionID = SessionV2.ID.make("ses_board_tools")
const maestro = { agent: AgentV2.defaultID, assistantMessageID: SessionMessage.ID.make("msg_board_tools") }
const SECRET = "sk-board-tool-4e8a2b"

const call = (registry: ToolRegistry.Interface, who: typeof toolIdentity, name: string, input: unknown) =>
  executeTool(registry, { sessionID, ...who, call: { type: "tool-call", id: `call-${name}`, name, input } })

describe("BoardTools", () => {
  it.live("registers the board tools and runs them for Maestro", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      expect((yield* toolDefinitions(registry)).map((tool) => tool.name).filter((name) => name.startsWith("board_")).toSorted()).toEqual([
        "board_bundle",
        "board_decision",
        "board_dequeue",
        "board_epic",
        "board_issue",
        "board_move",
        "board_project",
        "board_question",
        "board_queue",
        "board_read",
        "board_request_move",
        "board_settings",
        "board_steps",
      ])

      expect((yield* call(registry, maestro, "board_project", { key: "BTL", name: "Tools", reason: "Start." })).type).not.toBe(
        "error",
      )
      expect((yield* call(registry, maestro, "board_issue", { project: "BTL", title: "Wire it", reason: "Plan." })).type).not.toBe(
        "error",
      )
      expect(
        yield* call(registry, maestro, "board_move", { project: "BTL", number: 1, stage: "review", reason: "Done." }),
      ).toEqual({ type: "error", value: "BTL-1 has no PR; link one with board_issue before Review." })
      expect(JSON.stringify(yield* call(registry, maestro, "board_read", { project: "BTL" }))).toContain("BTL-1")
    }),
  )

  it.live("reads the exact issue number returned by board_issue and rejects a quoted number", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const project = "DEBIT"
      const created = yield* call(registry, maestro, "board_project", { key: project, name: "Debit", reason: "Start." })
      expect(created.type).toBe("json")
      for (const title of ["Previous work", "Atomic debit"]) {
        const result = yield* call(registry, maestro, "board_issue", { project, title, seat: "backend", reason: "Plan." })
        expect(result.type).toBe("json")
        const issue = Schema.decodeUnknownSync(WriteResult)(result.value).issue
        if (!issue) throw new Error("Missing created issue")
        expect(issue.number).toBe(title === "Previous work" ? 1 : 2)
        const handoff = Schema.decodeUnknownSync(Schema.Struct({ board_read: ReadToolInput }))(result.value)
        expect(handoff.board_read).toEqual({ project, issue: issue.number })
        const read = yield* call(registry, maestro, "board_read", handoff.board_read)
        expect(read).toMatchObject({
          type: "json",
          value: { issue: { issue: { id: issue.id, number: issue.number, ref: issue.ref, title, seat: "backend" } } },
        })
        const byCard = yield* call(registry, maestro, "board_read", { card: issue.ref })
        expect(byCard).toMatchObject({
          type: "json",
          value: { issue: { issue: { id: issue.id, number: issue.number, ref: issue.ref, title, seat: "backend" } } },
        })
        const rejected = yield* call(registry, maestro, "board_read", { project, issue: String(issue.number) })
        expect(rejected).toMatchObject({ type: "error", value: expect.stringContaining("Expected number") })
        const update = yield* call(registry, maestro, "board_issue", {
          project, number: issue.number, title: title + " updated", reason: "Clarify scope.",
          board_read: { project: "OTHER", issue: 77 },
        })
        expect(update).toMatchObject({ type: "json", value: { board_read: { project, issue: issue.number } } })
      }
    }),
  )

  it.live("refuses invalid or ambiguous card selectors instead of returning the project list", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      yield* call(registry, maestro, "board_project", { key: "REF", name: "Refs", reason: "Start." })
      yield* call(registry, maestro, "board_issue", { project: "REF", title: "A real card", reason: "Plan." })
      for (const card of ["1", "ref-1", "REF-01", "REF-0", "REF-1.1", "REF-1 ", "REF-9007199254740993", 1, null])
        expect((yield* call(registry, maestro, "board_read", { card })).type).toBe("error")
      for (const selector of [{ project: "REF" }, { project: "OTHER" }, { issue: 1 }, { issue: "1" }])
        expect((yield* call(registry, maestro, "board_read", { card: "REF-1", ...selector })).type).toBe("error")
      expect((yield* call(registry, maestro, "board_read", { issue: 1 })).type).toBe("error")
      expect(yield* call(registry, toolIdentity, "board_read", { card: "REF-1" })).toMatchObject({
        type: "error", value: expect.stringContaining("belong to Maestro"),
      })
      expect(yield* call(registry, maestro, "board_read", { card: "REF-99" })).toEqual(
        yield* call(registry, maestro, "board_read", { project: "REF", issue: 99 }),
      )
      expect(yield* call(registry, maestro, "board_read", {})).toMatchObject({ type: "json", value: { projects: expect.any(Array) } })
    }),
  )

  it.live("preserves board_read argument types across the OpenRouter chat stream and real registry", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const project = "WIRE"
      yield* call(registry, maestro, "board_project", { key: project, name: "Wire", reason: "Start." })
      const input = { project, title: "Read the actual card", seat: "backend", reason: "Plan." }
      const created = yield* call(registry, maestro, "board_issue", input)
      if (created.type !== "json") throw new Error("Expected the issue creation result")
      const captured: unknown[] = []
      const issue = Schema.decodeUnknownSync(WriteResult)(created.value).issue
      if (!issue) throw new Error("Missing created issue")
      const replies = [
        { input: { project, issue: issue.number }, accepted: true },
        { input: { project, issue: String(issue.number) }, accepted: false },
        { input: { card: issue.ref }, accepted: true },
      ]
      const server = yield* Effect.acquireRelease(
        Effect.sync(() =>
          Bun.serve({
            hostname: "127.0.0.1",
            port: 0,
            async fetch(request) {
              const raw = JSON.stringify(replies[captured.length].input)
              captured.push(await request.json())
              const frames = [raw.slice(0, -2), raw.slice(-2)].map((args, index) => {
                const part = index === 0
                  ? { index: 0, id: "call_read", function: { name: "board_read", arguments: args } }
                  : { index: 0, function: { arguments: args } }
                return { choices: [{ index: 0, delta: { tool_calls: [part] }, finish_reason: null }] }
              })
              const end = { choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] }
              const body = [...frames, end].map((frame) => "data: " + JSON.stringify(frame) + "\n\n").join("")
              return new Response(body + "data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } })
            },
          }),
        ),
        (server) => Effect.promise(() => server.stop(true)),
      )
      const id = ModelV2.ID.make("nvidia/nemotron-3-ultra-550b-a55b:free")
      const model = yield* SessionRunnerModel.fromCatalogModel(ModelV2.Info.make({
        id, providerID: ProviderV2.ID.make("openrouter"), name: "Fixture",
        api: { id, type: "aisdk", package: "@openrouter/ai-sdk-provider", url: server.url.origin + "/v1", settings: {} },
        capabilities: { tools: true, input: ["text"], output: ["text"] },
        request: { headers: {}, body: {} }, variants: [], time: { released: 0 }, cost: [],
        status: "active", enabled: true, limit: { context: 65536, output: 4096 },
      }))
      const request = LLM.request({
        model, tools: (yield* toolDefinitions(registry)).filter((tool) => tool.name === "board_read"),
        messages: [
          Message.user("Open the card"),
          Message.assistant([ToolCallPart.make({ id: "call_create", name: "board_issue", input })]),
          Message.tool({ id: "call_create", name: "board_issue", result: created }),
        ],
      })
      for (const reply of replies) {
        const events = yield* LLMClient.stream(request).pipe(
          Stream.runCollect, Effect.provide(LLMClient.layer.pipe(Layer.provide(RequestExecutor.fetchLayer))),
        )
        const collected = Array.from(events)
        const args = collected.filter((event) => event.type === "tool-input-delta").map((event) => event.text).join("")
        expect(args).toBe(JSON.stringify(reply.input))
        const read = collected.find((event) => event.type === "tool-call")
        if (!read) throw new Error("Expected a board_read call")
        expect(read.name).toBe("board_read")
        expect(read.input).toEqual(reply.input)
        const result = yield* executeTool(registry, { sessionID, ...maestro, call: read })
        if (!reply.accepted) {
          expect(result).toMatchObject({ type: "error", value: expect.stringContaining("Expected number") })
          continue
        }
        expect(result).toMatchObject({ type: "json", value: { issue: { issue: { id: issue.id, ref: issue.ref } } } })
      }
      expect(captured).toHaveLength(replies.length)
      const outgoing = Schema.decodeUnknownSync(Schema.Struct({
        tools: Schema.Array(Schema.Unknown),
        messages: Schema.Array(Schema.Struct({ role: Schema.String, content: Schema.optional(Schema.NullOr(Schema.String)) })),
      }))(captured[0])
      expect(outgoing.tools[0]).toMatchObject({
        function: {
          name: "board_read",
          parameters: { type: "object", properties: {
            issue: { type: "integer", allOf: [{ exclusiveMinimum: 0 }] },
            card: { type: "string", allOf: [{ pattern: "^[A-Z]{2,6}-[1-9][0-9]*$" }] },
          } },
        },
      })
      const output = outgoing.messages.find((part) => part.role === "tool")?.content
      expect(JSON.parse(output ?? "null")).toMatchObject({
        board_read: { project, issue: issue.number },
        issue: { ref: issue.ref, number: issue.number },
      })
    }),
  )

  it.live("C2/C6: any seat creates with host attribution but cannot update or move; requests do not move", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const board = yield* Board.Service
      yield* board.project({ key: "BTA", name: "Attribution", reason: "Start." })
      const made = yield* call(registry, toolIdentity, "board_issue", {
        project: "BTA", title: "Seat proposal", reason: "Found a gap.",
        writer: { kind: "owner", seat: "maestro" },
      })
      expect(made.type).not.toBe("error")
      const creation = (yield* board.activity("BTA")).find((entry) => entry.action === "issue.create")!
      expect(creation.actor).toBe("seat")
      expect(creation.after?.writer).toEqual({
        kind: "seat", seat: toolIdentity.agent, sessionID,
        messageID: toolIdentity.assistantMessageID, callID: "call-board_issue", model: null,
      })
      expect((yield* call(registry, toolIdentity, "board_issue", {
        project: "BTA", number: 1, title: "Hijacked", reason: "No.",
      }))).toEqual({ type: "error", value: "Only Maestro updates an existing issue; create a proposal or request a move instead." })
      expect((yield* call(registry, toolIdentity, "board_move", {
        project: "BTA", number: 1, stage: "building", reason: "Ready.",
      }))).toEqual({ type: "error", value: "Only Maestro moves issues; request a move instead." })
      expect((yield* call(registry, toolIdentity, "board_request_move", {
        project: "BTA", number: 1, stage: "building", reason: "Please dispatch.",
      })).type).not.toBe("error")
      expect((yield* board.snapshot("BTA")).issues[0]).toMatchObject({ title: "Seat proposal", stage: "backlog" })
      expect((yield* board.activity("BTA")).at(-1)).toMatchObject({
        actor: "seat", action: "issue.move.request", reason: "Please dispatch.", after: { requestedStage: "building" },
      })
      yield* call(registry, toolIdentity, "board_request_move", { project: "BTA", number: 1, stage: "shipped", reason: "Request only." })
      expect((yield* board.execution("BTA", 1)).receipts).toEqual([])
      expect((yield* board.snapshot("BTA")).issues[0].stage).toBe("backlog")
      yield* board.pause("BTA", {})
      expect(yield* call(registry, toolIdentity, "board_issue", { project: "BTA", title: "Paused proposal", reason: "Proposal." })).toEqual({
        type: "error", value: "BTA is paused by the owner; ask the owner to resume it. Movement requests are still accepted through board_request_move.",
      })
      expect((yield* call(registry, toolIdentity, "board_request_move", { project: "BTA", number: 1, stage: "ready", reason: "Request while paused." })).type).not.toBe("error")
      expect((yield* board.snapshot("BTA")).issues[0].stage).toBe("backlog")
      yield* board.resume("BTA")
      yield* call(registry, maestro, "board_issue", { project: "BTA", number: 1, seat: "backend", reason: "Assign." })
      expect((yield* board.activity("BTA")).find((entry) => entry.action === "issue.create")).toEqual(creation)
      yield* call(registry, maestro, "board_move", { project: "BTA", number: 1, stage: "ready", reason: "Admit." })
      const moved = (yield* board.activity("BTA")).findLast((entry) => entry.action === "issue.move")!
      yield* call(registry, toolIdentity, "board_request_move", { project: "BTA", number: 1, stage: "cut", reason: "Request, not a plan edit." })
      yield* board.undo("BTA", moved.id)
      expect((yield* board.snapshot("BTA")).issues[0].stage).toBe("backlog")
    }),
  )

  it.live("board_read without a project lists the projects and their keys", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const board = yield* Board.Service
      yield* board.project({ key: "BTP", name: "Listed", goal: "Find me.", reason: "Start." })
      const listed = yield* call(registry, maestro, "board_read", {})
      expect(listed.type).not.toBe("error")
      expect(JSON.stringify(listed)).toContain('"key":"BTP"')
      expect(JSON.stringify(listed)).toContain("Find me.")
      expect(yield* call(registry, toolIdentity, "board_read", {})).toEqual({
        type: "error",
        value: "The board tools belong to Maestro; ask Maestro to change the board.",
      })
    }),
  )

  it.live("C2: a creation captures the invoking turn's model and keeps it after reassignment", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const board = yield* Board.Service
      yield* board.project({ key: "BTM", name: "Model provenance", reason: "Start." })
      const model = { id: Model.ID.make("creation-model"), providerID: Provider.ID.make("creation-provider") }
      const made = yield* executeTool(registry, {
        sessionID, ...toolIdentity, model,
        call: { type: "tool-call", id: "call-creation-model", name: "board_issue", input: { project: "BTM", title: "Proposal", reason: "Found work." } },
      })
      expect(made.type).not.toBe("error")
      const before = (yield* board.execution("BTM", 1)).creator
      expect(before?.writer).toMatchObject({ seat: toolIdentity.agent, model, callID: "call-creation-model" })
      yield* call(registry, maestro, "board_issue", { project: "BTM", number: 1, seat: "backend", session: "ses_changed", reason: "Assign." })
      expect((yield* board.execution("BTM", 1)).creator).toEqual(before)
    }),
  )

  it.live("refuses every seat other than Maestro", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const refused = { type: "error", value: "The board tools belong to Maestro; ask Maestro to change the board." } as const
      expect(yield* call(registry, toolIdentity, "board_project", { key: "BTN", name: "Nope", reason: "Start." })).toEqual(refused)
      expect(yield* call(registry, toolIdentity, "board_read", { project: "BTN" })).toEqual(refused)
      const board = yield* Board.Service
      expect((yield* Effect.flip(board.snapshot("BTN")))._tag).toBe("Board.NotFoundError")
    }),
  )

  it.live("board_settings sets, reads back and clears the review settings", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const board = yield* Board.Service
      yield* board.project({ key: "BTR", name: "Review", reason: "Start." })
      expect((yield* board.snapshot("BTR")).project).toMatchObject({ reviewTier: null, reviewAcceptedUnavailable: [] })

      const set = yield* call(registry, maestro, "board_settings", {
        project: "BTR",
        review_tier: "deep",
        review_accepted_unavailable: ["regress", "sandbox-lane-x"],
        reason: "Pin the tier.",
      })
      expect(set.type).not.toBe("error")
      const project = (yield* board.snapshot("BTR")).project
      expect(project).toMatchObject({ reviewTier: "deep", reviewAcceptedUnavailable: ["regress", "sandbox-lane-x"] })
      expect(ReviewSettings.read(ReviewSettings.fromProject(project))).toEqual({
        tier: "deep",
        acceptedUnavailable: ["regress", "sandbox-lane-x"],
      })

      expect(
        yield* call(registry, maestro, "board_settings", {
          project: "BTR",
          review_accepted_unavailable: ["regress", "sandbox-lane-x"],
          reason: "Same list.",
        }),
      ).toEqual({ type: "error", value: "Nothing to change on BTR." })

      yield* board.settings("BTR", { review_tier: null, review_accepted_unavailable: null }, "owner")
      expect((yield* board.snapshot("BTR")).project).toMatchObject({ reviewTier: null, reviewAcceptedUnavailable: [] })
    }),
  )

  it.live("board_read shows a secret's label and never its value", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const board = yield* Board.Service
      yield* board.project({ key: "BTS", name: "Secrets", reason: "Start." })
      yield* board.issue({ project: "BTS", title: "Deploy", reason: "Plan." })
      yield* board.attach("BTS", 1, { kind: "secret", name: "Deploy token", value: SECRET })
      const read = JSON.stringify(yield* call(registry, maestro, "board_read", { project: "BTS", issue: 1 }))
      expect(read).toContain("Deploy token")
      expect(read).not.toContain(SECRET)
    }),
  )
})
