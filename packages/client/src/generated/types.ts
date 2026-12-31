import type { AtlasWorkspaceImpactEncoded } from "../wire"

import type { SessionEventEncoded } from "../wire"

import type { OrchestraEventEncoded } from "@orchestra/protocol/groups/event"

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<JsonValue>
  | { readonly [key: string]: JsonValue }

export type HealthGetOutput = { readonly healthy: true; readonly pid?: number | undefined; readonly version: string }

export type LocationGetInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type LocationGetOutput = {
  readonly directory: string
  readonly workspaceID?: string
  readonly project: { readonly id: string; readonly directory: string }
}

export type LocationPathsOutput = { readonly home: string }

export type AgentsListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AgentsListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly name?: string
    readonly native?: boolean
    readonly engine?: string
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly request: {
      readonly headers: { readonly [x: string]: string }
      readonly body: { readonly [x: string]: JsonValue }
    }
    readonly system?: string
    readonly description?: string
    readonly mode: "subagent" | "primary" | "all"
    readonly hidden: boolean
    readonly color?: string | "primary" | "secondary" | "accent" | "success" | "warning" | "error" | "info"
    readonly avatar?: string
    readonly steps?: number
    readonly skills?: ReadonlyArray<{
      readonly name: string
      readonly description?: string
      readonly when?: string
      readonly parent?: string
    }>
    readonly toolkit?: "backend" | "research"
    readonly permissions: ReadonlyArray<{
      readonly action: string
      readonly resource: string
      readonly effect: "allow" | "deny" | "ask"
    }>
  }>
}

export type AgentsDetailInput = {
  readonly agentID: { readonly agentID: string }["agentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AgentsDetailOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly tools: ReadonlyArray<{ readonly name: string; readonly description: string }>
    readonly skills: ReadonlyArray<{
      readonly name: string
      readonly description?: string | null
      readonly location: string
    }>
    readonly engines: ReadonlyArray<{
      readonly id: string
      readonly version: string
      readonly license: string
      readonly upstream: string
      readonly role: "generator" | "check" | "indexer" | "oracle"
      readonly input: string
      readonly status: "absent" | "fetching" | "ready" | "failed" | "unsupported"
    }>
  }
}

export type AgentsGetFileInput = {
  readonly agentID: { readonly agentID: string }["agentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type AgentsGetFileOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly path: string
    readonly exists: boolean
    readonly revision: string
    readonly invalid?: boolean
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
  }
}

export type AgentsUpdateFileInput = {
  readonly agentID: { readonly agentID: string }["agentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly description?: {
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
    readonly revision?: string
  }["description"]
  readonly mode?: {
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
    readonly revision?: string
  }["mode"]
  readonly model?: {
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
    readonly revision?: string
  }["model"]
  readonly avatar?: {
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
    readonly revision?: string
  }["avatar"]
  readonly steps?: {
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
    readonly revision?: string
  }["steps"]
  readonly system?: {
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
    readonly revision?: string
  }["system"]
  readonly permission?: {
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
    readonly revision?: string
  }["permission"]
  readonly disable?: {
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
    readonly revision?: string
  }["disable"]
  readonly revision?: {
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
    readonly revision?: string
  }["revision"]
}

export type AgentsUpdateFileOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly path: string
    readonly exists: boolean
    readonly revision: string
    readonly invalid?: boolean
    readonly description?: string
    readonly mode?: "subagent" | "primary" | "all"
    readonly model?: string
    readonly avatar?: string
    readonly steps?: number
    readonly system?: string
    readonly permission?: {
      readonly [x: string]: ("allow" | "ask" | "deny") | { readonly [x: string]: "allow" | "ask" | "deny" }
    }
    readonly disable?: boolean
  }
}

export type SessionsListInput = {
  readonly workspace?: {
    readonly workspace?: string | undefined
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly search?: string | undefined
    readonly includeArchived?: boolean | undefined
    readonly directory?: string | undefined
    readonly project?: string | undefined
    readonly subpath?: string | undefined
    readonly cursor?: string | undefined
  }["workspace"]
  readonly limit?: {
    readonly workspace?: string | undefined
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly search?: string | undefined
    readonly includeArchived?: boolean | undefined
    readonly directory?: string | undefined
    readonly project?: string | undefined
    readonly subpath?: string | undefined
    readonly cursor?: string | undefined
  }["limit"]
  readonly order?: {
    readonly workspace?: string | undefined
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly search?: string | undefined
    readonly includeArchived?: boolean | undefined
    readonly directory?: string | undefined
    readonly project?: string | undefined
    readonly subpath?: string | undefined
    readonly cursor?: string | undefined
  }["order"]
  readonly search?: {
    readonly workspace?: string | undefined
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly search?: string | undefined
    readonly includeArchived?: boolean | undefined
    readonly directory?: string | undefined
    readonly project?: string | undefined
    readonly subpath?: string | undefined
    readonly cursor?: string | undefined
  }["search"]
  readonly includeArchived?: {
    readonly workspace?: string | undefined
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly search?: string | undefined
    readonly includeArchived?: boolean | undefined
    readonly directory?: string | undefined
    readonly project?: string | undefined
    readonly subpath?: string | undefined
    readonly cursor?: string | undefined
  }["includeArchived"]
  readonly directory?: {
    readonly workspace?: string | undefined
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly search?: string | undefined
    readonly includeArchived?: boolean | undefined
    readonly directory?: string | undefined
    readonly project?: string | undefined
    readonly subpath?: string | undefined
    readonly cursor?: string | undefined
  }["directory"]
  readonly project?: {
    readonly workspace?: string | undefined
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly search?: string | undefined
    readonly includeArchived?: boolean | undefined
    readonly directory?: string | undefined
    readonly project?: string | undefined
    readonly subpath?: string | undefined
    readonly cursor?: string | undefined
  }["project"]
  readonly subpath?: {
    readonly workspace?: string | undefined
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly search?: string | undefined
    readonly includeArchived?: boolean | undefined
    readonly directory?: string | undefined
    readonly project?: string | undefined
    readonly subpath?: string | undefined
    readonly cursor?: string | undefined
  }["subpath"]
  readonly cursor?: {
    readonly workspace?: string | undefined
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly search?: string | undefined
    readonly includeArchived?: boolean | undefined
    readonly directory?: string | undefined
    readonly project?: string | undefined
    readonly subpath?: string | undefined
    readonly cursor?: string | undefined
  }["cursor"]
}

export type SessionsListOutput = {
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly parentID?: string
    readonly projectID: string
    readonly agent?: string
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly subagentModels?:
      | { readonly mode: "inherit" }
      | {
          readonly mode: "allowlist"
          readonly models: ReadonlyArray<{
            readonly id: string
            readonly providerID: string
            readonly variant?: string
          }>
        }
    readonly cost: number
    readonly tokens: {
      readonly input: number
      readonly output: number
      readonly reasoning: number
      readonly cache: { readonly read: number; readonly write: number }
    }
    readonly time: { readonly created: number; readonly updated: number; readonly archived?: number }
    readonly title: string
    readonly location: { readonly directory: string; readonly workspaceID?: string }
    readonly subpath?: string
    readonly revert?: {
      readonly messageID: string
      readonly partID?: string
      readonly snapshot?: string
      readonly diff?: string
      readonly files?: ReadonlyArray<{
        readonly path: string
        readonly status: "added" | "modified" | "deleted"
        readonly additions: number
        readonly deletions: number
        readonly patch: string
      }>
    }
  }>
  readonly cursor: { readonly previous?: string | null; readonly next?: string | null }
}

export type SessionsCreateInput = {
  readonly id?: {
    readonly id?: string | null
    readonly agent?: string | null
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string } | null
    readonly location?: { readonly directory: string; readonly workspaceID?: string } | null
  }["id"]
  readonly agent?: {
    readonly id?: string | null
    readonly agent?: string | null
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string } | null
    readonly location?: { readonly directory: string; readonly workspaceID?: string } | null
  }["agent"]
  readonly model?: {
    readonly id?: string | null
    readonly agent?: string | null
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string } | null
    readonly location?: { readonly directory: string; readonly workspaceID?: string } | null
  }["model"]
  readonly location?: {
    readonly id?: string | null
    readonly agent?: string | null
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string } | null
    readonly location?: { readonly directory: string; readonly workspaceID?: string } | null
  }["location"]
}

export type SessionsCreateOutput = {
  readonly data: {
    readonly id: string
    readonly parentID?: string
    readonly projectID: string
    readonly agent?: string
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly subagentModels?:
      | { readonly mode: "inherit" }
      | {
          readonly mode: "allowlist"
          readonly models: ReadonlyArray<{
            readonly id: string
            readonly providerID: string
            readonly variant?: string
          }>
        }
    readonly cost: number
    readonly tokens: {
      readonly input: number
      readonly output: number
      readonly reasoning: number
      readonly cache: { readonly read: number; readonly write: number }
    }
    readonly time: { readonly created: number; readonly updated: number; readonly archived?: number }
    readonly title: string
    readonly location: { readonly directory: string; readonly workspaceID?: string }
    readonly subpath?: string
    readonly revert?: {
      readonly messageID: string
      readonly partID?: string
      readonly snapshot?: string
      readonly diff?: string
      readonly files?: ReadonlyArray<{
        readonly path: string
        readonly status: "added" | "modified" | "deleted"
        readonly additions: number
        readonly deletions: number
        readonly patch: string
      }>
    }
  }
}["data"]

export type SessionsActiveOutput = { readonly data: { readonly [x: string]: { readonly type: "running" } } }["data"]

export type SessionsGetInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsGetOutput = {
  readonly data: {
    readonly id: string
    readonly parentID?: string
    readonly projectID: string
    readonly agent?: string
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly subagentModels?:
      | { readonly mode: "inherit" }
      | {
          readonly mode: "allowlist"
          readonly models: ReadonlyArray<{
            readonly id: string
            readonly providerID: string
            readonly variant?: string
          }>
        }
    readonly cost: number
    readonly tokens: {
      readonly input: number
      readonly output: number
      readonly reasoning: number
      readonly cache: { readonly read: number; readonly write: number }
    }
    readonly time: { readonly created: number; readonly updated: number; readonly archived?: number }
    readonly title: string
    readonly location: { readonly directory: string; readonly workspaceID?: string }
    readonly subpath?: string
    readonly revert?: {
      readonly messageID: string
      readonly partID?: string
      readonly snapshot?: string
      readonly diff?: string
      readonly files?: ReadonlyArray<{
        readonly path: string
        readonly status: "added" | "modified" | "deleted"
        readonly additions: number
        readonly deletions: number
        readonly patch: string
      }>
    }
  }
}["data"]

export type SessionsRecoveryInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsRecoveryOutput = {
  readonly data: {
    readonly sessionID: string
    readonly state: "idle" | "pending" | "running" | "held"
    readonly wakePending: boolean
    readonly continuation?: { readonly step: number; readonly terminal: boolean }
    readonly attempt?: {
      readonly id: string
      readonly phase: "preparing" | "dispatching" | "settled" | "held" | "resolved"
      readonly step: number
      readonly terminal: boolean
      readonly startedAt: number
      readonly dispatchedAt?: number
      readonly finishedAt?: number
      readonly reason?: string
      readonly resolution?: "stop" | "summarize"
      readonly note?: string
      readonly tools: ReadonlyArray<{
        readonly callID: string
        readonly name: string
        readonly executor: "orchestra" | "host" | "provider"
        readonly outcome: "succeeded" | "failed" | "unknown"
        readonly source?: "runtime" | "operator"
        readonly evidence?: string
      }>
    }
    readonly review?: {
      readonly id: string
      readonly phase: "preparing" | "dispatching" | "settled" | "held" | "resolved"
      readonly step: number
      readonly terminal: boolean
      readonly startedAt: number
      readonly dispatchedAt?: number
      readonly finishedAt?: number
      readonly reason?: string
      readonly resolution?: "stop" | "summarize"
      readonly note?: string
      readonly tools: ReadonlyArray<{
        readonly callID: string
        readonly name: string
        readonly executor: "orchestra" | "host" | "provider"
        readonly outcome: "succeeded" | "failed" | "unknown"
        readonly source?: "runtime" | "operator"
        readonly evidence?: string
      }>
    }
  }
}["data"]

export type SessionsReconcileRecoveryInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly attemptID: {
    readonly attemptID: string
    readonly action: "stop" | "summarize"
    readonly note: string
    readonly tools: ReadonlyArray<{
      readonly callID: string
      readonly outcome: "succeeded" | "failed" | "unknown"
      readonly evidence: string
    }>
  }["attemptID"]
  readonly action: {
    readonly attemptID: string
    readonly action: "stop" | "summarize"
    readonly note: string
    readonly tools: ReadonlyArray<{
      readonly callID: string
      readonly outcome: "succeeded" | "failed" | "unknown"
      readonly evidence: string
    }>
  }["action"]
  readonly note: {
    readonly attemptID: string
    readonly action: "stop" | "summarize"
    readonly note: string
    readonly tools: ReadonlyArray<{
      readonly callID: string
      readonly outcome: "succeeded" | "failed" | "unknown"
      readonly evidence: string
    }>
  }["note"]
  readonly tools: {
    readonly attemptID: string
    readonly action: "stop" | "summarize"
    readonly note: string
    readonly tools: ReadonlyArray<{
      readonly callID: string
      readonly outcome: "succeeded" | "failed" | "unknown"
      readonly evidence: string
    }>
  }["tools"]
}

export type SessionsReconcileRecoveryOutput = {
  readonly data: {
    readonly sessionID: string
    readonly state: "idle" | "pending" | "running" | "held"
    readonly wakePending: boolean
    readonly continuation?: { readonly step: number; readonly terminal: boolean }
    readonly attempt?: {
      readonly id: string
      readonly phase: "preparing" | "dispatching" | "settled" | "held" | "resolved"
      readonly step: number
      readonly terminal: boolean
      readonly startedAt: number
      readonly dispatchedAt?: number
      readonly finishedAt?: number
      readonly reason?: string
      readonly resolution?: "stop" | "summarize"
      readonly note?: string
      readonly tools: ReadonlyArray<{
        readonly callID: string
        readonly name: string
        readonly executor: "orchestra" | "host" | "provider"
        readonly outcome: "succeeded" | "failed" | "unknown"
        readonly source?: "runtime" | "operator"
        readonly evidence?: string
      }>
    }
    readonly review?: {
      readonly id: string
      readonly phase: "preparing" | "dispatching" | "settled" | "held" | "resolved"
      readonly step: number
      readonly terminal: boolean
      readonly startedAt: number
      readonly dispatchedAt?: number
      readonly finishedAt?: number
      readonly reason?: string
      readonly resolution?: "stop" | "summarize"
      readonly note?: string
      readonly tools: ReadonlyArray<{
        readonly callID: string
        readonly name: string
        readonly executor: "orchestra" | "host" | "provider"
        readonly outcome: "succeeded" | "failed" | "unknown"
        readonly source?: "runtime" | "operator"
        readonly evidence?: string
      }>
    }
  }
}["data"]

export type SessionsArchiveInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly archived: { readonly archived: boolean }["archived"]
}

export type SessionsArchiveOutput = void

export type SessionsRenameInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly title: { readonly title: string }["title"]
}

export type SessionsRenameOutput = void

export type SessionsRemoveInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsRemoveOutput = void

export type SessionsGetSubagentModelsInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsGetSubagentModelsOutput = {
  readonly data:
    | { readonly mode: "inherit" }
    | {
        readonly mode: "allowlist"
        readonly models: ReadonlyArray<{ readonly id: string; readonly providerID: string; readonly variant?: string }>
      }
}["data"]

export type SessionsSetSubagentModelsInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly policy: {
    readonly policy:
      | { readonly mode: "inherit" }
      | {
          readonly mode: "allowlist"
          readonly models: ReadonlyArray<{
            readonly id: string
            readonly providerID: string
            readonly variant?: string
          }>
        }
  }["policy"]
}

export type SessionsSetSubagentModelsOutput = {
  readonly data:
    | { readonly mode: "inherit" }
    | {
        readonly mode: "allowlist"
        readonly models: ReadonlyArray<{ readonly id: string; readonly providerID: string; readonly variant?: string }>
      }
}["data"]

export type SessionsGetPermissionInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsGetPermissionOutput = {
  readonly data: ReadonlyArray<{
    readonly permission: string
    readonly pattern: string
    readonly action: "allow" | "deny" | "ask"
  }>
}["data"]

export type SessionsSetPermissionInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly permission: {
    readonly permission: ReadonlyArray<{
      readonly permission: string
      readonly pattern: string
      readonly action: "allow" | "deny" | "ask"
    }>
  }["permission"]
}

export type SessionsSetPermissionOutput = {
  readonly data: ReadonlyArray<{
    readonly permission: string
    readonly pattern: string
    readonly action: "allow" | "deny" | "ask"
  }>
}["data"]

export type SessionsSwitchAgentInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly agent: { readonly agent: string }["agent"]
}

export type SessionsSwitchAgentOutput = void

export type SessionsSwitchModelInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly model: {
    readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
  }["model"]
}

export type SessionsSwitchModelOutput = void

export type SessionsPromptInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly id?: {
    readonly id?: string | null
    readonly prompt: {
      readonly text: string
      readonly files?: ReadonlyArray<{
        readonly uri: string
        readonly name?: string
        readonly description?: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
      readonly agents?: ReadonlyArray<{
        readonly name: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
    }
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["id"]
  readonly prompt: {
    readonly id?: string | null
    readonly prompt: {
      readonly text: string
      readonly files?: ReadonlyArray<{
        readonly uri: string
        readonly name?: string
        readonly description?: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
      readonly agents?: ReadonlyArray<{
        readonly name: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
    }
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["prompt"]
  readonly delivery?: {
    readonly id?: string | null
    readonly prompt: {
      readonly text: string
      readonly files?: ReadonlyArray<{
        readonly uri: string
        readonly name?: string
        readonly description?: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
      readonly agents?: ReadonlyArray<{
        readonly name: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
    }
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["delivery"]
  readonly resume?: {
    readonly id?: string | null
    readonly prompt: {
      readonly text: string
      readonly files?: ReadonlyArray<{
        readonly uri: string
        readonly name?: string
        readonly description?: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
      readonly agents?: ReadonlyArray<{
        readonly name: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
    }
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["resume"]
}

export type SessionsPromptOutput = {
  readonly data: {
    readonly admittedSeq: number
    readonly id: string
    readonly sessionID: string
    readonly prompt: {
      readonly text: string
      readonly files?: ReadonlyArray<{
        readonly uri: string
        readonly mime: string
        readonly name?: string
        readonly description?: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
      readonly agents?: ReadonlyArray<{
        readonly name: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
    }
    readonly promptContext?: { readonly reminders: ReadonlyArray<string> }
    readonly delivery: "steer" | "queue"
    readonly timeCreated: number
    readonly promotedSeq?: number
  }
}["data"]

export type SessionsCommandInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly id?: {
    readonly id?: string | null
    readonly command: string
    readonly arguments?: string | null
    readonly files?: ReadonlyArray<{
      readonly uri: string
      readonly name?: string
      readonly description?: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly agents?: ReadonlyArray<{
      readonly name: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["id"]
  readonly command: {
    readonly id?: string | null
    readonly command: string
    readonly arguments?: string | null
    readonly files?: ReadonlyArray<{
      readonly uri: string
      readonly name?: string
      readonly description?: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly agents?: ReadonlyArray<{
      readonly name: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["command"]
  readonly arguments?: {
    readonly id?: string | null
    readonly command: string
    readonly arguments?: string | null
    readonly files?: ReadonlyArray<{
      readonly uri: string
      readonly name?: string
      readonly description?: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly agents?: ReadonlyArray<{
      readonly name: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["arguments"]
  readonly files?: {
    readonly id?: string | null
    readonly command: string
    readonly arguments?: string | null
    readonly files?: ReadonlyArray<{
      readonly uri: string
      readonly name?: string
      readonly description?: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly agents?: ReadonlyArray<{
      readonly name: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["files"]
  readonly agents?: {
    readonly id?: string | null
    readonly command: string
    readonly arguments?: string | null
    readonly files?: ReadonlyArray<{
      readonly uri: string
      readonly name?: string
      readonly description?: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly agents?: ReadonlyArray<{
      readonly name: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["agents"]
  readonly delivery?: {
    readonly id?: string | null
    readonly command: string
    readonly arguments?: string | null
    readonly files?: ReadonlyArray<{
      readonly uri: string
      readonly name?: string
      readonly description?: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly agents?: ReadonlyArray<{
      readonly name: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["delivery"]
  readonly resume?: {
    readonly id?: string | null
    readonly command: string
    readonly arguments?: string | null
    readonly files?: ReadonlyArray<{
      readonly uri: string
      readonly name?: string
      readonly description?: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly agents?: ReadonlyArray<{
      readonly name: string
      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
    }>
    readonly delivery?: "steer" | "queue" | null
    readonly resume?: boolean | null
  }["resume"]
}

export type SessionsCommandOutput = {
  readonly data: {
    readonly admittedSeq: number
    readonly id: string
    readonly sessionID: string
    readonly prompt: {
      readonly text: string
      readonly files?: ReadonlyArray<{
        readonly uri: string
        readonly mime: string
        readonly name?: string
        readonly description?: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
      readonly agents?: ReadonlyArray<{
        readonly name: string
        readonly source?: { readonly start: number; readonly end: number; readonly text: string }
      }>
    }
    readonly promptContext?: { readonly reminders: ReadonlyArray<string> }
    readonly delivery: "steer" | "queue"
    readonly timeCreated: number
    readonly promotedSeq?: number
  }
}["data"]

export type SessionsCompactInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsCompactOutput = { readonly data: { readonly compacted: boolean } }["data"]

export type SessionsForkInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly messageID?: { readonly messageID?: string | undefined }["messageID"]
}

export type SessionsForkOutput = {
  readonly data: {
    readonly id: string
    readonly parentID?: string
    readonly projectID: string
    readonly agent?: string
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly subagentModels?:
      | { readonly mode: "inherit" }
      | {
          readonly mode: "allowlist"
          readonly models: ReadonlyArray<{
            readonly id: string
            readonly providerID: string
            readonly variant?: string
          }>
        }
    readonly cost: number
    readonly tokens: {
      readonly input: number
      readonly output: number
      readonly reasoning: number
      readonly cache: { readonly read: number; readonly write: number }
    }
    readonly time: { readonly created: number; readonly updated: number; readonly archived?: number }
    readonly title: string
    readonly location: { readonly directory: string; readonly workspaceID?: string }
    readonly subpath?: string
    readonly revert?: {
      readonly messageID: string
      readonly partID?: string
      readonly snapshot?: string
      readonly diff?: string
      readonly files?: ReadonlyArray<{
        readonly path: string
        readonly status: "added" | "modified" | "deleted"
        readonly additions: number
        readonly deletions: number
        readonly patch: string
      }>
    }
  }
}["data"]

export type SessionsMoveInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly location: {
    readonly location: { readonly directory: string; readonly workspaceID?: string }
    readonly moveChanges?: boolean | null
  }["location"]
  readonly moveChanges?: {
    readonly location: { readonly directory: string; readonly workspaceID?: string }
    readonly moveChanges?: boolean | null
  }["moveChanges"]
}

export type SessionsMoveOutput = void

export type SessionsShellInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly id?: { readonly id?: string | undefined; readonly command: string }["id"]
  readonly command: { readonly id?: string | undefined; readonly command: string }["command"]
}

export type SessionsShellOutput = void

export type SessionsSkillInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly skill: { readonly skill: string; readonly resume?: boolean | undefined }["skill"]
  readonly resume?: { readonly skill: string; readonly resume?: boolean | undefined }["resume"]
}

export type SessionsSkillOutput = void

export type SessionsSyntheticInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly id?: { readonly id?: string | undefined; readonly text: string; readonly resume?: boolean | undefined }["id"]
  readonly text: {
    readonly id?: string | undefined
    readonly text: string
    readonly resume?: boolean | undefined
  }["text"]
  readonly resume?: {
    readonly id?: string | undefined
    readonly text: string
    readonly resume?: boolean | undefined
  }["resume"]
}

export type SessionsSyntheticOutput = { readonly data: { readonly id: string } }["data"]

export type SessionsGenerateInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly prompt: { readonly prompt: string }["prompt"]
}

export type SessionsGenerateOutput = { readonly data: { readonly text: string } }["data"]

export type SessionsTodoInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsTodoOutput = {
  readonly data: ReadonlyArray<{ readonly content: string; readonly status: string; readonly priority: string }>
}["data"]

export type SessionsWaitInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsWaitOutput = void

export type SessionsDiffInput = {
  readonly sessionID: { readonly sessionID: string; readonly messageID: string }["sessionID"]
  readonly messageID: { readonly sessionID: string; readonly messageID: string }["messageID"]
  readonly context?: { readonly context?: number | undefined }["context"]
}

export type SessionsDiffOutput = {
  readonly data: ReadonlyArray<{
    readonly path: string
    readonly status: "added" | "modified" | "deleted"
    readonly additions: number
    readonly deletions: number
    readonly patch: string
  }>
}["data"]

export type SessionsStageInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly messageID: { readonly messageID: string; readonly files?: boolean | undefined }["messageID"]
  readonly files?: { readonly messageID: string; readonly files?: boolean | undefined }["files"]
}

export type SessionsStageOutput = {
  readonly data: {
    readonly messageID: string
    readonly partID?: string
    readonly snapshot?: string
    readonly diff?: string
    readonly files?: ReadonlyArray<{
      readonly path: string
      readonly status: "added" | "modified" | "deleted"
      readonly additions: number
      readonly deletions: number
      readonly patch: string
    }>
  }
}["data"]

export type SessionsClearInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsClearOutput = void

export type SessionsCommitInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsCommitOutput = void

export type SessionsContextInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsContextOutput = {
  readonly data: ReadonlyArray<
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly type: "agent-switched"
        readonly agent: string
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly type: "model-switched"
        readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly text: string
        readonly files?: ReadonlyArray<{
          readonly uri: string
          readonly mime: string
          readonly name?: string
          readonly description?: string
          readonly source?: { readonly start: number; readonly end: number; readonly text: string }
        }>
        readonly agents?: ReadonlyArray<{
          readonly name: string
          readonly source?: { readonly start: number; readonly end: number; readonly text: string }
        }>
        readonly promptContext?: { readonly reminders: ReadonlyArray<string> }
        readonly type: "user"
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly sessionID: string
        readonly text: string
        readonly files?: ReadonlyArray<{
          readonly uri: string
          readonly mime: string
          readonly name?: string
          readonly description?: string
          readonly source?: { readonly start: number; readonly end: number; readonly text: string }
        }>
        readonly type: "synthetic"
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly type: "system"
        readonly text: string
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number; readonly completed?: number }
        readonly type: "shell"
        readonly callID: string
        readonly command: string
        readonly output: string
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number; readonly completed?: number }
        readonly type: "assistant"
        readonly agent: string
        readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
        readonly content: ReadonlyArray<
          | { readonly type: "text"; readonly id: string; readonly text: string }
          | {
              readonly type: "reasoning"
              readonly id: string
              readonly text: string
              readonly providerMetadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
              readonly time?: { readonly created: number; readonly completed?: number }
            }
          | {
              readonly type: "tool"
              readonly id: string
              readonly name: string
              readonly provider?: {
                readonly executed: boolean
                readonly metadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
                readonly resultMetadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
              }
              readonly state:
                | { readonly status: "pending"; readonly input: string }
                | {
                    readonly status: "running"
                    readonly input: { readonly [x: string]: JsonValue }
                    readonly structured: { readonly [x: string]: JsonValue }
                    readonly content: ReadonlyArray<
                      | { readonly type: "text"; readonly text: string }
                      | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
                    >
                  }
                | {
                    readonly status: "completed"
                    readonly input: { readonly [x: string]: JsonValue }
                    readonly attachments?: ReadonlyArray<{
                      readonly uri: string
                      readonly mime: string
                      readonly name?: string
                      readonly description?: string
                      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
                    }>
                    readonly content: ReadonlyArray<
                      | { readonly type: "text"; readonly text: string }
                      | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
                    >
                    readonly outputPaths?: ReadonlyArray<string>
                    readonly structured: { readonly [x: string]: JsonValue }
                    readonly result?: JsonValue
                    readonly metadata?: { readonly [x: string]: JsonValue }
                  }
                | {
                    readonly status: "error"
                    readonly input: { readonly [x: string]: JsonValue }
                    readonly content: ReadonlyArray<
                      | { readonly type: "text"; readonly text: string }
                      | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
                    >
                    readonly structured: { readonly [x: string]: JsonValue }
                    readonly error: { readonly type: "unknown"; readonly message: string }
                    readonly result?: JsonValue
                    readonly metadata?: { readonly [x: string]: JsonValue }
                  }
              readonly time: {
                readonly created: number
                readonly ran?: number
                readonly completed?: number
                readonly pruned?: number
              }
            }
        >
        readonly snapshot?: { readonly start?: string; readonly end?: string; readonly files?: ReadonlyArray<string> }
        readonly finish?: string
        readonly cost?: number
        readonly costSource?: "provider" | "catalog" | "unavailable"
        readonly usageKnown?: boolean
        readonly attribution?: ReadonlyArray<{
          readonly component:
            | "instructions"
            | "tools"
            | "messages"
            | "functionItems"
            | "reasoning"
            | "other"
            | "unattributed"
          readonly input: number
          readonly output: number
          readonly cacheRead: number
          readonly cacheWrite: number
        }>
        readonly tokens?: {
          readonly input: number
          readonly output: number
          readonly reasoning: number
          readonly cache: { readonly read: number; readonly write: number }
        }
        readonly error?: { readonly type: "unknown"; readonly message: string }
      }
    | {
        readonly type: "compaction"
        readonly reason: "auto" | "manual"
        readonly summary: string
        readonly recent: string
        readonly workingMemory?: {
          readonly artifact: {
            readonly version: 1
            readonly sessionID: string
            readonly inputID: string
            readonly ownerKind: "human" | "delegator"
            readonly owner:
              | {
                  readonly alias?: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "tool"
                  readonly status: "completed"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "other"
                  readonly status: "closed"
                  readonly hash: string
                }
            readonly boundary: { readonly messageID: string; readonly seq: number }
            readonly coverage: {
              readonly algorithm: "sha256-chain-v1"
              readonly count: number
              readonly digest: string
              readonly aliasHighWater: { readonly u: number; readonly a: number; readonly t: number }
            }
            readonly next: number
            readonly items: ReadonlyArray<{
              readonly id: string
              readonly section: "objective" | "rules" | "decisions" | "findings" | "failures" | "values" | "plan"
              readonly fields: { readonly [x: string]: string | ReadonlyArray<string> }
              readonly src: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
              readonly exact: {
                readonly quote?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
                readonly error?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
                readonly value?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
              }
            }>
            readonly now: {
              readonly doing: string
              readonly next: string
              readonly src: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
            }
            readonly protectedIDs: ReadonlyArray<string>
            readonly inventory: ReadonlyArray<
              | { readonly kind: "artifact"; readonly path: string; readonly src: string }
              | {
                  readonly kind: "delegation"
                  readonly taskID: string
                  readonly member: string
                  readonly status: "queued" | "running" | "waiting" | "unknown"
                  readonly src: string
                }
            >
            readonly retired: ReadonlyArray<{
              readonly id: string
              readonly guarded: boolean
              readonly afterSeq: number
              readonly src: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
              readonly quote?: {
                readonly source:
                  | {
                      readonly alias?: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "tool"
                      readonly status: "completed"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "other"
                      readonly status: "closed"
                      readonly hash: string
                    }
                readonly field:
                  | "text"
                  | "output"
                  | "error"
                  | "filePath"
                  | "path"
                  | "command"
                  | "pattern"
                  | "url"
                  | "query"
                  | "include"
                  | "description"
                readonly start: number
                readonly end: number
              }
            }>
            readonly proofRefs: ReadonlyArray<
              | {
                  readonly alias?: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "tool"
                  readonly status: "completed"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "other"
                  readonly status: "closed"
                  readonly hash: string
                }
            >
            readonly seal: string
          }
          readonly scope: {
            readonly agentID: string
            readonly projectID: string
            readonly location: { readonly directory: string; readonly workspaceID?: string }
          }
        }
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
      }
  >
}["data"]

export type SessionsBackgroundInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsBackgroundOutput = { readonly data: number }["data"]

export type SessionsHistoryInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly limit?: { readonly limit?: number | undefined; readonly after?: number | undefined }["limit"]
  readonly after?: { readonly limit?: number | undefined; readonly after?: number | undefined }["after"]
}

export type SessionsHistoryOutput = {
  readonly data: ReadonlyArray<
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.created"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly projectID: string
          readonly parentID?: string
          readonly location: { readonly directory: string; readonly workspaceID?: string }
          readonly subdirectory?: string
          readonly title: string
          readonly agent?: string
          readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.renamed"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: { readonly timestamp: number; readonly sessionID: string; readonly title: string }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.deleted"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: { readonly timestamp: number; readonly sessionID: string }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.agent.switched"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly agent: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.model.switched"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.subagent.models.changed"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly policy:
            | { readonly mode: "inherit" }
            | {
                readonly mode: "allowlist"
                readonly models: ReadonlyArray<{
                  readonly id: string
                  readonly providerID: string
                  readonly variant?: string
                }>
              }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.permission.changed"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly permission: ReadonlyArray<{
            readonly permission: string
            readonly pattern: string
            readonly action: "allow" | "deny" | "ask"
          }>
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.archive.changed"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: { readonly timestamp: number; readonly sessionID: string; readonly archived: number | null }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.moved"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly location: { readonly directory: string; readonly workspaceID?: string }
          readonly subdirectory?: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.prompted"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly prompt: {
            readonly text: string
            readonly files?: ReadonlyArray<{
              readonly uri: string
              readonly mime: string
              readonly name?: string
              readonly description?: string
              readonly source?: { readonly start: number; readonly end: number; readonly text: string }
            }>
            readonly agents?: ReadonlyArray<{
              readonly name: string
              readonly source?: { readonly start: number; readonly end: number; readonly text: string }
            }>
          }
          readonly promptContext?: { readonly reminders: ReadonlyArray<string> }
          readonly delivery: "steer" | "queue"
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.prompt.admitted"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly prompt: {
            readonly text: string
            readonly files?: ReadonlyArray<{
              readonly uri: string
              readonly mime: string
              readonly name?: string
              readonly description?: string
              readonly source?: { readonly start: number; readonly end: number; readonly text: string }
            }>
            readonly agents?: ReadonlyArray<{
              readonly name: string
              readonly source?: { readonly start: number; readonly end: number; readonly text: string }
            }>
          }
          readonly promptContext?: { readonly reminders: ReadonlyArray<string> }
          readonly delivery: "steer" | "queue"
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.context.updated"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly text: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.synthetic"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly text: string
          readonly files?: ReadonlyArray<{
            readonly uri: string
            readonly mime: string
            readonly name?: string
            readonly description?: string
            readonly source?: { readonly start: number; readonly end: number; readonly text: string }
          }>
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.shell.started"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly callID: string
          readonly command: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.shell.ended"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly callID: string
          readonly output: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.step.started"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly agent: string
          readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
          readonly snapshot?: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.step.ended"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly finish: string
          readonly cost: number
          readonly costSource?: "provider" | "catalog" | "unavailable"
          readonly usageKnown?: boolean
          readonly attribution?: ReadonlyArray<{
            readonly component:
              | "instructions"
              | "tools"
              | "messages"
              | "functionItems"
              | "reasoning"
              | "other"
              | "unattributed"
            readonly input: number
            readonly output: number
            readonly cacheRead: number
            readonly cacheWrite: number
          }>
          readonly tokens: {
            readonly input: number
            readonly output: number
            readonly reasoning: number
            readonly cache: { readonly read: number; readonly write: number }
          }
          readonly snapshot?: string
          readonly files?: ReadonlyArray<string>
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.step.failed"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly error: { readonly type: "unknown"; readonly message: string }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.text.started"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly textID: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.text.ended"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly textID: string
          readonly text: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.tool.input.started"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly callID: string
          readonly name: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.tool.input.ended"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly callID: string
          readonly text: string
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.tool.called"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly callID: string
          readonly tool: string
          readonly input: { readonly [x: string]: JsonValue }
          readonly provider: {
            readonly executed: boolean
            readonly metadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
          }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.tool.progress"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly callID: string
          readonly structured: { readonly [x: string]: JsonValue }
          readonly content: ReadonlyArray<
            | { readonly type: "text"; readonly text: string }
            | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
          >
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.tool.success"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly callID: string
          readonly structured: { readonly [x: string]: JsonValue }
          readonly content: ReadonlyArray<
            | { readonly type: "text"; readonly text: string }
            | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
          >
          readonly outputPaths?: ReadonlyArray<string>
          readonly result?: JsonValue
          readonly metadata?: { readonly [x: string]: JsonValue }
          readonly provider: {
            readonly executed: boolean
            readonly metadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
          }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.tool.failed"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly callID: string
          readonly error: { readonly type: "unknown"; readonly message: string }
          readonly result?: JsonValue
          readonly metadata?: { readonly [x: string]: JsonValue }
          readonly provider: {
            readonly executed: boolean
            readonly metadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
          }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.reasoning.started"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly reasoningID: string
          readonly providerMetadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.reasoning.ended"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly assistantMessageID: string
          readonly reasoningID: string
          readonly text: string
          readonly providerMetadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.retried"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly attempt: number
          readonly error: {
            readonly message: string
            readonly statusCode?: number
            readonly isRetryable: boolean
            readonly responseHeaders?: { readonly [x: string]: string }
            readonly responseBody?: string
            readonly metadata?: { readonly [x: string]: string }
          }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.compaction.started"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly reason: "auto" | "manual"
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.compaction.ended"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly reason: "auto" | "manual"
          readonly text: string
          readonly recent: string
          readonly workingMemory?: {
            readonly artifact: {
              readonly version: 1
              readonly sessionID: string
              readonly inputID: string
              readonly ownerKind: "human" | "delegator"
              readonly owner:
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              readonly boundary: { readonly messageID: string; readonly seq: number }
              readonly coverage: {
                readonly algorithm: "sha256-chain-v1"
                readonly count: number
                readonly digest: string
                readonly aliasHighWater: { readonly u: number; readonly a: number; readonly t: number }
              }
              readonly next: number
              readonly items: ReadonlyArray<{
                readonly id: string
                readonly section: "objective" | "rules" | "decisions" | "findings" | "failures" | "values" | "plan"
                readonly fields: { readonly [x: string]: string | ReadonlyArray<string> }
                readonly src: ReadonlyArray<
                  | {
                      readonly alias?: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "tool"
                      readonly status: "completed"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "other"
                      readonly status: "closed"
                      readonly hash: string
                    }
                >
                readonly exact: {
                  readonly quote?: {
                    readonly source:
                      | {
                          readonly alias?: string
                          readonly reservedAlias?: never
                          readonly reservedAnswerAlias?: never
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID?: string
                          readonly seq: number
                          readonly kind:
                            | "human"
                            | "answer"
                            | "delegator"
                            | "assistant"
                            | "tool"
                            | "system"
                            | "synthetic"
                            | "other"
                          readonly status: "closed" | "completed" | "error"
                          readonly hash: string
                        }
                      | {
                          readonly alias?: never
                          readonly reservedAlias: string
                          readonly reservedAnswerAlias?: never
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID?: string
                          readonly seq: number
                          readonly kind:
                            | "human"
                            | "answer"
                            | "delegator"
                            | "assistant"
                            | "tool"
                            | "system"
                            | "synthetic"
                            | "other"
                          readonly status: "closed" | "completed" | "error"
                          readonly hash: string
                        }
                      | {
                          readonly alias: string
                          readonly reservedAlias?: never
                          readonly reservedAnswerAlias: string
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID: string
                          readonly seq: number
                          readonly kind: "tool"
                          readonly status: "completed"
                          readonly hash: string
                        }
                      | {
                          readonly alias?: never
                          readonly reservedAlias: string
                          readonly reservedAnswerAlias: string
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID: string
                          readonly seq: number
                          readonly kind: "other"
                          readonly status: "closed"
                          readonly hash: string
                        }
                    readonly field:
                      | "text"
                      | "output"
                      | "error"
                      | "filePath"
                      | "path"
                      | "command"
                      | "pattern"
                      | "url"
                      | "query"
                      | "include"
                      | "description"
                    readonly start: number
                    readonly end: number
                  }
                  readonly error?: {
                    readonly source:
                      | {
                          readonly alias?: string
                          readonly reservedAlias?: never
                          readonly reservedAnswerAlias?: never
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID?: string
                          readonly seq: number
                          readonly kind:
                            | "human"
                            | "answer"
                            | "delegator"
                            | "assistant"
                            | "tool"
                            | "system"
                            | "synthetic"
                            | "other"
                          readonly status: "closed" | "completed" | "error"
                          readonly hash: string
                        }
                      | {
                          readonly alias?: never
                          readonly reservedAlias: string
                          readonly reservedAnswerAlias?: never
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID?: string
                          readonly seq: number
                          readonly kind:
                            | "human"
                            | "answer"
                            | "delegator"
                            | "assistant"
                            | "tool"
                            | "system"
                            | "synthetic"
                            | "other"
                          readonly status: "closed" | "completed" | "error"
                          readonly hash: string
                        }
                      | {
                          readonly alias: string
                          readonly reservedAlias?: never
                          readonly reservedAnswerAlias: string
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID: string
                          readonly seq: number
                          readonly kind: "tool"
                          readonly status: "completed"
                          readonly hash: string
                        }
                      | {
                          readonly alias?: never
                          readonly reservedAlias: string
                          readonly reservedAnswerAlias: string
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID: string
                          readonly seq: number
                          readonly kind: "other"
                          readonly status: "closed"
                          readonly hash: string
                        }
                    readonly field:
                      | "text"
                      | "output"
                      | "error"
                      | "filePath"
                      | "path"
                      | "command"
                      | "pattern"
                      | "url"
                      | "query"
                      | "include"
                      | "description"
                    readonly start: number
                    readonly end: number
                  }
                  readonly value?: {
                    readonly source:
                      | {
                          readonly alias?: string
                          readonly reservedAlias?: never
                          readonly reservedAnswerAlias?: never
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID?: string
                          readonly seq: number
                          readonly kind:
                            | "human"
                            | "answer"
                            | "delegator"
                            | "assistant"
                            | "tool"
                            | "system"
                            | "synthetic"
                            | "other"
                          readonly status: "closed" | "completed" | "error"
                          readonly hash: string
                        }
                      | {
                          readonly alias?: never
                          readonly reservedAlias: string
                          readonly reservedAnswerAlias?: never
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID?: string
                          readonly seq: number
                          readonly kind:
                            | "human"
                            | "answer"
                            | "delegator"
                            | "assistant"
                            | "tool"
                            | "system"
                            | "synthetic"
                            | "other"
                          readonly status: "closed" | "completed" | "error"
                          readonly hash: string
                        }
                      | {
                          readonly alias: string
                          readonly reservedAlias?: never
                          readonly reservedAnswerAlias: string
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID: string
                          readonly seq: number
                          readonly kind: "tool"
                          readonly status: "completed"
                          readonly hash: string
                        }
                      | {
                          readonly alias?: never
                          readonly reservedAlias: string
                          readonly reservedAnswerAlias: string
                          readonly custodyDigest: string
                          readonly sessionID: string
                          readonly messageID: string
                          readonly partID: string
                          readonly seq: number
                          readonly kind: "other"
                          readonly status: "closed"
                          readonly hash: string
                        }
                    readonly field:
                      | "text"
                      | "output"
                      | "error"
                      | "filePath"
                      | "path"
                      | "command"
                      | "pattern"
                      | "url"
                      | "query"
                      | "include"
                      | "description"
                    readonly start: number
                    readonly end: number
                  }
                }
              }>
              readonly now: {
                readonly doing: string
                readonly next: string
                readonly src: ReadonlyArray<
                  | {
                      readonly alias?: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "tool"
                      readonly status: "completed"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "other"
                      readonly status: "closed"
                      readonly hash: string
                    }
                >
              }
              readonly protectedIDs: ReadonlyArray<string>
              readonly inventory: ReadonlyArray<
                | { readonly kind: "artifact"; readonly path: string; readonly src: string }
                | {
                    readonly kind: "delegation"
                    readonly taskID: string
                    readonly member: string
                    readonly status: "queued" | "running" | "waiting" | "unknown"
                    readonly src: string
                  }
              >
              readonly retired: ReadonlyArray<{
                readonly id: string
                readonly guarded: boolean
                readonly afterSeq: number
                readonly src: ReadonlyArray<
                  | {
                      readonly alias?: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "tool"
                      readonly status: "completed"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "other"
                      readonly status: "closed"
                      readonly hash: string
                    }
                >
                readonly quote?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
              }>
              readonly proofRefs: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
              readonly seal: string
            }
            readonly scope: {
              readonly agentID: string
              readonly projectID: string
              readonly location: { readonly directory: string; readonly workspaceID?: string }
            }
          }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.compaction.failed"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly messageID: string
          readonly reason: "auto" | "manual"
          readonly error: { readonly type: "unknown"; readonly message: string }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.revert.staged"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: {
          readonly timestamp: number
          readonly sessionID: string
          readonly revert: {
            readonly messageID: string
            readonly partID?: string
            readonly snapshot?: string
            readonly diff?: string
            readonly files?: ReadonlyArray<{
              readonly path: string
              readonly status: "added" | "modified" | "deleted"
              readonly additions: number
              readonly deletions: number
              readonly patch: string
            }>
          }
        }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.revert.cleared"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: { readonly timestamp: number; readonly sessionID: string }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly type: "session.next.revert.committed"
        readonly durable?: { readonly aggregateID: string; readonly seq: number; readonly version: number }
        readonly location?: { readonly directory: string; readonly workspaceID?: string }
        readonly data: { readonly timestamp: number; readonly sessionID: string; readonly messageID: string }
      }
  >
  readonly hasMore: boolean
}

export type SessionsEventsInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly after?: { readonly after?: number | undefined }["after"]
}

export type SessionsEventsOutput = SessionEventEncoded

export type SessionsInterruptInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type SessionsInterruptOutput = void

export type SessionsMessageInput = {
  readonly sessionID: { readonly sessionID: string; readonly messageID: string }["sessionID"]
  readonly messageID: { readonly sessionID: string; readonly messageID: string }["messageID"]
}

export type SessionsMessageOutput = {
  readonly data:
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly type: "agent-switched"
        readonly agent: string
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly type: "model-switched"
        readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly text: string
        readonly files?: ReadonlyArray<{
          readonly uri: string
          readonly mime: string
          readonly name?: string
          readonly description?: string
          readonly source?: { readonly start: number; readonly end: number; readonly text: string }
        }>
        readonly agents?: ReadonlyArray<{
          readonly name: string
          readonly source?: { readonly start: number; readonly end: number; readonly text: string }
        }>
        readonly promptContext?: { readonly reminders: ReadonlyArray<string> }
        readonly type: "user"
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly sessionID: string
        readonly text: string
        readonly files?: ReadonlyArray<{
          readonly uri: string
          readonly mime: string
          readonly name?: string
          readonly description?: string
          readonly source?: { readonly start: number; readonly end: number; readonly text: string }
        }>
        readonly type: "synthetic"
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly type: "system"
        readonly text: string
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number; readonly completed?: number }
        readonly type: "shell"
        readonly callID: string
        readonly command: string
        readonly output: string
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number; readonly completed?: number }
        readonly type: "assistant"
        readonly agent: string
        readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
        readonly content: ReadonlyArray<
          | { readonly type: "text"; readonly id: string; readonly text: string }
          | {
              readonly type: "reasoning"
              readonly id: string
              readonly text: string
              readonly providerMetadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
              readonly time?: { readonly created: number; readonly completed?: number }
            }
          | {
              readonly type: "tool"
              readonly id: string
              readonly name: string
              readonly provider?: {
                readonly executed: boolean
                readonly metadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
                readonly resultMetadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
              }
              readonly state:
                | { readonly status: "pending"; readonly input: string }
                | {
                    readonly status: "running"
                    readonly input: { readonly [x: string]: JsonValue }
                    readonly structured: { readonly [x: string]: JsonValue }
                    readonly content: ReadonlyArray<
                      | { readonly type: "text"; readonly text: string }
                      | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
                    >
                  }
                | {
                    readonly status: "completed"
                    readonly input: { readonly [x: string]: JsonValue }
                    readonly attachments?: ReadonlyArray<{
                      readonly uri: string
                      readonly mime: string
                      readonly name?: string
                      readonly description?: string
                      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
                    }>
                    readonly content: ReadonlyArray<
                      | { readonly type: "text"; readonly text: string }
                      | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
                    >
                    readonly outputPaths?: ReadonlyArray<string>
                    readonly structured: { readonly [x: string]: JsonValue }
                    readonly result?: JsonValue
                    readonly metadata?: { readonly [x: string]: JsonValue }
                  }
                | {
                    readonly status: "error"
                    readonly input: { readonly [x: string]: JsonValue }
                    readonly content: ReadonlyArray<
                      | { readonly type: "text"; readonly text: string }
                      | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
                    >
                    readonly structured: { readonly [x: string]: JsonValue }
                    readonly error: { readonly type: "unknown"; readonly message: string }
                    readonly result?: JsonValue
                    readonly metadata?: { readonly [x: string]: JsonValue }
                  }
              readonly time: {
                readonly created: number
                readonly ran?: number
                readonly completed?: number
                readonly pruned?: number
              }
            }
        >
        readonly snapshot?: { readonly start?: string; readonly end?: string; readonly files?: ReadonlyArray<string> }
        readonly finish?: string
        readonly cost?: number
        readonly costSource?: "provider" | "catalog" | "unavailable"
        readonly usageKnown?: boolean
        readonly attribution?: ReadonlyArray<{
          readonly component:
            | "instructions"
            | "tools"
            | "messages"
            | "functionItems"
            | "reasoning"
            | "other"
            | "unattributed"
          readonly input: number
          readonly output: number
          readonly cacheRead: number
          readonly cacheWrite: number
        }>
        readonly tokens?: {
          readonly input: number
          readonly output: number
          readonly reasoning: number
          readonly cache: { readonly read: number; readonly write: number }
        }
        readonly error?: { readonly type: "unknown"; readonly message: string }
      }
    | {
        readonly type: "compaction"
        readonly reason: "auto" | "manual"
        readonly summary: string
        readonly recent: string
        readonly workingMemory?: {
          readonly artifact: {
            readonly version: 1
            readonly sessionID: string
            readonly inputID: string
            readonly ownerKind: "human" | "delegator"
            readonly owner:
              | {
                  readonly alias?: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "tool"
                  readonly status: "completed"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "other"
                  readonly status: "closed"
                  readonly hash: string
                }
            readonly boundary: { readonly messageID: string; readonly seq: number }
            readonly coverage: {
              readonly algorithm: "sha256-chain-v1"
              readonly count: number
              readonly digest: string
              readonly aliasHighWater: { readonly u: number; readonly a: number; readonly t: number }
            }
            readonly next: number
            readonly items: ReadonlyArray<{
              readonly id: string
              readonly section: "objective" | "rules" | "decisions" | "findings" | "failures" | "values" | "plan"
              readonly fields: { readonly [x: string]: string | ReadonlyArray<string> }
              readonly src: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
              readonly exact: {
                readonly quote?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
                readonly error?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
                readonly value?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
              }
            }>
            readonly now: {
              readonly doing: string
              readonly next: string
              readonly src: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
            }
            readonly protectedIDs: ReadonlyArray<string>
            readonly inventory: ReadonlyArray<
              | { readonly kind: "artifact"; readonly path: string; readonly src: string }
              | {
                  readonly kind: "delegation"
                  readonly taskID: string
                  readonly member: string
                  readonly status: "queued" | "running" | "waiting" | "unknown"
                  readonly src: string
                }
            >
            readonly retired: ReadonlyArray<{
              readonly id: string
              readonly guarded: boolean
              readonly afterSeq: number
              readonly src: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
              readonly quote?: {
                readonly source:
                  | {
                      readonly alias?: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "tool"
                      readonly status: "completed"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "other"
                      readonly status: "closed"
                      readonly hash: string
                    }
                readonly field:
                  | "text"
                  | "output"
                  | "error"
                  | "filePath"
                  | "path"
                  | "command"
                  | "pattern"
                  | "url"
                  | "query"
                  | "include"
                  | "description"
                readonly start: number
                readonly end: number
              }
            }>
            readonly proofRefs: ReadonlyArray<
              | {
                  readonly alias?: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "tool"
                  readonly status: "completed"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "other"
                  readonly status: "closed"
                  readonly hash: string
                }
            >
            readonly seal: string
          }
          readonly scope: {
            readonly agentID: string
            readonly projectID: string
            readonly location: { readonly directory: string; readonly workspaceID?: string }
          }
        }
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
      }
}["data"]

export type SessionsProcessesInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly tail?: { readonly tail?: number | undefined }["tail"]
}

export type SessionsProcessesOutput = {
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly pid: number
    readonly title: string
    readonly started: number
    readonly processes: ReadonlyArray<{
      readonly pid: number
      readonly parentPid?: number | undefined
      readonly name?: string | undefined
    }>
    readonly output: string
    readonly written: number
  }>
}["data"]

export type SessionsProcessStopInput = {
  readonly sessionID: { readonly sessionID: string; readonly processID: string }["sessionID"]
  readonly processID: { readonly sessionID: string; readonly processID: string }["processID"]
}

export type SessionsProcessStopOutput = { readonly data: boolean }["data"]

export type MessagesListInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly limit?: {
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly cursor?: string | undefined
  }["limit"]
  readonly order?: {
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly cursor?: string | undefined
  }["order"]
  readonly cursor?: {
    readonly limit?: number | undefined
    readonly order?: "asc" | "desc" | undefined
    readonly cursor?: string | undefined
  }["cursor"]
}

export type MessagesListOutput = {
  readonly data: ReadonlyArray<
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly type: "agent-switched"
        readonly agent: string
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly type: "model-switched"
        readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly text: string
        readonly files?: ReadonlyArray<{
          readonly uri: string
          readonly mime: string
          readonly name?: string
          readonly description?: string
          readonly source?: { readonly start: number; readonly end: number; readonly text: string }
        }>
        readonly agents?: ReadonlyArray<{
          readonly name: string
          readonly source?: { readonly start: number; readonly end: number; readonly text: string }
        }>
        readonly promptContext?: { readonly reminders: ReadonlyArray<string> }
        readonly type: "user"
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly sessionID: string
        readonly text: string
        readonly files?: ReadonlyArray<{
          readonly uri: string
          readonly mime: string
          readonly name?: string
          readonly description?: string
          readonly source?: { readonly start: number; readonly end: number; readonly text: string }
        }>
        readonly type: "synthetic"
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
        readonly type: "system"
        readonly text: string
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number; readonly completed?: number }
        readonly type: "shell"
        readonly callID: string
        readonly command: string
        readonly output: string
      }
    | {
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number; readonly completed?: number }
        readonly type: "assistant"
        readonly agent: string
        readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
        readonly content: ReadonlyArray<
          | { readonly type: "text"; readonly id: string; readonly text: string }
          | {
              readonly type: "reasoning"
              readonly id: string
              readonly text: string
              readonly providerMetadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
              readonly time?: { readonly created: number; readonly completed?: number }
            }
          | {
              readonly type: "tool"
              readonly id: string
              readonly name: string
              readonly provider?: {
                readonly executed: boolean
                readonly metadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
                readonly resultMetadata?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
              }
              readonly state:
                | { readonly status: "pending"; readonly input: string }
                | {
                    readonly status: "running"
                    readonly input: { readonly [x: string]: JsonValue }
                    readonly structured: { readonly [x: string]: JsonValue }
                    readonly content: ReadonlyArray<
                      | { readonly type: "text"; readonly text: string }
                      | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
                    >
                  }
                | {
                    readonly status: "completed"
                    readonly input: { readonly [x: string]: JsonValue }
                    readonly attachments?: ReadonlyArray<{
                      readonly uri: string
                      readonly mime: string
                      readonly name?: string
                      readonly description?: string
                      readonly source?: { readonly start: number; readonly end: number; readonly text: string }
                    }>
                    readonly content: ReadonlyArray<
                      | { readonly type: "text"; readonly text: string }
                      | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
                    >
                    readonly outputPaths?: ReadonlyArray<string>
                    readonly structured: { readonly [x: string]: JsonValue }
                    readonly result?: JsonValue
                    readonly metadata?: { readonly [x: string]: JsonValue }
                  }
                | {
                    readonly status: "error"
                    readonly input: { readonly [x: string]: JsonValue }
                    readonly content: ReadonlyArray<
                      | { readonly type: "text"; readonly text: string }
                      | { readonly type: "file"; readonly uri: string; readonly mime: string; readonly name?: string }
                    >
                    readonly structured: { readonly [x: string]: JsonValue }
                    readonly error: { readonly type: "unknown"; readonly message: string }
                    readonly result?: JsonValue
                    readonly metadata?: { readonly [x: string]: JsonValue }
                  }
              readonly time: {
                readonly created: number
                readonly ran?: number
                readonly completed?: number
                readonly pruned?: number
              }
            }
        >
        readonly snapshot?: { readonly start?: string; readonly end?: string; readonly files?: ReadonlyArray<string> }
        readonly finish?: string
        readonly cost?: number
        readonly costSource?: "provider" | "catalog" | "unavailable"
        readonly usageKnown?: boolean
        readonly attribution?: ReadonlyArray<{
          readonly component:
            | "instructions"
            | "tools"
            | "messages"
            | "functionItems"
            | "reasoning"
            | "other"
            | "unattributed"
          readonly input: number
          readonly output: number
          readonly cacheRead: number
          readonly cacheWrite: number
        }>
        readonly tokens?: {
          readonly input: number
          readonly output: number
          readonly reasoning: number
          readonly cache: { readonly read: number; readonly write: number }
        }
        readonly error?: { readonly type: "unknown"; readonly message: string }
      }
    | {
        readonly type: "compaction"
        readonly reason: "auto" | "manual"
        readonly summary: string
        readonly recent: string
        readonly workingMemory?: {
          readonly artifact: {
            readonly version: 1
            readonly sessionID: string
            readonly inputID: string
            readonly ownerKind: "human" | "delegator"
            readonly owner:
              | {
                  readonly alias?: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "tool"
                  readonly status: "completed"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "other"
                  readonly status: "closed"
                  readonly hash: string
                }
            readonly boundary: { readonly messageID: string; readonly seq: number }
            readonly coverage: {
              readonly algorithm: "sha256-chain-v1"
              readonly count: number
              readonly digest: string
              readonly aliasHighWater: { readonly u: number; readonly a: number; readonly t: number }
            }
            readonly next: number
            readonly items: ReadonlyArray<{
              readonly id: string
              readonly section: "objective" | "rules" | "decisions" | "findings" | "failures" | "values" | "plan"
              readonly fields: { readonly [x: string]: string | ReadonlyArray<string> }
              readonly src: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
              readonly exact: {
                readonly quote?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
                readonly error?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
                readonly value?: {
                  readonly source:
                    | {
                        readonly alias?: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias?: never
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID?: string
                        readonly seq: number
                        readonly kind:
                          | "human"
                          | "answer"
                          | "delegator"
                          | "assistant"
                          | "tool"
                          | "system"
                          | "synthetic"
                          | "other"
                        readonly status: "closed" | "completed" | "error"
                        readonly hash: string
                      }
                    | {
                        readonly alias: string
                        readonly reservedAlias?: never
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "tool"
                        readonly status: "completed"
                        readonly hash: string
                      }
                    | {
                        readonly alias?: never
                        readonly reservedAlias: string
                        readonly reservedAnswerAlias: string
                        readonly custodyDigest: string
                        readonly sessionID: string
                        readonly messageID: string
                        readonly partID: string
                        readonly seq: number
                        readonly kind: "other"
                        readonly status: "closed"
                        readonly hash: string
                      }
                  readonly field:
                    | "text"
                    | "output"
                    | "error"
                    | "filePath"
                    | "path"
                    | "command"
                    | "pattern"
                    | "url"
                    | "query"
                    | "include"
                    | "description"
                  readonly start: number
                  readonly end: number
                }
              }
            }>
            readonly now: {
              readonly doing: string
              readonly next: string
              readonly src: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
            }
            readonly protectedIDs: ReadonlyArray<string>
            readonly inventory: ReadonlyArray<
              | { readonly kind: "artifact"; readonly path: string; readonly src: string }
              | {
                  readonly kind: "delegation"
                  readonly taskID: string
                  readonly member: string
                  readonly status: "queued" | "running" | "waiting" | "unknown"
                  readonly src: string
                }
            >
            readonly retired: ReadonlyArray<{
              readonly id: string
              readonly guarded: boolean
              readonly afterSeq: number
              readonly src: ReadonlyArray<
                | {
                    readonly alias?: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias?: never
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID?: string
                    readonly seq: number
                    readonly kind:
                      | "human"
                      | "answer"
                      | "delegator"
                      | "assistant"
                      | "tool"
                      | "system"
                      | "synthetic"
                      | "other"
                    readonly status: "closed" | "completed" | "error"
                    readonly hash: string
                  }
                | {
                    readonly alias: string
                    readonly reservedAlias?: never
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "tool"
                    readonly status: "completed"
                    readonly hash: string
                  }
                | {
                    readonly alias?: never
                    readonly reservedAlias: string
                    readonly reservedAnswerAlias: string
                    readonly custodyDigest: string
                    readonly sessionID: string
                    readonly messageID: string
                    readonly partID: string
                    readonly seq: number
                    readonly kind: "other"
                    readonly status: "closed"
                    readonly hash: string
                  }
              >
              readonly quote?: {
                readonly source:
                  | {
                      readonly alias?: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias?: never
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID?: string
                      readonly seq: number
                      readonly kind:
                        | "human"
                        | "answer"
                        | "delegator"
                        | "assistant"
                        | "tool"
                        | "system"
                        | "synthetic"
                        | "other"
                      readonly status: "closed" | "completed" | "error"
                      readonly hash: string
                    }
                  | {
                      readonly alias: string
                      readonly reservedAlias?: never
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "tool"
                      readonly status: "completed"
                      readonly hash: string
                    }
                  | {
                      readonly alias?: never
                      readonly reservedAlias: string
                      readonly reservedAnswerAlias: string
                      readonly custodyDigest: string
                      readonly sessionID: string
                      readonly messageID: string
                      readonly partID: string
                      readonly seq: number
                      readonly kind: "other"
                      readonly status: "closed"
                      readonly hash: string
                    }
                readonly field:
                  | "text"
                  | "output"
                  | "error"
                  | "filePath"
                  | "path"
                  | "command"
                  | "pattern"
                  | "url"
                  | "query"
                  | "include"
                  | "description"
                readonly start: number
                readonly end: number
              }
            }>
            readonly proofRefs: ReadonlyArray<
              | {
                  readonly alias?: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias?: never
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID?: string
                  readonly seq: number
                  readonly kind:
                    | "human"
                    | "answer"
                    | "delegator"
                    | "assistant"
                    | "tool"
                    | "system"
                    | "synthetic"
                    | "other"
                  readonly status: "closed" | "completed" | "error"
                  readonly hash: string
                }
              | {
                  readonly alias: string
                  readonly reservedAlias?: never
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "tool"
                  readonly status: "completed"
                  readonly hash: string
                }
              | {
                  readonly alias?: never
                  readonly reservedAlias: string
                  readonly reservedAnswerAlias: string
                  readonly custodyDigest: string
                  readonly sessionID: string
                  readonly messageID: string
                  readonly partID: string
                  readonly seq: number
                  readonly kind: "other"
                  readonly status: "closed"
                  readonly hash: string
                }
            >
            readonly seal: string
          }
          readonly scope: {
            readonly agentID: string
            readonly projectID: string
            readonly location: { readonly directory: string; readonly workspaceID?: string }
          }
        }
        readonly id: string
        readonly metadata?: { readonly [x: string]: JsonValue }
        readonly time: { readonly created: number }
      }
  >
  readonly cursor: { readonly previous?: string | null; readonly next?: string | null }
}

export type ProvidersListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ProvidersListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly integrationID?: string
    readonly name: string
    readonly disabled?: boolean
    readonly api:
      | {
          readonly type: "aisdk"
          readonly package: string
          readonly url?: string
          readonly settings?: { readonly [x: string]: JsonValue }
        }
      | { readonly type: "native"; readonly url?: string; readonly settings: { readonly [x: string]: JsonValue } }
    readonly request: {
      readonly headers: { readonly [x: string]: string }
      readonly body: { readonly [x: string]: JsonValue }
    }
  }>
}

export type ProvidersGetInput = {
  readonly providerID: { readonly providerID: string }["providerID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ProvidersGetOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly integrationID?: string
    readonly name: string
    readonly disabled?: boolean
    readonly api:
      | {
          readonly type: "aisdk"
          readonly package: string
          readonly url?: string
          readonly settings?: { readonly [x: string]: JsonValue }
        }
      | { readonly type: "native"; readonly url?: string; readonly settings: { readonly [x: string]: JsonValue } }
    readonly request: {
      readonly headers: { readonly [x: string]: string }
      readonly body: { readonly [x: string]: JsonValue }
    }
  }
}

export type ProvidersExecutionHostsInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ProvidersExecutionHostsOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<
    | { readonly id: string; readonly registration: "unregistered" }
    | {
        readonly id: string
        readonly registration: "registered"
        readonly providerID?: string
        readonly qualification: "qualified" | "unqualified"
        readonly account: {
          readonly installation: "installed" | "uninstalled" | "unknown"
          readonly authentication: "signed-in" | "signed-out" | "unknown" | "not-applicable"
        }
        readonly login: "supported" | "unsupported" | "unknown"
      }
  > | null
}

export type ProvidersExecutionHostStatusInput = {
  readonly engine: { readonly engine: string }["engine"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ProvidersExecutionHostStatusOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly id: string; readonly registration: "unregistered" }
    | {
        readonly id: string
        readonly registration: "registered"
        readonly providerID?: string
        readonly qualification: "qualified" | "unqualified"
        readonly account: {
          readonly installation: "installed" | "uninstalled" | "unknown"
          readonly authentication: "signed-in" | "signed-out" | "unknown" | "not-applicable"
        }
        readonly login: "supported" | "unsupported" | "unknown"
      }
}

export type ProvidersExecutionHostLoginInput = {
  readonly engine: { readonly engine: string }["engine"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ProvidersExecutionHostLoginOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly kind: "browser-code" | "browser-only"; readonly url: string; readonly attemptID?: string }
}

export type ProvidersExecutionHostLoginCodeInput = {
  readonly engine: { readonly engine: string }["engine"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly code: { readonly code: string }["code"]
}

export type ProvidersExecutionHostLoginCodeOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: boolean
}

export type ProvidersExecutionHostLoginStatusInput = {
  readonly engine: { readonly engine: string; readonly attemptID: string }["engine"]
  readonly attemptID: { readonly engine: string; readonly attemptID: string }["attemptID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ProvidersExecutionHostLoginStatusOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: "pending" | "completed" | "failed" | "cancelled" | "expired" | null
}

export type ProvidersExecutionHostLoginCancelInput = {
  readonly engine: { readonly engine: string; readonly attemptID: string }["engine"]
  readonly attemptID: { readonly engine: string; readonly attemptID: string }["attemptID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ProvidersExecutionHostLoginCancelOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: "pending" | "completed" | "failed" | "cancelled" | "expired" | null
}

export type ProvidersClaudeCodeAccountOutput = {
  readonly signedIn: boolean
  readonly email?: string | undefined
  readonly subscription?: string | undefined
}

export type ProvidersClaudeCodeLoginOutput = { readonly url: string }

export type ProvidersClaudeCodeLoginCodeInput = { readonly code: { readonly code: string }["code"] }

export type ProvidersClaudeCodeLoginCodeOutput = boolean

export type IntegrationsListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type IntegrationsListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly methods: ReadonlyArray<
      | {
          readonly id: string
          readonly type: "oauth"
          readonly label: string
          readonly prompts?: ReadonlyArray<
            | {
                readonly type: "text"
                readonly key: string
                readonly message: string
                readonly placeholder?: string
                readonly when?: { readonly key: string; readonly op: "eq" | "neq"; readonly value: string }
              }
            | {
                readonly type: "select"
                readonly key: string
                readonly message: string
                readonly options: ReadonlyArray<{
                  readonly label: string
                  readonly value: string
                  readonly hint?: string
                }>
                readonly when?: { readonly key: string; readonly op: "eq" | "neq"; readonly value: string }
              }
          >
        }
      | {
          readonly type: "key"
          readonly label?: string
          readonly prompts?: ReadonlyArray<
            | {
                readonly type: "text"
                readonly key: string
                readonly message: string
                readonly placeholder?: string
                readonly when?: { readonly key: string; readonly op: "eq" | "neq"; readonly value: string }
              }
            | {
                readonly type: "select"
                readonly key: string
                readonly message: string
                readonly options: ReadonlyArray<{
                  readonly label: string
                  readonly value: string
                  readonly hint?: string
                }>
                readonly when?: { readonly key: string; readonly op: "eq" | "neq"; readonly value: string }
              }
          >
        }
      | { readonly type: "env"; readonly names: ReadonlyArray<string> }
    >
    readonly connections: ReadonlyArray<
      | { readonly type: "credential"; readonly id: string; readonly label: string }
      | { readonly type: "env"; readonly name: string }
    >
  }>
}

export type IntegrationsGetInput = {
  readonly integrationID: { readonly integrationID: string }["integrationID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type IntegrationsGetOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly name: string
    readonly methods: ReadonlyArray<
      | {
          readonly id: string
          readonly type: "oauth"
          readonly label: string
          readonly prompts?: ReadonlyArray<
            | {
                readonly type: "text"
                readonly key: string
                readonly message: string
                readonly placeholder?: string
                readonly when?: { readonly key: string; readonly op: "eq" | "neq"; readonly value: string }
              }
            | {
                readonly type: "select"
                readonly key: string
                readonly message: string
                readonly options: ReadonlyArray<{
                  readonly label: string
                  readonly value: string
                  readonly hint?: string
                }>
                readonly when?: { readonly key: string; readonly op: "eq" | "neq"; readonly value: string }
              }
          >
        }
      | {
          readonly type: "key"
          readonly label?: string
          readonly prompts?: ReadonlyArray<
            | {
                readonly type: "text"
                readonly key: string
                readonly message: string
                readonly placeholder?: string
                readonly when?: { readonly key: string; readonly op: "eq" | "neq"; readonly value: string }
              }
            | {
                readonly type: "select"
                readonly key: string
                readonly message: string
                readonly options: ReadonlyArray<{
                  readonly label: string
                  readonly value: string
                  readonly hint?: string
                }>
                readonly when?: { readonly key: string; readonly op: "eq" | "neq"; readonly value: string }
              }
          >
        }
      | { readonly type: "env"; readonly names: ReadonlyArray<string> }
    >
    readonly connections: ReadonlyArray<
      | { readonly type: "credential"; readonly id: string; readonly label: string }
      | { readonly type: "env"; readonly name: string }
    >
  } | null
}

export type IntegrationsDisconnectInput = {
  readonly integrationID: { readonly integrationID: string }["integrationID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type IntegrationsDisconnectOutput = void

export type IntegrationsConnectKeyInput = {
  readonly integrationID: { readonly integrationID: string }["integrationID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly key: {
    readonly key: string
    readonly label?: string | undefined
    readonly metadata?: { readonly [x: string]: unknown } | undefined
  }["key"]
  readonly label?: {
    readonly key: string
    readonly label?: string | undefined
    readonly metadata?: { readonly [x: string]: unknown } | undefined
  }["label"]
  readonly metadata?: {
    readonly key: string
    readonly label?: string | undefined
    readonly metadata?: { readonly [x: string]: unknown } | undefined
  }["metadata"]
}

export type IntegrationsConnectKeyOutput = void

export type IntegrationsConnectOauthInput = {
  readonly integrationID: { readonly integrationID: string }["integrationID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly methodID: {
    readonly methodID: string
    readonly inputs: { readonly [x: string]: string }
    readonly label?: string | undefined
  }["methodID"]
  readonly inputs: {
    readonly methodID: string
    readonly inputs: { readonly [x: string]: string }
    readonly label?: string | undefined
  }["inputs"]
  readonly label?: {
    readonly methodID: string
    readonly inputs: { readonly [x: string]: string }
    readonly label?: string | undefined
  }["label"]
}

export type IntegrationsConnectOauthOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly attemptID: string
    readonly url: string
    readonly instructions: string
    readonly mode: "auto" | "code"
    readonly time: {
      readonly created: number | "Infinity" | "-Infinity" | "NaN"
      readonly expires: number | "Infinity" | "-Infinity" | "NaN"
    }
  }
}

export type IntegrationsOauthStatusInput = {
  readonly integrationID: { readonly integrationID: string; readonly attemptID: string }["integrationID"]
  readonly attemptID: { readonly integrationID: string; readonly attemptID: string }["attemptID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type IntegrationsOauthStatusOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly status: "pending"
        readonly time: {
          readonly created: number | "Infinity" | "-Infinity" | "NaN"
          readonly expires: number | "Infinity" | "-Infinity" | "NaN"
        }
      }
    | {
        readonly status: "complete"
        readonly time: {
          readonly created: number | "Infinity" | "-Infinity" | "NaN"
          readonly expires: number | "Infinity" | "-Infinity" | "NaN"
        }
      }
    | {
        readonly status: "failed"
        readonly message: string
        readonly time: {
          readonly created: number | "Infinity" | "-Infinity" | "NaN"
          readonly expires: number | "Infinity" | "-Infinity" | "NaN"
        }
      }
    | {
        readonly status: "expired"
        readonly time: {
          readonly created: number | "Infinity" | "-Infinity" | "NaN"
          readonly expires: number | "Infinity" | "-Infinity" | "NaN"
        }
      }
}

export type IntegrationsOauthCompleteInput = {
  readonly integrationID: { readonly integrationID: string; readonly attemptID: string }["integrationID"]
  readonly attemptID: { readonly integrationID: string; readonly attemptID: string }["attemptID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly code?: { readonly code?: string | undefined }["code"]
}

export type IntegrationsOauthCompleteOutput = void

export type IntegrationsOauthCancelInput = {
  readonly integrationID: { readonly integrationID: string; readonly attemptID: string }["integrationID"]
  readonly attemptID: { readonly integrationID: string; readonly attemptID: string }["attemptID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type IntegrationsOauthCancelOutput = void

export type IntegrationsAttemptStatusInput = {
  readonly attemptID: { readonly attemptID: string }["attemptID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type IntegrationsAttemptStatusOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly status: "pending"
        readonly time: {
          readonly created: number | "Infinity" | "-Infinity" | "NaN"
          readonly expires: number | "Infinity" | "-Infinity" | "NaN"
        }
      }
    | {
        readonly status: "complete"
        readonly time: {
          readonly created: number | "Infinity" | "-Infinity" | "NaN"
          readonly expires: number | "Infinity" | "-Infinity" | "NaN"
        }
      }
    | {
        readonly status: "failed"
        readonly message: string
        readonly time: {
          readonly created: number | "Infinity" | "-Infinity" | "NaN"
          readonly expires: number | "Infinity" | "-Infinity" | "NaN"
        }
      }
    | {
        readonly status: "expired"
        readonly time: {
          readonly created: number | "Infinity" | "-Infinity" | "NaN"
          readonly expires: number | "Infinity" | "-Infinity" | "NaN"
        }
      }
}

export type IntegrationsAttemptCompleteInput = {
  readonly attemptID: { readonly attemptID: string }["attemptID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly code?: { readonly code?: string | undefined }["code"]
}

export type IntegrationsAttemptCompleteOutput = void

export type IntegrationsAttemptCancelInput = {
  readonly attemptID: { readonly attemptID: string }["attemptID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type IntegrationsAttemptCancelOutput = void

export type CredentialsUpdateInput = {
  readonly credentialID: { readonly credentialID: string }["credentialID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly label: { readonly label: string }["label"]
}

export type CredentialsUpdateOutput = void

export type CredentialsRemoveInput = {
  readonly credentialID: { readonly credentialID: string }["credentialID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type CredentialsRemoveOutput = void

export type PermissionsListRequestsInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type PermissionsListRequestsOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly sessionID: string
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
  }>
}

export type PermissionsListSavedInput = {
  readonly projectID?: { readonly projectID?: string | undefined }["projectID"]
}

export type PermissionsListSavedOutput = {
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly projectID: string
    readonly action: string
    readonly resource: string
  }>
}["data"]

export type PermissionsRemoveSavedInput = { readonly id: { readonly id: string }["id"] }

export type PermissionsRemoveSavedOutput = void

export type PermissionsCreateInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly id?: {
    readonly id?: string | null
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
    readonly agent?: string | null
  }["id"]
  readonly action: {
    readonly id?: string | null
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
    readonly agent?: string | null
  }["action"]
  readonly resources: {
    readonly id?: string | null
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
    readonly agent?: string | null
  }["resources"]
  readonly save?: {
    readonly id?: string | null
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
    readonly agent?: string | null
  }["save"]
  readonly metadata?: {
    readonly id?: string | null
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
    readonly agent?: string | null
  }["metadata"]
  readonly source?: {
    readonly id?: string | null
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
    readonly agent?: string | null
  }["source"]
  readonly agent?: {
    readonly id?: string | null
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
    readonly agent?: string | null
  }["agent"]
}

export type PermissionsCreateOutput = {
  readonly data: { readonly id: string; readonly effect: "allow" | "deny" | "ask" }
}["data"]

export type PermissionsListInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type PermissionsListOutput = {
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly sessionID: string
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
  }>
}["data"]

export type PermissionsGetInput = {
  readonly sessionID: { readonly sessionID: string; readonly requestID: string }["sessionID"]
  readonly requestID: { readonly sessionID: string; readonly requestID: string }["requestID"]
}

export type PermissionsGetOutput = {
  readonly data: {
    readonly id: string
    readonly sessionID: string
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly save?: ReadonlyArray<string>
    readonly metadata?: { readonly [x: string]: JsonValue }
    readonly source?: { readonly type: "tool"; readonly messageID: string; readonly callID: string }
  }
}["data"]

export type PermissionsReplyInput = {
  readonly sessionID: { readonly sessionID: string; readonly requestID: string }["sessionID"]
  readonly requestID: { readonly sessionID: string; readonly requestID: string }["requestID"]
  readonly reply: { readonly reply: "once" | "always" | "reject"; readonly message?: string | undefined }["reply"]
  readonly message?: { readonly reply: "once" | "always" | "reject"; readonly message?: string | undefined }["message"]
}

export type PermissionsReplyOutput = void

export type FilesReadInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly path: string
  }["location"]
  readonly path: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly path: string
  }["path"]
}

export type FilesReadOutput = globalThis.Uint8Array

export type FilesListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly path?: string | undefined
  }["location"]
  readonly path?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly path?: string | undefined
  }["path"]
}

export type FilesListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{ readonly path: string; readonly type: "file" | "directory" }>
}

export type FilesFindInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly query: string
    readonly type?: "file" | "directory" | undefined
    readonly limit?: number | undefined
  }["location"]
  readonly query: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly query: string
    readonly type?: "file" | "directory" | undefined
    readonly limit?: number | undefined
  }["query"]
  readonly type?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly query: string
    readonly type?: "file" | "directory" | undefined
    readonly limit?: number | undefined
  }["type"]
  readonly limit?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly query: string
    readonly type?: "file" | "directory" | undefined
    readonly limit?: number | undefined
  }["limit"]
}

export type FilesFindOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{ readonly path: string; readonly type: "file" | "directory" }>
}

export type VcsGetInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type VcsGetOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly branch?: string | null; readonly default_branch?: string | null }
}

export type VcsStatusInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type VcsStatusOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly file: string
    readonly additions: number
    readonly deletions: number
    readonly status: "added" | "deleted" | "modified"
  }>
}

export type VcsDiffInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly mode: "working" | "branch"
    readonly context?: number | undefined
  }["location"]
  readonly mode: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly mode: "working" | "branch"
    readonly context?: number | undefined
  }["mode"]
  readonly context?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly mode: "working" | "branch"
    readonly context?: number | undefined
  }["context"]
}

export type VcsDiffOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly file: string
    readonly patch?: string | null
    readonly additions: number
    readonly deletions: number
    readonly status?: "added" | "deleted" | "modified" | null
  }>
}

export type VcsActivityInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly since: number
    readonly until: number
  }["location"]
  readonly since: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly since: number
    readonly until: number
  }["since"]
  readonly until: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly since: number
    readonly until: number
  }["until"]
}

export type VcsActivityOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly repository: boolean
    readonly since: number
    readonly until: number
    readonly totals: {
      readonly commits: number
      readonly merges: number
      readonly authors: number
      readonly additions: number
      readonly deletions: number
      readonly filesChanged: number
    }
    readonly days: ReadonlyArray<{
      readonly day: string
      readonly commits: number
      readonly merges: number
      readonly additions: number
      readonly deletions: number
    }>
    readonly topPaths: ReadonlyArray<{ readonly path: string; readonly changes: number }>
    readonly recent: ReadonlyArray<{ readonly hash: string; readonly subject: string; readonly time: number }>
    readonly ahead: number | null
    readonly behind: number | null
    readonly truncated: boolean
    readonly partial: { readonly commits: boolean; readonly lines: boolean }
  }
}

export type VcsSessionActivityInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly period: "7d" | "30d" | "90d" | "all"
  }["location"]
  readonly period: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly period: "7d" | "30d" | "90d" | "all"
  }["period"]
}

export type VcsSessionActivityOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly period: "7d" | "30d" | "90d" | "all"
    readonly edges: ReadonlyArray<number>
    readonly days: ReadonlyArray<string>
    readonly previous: boolean
    readonly activeMs: ReadonlyArray<number>
    readonly sessions: ReadonlyArray<{
      readonly id: string
      readonly title: string
      readonly parentID: string | null
      readonly created: number
      readonly updated: number
      readonly additions: number | null
      readonly deletions: number | null
      readonly files: number | null
    }>
    readonly facts: ReadonlyArray<{
      readonly bucket: number
      readonly sessionID: string
      readonly providerID: string | null
      readonly modelID: string | null
      readonly user: number
      readonly assistant: number
      readonly failed: number
      readonly tokens: number
    }>
    readonly truncated: boolean
  }
}

export type CommandsListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type CommandsListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly name: string
    readonly template: string
    readonly description?: string
    readonly agent?: string
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly subtask?: boolean
  }>
}

export type McpListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly name: string
    readonly status:
      | { readonly status: "connected" }
      | { readonly status: "disabled" }
      | { readonly status: "failed"; readonly error: string }
      | { readonly status: "needs_auth" }
      | { readonly status: "needs_client_registration"; readonly error: string }
  }>
}

export type McpResourcesInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpResourcesOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly resources: ReadonlyArray<{
      readonly server: string
      readonly name: string
      readonly uri: string
      readonly description?: string | null
      readonly mimeType?: string | null
    }>
    readonly templates: ReadonlyArray<{
      readonly server: string
      readonly name: string
      readonly uriTemplate: string
      readonly description?: string | null
      readonly mimeType?: string | null
    }>
  }
}

export type McpConfigInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpConfigOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly [x: string]: {
      readonly type?: "local" | "remote"
      readonly command?: ReadonlyArray<string>
      readonly url?: string
    }
  }
}

export type McpEntriesInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpEntriesOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly [x: string]: {
      readonly type?: "local" | "remote"
      readonly command?: ReadonlyArray<string>
      readonly url?: string
    }
  }
}

export type McpToolsInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpToolsOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly [x: string]: ReadonlyArray<string> }
}

export type McpAddInput = {
  readonly server: { readonly server: string }["server"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly config: {
    readonly config:
      | {
          readonly type: "local"
          readonly command: ReadonlyArray<string>
          readonly cwd?: string | undefined
          readonly environment?: { readonly [x: string]: string } | undefined
          readonly disabled?: boolean | undefined
          readonly timeout?:
            | { readonly startup?: number | undefined; readonly request?: number | undefined }
            | undefined
        }
      | {
          readonly type: "remote"
          readonly url: string
          readonly headers?: { readonly [x: string]: string } | undefined
          readonly oauth?:
            | {
                readonly client_id?: string | undefined
                readonly client_secret?: string | undefined
                readonly scope?: string | undefined
                readonly callback_port?: number | undefined
                readonly redirect_uri?: string | undefined
              }
            | false
            | undefined
          readonly disabled?: boolean | undefined
          readonly timeout?:
            | { readonly startup?: number | undefined; readonly request?: number | undefined }
            | undefined
        }
  }["config"]
}

export type McpAddOutput = void

export type McpRemoveInput = {
  readonly server: { readonly server: string }["server"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpRemoveOutput = void

export type McpConnectInput = {
  readonly server: { readonly server: string }["server"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpConnectOutput = void

export type McpDisconnectInput = {
  readonly server: { readonly server: string }["server"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpDisconnectOutput = void

export type McpDebugInput = {
  readonly server: { readonly server: string }["server"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpDebugOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly name: string
    readonly url: string
    readonly oauth: boolean
    readonly tokens?: {
      readonly access: string
      readonly expiresAt?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly refreshToken: boolean
    } | null
    readonly client?: {
      readonly id: string
      readonly secretExpiresAt?: number | "Infinity" | "-Infinity" | "NaN" | null
    } | null
    readonly http?: {
      readonly status: number | "Infinity" | "-Infinity" | "NaN"
      readonly statusText: string
      readonly wwwAuthenticate?: string | null
      readonly serverInfo?: string | null
      readonly body?: string | null
    } | null
    readonly flow?: {
      readonly result: "authenticated" | "unauthorized" | "error"
      readonly message?: string | null
      readonly clientRegistered?: boolean | null
    } | null
    readonly error?: string | null
  }
}

export type McpAuthStartInput = {
  readonly server: { readonly server: string }["server"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpAuthStartOutput = { readonly authorizationUrl: string; readonly oauthState: string }

export type McpAuthCallbackInput = {
  readonly server: { readonly server: string }["server"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly code: { readonly code: string }["code"]
}

export type McpAuthCallbackOutput =
  | { readonly status: "connected" }
  | { readonly status: "disabled" }
  | { readonly status: "failed"; readonly error: string }
  | { readonly status: "needs_auth" }
  | { readonly status: "needs_client_registration"; readonly error: string }

export type McpAuthRemoveInput = {
  readonly server: { readonly server: string }["server"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type McpAuthRemoveOutput = void

export type ServerLspStatusInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerLspStatusOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly root: string
    readonly status: "connected" | "error"
  }>
}

export type ServerFormatterStatusInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerFormatterStatusOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly name: string
    readonly extensions: ReadonlyArray<string>
    readonly enabled: boolean
  }>
}

export type SkillsCatalogInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type SkillsCatalogOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly name: string
    readonly description?: string
    readonly slash?: boolean
    readonly internal?: boolean
    readonly location: string
    readonly mtime?: number
  }>
}

export type SkillsGetInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly name: string
  }["location"]
  readonly name: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly name: string
  }["name"]
}

export type SkillsGetOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly name: string
    readonly description?: string
    readonly slash?: boolean
    readonly internal?: boolean
    readonly location: string
    readonly content: string
    readonly mtime?: number
  } | null
}

export type SkillsListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type SkillsListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly name: string
    readonly description?: string
    readonly slash?: boolean
    readonly internal?: boolean
    readonly location: string
    readonly content: string
    readonly mtime?: number
  }>
}

export type SkillsSaveInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly name: {
    readonly name: string
    readonly description: string
    readonly content: string
    readonly path?: string
    readonly mtime?: number
  }["name"]
  readonly description: {
    readonly name: string
    readonly description: string
    readonly content: string
    readonly path?: string
    readonly mtime?: number
  }["description"]
  readonly content: {
    readonly name: string
    readonly description: string
    readonly content: string
    readonly path?: string
    readonly mtime?: number
  }["content"]
  readonly path?: {
    readonly name: string
    readonly description: string
    readonly content: string
    readonly path?: string
    readonly mtime?: number
  }["path"]
  readonly mtime?: {
    readonly name: string
    readonly description: string
    readonly content: string
    readonly path?: string
    readonly mtime?: number
  }["mtime"]
}

export type SkillsSaveOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly name: string
    readonly description?: string
    readonly slash?: boolean
    readonly internal?: boolean
    readonly location: string
    readonly content: string
    readonly mtime?: number
  }
}

export type SkillsRemoveInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly path: string
  }["location"]
  readonly path: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly path: string
  }["path"]
}

export type SkillsRemoveOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: boolean
}

export type BehaviorsSetInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly behaviors: {
    readonly behaviors: ReadonlyArray<{ readonly id: string; readonly name: string; readonly instructions: string }>
  }["behaviors"]
}

export type BehaviorsSetOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{ readonly id: string; readonly name: string; readonly instructions: string }>
}

export type EventsSubscribeOutput = OrchestraEventEncoded

export type PtysListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type PtysListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly title: string
    readonly command: string
    readonly args: ReadonlyArray<string>
    readonly cwd: string
    readonly status: "running" | "exited"
    readonly pid: number
    readonly exitCode?: number
  }>
}

export type PtysCreateInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly command?: {
    readonly command?: string
    readonly args?: ReadonlyArray<string>
    readonly cwd?: string
    readonly title?: string
    readonly env?: { readonly [x: string]: string }
    readonly cols?: number
    readonly rows?: number
  }["command"]
  readonly args?: {
    readonly command?: string
    readonly args?: ReadonlyArray<string>
    readonly cwd?: string
    readonly title?: string
    readonly env?: { readonly [x: string]: string }
    readonly cols?: number
    readonly rows?: number
  }["args"]
  readonly cwd?: {
    readonly command?: string
    readonly args?: ReadonlyArray<string>
    readonly cwd?: string
    readonly title?: string
    readonly env?: { readonly [x: string]: string }
    readonly cols?: number
    readonly rows?: number
  }["cwd"]
  readonly title?: {
    readonly command?: string
    readonly args?: ReadonlyArray<string>
    readonly cwd?: string
    readonly title?: string
    readonly env?: { readonly [x: string]: string }
    readonly cols?: number
    readonly rows?: number
  }["title"]
  readonly env?: {
    readonly command?: string
    readonly args?: ReadonlyArray<string>
    readonly cwd?: string
    readonly title?: string
    readonly env?: { readonly [x: string]: string }
    readonly cols?: number
    readonly rows?: number
  }["env"]
  readonly cols?: {
    readonly command?: string
    readonly args?: ReadonlyArray<string>
    readonly cwd?: string
    readonly title?: string
    readonly env?: { readonly [x: string]: string }
    readonly cols?: number
    readonly rows?: number
  }["cols"]
  readonly rows?: {
    readonly command?: string
    readonly args?: ReadonlyArray<string>
    readonly cwd?: string
    readonly title?: string
    readonly env?: { readonly [x: string]: string }
    readonly cols?: number
    readonly rows?: number
  }["rows"]
}

export type PtysCreateOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly title: string
    readonly command: string
    readonly args: ReadonlyArray<string>
    readonly cwd: string
    readonly status: "running" | "exited"
    readonly pid: number
    readonly exitCode?: number
  }
}

export type PtysGetInput = {
  readonly ptyID: { readonly ptyID: string }["ptyID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type PtysGetOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly title: string
    readonly command: string
    readonly args: ReadonlyArray<string>
    readonly cwd: string
    readonly status: "running" | "exited"
    readonly pid: number
    readonly exitCode?: number
  }
}

export type PtysUpdateInput = {
  readonly ptyID: { readonly ptyID: string }["ptyID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly title?: {
    readonly title?: string
    readonly size?: { readonly rows: number; readonly cols: number }
  }["title"]
  readonly size?: { readonly title?: string; readonly size?: { readonly rows: number; readonly cols: number } }["size"]
}

export type PtysUpdateOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly title: string
    readonly command: string
    readonly args: ReadonlyArray<string>
    readonly cwd: string
    readonly status: "running" | "exited"
    readonly pid: number
    readonly exitCode?: number
  }
}

export type PtysRemoveInput = {
  readonly ptyID: { readonly ptyID: string }["ptyID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type PtysRemoveOutput = void

export type QuestionsListRequestsInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type QuestionsListRequestsOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly sessionID: string
    readonly questions: ReadonlyArray<{
      readonly question: string
      readonly header: string
      readonly options: ReadonlyArray<{ readonly label: string; readonly description: string }>
      readonly multiple?: boolean
      readonly custom?: boolean
    }>
    readonly tool?: { readonly messageID: string; readonly callID: string }
  }>
}

export type QuestionsListInput = { readonly sessionID: { readonly sessionID: string }["sessionID"] }

export type QuestionsListOutput = {
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly sessionID: string
    readonly questions: ReadonlyArray<{
      readonly question: string
      readonly header: string
      readonly options: ReadonlyArray<{ readonly label: string; readonly description: string }>
      readonly multiple?: boolean
      readonly custom?: boolean
    }>
    readonly tool?: { readonly messageID: string; readonly callID: string }
  }>
}["data"]

export type QuestionsReplyInput = {
  readonly sessionID: { readonly sessionID: string; readonly requestID: string }["sessionID"]
  readonly requestID: { readonly sessionID: string; readonly requestID: string }["requestID"]
  readonly answers: { readonly answers: ReadonlyArray<ReadonlyArray<string>> }["answers"]
}

export type QuestionsReplyOutput = void

export type QuestionsRejectInput = {
  readonly sessionID: { readonly sessionID: string; readonly requestID: string }["sessionID"]
  readonly requestID: { readonly sessionID: string; readonly requestID: string }["requestID"]
}

export type QuestionsRejectOutput = void

export type ReferencesListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ReferencesListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly name: string
    readonly path: string
    readonly description?: string
    readonly hidden?: boolean
    readonly source:
      | { readonly type: "local"; readonly path: string; readonly description?: string; readonly hidden?: boolean }
      | {
          readonly type: "git"
          readonly repository: string
          readonly branch?: string
          readonly description?: string
          readonly hidden?: boolean
        }
  }>
}

export type ProjectCopiesCreateInput = {
  readonly projectID: { readonly projectID: string }["projectID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly strategy: { readonly strategy: string; readonly directory: string; readonly name?: string }["strategy"]
  readonly directory: { readonly strategy: string; readonly directory: string; readonly name?: string }["directory"]
  readonly name?: { readonly strategy: string; readonly directory: string; readonly name?: string }["name"]
}

export type ProjectCopiesCreateOutput = { readonly directory: string }

export type ProjectCopiesRemoveInput = {
  readonly projectID: { readonly projectID: string }["projectID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly directory: { readonly directory: string; readonly force: boolean }["directory"]
  readonly force: { readonly directory: string; readonly force: boolean }["force"]
}

export type ProjectCopiesRemoveOutput = void

export type ProjectCopiesRefreshInput = {
  readonly projectID: { readonly projectID: string }["projectID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ProjectCopiesRefreshOutput = void

export type ProjectCopiesGenerateNameInput = {
  readonly projectID: { readonly projectID: string }["projectID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly context?: { readonly context?: string | undefined }["context"]
}

export type ProjectCopiesGenerateNameOutput = { readonly name: string }

export type ProjectsListOutput = ReadonlyArray<{
  readonly id: string
  readonly worktree: string
  readonly vcs?: "git"
  readonly name?: string
  readonly icon?: { readonly url?: string; readonly override?: string; readonly color?: string }
  readonly commands?: { readonly start?: string }
  readonly time: { readonly created: number; readonly updated: number; readonly initialized?: number }
  readonly sandboxes: ReadonlyArray<string>
}>

export type ProjectsDirectoriesInput = { readonly projectID: { readonly projectID: string }["projectID"] }

export type ProjectsDirectoriesOutput = ReadonlyArray<{
  readonly directory: string
  readonly strategy?: string | undefined
}>

export type ProjectsUpdateInput = {
  readonly projectID: { readonly projectID: string }["projectID"]
  readonly name?: {
    readonly name?: string | null
    readonly icon?: { readonly color?: string | null; readonly override?: string | null } | null
    readonly commands?: { readonly start?: string } | null
  }["name"]
  readonly icon?: {
    readonly name?: string | null
    readonly icon?: { readonly color?: string | null; readonly override?: string | null } | null
    readonly commands?: { readonly start?: string } | null
  }["icon"]
  readonly commands?: {
    readonly name?: string | null
    readonly icon?: { readonly color?: string | null; readonly override?: string | null } | null
    readonly commands?: { readonly start?: string } | null
  }["commands"]
}

export type ProjectsUpdateOutput = {
  readonly id: string
  readonly worktree: string
  readonly vcs?: "git"
  readonly name?: string
  readonly icon?: { readonly url?: string; readonly override?: string; readonly color?: string }
  readonly commands?: { readonly start?: string }
  readonly time: { readonly created: number; readonly updated: number; readonly initialized?: number }
  readonly sandboxes: ReadonlyArray<string>
}

export type ProjectsInitGitInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ProjectsInitGitOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly worktree: string
    readonly vcs?: "git"
    readonly name?: string
    readonly icon?: { readonly url?: string; readonly override?: string; readonly color?: string }
    readonly commands?: { readonly start?: string }
    readonly time: { readonly created: number; readonly updated: number; readonly initialized?: number }
    readonly sandboxes: ReadonlyArray<string>
  } | null
}

export type LeanGetInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type LeanGetOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly scope: { readonly profileID: string; readonly projectID: string; readonly directory: string }
    readonly engine: string
    readonly enabled: boolean
    readonly coverage: "saved-profile-history"
    readonly complete: boolean
    readonly savings: {
      readonly bytesSaved: number | null
      readonly tokensSaved: number | null
      readonly calls: number
      readonly tokenCalls: number
    }
    readonly items: ReadonlyArray<{
      readonly id:
        | "cargo"
        | "go"
        | "pytest"
        | "jest"
        | "vitest"
        | "git"
        | "rg"
        | "tsc"
        | "node"
        | "pnpm"
        | "eslint"
        | "biome"
        | "ruff"
        | "pyright"
        | "pylint"
        | "bun"
        | "esbuild"
        | "golangci"
        | "markdownlint"
        | "mypy"
        | "next"
        | "npm"
        | "pip"
        | "playwright"
        | "prettier"
        | "rollup"
        | "shellcheck"
        | "stylelint"
        | "uv"
        | "vite"
        | "webpack"
        | "yarn"
        | "shell"
        | "read"
        | "webfetch"
        | "glob"
        | "grep"
      readonly enabled: boolean
      readonly savings: {
        readonly bytesSaved: number | null
        readonly tokensSaved: number | null
        readonly calls: number
        readonly tokenCalls: number
      }
    }>
  }
}

export type LeanUpdateInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly itemID?: {
    readonly itemID?:
      | "cargo"
      | "go"
      | "pytest"
      | "jest"
      | "vitest"
      | "git"
      | "rg"
      | "tsc"
      | "node"
      | "pnpm"
      | "eslint"
      | "biome"
      | "ruff"
      | "pyright"
      | "pylint"
      | "bun"
      | "esbuild"
      | "golangci"
      | "markdownlint"
      | "mypy"
      | "next"
      | "npm"
      | "pip"
      | "playwright"
      | "prettier"
      | "rollup"
      | "shellcheck"
      | "stylelint"
      | "uv"
      | "vite"
      | "webpack"
      | "yarn"
      | "shell"
      | "read"
      | "webfetch"
      | "glob"
      | "grep"
      | undefined
    readonly enabled: boolean
  }["itemID"]
  readonly enabled: {
    readonly itemID?:
      | "cargo"
      | "go"
      | "pytest"
      | "jest"
      | "vitest"
      | "git"
      | "rg"
      | "tsc"
      | "node"
      | "pnpm"
      | "eslint"
      | "biome"
      | "ruff"
      | "pyright"
      | "pylint"
      | "bun"
      | "esbuild"
      | "golangci"
      | "markdownlint"
      | "mypy"
      | "next"
      | "npm"
      | "pip"
      | "playwright"
      | "prettier"
      | "rollup"
      | "shellcheck"
      | "stylelint"
      | "uv"
      | "vite"
      | "webpack"
      | "yarn"
      | "shell"
      | "read"
      | "webfetch"
      | "glob"
      | "grep"
      | undefined
    readonly enabled: boolean
  }["enabled"]
}

export type LeanUpdateOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly scope: { readonly profileID: string; readonly projectID: string; readonly directory: string }
    readonly engine: string
    readonly enabled: boolean
    readonly coverage: "saved-profile-history"
    readonly complete: boolean
    readonly savings: {
      readonly bytesSaved: number | null
      readonly tokensSaved: number | null
      readonly calls: number
      readonly tokenCalls: number
    }
    readonly items: ReadonlyArray<{
      readonly id:
        | "cargo"
        | "go"
        | "pytest"
        | "jest"
        | "vitest"
        | "git"
        | "rg"
        | "tsc"
        | "node"
        | "pnpm"
        | "eslint"
        | "biome"
        | "ruff"
        | "pyright"
        | "pylint"
        | "bun"
        | "esbuild"
        | "golangci"
        | "markdownlint"
        | "mypy"
        | "next"
        | "npm"
        | "pip"
        | "playwright"
        | "prettier"
        | "rollup"
        | "shellcheck"
        | "stylelint"
        | "uv"
        | "vite"
        | "webpack"
        | "yarn"
        | "shell"
        | "read"
        | "webfetch"
        | "glob"
        | "grep"
      readonly enabled: boolean
      readonly savings: {
        readonly bytesSaved: number | null
        readonly tokensSaved: number | null
        readonly calls: number
        readonly tokenCalls: number
      }
    }>
  }
}

export type LeanHistoryInput = {
  readonly itemID: {
    readonly itemID:
      | "cargo"
      | "go"
      | "pytest"
      | "jest"
      | "vitest"
      | "git"
      | "rg"
      | "tsc"
      | "node"
      | "pnpm"
      | "eslint"
      | "biome"
      | "ruff"
      | "pyright"
      | "pylint"
      | "bun"
      | "esbuild"
      | "golangci"
      | "markdownlint"
      | "mypy"
      | "next"
      | "npm"
      | "pip"
      | "playwright"
      | "prettier"
      | "rollup"
      | "shellcheck"
      | "stylelint"
      | "uv"
      | "vite"
      | "webpack"
      | "yarn"
      | "shell"
      | "read"
      | "webfetch"
      | "glob"
      | "grep"
  }["itemID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type LeanHistoryOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly scope: { readonly profileID: string; readonly projectID: string; readonly directory: string }
    readonly itemID:
      | "cargo"
      | "go"
      | "pytest"
      | "jest"
      | "vitest"
      | "git"
      | "rg"
      | "tsc"
      | "node"
      | "pnpm"
      | "eslint"
      | "biome"
      | "ruff"
      | "pyright"
      | "pylint"
      | "bun"
      | "esbuild"
      | "golangci"
      | "markdownlint"
      | "mypy"
      | "next"
      | "npm"
      | "pip"
      | "playwright"
      | "prettier"
      | "rollup"
      | "shellcheck"
      | "stylelint"
      | "uv"
      | "vite"
      | "webpack"
      | "yarn"
      | "shell"
      | "read"
      | "webfetch"
      | "glob"
      | "grep"
    readonly complete: boolean
    readonly executions: ReadonlyArray<{
      readonly sessionID: string
      readonly messageID: string
      readonly partID: string
      readonly callID: string
      readonly itemID:
        | "cargo"
        | "go"
        | "pytest"
        | "jest"
        | "vitest"
        | "git"
        | "rg"
        | "tsc"
        | "node"
        | "pnpm"
        | "eslint"
        | "biome"
        | "ruff"
        | "pyright"
        | "pylint"
        | "bun"
        | "esbuild"
        | "golangci"
        | "markdownlint"
        | "mypy"
        | "next"
        | "npm"
        | "pip"
        | "playwright"
        | "prettier"
        | "rollup"
        | "shellcheck"
        | "stylelint"
        | "uv"
        | "vite"
        | "webpack"
        | "yarn"
        | "shell"
        | "read"
        | "webfetch"
        | "glob"
        | "grep"
      readonly command: string
      readonly commandTruncated: boolean
      readonly status: "completed" | "error"
      readonly exit: number | null
      readonly time: number
      readonly bytesSaved: number | null
      readonly tokensSaved: number | null
    }>
  }
}

export type RagStudioSourcesInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RagStudioSourcesOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly locationId: string
    readonly path: string
    readonly contentHash: string
    readonly status: "not_yet_read" | "read" | "failed"
  }>
}

export type RagStudioSourceInput = {
  readonly sourceId: { readonly sourceId: string }["sourceId"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RagStudioSourceOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly source: {
      readonly id: string
      readonly locationId: string
      readonly path: string
      readonly contentHash: string
      readonly status: "not_yet_read" | "read" | "failed"
    }
    readonly text: string
    readonly chunks: ReadonlyArray<{
      readonly id: string
      readonly sourceId: string
      readonly start: number
      readonly end: number
      readonly text: string
      readonly sourceHash: string
    }>
  }
}

export type RagStudioAdmitInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly path: { readonly path: string }["path"]
}

export type RagStudioAdmitOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly id: string
        readonly locationId: string
        readonly path: string
        readonly contentHash: string
        readonly status: "not_yet_read" | "read" | "failed"
      }
    | { readonly refused: "atlas" | "permission" }
}

export type RagStudioRemoveInput = {
  readonly sourceId: { readonly sourceId: string }["sourceId"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RagStudioRemoveOutput = void

export type RagStudioParseInput = {
  readonly sourceId: { readonly sourceId: string }["sourceId"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RagStudioParseOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly locationId: string
    readonly path: string
    readonly contentHash: string
    readonly status: "not_yet_read" | "read" | "failed"
  }
}

export type RagStudioPipelineInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RagStudioPipelineOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly parser: string
    readonly boundary: string
    readonly tokenizer: string
    readonly lexical: true
    readonly embedding: boolean
    readonly embeddingModel: string
    readonly queryModel: string
    readonly dimension: number
    readonly numericType: "float32" | "int8" | "binary"
    readonly metric: "cosine" | "dot" | "distance"
    readonly k: number
  }
}

export type RagStudioPipelineUpdateInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly field: {
    readonly field:
      | "parser"
      | "boundary"
      | "tokenizer"
      | "k"
      | "embedding_model"
      | "query_model"
      | "dimension"
      | "numeric_type"
      | "metric"
    readonly value: string | number
  }["field"]
  readonly value: {
    readonly field:
      | "parser"
      | "boundary"
      | "tokenizer"
      | "k"
      | "embedding_model"
      | "query_model"
      | "dimension"
      | "numeric_type"
      | "metric"
    readonly value: string | number
  }["value"]
}

export type RagStudioPipelineUpdateOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly parser: string
    readonly boundary: string
    readonly tokenizer: string
    readonly lexical: true
    readonly embedding: boolean
    readonly embeddingModel: string
    readonly queryModel: string
    readonly dimension: number
    readonly numericType: "float32" | "int8" | "binary"
    readonly metric: "cosine" | "dot" | "distance"
    readonly k: number
  }
}

export type RagStudioRevisionInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RagStudioRevisionOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly snapshot: string
    readonly pipelineHash: string
    readonly fill: "complete" | "failed"
  }
}

export type RagStudioRevisionReadInput = {
  readonly revisionId: { readonly revisionId: string }["revisionId"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RagStudioRevisionReadOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly snapshot: string
    readonly pipelineHash: string
    readonly fill: "complete" | "failed"
  }
}

export type RagStudioSearchInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly revisionId: { readonly revisionId: string; readonly word: string }["revisionId"]
  readonly word: { readonly revisionId: string; readonly word: string }["word"]
}

export type RagStudioSearchOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly sourceId: string
    readonly start: number
    readonly end: number
    readonly text: string
    readonly sourceHash: string
  }>
}

export type RagStudioAskInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly revisionId: { readonly revisionId: string; readonly text: string }["revisionId"]
  readonly text: { readonly revisionId: string; readonly text: string }["text"]
}

export type RagStudioAskOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly revisionId: string
    readonly light: ("not_in_corpus" | "search_miss" | "dropped_before_model" | "sent") | null
    readonly reasons: {
      readonly not_in_corpus: string
      readonly search_miss: string
      readonly dropped_before_model: string
      readonly sent: string
    }
    readonly fileStatus: ("not_yet_read" | "read" | "failed") | null
    readonly span: { readonly sourceId: string; readonly start: number; readonly end: number } | null
    readonly hits: ReadonlyArray<string>
    readonly dropped: ReadonlyArray<string>
    readonly promptText: string
    readonly promptChunkIds: ReadonlyArray<string>
    readonly retrievalOptional: boolean
    readonly sense: "off" | "missing" | "fused"
  }
}

export type RagStudioQuestionInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly revisionId: {
    readonly revisionId: string
    readonly text: string
    readonly span: { readonly sourceId: string; readonly start: number; readonly end: number }
  }["revisionId"]
  readonly text: {
    readonly revisionId: string
    readonly text: string
    readonly span: { readonly sourceId: string; readonly start: number; readonly end: number }
  }["text"]
  readonly span: {
    readonly revisionId: string
    readonly text: string
    readonly span: { readonly sourceId: string; readonly start: number; readonly end: number }
  }["span"]
}

export type RagStudioQuestionOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly id: string }
}

export type RagStudioRetrievalInput = {
  readonly questionId: { readonly questionId: string }["questionId"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly revisionId: { readonly revisionId: string }["revisionId"]
}

export type RagStudioRetrievalOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly ok: boolean }
}

export type RagStudioCitationInput = {
  readonly questionId: { readonly questionId: string }["questionId"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly sentence: { readonly sentence: string }["sentence"]
}

export type RagStudioCitationOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly ok: boolean }
}

export type RagStudioCompareInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly leftId: { readonly leftId: string; readonly rightId: string; readonly proofSetId: string }["leftId"]
  readonly rightId: { readonly leftId: string; readonly rightId: string; readonly proofSetId: string }["rightId"]
  readonly proofSetId: { readonly leftId: string; readonly rightId: string; readonly proofSetId: string }["proofSetId"]
}

export type RagStudioCompareOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly rejected: true }
    | {
        readonly questions: ReadonlyArray<{
          readonly id: string
          readonly text: string
          readonly startChanged: boolean
          readonly endChanged: boolean
          readonly textChanged: boolean
        }>
      }
}

export type RagStudioEmbeddingInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RagStudioEmbeddingOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly refused: "embedding_off" }
}

export type RagStudioPassInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly pass: {
    readonly pass: "reparse" | "rechunk" | "redo_numbers" | "orphan_delete"
    readonly sourceId: string
  }["pass"]
  readonly sourceId: {
    readonly pass: "reparse" | "rechunk" | "redo_numbers" | "orphan_delete"
    readonly sourceId: string
  }["sourceId"]
}

export type RagStudioPassOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | { readonly pass: "redo_numbers"; readonly result: "not_applicable" | "no_key" }
    | { readonly pass: "reparse" | "rechunk" | "redo_numbers" | "orphan_delete"; readonly fill: "complete" | "failed" }
}

export type RagStudioPassesInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly passes: {
    readonly passes: ReadonlyArray<"reparse" | "rechunk" | "redo_numbers" | "orphan_delete">
  }["passes"]
}

export type RagStudioPassesOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly refused: "one_pass" }
}

export type ConfigGetOutput = {
  readonly model?: string | undefined
  readonly shell?: string | undefined
  readonly agents: { readonly [x: string]: { readonly engine: string } }
  readonly disabledProviders: ReadonlyArray<string>
  readonly permissions: ReadonlyArray<{
    readonly action: string
    readonly resource: string
    readonly effect: "allow" | "deny" | "ask"
  }>
}

export type ConfigUpdateInput = {
  readonly model?: {
    readonly model?: string | undefined
    readonly shell?: string | undefined
    readonly agents?: { readonly [x: string]: { readonly engine?: string | undefined } } | undefined
    readonly disabledProviders?: ReadonlyArray<string> | undefined
    readonly providers?:
      | {
          readonly [x: string]: {
            readonly name?: string | undefined
            readonly env?: ReadonlyArray<string> | undefined
            readonly api: { readonly type: "aisdk"; readonly package: string; readonly url?: string | undefined }
            readonly request?: { readonly headers?: { readonly [x: string]: string } | undefined } | undefined
            readonly models?: { readonly [x: string]: { readonly name?: string | undefined } } | undefined
          }
        }
      | undefined
    readonly permissions?:
      | ReadonlyArray<{ readonly action: string; readonly resource: string; readonly effect: "allow" | "deny" | "ask" }>
      | undefined
  }["model"]
  readonly shell?: {
    readonly model?: string | undefined
    readonly shell?: string | undefined
    readonly agents?: { readonly [x: string]: { readonly engine?: string | undefined } } | undefined
    readonly disabledProviders?: ReadonlyArray<string> | undefined
    readonly providers?:
      | {
          readonly [x: string]: {
            readonly name?: string | undefined
            readonly env?: ReadonlyArray<string> | undefined
            readonly api: { readonly type: "aisdk"; readonly package: string; readonly url?: string | undefined }
            readonly request?: { readonly headers?: { readonly [x: string]: string } | undefined } | undefined
            readonly models?: { readonly [x: string]: { readonly name?: string | undefined } } | undefined
          }
        }
      | undefined
    readonly permissions?:
      | ReadonlyArray<{ readonly action: string; readonly resource: string; readonly effect: "allow" | "deny" | "ask" }>
      | undefined
  }["shell"]
  readonly agents?: {
    readonly model?: string | undefined
    readonly shell?: string | undefined
    readonly agents?: { readonly [x: string]: { readonly engine?: string | undefined } } | undefined
    readonly disabledProviders?: ReadonlyArray<string> | undefined
    readonly providers?:
      | {
          readonly [x: string]: {
            readonly name?: string | undefined
            readonly env?: ReadonlyArray<string> | undefined
            readonly api: { readonly type: "aisdk"; readonly package: string; readonly url?: string | undefined }
            readonly request?: { readonly headers?: { readonly [x: string]: string } | undefined } | undefined
            readonly models?: { readonly [x: string]: { readonly name?: string | undefined } } | undefined
          }
        }
      | undefined
    readonly permissions?:
      | ReadonlyArray<{ readonly action: string; readonly resource: string; readonly effect: "allow" | "deny" | "ask" }>
      | undefined
  }["agents"]
  readonly disabledProviders?: {
    readonly model?: string | undefined
    readonly shell?: string | undefined
    readonly agents?: { readonly [x: string]: { readonly engine?: string | undefined } } | undefined
    readonly disabledProviders?: ReadonlyArray<string> | undefined
    readonly providers?:
      | {
          readonly [x: string]: {
            readonly name?: string | undefined
            readonly env?: ReadonlyArray<string> | undefined
            readonly api: { readonly type: "aisdk"; readonly package: string; readonly url?: string | undefined }
            readonly request?: { readonly headers?: { readonly [x: string]: string } | undefined } | undefined
            readonly models?: { readonly [x: string]: { readonly name?: string | undefined } } | undefined
          }
        }
      | undefined
    readonly permissions?:
      | ReadonlyArray<{ readonly action: string; readonly resource: string; readonly effect: "allow" | "deny" | "ask" }>
      | undefined
  }["disabledProviders"]
  readonly providers?: {
    readonly model?: string | undefined
    readonly shell?: string | undefined
    readonly agents?: { readonly [x: string]: { readonly engine?: string | undefined } } | undefined
    readonly disabledProviders?: ReadonlyArray<string> | undefined
    readonly providers?:
      | {
          readonly [x: string]: {
            readonly name?: string | undefined
            readonly env?: ReadonlyArray<string> | undefined
            readonly api: { readonly type: "aisdk"; readonly package: string; readonly url?: string | undefined }
            readonly request?: { readonly headers?: { readonly [x: string]: string } | undefined } | undefined
            readonly models?: { readonly [x: string]: { readonly name?: string | undefined } } | undefined
          }
        }
      | undefined
    readonly permissions?:
      | ReadonlyArray<{ readonly action: string; readonly resource: string; readonly effect: "allow" | "deny" | "ask" }>
      | undefined
  }["providers"]
  readonly permissions?: {
    readonly model?: string | undefined
    readonly shell?: string | undefined
    readonly agents?: { readonly [x: string]: { readonly engine?: string | undefined } } | undefined
    readonly disabledProviders?: ReadonlyArray<string> | undefined
    readonly providers?:
      | {
          readonly [x: string]: {
            readonly name?: string | undefined
            readonly env?: ReadonlyArray<string> | undefined
            readonly api: { readonly type: "aisdk"; readonly package: string; readonly url?: string | undefined }
            readonly request?: { readonly headers?: { readonly [x: string]: string } | undefined } | undefined
            readonly models?: { readonly [x: string]: { readonly name?: string | undefined } } | undefined
          }
        }
      | undefined
    readonly permissions?:
      | ReadonlyArray<{ readonly action: string; readonly resource: string; readonly effect: "allow" | "deny" | "ask" }>
      | undefined
  }["permissions"]
}

export type ConfigUpdateOutput = void

export type ConfigShellsOutput = ReadonlyArray<{
  readonly path: string
  readonly name: string
  readonly acceptable: boolean
}>

export type ServerTrustListOutput = ReadonlyArray<string>

export type ServerTrustApproveInput = { readonly directory: { readonly directory: string }["directory"] }

export type ServerTrustApproveOutput = void

export type ServerTrustRevokeInput = { readonly directory: { readonly directory: string }["directory"] }

export type ServerTrustRevokeOutput = void

export type ServerBoardNativeScopeOptionsInput = {
  readonly coreProjectID: { readonly coreProjectID: string }["coreProjectID"]
}

export type ServerBoardNativeScopeOptionsOutput = {
  readonly coreProjectID: string
  readonly projectID: string | null
  readonly through: number | null
  readonly availability: "disabled" | "unavailable" | "available"
  readonly reason: string | null
  readonly authorities: ReadonlyArray<{ readonly sessionID: string; readonly title: string }>
  readonly candidates: ReadonlyArray<{
    readonly issueID: string
    readonly claimable: boolean
    readonly reason: string | null
    readonly claimCampaignID: string | null
    readonly wpPolicy?: { readonly canSet: boolean; readonly canRevoke: boolean; readonly reason: string | null }
  }>
  readonly wpPolicies?: ReadonlyArray<{
    readonly issueID: string
    readonly revision: number
    readonly eventID: string
    readonly selection: {
      readonly mode: "local-maestro-linear-named-v1"
      readonly requiredCases: ReadonlyArray<{
        readonly file: string
        readonly name: string
        readonly minAssertions: number
      }>
    } | null
  }>
}

export type ServerBoardNativeScopeInput = {
  readonly coreProjectID: { readonly coreProjectID: string }["coreProjectID"]
  readonly projectID: {
    readonly projectID: string
    readonly commandID: string
    readonly action:
      | {
          readonly kind: "campaign-create"
          readonly title: string
          readonly authoritySessionID: string
          readonly memberWPIDs: ReadonlyArray<string>
          readonly acquiredWPIDs: ReadonlyArray<string>
          readonly budgetUsd: number | null
        }
      | {
          readonly kind: "sprint-set"
          readonly sprintID: string | null
          readonly expectedRevision: number
          readonly title: string
          readonly memberWPIDs: ReadonlyArray<string>
        }
      | {
          readonly kind: "wp-acceptance-policy-set"
          readonly issueID: string
          readonly expectedRevision: number
          readonly selection: {
            readonly mode: "local-maestro-linear-named-v1"
            readonly requiredCases: ReadonlyArray<{
              readonly file: string
              readonly name: string
              readonly minAssertions: number
            }>
          } | null
        }
  }["projectID"]
  readonly commandID: {
    readonly projectID: string
    readonly commandID: string
    readonly action:
      | {
          readonly kind: "campaign-create"
          readonly title: string
          readonly authoritySessionID: string
          readonly memberWPIDs: ReadonlyArray<string>
          readonly acquiredWPIDs: ReadonlyArray<string>
          readonly budgetUsd: number | null
        }
      | {
          readonly kind: "sprint-set"
          readonly sprintID: string | null
          readonly expectedRevision: number
          readonly title: string
          readonly memberWPIDs: ReadonlyArray<string>
        }
      | {
          readonly kind: "wp-acceptance-policy-set"
          readonly issueID: string
          readonly expectedRevision: number
          readonly selection: {
            readonly mode: "local-maestro-linear-named-v1"
            readonly requiredCases: ReadonlyArray<{
              readonly file: string
              readonly name: string
              readonly minAssertions: number
            }>
          } | null
        }
  }["commandID"]
  readonly action: {
    readonly projectID: string
    readonly commandID: string
    readonly action:
      | {
          readonly kind: "campaign-create"
          readonly title: string
          readonly authoritySessionID: string
          readonly memberWPIDs: ReadonlyArray<string>
          readonly acquiredWPIDs: ReadonlyArray<string>
          readonly budgetUsd: number | null
        }
      | {
          readonly kind: "sprint-set"
          readonly sprintID: string | null
          readonly expectedRevision: number
          readonly title: string
          readonly memberWPIDs: ReadonlyArray<string>
        }
      | {
          readonly kind: "wp-acceptance-policy-set"
          readonly issueID: string
          readonly expectedRevision: number
          readonly selection: {
            readonly mode: "local-maestro-linear-named-v1"
            readonly requiredCases: ReadonlyArray<{
              readonly file: string
              readonly name: string
              readonly minAssertions: number
            }>
          } | null
        }
  }["action"]
}

export type ServerBoardNativeScopeOutput = {
  readonly coreProjectID: string
  readonly projectID: string
  readonly scopeID: string
  readonly kind: "campaign" | "sprint" | "wp-acceptance-policy"
  readonly eventID: string
  readonly through: number
  readonly policyRevision?: number
}

export type ServerBoardNativeCaptureInput = {
  readonly coreProjectID: { readonly coreProjectID: string }["coreProjectID"]
  readonly projectID: {
    readonly projectID: string
    readonly commandID: string
    readonly title: string
    readonly body: string
    readonly epic: number | null
  }["projectID"]
  readonly commandID: {
    readonly projectID: string
    readonly commandID: string
    readonly title: string
    readonly body: string
    readonly epic: number | null
  }["commandID"]
  readonly title: {
    readonly projectID: string
    readonly commandID: string
    readonly title: string
    readonly body: string
    readonly epic: number | null
  }["title"]
  readonly body: {
    readonly projectID: string
    readonly commandID: string
    readonly title: string
    readonly body: string
    readonly epic: number | null
  }["body"]
  readonly epic: {
    readonly projectID: string
    readonly commandID: string
    readonly title: string
    readonly body: string
    readonly epic: number | null
  }["epic"]
}

export type ServerBoardNativeCaptureOutput = {
  readonly activity: string
  readonly issue?: {
    readonly id: string
    readonly number: number
    readonly ref: string
    readonly epic: number | null
    readonly title: string
    readonly body: string
    readonly type: "feature" | "bug" | "chore"
    readonly stage: "intake" | "backlog" | "ready" | "building" | "review" | "queue" | "shipped" | "cut"
    readonly position: number
    readonly estimate: ("s" | "m" | "l") | null
    readonly seat: string | null
    readonly sessionID: string | null
    readonly branch: string | null
    readonly prNumber: number | null
    readonly holdBeforeMerge: boolean
    readonly paused: boolean
    readonly stageEnteredAt: number
    readonly githubNumber: number | null
    readonly steps: ReadonlyArray<{
      readonly title: string
      readonly status: "pending" | "active" | "done" | "skipped"
      readonly now: string | null
    }>
    readonly dependsOn: ReadonlyArray<string>
    readonly area?: ReadonlyArray<string> | null
    readonly order?: number | null
    readonly queue?: {
      readonly status: "waiting" | "running" | "green" | "conflict" | "held"
      readonly bundle: number | null
      readonly urgent: boolean
      readonly queuedAt: number
    } | null
  }
}

export type ServerBoardNativeInsightsInput = {
  readonly coreProjectID: { readonly coreProjectID: string }["coreProjectID"]
  readonly period: {
    readonly period: "day" | "week" | "month" | "quarter" | "semester" | "year" | "custom"
    readonly timezone: string
    readonly fromDate?: string | undefined
    readonly toDate?: string | undefined
    readonly scope: "project" | "epic" | "campaign" | "sprint" | "wp" | "unassigned"
    readonly scopeID?: string | undefined
  }["period"]
  readonly timezone: {
    readonly period: "day" | "week" | "month" | "quarter" | "semester" | "year" | "custom"
    readonly timezone: string
    readonly fromDate?: string | undefined
    readonly toDate?: string | undefined
    readonly scope: "project" | "epic" | "campaign" | "sprint" | "wp" | "unassigned"
    readonly scopeID?: string | undefined
  }["timezone"]
  readonly fromDate?: {
    readonly period: "day" | "week" | "month" | "quarter" | "semester" | "year" | "custom"
    readonly timezone: string
    readonly fromDate?: string | undefined
    readonly toDate?: string | undefined
    readonly scope: "project" | "epic" | "campaign" | "sprint" | "wp" | "unassigned"
    readonly scopeID?: string | undefined
  }["fromDate"]
  readonly toDate?: {
    readonly period: "day" | "week" | "month" | "quarter" | "semester" | "year" | "custom"
    readonly timezone: string
    readonly fromDate?: string | undefined
    readonly toDate?: string | undefined
    readonly scope: "project" | "epic" | "campaign" | "sprint" | "wp" | "unassigned"
    readonly scopeID?: string | undefined
  }["toDate"]
  readonly scope: {
    readonly period: "day" | "week" | "month" | "quarter" | "semester" | "year" | "custom"
    readonly timezone: string
    readonly fromDate?: string | undefined
    readonly toDate?: string | undefined
    readonly scope: "project" | "epic" | "campaign" | "sprint" | "wp" | "unassigned"
    readonly scopeID?: string | undefined
  }["scope"]
  readonly scopeID?: {
    readonly period: "day" | "week" | "month" | "quarter" | "semester" | "year" | "custom"
    readonly timezone: string
    readonly fromDate?: string | undefined
    readonly toDate?: string | undefined
    readonly scope: "project" | "epic" | "campaign" | "sprint" | "wp" | "unassigned"
    readonly scopeID?: string | undefined
  }["scopeID"]
}

export type ServerBoardNativeInsightsOutput =
  | { readonly kind: "unsupported"; readonly coreProjectID: string }
  | {
      readonly kind: "bound"
      readonly coreProjectID: string
      readonly projectID: string
      readonly through: number | null
      readonly period: "day" | "week" | "month" | "quarter" | "semester" | "year" | "custom"
      readonly timezone: string
      readonly from: number
      readonly to: number
      readonly asOf: number
      readonly scope: "project" | "epic" | "campaign" | "sprint" | "wp" | "unassigned"
      readonly scopeID: string | null
      readonly membership: "current-membership" | "campaign-acquired"
      readonly title: string
      readonly memberCount: number
      readonly attributedWPCount: number
      readonly legacyWPCount: number
      readonly sharedWPCount: number
      readonly totals: {
        readonly started: number
        readonly settled: number
        readonly errors: number
        readonly toolCalls: number
        readonly toolErrors: number
        readonly unmatchedToolErrors: number
        readonly incomplete: number
        readonly knownUsage: number
        readonly knownCost: number
        readonly unknownUsage: number
        readonly unknownCost: number
        readonly usd: number | null
        readonly durationMs: number | null
        readonly tokens: {
          readonly input: number
          readonly output: number
          readonly reasoning: number
          readonly cacheRead: number
          readonly cacheWrite: number
        } | null
        readonly partial: boolean
      }
      readonly unallocatedRootActivity: {
        readonly started: number
        readonly settled: number
        readonly errors: number
        readonly toolCalls: number
        readonly toolErrors: number
        readonly unmatchedToolErrors: number
        readonly incomplete: number
        readonly knownUsage: number
        readonly knownCost: number
        readonly unknownUsage: number
        readonly unknownCost: number
        readonly usd: number | null
        readonly durationMs: number | null
        readonly tokens: {
          readonly input: number
          readonly output: number
          readonly reasoning: number
          readonly cacheRead: number
          readonly cacheWrite: number
        } | null
        readonly partial: boolean
      } | null
      readonly byModel: ReadonlyArray<{
        readonly seat: string
        readonly provider: string
        readonly model: string
        readonly variant: string | null
        readonly metrics: {
          readonly started: number
          readonly settled: number
          readonly errors: number
          readonly toolCalls: number
          readonly toolErrors: number
          readonly unmatchedToolErrors: number
          readonly incomplete: number
          readonly knownUsage: number
          readonly knownCost: number
          readonly unknownUsage: number
          readonly unknownCost: number
          readonly usd: number | null
          readonly durationMs: number | null
          readonly tokens: {
            readonly input: number
            readonly output: number
            readonly reasoning: number
            readonly cacheRead: number
            readonly cacheWrite: number
          } | null
          readonly partial: boolean
        }
      }>
      readonly byWP: ReadonlyArray<{
        readonly issueID: string
        readonly ref: string
        readonly title: string
        readonly metrics: {
          readonly started: number
          readonly settled: number
          readonly errors: number
          readonly toolCalls: number
          readonly toolErrors: number
          readonly unmatchedToolErrors: number
          readonly incomplete: number
          readonly knownUsage: number
          readonly knownCost: number
          readonly unknownUsage: number
          readonly unknownCost: number
          readonly usd: number | null
          readonly durationMs: number | null
          readonly tokens: {
            readonly input: number
            readonly output: number
            readonly reasoning: number
            readonly cacheRead: number
            readonly cacheWrite: number
          } | null
          readonly partial: boolean
        }
      }>
      readonly delivery: {
        readonly acceptedWP: number
        readonly reviewFixes: number
        readonly undatedAcceptances: number
        readonly undatedReviewFixes: number
      }
      readonly coverage: {
        readonly invalidMetadata: number
        readonly unavailableAttribution: number
        readonly ambiguousFacts: number
        readonly taskExecution: "unqualified"
        readonly relayRetries: "unqualified"
        readonly infrastructureCosts: "unqualified"
        readonly budgetEnforcement: "unqualified"
      }
    }

export type ServerBoardNativePlanInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly through: { readonly through: number }["through"]
}

export type ServerBoardNativePlanOutput =
  | {
      readonly coreProjectID: string
      readonly projectID: string | null
      readonly issueID: string
      readonly through: number
      readonly kind: "unsupported"
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly through: number
      readonly kind: "not-planned"
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly through: number
      readonly kind: "verified"
      readonly planRef: string
      readonly planEventID: string
      readonly reviewStartCheckpoint?: { readonly dispatchEventID: string; readonly expectedRevision: number }
      readonly wpAction?:
        | {
            readonly kind: "prepare"
            readonly taskID: string
            readonly acceptanceEventID: string
            readonly expectedTaskRevision: number
          }
        | {
            readonly kind: "start"
            readonly queueEventID: string
            readonly expectedRevision: number
            readonly status: "queued" | "promoted"
          }
        | { readonly kind: "close"; readonly assessmentEventID: string; readonly expectedRevision: number }
      readonly revisionHash: string
      readonly goal: { readonly value: string; readonly source: "stakeholder" | "maestro" | "orientation" | "upstream" }
      readonly acceptance: ReadonlyArray<{
        readonly value: string
        readonly source: "stakeholder" | "maestro" | "orientation" | "upstream"
      }>
      readonly scope: ReadonlyArray<{
        readonly value: string
        readonly source: "stakeholder" | "maestro" | "orientation" | "upstream"
      }>
      readonly constraints: ReadonlyArray<{
        readonly value: string
        readonly source: "stakeholder" | "maestro" | "orientation" | "upstream"
      }>
      readonly assumptions: ReadonlyArray<{
        readonly value: string
        readonly source: "stakeholder" | "maestro" | "orientation" | "upstream"
      }>
      readonly risks: ReadonlyArray<{
        readonly value: string
        readonly source: "stakeholder" | "maestro" | "orientation" | "upstream"
      }>
      readonly reviewRequirement: {
        readonly value: string
        readonly source: "stakeholder" | "maestro" | "orientation" | "upstream"
      }
      readonly sections: ReadonlyArray<{
        readonly title:
          | "Definition of Done"
          | "Invariants"
          | "Quality Standards"
          | "Completeness Criteria"
          | "Success Criteria"
        readonly body: string
      }>
      readonly tasks: ReadonlyArray<{
        readonly id: string
        readonly key: string
        readonly title: string
        readonly goal: string
        readonly dependsOn: ReadonlyArray<string>
        readonly sections: ReadonlyArray<{
          readonly title:
            | "Definition of Done"
            | "Invariants"
            | "Quality Standards"
            | "Completeness Criteria"
            | "Success Criteria"
          readonly body: string
        }>
        readonly definitionStatus: "proposed" | "plan-approved" | "repair-requested"
        readonly executionReadiness?:
          | "graph-unqualified"
          | "awaiting-plan-review"
          | "changes-required"
          | "dependencies-satisfied"
          | "waiting-for-closure"
        readonly taskMandateStatus?:
          | "proposed"
          | "placement-reserved"
          | "placed"
          | "authorized"
          | "bound"
          | "queued"
          | "turn-recorded"
          | "turn-held"
          | "candidate-recorded"
          | "review-bound"
          | "review-recorded"
          | "repair-prepared"
          | "grade-recorded"
          | "accepted"
          | "revoked"
        readonly taskAdmission?: { readonly eventID: string; readonly promptID: string; readonly admittedSeq: number }
        readonly taskPrepareCheckpoint?: { readonly planReviewEventID: string; readonly expectedTaskRevision: number }
        readonly taskStartCheckpoint?: {
          readonly queueEventID: string
          readonly expectedTaskRevision: number
          readonly status: "queued" | "promoted"
        }
        readonly taskReviewPrepareCheckpoint?: { readonly turnEventID: string; readonly expectedTaskRevision: number }
        readonly taskReviewStartCheckpoint?: {
          readonly reviewBindEventID: string
          readonly expectedTaskRevision: number
        }
        readonly taskRepairPrepareCheckpoint?: { readonly reviewEventID: string; readonly expectedTaskRevision: number }
        readonly taskGradeStartCheckpoint?: { readonly reviewEventID: string; readonly expectedTaskRevision: number }
        readonly taskAcceptCheckpoint?: { readonly gradeEventID: string; readonly expectedTaskRevision: number }
        readonly taskTurn?: {
          readonly eventID: string
          readonly position: string
          readonly receipt: {
            readonly promptID: string
            readonly admittedSeq: number
            readonly promotedSeq: number
            readonly replyID: string
            readonly stepStartedEventID: string
            readonly stepEndedEventID: string
            readonly executionAttemptID: string
            readonly continuations?: ReadonlyArray<{
              readonly replyID: string
              readonly stepStartedEventID: string
              readonly stepEndedEventID: string
              readonly executionAttemptID: string
              readonly tools: ReadonlyArray<{
                readonly callID: string
                readonly name: string
                readonly calledEventID: string
                readonly settledEventID: string
                readonly outcome: "succeeded" | "failed"
              }>
            }>
          }
        }
        readonly taskHeld?: {
          readonly eventID: string
          readonly position: string
          readonly receipt: {
            readonly promptID: string
            readonly admittedSeq: number
            readonly promotedSeq: number
            readonly executionAttemptID: string
            readonly attemptPhase: "settled" | "held"
            readonly nativeReason: "failed" | "interrupted" | "provider-outcome-unknown" | "tool-outcome-unknown"
          }
        }
        readonly taskCandidate?: {
          readonly eventID: string
          readonly position: string
          readonly receipt: {
            readonly turnEventID: string
            readonly placementEventID: string
            readonly baseSHA: string
            readonly tree: string
            readonly sha256: string
            readonly changedPaths: ReadonlyArray<string>
            readonly artifactRef: string
          }
        }
        readonly taskReview?: {
          readonly eventID: string
          readonly candidateEventID: string
          readonly reviewerSessionID: string
          readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
        }
        readonly taskReviewBlocked?: {
          readonly eventID: string
          readonly candidateEventID: string
          readonly reviewerSessionID: string
          readonly receipt: {
            readonly promptID: string
            readonly admittedSeq: number
            readonly promotedSeq: number
            readonly replyID: string
            readonly stepStartedEventID: string
            readonly stepEndedEventID: string
            readonly executionAttemptID: string
            readonly factsHash: string
            readonly replyHash: string
            readonly blockers: ReadonlyArray<{
              readonly kind: string
              readonly reason: string
              readonly code?: string
              readonly ref?: string
            }>
          }
        }
        readonly taskReviewResult?: {
          readonly eventID: string
          readonly reviewReceiptID: string
          readonly verdict: "APPROVE" | "FIX_FIRST" | "REJECT"
          readonly receipt: {
            readonly promptID: string
            readonly admittedSeq: number
            readonly promotedSeq: number
            readonly assistantMessageID: string
            readonly toolCallID: string
            readonly stepStartedEventID: string
            readonly stepEndedEventID: string
            readonly calledEventID: string
            readonly successEventID: string
            readonly executionAttemptID: string
            readonly finalReplyID: string
            readonly finalStepStartedEventID: string
            readonly finalStepEndedEventID: string
          }
          readonly findings?: ReadonlyArray<{
            readonly path: string
            readonly line: number
            readonly message: string
            readonly severity: "P0" | "P1" | "P2" | "P3" | null
          }>
        }
        readonly taskGradeResult?: {
          readonly eventID: string
          readonly reviewEventID: string
          readonly reviewReceiptID: string
          readonly proof: {
            readonly anchor: string
            readonly evaluation: {
              readonly outcome:
                | "advance"
                | "complete"
                | "gate-fail"
                | "regression-fail"
                | "escalate"
                | "parked"
                | "noop"
                | "defect"
                | "refused"
                | "busy"
                | "revision-drift"
              readonly wp?: string
              readonly next?: string
              readonly failing: ReadonlyArray<string>
              readonly reason?: string
              readonly defect?: "position-lost" | "inject-missing" | "unknown-kind" | "arm-missing" | "agent-mismatch"
              readonly inject?: { readonly file: string; readonly sha: string }
              readonly ledgerSeq: number
              readonly capture?: {
                readonly complete: boolean
                readonly results: ReadonlyArray<{
                  readonly name: string
                  readonly status: "pass" | "fail" | "skip" | "missing" | "acquisition-error"
                  readonly exitCode?: number
                  readonly provenance: {
                    readonly source: "session-event" | "host-check"
                    readonly projectID: string
                    readonly sessionID: string
                    readonly eventID: string
                    readonly revision?: string
                    readonly revisionKind?: "git" | "source" | "event"
                    readonly revisionUnavailable?: "not-captured" | "not-applicable"
                  }
                }>
              }
            }
            readonly checklist: ReadonlyArray<{
              readonly seq: number
              readonly h: string
              readonly item: string
              readonly verdict: "pass" | "fail"
              readonly graded_by: "deterministic"
              readonly oracle: string
              readonly host_check?: "package-verification" | "cold-review"
              readonly event_id?: string
              readonly revision?: string
            }>
          }
        }
        readonly taskAcceptance?: {
          readonly eventID: string
          readonly proof: {
            readonly gradeEventID: string
            readonly candidateEventID: string
            readonly reviewReceiptID: string
            readonly baseSHA: string
            readonly tree: string
            readonly sha256: string
            readonly candidateRef: string
            readonly commitSHA: string
            readonly acceptedRef: string
            readonly gradeAnchor: string
            readonly policy: "local-immutable-task-v1"
          }
        }
        readonly taskDependencyBasis?: {
          readonly taskID: string
          readonly acceptanceEventID: string
          readonly commitSHA: string
          readonly tree: string
          readonly acceptedRef: string
        }
        readonly executionWorkflow?: {
          readonly documentID: string
          readonly versionID: string
          readonly materializationDigest: string
          readonly writePaths: ReadonlyArray<string>
        }
      }> | null
      readonly wpAcceptancePin?: {
        readonly policy: {
          readonly kind: "named-package-cases-v1"
          readonly policyRef: string
          readonly requiredCases: ReadonlyArray<{
            readonly file: string
            readonly name: string
            readonly minAssertions: number
          }>
        }
        readonly policyHash: string
      }
      readonly wpAssessment?: {
        readonly eventID: string
        readonly replyID: string
        readonly reportHash: string
        readonly report: {
          readonly candidateRef: string
          readonly verdict: "ready" | "blocked"
          readonly axioms: ReadonlyArray<{
            readonly name:
              | "Completeness Criteria"
              | "Success Criteria"
              | "Invariants"
              | "Quality Standards"
              | "Definition of Done"
            readonly status: "satisfied" | "blocked"
            readonly evidence: ReadonlyArray<string>
            readonly note: string
          }>
          readonly notes: ReadonlyArray<string>
        }
        readonly coverage: "declared-controls-only"
      }
      readonly wpClosure?: {
        readonly eventID: string
        readonly receiptRef: string
        readonly proof: {
          readonly chainEventID: string
          readonly assessmentEventID: string
          readonly assessmentReplyID: string
          readonly assessmentHash: string
          readonly gradeEventID: string
          readonly gradeAnchor: string
          readonly packageObservationID: string
          readonly packageReportHash: string
          readonly commitSHA: string
          readonly tree: string
          readonly acceptedRef: string
          readonly policy: {
            readonly kind: "named-package-cases-v1"
            readonly policyRef: string
            readonly requiredCases: ReadonlyArray<{
              readonly file: string
              readonly name: string
              readonly minAssertions: number
            }>
          }
          readonly policyHash: string
        }
      }
      readonly readiness: {
        readonly validationID: string
        readonly workCardHash: string
        readonly version: string
        readonly checks: ReadonlyArray<{
          readonly id: string
          readonly status: "PASS" | "FAIL" | "HOLD"
          readonly detail: string
        }>
      }
      readonly review: {
        readonly status: "pending" | "blocked" | "rejected" | "changes-requested" | "recorded-approval"
        readonly eventID: string | null
        readonly receiptID: string | null
        readonly blockers: ReadonlyArray<{
          readonly kind: string
          readonly reason: string
          readonly ref: string | null
        }>
        readonly findings: ReadonlyArray<{
          readonly path: string
          readonly line: number
          readonly message: string
          readonly severity: "P0" | "P1" | "P2" | "P3" | null
        }>
      }
    }

export type ServerBoardNativePlanningInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
}

export type ServerBoardNativePlanningOutput = {
  readonly coreProjectID: string
  readonly projectID: string | null
  readonly issueID: string
  readonly availability: "disabled" | "unavailable" | "available"
  readonly reason: string | null
  readonly authorities: ReadonlyArray<{
    readonly sessionID: string
    readonly title: string
    readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
  }>
  readonly preparation: {
    readonly planningInputID: string | null
    readonly planningStatus: "not-prepared" | "queued" | "promoted"
    readonly authorityInputID: string | null
    readonly authorityStatus: "not-prepared" | "request-recorded" | "queued" | "promoted"
    readonly admissionOutcome: "ORIENT" | "READY_TO_DRAFT" | "CLARIFY" | null
    readonly admissionClarification?: {
      readonly receiptID: string
      readonly reason: "invalid-assessment" | "missing-usable-goal" | "material-blocker" | "active-work-conflict"
      readonly explanation: string
      readonly unknowns: ReadonlyArray<string>
    }
    readonly clarifyCheckpoint?: {
      readonly priorDispatchEventID: string
      readonly priorReceiptID: string
      readonly expectedRevision: number
    } | null
    readonly startCheckpoint?: { readonly dispatchEventID: string; readonly expectedRevision: number } | null
  } | null
}

export type ServerBoardNativeStageInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: { readonly projectID: string; readonly authoritySessionID: string }["projectID"]
  readonly authoritySessionID: { readonly projectID: string; readonly authoritySessionID: string }["authoritySessionID"]
}

export type ServerBoardNativeStageOutput = {
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly authoritySessionID: string
  readonly sessionID: string
  readonly dispatchEventID: string
  readonly inputID: string
  readonly status: "queued" | "promoted"
  readonly authorityInputID: string
  readonly authorityStatus: "queued" | "promoted"
  readonly admissionOutcome: "ORIENT" | "READY_TO_DRAFT" | "CLARIFY" | null
}

export type ServerBoardNativePlanningStartInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
  }["projectID"]
  readonly dispatchEventID: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
  }["dispatchEventID"]
  readonly expectedRevision: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
  }["expectedRevision"]
}

export type ServerBoardNativePlanningStartOutput =
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "admission-recorded"
      readonly receiptID: string
      readonly outcome: "ORIENT" | "READY_TO_DRAFT" | "CLARIFY"
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "plan-ready"
      readonly planRef: string
      readonly eventID: string
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "plan-review-recorded"
      readonly planRef: string
      readonly eventID: string
      readonly disposition: "pass" | "repair" | "rejected"
      readonly receiptID: string
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "plan-review-recorded"
      readonly planRef: string
      readonly eventID: string
      readonly disposition: "blocked"
      readonly sourceReplyID: string
    }

export type ServerBoardNativePlanReviewStartInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
    readonly planRef: string
  }["projectID"]
  readonly dispatchEventID: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
    readonly planRef: string
  }["dispatchEventID"]
  readonly expectedRevision: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
    readonly planRef: string
  }["expectedRevision"]
  readonly planRef: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
    readonly planRef: string
  }["planRef"]
}

export type ServerBoardNativePlanReviewStartOutput =
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "admission-recorded"
      readonly receiptID: string
      readonly outcome: "ORIENT" | "READY_TO_DRAFT" | "CLARIFY"
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "plan-ready"
      readonly planRef: string
      readonly eventID: string
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "plan-review-recorded"
      readonly planRef: string
      readonly eventID: string
      readonly disposition: "pass" | "repair" | "rejected"
      readonly receiptID: string
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "plan-review-recorded"
      readonly planRef: string
      readonly eventID: string
      readonly disposition: "blocked"
      readonly sourceReplyID: string
    }

export type ServerBoardNativePlanningReconcileInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
    readonly checkpoint: "admission" | "plan" | "plan-review"
  }["projectID"]
  readonly dispatchEventID: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
    readonly checkpoint: "admission" | "plan" | "plan-review"
  }["dispatchEventID"]
  readonly expectedRevision: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
    readonly checkpoint: "admission" | "plan" | "plan-review"
  }["expectedRevision"]
  readonly checkpoint: {
    readonly projectID: string
    readonly dispatchEventID: string
    readonly expectedRevision: number
    readonly checkpoint: "admission" | "plan" | "plan-review"
  }["checkpoint"]
}

export type ServerBoardNativePlanningReconcileOutput =
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "admission-recorded"
      readonly receiptID: string
      readonly outcome: "ORIENT" | "READY_TO_DRAFT" | "CLARIFY"
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "plan-ready"
      readonly planRef: string
      readonly eventID: string
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "plan-review-recorded"
      readonly planRef: string
      readonly eventID: string
      readonly disposition: "pass" | "repair" | "rejected"
      readonly receiptID: string
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly dispatchEventID: string
      readonly revision: number
      readonly kind: "plan-review-recorded"
      readonly planRef: string
      readonly eventID: string
      readonly disposition: "blocked"
      readonly sourceReplyID: string
    }

export type ServerBoardNativeTaskPrepareInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly planReviewEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly planReviewEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly planReviewEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly planReviewEventID: string
    readonly expectedTaskRevision: number
  }["planReviewEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly planReviewEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskPrepareOutput = {
  readonly kind: "task-queue-recorded"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly taskID: string
  readonly planRef: string
  readonly planReviewEventID: string
  readonly campaignID: string
  readonly expectedTaskRevision: number
  readonly mandateID: string
  readonly sessionID: string
  readonly promptID: string
  readonly admittedSeq: number
  readonly eventID: string
  readonly status: "queued"
  readonly wakeRequested: false
}

export type ServerBoardNativeTaskStartInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly queueEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly queueEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly queueEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly queueEventID: string
    readonly expectedTaskRevision: number
  }["queueEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly queueEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskStartOutput =
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly taskID: string
      readonly queueEventID: string
      readonly expectedTaskRevision: number
      readonly mandateID: string
      readonly sessionID: string
      readonly eventID: string
      readonly kind: "task-turn-recorded"
      readonly status: "recorded-ungraded"
      readonly promptID: string
      readonly replyID: string
      readonly stepEventID: string
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly taskID: string
      readonly queueEventID: string
      readonly expectedTaskRevision: number
      readonly mandateID: string
      readonly sessionID: string
      readonly eventID: string
      readonly kind: "task-turn-held"
      readonly status: "outcome-unconfirmed"
    }

export type ServerBoardNativeTaskReconcileInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly queueEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly queueEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly queueEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly queueEventID: string
    readonly expectedTaskRevision: number
  }["queueEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly queueEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskReconcileOutput =
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly taskID: string
      readonly queueEventID: string
      readonly expectedTaskRevision: number
      readonly mandateID: string
      readonly sessionID: string
      readonly eventID: string
      readonly kind: "task-turn-recorded"
      readonly status: "recorded-ungraded"
      readonly promptID: string
      readonly replyID: string
      readonly stepEventID: string
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly taskID: string
      readonly queueEventID: string
      readonly expectedTaskRevision: number
      readonly mandateID: string
      readonly sessionID: string
      readonly eventID: string
      readonly kind: "task-turn-held"
      readonly status: "outcome-unconfirmed"
    }

export type ServerBoardNativeTaskReviewPrepareInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly turnEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly turnEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly turnEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly turnEventID: string
    readonly expectedTaskRevision: number
  }["turnEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly turnEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskReviewPrepareOutput = {
  readonly kind: "task-review-prepared"
  readonly status: "review-bound"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly taskID: string
  readonly turnEventID: string
  readonly expectedTaskRevision: number
  readonly mandateID: string
  readonly sessionID: string
  readonly candidateEventID: string
  readonly eventID: string
  readonly reviewerSessionID: string
}

export type ServerBoardNativeTaskReviewStartInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewBindEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewBindEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly reviewBindEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewBindEventID: string
    readonly expectedTaskRevision: number
  }["reviewBindEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewBindEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskReviewStartOutput =
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly taskID: string
      readonly reviewBindEventID: string
      readonly expectedTaskRevision: number
      readonly mandateID: string
      readonly sessionID: string
      readonly reviewerSessionID: string
      readonly candidateEventID: string
      readonly eventID: string
      readonly kind: "task-review-recorded"
      readonly status: "review-recorded-ungraded"
      readonly receiptID: string
      readonly verdict: "APPROVE" | "FIX_FIRST" | "REJECT"
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly taskID: string
      readonly reviewBindEventID: string
      readonly expectedTaskRevision: number
      readonly mandateID: string
      readonly sessionID: string
      readonly reviewerSessionID: string
      readonly candidateEventID: string
      readonly eventID: string
      readonly kind: "task-review-blocked"
      readonly status: "review-blocked"
      readonly sourceReplyID: string
    }

export type ServerBoardNativeTaskReviewReconcileInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewBindEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewBindEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly reviewBindEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewBindEventID: string
    readonly expectedTaskRevision: number
  }["reviewBindEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewBindEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskReviewReconcileOutput =
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly taskID: string
      readonly reviewBindEventID: string
      readonly expectedTaskRevision: number
      readonly mandateID: string
      readonly sessionID: string
      readonly reviewerSessionID: string
      readonly candidateEventID: string
      readonly eventID: string
      readonly kind: "task-review-recorded"
      readonly status: "review-recorded-ungraded"
      readonly receiptID: string
      readonly verdict: "APPROVE" | "FIX_FIRST" | "REJECT"
    }
  | {
      readonly coreProjectID: string
      readonly projectID: string
      readonly issueID: string
      readonly taskID: string
      readonly reviewBindEventID: string
      readonly expectedTaskRevision: number
      readonly mandateID: string
      readonly sessionID: string
      readonly reviewerSessionID: string
      readonly candidateEventID: string
      readonly eventID: string
      readonly kind: "task-review-blocked"
      readonly status: "review-blocked"
      readonly sourceReplyID: string
    }

export type ServerBoardNativeTaskGradeStartInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly reviewEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["reviewEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskGradeStartOutput = {
  readonly kind: "task-grade-recorded"
  readonly status: "grade-recorded-not-accepted"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly taskID: string
  readonly reviewEventID: string
  readonly expectedTaskRevision: number
  readonly mandateID: string
  readonly sessionID: string
  readonly reviewReceiptID: string
  readonly eventID: string
  readonly anchor: string
  readonly outcome: "complete" | "gate-fail"
}

export type ServerBoardNativeTaskGradeReconcileInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly reviewEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["reviewEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskGradeReconcileOutput = {
  readonly kind: "task-grade-recorded"
  readonly status: "grade-recorded-not-accepted"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly taskID: string
  readonly reviewEventID: string
  readonly expectedTaskRevision: number
  readonly mandateID: string
  readonly sessionID: string
  readonly reviewReceiptID: string
  readonly eventID: string
  readonly anchor: string
  readonly outcome: "complete" | "gate-fail"
}

export type ServerBoardNativeTaskAcceptInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly gradeEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly gradeEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly gradeEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly gradeEventID: string
    readonly expectedTaskRevision: number
  }["gradeEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly gradeEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskAcceptOutput = {
  readonly kind: "task-accepted"
  readonly status: "accepted"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly taskID: string
  readonly gradeEventID: string
  readonly expectedTaskRevision: number
  readonly mandateID: string
  readonly eventID: string
  readonly commitSHA: string
  readonly acceptedRef: string
}

export type ServerBoardNativeWPIntegrationPrepareInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly acceptanceEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly acceptanceEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly acceptanceEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly acceptanceEventID: string
    readonly expectedTaskRevision: number
  }["acceptanceEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly acceptanceEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeWPIntegrationPrepareOutput = {
  readonly kind: "wp-integration-queued"
  readonly status: "queued"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly taskID: string
  readonly acceptanceEventID: string
  readonly expectedTaskRevision: number
  readonly chainEventID: string
  readonly chainRef: string
  readonly bindEventID: string
  readonly sessionID: string
  readonly promptID: string
  readonly admittedSeq: number
  readonly eventID: string
  readonly wakeRequested: false
}

export type ServerBoardNativeWPAssessmentStartInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly queueEventID: string
    readonly expectedRevision: number
  }["projectID"]
  readonly queueEventID: {
    readonly projectID: string
    readonly queueEventID: string
    readonly expectedRevision: number
  }["queueEventID"]
  readonly expectedRevision: {
    readonly projectID: string
    readonly queueEventID: string
    readonly expectedRevision: number
  }["expectedRevision"]
}

export type ServerBoardNativeWPAssessmentStartOutput = {
  readonly kind: "wp-assessment-recorded"
  readonly status: "assessment-recorded-not-accepted"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly queueEventID: string
  readonly expectedRevision: number
  readonly chainRef: string
  readonly sessionID: string
  readonly eventID: string
  readonly replyID: string
  readonly reportHash: string
  readonly verdict: "ready" | "blocked"
  readonly coverage: "declared-controls-only"
}

export type ServerBoardNativeWPAssessmentReconcileInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly queueEventID: string
    readonly expectedRevision: number
  }["projectID"]
  readonly queueEventID: {
    readonly projectID: string
    readonly queueEventID: string
    readonly expectedRevision: number
  }["queueEventID"]
  readonly expectedRevision: {
    readonly projectID: string
    readonly queueEventID: string
    readonly expectedRevision: number
  }["expectedRevision"]
}

export type ServerBoardNativeWPAssessmentReconcileOutput = {
  readonly kind: "wp-assessment-recorded"
  readonly status: "assessment-recorded-not-accepted"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly queueEventID: string
  readonly expectedRevision: number
  readonly chainRef: string
  readonly sessionID: string
  readonly eventID: string
  readonly replyID: string
  readonly reportHash: string
  readonly verdict: "ready" | "blocked"
  readonly coverage: "declared-controls-only"
}

export type ServerBoardNativeWPCloseInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly assessmentEventID: string
    readonly expectedRevision: number
  }["projectID"]
  readonly assessmentEventID: {
    readonly projectID: string
    readonly assessmentEventID: string
    readonly expectedRevision: number
  }["assessmentEventID"]
  readonly expectedRevision: {
    readonly projectID: string
    readonly assessmentEventID: string
    readonly expectedRevision: number
  }["expectedRevision"]
}

export type ServerBoardNativeWPCloseOutput = {
  readonly kind: "wp-officially-closed"
  readonly status: "officially-closed"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly assessmentEventID: string
  readonly expectedRevision: number
  readonly chainRef: string
  readonly eventID: string
  readonly receiptRef: string
  readonly commitSHA: string
  readonly packageObservationID: string
  readonly policyHash: string
}

export type ServerBoardNativeProjectInput = {
  readonly coreProjectID: { readonly coreProjectID: string }["coreProjectID"]
}

export type ServerBoardNativeProjectOutput =
  | { readonly kind: "missing" | "conflict"; readonly coreProjectID: string }
  | {
      readonly kind: "bound"
      readonly coreProjectID: string
      readonly project: {
        readonly id: string
        readonly key: string
        readonly name: string
        readonly goal: string
        readonly targetDate: number | null
        readonly budgetUsd: number | null
        readonly repoProjectID: string | null
        readonly githubRepo: string | null
        readonly status: "active" | "paused" | "shipped" | "archived"
        readonly pausedReason: string | null
        readonly autoAcceptIntake: boolean
        readonly githubState: "off" | "ok" | "signed_out" | "rate_limited" | "error"
        readonly githubError: string | null
        readonly githubSyncedAt: number | null
        readonly reviewTier: string | null
        readonly reviewAcceptedUnavailable: ReadonlyArray<string>
      }
      readonly epics: ReadonlyArray<{
        readonly id: string
        readonly number: number
        readonly ref: string
        readonly title: string
        readonly goal: string
        readonly position: number
        readonly status: "open" | "shipped" | "cut"
        readonly githubMilestone: number | null
      }>
      readonly cards: ReadonlyArray<{
        readonly issue: {
          readonly id: string
          readonly number: number
          readonly ref: string
          readonly epic: number | null
          readonly title: string
          readonly body: string
          readonly type: "feature" | "bug" | "chore"
          readonly stage: "intake" | "backlog" | "ready" | "building" | "review" | "queue" | "shipped" | "cut"
          readonly position: number
          readonly estimate: ("s" | "m" | "l") | null
          readonly seat: string | null
          readonly sessionID: string | null
          readonly branch: string | null
          readonly prNumber: number | null
          readonly holdBeforeMerge: boolean
          readonly paused: boolean
          readonly stageEnteredAt: number
          readonly githubNumber: number | null
          readonly steps: ReadonlyArray<{
            readonly title: string
            readonly status: "pending" | "active" | "done" | "skipped"
            readonly now: string | null
          }>
          readonly dependsOn: ReadonlyArray<string>
          readonly area?: ReadonlyArray<string> | null
          readonly order?: number | null
          readonly queue?: {
            readonly status: "waiting" | "running" | "green" | "conflict" | "held"
            readonly bundle: number | null
            readonly urgent: boolean
            readonly queuedAt: number
          } | null
        }
        readonly kind: "entry" | "native" | "legacy"
        readonly native: {
          readonly column:
            | "archie-plan"
            | "jimmy-discovery"
            | "lucy-plan"
            | "backend"
            | "lucy-code"
            | "integration"
            | "finished"
          readonly revision: number
          readonly seat: string | null
          readonly decisionID: string | null
          readonly planRef: string | null
          readonly candidateRef: string | null
          readonly planReviewRef: string | null
          readonly backendRef: string | null
          readonly reviewedRef: string | null
          readonly integrationRef: string | null
          readonly closureRef: string | null
          readonly mandateWaiting: boolean
        } | null
      }>
      readonly questions: ReadonlyArray<{
        readonly id: string
        readonly issue: number | null
        readonly epic: number | null
        readonly text: string
        readonly options: ReadonlyArray<{ readonly id: string; readonly label: string; readonly consequence: string }>
        readonly recommended: string
        readonly costOfWaiting: string | null
        readonly blocking: boolean
        readonly status: "open" | "answered" | "withdrawn"
        readonly answerOption: string | null
        readonly answerText: string | null
        readonly answeredAt: number | null
        readonly timeCreated: number
      }>
      readonly campaigns: ReadonlyArray<{
        readonly campaignID: string
        readonly title: string
        readonly authoritySessionID: string
        readonly memberWPIDs: ReadonlyArray<string>
        readonly acquiredWPIDs: ReadonlyArray<string>
        readonly activeWPIDs: ReadonlyArray<string>
        readonly budgetUsd: number | null
        readonly createdSeq: number
      }>
      readonly sprints: ReadonlyArray<{
        readonly sprintID: string
        readonly title: string
        readonly memberWPIDs: ReadonlyArray<string>
        readonly revision: number
      }>
      readonly through: number | null
    }

export type ServerBoardNativeJournalInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly after?: { readonly after?: number | undefined; readonly through?: number | undefined }["after"]
  readonly through?: { readonly after?: number | undefined; readonly through?: number | undefined }["through"]
}

export type ServerBoardNativeJournalOutput = {
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly through: number | null
  readonly next: number | null
  readonly entries: ReadonlyArray<{
    readonly id: string
    readonly seq: number
    readonly revision: number
    readonly occurredAt: number | null
    readonly actor: { readonly kind: "owner" | "seat" | "github"; readonly seat: string | null }
    readonly kind:
      | "adopt"
      | "bind"
      | "reserve-seat"
      | "mandate"
      | "mandate-authorize"
      | "mandate-revoke"
      | "task-mandate"
      | "task-place-request"
      | "task-placed"
      | "task-authorize"
      | "task-bind"
      | "task-queued"
      | "task-turn-recorded"
      | "task-turn-held"
      | "task-candidate-recorded"
      | "task-review-bind"
      | "task-review-blocked"
      | "task-review-recorded"
      | "task-repair-prepared"
      | "task-grade-recorded"
      | "task-accepted"
      | "wp-chain-ready"
      | "wp-chain-bind"
      | "wp-chain-queued"
      | "wp-chain-assessment"
      | "wp-chain-close"
      | "task-revoke"
      | "message"
      | "result"
      | "decision-request"
      | "decision-resolve"
      | "admission-clarified"
      | "close"
    readonly taskID: string | null
    readonly from:
      | "archie-plan"
      | "jimmy-discovery"
      | "lucy-plan"
      | "backend"
      | "lucy-code"
      | "integration"
      | "finished"
      | null
    readonly to: "archie-plan" | "jimmy-discovery" | "lucy-plan" | "backend" | "lucy-code" | "integration" | "finished"
    readonly outcome:
      | "discovery-request"
      | "plan-ready"
      | "discovery-ready"
      | "review-fix"
      | "review-pass"
      | "backend-ready"
      | "integration-ready"
      | null
    readonly assessmentVerdict?: "ready" | "blocked"
    readonly text: string | null
    readonly toSeat: string | null
    readonly receiptRef: string | null
    readonly candidateRef: string | null
    readonly questionID: string | null
    readonly decisionID: string | null
  }>
}

export type ServerBoardCreateInput = {
  readonly key: { readonly key: string }["key"]
  readonly title: {
    readonly title: string
    readonly body?: string
    readonly type?: "feature" | "bug" | "chore"
    readonly epic?: number | null
    readonly estimate?: "s" | "m" | "l" | null
  }["title"]
  readonly body?: {
    readonly title: string
    readonly body?: string
    readonly type?: "feature" | "bug" | "chore"
    readonly epic?: number | null
    readonly estimate?: "s" | "m" | "l" | null
  }["body"]
  readonly type?: {
    readonly title: string
    readonly body?: string
    readonly type?: "feature" | "bug" | "chore"
    readonly epic?: number | null
    readonly estimate?: "s" | "m" | "l" | null
  }["type"]
  readonly epic?: {
    readonly title: string
    readonly body?: string
    readonly type?: "feature" | "bug" | "chore"
    readonly epic?: number | null
    readonly estimate?: "s" | "m" | "l" | null
  }["epic"]
  readonly estimate?: {
    readonly title: string
    readonly body?: string
    readonly type?: "feature" | "bug" | "chore"
    readonly epic?: number | null
    readonly estimate?: "s" | "m" | "l" | null
  }["estimate"]
}

export type ServerBoardCreateOutput = {
  readonly activity: string
  readonly issue?: {
    readonly id: string
    readonly number: number
    readonly ref: string
    readonly epic: number | null
    readonly title: string
    readonly body: string
    readonly type: "feature" | "bug" | "chore"
    readonly stage: "intake" | "backlog" | "ready" | "building" | "review" | "queue" | "shipped" | "cut"
    readonly position: number
    readonly estimate: ("s" | "m" | "l") | null
    readonly seat: string | null
    readonly sessionID: string | null
    readonly branch: string | null
    readonly prNumber: number | null
    readonly holdBeforeMerge: boolean
    readonly paused: boolean
    readonly stageEnteredAt: number
    readonly githubNumber: number | null
    readonly steps: ReadonlyArray<{
      readonly title: string
      readonly status: "pending" | "active" | "done" | "skipped"
      readonly now: string | null
    }>
    readonly dependsOn: ReadonlyArray<string>
    readonly area?: ReadonlyArray<string> | null
    readonly order?: number | null
    readonly queue?: {
      readonly status: "waiting" | "running" | "green" | "conflict" | "held"
      readonly bundle: number | null
      readonly urgent: boolean
      readonly queuedAt: number
    } | null
  }
}

export type ServerBoardExecutionInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
}

export type ServerBoardExecutionOutput = {
  readonly ref: string
  readonly asOf: number
  readonly creator: {
    readonly writer: {
      readonly kind: "owner" | "seat" | "github"
      readonly seat: string | null
      readonly sessionID: string | null
      readonly messageID: string | null
      readonly callID: string | null
      readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string } | null
    }
    readonly at: number
  } | null
  readonly models: ReadonlyArray<{
    readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly tokens: {
      readonly input: number
      readonly output: number
      readonly reasoning: number
      readonly cacheRead: number
      readonly cacheWrite: number
    } | null
    readonly usd: number | null
    readonly billing: "reported" | "subscription" | "unavailable"
    readonly partial?: boolean
  }>
  readonly attempts: ReadonlyArray<{
    readonly n: number
    readonly seat: string | null
    readonly sessionID: string | null
    readonly branch: string | null
    readonly prNumber: number | null
    readonly startedAt: number
    readonly endedAt: number | null
    readonly outcome: "merged" | "ejected" | "failed" | "superseded" | "cut" | null
    readonly cause: string | null
    readonly models: ReadonlyArray<{
      readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
      readonly tokens: {
        readonly input: number
        readonly output: number
        readonly reasoning: number
        readonly cacheRead: number
        readonly cacheWrite: number
      } | null
      readonly usd: number | null
      readonly billing: "reported" | "subscription" | "unavailable"
      readonly partial?: boolean
    }>
    readonly participants: ReadonlyArray<{
      readonly sessionID: string
      readonly seats: ReadonlyArray<string>
      readonly role: "execution" | "review"
      readonly models: ReadonlyArray<{
        readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
        readonly tokens: {
          readonly input: number
          readonly output: number
          readonly reasoning: number
          readonly cacheRead: number
          readonly cacheWrite: number
        } | null
        readonly usd: number | null
        readonly billing: "reported" | "subscription" | "unavailable"
        readonly partial?: boolean
      }>
    }>
    readonly metrics: {
      readonly tokens: {
        readonly input: number
        readonly output: number
        readonly reasoning: number
        readonly cacheRead: number
        readonly cacheWrite: number
      } | null
      readonly modelUsd: number | null
      readonly ciUsd: number | null
      readonly ciMs: number | null
      readonly ciRuns: number
      readonly ciRateBasis?: "standard-x64-2026-11"
      readonly providerMs: number | null
      readonly toolUses: number | null
      readonly partial: boolean
    }
  }>
  readonly participants: ReadonlyArray<{
    readonly sessionID: string
    readonly seats: ReadonlyArray<string>
    readonly role: "execution" | "review"
    readonly models: ReadonlyArray<{
      readonly model: { readonly id: string; readonly providerID: string; readonly variant?: string }
      readonly tokens: {
        readonly input: number
        readonly output: number
        readonly reasoning: number
        readonly cacheRead: number
        readonly cacheWrite: number
      } | null
      readonly usd: number | null
      readonly billing: "reported" | "subscription" | "unavailable"
      readonly partial?: boolean
    }>
  }>
  readonly metrics: {
    readonly tokens: {
      readonly input: number
      readonly output: number
      readonly reasoning: number
      readonly cacheRead: number
      readonly cacheWrite: number
    } | null
    readonly modelUsd: number | null
    readonly ciUsd: number | null
    readonly ciMs: number | null
    readonly ciRuns: number
    readonly ciRateBasis?: "standard-x64-2026-11"
    readonly providerMs: number | null
    readonly toolUses: number | null
    readonly partial: boolean
  }
  readonly leadTimeMs: number
  readonly receipts: ReadonlyArray<{
    readonly activityID?: string
    readonly undoneBy?: string | null
    readonly closedAt: number
    readonly stage: "shipped" | "cut"
    readonly leadTimeMs: number
    readonly attempts: number
    readonly metrics: {
      readonly tokens: {
        readonly input: number
        readonly output: number
        readonly reasoning: number
        readonly cacheRead: number
        readonly cacheWrite: number
      } | null
      readonly modelUsd: number | null
      readonly ciUsd: number | null
      readonly ciMs: number | null
      readonly ciRuns: number
      readonly ciRateBasis?: "standard-x64-2026-11"
      readonly providerMs: number | null
      readonly toolUses: number | null
      readonly partial: boolean
    }
  }>
  readonly unattributedSessions: ReadonlyArray<string>
  readonly unassignedSessions: ReadonlyArray<string>
}

export type ServerBoardListInput = { readonly archived?: { readonly archived?: boolean | undefined }["archived"] }

export type ServerBoardListOutput = ReadonlyArray<{
  readonly project: {
    readonly id: string
    readonly key: string
    readonly name: string
    readonly goal: string
    readonly targetDate: number | null
    readonly budgetUsd: number | null
    readonly repoProjectID: string | null
    readonly githubRepo: string | null
    readonly status: "active" | "paused" | "shipped" | "archived"
    readonly pausedReason: string | null
    readonly autoAcceptIntake: boolean
    readonly githubState: "off" | "ok" | "signed_out" | "rate_limited" | "error"
    readonly githubError: string | null
    readonly githubSyncedAt: number | null
    readonly reviewTier: string | null
    readonly reviewAcceptedUnavailable: ReadonlyArray<string>
  }
  readonly stages: { readonly [x: string]: number }
  readonly openQuestions: number
  readonly health: "on_track" | "at_risk" | "waiting_on_owner" | "paused"
  readonly forecast: {
    readonly shipped: number
    readonly remaining: number
    readonly targetDate: number | null
    readonly forecast:
      | { readonly kind: "done" }
      | { readonly kind: "waits"; readonly on: string }
      | { readonly kind: "insufficient"; readonly shipped: number; readonly needed: number }
      | {
          readonly kind: "dates"
          readonly p50: number
          readonly p85: number
          readonly vsTarget: { readonly p50: number; readonly p85: number } | null
        }
  }
}>

export type ServerBoardGetInput = { readonly key: { readonly key: string }["key"] }

export type ServerBoardGetOutput = {
  readonly project: {
    readonly id: string
    readonly key: string
    readonly name: string
    readonly goal: string
    readonly targetDate: number | null
    readonly budgetUsd: number | null
    readonly repoProjectID: string | null
    readonly githubRepo: string | null
    readonly status: "active" | "paused" | "shipped" | "archived"
    readonly pausedReason: string | null
    readonly autoAcceptIntake: boolean
    readonly githubState: "off" | "ok" | "signed_out" | "rate_limited" | "error"
    readonly githubError: string | null
    readonly githubSyncedAt: number | null
    readonly reviewTier: string | null
    readonly reviewAcceptedUnavailable: ReadonlyArray<string>
  }
  readonly epics: ReadonlyArray<{
    readonly id: string
    readonly number: number
    readonly ref: string
    readonly title: string
    readonly goal: string
    readonly position: number
    readonly status: "open" | "shipped" | "cut"
    readonly githubMilestone: number | null
  }>
  readonly issues: ReadonlyArray<{
    readonly id: string
    readonly number: number
    readonly ref: string
    readonly epic: number | null
    readonly title: string
    readonly body: string
    readonly type: "feature" | "bug" | "chore"
    readonly stage: "intake" | "backlog" | "ready" | "building" | "review" | "queue" | "shipped" | "cut"
    readonly position: number
    readonly estimate: ("s" | "m" | "l") | null
    readonly seat: string | null
    readonly sessionID: string | null
    readonly branch: string | null
    readonly prNumber: number | null
    readonly holdBeforeMerge: boolean
    readonly paused: boolean
    readonly stageEnteredAt: number
    readonly githubNumber: number | null
    readonly steps: ReadonlyArray<{
      readonly title: string
      readonly status: "pending" | "active" | "done" | "skipped"
      readonly now: string | null
    }>
    readonly dependsOn: ReadonlyArray<string>
    readonly area?: ReadonlyArray<string> | null
    readonly order?: number | null
    readonly queue?: {
      readonly status: "waiting" | "running" | "green" | "conflict" | "held"
      readonly bundle: number | null
      readonly urgent: boolean
      readonly queuedAt: number
    } | null
  }>
  readonly questions: ReadonlyArray<{
    readonly id: string
    readonly issue: number | null
    readonly epic: number | null
    readonly text: string
    readonly options: ReadonlyArray<{ readonly id: string; readonly label: string; readonly consequence: string }>
    readonly recommended: string
    readonly costOfWaiting: string | null
    readonly blocking: boolean
    readonly status: "open" | "answered" | "withdrawn"
    readonly answerOption: string | null
    readonly answerText: string | null
    readonly answeredAt: number | null
    readonly timeCreated: number
  }>
  readonly cursor: string | null
  readonly forecast: {
    readonly shipped: number
    readonly remaining: number
    readonly targetDate: number | null
    readonly forecast:
      | { readonly kind: "done" }
      | { readonly kind: "waits"; readonly on: string }
      | { readonly kind: "insufficient"; readonly shipped: number; readonly needed: number }
      | {
          readonly kind: "dates"
          readonly p50: number
          readonly p85: number
          readonly vsTarget: { readonly p50: number; readonly p85: number } | null
        }
  }
  readonly epicForecasts: ReadonlyArray<{
    readonly epic: number
    readonly ref: string
    readonly shipped: number
    readonly remaining: number
    readonly forecast:
      | { readonly kind: "done" }
      | { readonly kind: "waits"; readonly on: string }
      | { readonly kind: "insufficient"; readonly shipped: number; readonly needed: number }
      | {
          readonly kind: "dates"
          readonly p50: number
          readonly p85: number
          readonly vsTarget: { readonly p50: number; readonly p85: number } | null
        }
    readonly setsDate: boolean
  }>
  readonly scope: ReadonlyArray<{
    readonly at: number
    readonly scope: number
    readonly shipped: number
    readonly reason: string | null
  }>
  readonly ledger?: {
    readonly queueWait: number | null
    readonly redRate: number | null
    readonly reworkRate: number | null
    readonly leadTime: number | null
  }
}

export type ServerBoardIssueInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
}

export type ServerBoardIssueOutput = {
  readonly issue: {
    readonly id: string
    readonly number: number
    readonly ref: string
    readonly epic: number | null
    readonly title: string
    readonly body: string
    readonly type: "feature" | "bug" | "chore"
    readonly stage: "intake" | "backlog" | "ready" | "building" | "review" | "queue" | "shipped" | "cut"
    readonly position: number
    readonly estimate: ("s" | "m" | "l") | null
    readonly seat: string | null
    readonly sessionID: string | null
    readonly branch: string | null
    readonly prNumber: number | null
    readonly holdBeforeMerge: boolean
    readonly paused: boolean
    readonly stageEnteredAt: number
    readonly githubNumber: number | null
    readonly steps: ReadonlyArray<{
      readonly title: string
      readonly status: "pending" | "active" | "done" | "skipped"
      readonly now: string | null
    }>
    readonly dependsOn: ReadonlyArray<string>
    readonly area?: ReadonlyArray<string> | null
    readonly order?: number | null
    readonly queue?: {
      readonly status: "waiting" | "running" | "green" | "conflict" | "held"
      readonly bundle: number | null
      readonly urgent: boolean
      readonly queuedAt: number
    } | null
  }
  readonly questions: ReadonlyArray<{
    readonly id: string
    readonly issue: number | null
    readonly epic: number | null
    readonly text: string
    readonly options: ReadonlyArray<{ readonly id: string; readonly label: string; readonly consequence: string }>
    readonly recommended: string
    readonly costOfWaiting: string | null
    readonly blocking: boolean
    readonly status: "open" | "answered" | "withdrawn"
    readonly answerOption: string | null
    readonly answerText: string | null
    readonly answeredAt: number | null
    readonly timeCreated: number
  }>
  readonly notes: ReadonlyArray<{
    readonly id: string
    readonly issue: number
    readonly author: string
    readonly kind: "brief" | "question" | "answer" | "return" | "review" | "rework" | null
    readonly attempt?: number | null
    readonly sessionID?: string | null
    readonly body: string
    readonly timeCreated: number
  }>
  readonly attachments: ReadonlyArray<{
    readonly id: string
    readonly issue: number
    readonly kind: "file" | "image" | "video" | "doc" | "secret"
    readonly name: string
    readonly mime: string | null
    readonly size: number | null
    readonly timeCreated: number
  }>
  readonly activity: ReadonlyArray<{
    readonly id: string
    readonly issue: number | null
    readonly actor: "maestro" | "owner" | "github" | "seat"
    readonly action:
      | "project.upsert"
      | "epic.upsert"
      | "issue.create"
      | "issue.update"
      | "issue.move"
      | "issue.move.request"
      | "steps.set"
      | "question.ask"
      | "question.withdraw"
      | "question.answer"
      | "note.add"
      | "note.edit"
      | "note.delete"
      | "attachment.add"
      | "attachment.remove"
      | "intake.accept"
      | "intake.decline"
      | "hold.set"
      | "pause.set"
      | "archive.set"
      | "github.overwrite"
      | "github.state"
      | "undo"
      | "queue.add"
      | "queue.remove"
      | "bundle.cut"
      | "bundle.merge"
      | "bundle.dissolve"
    readonly reason: string | null
    readonly before: { readonly [x: string]: JsonValue } | null
    readonly after: { readonly [x: string]: JsonValue } | null
    readonly undoes: string | null
    readonly undoneBy: string | null
    readonly timeCreated: number
  }>
  readonly dependencies: { readonly dependsOn: ReadonlyArray<string>; readonly blocks: ReadonlyArray<string> }
  readonly trail:
    | { readonly state: "none"; readonly branch: string | null }
    | { readonly state: "signed_out"; readonly message: string }
    | { readonly state: "error"; readonly message: string }
    | {
        readonly state: "ok"
        readonly branch: string
        readonly pr: {
          readonly number: number
          readonly title: string
          readonly url: string
          readonly state: string
          readonly merged: boolean
          readonly branch: string
          readonly reviewDecision: string | null
          readonly mergeCommit: string | null
          readonly commits: ReadonlyArray<{ readonly hash: string; readonly message: string }>
          readonly checks: ReadonlyArray<{
            readonly name: string
            readonly status: string
            readonly conclusion: string | null
          }>
        }
        readonly verifiedAt?: number
        readonly commits: ReadonlyArray<{
          readonly hash: string
          readonly message: string
          readonly seat: string | null
        }>
      }
  readonly record?: {
    readonly intent?: string
    readonly change?: string
    readonly decisions?: string
    readonly not_covered?: string
    readonly risk?: { readonly level?: "low" | "medium" | "high"; readonly breaks?: string; readonly undo?: string }
    readonly follow_ups?: ReadonlyArray<string>
  } | null
  readonly pushState?: "local" | "pushed" | null
}

export type ServerBoardActivityInput = {
  readonly key: { readonly key: string }["key"]
  readonly since?: { readonly since?: string | undefined }["since"]
}

export type ServerBoardActivityOutput = ReadonlyArray<{
  readonly id: string
  readonly issue: number | null
  readonly actor: "maestro" | "owner" | "github" | "seat"
  readonly action:
    | "project.upsert"
    | "epic.upsert"
    | "issue.create"
    | "issue.update"
    | "issue.move"
    | "issue.move.request"
    | "steps.set"
    | "question.ask"
    | "question.withdraw"
    | "question.answer"
    | "note.add"
    | "note.edit"
    | "note.delete"
    | "attachment.add"
    | "attachment.remove"
    | "intake.accept"
    | "intake.decline"
    | "hold.set"
    | "pause.set"
    | "archive.set"
    | "github.overwrite"
    | "github.state"
    | "undo"
    | "queue.add"
    | "queue.remove"
    | "bundle.cut"
    | "bundle.merge"
    | "bundle.dissolve"
  readonly reason: string | null
  readonly before: { readonly [x: string]: unknown } | null
  readonly after: { readonly [x: string]: unknown } | null
  readonly undoes: string | null
  readonly undoneBy: string | null
  readonly timeCreated: number
}>

export type ServerBoardAnswerInput = {
  readonly key: { readonly key: string; readonly id: string }["key"]
  readonly id: { readonly key: string; readonly id: string }["id"]
  readonly option: { readonly option: string; readonly text?: string }["option"]
  readonly text?: { readonly option: string; readonly text?: string }["text"]
}

export type ServerBoardAnswerOutput = { readonly activity: string }

export type ServerBoardNoteInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
  readonly body: { readonly body: string }["body"]
}

export type ServerBoardNoteOutput = { readonly activity: string }

export type ServerBoardNoteEditInput = {
  readonly key: { readonly key: string; readonly number: string; readonly id: string }["key"]
  readonly number: { readonly key: string; readonly number: string; readonly id: string }["number"]
  readonly id: { readonly key: string; readonly number: string; readonly id: string }["id"]
  readonly body: { readonly body: string }["body"]
}

export type ServerBoardNoteEditOutput = { readonly activity: string }

export type ServerBoardNoteDeleteInput = {
  readonly key: { readonly key: string; readonly number: string; readonly id: string }["key"]
  readonly number: { readonly key: string; readonly number: string; readonly id: string }["number"]
  readonly id: { readonly key: string; readonly number: string; readonly id: string }["id"]
}

export type ServerBoardNoteDeleteOutput = { readonly activity: string }

export type ServerBoardAttachInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
  readonly kind: {
    readonly kind: "file" | "image" | "video" | "doc" | "secret"
    readonly name: string
    readonly mime?: string
    readonly data?: string
    readonly value?: string
  }["kind"]
  readonly name: {
    readonly kind: "file" | "image" | "video" | "doc" | "secret"
    readonly name: string
    readonly mime?: string
    readonly data?: string
    readonly value?: string
  }["name"]
  readonly mime?: {
    readonly kind: "file" | "image" | "video" | "doc" | "secret"
    readonly name: string
    readonly mime?: string
    readonly data?: string
    readonly value?: string
  }["mime"]
  readonly data?: {
    readonly kind: "file" | "image" | "video" | "doc" | "secret"
    readonly name: string
    readonly mime?: string
    readonly data?: string
    readonly value?: string
  }["data"]
  readonly value?: {
    readonly kind: "file" | "image" | "video" | "doc" | "secret"
    readonly name: string
    readonly mime?: string
    readonly data?: string
    readonly value?: string
  }["value"]
}

export type ServerBoardAttachOutput = { readonly activity: string }

export type ServerBoardAttachmentRemoveInput = {
  readonly key: { readonly key: string; readonly number: string; readonly id: string }["key"]
  readonly number: { readonly key: string; readonly number: string; readonly id: string }["number"]
  readonly id: { readonly key: string; readonly number: string; readonly id: string }["id"]
}

export type ServerBoardAttachmentRemoveOutput = { readonly activity: string }

export type ServerBoardUndoInput = {
  readonly key: { readonly key: string; readonly id: string }["key"]
  readonly id: { readonly key: string; readonly id: string }["id"]
}

export type ServerBoardUndoOutput = { readonly activity: string }

export type ServerBoardSpendInput = { readonly key: { readonly key: string }["key"] }

export type ServerBoardSpendOutput = {
  readonly project: {
    readonly models:
      | { readonly kind: "usd"; readonly usd: number }
      | { readonly kind: "not-metered"; readonly source: string }
    readonly infra:
      | { readonly kind: "usd"; readonly usd: number }
      | { readonly kind: "not-metered"; readonly source: string }
    readonly byModel: ReadonlyArray<{ readonly model: string; readonly usd: number }>
    readonly usd: number
    readonly partial: boolean
  }
  readonly budget: {
    readonly budgetUsd: number | null
    readonly spentUsd: number
    readonly percent: number | null
    readonly state: "none" | "ok" | "warn" | "paused"
    readonly forecastUsd: number | null
    readonly forecastPercent: number | null
  }
  readonly cards: ReadonlyArray<{
    readonly models:
      | { readonly kind: "usd"; readonly usd: number }
      | { readonly kind: "not-metered"; readonly source: string }
    readonly infra:
      | { readonly kind: "usd"; readonly usd: number }
      | { readonly kind: "not-metered"; readonly source: string }
    readonly byModel: ReadonlyArray<{ readonly model: string; readonly usd: number }>
    readonly usd: number
    readonly partial: boolean
    readonly issue: number
    readonly ref: string
    readonly epic: number | null
    readonly seat: string | null
    readonly flagged: boolean
    readonly epicMedianUsd: number | null
  }>
  readonly epics: ReadonlyArray<{
    readonly models:
      | { readonly kind: "usd"; readonly usd: number }
      | { readonly kind: "not-metered"; readonly source: string }
    readonly infra:
      | { readonly kind: "usd"; readonly usd: number }
      | { readonly kind: "not-metered"; readonly source: string }
    readonly byModel: ReadonlyArray<{ readonly model: string; readonly usd: number }>
    readonly usd: number
    readonly partial: boolean
    readonly epic: number
    readonly ref: string
  }>
  readonly seats: ReadonlyArray<{
    readonly models:
      | { readonly kind: "usd"; readonly usd: number }
      | { readonly kind: "not-metered"; readonly source: string }
    readonly infra:
      | { readonly kind: "usd"; readonly usd: number }
      | { readonly kind: "not-metered"; readonly source: string }
    readonly byModel: ReadonlyArray<{ readonly model: string; readonly usd: number }>
    readonly usd: number
    readonly partial: boolean
    readonly seat: string
  }>
  readonly infraSyncedAt: number | null
}

export type ServerBoardDecisionsInput = { readonly key: { readonly key: string }["key"] }

export type ServerBoardDecisionsOutput = ReadonlyArray<{
  readonly id: string
  readonly issue: number | null
  readonly epic: number | null
  readonly date: number
  readonly question: string
  readonly options: ReadonlyArray<{ readonly id: string; readonly label: string; readonly consequence: string }>
  readonly recommended: string
  readonly chosen: string
  readonly chosenLabel: string
  readonly text: string | null
  readonly answeredBy: "maestro" | "owner" | "github" | "seat"
  readonly outcome: string
  readonly outcomeAt: number | null
  readonly supersedes: string | null
  readonly overturnedBy: string | null
}>

export type ServerBoardDecisionChangeInput = {
  readonly key: { readonly key: string; readonly id: string }["key"]
  readonly id: { readonly key: string; readonly id: string }["id"]
  readonly option: { readonly option: string; readonly text?: string }["option"]
  readonly text?: { readonly option: string; readonly text?: string }["text"]
}

export type ServerBoardDecisionChangeOutput = { readonly activity: string }

export type ServerBoardProofInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
}

export type ServerBoardProofOutput = {
  readonly issue: number
  readonly ref: string
  readonly banner: string | null
  readonly pr: {
    readonly number: number
    readonly state: string
    readonly merged: boolean
    readonly commits: number
    readonly lastSha: string | null
  } | null
  readonly ci: {
    readonly checks: ReadonlyArray<{
      readonly name: string
      readonly status: string
      readonly conclusion: string | null
    }>
    readonly failing: string | null
  } | null
  readonly attempts: { readonly n: number; readonly of: number }
  readonly guardrail: { readonly rule: string; readonly summary: string | null } | null
  readonly crashReason: string | null
  readonly verifiedAt: number | null
  readonly decidedBy: {
    readonly id: string
    readonly issue: number | null
    readonly epic: number | null
    readonly date: number
    readonly question: string
    readonly options: ReadonlyArray<{ readonly id: string; readonly label: string; readonly consequence: string }>
    readonly recommended: string
    readonly chosen: string
    readonly chosenLabel: string
    readonly text: string | null
    readonly answeredBy: "maestro" | "owner" | "github" | "seat"
    readonly outcome: string
    readonly outcomeAt: number | null
    readonly supersedes: string | null
    readonly overturnedBy: string | null
  } | null
}

export type ServerBoardSettingsInput = {
  readonly key: { readonly key: string }["key"]
  readonly target_date?: {
    readonly target_date?: number | null
    readonly budget_usd?: number | null
    readonly review_tier?: string | null
    readonly review_accepted_unavailable?: ReadonlyArray<string> | null
    readonly reason?: string
  }["target_date"]
  readonly budget_usd?: {
    readonly target_date?: number | null
    readonly budget_usd?: number | null
    readonly review_tier?: string | null
    readonly review_accepted_unavailable?: ReadonlyArray<string> | null
    readonly reason?: string
  }["budget_usd"]
  readonly review_tier?: {
    readonly target_date?: number | null
    readonly budget_usd?: number | null
    readonly review_tier?: string | null
    readonly review_accepted_unavailable?: ReadonlyArray<string> | null
    readonly reason?: string
  }["review_tier"]
  readonly review_accepted_unavailable?: {
    readonly target_date?: number | null
    readonly budget_usd?: number | null
    readonly review_tier?: string | null
    readonly review_accepted_unavailable?: ReadonlyArray<string> | null
    readonly reason?: string
  }["review_accepted_unavailable"]
  readonly reason?: {
    readonly target_date?: number | null
    readonly budget_usd?: number | null
    readonly review_tier?: string | null
    readonly review_accepted_unavailable?: ReadonlyArray<string> | null
    readonly reason?: string
  }["reason"]
}

export type ServerBoardSettingsOutput = { readonly activity: string }

export type ServerBoardPauseInput = {
  readonly key: { readonly key: string }["key"]
  readonly reason?: { readonly reason?: string }["reason"]
}

export type ServerBoardPauseOutput = { readonly activity: string }

export type ServerBoardResumeInput = { readonly key: { readonly key: string }["key"] }

export type ServerBoardResumeOutput = { readonly activity: string }

export type ServerBoardArchiveInput = { readonly key: { readonly key: string }["key"] }

export type ServerBoardArchiveOutput = { readonly activity: string }

export type ServerBoardUnarchiveInput = { readonly key: { readonly key: string }["key"] }

export type ServerBoardUnarchiveOutput = { readonly activity: string }

export type ServerBoardGithubSyncInput = { readonly key: { readonly key: string }["key"] }

export type ServerBoardGithubSyncOutput = {
  readonly state: "off" | "ok" | "signed_out" | "rate_limited" | "error"
  readonly error: string | null
}

export type ServerBoardPauseIssueInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
}

export type ServerBoardPauseIssueOutput = { readonly activity: string }

export type ServerBoardResumeIssueInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
}

export type ServerBoardResumeIssueOutput = { readonly activity: string }

export type ServerBoardHoldInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
  readonly hold: { readonly hold: boolean }["hold"]
}

export type ServerBoardHoldOutput = { readonly activity: string }

export type ServerBoardAcceptInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
}

export type ServerBoardAcceptOutput = { readonly activity: string }

export type ServerBoardDeclineInput = {
  readonly key: { readonly key: string; readonly number: string }["key"]
  readonly number: { readonly key: string; readonly number: string }["number"]
}

export type ServerBoardDeclineOutput = { readonly activity: string }

export type ServerBoardNativeAnswerInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly questionID: string
    readonly expectedRevision: number
    readonly option: string
    readonly text?: string | undefined
  }["projectID"]
  readonly questionID: {
    readonly projectID: string
    readonly questionID: string
    readonly expectedRevision: number
    readonly option: string
    readonly text?: string | undefined
  }["questionID"]
  readonly expectedRevision: {
    readonly projectID: string
    readonly questionID: string
    readonly expectedRevision: number
    readonly option: string
    readonly text?: string | undefined
  }["expectedRevision"]
  readonly option: {
    readonly projectID: string
    readonly questionID: string
    readonly expectedRevision: number
    readonly option: string
    readonly text?: string | undefined
  }["option"]
  readonly text?: {
    readonly projectID: string
    readonly questionID: string
    readonly expectedRevision: number
    readonly option: string
    readonly text?: string | undefined
  }["text"]
}

export type ServerBoardNativeAnswerOutput = {
  readonly kind: "decision-resolved"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly questionID: string
  readonly decisionID: string
  readonly eventID: string
  readonly revision: number
  readonly through: number
}

export type ServerBoardNativeAdmissionClarifyInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly expectedRevision: number
    readonly priorDispatchEventID: string
    readonly priorReceiptID: string
    readonly clarification: string
  }["projectID"]
  readonly expectedRevision: {
    readonly projectID: string
    readonly expectedRevision: number
    readonly priorDispatchEventID: string
    readonly priorReceiptID: string
    readonly clarification: string
  }["expectedRevision"]
  readonly priorDispatchEventID: {
    readonly projectID: string
    readonly expectedRevision: number
    readonly priorDispatchEventID: string
    readonly priorReceiptID: string
    readonly clarification: string
  }["priorDispatchEventID"]
  readonly priorReceiptID: {
    readonly projectID: string
    readonly expectedRevision: number
    readonly priorDispatchEventID: string
    readonly priorReceiptID: string
    readonly clarification: string
  }["priorReceiptID"]
  readonly clarification: {
    readonly projectID: string
    readonly expectedRevision: number
    readonly priorDispatchEventID: string
    readonly priorReceiptID: string
    readonly clarification: string
  }["clarification"]
}

export type ServerBoardNativeAdmissionClarifyOutput = {
  readonly kind: "admission-clarified"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly eventID: string
  readonly priorReceiptID: string
  readonly revision: number
}

export type ServerBoardNativeTaskRepairPrepareInput = {
  readonly coreProjectID: { readonly coreProjectID: string; readonly issueID: string }["coreProjectID"]
  readonly issueID: { readonly coreProjectID: string; readonly issueID: string }["issueID"]
  readonly projectID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["projectID"]
  readonly taskID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["taskID"]
  readonly reviewEventID: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["reviewEventID"]
  readonly expectedTaskRevision: {
    readonly projectID: string
    readonly taskID: string
    readonly reviewEventID: string
    readonly expectedTaskRevision: number
  }["expectedTaskRevision"]
}

export type ServerBoardNativeTaskRepairPrepareOutput = {
  readonly kind: "task-repair-queued"
  readonly status: "queued"
  readonly coreProjectID: string
  readonly projectID: string
  readonly issueID: string
  readonly taskID: string
  readonly reviewEventID: string
  readonly expectedTaskRevision: number
  readonly mandateID: string
  readonly sessionID: string
  readonly eventID: string
  readonly promptID: string
  readonly admittedSeq: number
  readonly wakeRequested: false
}

export type RelayDocumentsListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly description?: string
    readonly nodes: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description: string
      readonly createdAt: string
      readonly updatedAt: string
    }>
    readonly isArchived: boolean
    readonly active: boolean
    readonly activeVersionId: string | null
    readonly meta: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly createdAt: string
    readonly updatedAt: string
    readonly versionId: string
    readonly versionCounter: number
    readonly checksum: string
    readonly activeVersion: {
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodes: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly type: string
        readonly position: readonly [number, number]
        readonly parameters: { readonly [x: string]: JsonValue }
        readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
      }>
      readonly connections: {
        readonly [x: string]: {
          readonly main: ReadonlyArray<
            ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>
          >
        }
      }
      readonly nodeGroups?: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly description?: string
        readonly nodeIds: ReadonlyArray<string>
      }>
      readonly tags: ReadonlyArray<string | { readonly id: string }>
      readonly isArchived: boolean
      readonly active: boolean
      readonly activeVersionId: string | null
      readonly meta: {
        readonly relay?: {
          readonly schema?: 1
          readonly kind?: "workflow" | "hook"
          readonly sprint?: {
            readonly brief?: string
            readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
            readonly retry_budget?: number
            readonly macros?: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly instructions?: string
            }>
            readonly knowledge?: ReadonlyArray<string>
            readonly work_packages: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly macro?: string | null
              readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
              readonly instructions?: string
              readonly self_check?: ReadonlyArray<string>
              readonly knowledge?: ReadonlyArray<string>
              readonly checklist?: ReadonlyArray<{
                readonly id: string
                readonly assert?: string | null
                readonly cmd?: string | null
                readonly judge?: string | null
                readonly blocking?: boolean
                readonly diff?: boolean
                readonly context?: string | ReadonlyArray<string>
                readonly paths?: ReadonlyArray<string>
                readonly origin?: string
                readonly policy?: string
                readonly host_check?: string
              }> | null
              readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
              readonly file?: string
              readonly text?: string
              readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
            }>
          }
          readonly names?: { readonly [x: string]: string }
          readonly diagnostics?: ReadonlyArray<string>
          readonly profile?: string
        }
      }
      readonly createdAt: string
      readonly updatedAt: string
      readonly versionId: string
      readonly versionCounter: number
      readonly workflowId: string
    } | null
    readonly runnable: boolean
    readonly publishedBy?: string
    readonly unpublishedBy?: string
  }>
}

export type RelayDocumentsCreateInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly name?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["name"]
  readonly description?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["description"]
  readonly nodes?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["nodes"]
  readonly connections?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["connections"]
  readonly nodeGroups?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["nodeGroups"]
  readonly tags?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["tags"]
  readonly meta?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["meta"]
  readonly isArchived?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["isArchived"]
}

export type RelayDocumentsCreateOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly name: string
    readonly description?: string
    readonly nodes: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description: string
      readonly createdAt: string
      readonly updatedAt: string
    }>
    readonly isArchived: boolean
    readonly active: boolean
    readonly activeVersionId: string | null
    readonly meta: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly createdAt: string
    readonly updatedAt: string
    readonly versionId: string
    readonly versionCounter: number
    readonly checksum: string
    readonly activeVersion: {
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodes: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly type: string
        readonly position: readonly [number, number]
        readonly parameters: { readonly [x: string]: JsonValue }
        readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
      }>
      readonly connections: {
        readonly [x: string]: {
          readonly main: ReadonlyArray<
            ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>
          >
        }
      }
      readonly nodeGroups?: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly description?: string
        readonly nodeIds: ReadonlyArray<string>
      }>
      readonly tags: ReadonlyArray<string | { readonly id: string }>
      readonly isArchived: boolean
      readonly active: boolean
      readonly activeVersionId: string | null
      readonly meta: {
        readonly relay?: {
          readonly schema?: 1
          readonly kind?: "workflow" | "hook"
          readonly sprint?: {
            readonly brief?: string
            readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
            readonly retry_budget?: number
            readonly macros?: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly instructions?: string
            }>
            readonly knowledge?: ReadonlyArray<string>
            readonly work_packages: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly macro?: string | null
              readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
              readonly instructions?: string
              readonly self_check?: ReadonlyArray<string>
              readonly knowledge?: ReadonlyArray<string>
              readonly checklist?: ReadonlyArray<{
                readonly id: string
                readonly assert?: string | null
                readonly cmd?: string | null
                readonly judge?: string | null
                readonly blocking?: boolean
                readonly diff?: boolean
                readonly context?: string | ReadonlyArray<string>
                readonly paths?: ReadonlyArray<string>
                readonly origin?: string
                readonly policy?: string
                readonly host_check?: string
              }> | null
              readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
              readonly file?: string
              readonly text?: string
              readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
            }>
          }
          readonly names?: { readonly [x: string]: string }
          readonly diagnostics?: ReadonlyArray<string>
          readonly profile?: string
        }
      }
      readonly createdAt: string
      readonly updatedAt: string
      readonly versionId: string
      readonly versionCounter: number
      readonly workflowId: string
    } | null
    readonly runnable: boolean
    readonly publishedBy?: string
    readonly unpublishedBy?: string
  }
}

export type RelayDocumentsGetInput = {
  readonly documentID: { readonly documentID: string }["documentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsGetOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly name: string
    readonly description?: string
    readonly nodes: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description: string
      readonly createdAt: string
      readonly updatedAt: string
    }>
    readonly isArchived: boolean
    readonly active: boolean
    readonly activeVersionId: string | null
    readonly meta: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly createdAt: string
    readonly updatedAt: string
    readonly versionId: string
    readonly versionCounter: number
    readonly checksum: string
    readonly activeVersion: {
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodes: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly type: string
        readonly position: readonly [number, number]
        readonly parameters: { readonly [x: string]: JsonValue }
        readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
      }>
      readonly connections: {
        readonly [x: string]: {
          readonly main: ReadonlyArray<
            ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>
          >
        }
      }
      readonly nodeGroups?: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly description?: string
        readonly nodeIds: ReadonlyArray<string>
      }>
      readonly tags: ReadonlyArray<string | { readonly id: string }>
      readonly isArchived: boolean
      readonly active: boolean
      readonly activeVersionId: string | null
      readonly meta: {
        readonly relay?: {
          readonly schema?: 1
          readonly kind?: "workflow" | "hook"
          readonly sprint?: {
            readonly brief?: string
            readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
            readonly retry_budget?: number
            readonly macros?: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly instructions?: string
            }>
            readonly knowledge?: ReadonlyArray<string>
            readonly work_packages: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly macro?: string | null
              readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
              readonly instructions?: string
              readonly self_check?: ReadonlyArray<string>
              readonly knowledge?: ReadonlyArray<string>
              readonly checklist?: ReadonlyArray<{
                readonly id: string
                readonly assert?: string | null
                readonly cmd?: string | null
                readonly judge?: string | null
                readonly blocking?: boolean
                readonly diff?: boolean
                readonly context?: string | ReadonlyArray<string>
                readonly paths?: ReadonlyArray<string>
                readonly origin?: string
                readonly policy?: string
                readonly host_check?: string
              }> | null
              readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
              readonly file?: string
              readonly text?: string
              readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
            }>
          }
          readonly names?: { readonly [x: string]: string }
          readonly diagnostics?: ReadonlyArray<string>
          readonly profile?: string
        }
      }
      readonly createdAt: string
      readonly updatedAt: string
      readonly versionId: string
      readonly versionCounter: number
      readonly workflowId: string
    } | null
    readonly runnable: boolean
    readonly publishedBy?: string
    readonly unpublishedBy?: string
  }
}

export type RelayDocumentsUpdateInput = {
  readonly documentID: { readonly documentID: string }["documentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly name?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["name"]
  readonly description?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["description"]
  readonly nodes?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["nodes"]
  readonly connections?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["connections"]
  readonly nodeGroups?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["nodeGroups"]
  readonly tags?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["tags"]
  readonly meta?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["meta"]
  readonly isArchived?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["isArchived"]
  readonly versionId?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["versionId"]
  readonly expectedChecksum?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["expectedChecksum"]
  readonly force?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
    readonly versionId?: string
    readonly expectedChecksum?: string
    readonly force?: boolean
  }["force"]
}

export type RelayDocumentsUpdateOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly name: string
    readonly description?: string
    readonly nodes: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description: string
      readonly createdAt: string
      readonly updatedAt: string
    }>
    readonly isArchived: boolean
    readonly active: boolean
    readonly activeVersionId: string | null
    readonly meta: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly createdAt: string
    readonly updatedAt: string
    readonly versionId: string
    readonly versionCounter: number
    readonly checksum: string
    readonly activeVersion: {
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodes: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly type: string
        readonly position: readonly [number, number]
        readonly parameters: { readonly [x: string]: JsonValue }
        readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
      }>
      readonly connections: {
        readonly [x: string]: {
          readonly main: ReadonlyArray<
            ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>
          >
        }
      }
      readonly nodeGroups?: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly description?: string
        readonly nodeIds: ReadonlyArray<string>
      }>
      readonly tags: ReadonlyArray<string | { readonly id: string }>
      readonly isArchived: boolean
      readonly active: boolean
      readonly activeVersionId: string | null
      readonly meta: {
        readonly relay?: {
          readonly schema?: 1
          readonly kind?: "workflow" | "hook"
          readonly sprint?: {
            readonly brief?: string
            readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
            readonly retry_budget?: number
            readonly macros?: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly instructions?: string
            }>
            readonly knowledge?: ReadonlyArray<string>
            readonly work_packages: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly macro?: string | null
              readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
              readonly instructions?: string
              readonly self_check?: ReadonlyArray<string>
              readonly knowledge?: ReadonlyArray<string>
              readonly checklist?: ReadonlyArray<{
                readonly id: string
                readonly assert?: string | null
                readonly cmd?: string | null
                readonly judge?: string | null
                readonly blocking?: boolean
                readonly diff?: boolean
                readonly context?: string | ReadonlyArray<string>
                readonly paths?: ReadonlyArray<string>
                readonly origin?: string
                readonly policy?: string
                readonly host_check?: string
              }> | null
              readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
              readonly file?: string
              readonly text?: string
              readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
            }>
          }
          readonly names?: { readonly [x: string]: string }
          readonly diagnostics?: ReadonlyArray<string>
          readonly profile?: string
        }
      }
      readonly createdAt: string
      readonly updatedAt: string
      readonly versionId: string
      readonly versionCounter: number
      readonly workflowId: string
    } | null
    readonly runnable: boolean
    readonly publishedBy?: string
    readonly unpublishedBy?: string
  }
}

export type RelayDocumentsRemoveInput = {
  readonly documentID: { readonly documentID: string }["documentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsRemoveOutput = void

export type RelayDocumentsVersionsInput = {
  readonly documentID: { readonly documentID: string }["documentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsVersionsOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly description?: string
    readonly nodes: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags: ReadonlyArray<string | { readonly id: string }>
    readonly isArchived: boolean
    readonly active: boolean
    readonly activeVersionId: string | null
    readonly meta: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly createdAt: string
    readonly updatedAt: string
    readonly versionId: string
    readonly versionCounter: number
    readonly workflowId: string
  }>
}

export type RelayDocumentsVersionInput = {
  readonly documentID: { readonly documentID: string; readonly versionID: string }["documentID"]
  readonly versionID: { readonly documentID: string; readonly versionID: string }["versionID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsVersionOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly name: string
    readonly description?: string
    readonly nodes: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags: ReadonlyArray<string | { readonly id: string }>
    readonly isArchived: boolean
    readonly active: boolean
    readonly activeVersionId: string | null
    readonly meta: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly createdAt: string
    readonly updatedAt: string
    readonly versionId: string
    readonly versionCounter: number
    readonly workflowId: string
  }
}

export type RelayDocumentsSprintInput = {
  readonly documentID: { readonly documentID: string }["documentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsSprintOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly sprint: {
      readonly brief?: string
      readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
      readonly retry_budget?: number
      readonly macros?: ReadonlyArray<{ readonly id: string; readonly title?: string; readonly instructions?: string }>
      readonly knowledge?: ReadonlyArray<string>
      readonly work_packages: ReadonlyArray<{
        readonly id: string
        readonly title?: string
        readonly macro?: string | null
        readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
        readonly instructions?: string
        readonly self_check?: ReadonlyArray<string>
        readonly knowledge?: ReadonlyArray<string>
        readonly checklist?: ReadonlyArray<{
          readonly id: string
          readonly assert?: string | null
          readonly cmd?: string | null
          readonly judge?: string | null
          readonly blocking?: boolean
          readonly diff?: boolean
          readonly context?: string | ReadonlyArray<string>
          readonly paths?: ReadonlyArray<string>
          readonly origin?: string
          readonly policy?: string
          readonly host_check?: string
        }> | null
        readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
        readonly file?: string
        readonly text?: string
        readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
      }>
    }
    readonly skillBindings: ReadonlyArray<{
      readonly wp: string
      readonly skill: string
      readonly sha256: string
      readonly mode: "combine" | "replace"
    }>
  }
}

export type RelayDocumentsDefinitionInput = {
  readonly documentID: { readonly documentID: string }["documentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsDefinitionOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly kind: "hook"
        readonly definition: {
          readonly schema: "relay.hook.v1"
          readonly name: string
          readonly nodes: ReadonlyArray<
            | {
                readonly id: string
                readonly name: string
                readonly type: "relay.hookEventTrigger"
                readonly position: readonly [number, number]
                readonly parameters:
                  | {
                      readonly operation: "read" | "edit" | "write" | "command" | "tool"
                      readonly timing: "before" | "after"
                    }
                  | { readonly operation: "session-start"; readonly timing: "after" }
                  | { readonly operation: "prompt"; readonly timing: "before" }
                  | { readonly operation: "session-idle"; readonly timing: "after" }
                readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
              }
            | {
                readonly id: string
                readonly name: string
                readonly type: "relay.hookCondition"
                readonly position: readonly [number, number]
                readonly parameters: { readonly field: "path" | "tool" | "command" | "event"; readonly pattern: string }
                readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
              }
            | {
                readonly id: string
                readonly name: string
                readonly type: "relay.hookRemind"
                readonly position: readonly [number, number]
                readonly parameters: { readonly message: string }
                readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
              }
            | {
                readonly id: string
                readonly name: string
                readonly type: "relay.hookBlock"
                readonly position: readonly [number, number]
                readonly parameters: { readonly message: string }
                readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
              }
            | {
                readonly id: string
                readonly name: string
                readonly type: "relay.hookApprove"
                readonly position: readonly [number, number]
                readonly parameters: { readonly message: string }
                readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
              }
            | {
                readonly id: string
                readonly name: string
                readonly type: "relay.hookVerify"
                readonly position: readonly [number, number]
                readonly parameters: { readonly message: string; readonly check: string }
                readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
              }
            | {
                readonly id: string
                readonly name: string
                readonly type: "relay.hookRepair"
                readonly position: readonly [number, number]
                readonly parameters: { readonly message: string }
                readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
              }
            | {
                readonly id: string
                readonly name: string
                readonly type: "relay.hookRecord"
                readonly position: readonly [number, number]
                readonly parameters: { readonly message: string }
                readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
              }
            | {
                readonly id: string
                readonly name: string
                readonly type: "relay.hookAllow"
                readonly position: readonly [number, number]
                readonly parameters: { readonly message: string }
                readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
              }
          >
          readonly connections: ReadonlyArray<{ readonly from: string; readonly port: number; readonly to: string }>
          readonly binding: "host-required"
          readonly installed: false
        }
      }
    | {
        readonly kind: "workflow"
        readonly definition: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
      }
}

export type RelayDocumentsCheckInput = {
  readonly documentID: { readonly documentID: string }["documentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly position?: {
    readonly position?: string
    readonly counter?: number
    readonly baseRef?: string
    readonly params?: { readonly [x: string]: string }
  }["position"]
  readonly counter?: {
    readonly position?: string
    readonly counter?: number
    readonly baseRef?: string
    readonly params?: { readonly [x: string]: string }
  }["counter"]
  readonly baseRef?: {
    readonly position?: string
    readonly counter?: number
    readonly baseRef?: string
    readonly params?: { readonly [x: string]: string }
  }["baseRef"]
  readonly params?: {
    readonly position?: string
    readonly counter?: number
    readonly baseRef?: string
    readonly params?: { readonly [x: string]: string }
  }["params"]
}

export type RelayDocumentsCheckOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data:
    | {
        readonly outcome: "check"
        readonly i: number
        readonly wp: string
        readonly failing: ReadonlyArray<string>
        readonly macro?: string
      }
    | { readonly outcome: "complete"; readonly i: number }
    | { readonly outcome: "error"; readonly error: "unknown-position"; readonly position: string }
}

export type RelayDocumentsPreviewInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly name?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["name"]
  readonly description?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["description"]
  readonly nodes?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["nodes"]
  readonly connections?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["connections"]
  readonly nodeGroups?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["nodeGroups"]
  readonly tags?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["tags"]
  readonly meta?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["meta"]
  readonly isArchived?: {
    readonly name?: string
    readonly description?: string
    readonly nodes?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections?: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags?: ReadonlyArray<string | { readonly id: string }>
    readonly meta?: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly isArchived?: boolean
  }["isArchived"]
}

export type RelayDocumentsPreviewOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly sprint: {
      readonly brief?: string
      readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
      readonly retry_budget?: number
      readonly macros?: ReadonlyArray<{ readonly id: string; readonly title?: string; readonly instructions?: string }>
      readonly knowledge?: ReadonlyArray<string>
      readonly work_packages: ReadonlyArray<{
        readonly id: string
        readonly title?: string
        readonly macro?: string | null
        readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
        readonly instructions?: string
        readonly self_check?: ReadonlyArray<string>
        readonly knowledge?: ReadonlyArray<string>
        readonly checklist?: ReadonlyArray<{
          readonly id: string
          readonly assert?: string | null
          readonly cmd?: string | null
          readonly judge?: string | null
          readonly blocking?: boolean
          readonly diff?: boolean
          readonly context?: string | ReadonlyArray<string>
          readonly paths?: ReadonlyArray<string>
          readonly origin?: string
          readonly policy?: string
          readonly host_check?: string
        }> | null
        readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
        readonly file?: string
        readonly text?: string
        readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
      }>
    } | null
    readonly refusal: { readonly code: string; readonly message: string } | null
    readonly skillBindings: ReadonlyArray<{
      readonly wp: string
      readonly skill: string
      readonly sha256: string
      readonly mode: "combine" | "replace"
    }>
    readonly findings: ReadonlyArray<{
      readonly category: string
      readonly severity: "error" | "warn"
      readonly wp: string | null
      readonly detail: string
    }>
    readonly judge: "stub" | "api"
  }
}

export type RelayDocumentsCommandsInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsCommandsOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly commands: ReadonlyArray<{
      readonly command: string
      readonly source: string
      readonly kind: "test" | "lint" | "typecheck" | "format" | "build"
    }>
    readonly pytest: ReadonlyArray<string>
    readonly trusted: boolean
  }
}

export type RelayDocumentsTrialInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly command: { readonly command: string; readonly params?: { readonly [x: string]: string } }["command"]
  readonly params?: { readonly command: string; readonly params?: { readonly [x: string]: string } }["params"]
}

export type RelayDocumentsTrialOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly exitCode: number | "Infinity" | "-Infinity" | "NaN"
    readonly output: string
    readonly truncated: boolean
    readonly durationMs: number | "Infinity" | "-Infinity" | "NaN"
    readonly timedOut: boolean
  }
}

export type RelayDocumentsNodeTypesInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsNodeTypesOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly workflow: ReadonlyArray<{
      readonly type: string
      readonly label: string
      readonly inputs: number
      readonly outputs: ReadonlyArray<string>
      readonly maximum?: number
      readonly parameters: ReadonlyArray<{
        readonly name: string
        readonly label: string
        readonly type: string
        readonly default: JsonValue
        readonly options?: ReadonlyArray<{ readonly value: string; readonly label: string }>
        readonly minimum?: number | "Infinity" | "-Infinity" | "NaN"
        readonly maximum?: number | "Infinity" | "-Infinity" | "NaN"
        readonly placeholder?: string
      }>
    }>
    readonly hook: ReadonlyArray<{
      readonly type: string
      readonly label: string
      readonly inputs: number
      readonly outputs: ReadonlyArray<string>
      readonly maximum?: number
      readonly parameters: ReadonlyArray<{
        readonly name: string
        readonly label: string
        readonly type: string
        readonly default: JsonValue
        readonly options?: ReadonlyArray<{ readonly value: string; readonly label: string }>
        readonly minimum?: number | "Infinity" | "-Infinity" | "NaN"
        readonly maximum?: number | "Infinity" | "-Infinity" | "NaN"
        readonly placeholder?: string
      }>
    }>
  }
}

export type RelayDocumentsListScopesInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsListScopesOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly name: string
    readonly description: string
    readonly createdAt: string
    readonly updatedAt: string
  }>
}

export type RelayDocumentsCreateScopeInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly name: { readonly name: string; readonly description?: string }["name"]
  readonly description?: { readonly name: string; readonly description?: string }["description"]
}

export type RelayDocumentsCreateScopeOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly name: string
    readonly description: string
    readonly createdAt: string
    readonly updatedAt: string
  }
}

export type RelayDocumentsUpdateScopeInput = {
  readonly scopeID: { readonly scopeID: string }["scopeID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly name: { readonly name: string; readonly description?: string }["name"]
  readonly description?: { readonly name: string; readonly description?: string }["description"]
}

export type RelayDocumentsUpdateScopeOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly name: string
    readonly description: string
    readonly createdAt: string
    readonly updatedAt: string
  }
}

export type RelayDocumentsRemoveScopeInput = {
  readonly scopeID: { readonly scopeID: string }["scopeID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayDocumentsRemoveScopeOutput = void

export type RelayPublishPublishInput = {
  readonly documentID: { readonly documentID: string }["documentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly versionId: { readonly versionId: string; readonly expectedChecksum?: string }["versionId"]
  readonly expectedChecksum?: { readonly versionId: string; readonly expectedChecksum?: string }["expectedChecksum"]
}

export type RelayPublishPublishOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly name: string
    readonly description?: string
    readonly nodes: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description: string
      readonly createdAt: string
      readonly updatedAt: string
    }>
    readonly isArchived: boolean
    readonly active: boolean
    readonly activeVersionId: string | null
    readonly meta: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly createdAt: string
    readonly updatedAt: string
    readonly versionId: string
    readonly versionCounter: number
    readonly checksum: string
    readonly activeVersion: {
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodes: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly type: string
        readonly position: readonly [number, number]
        readonly parameters: { readonly [x: string]: JsonValue }
        readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
      }>
      readonly connections: {
        readonly [x: string]: {
          readonly main: ReadonlyArray<
            ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>
          >
        }
      }
      readonly nodeGroups?: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly description?: string
        readonly nodeIds: ReadonlyArray<string>
      }>
      readonly tags: ReadonlyArray<string | { readonly id: string }>
      readonly isArchived: boolean
      readonly active: boolean
      readonly activeVersionId: string | null
      readonly meta: {
        readonly relay?: {
          readonly schema?: 1
          readonly kind?: "workflow" | "hook"
          readonly sprint?: {
            readonly brief?: string
            readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
            readonly retry_budget?: number
            readonly macros?: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly instructions?: string
            }>
            readonly knowledge?: ReadonlyArray<string>
            readonly work_packages: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly macro?: string | null
              readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
              readonly instructions?: string
              readonly self_check?: ReadonlyArray<string>
              readonly knowledge?: ReadonlyArray<string>
              readonly checklist?: ReadonlyArray<{
                readonly id: string
                readonly assert?: string | null
                readonly cmd?: string | null
                readonly judge?: string | null
                readonly blocking?: boolean
                readonly diff?: boolean
                readonly context?: string | ReadonlyArray<string>
                readonly paths?: ReadonlyArray<string>
                readonly origin?: string
                readonly policy?: string
                readonly host_check?: string
              }> | null
              readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
              readonly file?: string
              readonly text?: string
              readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
            }>
          }
          readonly names?: { readonly [x: string]: string }
          readonly diagnostics?: ReadonlyArray<string>
          readonly profile?: string
        }
      }
      readonly createdAt: string
      readonly updatedAt: string
      readonly versionId: string
      readonly versionCounter: number
      readonly workflowId: string
    } | null
    readonly runnable: boolean
    readonly publishedBy?: string
    readonly unpublishedBy?: string
  }
}

export type RelayPublishUnpublishInput = {
  readonly documentID: { readonly documentID: string }["documentID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly expectedChecksum?: { readonly expectedChecksum?: string }["expectedChecksum"]
}

export type RelayPublishUnpublishOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly name: string
    readonly description?: string
    readonly nodes: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly type: string
      readonly position: readonly [number, number]
      readonly parameters: { readonly [x: string]: JsonValue }
      readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly connections: {
      readonly [x: string]: {
        readonly main: ReadonlyArray<ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>>
      }
    }
    readonly nodeGroups?: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodeIds: ReadonlyArray<string>
    }>
    readonly tags: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly description: string
      readonly createdAt: string
      readonly updatedAt: string
    }>
    readonly isArchived: boolean
    readonly active: boolean
    readonly activeVersionId: string | null
    readonly meta: {
      readonly relay?: {
        readonly schema?: 1
        readonly kind?: "workflow" | "hook"
        readonly sprint?: {
          readonly brief?: string
          readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
          readonly retry_budget?: number
          readonly macros?: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly instructions?: string
          }>
          readonly knowledge?: ReadonlyArray<string>
          readonly work_packages: ReadonlyArray<{
            readonly id: string
            readonly title?: string
            readonly macro?: string | null
            readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
            readonly instructions?: string
            readonly self_check?: ReadonlyArray<string>
            readonly knowledge?: ReadonlyArray<string>
            readonly checklist?: ReadonlyArray<{
              readonly id: string
              readonly assert?: string | null
              readonly cmd?: string | null
              readonly judge?: string | null
              readonly blocking?: boolean
              readonly diff?: boolean
              readonly context?: string | ReadonlyArray<string>
              readonly paths?: ReadonlyArray<string>
              readonly origin?: string
              readonly policy?: string
              readonly host_check?: string
            }> | null
            readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
            readonly file?: string
            readonly text?: string
            readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
          }>
        }
        readonly names?: { readonly [x: string]: string }
        readonly diagnostics?: ReadonlyArray<string>
        readonly profile?: string
      }
    }
    readonly createdAt: string
    readonly updatedAt: string
    readonly versionId: string
    readonly versionCounter: number
    readonly checksum: string
    readonly activeVersion: {
      readonly id: string
      readonly name: string
      readonly description?: string
      readonly nodes: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly type: string
        readonly position: readonly [number, number]
        readonly parameters: { readonly [x: string]: JsonValue }
        readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
      }>
      readonly connections: {
        readonly [x: string]: {
          readonly main: ReadonlyArray<
            ReadonlyArray<{ readonly node: string; readonly type: "main"; readonly index: 0 }>
          >
        }
      }
      readonly nodeGroups?: ReadonlyArray<{
        readonly id: string
        readonly name: string
        readonly description?: string
        readonly nodeIds: ReadonlyArray<string>
      }>
      readonly tags: ReadonlyArray<string | { readonly id: string }>
      readonly isArchived: boolean
      readonly active: boolean
      readonly activeVersionId: string | null
      readonly meta: {
        readonly relay?: {
          readonly schema?: 1
          readonly kind?: "workflow" | "hook"
          readonly sprint?: {
            readonly brief?: string
            readonly gen?: number | "Infinity" | "-Infinity" | "NaN"
            readonly retry_budget?: number
            readonly macros?: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly instructions?: string
            }>
            readonly knowledge?: ReadonlyArray<string>
            readonly work_packages: ReadonlyArray<{
              readonly id: string
              readonly title?: string
              readonly macro?: string | null
              readonly kind?: "execute" | "gate" | "review" | "inject" | "human"
              readonly instructions?: string
              readonly self_check?: ReadonlyArray<string>
              readonly knowledge?: ReadonlyArray<string>
              readonly checklist?: ReadonlyArray<{
                readonly id: string
                readonly assert?: string | null
                readonly cmd?: string | null
                readonly judge?: string | null
                readonly blocking?: boolean
                readonly diff?: boolean
                readonly context?: string | ReadonlyArray<string>
                readonly paths?: ReadonlyArray<string>
                readonly origin?: string
                readonly policy?: string
                readonly host_check?: string
              }> | null
              readonly dod?: ReadonlyArray<{ readonly id?: string; readonly cmd: string }> | null
              readonly file?: string
              readonly text?: string
              readonly tools?: { readonly mcp?: ReadonlyArray<string>; readonly bash?: ReadonlyArray<string> }
            }>
          }
          readonly names?: { readonly [x: string]: string }
          readonly diagnostics?: ReadonlyArray<string>
          readonly profile?: string
        }
      }
      readonly createdAt: string
      readonly updatedAt: string
      readonly versionId: string
      readonly versionCounter: number
      readonly workflowId: string
    } | null
    readonly runnable: boolean
    readonly publishedBy?: string
    readonly unpublishedBy?: string
  }
}

export type RelayHooksListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayHooksListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly installs: ReadonlyArray<{
      readonly installID: string
      readonly document: string
      readonly version: string
      readonly sha256: string
      readonly order: number
      readonly enabled: boolean
      readonly unpublished?: true
      readonly installedBy: string
      readonly installedAt: number
      readonly snapshot: {
        readonly schema: "relay.hook.v1"
        readonly name: string
        readonly nodes: ReadonlyArray<
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookEventTrigger"
              readonly position: readonly [number, number]
              readonly parameters:
                | {
                    readonly operation: "read" | "edit" | "write" | "command" | "tool"
                    readonly timing: "before" | "after"
                  }
                | { readonly operation: "session-start"; readonly timing: "after" }
                | { readonly operation: "prompt"; readonly timing: "before" }
                | { readonly operation: "session-idle"; readonly timing: "after" }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookCondition"
              readonly position: readonly [number, number]
              readonly parameters: { readonly field: "path" | "tool" | "command" | "event"; readonly pattern: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookRemind"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookBlock"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookApprove"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookVerify"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string; readonly check: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookRepair"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookRecord"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookAllow"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
        >
        readonly connections: ReadonlyArray<{ readonly from: string; readonly port: number; readonly to: string }>
        readonly binding: "host-required"
        readonly installed: false
      }
    }>
  }
}

export type RelayHooksInstallInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly document: { readonly document: string; readonly version?: string }["document"]
  readonly version?: { readonly document: string; readonly version?: string }["version"]
}

export type RelayHooksInstallOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly installID: string
    readonly document: string
    readonly version: string
    readonly sha256: string
    readonly order: number
    readonly enabled: boolean
    readonly unpublished?: true
    readonly installedBy: string
    readonly installedAt: number
    readonly snapshot: {
      readonly schema: "relay.hook.v1"
      readonly name: string
      readonly nodes: ReadonlyArray<
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookEventTrigger"
            readonly position: readonly [number, number]
            readonly parameters:
              | {
                  readonly operation: "read" | "edit" | "write" | "command" | "tool"
                  readonly timing: "before" | "after"
                }
              | { readonly operation: "session-start"; readonly timing: "after" }
              | { readonly operation: "prompt"; readonly timing: "before" }
              | { readonly operation: "session-idle"; readonly timing: "after" }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookCondition"
            readonly position: readonly [number, number]
            readonly parameters: { readonly field: "path" | "tool" | "command" | "event"; readonly pattern: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRemind"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookBlock"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookApprove"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookVerify"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string; readonly check: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRepair"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRecord"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookAllow"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
      >
      readonly connections: ReadonlyArray<{ readonly from: string; readonly port: number; readonly to: string }>
      readonly binding: "host-required"
      readonly installed: false
    }
  }
}

export type RelayHooksUpdateInput = {
  readonly installID: { readonly installID: string }["installID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly version?: { readonly version?: string }["version"]
}

export type RelayHooksUpdateOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly installID: string
    readonly document: string
    readonly version: string
    readonly sha256: string
    readonly order: number
    readonly enabled: boolean
    readonly unpublished?: true
    readonly installedBy: string
    readonly installedAt: number
    readonly snapshot: {
      readonly schema: "relay.hook.v1"
      readonly name: string
      readonly nodes: ReadonlyArray<
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookEventTrigger"
            readonly position: readonly [number, number]
            readonly parameters:
              | {
                  readonly operation: "read" | "edit" | "write" | "command" | "tool"
                  readonly timing: "before" | "after"
                }
              | { readonly operation: "session-start"; readonly timing: "after" }
              | { readonly operation: "prompt"; readonly timing: "before" }
              | { readonly operation: "session-idle"; readonly timing: "after" }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookCondition"
            readonly position: readonly [number, number]
            readonly parameters: { readonly field: "path" | "tool" | "command" | "event"; readonly pattern: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRemind"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookBlock"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookApprove"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookVerify"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string; readonly check: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRepair"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRecord"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookAllow"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
      >
      readonly connections: ReadonlyArray<{ readonly from: string; readonly port: number; readonly to: string }>
      readonly binding: "host-required"
      readonly installed: false
    }
  }
}

export type RelayHooksEnableInput = {
  readonly installID: { readonly installID: string }["installID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayHooksEnableOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly installID: string
    readonly document: string
    readonly version: string
    readonly sha256: string
    readonly order: number
    readonly enabled: boolean
    readonly unpublished?: true
    readonly installedBy: string
    readonly installedAt: number
    readonly snapshot: {
      readonly schema: "relay.hook.v1"
      readonly name: string
      readonly nodes: ReadonlyArray<
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookEventTrigger"
            readonly position: readonly [number, number]
            readonly parameters:
              | {
                  readonly operation: "read" | "edit" | "write" | "command" | "tool"
                  readonly timing: "before" | "after"
                }
              | { readonly operation: "session-start"; readonly timing: "after" }
              | { readonly operation: "prompt"; readonly timing: "before" }
              | { readonly operation: "session-idle"; readonly timing: "after" }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookCondition"
            readonly position: readonly [number, number]
            readonly parameters: { readonly field: "path" | "tool" | "command" | "event"; readonly pattern: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRemind"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookBlock"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookApprove"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookVerify"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string; readonly check: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRepair"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRecord"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookAllow"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
      >
      readonly connections: ReadonlyArray<{ readonly from: string; readonly port: number; readonly to: string }>
      readonly binding: "host-required"
      readonly installed: false
    }
  }
}

export type RelayHooksDisableInput = {
  readonly installID: { readonly installID: string }["installID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayHooksDisableOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly installID: string
    readonly document: string
    readonly version: string
    readonly sha256: string
    readonly order: number
    readonly enabled: boolean
    readonly unpublished?: true
    readonly installedBy: string
    readonly installedAt: number
    readonly snapshot: {
      readonly schema: "relay.hook.v1"
      readonly name: string
      readonly nodes: ReadonlyArray<
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookEventTrigger"
            readonly position: readonly [number, number]
            readonly parameters:
              | {
                  readonly operation: "read" | "edit" | "write" | "command" | "tool"
                  readonly timing: "before" | "after"
                }
              | { readonly operation: "session-start"; readonly timing: "after" }
              | { readonly operation: "prompt"; readonly timing: "before" }
              | { readonly operation: "session-idle"; readonly timing: "after" }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookCondition"
            readonly position: readonly [number, number]
            readonly parameters: { readonly field: "path" | "tool" | "command" | "event"; readonly pattern: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRemind"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookBlock"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookApprove"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookVerify"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string; readonly check: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRepair"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookRecord"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
        | {
            readonly id: string
            readonly name: string
            readonly type: "relay.hookAllow"
            readonly position: readonly [number, number]
            readonly parameters: { readonly message: string }
            readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
          }
      >
      readonly connections: ReadonlyArray<{ readonly from: string; readonly port: number; readonly to: string }>
      readonly binding: "host-required"
      readonly installed: false
    }
  }
}

export type RelayHooksOrderInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly installIDs: { readonly installIDs: ReadonlyArray<string> }["installIDs"]
}

export type RelayHooksOrderOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly installs: ReadonlyArray<{
      readonly installID: string
      readonly document: string
      readonly version: string
      readonly sha256: string
      readonly order: number
      readonly enabled: boolean
      readonly unpublished?: true
      readonly installedBy: string
      readonly installedAt: number
      readonly snapshot: {
        readonly schema: "relay.hook.v1"
        readonly name: string
        readonly nodes: ReadonlyArray<
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookEventTrigger"
              readonly position: readonly [number, number]
              readonly parameters:
                | {
                    readonly operation: "read" | "edit" | "write" | "command" | "tool"
                    readonly timing: "before" | "after"
                  }
                | { readonly operation: "session-start"; readonly timing: "after" }
                | { readonly operation: "prompt"; readonly timing: "before" }
                | { readonly operation: "session-idle"; readonly timing: "after" }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookCondition"
              readonly position: readonly [number, number]
              readonly parameters: { readonly field: "path" | "tool" | "command" | "event"; readonly pattern: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookRemind"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookBlock"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookApprove"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookVerify"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string; readonly check: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookRepair"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookRecord"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookAllow"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
        >
        readonly connections: ReadonlyArray<{ readonly from: string; readonly port: number; readonly to: string }>
        readonly binding: "host-required"
        readonly installed: false
      }
    }>
  }
}

export type RelayHooksUninstallInput = {
  readonly installID: { readonly installID: string }["installID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayHooksUninstallOutput = void

export type RelayHooksDecisionsInput = {
  readonly installID: { readonly installID: string }["installID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayHooksDecisionsOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly ts: number
    readonly event: "hook-decision"
    readonly decision: string
    readonly install: string
    readonly version: string
    readonly node: string
    readonly action: "remind" | "block" | "approve" | "verify" | "repair" | "record" | "allow"
    readonly trigger: string
    readonly tool: string | null
    readonly session: string
    readonly call: string | null
    readonly subject: string
    readonly outcome:
      | "blocked"
      | "approved"
      | "rejected"
      | "cancelled"
      | "passed"
      | "failed"
      | "unavailable"
      | "repair-required"
      | "reminded"
      | "recorded"
      | "allowed"
    readonly deferred?: true
    readonly seq: number
  }>
}

export type RelayHooksRepairInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly confirm: { readonly confirm: true }["confirm"]
}

export type RelayHooksRepairOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly backup: string
    readonly installs: ReadonlyArray<{
      readonly installID: string
      readonly document: string
      readonly version: string
      readonly sha256: string
      readonly order: number
      readonly enabled: boolean
      readonly unpublished?: true
      readonly installedBy: string
      readonly installedAt: number
      readonly snapshot: {
        readonly schema: "relay.hook.v1"
        readonly name: string
        readonly nodes: ReadonlyArray<
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookEventTrigger"
              readonly position: readonly [number, number]
              readonly parameters:
                | {
                    readonly operation: "read" | "edit" | "write" | "command" | "tool"
                    readonly timing: "before" | "after"
                  }
                | { readonly operation: "session-start"; readonly timing: "after" }
                | { readonly operation: "prompt"; readonly timing: "before" }
                | { readonly operation: "session-idle"; readonly timing: "after" }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookCondition"
              readonly position: readonly [number, number]
              readonly parameters: { readonly field: "path" | "tool" | "command" | "event"; readonly pattern: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookRemind"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookBlock"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookApprove"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookVerify"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string; readonly check: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookRepair"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookRecord"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
          | {
              readonly id: string
              readonly name: string
              readonly type: "relay.hookAllow"
              readonly position: readonly [number, number]
              readonly parameters: { readonly message: string }
              readonly typeVersion?: number | "Infinity" | "-Infinity" | "NaN"
            }
        >
        readonly connections: ReadonlyArray<{ readonly from: string; readonly port: number; readonly to: string }>
        readonly binding: "host-required"
        readonly installed: false
      }
    }>
  }
}

export type PullRequestsListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type PullRequestsListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly host: "github" | "gitlab"
    readonly repository: string
    readonly count: number
    readonly truncated: boolean
    readonly items: ReadonlyArray<{
      readonly number: number
      readonly title: string
      readonly url: string
      readonly state: string
      readonly author: string | null
    }>
  }
}

export type PullRequestsCreateInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly title: {
    readonly title: string
    readonly body: string
    readonly base: string
    readonly head?: string
  }["title"]
  readonly body: {
    readonly title: string
    readonly body: string
    readonly base: string
    readonly head?: string
  }["body"]
  readonly base: {
    readonly title: string
    readonly body: string
    readonly base: string
    readonly head?: string
  }["base"]
  readonly head?: {
    readonly title: string
    readonly body: string
    readonly base: string
    readonly head?: string
  }["head"]
}

export type PullRequestsCreateOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly host: "github" | "gitlab"
    readonly repository: string
    readonly number: number
    readonly url: string
  }
}

export type RelayRunsListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly document?: string | undefined
  }["location"]
  readonly document?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly document?: string | undefined
  }["document"]
}

export type RelayRunsListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly runID: string
    readonly documentID: string
    readonly version?: string | null
    readonly status: "running" | "parked" | "completed" | "failed"
    readonly position?: string | null
    readonly failing: ReadonlyArray<string>
    readonly reason?: string | null
    readonly label: string
    readonly agent: "langgraph"
    readonly startedAt: number | "Infinity" | "-Infinity" | "NaN"
    readonly endedAt?: number | "Infinity" | "-Infinity" | "NaN" | null
    readonly steps: ReadonlyArray<{
      readonly wp: string
      readonly status: "running" | "passed" | "failed" | "escalated"
      readonly attempts: number | "Infinity" | "-Infinity" | "NaN"
      readonly startedAt?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly endedAt?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly checks: ReadonlyArray<{
        readonly id: string
        readonly verdict: "pass" | "fail" | "advisory"
        readonly output: string
      }>
      readonly note?: string | null
    }>
  }>
}

export type RelayRunsGetInput = {
  readonly runID: { readonly runID: string }["runID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayRunsGetOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly runID: string
    readonly documentID: string
    readonly version?: string | null
    readonly status: "running" | "parked" | "completed" | "failed"
    readonly position?: string | null
    readonly failing: ReadonlyArray<string>
    readonly reason?: string | null
    readonly label: string
    readonly agent: "langgraph"
    readonly startedAt: number | "Infinity" | "-Infinity" | "NaN"
    readonly endedAt?: number | "Infinity" | "-Infinity" | "NaN" | null
    readonly steps: ReadonlyArray<{
      readonly wp: string
      readonly status: "running" | "passed" | "failed" | "escalated"
      readonly attempts: number | "Infinity" | "-Infinity" | "NaN"
      readonly startedAt?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly endedAt?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly checks: ReadonlyArray<{
        readonly id: string
        readonly verdict: "pass" | "fail" | "advisory"
        readonly output: string
      }>
      readonly note?: string | null
    }>
  }
}

export type RelayRunsAuditInput = {
  readonly runID: { readonly runID: string }["runID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type RelayRunsAuditOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly status: "pass" | "fail" | "pending"
    readonly code: string
    readonly rows: ReadonlyArray<{ readonly label: string; readonly value: string }>
  }
}

export type RelayRunsLedgerInput = {
  readonly runID: { readonly runID: string }["runID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: number | undefined
  }["location"]
  readonly after?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: number | undefined
  }["after"]
}

export type RelayRunsLedgerOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{ readonly [x: string]: JsonValue }>
}

export type InstallationUpgradeInput = { readonly target: { readonly target: string }["target"] }

export type InstallationUpgradeOutput = { readonly success: true; readonly version: string }

export type GuardrailRulesInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type GuardrailRulesOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly rules: ReadonlyArray<{
      readonly id: string
      readonly group: "tests" | "silenced" | "secrets" | "leftovers" | "dependencies" | "workflows" | "hygiene"
      readonly severity: "gate" | "warn"
      readonly kind: "added-lines" | "changed-paths" | "line-balance"
      readonly message: string
      readonly summary: string | null
      readonly positive: ReadonlyArray<string>
      readonly negative: ReadonlyArray<string>
      readonly paths: ReadonlyArray<string>
      readonly clearedBy: "fix" | "ignore" | "approval"
    }>
    readonly errors: ReadonlyArray<{
      readonly kind: "no-repository" | "base-not-found" | "no-rules" | "rules-invalid" | "other"
      readonly message: string
    }>
  }
}

export type GuardrailRunInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly base?: { readonly base?: string | null }["base"]
}

export type GuardrailRunOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly base: string | null
    readonly bootstrap: boolean
    readonly rules: number
    readonly files: number
    readonly findings: ReadonlyArray<{
      readonly rule: string
      readonly severity: "gate" | "warn"
      readonly path: string
      readonly line: number | null
      readonly message: string
      readonly excerpt: string | null
      readonly match: readonly [number, number] | null
    }>
    readonly errors: ReadonlyArray<{
      readonly kind: "no-repository" | "base-not-found" | "no-rules" | "rules-invalid" | "other"
      readonly message: string
    }>
    readonly approved: ReadonlyArray<string>
    readonly touchesGuards: boolean
  }
}

export type MeetingStartInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly sessionID: {
    readonly sessionID: string
    readonly title: string
    readonly retention?: ("kept" | "ephemeral") | undefined
    readonly consent: "announced" | "not-needed" | "unknown"
  }["sessionID"]
  readonly title: {
    readonly sessionID: string
    readonly title: string
    readonly retention?: ("kept" | "ephemeral") | undefined
    readonly consent: "announced" | "not-needed" | "unknown"
  }["title"]
  readonly retention?: {
    readonly sessionID: string
    readonly title: string
    readonly retention?: ("kept" | "ephemeral") | undefined
    readonly consent: "announced" | "not-needed" | "unknown"
  }["retention"]
  readonly consent: {
    readonly sessionID: string
    readonly title: string
    readonly retention?: ("kept" | "ephemeral") | undefined
    readonly consent: "announced" | "not-needed" | "unknown"
  }["consent"]
}

export type MeetingStartOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly sessionID: string
    readonly title: string
    readonly timeStarted: number | "Infinity" | "-Infinity" | "NaN"
    readonly timeEnded: number | "Infinity" | "-Infinity" | "NaN" | null
  }
}

export type MeetingAppendInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly meetingID: {
    readonly meetingID: string
    readonly segments: ReadonlyArray<{
      readonly id: string
      readonly track: "me" | "them"
      readonly text: string
      readonly startMs: number
      readonly endMs: number
    }>
  }["meetingID"]
  readonly segments: {
    readonly meetingID: string
    readonly segments: ReadonlyArray<{
      readonly id: string
      readonly track: "me" | "them"
      readonly text: string
      readonly startMs: number
      readonly endMs: number
    }>
  }["segments"]
}

export type MeetingAppendOutput = void

export type MeetingStopInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly meetingID: { readonly meetingID: string }["meetingID"]
}

export type MeetingStopOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly sessionID: string
    readonly title: string
    readonly timeStarted: number | "Infinity" | "-Infinity" | "NaN"
    readonly timeEnded: number | "Infinity" | "-Infinity" | "NaN" | null
  }
}

export type MeetingReadInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly meetingID: string
  }["location"]
  readonly meetingID: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly meetingID: string
  }["meetingID"]
}

export type MeetingReadOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly meeting: {
      readonly id: string
      readonly sessionID: string
      readonly title: string
      readonly timeStarted: number | "Infinity" | "-Infinity" | "NaN"
      readonly timeEnded: number | "Infinity" | "-Infinity" | "NaN" | null
    }
    readonly segments: ReadonlyArray<{
      readonly id: string
      readonly track: "me" | "them"
      readonly text: string
      readonly startMs: number | "Infinity" | "-Infinity" | "NaN"
      readonly endMs: number | "Infinity" | "-Infinity" | "NaN"
    }>
    readonly summary: {
      readonly id: string
      readonly title: string
      readonly startedAt: number | "Infinity" | "-Infinity" | "NaN"
      readonly endedAt?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly people: ReadonlyArray<{ readonly id: string; readonly name: string }>
      readonly retention: "kept" | "ephemeral"
      readonly consent: "announced" | "not-needed" | "unknown"
      readonly counts: {
        readonly decisions: number | "Infinity" | "-Infinity" | "NaN"
        readonly commitments: number | "Infinity" | "-Infinity" | "NaN"
        readonly openCommitments: number | "Infinity" | "-Infinity" | "NaN"
        readonly answers: number | "Infinity" | "-Infinity" | "NaN"
      }
    }
    readonly card: {
      readonly status: "pending" | "ready" | "failed"
      readonly error?: string | null
      readonly summary: string
      readonly decisions: ReadonlyArray<{
        readonly id: string
        readonly text: string
        readonly asserter:
          | { readonly id: string; readonly name: string }
          | "me"
          | { readonly unknown: number | "Infinity" | "-Infinity" | "NaN" }
        readonly quote: string
        readonly startMs?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly status: "claimed" | "confirmed" | "disputed"
        readonly sentToMaestro: boolean
      }>
      readonly commitments: ReadonlyArray<{
        readonly id: string
        readonly text: string
        readonly asserter:
          | { readonly id: string; readonly name: string }
          | "me"
          | { readonly unknown: number | "Infinity" | "-Infinity" | "NaN" }
        readonly quote: string
        readonly startMs?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly status: "claimed" | "confirmed" | "disputed"
        readonly sentToMaestro: boolean
        readonly owner: { readonly id: string; readonly name: string } | "me"
        readonly counterparty?: { readonly id: string; readonly name: string } | "me" | null
        readonly due?: string | null
        readonly state: "proposed" | "accepted" | "done" | "overdue" | "dropped"
      }>
      readonly questions: ReadonlyArray<{
        readonly id: string
        readonly text: string
        readonly asserter:
          | { readonly id: string; readonly name: string }
          | "me"
          | { readonly unknown: number | "Infinity" | "-Infinity" | "NaN" }
        readonly quote: string
        readonly startMs?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly status: "claimed" | "confirmed" | "disputed"
        readonly sentToMaestro: boolean
      }>
      readonly suggestions: ReadonlyArray<{
        readonly id: string
        readonly text: string
        readonly asserter:
          | { readonly id: string; readonly name: string }
          | "me"
          | { readonly unknown: number | "Infinity" | "-Infinity" | "NaN" }
        readonly quote: string
        readonly startMs?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly status: "claimed" | "confirmed" | "disputed"
        readonly sentToMaestro: boolean
        readonly for: "owner" | "maestro"
      }>
      readonly newPeople: ReadonlyArray<{
        readonly proposalID: string
        readonly name: string
        readonly mergeWith?: { readonly id: string; readonly name: string } | null
      }>
    }
  }
}

export type MeetingListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly query?: string | undefined
    readonly person?: string | undefined
    readonly limit?: number | undefined
    readonly before?: string | undefined
  }["location"]
  readonly query?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly query?: string | undefined
    readonly person?: string | undefined
    readonly limit?: number | undefined
    readonly before?: string | undefined
  }["query"]
  readonly person?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly query?: string | undefined
    readonly person?: string | undefined
    readonly limit?: number | undefined
    readonly before?: string | undefined
  }["person"]
  readonly limit?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly query?: string | undefined
    readonly person?: string | undefined
    readonly limit?: number | undefined
    readonly before?: string | undefined
  }["limit"]
  readonly before?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly query?: string | undefined
    readonly person?: string | undefined
    readonly limit?: number | undefined
    readonly before?: string | undefined
  }["before"]
}

export type MeetingListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly items: ReadonlyArray<{
      readonly id: string
      readonly title: string
      readonly startedAt: number | "Infinity" | "-Infinity" | "NaN"
      readonly endedAt?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly people: ReadonlyArray<{ readonly id: string; readonly name: string }>
      readonly retention: "kept" | "ephemeral"
      readonly consent: "announced" | "not-needed" | "unknown"
      readonly counts: {
        readonly decisions: number | "Infinity" | "-Infinity" | "NaN"
        readonly commitments: number | "Infinity" | "-Infinity" | "NaN"
        readonly openCommitments: number | "Infinity" | "-Infinity" | "NaN"
        readonly answers: number | "Infinity" | "-Infinity" | "NaN"
      }
    }>
    readonly next?: string | null
  }
}

export type MeetingRenameInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly meetingID: { readonly meetingID: string; readonly title: string }["meetingID"]
  readonly title: { readonly meetingID: string; readonly title: string }["title"]
}

export type MeetingRenameOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly title: string
    readonly startedAt: number | "Infinity" | "-Infinity" | "NaN"
    readonly endedAt?: number | "Infinity" | "-Infinity" | "NaN" | null
    readonly people: ReadonlyArray<{ readonly id: string; readonly name: string }>
    readonly retention: "kept" | "ephemeral"
    readonly consent: "announced" | "not-needed" | "unknown"
    readonly counts: {
      readonly decisions: number | "Infinity" | "-Infinity" | "NaN"
      readonly commitments: number | "Infinity" | "-Infinity" | "NaN"
      readonly openCommitments: number | "Infinity" | "-Infinity" | "NaN"
      readonly answers: number | "Infinity" | "-Infinity" | "NaN"
    }
  }
}

export type MeetingDeleteInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly meetingID: string
  }["location"]
  readonly meetingID: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly meetingID: string
  }["meetingID"]
}

export type MeetingDeleteOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly segments: number | "Infinity" | "-Infinity" | "NaN"
    readonly claims: number | "Infinity" | "-Infinity" | "NaN"
    readonly commitments: number | "Infinity" | "-Infinity" | "NaN"
    readonly people: number | "Infinity" | "-Infinity" | "NaN"
  }
}

export type MeetingConfirmInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly meetingID: {
    readonly meetingID: string
    readonly items?:
      | ReadonlyArray<{ readonly id: string; readonly verdict: "confirmed" | "disputed" | "dismissed" }>
      | undefined
    readonly people?:
      | ReadonlyArray<{ readonly proposalID: string; readonly verdict: "new" | "merge" | "dismissed" }>
      | undefined
  }["meetingID"]
  readonly items?: {
    readonly meetingID: string
    readonly items?:
      | ReadonlyArray<{ readonly id: string; readonly verdict: "confirmed" | "disputed" | "dismissed" }>
      | undefined
    readonly people?:
      | ReadonlyArray<{ readonly proposalID: string; readonly verdict: "new" | "merge" | "dismissed" }>
      | undefined
  }["items"]
  readonly people?: {
    readonly meetingID: string
    readonly items?:
      | ReadonlyArray<{ readonly id: string; readonly verdict: "confirmed" | "disputed" | "dismissed" }>
      | undefined
    readonly people?:
      | ReadonlyArray<{ readonly proposalID: string; readonly verdict: "new" | "merge" | "dismissed" }>
      | undefined
  }["people"]
}

export type MeetingConfirmOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly status: "pending" | "ready" | "failed"
    readonly error?: string | null
    readonly summary: string
    readonly decisions: ReadonlyArray<{
      readonly id: string
      readonly text: string
      readonly asserter:
        | { readonly id: string; readonly name: string }
        | "me"
        | { readonly unknown: number | "Infinity" | "-Infinity" | "NaN" }
      readonly quote: string
      readonly startMs?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly status: "claimed" | "confirmed" | "disputed"
      readonly sentToMaestro: boolean
    }>
    readonly commitments: ReadonlyArray<{
      readonly id: string
      readonly text: string
      readonly asserter:
        | { readonly id: string; readonly name: string }
        | "me"
        | { readonly unknown: number | "Infinity" | "-Infinity" | "NaN" }
      readonly quote: string
      readonly startMs?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly status: "claimed" | "confirmed" | "disputed"
      readonly sentToMaestro: boolean
      readonly owner: { readonly id: string; readonly name: string } | "me"
      readonly counterparty?: { readonly id: string; readonly name: string } | "me" | null
      readonly due?: string | null
      readonly state: "proposed" | "accepted" | "done" | "overdue" | "dropped"
    }>
    readonly questions: ReadonlyArray<{
      readonly id: string
      readonly text: string
      readonly asserter:
        | { readonly id: string; readonly name: string }
        | "me"
        | { readonly unknown: number | "Infinity" | "-Infinity" | "NaN" }
      readonly quote: string
      readonly startMs?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly status: "claimed" | "confirmed" | "disputed"
      readonly sentToMaestro: boolean
    }>
    readonly suggestions: ReadonlyArray<{
      readonly id: string
      readonly text: string
      readonly asserter:
        | { readonly id: string; readonly name: string }
        | "me"
        | { readonly unknown: number | "Infinity" | "-Infinity" | "NaN" }
      readonly quote: string
      readonly startMs?: number | "Infinity" | "-Infinity" | "NaN" | null
      readonly status: "claimed" | "confirmed" | "disputed"
      readonly sentToMaestro: boolean
      readonly for: "owner" | "maestro"
    }>
    readonly newPeople: ReadonlyArray<{
      readonly proposalID: string
      readonly name: string
      readonly mergeWith?: { readonly id: string; readonly name: string } | null
    }>
  }
}

export type MeetingCommitmentInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string; readonly state: "accepted" | "done" | "dropped" }["id"]
  readonly state: { readonly id: string; readonly state: "accepted" | "done" | "dropped" }["state"]
}

export type MeetingCommitmentOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly text: string
    readonly asserter:
      | { readonly id: string; readonly name: string }
      | "me"
      | { readonly unknown: number | "Infinity" | "-Infinity" | "NaN" }
    readonly quote: string
    readonly startMs?: number | "Infinity" | "-Infinity" | "NaN" | null
    readonly status: "claimed" | "confirmed" | "disputed"
    readonly sentToMaestro: boolean
    readonly owner: { readonly id: string; readonly name: string } | "me"
    readonly counterparty?: { readonly id: string; readonly name: string } | "me" | null
    readonly due?: string | null
    readonly state: "proposed" | "accepted" | "done" | "overdue" | "dropped"
  }
}

export type MeetingHandoffInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly meetingID: { readonly meetingID: string; readonly itemIDs: ReadonlyArray<string> }["meetingID"]
  readonly itemIDs: { readonly meetingID: string; readonly itemIDs: ReadonlyArray<string> }["itemIDs"]
}

export type MeetingHandoffOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly sent: ReadonlyArray<string> }
}

export type OperatorInspectInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type OperatorInspectOutput = {
  readonly requestID: string
  readonly principal: string
  readonly origin: "configured-auth" | "desktop" | "cli" | "sdk"
  readonly scopeHash: string
}

export type ConnectionsConnectInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
  readonly provider: {
    readonly provider:
      | "slack"
      | "discord"
      | "cloudflare"
      | "supabase"
      | "neon"
      | "linear"
      | "stripe"
      | "openai"
      | "runway"
      | "globalping"
    readonly key: string
    readonly label?: string
  }["provider"]
  readonly key: {
    readonly provider:
      | "slack"
      | "discord"
      | "cloudflare"
      | "supabase"
      | "neon"
      | "linear"
      | "stripe"
      | "openai"
      | "runway"
      | "globalping"
    readonly key: string
    readonly label?: string
  }["key"]
  readonly label?: {
    readonly provider:
      | "slack"
      | "discord"
      | "cloudflare"
      | "supabase"
      | "neon"
      | "linear"
      | "stripe"
      | "openai"
      | "runway"
      | "globalping"
    readonly key: string
    readonly label?: string
  }["label"]
}

export type ConnectionsConnectOutput = {
  readonly requestID: string
  readonly reused: boolean
  readonly data: JsonValue
}

export type ConnectionsGetTargetInput = {
  readonly targetID: { readonly targetID: string }["targetID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ConnectionsGetTargetOutput = {
  readonly target: {
    readonly id: string
    readonly connectionID: string
    readonly generation: number
    readonly environment: string
  }
}

export type ConnectionsBindingsInput = {
  readonly targetID: { readonly targetID: string }["targetID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["location"]
  readonly after?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["after"]
  readonly limit?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["limit"]
}

export type ConnectionsBindingsOutput = {
  readonly items: ReadonlyArray<{ readonly sessionID: string; readonly actions: ReadonlyArray<string> }>
  readonly after?: string
  readonly coverage: "current-actor"
}

export type ConnectionsListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["location"]
  readonly after?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["after"]
  readonly limit?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["limit"]
}

export type ConnectionsListOutput = {
  readonly items: ReadonlyArray<{
    readonly connection: { readonly id: string; readonly provider: string; readonly generation: number }
    readonly label?: string
    readonly state: "active" | "disconnected" | "revoked"
    readonly credential: "present" | "missing"
  }>
  readonly after?: string
  readonly coverage: "live"
}

export type ConnectionsGetInput = {
  readonly connectionID: { readonly connectionID: string }["connectionID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ConnectionsGetOutput = {
  readonly connection: { readonly id: string; readonly provider: string; readonly generation: number }
  readonly label?: string
  readonly state: "active" | "disconnected" | "revoked"
  readonly credential: "present" | "missing"
}

export type ConnectionsTargetsInput = {
  readonly connectionID: { readonly connectionID: string }["connectionID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["location"]
  readonly after?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["after"]
  readonly limit?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["limit"]
}

export type ConnectionsTargetsOutput = {
  readonly items: ReadonlyArray<{
    readonly target: {
      readonly id: string
      readonly connectionID: string
      readonly generation: number
      readonly environment: string
    }
  }>
  readonly after?: string
  readonly coverage: "live"
}

export type ConnectionsDisconnectInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
  readonly connection: {
    readonly connection: { readonly id: string; readonly provider: string; readonly generation: number }
  }["connection"]
}

export type ConnectionsDisconnectOutput = {
  readonly requestID: string
  readonly reused: boolean
  readonly data: JsonValue
}

export type ConnectionsCreateTargetInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
  readonly connection: {
    readonly connection: { readonly id: string; readonly provider: string; readonly generation: number }
    readonly input: { readonly environment: string; readonly resource: JsonValue }
  }["connection"]
  readonly input: {
    readonly connection: { readonly id: string; readonly provider: string; readonly generation: number }
    readonly input: { readonly environment: string; readonly resource: JsonValue }
  }["input"]
}

export type ConnectionsCreateTargetOutput = {
  readonly requestID: string
  readonly reused: boolean
  readonly data: JsonValue
}

export type ConnectionsRetargetTargetInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
  readonly target: {
    readonly target: {
      readonly id: string
      readonly connectionID: string
      readonly generation: number
      readonly environment: string
    }
    readonly input: { readonly environment: string; readonly resource: JsonValue }
  }["target"]
  readonly input: {
    readonly target: {
      readonly id: string
      readonly connectionID: string
      readonly generation: number
      readonly environment: string
    }
    readonly input: { readonly environment: string; readonly resource: JsonValue }
  }["input"]
}

export type ConnectionsRetargetTargetOutput = {
  readonly requestID: string
  readonly reused: boolean
  readonly data: JsonValue
}

export type ConnectionsRemoveTargetInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
  readonly target: {
    readonly target: {
      readonly id: string
      readonly connectionID: string
      readonly generation: number
      readonly environment: string
    }
  }["target"]
}

export type ConnectionsRemoveTargetOutput = {
  readonly requestID: string
  readonly reused: boolean
  readonly data: JsonValue
}

export type ConnectionsBindInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
  readonly target: {
    readonly target: {
      readonly id: string
      readonly connectionID: string
      readonly generation: number
      readonly environment: string
    }
    readonly input: { readonly sessionID: string; readonly actions: ReadonlyArray<string> }
  }["target"]
  readonly input: {
    readonly target: {
      readonly id: string
      readonly connectionID: string
      readonly generation: number
      readonly environment: string
    }
    readonly input: { readonly sessionID: string; readonly actions: ReadonlyArray<string> }
  }["input"]
}

export type ConnectionsBindOutput = { readonly requestID: string; readonly reused: boolean; readonly data: JsonValue }

export type ConnectionsUnbindInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
  readonly target: {
    readonly target: {
      readonly id: string
      readonly connectionID: string
      readonly generation: number
      readonly environment: string
    }
    readonly sessionID: string
  }["target"]
  readonly sessionID: {
    readonly target: {
      readonly id: string
      readonly connectionID: string
      readonly generation: number
      readonly environment: string
    }
    readonly sessionID: string
  }["sessionID"]
}

export type ConnectionsUnbindOutput = { readonly requestID: string; readonly reused: boolean; readonly data: JsonValue }

export type ArtifactsListInput = {
  readonly sessionID: { readonly sessionID: string }["sessionID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["location"]
  readonly after?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["after"]
  readonly limit?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly after?: string
    readonly limit?: number
  }["limit"]
}

export type ArtifactsListOutput = {
  readonly items: ReadonlyArray<{
    readonly artifact: { readonly id: string; readonly revision: number }
    readonly mime: string
    readonly kind: string
    readonly hash: string
    readonly bytes: number
    readonly verification: "acknowledged" | "observed" | "verified"
    readonly timeCreated: number
    readonly pinned: boolean
  }>
  readonly after?: string
  readonly coverage: "live"
}

export type ArtifactsGetInput = {
  readonly sessionID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["sessionID"]
  readonly artifactID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["artifactID"]
  readonly revision: { readonly sessionID: string; readonly artifactID: string; readonly revision: string }["revision"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ArtifactsGetOutput = {
  readonly artifact: { readonly id: string; readonly revision: number }
  readonly mime: string
  readonly kind: string
  readonly hash: string
  readonly bytes: number
  readonly verification: "acknowledged" | "observed" | "verified"
  readonly timeCreated: number
  readonly pinned: boolean
}

export type ArtifactsContentTicketInput = {
  readonly sessionID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["sessionID"]
  readonly artifactID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["artifactID"]
  readonly revision: { readonly sessionID: string; readonly artifactID: string; readonly revision: string }["revision"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ArtifactsContentTicketOutput = { readonly url: string; readonly expiresAt: number }

export type ArtifactsShareInput = {
  readonly sessionID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["sessionID"]
  readonly artifactID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["artifactID"]
  readonly revision: { readonly sessionID: string; readonly artifactID: string; readonly revision: string }["revision"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
  readonly targetSessionID: { readonly targetSessionID: string }["targetSessionID"]
}

export type ArtifactsShareOutput = { readonly requestID: string; readonly reused: boolean; readonly data: JsonValue }

export type ArtifactsPinInput = {
  readonly sessionID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["sessionID"]
  readonly artifactID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["artifactID"]
  readonly revision: { readonly sessionID: string; readonly artifactID: string; readonly revision: string }["revision"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
  readonly pinned: { readonly pinned: boolean }["pinned"]
}

export type ArtifactsPinOutput = { readonly requestID: string; readonly reused: boolean; readonly data: JsonValue }

export type ArtifactsRemoveReferenceInput = {
  readonly sessionID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["sessionID"]
  readonly artifactID: {
    readonly sessionID: string
    readonly artifactID: string
    readonly revision: string
  }["artifactID"]
  readonly revision: { readonly sessionID: string; readonly artifactID: string; readonly revision: string }["revision"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
}

export type ArtifactsRemoveReferenceOutput = {
  readonly requestID: string
  readonly reused: boolean
  readonly data: JsonValue
}

export type CapabilitySchedulesListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type CapabilitySchedulesListOutput = {
  readonly items: ReadonlyArray<{
    readonly schedule: {
      readonly id: string
      readonly revision: number
      readonly name: string
      readonly prompt: string
      readonly cadence:
        | { readonly kind: "once"; readonly at: number }
        | { readonly kind: "interval"; readonly minutes: number }
        | { readonly kind: "daily"; readonly time: string }
        | { readonly kind: "weekly"; readonly day: number; readonly time: string }
        | { readonly kind: "cron"; readonly expression: string }
      readonly timezone: string
      readonly catchUp: "latest" | "skip"
      readonly repeat?: number | null
      readonly enabled: boolean
      readonly disabledReason?: "exhausted" | "owner-missing" | null
      readonly next?: number | null
      readonly runs: number
      readonly skipped: number
      readonly last?:
        | (
            | { readonly outcome: "started"; readonly time: number; readonly slot?: number; readonly sessionID: string }
            | { readonly outcome: "failed"; readonly time: number; readonly slot?: number; readonly error: string }
          )
        | null
    }
    readonly sessionID: string
    readonly agentID: string
  }>
  readonly coverage: "live"
}

export type CapabilitySchedulesPauseInput = {
  readonly scheduleID: { readonly scheduleID: string }["scheduleID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
}

export type CapabilitySchedulesPauseOutput = {
  readonly id: string
  readonly revision: number
  readonly name: string
  readonly prompt: string
  readonly cadence:
    | { readonly kind: "once"; readonly at: number }
    | { readonly kind: "interval"; readonly minutes: number }
    | { readonly kind: "daily"; readonly time: string }
    | { readonly kind: "weekly"; readonly day: number; readonly time: string }
    | { readonly kind: "cron"; readonly expression: string }
  readonly timezone: string
  readonly catchUp: "latest" | "skip"
  readonly repeat?: number | null
  readonly enabled: boolean
  readonly disabledReason?: "exhausted" | "owner-missing" | null
  readonly next?: number | null
  readonly runs: number
  readonly skipped: number
  readonly last?:
    | (
        | { readonly outcome: "started"; readonly time: number; readonly slot?: number; readonly sessionID: string }
        | { readonly outcome: "failed"; readonly time: number; readonly slot?: number; readonly error: string }
      )
    | null
}

export type CapabilitySchedulesResumeInput = {
  readonly scheduleID: { readonly scheduleID: string }["scheduleID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
}

export type CapabilitySchedulesResumeOutput = {
  readonly id: string
  readonly revision: number
  readonly name: string
  readonly prompt: string
  readonly cadence:
    | { readonly kind: "once"; readonly at: number }
    | { readonly kind: "interval"; readonly minutes: number }
    | { readonly kind: "daily"; readonly time: string }
    | { readonly kind: "weekly"; readonly day: number; readonly time: string }
    | { readonly kind: "cron"; readonly expression: string }
  readonly timezone: string
  readonly catchUp: "latest" | "skip"
  readonly repeat?: number | null
  readonly enabled: boolean
  readonly disabledReason?: "exhausted" | "owner-missing" | null
  readonly next?: number | null
  readonly runs: number
  readonly skipped: number
  readonly last?:
    | (
        | { readonly outcome: "started"; readonly time: number; readonly slot?: number; readonly sessionID: string }
        | { readonly outcome: "failed"; readonly time: number; readonly slot?: number; readonly error: string }
      )
    | null
}

export type CapabilitySchedulesRunInput = {
  readonly scheduleID: { readonly scheduleID: string }["scheduleID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
}

export type CapabilitySchedulesRunOutput = { readonly id: string; readonly sessionID: string; readonly reused: boolean }

export type CapabilitySchedulesRemoveInput = {
  readonly scheduleID: { readonly scheduleID: string }["scheduleID"]
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly "idempotency-key": { readonly "idempotency-key": string }["idempotency-key"]
}

export type CapabilitySchedulesRemoveOutput = { readonly id: string; readonly removed: true }

export type ServerInboxCalendarConfigurationInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerInboxCalendarConfigurationOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly generation: string; readonly selected: ReadonlyArray<string> }
}

export type ServerInboxCalendarConfigureInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly generation: { readonly generation: string; readonly selected: ReadonlyArray<string> }["generation"]
  readonly selected: { readonly generation: string; readonly selected: ReadonlyArray<string> }["selected"]
}

export type ServerInboxCalendarConfigureOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly generation: string; readonly selected: ReadonlyArray<string> }
}

export type ServerInboxCalendarDiscoverInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly generation: { readonly generation: string }["generation"]
}

export type ServerInboxCalendarDiscoverOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{ readonly id: string; readonly name: string }>
}

export type ServerInboxFeedsInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerInboxFeedsOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly source: "rss" | "youtube"
    readonly url: string
    readonly name: string
    readonly initialized: boolean
    readonly state: "idle" | "synced" | "failed" | "rate_limited"
    readonly checkedAt?: number
    readonly retryAt?: number
  }>
}

export type ServerInboxAddFeedInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly source: { readonly source: "rss" | "youtube"; readonly url: string; readonly name?: string }["source"]
  readonly url: { readonly source: "rss" | "youtube"; readonly url: string; readonly name?: string }["url"]
  readonly name?: { readonly source: "rss" | "youtube"; readonly url: string; readonly name?: string }["name"]
}

export type ServerInboxAddFeedOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly source: "rss" | "youtube"
    readonly url: string
    readonly name: string
    readonly initialized: boolean
    readonly state: "idle" | "synced" | "failed" | "rate_limited"
    readonly checkedAt?: number
    readonly retryAt?: number
  }
}

export type ServerInboxSyncFeedInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string }["id"]
}

export type ServerInboxSyncFeedOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly source: "rss" | "youtube"
    readonly url: string
    readonly name: string
    readonly initialized: boolean
    readonly state: "idle" | "synced" | "failed" | "rate_limited"
    readonly checkedAt?: number
    readonly retryAt?: number
  }
}

export type ServerInboxRemoveFeedInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string }["id"]
}

export type ServerInboxRemoveFeedOutput = void

export type ServerInboxNotificationConfigurationInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly source: "trello" | "sentry" | "pagerduty"
  }["location"]
  readonly source: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly source: "trello" | "sentry" | "pagerduty"
  }["source"]
}

export type ServerInboxNotificationConfigurationOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly source: "trello" | "sentry" | "pagerduty"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly organization?: string
    readonly environment?: string
    readonly relevance?: "review" | "assigned"
  }
}

export type ServerInboxNotificationConfigureInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly source: {
    readonly source: "trello" | "sentry" | "pagerduty"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly organization?: string
    readonly environment?: string
    readonly relevance?: "review" | "assigned"
  }["source"]
  readonly generation: {
    readonly source: "trello" | "sentry" | "pagerduty"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly organization?: string
    readonly environment?: string
    readonly relevance?: "review" | "assigned"
  }["generation"]
  readonly selected: {
    readonly source: "trello" | "sentry" | "pagerduty"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly organization?: string
    readonly environment?: string
    readonly relevance?: "review" | "assigned"
  }["selected"]
  readonly organization?: {
    readonly source: "trello" | "sentry" | "pagerduty"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly organization?: string
    readonly environment?: string
    readonly relevance?: "review" | "assigned"
  }["organization"]
  readonly environment?: {
    readonly source: "trello" | "sentry" | "pagerduty"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly organization?: string
    readonly environment?: string
    readonly relevance?: "review" | "assigned"
  }["environment"]
  readonly relevance?: {
    readonly source: "trello" | "sentry" | "pagerduty"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly organization?: string
    readonly environment?: string
    readonly relevance?: "review" | "assigned"
  }["relevance"]
}

export type ServerInboxNotificationConfigureOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly source: "trello" | "sentry" | "pagerduty"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly organization?: string
    readonly environment?: string
    readonly relevance?: "review" | "assigned"
  }
}

export type ServerInboxGitlabConfigurationInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerInboxGitlabConfigurationOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly generation: string; readonly projects: ReadonlyArray<string> }
}

export type ServerInboxGitlabConfigureInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly generation: { readonly generation: string; readonly projects: ReadonlyArray<string> }["generation"]
  readonly projects: { readonly generation: string; readonly projects: ReadonlyArray<string> }["projects"]
}

export type ServerInboxGitlabConfigureOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly generation: string; readonly projects: ReadonlyArray<string> }
}

export type ServerInboxCommunicationConfigurationInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly source: "mail" | "teams" | "discord"
  }["location"]
  readonly source: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly source: "mail" | "teams" | "discord"
  }["source"]
}

export type ServerInboxCommunicationConfigurationOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly source: "mail" | "teams" | "discord"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly unreadOnly: boolean
  }
}

export type ServerInboxCommunicationConfigureInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly source: {
    readonly source: "mail" | "teams" | "discord"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly unreadOnly: boolean
  }["source"]
  readonly generation: {
    readonly source: "mail" | "teams" | "discord"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly unreadOnly: boolean
  }["generation"]
  readonly selected: {
    readonly source: "mail" | "teams" | "discord"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly unreadOnly: boolean
  }["selected"]
  readonly unreadOnly: {
    readonly source: "mail" | "teams" | "discord"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly unreadOnly: boolean
  }["unreadOnly"]
}

export type ServerInboxCommunicationConfigureOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly source: "mail" | "teams" | "discord"
    readonly generation: string
    readonly selected: ReadonlyArray<string>
    readonly unreadOnly: boolean
  }
}

export type ServerInboxCommunicationDiscoverInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly source: { readonly source: "mail" | "teams" | "discord"; readonly generation: string }["source"]
  readonly generation: { readonly source: "mail" | "teams" | "discord"; readonly generation: string }["generation"]
}

export type ServerInboxCommunicationDiscoverOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly generation: string
    readonly choices: ReadonlyArray<{ readonly id: string; readonly name: string }>
  }
}

export type ServerInboxListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerInboxListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
    readonly personId?: string
    readonly commitmentId?: string
    readonly waiting: boolean
  }>
}

export type ServerInboxUpsertInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly revision?: {
    readonly revision?: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
  }["revision"]
  readonly source: {
    readonly revision?: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
  }["source"]
  readonly externalId: {
    readonly revision?: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
  }["externalId"]
  readonly actor: {
    readonly revision?: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
  }["actor"]
  readonly snippet: {
    readonly revision?: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
  }["snippet"]
  readonly threadId: {
    readonly revision?: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
  }["threadId"]
  readonly reply: {
    readonly revision?: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
  }["reply"]
  readonly deepLink?: {
    readonly revision?: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
  }["deepLink"]
}

export type ServerInboxUpsertOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
    readonly personId?: string
    readonly commitmentId?: string
    readonly waiting: boolean
  }
}

export type ServerInboxArchiveInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string }["id"]
}

export type ServerInboxArchiveOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
    readonly personId?: string
    readonly commitmentId?: string
    readonly waiting: boolean
  }
}

export type ServerInboxReadInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string }["id"]
}

export type ServerInboxReadOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
    readonly personId?: string
    readonly commitmentId?: string
    readonly waiting: boolean
  }
}

export type ServerInboxRemindInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string }["id"]
}

export type ServerInboxRemindOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
    readonly personId?: string
    readonly commitmentId?: string
    readonly waiting: boolean
  }
}

export type ServerInboxDraftInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string; readonly text: string }["id"]
  readonly text: { readonly id: string; readonly text: string }["text"]
}

export type ServerInboxDraftOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly source:
      | "calendar"
      | "slack"
      | "discord"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "board"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
      | "rss"
      | "youtube"
    readonly externalId: string
    readonly actor: string
    readonly snippet: string
    readonly threadId: string
    readonly reply: boolean
    readonly deepLink?: string
    readonly personId?: string
    readonly commitmentId?: string
    readonly waiting: boolean
  }
}

export type ServerInboxOriginDraftInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string; readonly text: string }["id"]
  readonly text: { readonly id: string; readonly text: string }["text"]
}

export type ServerInboxOriginDraftOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly drafted: true }
}

export type ServerInboxSendInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string; readonly text: string; readonly click: true }["id"]
  readonly text: { readonly id: string; readonly text: string; readonly click: true }["text"]
  readonly click: { readonly id: string; readonly text: string; readonly click: true }["click"]
}

export type ServerInboxSendOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly sent: true }
}

export type ServerInboxHandoffInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly ids: { readonly ids: ReadonlyArray<string> }["ids"]
}

export type ServerInboxHandoffOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly ids: ReadonlyArray<string> }
}

export type ServerInboxAccountsInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerInboxAccountsOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly source:
      | "calendar"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly connected: boolean
    readonly generation?: string
    readonly state?: "idle" | "synced" | "failed" | "rate_limited"
    readonly checkedAt?: number
    readonly retryAt?: number
  }>
}

export type ServerInboxDisconnectAccountInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly source: {
    readonly source:
      | "calendar"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly generation: string
  }["source"]
  readonly generation: {
    readonly source:
      | "calendar"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly generation: string
  }["generation"]
}

export type ServerInboxDisconnectAccountOutput = void

export type ServerInboxSyncWorkInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly source: {
    readonly source:
      | "calendar"
      | "github"
      | "linear"
      | "mail"
      | "teams"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly generation: string
  }["source"]
  readonly generation: {
    readonly source:
      | "calendar"
      | "github"
      | "linear"
      | "mail"
      | "teams"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly generation: string
  }["generation"]
}

export type ServerInboxSyncWorkOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly source:
      | "calendar"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly connected: boolean
    readonly generation?: string
    readonly state?: "idle" | "synced" | "failed" | "rate_limited"
    readonly checkedAt?: number
    readonly retryAt?: number
  }
}

export type ServerInboxGithubPreferencesInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerInboxGithubPreferencesOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly repositories: ReadonlyArray<string>
    readonly reviews: boolean
    readonly mentions: boolean
    readonly assignments: boolean
    readonly ownCi: boolean
    readonly generation: string
  }
}

export type ServerInboxGithubConfigureInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly repositories: {
    readonly repositories: ReadonlyArray<string>
    readonly reviews: boolean
    readonly mentions: boolean
    readonly assignments: boolean
    readonly ownCi: boolean
    readonly generation: string
  }["repositories"]
  readonly reviews: {
    readonly repositories: ReadonlyArray<string>
    readonly reviews: boolean
    readonly mentions: boolean
    readonly assignments: boolean
    readonly ownCi: boolean
    readonly generation: string
  }["reviews"]
  readonly mentions: {
    readonly repositories: ReadonlyArray<string>
    readonly reviews: boolean
    readonly mentions: boolean
    readonly assignments: boolean
    readonly ownCi: boolean
    readonly generation: string
  }["mentions"]
  readonly assignments: {
    readonly repositories: ReadonlyArray<string>
    readonly reviews: boolean
    readonly mentions: boolean
    readonly assignments: boolean
    readonly ownCi: boolean
    readonly generation: string
  }["assignments"]
  readonly ownCi: {
    readonly repositories: ReadonlyArray<string>
    readonly reviews: boolean
    readonly mentions: boolean
    readonly assignments: boolean
    readonly ownCi: boolean
    readonly generation: string
  }["ownCi"]
  readonly generation: {
    readonly repositories: ReadonlyArray<string>
    readonly reviews: boolean
    readonly mentions: boolean
    readonly assignments: boolean
    readonly ownCi: boolean
    readonly generation: string
  }["generation"]
}

export type ServerInboxGithubConfigureOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly repositories: ReadonlyArray<string>
    readonly reviews: boolean
    readonly mentions: boolean
    readonly assignments: boolean
    readonly ownCi: boolean
    readonly generation: string
  }
}

export type ServerInboxConnectInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly source: {
    readonly source:
      | "calendar"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly token: string
    readonly email?: string
    readonly site?: string
    readonly account?: "gmail" | "outlook"
  }["source"]
  readonly token: {
    readonly source:
      | "calendar"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly token: string
    readonly email?: string
    readonly site?: string
    readonly account?: "gmail" | "outlook"
  }["token"]
  readonly email?: {
    readonly source:
      | "calendar"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly token: string
    readonly email?: string
    readonly site?: string
    readonly account?: "gmail" | "outlook"
  }["email"]
  readonly site?: {
    readonly source:
      | "calendar"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly token: string
    readonly email?: string
    readonly site?: string
    readonly account?: "gmail" | "outlook"
  }["site"]
  readonly account?: {
    readonly source:
      | "calendar"
      | "mail"
      | "teams"
      | "linear"
      | "jira"
      | "github"
      | "discord"
      | "gitlab"
      | "trello"
      | "sentry"
      | "pagerduty"
    readonly token: string
    readonly email?: string
    readonly site?: string
    readonly account?: "gmail" | "outlook"
  }["account"]
}

export type ServerInboxConnectOutput = void

export type ServerInboxSlackStartInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerInboxSlackStartOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly id: string; readonly url: string; readonly expiresAt: number }
}

export type ServerInboxSlackStatusInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly id?: string
  }["location"]
  readonly id?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
    readonly id?: string
  }["id"]
}

export type ServerInboxSlackStatusOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly connected: boolean
    readonly team?: string
    readonly user?: string
    readonly state: "idle" | "pending" | "connected" | "failed" | "cancelled" | "expired"
  }
}

export type ServerInboxSlackCancelInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly id: { readonly id: string }["id"]
}

export type ServerInboxSlackCancelOutput = void

export type ServerInboxSlackDisconnectInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerInboxSlackDisconnectOutput = void

export type ServerInboxSlackScopeInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ServerInboxSlackScopeOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly generation: string
    readonly conversations: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly kind: "channel" | "private" | "direct" | "group"
    }>
    readonly selected: ReadonlyArray<string>
    readonly cursor?: string
    readonly state: "idle" | "pending" | "synced" | "failed" | "limited" | "rate_limited"
    readonly retryAt?: number
    readonly syncedAt?: number
  }
}

export type ServerInboxSlackDiscoverInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly generation: { readonly generation: string; readonly cursor?: string }["generation"]
  readonly cursor?: { readonly generation: string; readonly cursor?: string }["cursor"]
}

export type ServerInboxSlackDiscoverOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly generation: string
    readonly conversations: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly kind: "channel" | "private" | "direct" | "group"
    }>
    readonly selected: ReadonlyArray<string>
    readonly cursor?: string
    readonly state: "idle" | "pending" | "synced" | "failed" | "limited" | "rate_limited"
    readonly retryAt?: number
    readonly syncedAt?: number
  }
}

export type ServerInboxSlackSelectInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly generation: { readonly generation: string; readonly selected: ReadonlyArray<string> }["generation"]
  readonly selected: { readonly generation: string; readonly selected: ReadonlyArray<string> }["selected"]
}

export type ServerInboxSlackSelectOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly generation: string
    readonly conversations: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly kind: "channel" | "private" | "direct" | "group"
    }>
    readonly selected: ReadonlyArray<string>
    readonly cursor?: string
    readonly state: "idle" | "pending" | "synced" | "failed" | "limited" | "rate_limited"
    readonly retryAt?: number
    readonly syncedAt?: number
  }
}

export type ServerInboxSlackSyncInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly generation: { readonly generation: string }["generation"]
}

export type ServerInboxSlackSyncOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly generation: string
    readonly conversations: ReadonlyArray<{
      readonly id: string
      readonly name: string
      readonly kind: "channel" | "private" | "direct" | "group"
    }>
    readonly selected: ReadonlyArray<string>
    readonly cursor?: string
    readonly state: "idle" | "pending" | "synced" | "failed" | "limited" | "rate_limited"
    readonly retryAt?: number
    readonly syncedAt?: number
  }
}

export type ServerInboxDoorInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly number?: { readonly number?: string; readonly from: "meeting" | "contact" | "commitment" | "none" }["number"]
  readonly from: { readonly number?: string; readonly from: "meeting" | "contact" | "commitment" | "none" }["from"]
}

export type ServerInboxDoorOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: { readonly href: string } | { readonly openApp: true }
}

export {
  type UnauthorizedError,
  isUnauthorizedError,
  type InvalidRequestError,
  isInvalidRequestError,
  type UnknownError,
  isUnknownError,
  type ConflictError,
  isConflictError,
  type InvalidCursorError,
  isInvalidCursorError,
  type SessionNotFoundError,
  isSessionNotFoundError,
  type ServiceUnavailableError,
  isServiceUnavailableError,
  type MessageNotFoundError,
  isMessageNotFoundError,
  type ResearchArtifactNotFoundError,
  isResearchArtifactNotFoundError,
  type ModelExecutionContextNotFoundError,
  isModelExecutionContextNotFoundError,
  type ProviderNotFoundError,
  isProviderNotFoundError,
  type PermissionNotFoundError,
  isPermissionNotFoundError,
  type McpServerNotFoundError,
  isMcpServerNotFoundError,
  type PtyNotFoundError,
  isPtyNotFoundError,
  type QuestionNotFoundError,
  isQuestionNotFoundError,
  type ProjectCopyError,
  isProjectCopyError,
  type BoardNotFoundError,
  isBoardNotFoundError,
  type BoardRefusedError,
  isBoardRefusedError,
  type RelayInvalidError,
  isRelayInvalidError,
  type RelayNotFoundError,
  isRelayNotFoundError,
  type RelayConflictError,
  isRelayConflictError,
  type RelayUnavailableError,
  isRelayUnavailableError,
  type RelayForbiddenError,
  isRelayForbiddenError,
  type PullRequestError,
  isPullRequestError,
  type ScheduleNotFoundError,
  isScheduleNotFoundError,
  type ScheduleRunError,
  isScheduleRunError,
  type ActionsError,
  isActionsError,
  type GuardrailError,
  isGuardrailError,
  type MeetingError,
  isMeetingError,
  type ForbiddenError,
  isForbiddenError,
  type InboxError,
  isInboxError,
} from "./errors"

export { type ResearchArtifactInput, type ResearchArtifactOutput } from "./research-types"

export {
  type ModelsListInput,
  type ModelsListOutput,
  type ModelsDefaultInput,
  type ModelsDefaultOutput,
  type ModelsExecutionInput,
  type ModelsExecutionOutput,
} from "./models-types"

export {
  type AtlasSnapshotInput,
  type AtlasSnapshotOutput,
  type AtlasReasoningInput,
  type AtlasReasoningOutput,
  type AtlasOwnInput,
  type AtlasOwnOutput,
  type AtlasHealthInput,
  type AtlasHealthOutput,
  type AtlasPromoteInput,
  type AtlasPromoteOutput,
  type AtlasDraftInput,
  type AtlasDraftOutput,
  type AtlasEmitInput,
  type AtlasEmitOutput,
  type AtlasLinkInput,
  type AtlasLinkOutput,
  type AtlasVerifyInput,
  type AtlasVerifyOutput,
  type AtlasReviewInput,
  type AtlasReviewOutput,
  type AtlasHoldInput,
  type AtlasHoldOutput,
  type AtlasReleaseInput,
  type AtlasReleaseOutput,
  type AtlasProposeInput,
  type AtlasProposeOutput,
  type AtlasDecideInput,
  type AtlasDecideOutput,
  type AtlasAnswerInput,
  type AtlasAnswerOutput,
  type AtlasMemoryDecideInput,
  type AtlasMemoryDecideOutput,
  type AtlasTerritoryInput,
  type AtlasTerritoryOutput,
  type AtlasDelegateInput,
  type AtlasDelegateOutput,
  type AtlasInstallInput,
  type AtlasInstallOutput,
  type AtlasIndexInput,
  type AtlasIndexOutput,
  type AtlasMineInput,
  type AtlasMineOutput,
  type AtlasGenesisKnowledgeInput,
  type AtlasGenesisKnowledgeOutput,
  type AtlasWorkspaceListInput,
  type AtlasWorkspaceListOutput,
  type AtlasWorkspaceReadInput,
  type AtlasWorkspaceReadOutput,
  type AtlasWorkspaceSaveInput,
  type AtlasWorkspaceSaveOutput,
  type AtlasWorkspaceLabelInput,
  type AtlasWorkspaceLabelOutput,
  type AtlasWorkspaceQueryPlanInput,
  type AtlasWorkspaceQueryPlanOutput,
  type AtlasWorkspaceQueryInput,
  type AtlasWorkspaceQueryOutput,
  type AtlasWorkspacePrepareInput,
  type AtlasWorkspacePrepareOutput,
  type AtlasWorkspaceExecuteInput,
  type AtlasWorkspaceExecuteOutput,
  type AtlasWorkspaceOperationInput,
  type AtlasWorkspaceOperationOutput,
  type AtlasWorkspaceActivityInput,
  type AtlasWorkspaceActivityOutput,
  type AtlasWorkspaceImpactInput,
  type AtlasWorkspaceImpactOutput,
} from "./atlas-types"

export {
  type SchedulesListInput,
  type SchedulesListOutput,
  type SchedulesCreateInput,
  type SchedulesCreateOutput,
  type SchedulesUpdateInput,
  type SchedulesUpdateOutput,
  type SchedulesRemoveInput,
  type SchedulesRemoveOutput,
  type SchedulesRunInput,
  type SchedulesRunOutput,
} from "./schedules-types"

export {
  type ActionsBindingsListInput,
  type ActionsBindingsListOutput,
  type ActionsBindingsCreateInput,
  type ActionsBindingsCreateOutput,
  type ActionsBindingsGetInput,
  type ActionsBindingsGetOutput,
  type ActionsBindingsUpdateInput,
  type ActionsBindingsUpdateOutput,
  type ActionsBindingsRemoveInput,
  type ActionsBindingsRemoveOutput,
  type ActionsBindingsCapabilitiesInput,
  type ActionsBindingsCapabilitiesOutput,
  type ActionsBindingsPolicyInput,
  type ActionsBindingsPolicyOutput,
  type ActionsBindingsUpdatePolicyInput,
  type ActionsBindingsUpdatePolicyOutput,
} from "./actionsBindings-types"

export {
  type ActionsOperationsPrepareInput,
  type ActionsOperationsPrepareOutput,
  type ActionsOperationsGetInput,
  type ActionsOperationsGetOutput,
  type ActionsOperationsReconcileInput,
  type ActionsOperationsReconcileOutput,
} from "./actionsOperations-types"

export {
  type ActionsWorkflowsListInput,
  type ActionsWorkflowsListOutput,
  type ActionsWorkflowsSourceInput,
  type ActionsWorkflowsSourceOutput,
  type ActionsWorkflowsGraphInput,
  type ActionsWorkflowsGraphOutput,
  type ActionsWorkflowsDispatchInput,
  type ActionsWorkflowsDispatchOutput,
  type ActionsWorkflowsStateInput,
  type ActionsWorkflowsStateOutput,
} from "./actionsWorkflows-types"

export {
  type ActionsRunsListInput,
  type ActionsRunsListOutput,
  type ActionsRunsGetInput,
  type ActionsRunsGetOutput,
  type ActionsRunsJobsInput,
  type ActionsRunsJobsOutput,
  type ActionsRunsRetryInput,
  type ActionsRunsRetryOutput,
  type ActionsRunsCancelInput,
  type ActionsRunsCancelOutput,
  type ActionsRunsForceCancelInput,
  type ActionsRunsForceCancelOutput,
  type ActionsRunsRemoveInput,
  type ActionsRunsRemoveOutput,
  type ActionsRunsApproveForkInput,
  type ActionsRunsApproveForkOutput,
  type ActionsRunsRenameInput,
  type ActionsRunsRenameOutput,
} from "./actionsRuns-types"

export {
  type ActionsJobsRetryInput,
  type ActionsJobsRetryOutput,
  type ActionsJobsPlayInput,
  type ActionsJobsPlayOutput,
  type ActionsJobsCancelInput,
  type ActionsJobsCancelOutput,
  type ActionsJobsEraseInput,
  type ActionsJobsEraseOutput,
} from "./actionsJobs-types"

export {
  type ActionsPipelinesMergeRequestInput,
  type ActionsPipelinesMergeRequestOutput,
  type ActionsPipelinesTriggerInput,
  type ActionsPipelinesTriggerOutput,
} from "./actionsPipelines-types"

export {
  type ActionsResourcesListInput,
  type ActionsResourcesListOutput,
  type ActionsResourcesCommandInput,
  type ActionsResourcesCommandOutput,
} from "./actionsResources-types"

export {
  type ActionsSourceBaseInput,
  type ActionsSourceBaseOutput,
  type ActionsSourceValidateDraftInput,
  type ActionsSourceValidateDraftOutput,
  type ActionsSourceValidateInput,
  type ActionsSourceValidateOutput,
  type ActionsSourceCommandInput,
  type ActionsSourceCommandOutput,
} from "./actionsSource-types"

export { type ActionsTransfersInfoInput, type ActionsTransfersInfoOutput } from "./actionsTransfers-types"

export {
  type ActivityPlanOutput,
  type ActivityWorktreesOutput,
  type ActivityReadWorktreeInput,
  type ActivityReadWorktreeOutput,
  type ActivityProveWorktreeUseInput,
  type ActivityProveWorktreeUseOutput,
  type ActivityDockerOutput,
  type ActivityReadDockerOutput,
  type ActivityExternalCachesOutput,
  type ActivityReadExternalCacheInput,
  type ActivityReadExternalCacheOutput,
  type ActivityDiskOutput,
  type ActivityReadDiskInput,
  type ActivityReadDiskOutput,
  type ActivitySnapshotOutput,
  type ActivityInspectInput,
  type ActivityInspectOutput,
} from "./activity-types"
