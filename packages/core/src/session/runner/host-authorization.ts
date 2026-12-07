import { Effect, type Scope } from "effect"
import type { AgentV2 } from "../../agent"
import type { FSUtil } from "../../fs-util"
import type { Location } from "../../location"
import { LocationMutation } from "../../location-mutation"
import { PermissionV2 } from "../../permission"
import { Project } from "../../project"
import { Relay } from "../../relay"
import type { ToolRegistry } from "../../tool/registry"
import { ToolSafety } from "../../tool-safety"
import type { SessionSchema } from "../schema"
import type { SessionScope } from "../scope"
import type { SessionStore } from "../store"
import { ExecutionHost } from "./execution-host"
import { hostedCall, hostedHooks } from "./hosted-call"
import type { narrowStepTools } from "./step-tools"

type Dependencies = {
  readonly isLastStep: boolean
  readonly stepTools: ReturnType<typeof narrowStepTools>
  readonly scoped: SessionScope.State | undefined
  readonly store: SessionStore.Interface
  readonly sessionID: SessionSchema.ID
  readonly agentID: AgentV2.ID
  readonly toolkit?: AgentV2.Info["toolkit"]
  readonly mutations: LocationMutation.Interface
  readonly permissions: PermissionV2.Interface
  readonly tools: ToolRegistry.Interface
  readonly location: Location.Interface
  readonly fs: FSUtil.Interface
  readonly scope: Scope.Scope
  readonly relay: Relay.Interface
  readonly beforeAllow: (input: Parameters<ExecutionHost.Turn["authorize"]>[0]) => Effect.Effect<void>
  readonly refused: (input: Parameters<ExecutionHost.Turn["authorize"]>[0]) => Effect.Effect<void>
}

/** Permission and physical filesystem checks precede durable tool intent; intent precedes hosted hooks and handoff. */
export const createHostedAuthorization = (deps: Dependencies): ExecutionHost.Turn["authorize"] => (input) =>
  Effect.gen(function* () {
    if (deps.isLastStep) return yield* new ToolSafety.Denied({ reason: "terminal-turn", detail: ExecutionHost.TERMINAL_TOOLS })
    if (input.safety && deps.stepTools.refuses(input.safety.tool, input.safety.args)) return yield* new PermissionV2.BlockedError({ rules: deps.stepTools.bash })
    // An engine's own tool counts against the scope under Orchestra's name for it. The refusal travels as
    // feedback, which the host hands its engine as the reason.
    if (deps.scoped) {
      const decision = yield* deps.store.charge(deps.sessionID, { type: "tool", name: input.safety?.tool ?? input.action })
      if (!decision.admitted) return yield* new PermissionV2.CorrectedError({ feedback: decision.deviation.detail })
    }
    const target = input.filesystem
      ? yield* deps.mutations.resolve(input.filesystem).pipe(
          Effect.mapError(() => new ToolSafety.Denied({ reason: "hosted-filesystem-path" })),
        )
      : undefined
    const authorizePermission = Effect.fnUntraced(function* (
      request: Pick<PermissionV2.AssertInput, "action" | "resources" | "save">,
    ) {
      // For hosted file access, a Session rule can narrow the seat's permission.
      if (target) {
        const rules = yield* deps.store.permissions(deps.sessionID)
        if (request.resources.some((resource) => PermissionV2.evaluate(request.action, resource, rules).effect === "deny"))
          return yield* new PermissionV2.BlockedError({ rules })
      }
      return yield* deps.permissions.authorize({
        ...request,
        sessionID: deps.sessionID,
        agent: deps.agentID,
        metadata: { tool: input.tool, callID: input.callID },
      }).pipe(Effect.catchTag("Session.NotFoundError", (error) => Effect.die(error)))
    })
    if (target?.externalDirectory)
      yield* authorizePermission(LocationMutation.externalDirectoryPermission(target.externalDirectory))
    const fileResource = input.filesystem?.resource === "path" ? target?.resource : undefined
    const resources = fileResource === undefined ? [...input.resources] : [fileResource]
    yield* authorizePermission({ action: input.action, resources })
    yield* deps.beforeAllow(input)
    if (!input.safety) return {}
    // The SDK keeps its input. Action permission and ToolSafety judge the same physical target.
    const call = target
      ? {
          ...input.safety,
          args: {
            ...input.safety.args,
            ...(input.filesystem?.resource === "path" ? { filePath: target.canonical } : { path: target.canonical }),
          },
        }
      : input.safety
    const hooks = hostedHooks(deps.permissions, {
      sessionID: deps.sessionID, agent: deps.agentID, location: deps.location, fs: deps.fs,
      callID: input.callID, action: input.action, resources, fileResource,
    })
    const authorization = yield* deps.tools.hosted(
      {
        tool: call.tool,
        args: call.args,
        sessionID: deps.sessionID,
        callID: input.callID,
        agent: deps.agentID,
        directory: deps.location.directory,
        projectID: deps.location.project.id,
        projectDirectory: Project.isRoot(deps.location.project.directory) ? deps.location.directory : deps.location.project.directory,
      },
      hostedCall(call, deps.location.directory, deps.scope, deps.fs, deps.toolkit),
    ).pipe(
      Effect.provideService(ToolSafety.HostedHooks, hooks),
      Effect.provideService(Relay.Service, deps.relay),
    )
    return hooks.after ? { ...authorization, after: hooks.after } : authorization
  }).pipe(Effect.tapError(() => deps.refused(input)))
