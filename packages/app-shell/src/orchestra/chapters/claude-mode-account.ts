import { ClientError, type ProvidersExecutionHostsInput, type ProvidersExecutionHostsOutput } from "@orchestra/client"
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
    if (error instanceof ClientError && error.reason === "UnexpectedStatus" &&
      typeof error.cause === "object" && error.cause !== null && "status" in error.cause && error.cause.status === 404)
      return { kind: "legacy" }
    return { kind: "unavailable" }
  }
}

export type HostChoiceReason = "unregistered" | "unqualified" | "uninstalled" | "signedOut" | "unknown"
export type HostChoice = { readonly id: string; readonly reason?: HostChoiceReason }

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
    ? inventory.hosts.filter((host) => host.registration === "registered").map((host) => ({ id: host.id, reason: reason(host) }))
    : inventory?.kind === "legacy"
      ? [{ id: "claude-code", reason: legacySignedIn === true ? undefined : legacySignedIn === false ? "signedOut" : "unknown" }]
      : []
  if (selected !== "orchestra" && !choices.some((choice) => choice.id === selected))
    choices.push({ id: selected, reason: inventory?.kind === "known" ? "unregistered" : "unknown" })
  return choices
}

export function mayChooseHost(inventory: HostInventory | undefined, engine: string, legacySignedIn?: boolean) {
  return engine === "orchestra" || hostChoices(inventory, engine, legacySignedIn).some((choice) => choice.id === engine && choice.reason === undefined)
}
