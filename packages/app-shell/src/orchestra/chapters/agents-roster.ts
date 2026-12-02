import type { Agent, Provider } from "@/v2-wire"
import type { AgentFileAction, AgentFileInfo, AgentFileInput, AgentFilePermission } from "@/v2-types"
import { agentKey } from "@/context/agent-identity"
import { modelUnavailable } from "@/components/subagent-model-rules"
import { modelSupportsExecution } from "@/hooks/model-execution"

export function agentModels(providers: readonly Provider[], engine?: Agent["engine"]) {
  return providers.map((provider) => ({
    id: provider.id,
    name: provider.name,
    models: Object.values(provider.models)
      .filter((model) => modelSupportsExecution(provider.id, provider, model, engine))
      .map((model) => ({
        value: `${provider.id}/${model.id}`,
        label: model.name,
        unavailable: modelUnavailable(model),
      })),
  }))
}

export type ModelGroup = ReturnType<typeof agentModels>[number]

// The tool permissions an agent file can override, in the order the profile settings list them.
export const PERMISSION_TOOLS = [
  "read",
  "edit",
  "glob",
  "grep",
  "list",
  "bash",
  "task",
  "skill",
  "lsp",
  "todowrite",
  "webfetch",
  "websearch",
  "external_directory",
  "doom_loop",
] as const

/** The rule that covers every tool of a configured MCP server, named as core names them: `<server>_<tool>`, sanitized. */
export function mcpPermission(server: string) {
  return `${server.replace(/[^a-zA-Z0-9_-]/g, "_")}_*`
}
export type PermissionChoice = "inherit" | "custom" | AgentFileAction
export type AgentMode = NonNullable<AgentFileInput["mode"]>
export const AGENT_MODES: AgentMode[] = ["primary", "subagent", "all"]

export type AgentDraft = {
  name: string
  mode: AgentMode
  description: string
  model: string
  avatar: string
  steps: string
  system: string
  /** The built-in tools, then one entry per configured MCP server (`mcpPermission`). */
  permission: Record<string, PermissionChoice>
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
// Windows refuses these as file names whatever the extension; the server rejects them too.
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i

export function agentRoster(agents: readonly Agent[]) {
  return agents
    .filter((agent) => !agent.hidden)
    .map((agent) => ({
      agent,
      subagent: agent.mode === "subagent",
      // This action opens the main conversation. Direct seats have their own entry point.
      chat: agentKey(agent) === "maestro",
    }))
}

/**
 * The picture an agent shows: its own choice, else the bundled portrait named after its id (`seat-<id>`), which
 * exists only for native seats. Ids are unique, so a custom agent never takes a seat's portrait.
 */
export function agentAvatar(agent: Agent) {
  return agent.avatar || `lib:seat-${agentKey(agent)}`
}

export function errorStatus(error: unknown) {
  if (!(error instanceof Error) || !error.cause || typeof error.cause !== "object") return
  return "status" in error.cause && typeof error.cause.status === "number" ? error.cause.status : undefined
}

export function errorKind(error: unknown) {
  if (!(error instanceof Error) || !error.cause || typeof error.cause !== "object") return
  return "kind" in error.cause && typeof error.cause.kind === "string" ? error.cause.kind : undefined
}

export function agentUnavailable(error: unknown) {
  const status = errorStatus(error)
  return status === 404 || status === 405
}

export function modelKey(agent: Agent) {
  return agent.model ? `${agent.model.providerID}/${agent.model.modelID}` : ""
}

/** The conductor keeps its stable identity and main-conversation role. */
export function isMaestro(agent: Agent | undefined) {
  return !!agent && agentKey(agent) === "maestro"
}

/** Older servers do not expose lifecycle ownership; an absent fact never enables a destructive control. */
export function configurableAgent(agent: Agent | undefined) {
  return !agent || (agent.native === false && !isMaestro(agent))
}

/** Native specialist policy is appended after project configuration; its file cannot edit that policy. */
export function editablePermissions(agent: Agent | undefined) {
  return !agent || isMaestro(agent) || agent.native === false
}

export function agentRole(agent: Agent) {
  if (isMaestro(agent)) return "coordinator" as const
  if (agent.mode === "subagent") return "subagent" as const
  return agent.mode === "all" ? ("all" as const) : ("primary" as const)
}

/** Existing agents are always addressed by id, including removal and labels containing spaces. */
export function agentFileTarget(draft: AgentDraft, agent: Agent | undefined) {
  return agent ? agentKey(agent) : draft.name.trim()
}

/**
 * Seeds the editor from the project file first, then from the agent the server resolved. Maestro is always primary,
 * whatever a hand-edited file says, so saving writes it back as primary.
 */
export function agentDraft(
  agent: Agent | undefined,
  file: AgentFileInfo | undefined,
  servers: readonly string[] = [],
): AgentDraft {
  const steps = file?.steps ?? agent?.steps
  return {
    name: isMaestro(agent) ? "maestro" : (agent?.name ?? ""),
    mode: isMaestro(agent)
      ? "primary"
      : agent && !configurableAgent(agent)
        ? agent.mode
        : (file?.mode ?? agent?.mode ?? "subagent"),
    description: file?.description ?? agent?.description ?? "",
    model: file?.model ?? "",
    avatar: file?.avatar ?? agent?.avatar ?? "",
    steps: steps === undefined ? "" : String(steps),
    system: file?.system ?? agent?.prompt ?? "",
    permission: Object.fromEntries(
      [...PERMISSION_TOOLS, ...servers.map(mcpPermission)].map((tool) => [tool, permissionChoice(file?.permission, tool)]),
    ),
  }
}

/**
 * Builds the file payload. A value the file does not set and the user left at the resolved value stays out,
 * so saving never freezes a built-in default into the file. Untouched rules keep their order; explicit changes
 * go last so a later wildcard cannot silently undo the selected action. Pattern maps and unlisted tools stay.
 */
export function agentFileInput(
  draft: AgentDraft,
  file: AgentFileInfo | undefined,
  agent: Agent | undefined,
): AgentFileInput {
  const resolved = agent ? agentDraft(agent, undefined) : undefined
  const keep = (key: "mode" | "description" | "avatar" | "steps" | "system", value: string) =>
    value !== "" && (file?.[key] !== undefined || !resolved || resolved[key].trim() !== value)
  const description = draft.description.trim()
  const steps = draft.steps.trim()
  const system = draft.system.trim()
  const current = file?.permission ?? {}
  const permission = Object.fromEntries([
    ...Object.entries(current).flatMap(([tool, value]): [string, AgentFilePermission][] => {
      const choice = draft.permission[tool]
      if (choice === undefined || choice === "custom") return [[tool, value]]
      if (choice === "inherit" || choice !== permissionChoice(current, tool)) return []
      return [[tool, choice]]
    }),
    ...Object.entries(draft.permission).flatMap(([tool, choice]): [string, AgentFilePermission][] =>
      choice === "inherit" || choice === "custom" || choice === permissionChoice(current, tool)
        ? []
        : [[tool, choice]],
    ),
  ])
  return {
    ...(isMaestro(agent)
      ? { mode: "primary" }
      : !configurableAgent(agent)
        ? {}
        : keep("mode", draft.mode)
          ? { mode: draft.mode }
          : {}),
    ...(keep("description", description) ? { description } : {}),
    // The empty choice removes the file override. Any chosen model is explicit, even if it matches inheritance.
    ...(draft.model ? { model: draft.model } : {}),
    ...(keep("avatar", draft.avatar) ? { avatar: draft.avatar } : {}),
    ...(keep("steps", steps) ? { steps: Number(steps) } : {}),
    ...(keep("system", system) ? { system } : {}),
    permission: editablePermissions(agent) ? permission : current,
    revision: file?.revision ?? "",
  }
}

/** Disabling keeps what the file defines, so restoring the agent only takes removing `disable: true`. */
export function removeInput(file: AgentFileInfo | undefined): AgentFileInput {
  return {
    description: file?.description,
    mode: file?.mode,
    model: file?.model,
    avatar: file?.avatar,
    steps: file?.steps,
    system: file?.system,
    permission: file?.permission,
    disable: true,
    ...(file ? { revision: file.revision } : {}),
  }
}

/** The write that undoes `removeInput`: the same definition without `disable`, which the server drops from the file. */
export function restoreInput(file: AgentFileInfo): AgentFileInput {
  return { ...removeInput(file), disable: undefined }
}

export function draftError(draft: AgentDraft, names: readonly string[], creating: boolean) {
  const name = draft.name.trim()
  if (creating && (!NAME.test(name) || RESERVED.test(name))) return "name" as const
  if (creating && names.some((item) => item.toLowerCase() === name.toLowerCase())) return "duplicate" as const
  const steps = draft.steps.trim()
  if (steps && !(/^\d+$/.test(steps) && Number(steps) > 0)) return "steps" as const
}

/**
 * What a tool falls back to without this agent's override. The server returns the merged ruleset with
 * the file's rules last, so drop the last copy of each override rule and read the remaining `*` rule.
 */
export function inheritedAction(rules: Agent["permission"], tool: string, override: AgentFilePermission | undefined) {
  const own = override === undefined ? [] : typeof override === "string" ? [["*", override]] : Object.entries(override)
  const remaining = own.reduce((list, [pattern, action]) => {
    const index = list.findLastIndex(
      (rule) => rule.permission === tool && rule.pattern === pattern && rule.action === action,
    )
    return index === -1 ? list : list.toSpliced(index, 1)
  }, rules)
  return remaining.findLast((rule) => rule.pattern === "*" && wildcard(rule.permission, tool))?.action
}

/** A scalar overridden by a later rule must not appear as an effective action in the editor. */
export function permissionChoice(permission: AgentFileInfo["permission"], tool: string): PermissionChoice {
  const value = permission?.[tool]
  if (value === undefined) return "inherit"
  if (typeof value !== "string") return "custom"
  const entries = Object.entries(permission ?? {})
  const later = entries.slice(entries.findIndex(([key]) => key === tool) + 1)
  // MCP rows name a tool family, so a later rule for a member can also narrow or replace that family's policy.
  return later.some(
    ([key, action]) => (wildcard(key, tool) || wildcard(tool, key)) && action !== value,
  )
    ? "custom"
    : value
}

function wildcard(pattern: string, value: string) {
  if (pattern === value || pattern === "*") return true
  if (!pattern.includes("*")) return false
  const source = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*")
  return new RegExp(`^${source}$`).test(value)
}
