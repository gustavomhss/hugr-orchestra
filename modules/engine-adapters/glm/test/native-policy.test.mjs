import { expect, test } from "bun:test"
import { resolve } from "node:path"
import { CLI_VERSION, codingPlanRegistry, nativeFactoryOptions, observeNativeRegistry, SOURCE } from "../native/policy.mjs"

// Unit data represents a published native snapshot. It is not live account or entitlement evidence.
function publishedSnapshot() {
  const model = {
    modelId: "unit-model",
    config: {
      optionSpecs: { reasoningLevel: { values: ["disabled", "enabled"] }, maxOutputTokens: { max: 4096 } },
      properties: {
        contextWindow: 131072, inputFormat: { supportsText: true }, outputFormat: { supportsText: true },
        supportsToolCall: true,
      },
    },
  }
  const access = { type: "zhipu-account", mode: "individual-coding-plan", accountType: "zai" }
  const providers = [
    { providerId: "unit-coding-plan", config: { access }, models: [model] },
    { providerId: "unit-personal", config: { access: { type: "api-key" } }, models: [model] },
  ]
  const facts = {
    config: { zcodeBuiltinProviders: new Map([["unit-coding-plan", { access }]]) },
    account: { providers: new Map([["unit-coding-plan", { access: { entitled: true } }]]) },
  }
  const native = {
    getSnapshot: () => facts,
    getView: () => ({ revision: 7, providers }),
    getProvider: (id) => providers.find((provider) => provider.providerId === id),
    getModel: (providerId, modelId) => providers.find((provider) => provider.providerId === providerId)
      ?.models.find((candidate) => candidate.modelId === modelId),
    validateSelection: () => ({ ok: true }),
    onDidChange: (listener) => () => listener(),
  }
  return { facts, native, runtime: { runtime: { registryService: native } } }
}

test("native metadata copies only Coding Plan identity and published model options", () => {
  const fixture = publishedSnapshot()
  const observation = observeNativeRegistry(fixture.runtime)
  expect(observation).toEqual({
    schema: 1, source: SOURCE, cliVersion: CLI_VERSION,
    runtimeProtocol: { name: "ZCode Protocol", version: 1 }, accountBasis: "native-credential-presence",
    accounts: [{
      providerId: "unit-coding-plan",
      access: { type: "zhipu-account", mode: "individual-coding-plan", accountType: "zai" },
      authenticated: true,
      models: [{
        modelId: "unit-model", reasoning: { values: ["disabled", "enabled"], defaultLevel: "enabled" },
        contextWindow: 131072, supportsText: true, supportsToolCall: true, maxOutputTokens: 4096,
      }],
    }],
  })
  const registry = codingPlanRegistry(fixture.native)
  expect(registry.getView().providers.map((provider) => provider.providerId)).toEqual(["unit-coding-plan"])
  expect(registry.getModel("unit-coding-plan", "unit-model")).toBe(fixture.native.getModel("unit-coding-plan", "unit-model"))
  expect(registry.validateSelection({ providerId: "unit-coding-plan", modelId: "unit-model" })).toEqual({ ok: true })
  fixture.facts.account.providers.set("unit-coding-plan", { access: { entitled: false } })
  expect(observeNativeRegistry(fixture.runtime).accounts[0].authenticated).toBe(false)
})

test("trusted native composition retains the actual auth port and explicit Core tool list", () => {
  const fixture = publishedSnapshot()
  const registry = codingPlanRegistry(fixture.native)
  const headers = { nativePort: true }
  const hookPolicy = { nativePolicy: true }
  const routing = { nativeRouting: true }
  const selected = { providerId: "unit-coding-plan", modelId: "unit-model", options: { reasoningLevel: "disabled" } }
  const tools = ["mcp__orchestra__unit"]
  const cwd = resolve("owned", "workspace")
  const owner = {
    cwd, env: { HOME: resolve("owned", "home"), ZCODE_DATA_BASE_DIR: resolve("native-account") },
    registry, hookPolicy, providerEndpointRoutingPort: routing,
    provider: { configuredDefaultModelSelection: selected, providerRuntimeHeadersPort: headers },
  }
  const create = (workingDirectory) => nativeFactoryOptions({
    sessionId: "unit-session", workspaceHookTrustEnabled: true,
    runtimeConfig: { workingDirectory, toolAllowlist: tools, mcp: { enabled: true, servers: {} } },
  }, owner)
  expect(() => create(resolve("owned", "other"))).toThrow("Native conversation workspace differs from its process owner")
  const options = create(cwd)
  expect(options.workspaceKey).toBe(cwd)
  expect(options.providerRuntimeHeadersPort).toBe(headers)
  expect(options.providerEndpointRoutingPort).toBe(routing)
  expect(options.providerRegistry).toBe(registry)
  expect(options.configuredDefaultModelSelection).toBe(selected)
  expect(options.workspaceHookTrustEnabled).toBe(false)
  expect(options.workspaceHookPolicyProvider).toBe(hookPolicy)
  expect(options.workspaceHookReviewHost).toBeUndefined()
  expect(options.runtimeConfig.toolAllowlist).toEqual(tools)
  expect(options.runtimeConfig.toolAllowlist).not.toBe(tools)
  expect(options.env).toEqual({ HOME: resolve("owned", "home"), ZCODE_DATA_BASE_DIR: resolve("native-account") })
})
