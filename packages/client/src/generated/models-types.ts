import type { JsonValue } from "./types"

export type ModelsListInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ModelsListOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: ReadonlyArray<{
    readonly id: string
    readonly providerID: string
    readonly family?: string
    readonly name: string
    readonly api:
      | {
          readonly id: string
          readonly type: "aisdk"
          readonly package: string
          readonly url?: string
          readonly settings?: { readonly [x: string]: JsonValue }
        }
      | {
          readonly id: string
          readonly type: "native"
          readonly url?: string
          readonly settings: { readonly [x: string]: JsonValue }
        }
    readonly capabilities: {
      readonly tools: boolean
      readonly input: ReadonlyArray<string>
      readonly output: ReadonlyArray<string>
    }
    readonly request: {
      readonly headers: { readonly [x: string]: string }
      readonly body: { readonly [x: string]: JsonValue }
      readonly variant?: string
    }
    readonly variants: ReadonlyArray<{
      readonly id: string
      readonly headers: { readonly [x: string]: string }
      readonly body: { readonly [x: string]: JsonValue }
      readonly generation?: {
        readonly maxTokens?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly temperature?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly topP?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly topK?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly frequencyPenalty?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly presencePenalty?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly seed?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly stop?: ReadonlyArray<string> | null
      }
      readonly providerOptions?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
    }>
    readonly time: { readonly released: number }
    readonly cost: ReadonlyArray<{
      readonly tier?: { readonly type: "context"; readonly size: number }
      readonly input: number
      readonly output: number
      readonly cache: { readonly read: number; readonly write: number }
    }>
    readonly status: "alpha" | "beta" | "deprecated" | "active"
    readonly enabled: boolean
    readonly limit: { readonly context: number; readonly input?: number; readonly output: number }
  }>
}

export type ModelsDefaultInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
}

export type ModelsDefaultOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly id: string
    readonly providerID: string
    readonly family?: string
    readonly name: string
    readonly api:
      | {
          readonly id: string
          readonly type: "aisdk"
          readonly package: string
          readonly url?: string
          readonly settings?: { readonly [x: string]: JsonValue }
        }
      | {
          readonly id: string
          readonly type: "native"
          readonly url?: string
          readonly settings: { readonly [x: string]: JsonValue }
        }
    readonly capabilities: {
      readonly tools: boolean
      readonly input: ReadonlyArray<string>
      readonly output: ReadonlyArray<string>
    }
    readonly request: {
      readonly headers: { readonly [x: string]: string }
      readonly body: { readonly [x: string]: JsonValue }
      readonly variant?: string
    }
    readonly variants: ReadonlyArray<{
      readonly id: string
      readonly headers: { readonly [x: string]: string }
      readonly body: { readonly [x: string]: JsonValue }
      readonly generation?: {
        readonly maxTokens?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly temperature?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly topP?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly topK?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly frequencyPenalty?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly presencePenalty?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly seed?: number | "Infinity" | "-Infinity" | "NaN" | null
        readonly stop?: ReadonlyArray<string> | null
      }
      readonly providerOptions?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
    }>
    readonly time: { readonly released: number }
    readonly cost: ReadonlyArray<{
      readonly tier?: { readonly type: "context"; readonly size: number }
      readonly input: number
      readonly output: number
      readonly cache: { readonly read: number; readonly write: number }
    }>
    readonly status: "alpha" | "beta" | "deprecated" | "active"
    readonly enabled: boolean
    readonly limit: { readonly context: number; readonly input?: number; readonly output: number }
  } | null
}

export type ModelsExecutionInput = {
  readonly location?: {
    readonly location?: { readonly directory?: string | undefined; readonly workspace?: string | undefined } | undefined
  }["location"]
  readonly context: {
    readonly context:
      | { readonly type: "session"; readonly sessionID: string; readonly agentID?: string }
      | { readonly type: "draft"; readonly agentID?: string; readonly parentID?: string }
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly command?: string
  }["context"]
  readonly model?: {
    readonly context:
      | { readonly type: "session"; readonly sessionID: string; readonly agentID?: string }
      | { readonly type: "draft"; readonly agentID?: string; readonly parentID?: string }
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly command?: string
  }["model"]
  readonly command?: {
    readonly context:
      | { readonly type: "session"; readonly sessionID: string; readonly agentID?: string }
      | { readonly type: "draft"; readonly agentID?: string; readonly parentID?: string }
    readonly model?: { readonly id: string; readonly providerID: string; readonly variant?: string }
    readonly command?: string
  }["command"]
}

export type ModelsExecutionOutput = {
  readonly location: {
    readonly directory: string
    readonly workspaceID?: string
    readonly project: { readonly id: string; readonly directory: string }
  }
  readonly data: {
    readonly models: ReadonlyArray<
      | {
          readonly status: "ready"
          readonly model: {
            readonly id: string
            readonly providerID: string
            readonly family?: string
            readonly name: string
            readonly api:
              | {
                  readonly id: string
                  readonly type: "aisdk"
                  readonly package: string
                  readonly url?: string
                  readonly settings?: { readonly [x: string]: JsonValue }
                }
              | {
                  readonly id: string
                  readonly type: "native"
                  readonly url?: string
                  readonly settings: { readonly [x: string]: JsonValue }
                }
            readonly capabilities: {
              readonly tools: boolean
              readonly input: ReadonlyArray<string>
              readonly output: ReadonlyArray<string>
            }
            readonly request: {
              readonly headers: { readonly [x: string]: string }
              readonly body: { readonly [x: string]: JsonValue }
              readonly variant?: string
            }
            readonly variants: ReadonlyArray<{
              readonly id: string
              readonly headers: { readonly [x: string]: string }
              readonly body: { readonly [x: string]: JsonValue }
              readonly generation?: {
                readonly maxTokens?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly temperature?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly topP?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly topK?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly frequencyPenalty?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly presencePenalty?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly seed?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly stop?: ReadonlyArray<string> | null
              }
              readonly providerOptions?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
            }>
            readonly time: { readonly released: number }
            readonly cost: ReadonlyArray<{
              readonly tier?: { readonly type: "context"; readonly size: number }
              readonly input: number
              readonly output: number
              readonly cache: { readonly read: number; readonly write: number }
            }>
            readonly status: "alpha" | "beta" | "deprecated" | "active"
            readonly enabled: boolean
            readonly limit: { readonly context: number; readonly input?: number; readonly output: number }
          }
          readonly engine: string
        }
      | {
          readonly status: "unsupported" | "unavailable"
          readonly reason:
            | "model-missing"
            | "model-disabled"
            | "connection-unavailable"
            | "model-denied"
            | "unsupported-api"
            | "invalid-options"
            | "variant-unavailable"
            | "host-unregistered"
            | "host-unavailable"
            | "host-model-unsupported"
            | "host-options-unsupported"
          readonly model: {
            readonly id: string
            readonly providerID: string
            readonly family?: string
            readonly name: string
            readonly api:
              | {
                  readonly id: string
                  readonly type: "aisdk"
                  readonly package: string
                  readonly url?: string
                  readonly settings?: { readonly [x: string]: JsonValue }
                }
              | {
                  readonly id: string
                  readonly type: "native"
                  readonly url?: string
                  readonly settings: { readonly [x: string]: JsonValue }
                }
            readonly capabilities: {
              readonly tools: boolean
              readonly input: ReadonlyArray<string>
              readonly output: ReadonlyArray<string>
            }
            readonly request: {
              readonly headers: { readonly [x: string]: string }
              readonly body: { readonly [x: string]: JsonValue }
              readonly variant?: string
            }
            readonly variants: ReadonlyArray<{
              readonly id: string
              readonly headers: { readonly [x: string]: string }
              readonly body: { readonly [x: string]: JsonValue }
              readonly generation?: {
                readonly maxTokens?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly temperature?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly topP?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly topK?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly frequencyPenalty?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly presencePenalty?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly seed?: number | "Infinity" | "-Infinity" | "NaN" | null
                readonly stop?: ReadonlyArray<string> | null
              }
              readonly providerOptions?: { readonly [x: string]: { readonly [x: string]: JsonValue } }
            }>
            readonly time: { readonly released: number }
            readonly cost: ReadonlyArray<{
              readonly tier?: { readonly type: "context"; readonly size: number }
              readonly input: number
              readonly output: number
              readonly cache: { readonly read: number; readonly write: number }
            }>
            readonly status: "alpha" | "beta" | "deprecated" | "active"
            readonly enabled: boolean
            readonly limit: { readonly context: number; readonly input?: number; readonly output: number }
          }
          readonly engine: string
        }
    >
    readonly selection?:
      | {
          readonly status: "ready"
          readonly ref: { readonly id: string; readonly providerID: string; readonly variant?: string }
          readonly engine: string
        }
      | {
          readonly status: "unsupported" | "unavailable"
          readonly reason:
            | "model-missing"
            | "model-disabled"
            | "connection-unavailable"
            | "model-denied"
            | "unsupported-api"
            | "invalid-options"
            | "variant-unavailable"
            | "host-unregistered"
            | "host-unavailable"
            | "host-model-unsupported"
            | "host-options-unsupported"
          readonly ref: { readonly id: string; readonly providerID: string; readonly variant?: string }
          readonly engine: string
        }
  }
}
