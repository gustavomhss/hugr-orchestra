import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import type { ModelsExecutionOutput } from "@orchestra/client"
import {
  OriginalContentTranslationError, originalContentIdentity, translateOriginalContent, TRANSLATION_BYTE_LIMIT,
  type TranslationClient,
} from "./original-content-translation-data"

const content = {
  text: "SYNTHETIC: preserve `src/file.ts`, 42 and uncertainty.\nNão confirma o resultado.",
  origin: { id: "synthetic-origin", label: "Synthetic record", path: "src/file.ts", revision: "recorded-revision", manifestId: "recorded-manifest" },
}
const model = { providerID: "synthetic", id: "synthetic-model" }
const target = { id: "en", name: "English" }
const directory = "/synthetic-project"
const ready: ModelsExecutionOutput = {
  location: { directory, project: { id: "synthetic-project", directory } },
  data: { models: [], selection: { status: "ready", engine: "orchestra", ref: model } },
}

function deferred<T>() {
  const state = { resolve: undefined as ((value: T) => void) | undefined }
  const promise = new Promise<T>((resolve) => { state.resolve = resolve })
  return { promise, resolve: (value: T) => state.resolve!(value) }
}

function atCheckpoint(checkpoint: Promise<void>, pending: Promise<unknown>, phase: string) {
  return Promise.race([
    checkpoint,
    pending.then(() => { throw new Error(`Translation completed before the ${phase} checkpoint`) }),
  ])
}

function fixture(options: {
  assessment?: ModelsExecutionOutput
  creation?: Promise<void>
  generation?: Promise<{ text: string }>
  archive?: Promise<void>
} = {}) {
  const calls: { name: string; input: unknown; signal?: AbortSignal }[] = []
  const generated = deferred<void>()
  const creating = deferred<void>()
  const archiving = deferred<void>()
  const client: TranslationClient = {
    models: {
      execution: async (input, request) => {
        calls.push({ name: "execution", input, signal: request?.signal })
        return options.assessment ?? ready
      },
    },
    sessions: {
      create: async (input, request) => {
        calls.push({ name: "create", input, signal: request?.signal })
        creating.resolve()
        await options.creation
        return {
          id: "synthetic-new-translation-session", projectID: "synthetic-project", title: "Synthetic empty session",
          model, location: { directory }, cost: 0, time: { created: 1, updated: 1 },
          tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
        }
      },
      generate: async (input, request) => {
        calls.push({ name: "generate", input, signal: request?.signal })
        generated.resolve()
        return options.generation ?? { text: "SYNTHETIC TRANSLATION OUTPUT — no model was called" }
      },
      archive: async (input) => {
        calls.push({ name: "archive", input })
        archiving.resolve()
        await options.archive
      },
    },
  }
  const abort = new AbortController()
  const cleanup: { error: unknown; sessionID: string }[] = []
  const input = {
    client, content, directory, model, target, signal: abort.signal, current: () => true,
    onCleanupError: (error: unknown, sessionID: string) => cleanup.push({ error, sessionID }),
  }
  return { input, calls, abort, cleanup, generated, creating, archiving }
}

test("translation sends exact original text with an explicit model through a fresh session, then archives only that session", async () => {
  const f = fixture()
  const before = originalContentIdentity(content)
  const result = await translateOriginalContent(f.input)
  expect(f.calls.map((call) => call.name)).toEqual(["execution", "create", "generate", "archive"])
  expect(f.calls[0].input).toEqual({ location: { directory }, context: { type: "draft" }, model })
  expect(f.calls[1]).toEqual({ name: "create", input: { model, location: { directory } }, signal: undefined })
  const payload = f.calls[2].input as { sessionID: string; prompt: string }
  expect(payload.sessionID).toBe("synthetic-new-translation-session")
  expect(JSON.parse(payload.prompt.split("\n\n").at(-1)!)).toEqual({ source_text: content.text })
  expect(payload.prompt).toContain("English (language identifier: en)")
  expect(payload.prompt).not.toContain(content.origin.id)
  expect(f.calls[3].input).toEqual({ sessionID: "synthetic-new-translation-session", archived: true })
  expect(result).toEqual({
    text: "SYNTHETIC TRANSLATION OUTPUT — no model was called", origin: content.origin, model, target,
    textDigest: createHash("sha256").update(content.text).digest("hex"),
  })
  expect(result?.textDigest).not.toBe(content.origin.manifestId)
  expect(originalContentIdentity(content)).toBe(before)
  expect(f.cleanup).toEqual([])
})

test("unready, substituted, externally hosted and wrongly placed models create no session and receive no text", async () => {
  const assessments: ModelsExecutionOutput[] = [
    { ...ready, data: { models: [], selection: { status: "unavailable", reason: "model-denied", engine: "orchestra", ref: model } } },
    { ...ready, data: { models: [], selection: { status: "ready", engine: "claude-code", ref: model } } },
    { ...ready, data: { models: [], selection: { status: "ready", engine: "orchestra", ref: { ...model, id: "another-model" } } } },
    { ...ready, location: { ...ready.location, directory: "/another-project" } },
    { ...ready, location: { ...ready.location, workspaceID: "another-workspace" } },
  ]
  for (const assessment of assessments) {
    const f = fixture({ assessment })
    await expect(translateOriginalContent(f.input)).rejects.toMatchObject({ reason: "model" })
    expect(f.calls.map((call) => call.name)).toEqual(["execution"])
  }
})

test("empty or oversized originals are refused intact before any model or session request", async () => {
  for (const text of ["  ", "x".repeat(TRANSLATION_BYTE_LIMIT + 1)]) {
    const f = fixture()
    await expect(translateOriginalContent({ ...f.input, content: { ...content, text } }))
      .rejects.toBeInstanceOf(OriginalContentTranslationError)
    expect(f.calls).toEqual([])
  }
})

test("cancelling during creation retains the fresh identity for cleanup and never generates", async () => {
  const creation = deferred<void>()
  const f = fixture({ creation: creation.promise })
  const pending = translateOriginalContent(f.input)
  await atCheckpoint(f.creating.promise, pending, "session creation")
  f.abort.abort()
  creation.resolve()
  expect(await pending).toBeUndefined()
  expect(f.calls.map((call) => call.name)).toEqual(["execution", "create", "archive"])
  expect(f.calls[2].input).toEqual({ sessionID: "synthetic-new-translation-session", archived: true })
})

test("late completion after cancellation or origin departure cannot produce a translation, even if transport ignores abort", async () => {
  for (const cancel of [true, false]) {
    const generation = deferred<{ text: string }>()
    const f = fixture({ generation: generation.promise })
    const owner = { current: true }
    const pending = translateOriginalContent({ ...f.input, current: () => owner.current })
    await atCheckpoint(f.generated.promise, pending, "generation")
    if (cancel) f.abort.abort()
    owner.current = false
    generation.resolve({ text: "SYNTHETIC LATE OUTPUT" })
    expect(await pending).toBeUndefined()
    expect(f.calls.at(-1)?.input).toEqual({ sessionID: "synthetic-new-translation-session", archived: true })
  }
})

test("departure while cleanup is pending also suppresses the completed output", async () => {
  const archive = deferred<void>()
  const f = fixture({ archive: archive.promise })
  const owner = { current: true }
  const pending = translateOriginalContent({ ...f.input, current: () => owner.current })
  await atCheckpoint(f.archiving.promise, pending, "session archive")
  owner.current = false
  archive.resolve()
  expect(await pending).toBeUndefined()
})

test("provider failure archives the new session and remains an error available for an explicit retry", async () => {
  const generation = deferred<{ text: string }>()
  const f = fixture({ generation: generation.promise.then(() => { throw new Error("Synthetic provider unavailable") }) })
  const pending = translateOriginalContent(f.input)
  const failure = pending.then(
    (value) => ({ status: "fulfilled" as const, value }),
    (reason: unknown) => ({ status: "rejected" as const, reason }),
  )
  await atCheckpoint(f.generated.promise, pending, "generation")
  generation.resolve({ text: "" })
  expect(await failure).toMatchObject({ status: "rejected", reason: { message: "Synthetic provider unavailable" } })
  expect(f.calls.at(-1)?.input).toEqual({ sessionID: "synthetic-new-translation-session", archived: true })
})

test("an empty model response remains a failed translation and still archives its technical session", async () => {
  const f = fixture({ generation: Promise.resolve({ text: " \n " }) })
  await expect(translateOriginalContent(f.input)).rejects.toMatchObject({ reason: "empty" })
  expect(f.calls.at(-1)?.input).toEqual({ sessionID: "synthetic-new-translation-session", archived: true })
})
