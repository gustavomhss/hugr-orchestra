import type { PermissionRequest, PermissionV2Request, Project } from "@/v2-types"
import type { Agent, CurrentProject, Model, Provider, ProviderListResponse } from "@/v2-wire"
import type { ServerApi } from "@/utils/server"
import type { ModelsExecutionOutput } from "@orchestra/client"
import { Agent as AgentSchema } from "@orchestra/schema/agent"
import { Schema } from "effect"

type AgentListData = Awaited<ReturnType<ServerApi["agent"]["list"]>>["data"]
type ProviderListData = Awaited<ReturnType<ServerApi["provider"]["list"]>>["data"]
type ModelListData = Awaited<ReturnType<ServerApi["model"]["list"]>>["data"]
type ModelDefaultData = Awaited<ReturnType<ServerApi["model"]["default"]>>["data"]

import { NormalizedProviderListResponse } from "@orchestra/session-ui/context"
export { pathKey as directoryKey, type PathKey as DirectoryKey } from "@/utils/path-key"

export const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

export function normalizeAgentList(input: AgentListData | Agent[]): Agent[] {
  if (input.every((agent) => !("request" in agent))) return input as Agent[]
  return (input as AgentListData).map((agent) => ({
    id: agent.id,
    name: agent.name ?? agent.id,
    native: agent.native,
    description: agent.description,
    mode: agent.mode,
    hidden: agent.hidden,
    temperature: numeric(settings(agent).temperature),
    topP: numeric(settings(agent).topP),
    color: agent.color,
    avatar: agent.avatar,
    permission: agent.permissions.map((rule) => ({
      permission: rule.action,
      pattern: rule.resource,
      action: rule.effect,
    })),
    model: agent.model && { providerID: agent.model.providerID, modelID: agent.model.id },
    variant: agent.model?.variant,
    prompt: agent.system,
    options: settings(agent),
    ...("engine" in agent && Schema.is(AgentSchema.EngineID)(agent.engine)
      ? { engine: agent.engine }
      : {}),
    steps: agent.steps,
    skills: agent.skills,
    toolkit: agent.toolkit,
  }))
}

// This fork's server sends `request: { headers, body }` without `settings`; a missing value must not throw.
function settings(agent: AgentListData[number]): Record<string, unknown> {
  return agent.request.settings ?? {}
}

function numeric(value: unknown) {
  return typeof value === "number" ? value : undefined
}

export function normalizePermissionRequest(input: PermissionV2Request | PermissionRequest): PermissionRequest {
  if ("permission" in input) return input
  return {
    id: input.id,
    sessionID: input.sessionID,
    permission: input.action,
    patterns: input.resources,
    always: input.save ?? [],
    metadata: input.metadata ?? {},
    tool:
      input.source?.type === "tool" ? { messageID: input.source.messageID, callID: input.source.callID } : undefined,
  }
}

export function normalizeProviderList(
  providers: ProviderListData | ProviderListResponse,
  models?: ModelListData,
  defaultModel?: ModelDefaultData,
): NormalizedProviderListResponse {
  if (!Array.isArray(providers)) {
    return {
      ...providers,
      all: new Map(
        providers.all.map((provider) => [
          provider.id,
          {
            ...provider,
            models: Object.fromEntries(
              Object.entries(provider.models).filter(([, model]) => model.status !== "deprecated"),
            ),
          },
        ]),
      ),
    }
  }
  const all = new Map<string, Provider>()

  for (const provider of providers) {
    all.set(provider.id, {
      id: provider.id,
      name: provider.name,
      source: "custom",
      env: [],
      options: catalogOptions(provider),
      models: {},
    })
  }

  for (const model of models ?? []) {
    const provider = all.get(model.providerID)
    if (!provider || model.status === "deprecated") continue
    provider.models[model.id] = normalizeCatalogModel(model, provider.id)
  }

  return {
    all,
    connected: providers.map((provider) => provider.id),
    defaultModel: defaultModel ? { providerID: defaultModel.providerID, modelID: defaultModel.id } : null,
    default: Object.fromEntries(
      providers.flatMap((provider) => {
        const model =
          defaultModel?.providerID === provider.id
            ? defaultModel
            : models?.find((item) => item.providerID === provider.id && item.status !== "deprecated")
        return model ? [[provider.id, model.id]] : []
      }),
    ),
  }
}

type ExecutionModel = ModelsExecutionOutput["data"]["models"][number]["model"]

export function normalizeCatalogModel(
  model: ModelListData[number] | ExecutionModel,
  providerID: string,
): Model & { costAvailable: boolean } {
  const cost = model.cost.find((item) => item.tier === undefined) ?? model.cost[0]
  return {
    id: model.id,
    providerID: model.providerID,
    api: {
      id: "modelID" in model ? model.modelID : (model.api?.id ?? model.id),
      url: "",
      npm:
        ("modelID" in model ? model.package : model.api?.type === "aisdk" ? model.api.package : undefined) ??
        providerID,
    },
    name: model.name,
    family: model.family,
    capabilities: {
      temperature: false,
      reasoning: false,
      attachment: model.capabilities.input.some((item) => item !== "text"),
      toolcall: model.capabilities.tools,
      input: {
        text: model.capabilities.input.includes("text"),
        audio: model.capabilities.input.includes("audio"),
        image: model.capabilities.input.includes("image"),
        video: model.capabilities.input.includes("video"),
        pdf: model.capabilities.input.includes("pdf"),
      },
      output: {
        text: model.capabilities.output.includes("text"),
        audio: model.capabilities.output.includes("audio"),
        image: model.capabilities.output.includes("image"),
        video: model.capabilities.output.includes("video"),
        pdf: model.capabilities.output.includes("pdf"),
      },
      interleaved: false,
    },
    cost: {
      input: cost?.input ?? 0,
      output: cost?.output ?? 0,
      cache: {
        read: cost?.cache.read ?? 0,
        write: cost?.cache.write ?? 0,
      },
    },
    // Keep missing pricing distinguishable from explicit free pricing in Context metrics.
    costAvailable: cost !== undefined,
    limit: model.limit,
    status: model.status,
    options: catalogOptions(model),
    headers: "headers" in model ? (model.headers ?? {}) : {},
    release_date: new Date(model.time.released).toISOString().slice(0, 10),
    variants:
      "modelID" in model
        ? Object.fromEntries(model.variants.map((variant) => [variant.id, variant.settings ?? {}]))
        : Object.fromEntries(model.variants.map((variant) => [variant.id, {}])),
  }
}

// The vendored client used top-level settings; current Protocol puts transport settings in api.
// Preserve host-only markers and every other option without inventing a connection or engine.
function catalogOptions(item: { readonly settings?: Record<string, unknown>; readonly api?: object }) {
  const api = "api" in item && item.api && typeof item.api === "object" ? item.api : undefined
  const options =
    api && "settings" in api && api.settings && typeof api.settings === "object" ? api.settings : undefined
  return { ...item.settings, ...options }
}

export function sanitizeProject(project: Project) {
  if (!project.icon?.url && !project.icon?.override) return project
  return {
    ...project,
    icon: {
      ...project.icon,
      url: undefined,
      override: undefined,
    },
  }
}

export function normalizeProjectInfo(project: Project): Project {
  return {
    ...project,
    vcs: project.vcs === "git" ? "git" : undefined,
  }
}
