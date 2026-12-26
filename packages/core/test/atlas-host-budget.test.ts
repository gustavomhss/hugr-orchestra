import { expect, test } from "bun:test"
import { AtlasHost } from "../src/atlas-host"
import { hostStore } from "../src/atlas-host-store"
import { AbsolutePath } from "../src/schema"
import { Model } from "@orchestra/schema/model"
import { Provider } from "@orchestra/schema/provider"
import { GenerationOptions } from "@orchestra/llm"
import type { AtlasHostPreview, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { Effect } from "effect"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

test("origin resumes reserve both the output and configured context buffer; byte budget is conservative", () => {
  expect(AtlasHost.originPromptBudget({ context: 40_000, input: 38_000, output: 2_000 }, 20_000)).toBe(18_000)
  expect(AtlasHost.originPromptBudget({ context: 128_000, output: 32_000 }, 20_000)).toBe(76_000)
  expect(AtlasHost.originPromptBudget({ context: 180_000, input: 160_000, output: 2_000 }, 20_000)).toBe(140_000)
  expect(AtlasHost.originPromptBudget({ context: 1_000_000, input: 900_000, output: 40_000 }, 20_000)).toBe(880_000)
  expect(AtlasHost.originPromptBudget({ context: 8_192, output: 2_048 }, 0)).toBe(4_096)
  expect(AtlasHost.originPromptBudget({ context: 32_000, output: 32_000 }, 20_000)).toBe(0)
  for (const limits of [{ context: 0, output: 1 }, { context: 128_000, input: 0, output: 1 },
    { context: 128_000, output: Number.NaN }, { context: Infinity, output: 1 }])
    expect(AtlasHost.originPromptBudget(limits, 20_000)).toBeUndefined()
  expect(AtlasHost.originPromptBudget({ context: 128_000, output: 2_000 }, Number.NaN)).toBeUndefined()
})

const ref = Model.Ref.make({ providerID: Provider.ID.make("fixture"), id: Model.ID.make("origin-fixture") })
const variant = Model.VariantID.make("current")
const base = Model.Info.empty(ref.providerID, ref.id)
const model: Model.Info = { ...base, api: { type: "native", id: ref.id, url: "http://127.0.0.1:9",
  settings: { generation: { maxTokens: 8_000 } } }, limit: { context: 40_000, input: 38_000, output: 2_000 },
  variants: [{ id: variant, headers: {}, body: {}, generation: GenerationOptions.make({ maxTokens: 12_000 }) }] }

test("origin model budget validates the actual supported catalog entry and effective generation reserve", async () => {
  const budget = (value: Model.Info, selected = ref) => Effect.runPromise(AtlasHost.originModelBudget(value, selected, 20_000))
  expect(await budget(model)).toEqual({ model: ref, maxPromptBytes: 12_000 })
  expect(await budget({ ...model, request: { ...model.request, variant } })).toEqual({
    model: { ...ref, variant }, maxPromptBytes: 8_000,
  })
  expect(await budget(model, { ...ref, variant })).toEqual({ model: { ...ref, variant }, maxPromptBytes: 8_000 })
  expect(await budget(model, { ...ref, variant: Model.VariantID.make("missing") })).toBeUndefined()
  expect(await budget(model, { ...ref, id: Model.ID.make("other") })).toBeUndefined()
  expect(await budget({ ...model, enabled: false })).toBeUndefined()
  expect(await budget({ ...model, api: base.api })).toBeUndefined()
  expect(await budget({ ...model, request: { ...model.request, body: { messages: [] } } })).toBeUndefined()
  expect(await budget({ ...model, api: { ...model.api, settings: { generation: { maxTokens: "invalid" } } } })).toBeUndefined()
})

test("private origin model witnesses bind existing preparation/operation digests and keep historical rows readable", async () => {
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "atlas-origin-budget-")))
  try {
    const binding = { data: root, root, projectId: "budget-fixture", accessContextId: "project:budget-fixture:local-project-read",
      location: { directory: AbsolutePath.make(root) } }
    const store = hostStore(binding)
    const request = { kind: "resume" as const, mode: "origin-bound" as const, member: "backend", taskId: "TASK-1",
      expectedManifestId: "manifest", eventId: "fixture-event", previousSessionId: "ses_fixture" }
    const preview: Omit<AtlasHostPreview, "preparedDigest"> = { kind: "resume", mode: "origin-bound", target: request.taskId,
      member: request.member, manifestId: request.expectedManifestId, memoryManifestId: "material-digest",
      governanceManifestId: "governance-digest", origin: { taskId: request.taskId, member: request.member, attempt: 1,
        previousSessionId: request.previousSessionId, eventId: request.eventId, contentHash: "fixture-hash", contextRefs: [] },
      prompt: "unchanged historical material", files: [], limitations: [] }
    const old = await Effect.runPromise(store.prepare(request, preview))
    const current = await Effect.runPromise(store.prepare(request, preview, ref))
    const alternate = await Effect.runPromise(store.prepare(request, preview, { ...ref, variant }))
    expect(old.preparedDigest).not.toBe(current.preparedDigest)
    expect(current.preparedDigest).not.toBe(alternate.preparedDigest)
    expect(current.prompt).toBe(old.prompt)
    expect(current.memoryManifestId).toBe(old.memoryManifestId)
    expect((await Effect.runPromise(store.read(old.preparedDigest)))?.originModel).toBeUndefined()
    expect((await Effect.runPromise(store.read(current.preparedDigest)))?.originModel).toEqual(ref)
    const operation = { operationId: "fixture-budget-op", preparedDigest: current.preparedDigest, destination: "session" as const, start: false }
    const receipt: AtlasHostReceipt = { operationId: operation.operationId, preparedDigest: operation.preparedDigest, kind: "resume",
      state: "unknown", sessionId: "ses_pending", messageId: "msg_pending", started: false, paths: [],
      reason: "interrupted", recordedAt: "2026-12-01T00:00:00.000Z" }
    await Effect.runPromise(store.operate(operation, ({ write }) => write(receipt, { ...ref, variant })))
    expect((await Effect.runPromise(store.operation(operation.operationId)))?.originModel).toEqual({ ...ref, variant })
    await Effect.runPromise(store.operate(operation, ({ write }) => write(receipt)))
    expect((await Effect.runPromise(store.operation(operation.operationId)))?.originModel).toEqual({ ...ref, variant })
  } finally { await rm(root, { recursive: true, force: true }) }
})
