import type { Duration, Effect } from "effect"

export const OpenApiMethods = ["get", "post", "put", "delete", "patch"] as const
export const Methods = ["GET", "POST", "PUT", "DELETE", "PATCH"] as const

export type Method = (typeof Methods)[number]
export type OpenApiMethod = (typeof OpenApiMethods)[number]
export type Mode = "effect" | "coverage" | "auth"
export type Comparison = "none" | "status" | "json"
export type CaptureMode = "full" | "stream"
export type AuthPolicy = "protected" | "public" | "public-bypass" | "ticket-bypass"
type JsonObjectLike = Record<string, unknown>
export type ProjectOptions = {
  git?: boolean
  /** Written as the project's `orchestra.json`. */
  config?: JsonObjectLike
  init?: (directory: string) => Promise<void>
  /** Listed in the isolated user config's `trusted_projects`, so its plugins, formatter and LSP may run. */
  trusted?: boolean
}
export type OpenApiSpec = { paths?: Record<string, Partial<Record<OpenApiMethod, unknown>>> }
export type JsonObject = Record<string, unknown>

export type Options = {
  mode: Mode
  include: string | undefined
  startAt: string | undefined
  stopAt: string | undefined
  failOnMissing: boolean
  failOnSkip: boolean
  scenarioTimeout: Duration.Duration
  progress: boolean
  trace: boolean
  shard: { index: number; count: number } | undefined
}

export type RequestSpec = {
  path: string
  headers?: Record<string, string>
  body?: unknown
  contentType?: string
}

export type CallResult = {
  status: number
  contentType: string
  body: unknown
  text: string
  timedOut: boolean
}

export type BackendApp = {
  request(input: string | URL | Request, init?: RequestInit): Response | Promise<Response>
}

export type SessionInfo = { id: string }
export type ProjectInfo = { id: string; directory: string }

/** Effect-native helpers for HTTP setup/assertions, plus explicit journal evidence for interrupted-execution fixtures. */
export type ScenarioContext = {
  directory: string | undefined
  headers: (extra?: Record<string, string>) => Record<string, string>
  file: (name: string, content: string) => Effect.Effect<void>
  /** Creates a session in the scenario directory (`POST /api/session`). The V2 create payload has no title. */
  session: (input?: { title?: string }) => Effect.Effect<SessionInfo>
  /** Sends one request in the scenario's Location and returns it unjudged. */
  observe: (method: Lowercase<Method> | Method, path: string, body?: unknown,
    auth?: "missing" | "invalid") => Effect.Effect<CallResult>
  /** Leave a dispatched tool without a result in this application's real journal; never invent a success receipt. */
  holdRecovery: (sessionID: string) => Effect.Effect<{ attemptID: string; callID: string }>
  seedBoard: (coreProjectID: string) => Effect.Effect<{ coreProjectID: string; projectID: string }>
  /** Resolves the scenario directory's project (`GET /api/location`). */
  project: () => Effect.Effect<ProjectInfo>
}

/** Scenario context after `.seeded(...)`; `state` preserves the seed return type in the DSL. */
export type SeededContext<S> = ScenarioContext & {
  state: S
}

export type Scenario = ActiveScenario | TodoScenario
export type ActiveScenario = {
  kind: "active"
  method: Method
  path: string
  name: string
  project: ProjectOptions | undefined
  seed: (ctx: ScenarioContext) => Effect.Effect<unknown>
  request: (ctx: ScenarioContext, state: unknown) => RequestSpec
  authProbe: RequestSpec | undefined
  expect: (ctx: ScenarioContext, state: unknown, result: CallResult) => Effect.Effect<void>
  compare: Comparison
  capture: CaptureMode
  mutates: boolean
  reset: boolean
  auth: AuthPolicy
  basicAuth: boolean
}

export type BuilderState<S> = {
  method: Method
  path: string
  name: string
  project: ProjectOptions | undefined
  seed: (ctx: ScenarioContext) => Effect.Effect<S>
  request: (ctx: SeededContext<S>) => RequestSpec
  authProbe: RequestSpec | undefined
  capture: CaptureMode
  mutates: boolean
  reset: boolean
  auth: AuthPolicy
  basicAuth: boolean
}

export type TodoScenario = {
  kind: "todo"
  method: Method
  path: string
  name: string
  reason: string
}

export type Result =
  | { status: "pass"; scenario: ActiveScenario }
  | { status: "fail"; scenario: ActiveScenario; message: string }
  | { status: "skip"; scenario: TodoScenario }
