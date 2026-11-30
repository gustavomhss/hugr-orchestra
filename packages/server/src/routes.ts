export type { HttpExtension } from "./http-extensions"
export { isHttpExtensionMount } from "./http-extensions"
import type { HttpExtension } from "./http-extensions"
import { httpExtensionsLayer } from "./http-extensions"
import { Database } from "@orchestra/core/database/database"
import { ActivityWorktreeRegistry } from "./activity-worktree"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { httpClient, llmClient } from "@orchestra/core/effect/app-node-platform"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { EventV2 } from "@orchestra/core/event"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { Credential } from "@orchestra/core/credential"
import { Board } from "@orchestra/core/board/board"
import { FSUtil } from "@orchestra/core/fs-util"
import { AppProcess } from "@orchestra/core/process"
import { Npm } from "@orchestra/core/npm"
import { Observability } from "@orchestra/core/observability"
import { GitCli } from "@orchestra/core/git-cli"
import { Global } from "@orchestra/core/global"
import { Installation } from "@orchestra/core/installation/service"
import { ProjectV2 } from "@orchestra/core/project"
import { Host } from "@orchestra/core/host"
import { PermissionSaved } from "@orchestra/core/permission/saved"
import { PtyTicket } from "@orchestra/core/pty/ticket"
import { ScheduledTask } from "@orchestra/core/scheduled-task"
import { SessionRecoveryControl, SessionV2 } from "@orchestra/core/session"
import { SessionProcess } from "@orchestra/core/session-process"
import { MoveSession } from "@orchestra/core/control-plane/move-session"
import { TaskBackground } from "@orchestra/core/tool/task-background"
import { SessionSubagentModels } from "@orchestra/core/session/subagent-models"
import { SessionExecution } from "@orchestra/core/session/execution"
import { LocationServiceMap } from "@orchestra/core/location-service-map"
import { SessionExecutionLocal } from "@orchestra/core/session/execution/local"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { ResearchArtifacts } from "@orchestra/core/research/artifacts"
import { HttpRouter, HttpServer, HttpServerResponse } from "effect/unstable/http"
import { HttpApiBuilder, OpenApi } from "effect/unstable/httpapi"
import { Effect, Layer, Option } from "effect"
import { Api } from "./api"
import { ServerAuth } from "./auth"
import { BodyLimit } from "./body-limit"
import { corsLayer } from "./cors"
import { hostPolicyLayer } from "./host-policy"
import { handlers } from "./handlers"
import { ArtifactWorktreeProvider } from "./handlers/capability-artifacts"
import type { CapabilityArtifacts } from "@orchestra/core/capability/artifact/index"
import { authorizationLayer } from "./middleware/authorization"
import { schemaErrorLayer } from "./middleware/schema-error"
import { layer } from "./middleware/node-request-cancellation"
import { PtyEnvironment } from "@orchestra/core/host/pty-environment"
import { layer as inboxLocationLayer } from "./inbox-location"
import { layer as locationLayer } from "./location"
import { WebUi } from "./web-ui"
import { sessionLocationLayer } from "./middleware/session-location"
import { capabilityAuthorizationLayer } from "./middleware/capability-authorization"
import { ServerOperator } from "./operator"
import { ServerContentTicket } from "./capability-content-ticket"
import { ServerCapabilityVerification } from "./capability-verification"
import type { CapabilityOperatorContract } from "@orchestra/core/capability/operator/contract"
import type { CapabilityConnectionSetupContract } from "@orchestra/core/capability/connection/setup-contract"

const applicationServices = LayerNode.group([
  Database.node,
  EventV2.node,
  Observability.metricsNode,
  httpClient,
  ToolOutputStore.cleanupNode,
  ResearchArtifacts.node,
  SessionV2.node,
  SessionExecution.node,
  SessionSubagentModels.node,
  SessionRecoveryControl.node,
  SessionProcess.node,
  MoveSession.node,
  TaskBackground.node,
  ScheduledTask.node,
  ScheduledTask.daemonNode,
  PermissionSaved.node,
  PtyTicket.node,
  Credential.node,
  ClaudeCodeAccount.node,
  PtyEnvironment.node,
  LocationServiceMap.node,
  FSUtil.node,
  AppProcess.node,
  Npm.node,
  llmClient,
  GitCli.node,
  Global.node,
  ProjectV2.node,
  Installation.node,
  Board.node,
])

export interface Options {
  readonly artifact?: CapabilityArtifacts.WorktreeProvider
  readonly httpExtensions?: readonly HttpExtension[]
  readonly password?: string
  /** Product contributions the application composes (apps/cli `CliHost.contributions`); sdk-next passes none. */
  readonly host?: ReadonlyArray<Host.Contribution>
  /** Directory of the built web UI; when set, the server also serves it at `/`. */
  readonly webRoot?: string
  /** Extra origins the server answers cross-origin, besides the local and desktop ones. */
  readonly cors?: ReadonlyArray<string>
  /** Allowed HTTP hostnames; omitted leaves host admission to the embedding application. */
  readonly allowedHosts?: ReadonlyArray<string>
  /** Replaces the capability operator; tests and sdk-next embed their own. */
  readonly operator?: CapabilityOperatorContract.Interface
  /** Replaces the capability setup verifier; tests avoid vendor calls with it. */
  readonly verifier?: CapabilityConnectionSetupContract.Verifier
}

export function createRoutes(options: Options = {}) {
  return makeRoutes(
    options.password
      ? ServerAuth.Config.configLayer({ username: "orchestra", password: Option.some(options.password) })
      : ServerAuth.Config.layer,
    options,
  )
}

export function createEmbeddedRoutes(options: Pick<Options, "host" | "operator" | "verifier" | "allowedHosts" | "httpExtensions"> = {}) {
  return makeRoutes(ServerAuth.Config.configLayer({ username: "orchestra", password: Option.none() }), options)
}

function makeRoutes<AuthError, AuthServices>(
  auth: Layer.Layer<ServerAuth.Config, AuthError, AuthServices>,
  options: Omit<Options, "password">,
) {
  const merged = Host.merge(options.host ?? [])
  // Contributed global nodes add services and may not fail, so the root keeps the application services' types.
  const serviceLayer: Layer.Layer<
    LayerNode.Output<typeof applicationServices>,
    LayerNode.Error<typeof applicationServices>
  > = AppNodeBuilder.build(
    LayerNode.group([applicationServices, ...merged.nodes]),
    [[SessionExecution.node, SessionExecutionLocal.node], ...merged.replacements],
    merged.locationNodes,
  )

  const api = HttpApiBuilder.layer(Api).pipe(
    Layer.provide(handlers),
    Layer.provide(Layer.succeed(ArtifactWorktreeProvider, options.artifact)),
    Layer.provide(merged.references),
    Layer.provide(sessionLocationLayer),
    Layer.provide(inboxLocationLayer),
    Layer.provide(locationLayer),
    Layer.provide(authorizationLayer),
    Layer.provide(capabilityAuthorizationLayer),
    Layer.provide(schemaErrorLayer),
    Layer.provide(auth),
    Layer.provide(options.operator ? Layer.succeed(ServerOperator.Service, options.operator) : ServerOperator.layer),
    Layer.provide(ServerContentTicket.layer),
    Layer.provide(options.verifier ? Layer.succeed(ServerCapabilityVerification.Service, options.verifier) : ServerCapabilityVerification.layer),
    Layer.provide(ActivityWorktreeRegistry.layer()),
    Layer.provide(serviceLayer),
    // The desktop renderer (`oc://renderer`) calls a desktop-owned server cross-origin, as the earlier runtime did.
    Layer.provide(corsLayer({ cors: options.cors })),
    Layer.provide(BodyLimit.layer),
    Layer.provide(layer),
  )
  // The spec serializes every endpoint. Keep it available without building it before the listener starts.
  let documentation: HttpServerResponse.HttpServerResponse | undefined
  const openApi = HttpRouter.add("GET", "/openapi.json", Effect.sync(() =>
    documentation ??= HttpServerResponse.jsonUnsafe(OpenApi.fromApi(Api)),
  ))
  return Layer.mergeAll(api, openApi, options.webRoot ? WebUi.layer(options.webRoot) : Layer.empty).pipe(
    Layer.provide(httpExtensionsLayer(options.httpExtensions ?? [])),
    Layer.provide(hostPolicyLayer(options.allowedHosts)),
  )
}

export const routes = Layer.suspend(() => createRoutes())

export const webHandler = () =>
  HttpRouter.toWebHandler(routes.pipe(Layer.provide(HttpServer.layerServices)), { disableLogger: true })
