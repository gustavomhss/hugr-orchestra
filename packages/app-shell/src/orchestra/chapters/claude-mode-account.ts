import {
  ClientError, type ProvidersExecutionHostsInput, type ProvidersExecutionHostsOutput,
  type ProvidersExecutionHostLoginInput, type ProvidersExecutionHostLoginOutput,
  type ProvidersExecutionHostLoginCodeInput, type ProvidersExecutionHostLoginCodeOutput,
  type ProvidersExecutionHostLoginStatusInput, type ProvidersExecutionHostLoginStatusOutput,
  type ProvidersExecutionHostLoginCancelInput, type ProvidersExecutionHostLoginCancelOutput,
} from "@orchestra/client"
import { ModelExecution } from "@orchestra/schema/model-execution"
import { Schema } from "effect"

export type ClaudeAccount = { signedIn: boolean; email?: string; subscription?: string }

/** The three Claude Code sign-in routes of the server's providers group. */
export type ClaudeProviders = {
  claudeCodeAccount: () => Promise<ClaudeAccount>
  claudeCodeLogin: () => Promise<{ url: string }>
  claudeCodeLoginCode: (input: { code: string }) => Promise<boolean>
}

/** The binary's sign-in status, or undefined when the server cannot answer. */
export function readAccount(providers: ClaudeProviders) {
  return providers.claudeCodeAccount().catch(() => undefined)
}

/** Starts the sign-in. `url` is Claude Code's manual fallback; the CLI has already opened the browser itself. */
export function startSignIn(providers: ClaudeProviders) {
  return providers.claudeCodeLogin().then(
    (result) => ({ url: result.url }) as const,
    (error: unknown) => ({ error }) as const,
  )
}

/** Hands the pasted code to the running sign-in. A server with no running sign-in answers false, which is a failure. */
export function sendCode(providers: ClaudeProviders, code: string) {
  return providers.claudeCodeLoginCode({ code }).then(
    (delivered) => (delivered ? ({ delivered } as const) : ({ error: undefined } as const)),
    (error: unknown) => ({ error }) as const,
  )
}


export type HostProviders = {
  executionHosts?: (input?: ProvidersExecutionHostsInput) => Promise<ProvidersExecutionHostsOutput>
  executionHostLogin?: (input: ProvidersExecutionHostLoginInput) => Promise<ProvidersExecutionHostLoginOutput>
  executionHostLoginCode?: (input: ProvidersExecutionHostLoginCodeInput) => Promise<ProvidersExecutionHostLoginCodeOutput>
  executionHostLoginStatus?: (input: ProvidersExecutionHostLoginStatusInput) => Promise<ProvidersExecutionHostLoginStatusOutput>
  executionHostLoginCancel?: (input: ProvidersExecutionHostLoginCancelInput) => Promise<ProvidersExecutionHostLoginCancelOutput>
}
export type HostInventory =
  | { readonly kind: "known"; readonly hosts: readonly ModelExecution.HostStatus[] }
  | { readonly kind: "legacy" }
  | { readonly kind: "unavailable" }

export async function readHostInventory(providers: HostProviders, directory?: string | null): Promise<HostInventory> {
  if (!providers.executionHosts) return { kind: "legacy" }
  try {
    const response = await providers.executionHosts(directory ? { location: { directory } } : undefined)
    const hosts = Schema.decodeUnknownSync(ModelExecution.HostStatusList)(response.data)
    if (hosts === null) return { kind: "legacy" }
    if (new Set(hosts.map((host) => host.id)).size !== hosts.length || hosts.some((host) => host.id === "orchestra"))
      return { kind: "unavailable" }
    return { kind: "known", hosts }
  } catch (error) {
    // An older server may lack discovery; an offline/unauthorized/broken response is not evidence of legacy support.
    if (missingRoute(error))
      return { kind: "legacy" }
    return { kind: "unavailable" }
  }
}

export type HostChoiceReason = "unregistered" | "unqualified" | "uninstalled" | "signedOut" | "unknown"
export type HostChoice = { readonly id: string; readonly reason?: HostChoiceReason; readonly canAttemptSetup?: true }

function reason(host: ModelExecution.HostStatus): HostChoiceReason | undefined {
  if (host.registration !== "registered") return "unregistered"
  if (host.qualification !== "qualified") return "unqualified"
  if (host.account.installation === "uninstalled") return "uninstalled"
  if (host.account.authentication === "signed-out") return "signedOut"
  if (host.account.installation !== "installed" || host.account.authentication === "unknown") return "unknown"
  return undefined
}

/** Never discard the configured identity, even when the server cannot offer it now. */
export function hostChoices(inventory: HostInventory | undefined, selected: string, legacySignedIn?: boolean): HostChoice[] {
  const choices: HostChoice[] = inventory?.kind === "known"
    ? inventory.hosts.filter((host) => host.registration === "registered").map((host) => ({
        id: host.id, reason: reason(host),
        // Gemini learns authentication only when the requested managed session opens. Keep
        // that status visible while permitting first setup or retry after native CLI sign-in.
        ...(host.id === "gemini" && host.qualification === "qualified" && host.account.installation === "installed" &&
          (host.account.authentication === "unknown" || host.account.authentication === "signed-out")
          ? { canAttemptSetup: true as const } : {}),
      }))
    : inventory?.kind === "legacy"
      ? [{ id: "claude-code", reason: legacySignedIn === true ? undefined : legacySignedIn === false ? "signedOut" : "unknown" }]
      : []
  if (selected !== "orchestra" && !choices.some((choice) => choice.id === selected))
    choices.push({ id: selected, reason: inventory?.kind === "known" ? "unregistered" : "unknown" })
  return choices
}

export function mayChooseHost(inventory: HostInventory | undefined, engine: string, legacySignedIn?: boolean) {
  return engine === "orchestra" || hostChoices(inventory, engine, legacySignedIn)
    .some((choice) => choice.id === engine && (choice.reason === undefined || choice.canAttemptSetup === true))
}


function missingRoute(error: unknown) {
  return error instanceof ClientError && error.reason === "UnexpectedStatus" &&
    typeof error.cause === "object" && error.cause !== null && "status" in error.cause && error.cause.status === 404
}

export type RegisteredHost = Extract<ModelExecution.HostStatus, { registration: "registered" }>

export function registeredHosts(inventory: HostInventory | undefined): readonly RegisteredHost[] {
  return inventory?.kind === "known" ? inventory.hosts.filter((host): host is RegisteredHost => host.registration === "registered") : []
}

export function canSignInHost(inventory: HostInventory | undefined, engine: string) {
  if (inventory?.kind === "legacy") return engine === "claude-code"
  const host = registeredHosts(inventory).find((item) => item.id === engine)
  return host?.login === "supported" && host.account.installation !== "uninstalled" &&
    host.account.authentication !== "signed-in" && host.account.authentication !== "not-applicable"
}

export function hostSignedIn(inventory: HostInventory | undefined, engine: string, legacySignedIn?: boolean) {
  if (inventory?.kind === "legacy") return engine === "claude-code" && legacySignedIn === true
  return registeredHosts(inventory).find((host) => host.id === engine)?.account.authentication === "signed-in"
}

export type HostLoginAttempt = {
  readonly engine: string
  readonly directory?: string
  readonly route: "host" | "legacy"
  readonly kind: ModelExecution.HostLoginStart["kind"]
  readonly url: string
  readonly attemptID?: string
}

function safeURL(value: unknown) {
  if (typeof value !== "string" || value.length > 8192 || /\s|[\x00-\x1f\x7f]/.test(value)) throw new Error("Invalid sign-in URL")
  const url = new URL(value)
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Invalid sign-in URL")
  return value
}

/** Resolve exactly one official browser authorization flow. A missing modern Claude route permits a legacy start;
 * a refused, failed, malformed or ambiguous request must never start another sign-in.
 */
export async function startHostSignIn(providers: ClaudeProviders & HostProviders, inventory: HostInventory | undefined,
  engine: string, directory?: string): Promise<{ attempt: HostLoginAttempt } | { error: unknown }> {
  if (!canSignInHost(inventory, engine)) return { error: undefined }
  const location = directory ? { directory } : undefined
  const legacy = async () => {
    if (engine !== "claude-code") return { error: undefined }
    try {
      const response = await providers.claudeCodeLogin()
      return { attempt: { engine, directory, route: "legacy" as const, kind: "browser-code" as const, url: safeURL(response.url) } }
    } catch (error) {
      return { error }
    }
  }
  if (inventory?.kind === "legacy") return legacy()
  if (!providers.executionHostLogin) return legacy()
  try {
    const response = await providers.executionHostLogin({ engine, location })
    const data = Schema.decodeUnknownSync(ModelExecution.HostLoginStart)(response.data)
    // A started modern flow never falls back to a second authorization attempt.
    if (data.kind === "browser-code" && !providers.executionHostLoginCode) return { error: undefined }
    if (data.kind === "browser-code" && data.attemptID !== undefined) return { error: undefined }
    return { attempt: { engine, directory, route: "host", kind: data.kind, url: safeURL(data.url),
      ...(data.attemptID === undefined ? {} : { attemptID: data.attemptID }) } }
  } catch (error) {
    if (engine === "claude-code" && missingRoute(error)) return legacy()
    return { error }
  }
}

/** The code must follow the exact route and Location that opened the sign-in. Never retry on a different route. */
export async function submitHostSignIn(providers: ClaudeProviders & HostProviders, attempt: HostLoginAttempt, code: string) {
  if (attempt.kind !== "browser-code") return { error: undefined } as const
  const clean = code.trim()
  if (!clean || clean.length > 4096 || /[\x00-\x1f\x7f]/.test(clean)) return { error: undefined } as const
  if (attempt.route === "legacy")
    return attempt.engine === "claude-code" ? sendCode(providers, clean) : { error: undefined } as const
  if (!providers.executionHostLoginCode) return { error: undefined } as const
  try {
    const response = await providers.executionHostLoginCode({
      engine: attempt.engine,
      location: attempt.directory ? { directory: attempt.directory } : undefined,
      code: clean,
    })
    return response.data === true ? { delivered: true } as const : { error: undefined } as const
  } catch (error) {
    return { error } as const
  }
}

/** Observe or cancel only a correlated modern browser attempt; no account or engine inference and no fallback. */
export async function browserAttempt(providers: HostProviders, attempt: HostLoginAttempt, operation: "status" | "cancel") {
  if (attempt.route !== "host" || attempt.kind !== "browser-only" ||
      !Schema.is(ModelExecution.HostLoginAttemptID)(attempt.attemptID)) return { error: undefined } as const
  const input = { engine: attempt.engine, attemptID: attempt.attemptID,
    location: attempt.directory ? { directory: attempt.directory } : undefined }
  try {
    const response = operation === "status" ? await providers.executionHostLoginStatus?.(input)
      : await providers.executionHostLoginCancel?.(input)
    if (!response) return { error: undefined } as const
    const status = Schema.decodeUnknownSync(Schema.NullOr(ModelExecution.HostLoginAttemptStatus))(response.data)
    if (operation === "cancel" && status === "pending") return { error: undefined } as const
    return { status } as const
  } catch (error) {
    return { error } as const
  }
}

