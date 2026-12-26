import { expect, test } from "bun:test"
import { createHash, randomUUID } from "node:crypto"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Cause, Effect, Exit, Schema } from "effect"
import { ToolCallPart, ToolOutput, ToolResultPart } from "@orchestra/llm"
import { readContextChunk } from "@orchestra/atlas-boundary/context"
import { RivetAtlas } from "@orchestra/core/rivet-atlas"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionMessage } from "@orchestra/core/session"
import { ContinuityArchive } from "../src/v2/archive"
import { ContinuityMaskingV2 } from "../src/v2/masking"
import { archiveDirectory } from "./fixture"

// This focused archive adapter fixture supplies an explicitly trusted host proof of a canonical typed result.
// The separate real CLI/Board behavior fixture independently exercises actual native execution and journal authority.
const fixture = <A, E>(run: (setup: {
  readonly request: RivetAtlas.ExportRequest
  readonly chunk: ContinuityArchive.Chunk
  readonly source: RivetAtlas.ProvenTool
  readonly root: string
  readonly archive: string
}) => Effect.Effect<A, E>) => Effect.gen(function* () {
  const id = "ses_rivet_fixture_" + randomUUID().replaceAll("-", "")
  const root = yield* Effect.acquireRelease(Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), "rivet-export-fixture-"))),
    (dir) => Effect.promise(() => fs.rm(dir, { recursive: true, force: true })))
  const archive = archiveDirectory(id)
  yield* Effect.addFinalizer(() => Effect.promise(() => fs.rm(archive, { recursive: true, force: true })))
  const grant: RivetAtlas.Grant = {
    projectId: "prj_rivet_fixture", repo: "acme/rivet", taskId: "RIVET-1", attempt: 1, member: "backend", sessionId: id,
  }
  yield* Effect.acquireRelease(Effect.sync(() => {
    const old = process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
    process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = JSON.stringify(grant)
    return old
  }), (old) => Effect.sync(() => {
    if (old === undefined) delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
    else process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT = old
  }))
  const tool = Schema.decodeUnknownSync(SessionMessage.AssistantTool)({
    type: "tool", id: "call_fixture", name: "read", time: { created: 1 },
    state: { status: "completed", input: { path: "fixture.txt" },
      content: [{ type: "text", text: "Synthetic canonical source\n" + "bounded UTF-8 café\n".repeat(300) }],
      structured: {} },
  })
  if (tool.state.status !== "completed") return yield* Effect.die("fixture tool not completed")
  const source = { messageID: "msg_fixture", tool }
  const call = ToolCallPart.make({ id: tool.id, name: tool.name, input: tool.state.input })
  const result = ToolResultPart.make({ id: tool.id, name: tool.name,
    result: ToolOutput.toResultValue({ structured: tool.state.structured, content: tool.state.content }) })
  const chunks = ContinuityMaskingV2.chunks(id, { messageID: source.messageID, call, result, saved: 0 })
  expect(chunks).toHaveLength(1)
  const chunk = chunks[0]!
  yield* ContinuityArchive.publish(id, chunks)
  yield* ContinuityArchive.writeMasks(id, [[tool.id, chunk.id]])
  const request: RivetAtlas.ExportRequest = {
    root, grant, location: { directory: AbsolutePath.make(root) }, at: "2026-10-28T10:00:00.000Z",
    current: Effect.succeed(true), source: (id) => Effect.succeed(id === tool.id ? source : undefined),
  }
  return yield* run({ request, chunk, source, root, archive })
}).pipe(Effect.scoped)

test.skipIf(process.platform === "win32")("exact bounded archive export retains verified native bytes and is idempotent", () =>
  Effect.runPromise(fixture(({ request, chunk }) => Effect.gen(function* () {
    const first = yield* ContinuityArchive.exportTo(request)
    expect(first).toMatchObject({ status: "exported", appended: 3, references: 1, bytes: chunk.bytes })
    if (first.status !== "exported") return yield* Effect.die("exact export missing")
    expect(Object.hasOwn(first, "reason")).toBe(false)
    expect(first.files.map((file) => file.path).toSorted()).toEqual([
      ".atlas/blobs/" + chunk.id.slice(0, 2) + "/" + chunk.id,
      ".atlas/members/" + request.grant.member + "/context/" + request.grant.sessionId + ".jsonl",
    ].toSorted())
    // Independent physical readback oracle for both actual adapter proofs.
    for (const proof of first.files) {
      const actual = yield* Effect.promise(() => fs.readFile(path.join(request.root, proof.path)))
      const header = "blob " + actual.byteLength + "\0"
      expect(proof.bytes).toBe(actual.byteLength)
      expect(proof.gitSHA1).toBe(createHash("sha1").update(header).update(actual).digest("hex"))
      expect(proof.gitSHA256).toBe(createHash("sha256").update(header).update(actual).digest("hex"))
    }
    const landed = readContextChunk(request.root, request.grant.member, request.grant.sessionId, chunk.id)
    expect(landed?.markdown).toBe(chunk.markdown)
    const again = yield* ContinuityArchive.exportTo(request)
    expect(again).toMatchObject({ status: "exported", appended: 0, references: 1, bytes: chunk.bytes })
    if (again.status !== "exported") return yield* Effect.die("idempotent export missing")
    expect(again.files).toEqual(first.files)
    expect(readContextChunk(request.root, request.grant.member, "ses_wrong", chunk.id)).toBeUndefined()
  }))))

for (const [fault, reason] of [
  ["foreign-source", "source-proof-mismatch"], ["missing-source", "source-proof-mismatch"],
  ["orphan", "archive-invalid"], ["corrupt", "archive-invalid"], ["partial-missing", "archive-invalid"],
  ["absent", "archive-empty"], ["empty-masks", "archive-empty"], ["metadata-cap", "archive-limit"],
  ["authority-denied", "authority-unavailable"], ["revoked", "authority-unavailable"],
] as const) {
  test.skipIf(process.platform === "win32")("bounded archive export abstains without writing on " + fault, () =>
    Effect.runPromise(fixture(({ request, source, chunk, root, archive }) => Effect.gen(function* () {
      let candidate = request
      if (fault === "foreign-source") candidate = { ...request, source: () => Effect.succeed({ ...source, messageID: "msg_other" }) }
      if (fault === "missing-source") candidate = { ...request, source: () => Effect.succeed(undefined) }
      if (fault === "orphan") yield* Effect.promise(() => fs.writeFile(path.join(archive, "unindexed.md"), "orphan", { mode: 0o600 }))
      if (fault === "corrupt") yield* Effect.promise(() => fs.writeFile(path.join(archive, chunk.id + ".md"), chunk.markdown + "edited"))
      if (fault === "partial-missing") yield* Effect.promise(() => fs.unlink(path.join(archive, "index.json")))
      if (fault === "absent") yield* Effect.promise(() => fs.rm(archive, { recursive: true, force: true }))
      if (fault === "empty-masks") yield* ContinuityArchive.writeMasks(request.grant.sessionId, [])
      if (fault === "metadata-cap") yield* Effect.promise(() => fs.writeFile(path.join(archive, "index.json"), "x".repeat(RivetAtlas.MAX_METADATA_BYTES + 1)))
      if (fault === "authority-denied") candidate = { ...request, current: Effect.succeed(false),
        source: () => Effect.die("source acquisition is forbidden without current authority") }
      if (fault === "revoked") candidate = { ...request, source: () => Effect.sync(() => {
        delete process.env.ORCHESTRA_RIVET_ATLAS_CONTEXT
        return source
      }) }
      expect(yield* ContinuityArchive.exportTo(candidate)).toEqual({ status: "skipped", reason })
      expect(yield* Effect.promise(() => fs.readdir(root))).toEqual([])
    }))))
}

test.skipIf(process.platform === "win32")("authorization lost after actual boundary publication returns error, not a harmless skip", () =>
  Effect.runPromise(fixture(({ request, root }) => Effect.gen(function* () {
    // This callback represents the host's live current check: a fixture changes authority at the publication boundary.
    // The exclusive Board scratch owner must discard this written scratch; the archive adapter must not return success.
    const current = Effect.promise(async () => !(await fs.readdir(root)).includes(".atlas"))
    const exit = yield* ContinuityArchive.exportTo({ ...request, current }).pipe(Effect.exit)
    expect(Exit.isFailure(exit)).toBe(true)
    if (Exit.isFailure(exit)) expect(Cause.findErrorOption(exit.cause)).toMatchObject({ _tag: "Some", value: {
      _tag: "RivetAtlasExportError", reason: "archive-export-authorization-changed",
    } })
    expect(yield* Effect.promise(() => fs.readdir(root))).toContain(".atlas")
  }))))

test.skipIf(process.platform !== "win32")("stage-one Windows private export abstains before host/source acquisition", () =>
  Effect.runPromise(fixture(({ request }) => Effect.gen(function* () {
    const result = yield* ContinuityArchive.exportTo({ ...request, current: Effect.die("Windows must not acquire host proof"),
      source: () => Effect.die("Windows must not acquire source") })
    expect(result).toEqual({ status: "skipped", reason: "unsupported-platform" })
  }))))
