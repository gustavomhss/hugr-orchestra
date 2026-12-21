import { describe, expect } from "bun:test"
import { Integration } from "@orchestra/core/integration"
import { ModelV2 } from "@orchestra/core/model"
import { ModelExecution } from "@orchestra/core/model-execution"
import { ProjectV2 } from "@orchestra/core/project"
import { ProviderV2 } from "@orchestra/core/provider"
import { Effect } from "effect"
import { testEffect } from "./lib/effect"
import { settleTool } from "./lib/tool"
import { directory, caller, worker, providerID, cheap, taskLayer, setup, record, result } from "./fixture/tool-task"

// Substitute a different provider descriptor on the existing scripted host. No new product engine is registered.
const it = testEffect(taskLayer(
  { directory, project: { id: ProjectV2.ID.global, directory } },
  (directory) => Effect.succeed({ id: ProjectV2.ID.global, directory }),
  ProviderV2.ID.google,
))

describe("Plugin Mode provider routing", () => {
  it.effect("model eligibility and child execution inherit the registered host's provider, not Anthropic", () =>
    Effect.gen(function* () {
      const f = yield* setup
      const gemini = ModelV2.Ref.make({ providerID: ProviderV2.ID.google, id: ModelV2.ID.make("fixture-gemini") })
      yield* f.catalog.transform((draft) => {
        draft.provider.update(gemini.providerID, (provider) => {
          provider.integrationID = Integration.ID.make("fixture-google-signin")
        })
        draft.model.update(gemini.providerID, gemini.id, (model) => {
          model.enabled = true
          model.status = "active"
          model.api = { type: "aisdk", package: "@ai-sdk/google", id: gemini.id }
          model.limit = { context: 100_000, output: 1_000 }
        })
      })
      const model = `${gemini.providerID}/${gemini.id}`
      // Without a host on the lead, the Google account has no ordinary API connection.
      expect((yield* settleTool(f.registry, yield* record(f.parent.id, "unhosted-google", { model }))).result)
        .toMatchObject({ type: "error", value: expect.stringContaining("model unavailable") })
      yield* f.agents.transform((draft) => draft.update(caller, (agent) => { agent.engine = "claude-code" }))
      const execution = yield* ModelExecution.Service
      const context = { type: "draft" as const, agentID: worker, parentID: f.parent.id }
      const hosted = yield* execution.describe({ context, model: gemini })
      expect(hosted.selection).toMatchObject({ engine: "claude-code", status: "ready" })
      const native = yield* execution.describe({ context, model: cheap })
      expect(native.selection).toMatchObject({ engine: "orchestra", status: "ready" })

      const output = result(yield* settleTool(f.registry, yield* record(f.parent.id, "hosted-google", { model })))
      expect(output.model).toMatchObject(gemini)
      expect(output.text).toBe("hosted:hosted-google")
      expect(f.harness.requests).toHaveLength(0)
      const nativeOutput = result(yield* settleTool(f.registry, yield* record(f.parent.id, "mixed-native", { model: `${providerID}/cheap` })))
      expect(nativeOutput.model).toMatchObject(cheap)
      expect(nativeOutput.text).toBe("answer:mixed-native")
      expect(f.harness.requests).toHaveLength(1)

      // The native branch must not jump back onto its grandparent's host merely by changing provider.
      const descendant = yield* execution.describe({
        context: { type: "draft", agentID: worker, parentID: nativeOutput.sessionID },
        model: gemini,
      })
      expect(descendant.selection).toMatchObject({ engine: "orchestra", status: "unavailable", reason: "connection-unavailable" })

      yield* f.agents.transform((draft) => draft.update(worker, (agent) => { agent.engine = "orchestra" }))
      const explicitNative = yield* execution.describe({ context, model: gemini })
      expect(explicitNative.selection).toMatchObject({ engine: "orchestra", status: "unavailable" })
      yield* f.agents.transform((draft) => draft.update(worker, (agent) => { agent.engine = "claude-code" }))
      const before = (yield* f.sessions.list()).length
      const wrongProvider = yield* settleTool(f.registry, yield* record(f.parent.id, "wrong-explicit-provider", { model: `${providerID}/cheap` }))
      expect(wrongProvider.result).toMatchObject({ type: "error", value: expect.stringContaining("model unavailable") })
      expect((yield* f.sessions.list()).length).toBe(before)
      expect(f.harness.requests).toHaveLength(1)
    }),
  )
})
