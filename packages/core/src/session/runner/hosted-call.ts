import { Effect, Scope } from "effect"
import { ChildProcess } from "effect/unstable/process"
import type { AgentV2 } from "../../agent"
import { FSUtil } from "../../fs-util"
import { Location } from "../../location"
import { LocationMutation } from "../../location-mutation"
import { PermissionV2 } from "../../permission"
import type { SessionSchema } from "../schema"
import { ToolEnvironment } from "../../tool-environment"
import { ToolSafety } from "../../tool-safety"
import { ToolSafetySandbox } from "../../tool-safety-sandbox"
import { AllowedDomains } from "../../tool/websearch"
import type { ExecutionHost } from "./execution-host"

/**
 * What Orchestra adds to a call the host's engine runs itself, inside ToolSafety's `run` so the profile is the one
 * narrowed to the Session's write roots: the dispatch's web domains, the configured backend toolkit and, for a shell
 * command under a profile that confines shells, the jail (one the Location cannot provide refuses the call).
 */
export const hostedCall = Effect.fnUntraced(function* (
  call: { readonly tool: string; readonly args: Readonly<Record<string, unknown>> },
  directory: string,
  scope: Scope.Scope,
  fs: FSUtil.Interface,
  toolkit?: AgentV2.Info["toolkit"],
) {
  const domains = yield* AllowedDomains
  const profile = yield* ToolSafety.RuntimeProfile
  const command = call.tool === "bash" && typeof call.args.command === "string" ? call.args.command : undefined
  const prepared = command !== undefined && toolkit === "backend"
    ? yield* Effect.gen(function* () {
        const { BackendToolkit } = yield* Effect.promise(() => import("../../backend-toolkit"))
        return yield* BackendToolkit.prepare(command, ToolSafetySandbox.environment())
      })
    : undefined
  if (prepared?.blocked)
    return yield* new ToolSafety.Denied({ reason: "backend-toolkit-not-ready", detail: prepared.blocked })
  const confined = confines(profile)
  const bindings = prepared && !confined
    ? yield* Effect.try({
        try: () => ToolEnvironment.command(prepared.env),
        catch: () => new ToolSafety.Denied({ reason: "sandbox-environment-invalid-command" }),
      })
    : undefined
  const wrapped =
    command === undefined || !confined
      ? undefined
      : yield* ToolSafetySandbox.wrap(ChildProcess.make("/bin/sh", ["-c", command], { cwd: directory }), {
          commandEnvironment: prepared?.env,
        }).pipe(
          Effect.provideService(ToolSafety.RuntimeProfile, {
            ...profile,
            requireSandbox: true,
            sandbox: { ...profile?.sandbox, enabled: true, unconfinedFallback: false },
          }),
          Effect.provideService(FSUtil.Service, fs),
          Scope.provide(scope),
        )
  if (wrapped && wrapped._tag !== "StandardCommand") return yield* new ToolSafety.Denied({ reason: "sandbox-pipeline-unbound" })
  return {
    ...(wrapped ? { input: { command: shellLine(wrapped) } }
      // The SDK owns this Bash: bind only the toolkit values without replacing its interpreter or cwd behavior.
      : bindings ? { input: { command: `export ${Object.entries(bindings).map(([name, value]) => shellQuote(`${name}=${value}`)).join(" ")} || exit\n${command}` } } : {}),
    ...(domains ? { domains } : {}),
  } satisfies ExecutionHost.Authorization
})

/** Bind preflight approvals to the live Session before the SDK publishes the tool call. */
export function hostedHooks(
  permissions: PermissionV2.Interface,
  binding: {
    readonly sessionID: SessionSchema.ID
    readonly agent: AgentV2.ID
    readonly location: Location.Interface
    readonly fs: FSUtil.Interface
    readonly callID: string
    readonly action: string
    readonly resources: ReadonlyArray<string>
    readonly fileResource?: string
  },
): ToolSafety.HostedCallHooks {
  return {
    approve: Effect.fnUntraced(function* (request: ToolSafety.Approval) {
      const invocation = request.invocation
      if (
        invocation.sessionID !== binding.sessionID ||
        invocation.agent !== binding.agent ||
        invocation.directory !== binding.location.directory ||
        invocation.projectID !== binding.location.project.id ||
        !binding.callID || invocation.callID !== binding.callID ||
        request.resources.length === 0
      )
        return yield* new ToolSafety.Denied({ reason: "approval-v2-invocation-identity-missing" })
      const args = invocation.args
      const filePath = args && typeof args === "object" && "filePath" in args ? args.filePath : undefined
      const resolved = binding.fileResource === undefined && typeof filePath === "string" && ["read", "write", "edit", "multiedit"].includes(invocation.tool)
        ? yield* LocationMutation.Service.use((mutations) =>
            mutations.resolve({ path: filePath, kind: invocation.tool === "read" ? "directory" : "file" }),
          ).pipe(
            Effect.provide(LocationMutation.locationLayer),
            Effect.provideService(Location.Service, binding.location),
            Effect.provideService(FSUtil.Service, binding.fs),
            Effect.mapError(() => new ToolSafety.Denied({ reason: "approval-native-resources-invalid" })),
          )
        : undefined
      const hook = request.action === "relay_hook"
      const fileResource = binding.fileResource ?? resolved?.resource
      yield* permissions.askExplicit({
        sessionID: binding.sessionID,
        agent: binding.agent,
        action: hook ? "relay_hook" : binding.action,
        resources: fileResource === undefined ? [...(hook ? request.resources : binding.resources)] : [fileResource],
        metadata: {
          nativeSafety: true, action: request.action, callID: invocation.callID, tool: invocation.tool, projectID: invocation.projectID,
          ...(request.message === undefined ? {} : { message: request.message }),
        },
      }).pipe(Effect.mapError((error) => new ToolSafety.Denied({
        reason: error instanceof PermissionV2.BlockedError ? "approval-native-policy-denied" : "approval-native-rejected",
      })))
    }),
  }
}

/** Any restriction on a shell requires the jail, whether or not the profile set `requireSandbox`. */
function confines(profile: ToolSafety.Profile | undefined) {
  return Boolean(
    profile?.requireSandbox ||
      profile?.sandbox?.enabled ||
      profile?.writeRoots !== undefined ||
      profile?.sandbox?.readRoots !== undefined ||
      profile?.neverTouch?.length ||
      profile?.managedPaths?.length ||
      profile?.protectedWrites?.length ||
      profile?.sandbox?.denyPaths?.length ||
      profile?.sandbox?.allowedUnixSockets?.length ||
      profile?.sandbox?.allowedLoopbackEndpoints?.length,
  )
}

/** The wrapped command as one shell line, keeping the environment its producer and sandbox bound to it. */
function shellLine(command: ChildProcess.StandardCommand) {
  const env = command.options.env ?? {}
  const unset = Object.keys(process.env).filter((name) => !(name in env)).flatMap((name) => ["-u", name])
  const set = Object.entries(env).flatMap(([name, value]) =>
    value !== undefined && process.env[name] !== value ? [`${name}=${value}`] : [],
  )
  return ["/usr/bin/env", ...unset, ...set, command.command, ...command.args]
    .map(shellQuote)
    .join(" ")
}

function shellQuote(word: string) {
  return `'${word.replaceAll("'", `'\\''`)}'`
}
