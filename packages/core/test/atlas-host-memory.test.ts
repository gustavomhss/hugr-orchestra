import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createNativeMemory } from "@orchestra/atlas-boundary/native-memory"
import { appendAttempt } from "@orchestra/atlas-boundary/record-log"
import { exportContext } from "@orchestra/atlas-boundary/context"
import { compareWorkspaceImpact, inspectCapturedMemoryRecord, readDigest } from "@orchestra/atlas-boundary/surface"
import type { AtlasHostExecuteInput, AtlasHostPreview, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { Session } from "@orchestra/schema/session"
import { SessionMessage } from "@orchestra/schema/session-message"
import { Effect, Schema } from "effect"
import { prepareMemory } from "../src/atlas-host-memory"
import type { MemoryPrepared } from "../src/atlas-host-memory"
import { hostStore } from "../src/atlas-host-store"
import { attachImpactHistory } from "../src/atlas-impact-history"
import { AppProcess } from "../src/process"
import { LayerNode } from "../src/effect/layer-node"
import { ChildProcess } from "effect/unstable/process"
import { expectSpawn } from "./fixture/omni-expect"

const projectId = "atlas-memory-fixture"
const member = "backend"
const taskId = "AT2-42"
const entry = (label: string) => ({ taskId, attempted: [`attempt ${label}`], failedWith: [], stoppedAt: label, lesson: `lesson ${label}` })
const checkpointInput = { kind: "resume" as const, mode: "origin-bound" as const, member, taskId, expectedManifestId: "unused-by-native-resolver" }

async function fixture(run: (input: Awaited<ReturnType<typeof setup>>) => Promise<void>) {
  const root = await mkdtemp(path.join(tmpdir(), "atlas-origin-fixture-"))
  try { await run(await setup(root)) } finally { await rm(root, { recursive: true, force: true }) }
}
async function setup(root: string) {
  // This scanner fixture isolates secret-scanner availability. Native validation, event IDs and durable logs are real.
  const scanner = path.join(root, "clean-scanner")
  await writeFile(scanner, "#!/bin/sh\n/bin/cat >/dev/null\nexit 0\n")
  await chmod(scanner, 0o755)
  const histories = new Map<string, SessionMessage.Message[]>()
  const memory = createNativeMemory({ storage: { projectID: projectId, root }, source: { worktree: root, revision: "fixture-revision" },
    memoryOwner: member, execution: { actor: { memberId: member, projectId, sessionId: "ses_fixture" }, executionSessionID: "ses_fixture" },
    unit: { kind: "task", id: taskId }, scanner: { name: "gitleaks", command: scanner } })
  const add = (n: number, label: string, ref?: { kind: "file"; qualifiedPath: string; subtreeHash: string }) => {
    const payload = { ...entry(label), ...(ref ? { ref } : {}) }
    const captured = inspectCapturedMemoryRecord({ owner: member, kind: "task", entry: payload })
    if (!captured || captured.record.kind !== "task" || !("taskId" in captured.record.entry))
      throw new Error("native captured task record fixture refused")
    const written = memory.write(captured.record.entry)
    if (!written.ok) throw new Error(`native fixture refused: ${JSON.stringify(written)}`)
    const sessionID = `ses_attempt_${n}`
    const first = `msg_attempt_${n}_start`
    const last = `msg_attempt_${n}_checkpoint`
    const callID = `call_attempt_${n}`
    histories.set(sessionID, [
      Schema.decodeUnknownSync(SessionMessage.Message)({ type: "user", id: first, time: { created: 0 }, text: `work ${label}` }),
      Schema.decodeUnknownSync(SessionMessage.Message)({ type: "assistant", id: last, time: { created: 1 }, agent: member,
        model: { id: "fixture", providerID: "fixture" }, content: [{ type: "tool", id: callID, name: "atlas_memory_emit", time: { created: 1 },
          state: { status: "completed", input: { entry: payload }, content: [], structured: { atlasMemory: {
            schema: "atlas-memory-receipt-v1", op: "emit", outcome: "admitted", ref: written.ref,
            binding: { projectID: projectId, memoryOwner: member, sessionID, root, callID, assistantMessageID: last },
          } } } }] }),
    ])
    attempt(n, sessionID)
    archive(sessionID, first, last, `Historical context ${label}`)
    return { ...written, sessionID, first, last }
  }
  const attempt = (n: number, session: string) => appendAttempt(root, taskId, n, {
    seat: member, session, engine: "orchestra", model: "fixture", tokensIn: 0, tokensOut: 0, tokensCache: 0,
    toolUses: 1, wallTime: 1, retries: 0, reworks: 0, gates: [], verdict: "checkpoint",
    transcriptSha: readDigest(session) as Parameters<typeof appendAttempt>[3]["transcriptSha"],
  }, { at: `2026-11-01T00:00:${String(n).padStart(2, "0")}.000Z`, redact: false })
  const archive = (session: string, first: string, last: string, markdown: string) => exportContext(root, member, session, {
    references: [{ id: createHash("sha256").update(markdown).digest("hex"), title: "Archived work", first, last,
      bytes: Buffer.byteLength(markdown), markdown }], masks: [],
  }, { commit: true, at: "2026-11-01T01:00:00.000Z" })
  const services = { sessions: {
    get: (id: Session.ID) => Effect.succeed(Schema.decodeUnknownSync(Session.Info)({
      id, projectID: projectId, agent: member, location: { directory: root }, title: "Fixture attempt", cost: 0,
      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }, time: { created: 0, updated: 0 },
    })),
    messages: (input: { sessionID: Session.ID }) => Effect.succeed(histories.get(input.sessionID) ?? []),
  } }
  return { root, memory, histories, add, attempt, archive, services, binding: { root, projectId, revision: "fixture-revision" } }
}

test.skipIf(process.platform === "win32")("two attempts preserve distinct checkpoint folds and contexts after later memory", () => fixture(async (f) => {
  const one = f.add(1, "first")
  const two = f.add(2, "second")
  expect(f.memory.write(entry("later" )).ok).toBe(true)
  const a = await Effect.runPromise(prepareMemory(f.services, f.binding, { ...checkpointInput, eventId: one.ref.eventId }))
  const b = await Effect.runPromise(prepareMemory(f.services, f.binding, { ...checkpointInput, eventId: two.ref.eventId }))
  expect(a.state).toBe("ready")
  expect(b.state).toBe("ready")
  if (a.state !== "ready" || b.state !== "ready") throw new Error("origin proof failed")
  expect(a.origin).toMatchObject({ attempt: 1, previousSessionId: one.sessionID, eventId: one.ref.eventId })
  expect(b.origin).toMatchObject({ attempt: 2, previousSessionId: two.sessionID, eventId: two.ref.eventId })
  expect(a.prompt).toContain("Historical context first")
  expect(a.prompt).not.toContain("Historical context second")
  expect(a.prompt).not.toContain("lesson later")
  expect(b.prompt).toContain("Historical context second")
  expect(a.memoryManifestId).not.toBe(b.memoryManifestId)
  const current = await Effect.runPromise(prepareMemory(f.services, f.binding, { ...checkpointInput, mode: "current-memory" }))
  expect(current.state === "ready" && current.prompt).toContain("lesson later")
  expect(current.state === "ready" && current.origin.attempt).toBeNull()
}))

test.skipIf(process.platform === "win32")("origin mode blocks absent and ambiguous links without switching memory modes", () => fixture(async (f) => {
  const one = f.add(1, "first")
  expect(await Effect.runPromise(prepareMemory(f.services, f.binding, checkpointInput)))
    .toMatchObject({ state: "blocked", reason: "checkpoint-event-required" })
  f.attempt(2, one.sessionID)
  expect(await Effect.runPromise(prepareMemory(f.services, f.binding, { ...checkpointInput, eventId: one.ref.eventId })))
    .toMatchObject({ state: "blocked", reason: "checkpoint-origin-ambiguous" })
  f.histories.set(one.sessionID, [])
  expect(await Effect.runPromise(prepareMemory(f.services, f.binding, { ...checkpointInput, eventId: one.ref.eventId, attempt: 1 })))
    .toMatchObject({ state: "blocked", reason: "checkpoint-origin-not-proven" })
}))

test.skipIf(process.platform === "win32")("a historical checkpoint excludes later archive ranges in the same session", () => fixture(async (f) => {
  const one = f.add(1, "first")
  const later = Schema.decodeUnknownSync(SessionMessage.Message)({ type: "user", id: "msg_later", time: { created: 5 }, text: "later work" })
  f.histories.get(one.sessionID)!.push(later)
  f.archive(one.sessionID, later.id, later.id, "Context produced after checkpoint")
  const result = await Effect.runPromise(prepareMemory(f.services, f.binding, { ...checkpointInput, eventId: one.ref.eventId }))
  expect(result.state).toBe("ready")
  if (result.state !== "ready") throw new Error("origin proof failed")
  expect(result.prompt).toContain("Historical context first")
  expect(result.prompt).not.toContain("Context produced after checkpoint")
  expect(result.origin.contextRefs).toHaveLength(1)
}))

test.skipIf(process.platform === "win32")("captured native memory links the selected origin and current records while old folds remain limited", () => fixture(async (f) => {
  expectSpawn(import.meta.path)
  await mkdir(path.join(f.root, "src"))
  await writeFile(path.join(f.root, "src/a.ts"), "export const value = 1\n")
  // This is a declared, controlled structural anchor, not a freshness proof. The native report must retain
  // memory-structural-reference-not-reverified. Event IDs and record hashes are produced by actual native writes.
  const ref = { kind: "file" as const, qualifiedPath: "src/a.ts", subtreeHash: readDigest("declared memory fixture anchor") }
  const one = f.add(1, "first", ref)
  const two = f.add(2, "second", ref)
  const selected = await Effect.runPromise(prepareMemory(f.services, f.binding, { ...checkpointInput, eventId: one.ref.eventId }))
  if (selected.state !== "ready") throw new Error("native checkpoint preparation failed")
  const later = f.add(3, "later", ref)
  const current = await Effect.runPromise(prepareMemory(f.services, f.binding, { ...checkpointInput, mode: "current-memory" }))
  if (current.state !== "ready") throw new Error("native current memory preparation failed")
  const firstLine = selected.prompt.indexOf("\n")
  const material = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(selected.prompt.slice(firstLine + 1))
  if (!material || typeof material !== "object" || Array.isArray(material)) throw new Error("native material missing")
  expect("record" in material).toBe(true)
  if (!("record" in material)) throw new Error("native origin record missing")
  const { record: _, ...oldMaterial } = material
  const legacy: MemoryPrepared = { ...selected, memoryManifestId: readDigest(oldMaterial),
    prompt: `${selected.prompt.slice(0, firstLine + 1)}${JSON.stringify(oldMaterial, null, 2)}` }
  const currentLine = current.prompt.indexOf("\n")
  const currentMaterial = Schema.decodeUnknownSync(Schema.Struct({ projectId: Schema.String, member: Schema.String,
    taskId: Schema.String, records: Schema.Array(Schema.Json),
    refs: Schema.Array(Schema.Struct({ eventId: Schema.String, contentHash: Schema.String })),
  }))(Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(current.prompt.slice(currentLine + 1)))
  const swapped = { ...currentMaterial, refs: [...currentMaterial.refs].reverse() }
  const wrongPairs: MemoryPrepared = { ...current, memoryManifestId: readDigest(swapped),
    prompt: `${current.prompt.slice(0, currentLine + 1)}${JSON.stringify(swapped, null, 2)}` }
  await Effect.runPromise(Effect.gen(function* () {
    const processes = yield* AppProcess.Service
    const git = (...args: string[]) => processes.run(ChildProcess.make("git", args, { cwd: f.root })).pipe(
      Effect.flatMap(AppProcess.requireSuccess), Effect.map((value) => value.stdout.toString("utf8").trim()),
    )
    yield* git("init", "-q")
    yield* git("config", "user.name", "Atlas memory history fixture")
    yield* git("config", "user.email", "atlas-memory@example.invalid")
    yield* git("config", "commit.gpgsign", "false")
    yield* git("config", "core.autocrlf", "false")
    yield* git("add", "-f", "src/a.ts", ".atlas")
    yield* git("commit", "-q", "-m", "capture native memory versions")
    const base = yield* git("rev-parse", "HEAD")
    yield* Effect.promise(() => writeFile(path.join(f.root, "src/a.ts"), "export const value = 2\n"))
    yield* git("add", "src/a.ts")
    yield* git("commit", "-q", "-m", "change memory source")
    const head = yield* git("rev-parse", "HEAD")
    const binding = { data: f.root, projectId, accessContextId: `project:${projectId}:local-project-read` }
    const native = yield* Effect.promise(() => compareWorkspaceImpact(f.root, { executionId: "native-memory-impact", base, head, scope: "src" }, binding))
    if (native.state !== "ok") throw new Error(`native comparison refused: ${native.reason}`)
    const store = hostStore(binding)
    const persist = Effect.fn("test.persistCapturedMemory")(function* (operationId: string, memory: MemoryPrepared, mode: "origin-bound" | "current-memory") {
      const input = { ...checkpointInput, mode, expectedManifestId: native.manifests.base.manifestId,
        ...(mode === "origin-bound" ? { eventId: one.ref.eventId, attempt: 1, previousSessionId: one.sessionID } : {}) }
      const body: Omit<AtlasHostPreview, "preparedDigest"> = { kind: "resume", mode, target: taskId, member,
        manifestId: input.expectedManifestId, memoryManifestId: memory.memoryManifestId, governanceManifestId: "captured-rules",
        origin: memory.origin, prompt: memory.prompt, files: [], limitations: [] }
      const prepared = yield* store.prepare(input, body)
      const request: AtlasHostExecuteInput = { operationId, preparedDigest: prepared.preparedDigest, destination: "session", start: false }
      const identity = readDigest({ projectId, operationId, preparedDigest: prepared.preparedDigest })
      const receipt: AtlasHostReceipt = { operationId, preparedDigest: prepared.preparedDigest, kind: "resume", state: "delivered",
        sessionId: `ses_atlas_${identity}`, messageId: `msg_atlas_${identity}`, started: false, paths: [], reason: null,
        recordedAt: "2026-11-01T00:00:00.000Z" }
      // Controlled durable receipt: this case tests material correlation, not Session admission. The actual
      // SQLite admission is independently exercised by the cross-producer Own test in atlas-host-execution.
      yield* store.operate(request, ({ write }) => write(receipt))
      return receipt
    })
    const origin = yield* persist("origin", selected, "origin-bound")
    const now = yield* persist("current", current, "current-memory")
    const old = yield* persist("legacy-origin", legacy, "origin-bound")
    const paired = yield* persist("mismatched-record-refs", wrongPairs, "current-memory")
    // Change a value, not JSON whitespace: semantic material hashes intentionally ignore presentation.
    const changedMember = { ...currentMaterial, member: "foreign" }
    const damaged = yield* persist("mismatched-memory-digest", { ...current,
      prompt: `${current.prompt.slice(0, currentLine + 1)}${JSON.stringify(changedMember, null, 2)}` }, "current-memory")
    const history = yield* store.history()
    const impact = attachImpactHistory(native, binding, history)
    const original = impact.deliveries?.find((value) => value.operationId === "origin")
    const present = impact.deliveries?.find((value) => value.operationId === "current")
    const legacyRead = impact.deliveries?.find((value) => value.operationId === "legacy-origin")
    expect(original?.sourceRefs).toEqual([{ kind: "memory", id: one.ref.eventId, version: one.ref.contentHash }])
    expect(original?.sourceRefs.some((value) => value.id === two.ref.eventId || value.id === later.ref.eventId)).toBe(false)
    expect(present?.sourceRefs.map((value) => value.id).sort()).toEqual([one.ref.eventId, two.ref.eventId, later.ref.eventId].sort())
    expect(impact.inclusions.some((value) => value.layer === "context" && value.subjectRef === origin.sessionId &&
      value.witness.kind === "delivery" && value.witness.sourceRef === one.ref.eventId && value.witness.sourceVersion === one.ref.contentHash)).toBe(true)
    expect(impact.inclusions.some((value) => value.layer === "context" && value.subjectRef === now.sessionId &&
      value.witness.kind === "delivery" && value.witness.sourceRef === later.ref.eventId)).toBe(true)
    expect(legacyRead?.sourceRefs).toEqual(original?.sourceRefs)
    expect(legacyRead?.limitations).toContain("historical-memory-record-not-captured")
    expect(impact.inclusions.some((value) => value.layer === "context" && value.subjectRef === old.sessionId)).toBe(false)
    for (const invalid of [paired, damaged]) {
      expect(impact.deliveries?.find((value) => value.operationId === invalid.operationId)?.sourceRefs).toEqual([])
      expect(impact.deliveries?.find((value) => value.operationId === invalid.operationId)?.limitations)
        .toContain("delivered-material-invalid-or-unrecognized")
      expect(impact.inclusions.some((value) => value.layer === "context" && value.subjectRef === invalid.sessionId)).toBe(false)
    }
    expect(impact.layerReads?.context.state).toBe("partial")
    expect(original?.limitations).toContain("memory-structural-reference-not-reverified")
  }).pipe(Effect.provide(LayerNode.compile(AppProcess.node)), Effect.scoped))
}))
