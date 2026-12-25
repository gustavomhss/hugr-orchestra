import { constants, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { beforeEach, describe, expect, test } from "bun:test"
import { DateTime, Effect, Layer } from "effect"
import { ToolCallPart, ToolOutput, ToolResultPart } from "@orchestra/llm"
import { exportContext } from "@orchestra/atlas-boundary/context"
import { AgentV2 } from "@orchestra/core/agent"
import { Config } from "@orchestra/core/config"
import { Database } from "@orchestra/core/database/database"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Location } from "@orchestra/core/location"
import { ModelV2 } from "@orchestra/core/model"
import { PermissionV2 } from "@orchestra/core/permission"
import { Project } from "@orchestra/core/project"
import { ProviderV2 } from "@orchestra/core/provider"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionHistory, SessionMessage, SessionV2 } from "@orchestra/core/session"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ContinuityArchive } from "../src/v2/archive"
import { ContinuityMaskingV2 } from "../src/v2/masking"
import { ContinuityStrategy } from "../src/v2/strategy"
import { ContinuityTools } from "../src/v2/tools"
import { archiveDirectory, config, permission, run, seed, store } from "./fixture"

const sessionID = SessionV2.ID.make("ses_tools")
const assertions: PermissionV2.AssertInput[] = []
let entries = config({})
// Real prior-session repository data must never escape into an ordinary current-session recall.
const repo = AbsolutePath.make(mkdtempSync(path.join(tmpdir(), "continuity-bundle-")))

const it = run(
  AppNodeBuilder.build(
    LayerNode.group([
      Database.node,
      ToolRegistry.node,
      ToolRegistry.toolsNode,
      ContinuityStrategy.stateNode,
      ContinuityTools.toolsNode,
    ]),
    [
      [PermissionV2.node, permission(assertions)],
      [Config.node, Layer.succeed(Config.Service, Config.Service.of({ entries: () => Effect.succeed(entries) }))],
      [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
      [Location.node, Layer.succeed(Location.Service, { directory: repo, project: { id: Project.ID.global, directory: repo } })],
    ],
  ),
)

const created = DateTime.makeUnsafe(1)
const history: SessionMessage.Message[] = [
  SessionMessage.User.make({ id: SessionMessage.ID.make("msg_user"), type: "user", text: "find the bug", time: { created } }),
  SessionMessage.Assistant.make({
    id: SessionMessage.ID.make("msg_assistant"),
    type: "assistant",
    agent: "build",
    model: { id: ModelV2.ID.make("m"), providerID: ProviderV2.ID.make("fake") },
    time: { created },
    content: [
      { type: "text", id: "txt_1", text: "Looking at the logs." },
      {
        type: "tool",
        id: "call_logs",
        name: "bash",
        state: {
          status: "completed",
          input: { command: "cat app.log" },
          content: [{ type: "text", text: "ERROR deadlock in scheduler" }],
          structured: {},
        },
        time: { created },
      },
    ],
  }),
]

const call = (name: string, input: Record<string, unknown>) =>
  Effect.gen(function* () {
    const registry = yield* ToolRegistry.Service
    const materialized = yield* registry.materialize()
    const settlement = yield* materialized.settle({
      sessionID,
      agent: AgentV2.ID.make("build"),
      assistantMessageID: SessionMessage.ID.make("msg_caller"),
      call: { type: "tool-call", id: `call_${name}`, name, input },
    })
    return settlement.result
  })

const recall = (input: Record<string, unknown>) =>
  call(ContinuityTools.RECALL, input).pipe(
    Effect.map((result) => {
      expect(result.type).toBe("text")
      return JSON.parse(String(result.value))
    }),
  )

const seeded = Effect.gen(function* () {
  yield* seed(sessionID)
  yield* Effect.forEach(history, (message, index) => store(message, index + 1, sessionID))
})

describe("ContinuityTools", () => {
  beforeEach(() => {
    assertions.length = 0
    entries = config({})
  })

  test("registers both tools and asserts permission from the tool call", () =>
    it(
      Effect.gen(function* () {
        const registry = yield* ToolRegistry.Service
        const names = (yield* registry.materialize()).definitions.map((definition) => definition.name)
        expect(names).toEqual(expect.arrayContaining([ContinuityTools.RECALL, ContinuityTools.COMPACT]))
        yield* seeded
        yield* recall({ query: "deadlock" })
        expect(assertions).toMatchObject([
          { action: "context_recall", sessionID, source: { type: "tool", messageID: "msg_caller", callID: "call_context_recall" } },
        ])
      }),
    ))

  test("looks up stored messages, parts and aliases", () =>
    it(
      Effect.gen(function* () {
        yield* seeded
        const message = yield* recall({ message_id: "msg_assistant" })
        expect(message).toMatchObject({ status: "found", source: { message_id: "msg_assistant" }, complete: true })
        expect(JSON.parse(message.content).content).toHaveLength(2)
        const part = yield* recall({ message_id: "msg_assistant", part_id: "call_logs" })
        expect(JSON.parse(part.content)).toMatchObject({ id: "call_logs", state: { input: { command: "cat app.log" } } })
        expect(yield* recall({ reference: "t1" })).toMatchObject({ source: { message_id: "msg_assistant", part_id: "call_logs" } })
        expect(JSON.parse((yield* recall({ reference: "u1" })).content)).toMatchObject({ text: "find the bug" })
        expect(JSON.parse((yield* recall({ reference: "a1" })).content)).toMatchObject({ id: "msg_assistant" })
        expect(yield* recall({ reference: "t9" })).toEqual({ status: "unavailable", source: { reference: "t9" }, reason: "missing" })
        const paged = yield* recall({ message_id: "msg_assistant", offset: 10, limit: 20 })
        expect(paged).toMatchObject({ offset: 10, next_offset: 30, complete: false })
        expect(paged.content).toHaveLength(20)
      }),
    ))

  test("searches the stored history newest first", () =>
    it(
      Effect.gen(function* () {
        yield* seeded
        expect(yield* recall({ query: "DEADLOCK" })).toMatchObject({
          status: "found",
          matches: [{ source: { message_id: "msg_assistant", part_id: "call_logs" }, field: "tool.output" }],
        })
        expect(yield* recall({ query: "absent" })).toMatchObject({ status: "not_found", matches: [] })
      }),
    ))

  test("reads, lists and searches the archive", () =>
    it(
      Effect.gen(function* () {
        const chunks = ContinuityArchive.chunks(sessionID, "msg_assistant", "assistant", "scheduler deadlock trace")
        yield* ContinuityArchive.publish(sessionID, chunks)
        const id = chunks[0].id
        const found = yield* recall({ reference: id })
        expect(found).toMatchObject({ status: "found", source: { reference: id }, complete: true })
        expect(found.content).toContain("scheduler deadlock trace")
        expect(yield* recall({ archive_list: true })).toMatchObject({ status: "found", total: 1, references: [{ id }] })
        expect(yield* recall({ archive_query: "deadlock trace" })).toMatchObject({ total: 1, references: [{ id }] })
        expect(yield* recall({ archive_query: "trace scheduler", match: "terms" })).toMatchObject({
          total: 1,
          references: [{ id }],
        })
        expect(yield* recall({ archive_query: "deadlock", role: "user" })).toMatchObject({ status: "not_found", total: 0 })
      }),
    ))

  test("refuses even an existing same-seat predecessor reference when export is supported; only same-session local bytes are recalled", () =>
    it(
      Effect.gen(function* () {
        const predecessor = "ses_predecessor"
        const [chunk] = ContinuityArchive.chunks(predecessor, "msg_assistant", "assistant", "committed handover notes")
        const publishPredecessor = () => exportContext(repo, "build", predecessor, { references: [chunk], masks: [] }, {
          commit: true,
          at: "2026-10-28T10:00:00.000Z",
        })
        if (process.platform === "win32" || !constants.O_NOFOLLOW) {
          // The private Atlas publication port intentionally fails closed here; do not fabricate a landed proof.
          const atlas = path.join(repo, ".atlas")
          expect(existsSync(atlas)).toBe(false)
          expect(publishPredecessor).toThrow(/^private context publication is unavailable on this platform(?![\s\S])/)
          expect(existsSync(atlas)).toBe(false)
        } else {
          publishPredecessor()
          // A real persisted predecessor blob exists, not a guessed/missing negative fixture.
          expect(readFileSync(path.join(repo, ".atlas", "blobs", chunk.id.slice(0, 2), chunk.id), "utf8")).toBe(chunk.markdown)
        }
        expect(yield* recall({ reference: chunk.id })).toEqual({ status: "unavailable", source: { reference: chunk.id }, reason: "missing" })

        // Both platforms also prove refusal against actual foreign local archive bytes and canonical metadata.
        // This is only the synthetic test's per-Session data directory, not Atlas publication or authority.
        yield* ContinuityArchive.publish(predecessor, [chunk])
        expect(yield* ContinuityArchive.list(predecessor)).toContainEqual({
          id: chunk.id, title: chunk.title, first: chunk.first, last: chunk.last, bytes: chunk.bytes,
        })
        expect(yield* ContinuityArchive.read(predecessor, chunk.id)).toEqual(chunk)
        expect(yield* recall({ reference: chunk.id })).toEqual({ status: "unavailable", source: { reference: chunk.id }, reason: "missing" })
        const local = ContinuityArchive.chunks(sessionID, "msg_same_session", "assistant", "same-session retained source")[0]
        yield* ContinuityArchive.publish(sessionID, [local])
        const found = yield* recall({ reference: local.id })
        expect(found).toMatchObject({ status: "found", source: { reference: local.id }, bytes: local.bytes, complete: true })
        expect(found.content).toBe(local.markdown)
        expect(yield* recall({ reference: "f".repeat(64) })).toMatchObject({ status: "unavailable", reason: "missing" })
      }),
    ))

  test("recalls exactly one parallel native call's multi-chunk series with truthful fragment fallback", () =>
    it(Effect.gen(function* () {
      yield* seed(sessionID)
      const source = SessionMessage.Assistant.make({
        id: SessionMessage.ID.make("msg_parallel_archive"), type: "assistant", agent: "build",
        model: { id: ModelV2.ID.make("m"), providerID: ProviderV2.ID.make("fake") }, time: { created },
        content: ["first", "second"].map((kind) => ({
          type: "tool" as const, id: "call_" + kind, name: "bash", time: { created },
          state: { status: "completed" as const, input: { command: kind }, structured: {},
            content: [{ type: "text" as const, text: (kind + " café😀\n").repeat(3_200) }] },
        })),
      })
      yield* store(source, 100, sessionID)
      // A historical call ID can be reused in a different assistant
      // message. It cannot replace the exact source row or first hash.
      const repeated = SessionMessage.Assistant.make({ ...source,
        id: SessionMessage.ID.make("msg_other_same_call"), content: [{
          type: "tool", id: "call_first", name: "bash", time: { created }, state: {
            status: "completed", input: { command: "unrelated" }, structured: {},
            content: [{ type: "text", text: "other source must not appear" }],
          },
        }] })
      yield* store(repeated, 102, sessionID)
      const db = (yield* Database.Service).db
      expect((yield* SessionHistory.loadAssistantBounded(db, sessionID, source.id))?.id).toBe(source.id)
      expect(yield* SessionHistory.loadAssistantBounded(db, SessionV2.ID.make("ses_other"), source.id)).toBeUndefined()
      const groups = source.content.flatMap((part) => part.type === "tool" && part.state.status === "completed" ? [{
        id: part.id, chunks: ContinuityMaskingV2.chunks(sessionID, { messageID: source.id,
          call: ToolCallPart.make({ name: part.name, id: part.id, input: part.state.input }),
          result: ToolResultPart.make({ name: part.name, id: part.id,
            result: ToolOutput.toResultValue({ structured: part.state.structured, content: part.state.content }) }),
          saved: 0 }),
      }] : [])
      expect(groups).toHaveLength(2)
      expect(groups.every((group) => group.chunks.length > 1)).toBe(true)
      yield* ContinuityArchive.publish(sessionID, groups.flatMap((group) => group.chunks), groups.map((group) => group.chunks))
      yield* ContinuityArchive.writeMasks(sessionID, groups.map((group) => [group.id, group.chunks[0]!.id] as const))
      for (const group of groups) {
        const reference = group.chunks[0]!.id
        const expected = group.chunks.map((chunk) => chunk.markdown).join("")
        let cursor = 0
        let joined = ""
        let pages = 0
        const started = performance.now()
        for (let index = 0; index < 128; index++) {
          const result = yield* recall({ reference, offset: cursor, limit: 8000 })
          expect(result).toMatchObject({ status: "found", extent: "archived_markdown_series", offset: cursor,
            total_chars: expected.length, fragments: group.chunks.length, stored: { message_id: source.id, part_id: group.id } })
          expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(8000)
          joined += result.content
          pages++
          if (result.complete) break
          expect(result.next_offset).toBeGreaterThan(cursor)
          cursor = result.next_offset
        }
        expect(joined).toBe(expected)
        console.log("rivet-recall-series-proof", JSON.stringify({ fragments: group.chunks.length, pages,
          archivedBytes: Buffer.byteLength(expected), pageLoopMs: performance.now() - started }))
      }
      // Existing IDs remain individually addressable even if the complete
      // sequence cannot be proven; never label a first chunk as all output.
      const first = groups[0]!
      const suffix = first.chunks[1]!
      expect(yield* recall({ reference: suffix.id, limit: 20 })).toMatchObject({
        extent: "archived_markdown_fragment", fragment: 2, series_complete: false, complete: false })
      yield* Effect.sync(() => writeFileSync(path.join(archiveDirectory(sessionID), suffix.id + ".md"), "corrupted"))
      expect(yield* recall({ reference: first.chunks[0]!.id, limit: 20 })).toMatchObject({
        extent: "archived_markdown_fragment", series_complete: false, stored: { message_id: source.id, part_id: first.id } })
      const original = yield* recall({ message_id: source.id, part_id: first.id, limit: 100 })
      expect(original).toMatchObject({ status: "found", source: { message_id: source.id, part_id: first.id } })
      yield* Effect.sync(() => writeFileSync(path.join(archiveDirectory(sessionID), suffix.id + ".md"), suffix.markdown))
    })))

  test("oversized UTF-8 source rows and wrong message types never prove a complete archived series", () =>
    it(Effect.gen(function* () {
      yield* seed(sessionID)
      const content = "bounded historical output; ".repeat(2_000)
      const tool = { type: "tool" as const, id: "call_large_row", name: "bash", time: { created },
        state: { status: "completed" as const, input: {}, structured: {},
          content: [{ type: "text" as const, text: content }] } }
      const source = SessionMessage.Assistant.make({ id: SessionMessage.ID.make("msg_oversized_series"), type: "assistant",
        agent: "build", model: { id: ModelV2.ID.make("m"), providerID: ProviderV2.ID.make("fake") },
        time: { created }, content: [tool, { type: "text", id: "txt_large", text: "é".repeat(1_100_000) }] })
      const user = SessionMessage.User.make({ id: SessionMessage.ID.make("msg_not_assistant"), type: "user", text: "test", time: { created } })
      yield* store(source, 103, sessionID)
      yield* store(user, 104, sessionID)
      const db = (yield* Database.Service).db
      expect(yield* SessionHistory.loadAssistantBounded(db, sessionID, source.id)).toBeUndefined()
      expect(yield* SessionHistory.loadAssistantBounded(db, sessionID, user.id)).toBeUndefined()
      const chunks = ContinuityMaskingV2.chunks(sessionID, { messageID: source.id,
        call: ToolCallPart.make({ id: tool.id, name: tool.name, input: tool.state.input }),
        result: ToolResultPart.make({ id: tool.id, name: tool.name, result: content, resultType: "text" }), saved: 0 })
      expect(chunks.length).toBeGreaterThan(1)
      yield* ContinuityArchive.publish(sessionID, chunks, [chunks])
      yield* ContinuityArchive.writeMasks(sessionID, [[tool.id, chunks[0]!.id]])
      const response = yield* recall({ reference: chunks[0]!.id, limit: 40 })
      expect(response).toMatchObject({ status: "found", extent: "archived_markdown_fragment", series_complete: false })
      expect(response.stored).toBeUndefined()
    })))

  test("refuses a deduplicated parallel-call suffix before publishing a falsely contiguous series", () =>
    it(Effect.gen(function* () {
      const groups = ["call_a", "call_b"].map((id) => ContinuityMaskingV2.chunks(sessionID, {
        messageID: "msg_parallel_duplicate", call: ToolCallPart.make({ id, name: "bash", input: {} }),
        result: ToolResultPart.make({ id, name: "bash", result: "same".repeat(14_000), resultType: "text" }), saved: 0 }))
      expect(groups[0]![0]!.id).not.toBe(groups[1]![0]!.id)
      expect(groups[0]![1]!.id).toBe(groups[1]![1]!.id)
      const result = yield* ContinuityArchive.publish(sessionID, groups.flat(), groups).pipe(
        Effect.map(() => "published"), Effect.catch((error) => Effect.succeed(error.reason)))
      expect(result).toBe("archive-series-ambiguous")
      const refs = yield* ContinuityArchive.list(sessionID)
      expect(refs.some((ref) => ref.first === "msg_parallel_duplicate")).toBe(false)
    })))

  test("single-index archive search returns truthful paged matches at 8/16/32/64 entries", () =>
    it(Effect.gen(function* () {
      for (const count of [8, 16, 32, 64]) {
        const marker = "searchscale" + count
        const values = Array.from({ length: count }, (_, n) =>
          ContinuityArchive.chunks(sessionID, "msg_" + marker + "_" + n, "assistant", marker + " item " + n)[0]!)
        yield* ContinuityArchive.publish(sessionID, values)
        let offset = 0
        let pages = 0
        const started = performance.now()
        const seen: string[] = []
        for (let index = 0; index < count; index++) {
          const result = yield* recall({ archive_query: marker, match: "terms", role: "assistant", offset, limit: 5 })
          expect(result.total).toBe(count)
          seen.push(...result.references.map((ref: { id: string }) => ref.id))
          pages++
          if (result.complete) break
          expect(result.next_offset).toBeGreaterThan(offset)
          offset = result.next_offset
        }
        expect(seen.toSorted()).toEqual(values.map((value) => value.id).toSorted())
        console.log("rivet-recall-search-proof", JSON.stringify({ matches: count, pages, pageLoopMs: performance.now() - started }))
      }
    })))

  test("search verifies the actual body role before excluding a mismatched indexed descriptor", () =>
    it(Effect.gen(function* () {
      const source = "msg_role_consistency"
      const chunk = ContinuityArchive.chunks(sessionID, source, "assistant", "roleconsistency marker")[0]!
      yield* ContinuityArchive.publish(sessionID, [chunk])
      expect(yield* recall({ archive_query: "roleconsistency", role: "assistant" })).toMatchObject({ status: "found", total: 1 })
      const file = path.join(archiveDirectory(sessionID), "index.json")
      const original = readFileSync(file, "utf8")
      const manifest = JSON.parse(original) as { references: { id: string; title: string }[] }
      const ref = manifest.references.find((item) => item.id === chunk.id)!
      ref.title = `user message ${source} (continuation 1/1)`
      yield* Effect.sync(() => writeFileSync(file, JSON.stringify(manifest) + "\n"))
      const result = yield* recall({ archive_query: "roleconsistency", role: "assistant" }).pipe(
        Effect.ensuring(Effect.sync(() => writeFileSync(file, original))))
      expect(result).toEqual({ status: "unavailable", reason: "archive-descriptor-mismatch" })
    })))

  test("stored media lookup is labeled metadata, not recovered pixels", () =>
    it(Effect.gen(function* () {
      yield* seed(sessionID)
      const source = SessionMessage.Assistant.make({ id: SessionMessage.ID.make("msg_media_archive"), type: "assistant", agent: "build",
        model: { id: ModelV2.ID.make("m"), providerID: ProviderV2.ID.make("fake") }, time: { created },
        content: [{ type: "tool", id: "call_media", name: "screenshot", time: { created }, state: {
          status: "completed", input: {}, structured: {}, content: [{ type: "file", mime: "image/png", uri: "data:image/png;base64,AAAA" },
            { type: "text", text: "data: literal text stays available" }] } }] })
      yield* store(source, 101, sessionID)
      const page = yield* recall({ message_id: source.id, part_id: "call_media" })
      expect(page).toMatchObject({ status: "found", extent: "stored_json_metadata", media_omitted: true, complete: true })
      expect(page.content).not.toContain("data:image/png;base64,AAAA")
      expect(page.content).toContain("data: literal text stays available")
    })))

  test("scrubs credential shapes before a chunk is hashed", () => {
    const secret = "AKIA" + "IOSFODNN7EXAMPLE"
    const [chunk] = ContinuityArchive.chunks(sessionID, "msg_assistant", "assistant", `key ${secret}`)
    expect(chunk.markdown).not.toContain(secret)
    expect(chunk.id).toBe(ContinuityArchive.hash(chunk.markdown))
  })

  test("refuses ambiguous input", () =>
    it(
      Effect.gen(function* () {
        expect(yield* call(ContinuityTools.RECALL, { query: "x", archive_list: true })).toEqual({
          type: "error",
          value: "Give exactly one of message_id, query, reference, archive_query, archive_list; got 2",
        })
      }),
    ))

  test("context_compact requests a compaction for the next turn", () =>
    it(
      Effect.gen(function* () {
        const result = yield* call(ContinuityTools.COMPACT, {})
        expect(String(result.value)).toStartWith("Compaction requested")
        expect((yield* ContinuityStrategy.Service).session(sessionID).requested).toBe(true)
        expect(assertions).toMatchObject([{ action: "context_compact", sessionID }])
      }),
    ))

  test("context_compact reports disabled continuity", () => {
    entries = config({ continuity: { enabled: false } })
    return it(
      Effect.gen(function* () {
        expect((yield* call(ContinuityTools.COMPACT, {})).value).toBe("Rivet is disabled for this project.")
        expect((yield* ContinuityStrategy.Service).session(sessionID).requested).toBe(false)
      }),
    )
  })
})
