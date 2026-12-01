import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { createNativeMemory } from "@orchestra/atlas-boundary/native-memory"
import { appendAttempt } from "@orchestra/atlas-boundary/record-log"
import { exportContext } from "@orchestra/atlas-boundary/context"
import { readDigest } from "@orchestra/atlas-boundary/surface"
import { Session } from "@orchestra/schema/session"
import { SessionMessage } from "@orchestra/schema/session-message"
import { Effect, Schema } from "effect"
import { prepareMemory } from "../src/atlas-host-memory"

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
  const add = (n: number, label: string) => {
    const written = memory.write(entry(label))
    if (!written.ok) throw new Error(`native fixture refused: ${JSON.stringify(written)}`)
    const sessionID = `ses_attempt_${n}`
    const first = `msg_attempt_${n}_start`
    const last = `msg_attempt_${n}_checkpoint`
    const callID = `call_attempt_${n}`
    histories.set(sessionID, [
      Schema.decodeUnknownSync(SessionMessage.Message)({ type: "user", id: first, time: { created: 0 }, text: `work ${label}` }),
      Schema.decodeUnknownSync(SessionMessage.Message)({ type: "assistant", id: last, time: { created: 1 }, agent: member,
        model: { id: "fixture", providerID: "fixture" }, content: [{ type: "tool", id: callID, name: "atlas_memory_emit", time: { created: 1 },
          state: { status: "completed", input: { entry: entry(label) }, content: [], structured: { atlasMemory: {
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
