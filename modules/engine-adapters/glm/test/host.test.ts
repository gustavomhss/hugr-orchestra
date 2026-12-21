import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import { AppProcess } from "@orchestra/core/process"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { ExecutionHost } from "@orchestra/core/session/runner"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { Effect } from "effect"
import { ZCodeHost } from "../src/host"
import { ZCodeRuntime } from "../src/runtime"
import { RuntimeFixture } from "./fixture/runtime"

const providerID = ProviderV2.ID.make("zai-coding-plan")
const ref = ModelV2.Ref.make({ providerID, id: ModelV2.ID.make("glm-5.4") })
const model = (): ModelV2.Info => ({
  ...ModelV2.Info.empty(providerID, ref.id),
  capabilities: { tools: true, input: ["text"], output: ["text"] },
  variants: ["low", "high"].map((id) => ({ id: ModelV2.VariantID.make(id), headers: {}, body: {} })),
})

test.skipIf(process.platform !== "linux")("product host admits the exact controlled native GLM mapping and refreshes account, version and installation facts", async () => {
  expectSpawn(import.meta.path)
  await using f = await RuntimeFixture.make()
  await RuntimeFixture.run(f, Effect.scoped(Effect.gen(function* () {
    const runtime = yield* ZCodeRuntime.make
    const processes = yield* AppProcess.Service
    const host = ZCodeHost.make(runtime.account, providerID, { runtime, directory: f.directory, processes })
    expect(ExecutionHost.qualified(host)).toBe(true)
    expect(host.account).toBe(runtime.account)
    expect(yield* host.describeModel({})).toEqual({ status: "ready" })
    expect(yield* host.describeModel({ ref, model: model() })).toEqual({ status: "ready" })
    const observed = yield* runtime.observe
    if (!observed) throw new Error("Expected the controlled native registry report")
    expect(ZCodeHost.selection(ref, providerID, observed.accounts[0]!)?.mapping).toEqual({
      canonical: ref,
      native: { providerId: "account:zai-individual-coding-plan", modelId: "GLM-5.4", options: { reasoningLevel: "high" } },
    })

    const signedOut = RuntimeFixture.report()
    signedOut.accounts[0]!.authenticated = false
    signedOut.accounts[0]!.models = []
    yield* Effect.promise(() => f.setReport(signedOut))
    expect(yield* host.describeModel({ ref, model: model() })).toEqual({ status: "unavailable", reason: "host-unavailable" })

    yield* Effect.promise(() => f.setReport({ ...RuntimeFixture.report(), cliVersion: "0.18.5" }))
    expect(yield* host.describeModel({ ref, model: model() })).toEqual({ status: "unavailable", reason: "host-unavailable" })
    yield* Effect.promise(() => fs.rm(f.executable))
    expect(yield* host.describeModel({ ref, model: model() })).toEqual({ status: "unavailable", reason: "host-unavailable" })
  })))
  // The controlled launcher never receives a prompt, app-server request or real account authorization.
  expect((await f.calls()).map((call) => call.args)).toEqual(Array.from({ length: 5 }, () => ["observe"]))
})

test.skipIf(process.platform !== "linux")("product host refuses foreign providers and unsupported canonical options or native reasoning choices", async () => {
  expectSpawn(import.meta.path)
  await using f = await RuntimeFixture.make()
  await RuntimeFixture.run(f, Effect.scoped(Effect.gen(function* () {
    const runtime = yield* ZCodeRuntime.make
    const processes = yield* AppProcess.Service
    const host = ZCodeHost.make(runtime.account, providerID, { runtime, directory: f.directory, processes })
    expect(yield* host.describeModel({ ref, model: model() })).toEqual({ status: "ready" })
    const unsupportedModel = { status: "unsupported", reason: "host-model-unsupported" } as const
    const unsupportedOptions = { status: "unsupported", reason: "host-options-unsupported" } as const
    expect(yield* host.describeModel({
      ref: ModelV2.Ref.make({ ...ref, providerID: ProviderV2.ID.make("zhipuai-coding-plan") }), model: model(),
    })).toEqual(unsupportedModel)
    expect(yield* host.describeModel({
      ref, model: { ...model(), id: ModelV2.ID.make("glm-5.3") },
    })).toEqual(unsupportedModel)
    expect(yield* host.describeModel({ ref, model: { ...model(), enabled: false } }))
      .toEqual({ status: "unavailable", reason: "host-unavailable" })
    expect(yield* host.describeModel({
      ref, model: { ...model(), api: { ...model().api, settings: { generation: { temperature: 0.4 } } } },
    })).toEqual(unsupportedOptions)
    expect(yield* host.describeModel({
      ref: ModelV2.Ref.make({ ...ref, variant: ModelV2.VariantID.make("high") }),
      model: { ...model(), variants: [{
        id: ModelV2.VariantID.make("high"), headers: {}, body: {}, providerOptions: { fixture: { unsupported: true } },
      }] },
    })).toEqual(unsupportedOptions)
    expect(yield* host.describeModel({
      ref: ModelV2.Ref.make({ ...ref, variant: ModelV2.VariantID.make("missing") }), model: model(),
    })).toEqual(unsupportedOptions)
    expect(yield* Effect.promise(f.calls)).toHaveLength(1)

    const unsupportedVariant = ModelV2.VariantID.make("unavailable-native-choice")
    const withVariant = { ...model(), variants: [{ id: unsupportedVariant, headers: {}, body: {} }] }
    expect(yield* host.describeModel({
      ref: ModelV2.Ref.make({ ...ref, variant: unsupportedVariant }), model: withVariant,
    })).toEqual(unsupportedModel)
    // The canonical default is a selected variant too; omission in Ref must not silently choose the native default.
    expect(yield* host.describeModel({
      ref, model: { ...withVariant, request: { headers: {}, body: {}, variant: unsupportedVariant } },
    })).toEqual(unsupportedModel)
    expect(yield* host.describeModel({
      ref: ModelV2.Ref.make({ ...ref, variant: ModelV2.VariantID.make("low") }), model: model(),
    })).toEqual({ status: "ready" })
  })))
})

test.skipIf(process.platform !== "linux")("two eligible native providers for the selected account type stay ambiguous; an ineligible duplicate cannot veto selection", async () => {
  expectSpawn(import.meta.path)
  const report = RuntimeFixture.report()
  report.accounts.push({
    ...report.accounts[0]!, providerId: "account:zai-secondary",
    models: report.accounts[0]!.models.map((item) => ({ ...item })),
  })
  await using f = await RuntimeFixture.make({ report })
  await RuntimeFixture.run(f, Effect.scoped(Effect.gen(function* () {
    const runtime = yield* ZCodeRuntime.make
    const processes = yield* AppProcess.Service
    const host = ZCodeHost.make(runtime.account, providerID, { runtime, directory: f.directory, processes })
    expect(yield* host.describeModel({})).toEqual({ status: "unavailable", reason: "host-unavailable" })
    expect(yield* host.describeModel({ ref, model: model() }))
      .toEqual({ status: "unsupported", reason: "host-model-unsupported" })

    report.accounts.at(-1)!.models[0]!.supportsToolCall = false
    yield* Effect.promise(() => f.setReport(report))
    expect(yield* host.describeModel({})).toEqual({ status: "ready" })
    expect(yield* host.describeModel({ ref, model: model() })).toEqual({ status: "ready" })
  })))
  expect((await f.calls()).map((call) => call.args)).toEqual(Array.from({ length: 4 }, () => ["observe"]))
})
