import { resolve } from "node:path"

export const SOURCE = "82a618d43999f50b22115cfba5d602ec2c6b9e8b"
export const CLI_VERSION = "0.18.4"
export const PROTOCOL = Object.freeze({ name: "ZCode Protocol", version: 1 })

function codingPlan(access) {
  return access?.type === "zhipu-account" && access.mode === "individual-coding-plan" &&
    (access.accountType === "zai" || access.accountType === "bigmodel")
}

/** A read-only subset of the native registry, retaining native validation and change notifications. */
export function codingPlanRegistry(native) {
  const getProvider = (id) => {
    const provider = native.getProvider(id)
    return codingPlan(provider?.config.access) ? provider : undefined
  }
  return {
    getView() {
      const view = native.getView()
      return { revision: view.revision, providers: view.providers.filter((provider) => codingPlan(provider.config.access)) }
    },
    getProvider,
    getModel(providerId, modelId) {
      return getProvider(providerId) ? native.getModel(providerId, modelId) : undefined
    },
    validateSelection(selection) {
      return getProvider(selection.providerId)
        ? native.validateSelection(selection)
        : { ok: false, code: "provider-not-found", providerId: selection.providerId }
    },
    onDidChange(listener) { return native.onDidChange(listener) },
  }
}

/** Never serialize native provider/config/credential objects: copy only this non-secret contract. */
export function observeNativeRegistry(runtime) {
  const snapshot = runtime.runtime.registryService.getSnapshot()
  if (!snapshot) throw new Error("Native Provider Registry has no published snapshot")
  const accounts = new Map(snapshot.account.providers.entries())
  const registry = codingPlanRegistry(runtime.runtime.registryService)
  return {
    schema: 1,
    source: SOURCE,
    cliVersion: CLI_VERSION,
    runtimeProtocol: PROTOCOL,
    accountBasis: "native-credential-presence",
    accounts: [...snapshot.config.zcodeBuiltinProviders.entries()].flatMap(([providerId, provider]) => {
      if (!codingPlan(provider.access)) return []
      const available = registry.getProvider(providerId)
      return [{
        providerId,
        access: {
          type: "zhipu-account",
          mode: "individual-coding-plan",
          accountType: provider.access.accountType,
        },
        // Pinned standalone native code derives this bit from credential presence, not live quota.
        authenticated: accounts.get(providerId)?.access?.entitled === true,
        models: (available?.models ?? []).map((model) => {
          const reasoning = model.config.optionSpecs.reasoningLevel
          const defaultLevel = reasoning.values.at(-1)
          const maximum = model.config.optionSpecs.maxOutputTokens?.max
          return {
            modelId: model.modelId,
            reasoning: {
              values: [...reasoning.values],
              ...(defaultLevel === undefined ? {} : { defaultLevel }),
            },
            contextWindow: model.config.properties.contextWindow,
            supportsText: model.config.properties.inputFormat.supportsText === true &&
              model.config.properties.outputFormat.supportsText === true,
            supportsToolCall: model.config.properties.supportsToolCall === true,
            ...(maximum === undefined ? {} : { maxOutputTokens: maximum }),
          }
        }),
      }]
    }),
  }
}

/** Trusted composition options are applied after the original native dispatcher creates its options. */
export function nativeFactoryOptions(options, owner) {
  const tools = options.runtimeConfig?.toolAllowlist
  if (!Array.isArray(tools) || tools.length > 1024 || new Set(tools).size !== tools.length ||
      tools.some((name) => typeof name !== "string" || name.length > 512 ||
        !/^mcp__orchestra__[a-zA-Z0-9_-]+$/.test(name)))
    throw new Error("Orchestra requires an explicit Core MCP tool allowlist")
  if (resolve(options.runtimeConfig.workingDirectory ?? owner.cwd) !== owner.cwd)
    throw new Error("Native conversation workspace differs from its process owner")
  const selection = owner.provider.configuredDefaultModelSelection
  const configuredDefaultModelSelection = selection && owner.registry.validateSelection(selection).ok
    ? selection
    : undefined
  return {
    ...options,
    providerRegistry: owner.registry,
    configuredDefaultModelSelection,
    providerRuntimeHeadersPort: owner.provider.providerRuntimeHeadersPort,
    providerEndpointRoutingPort: owner.providerEndpointRoutingPort,
    env: { ...options.env, ...owner.env },
    workspaceKey: owner.cwd,
    workspaceHookTrustEnabled: false,
    workspaceHookPolicyProvider: owner.hookPolicy,
    workspaceHookReviewHost: undefined,
    browserControlPort: undefined,
    runtimeConfig: {
      ...options.runtimeConfig,
      workingDirectory: owner.cwd,
      toolAllowlist: [...tools],
      presentationSurface: "terminal",
    },
  }
}
