import { NodeHttpServer, NodeRuntime, NodeServices } from "@effect/platform-node"
import { ActivityMonitor } from "@orchestra/core/activity-monitor"
import { ClaudeCodeAccount } from "@orchestra/core/claude-code-account"
import { Credential } from "@orchestra/core/credential"
import { Database } from "@orchestra/core/database/database"
import { DesktopOwnedListenerHint } from "@orchestra/core/installation/version"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { Flag } from "@orchestra/core/flag/flag"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { PermissionSaved } from "@orchestra/core/permission"
import { SessionV2 } from "@orchestra/core/session"
import { Context, Effect, Layer, Option, Scope } from "effect"
import { HttpRouter, HttpServer } from "effect/unstable/http"
import { createServer, type RequestListener } from "node:http"
import { Readable } from "node:stream"
import { ArtifactBootstrap } from "@orchestra/core/capability/artifact/bootstrap"
import type { CapabilityArtifacts } from "@orchestra/core/capability/artifact/index"
import { writeSync } from "node:fs"
import path from "node:path"
import { WebUi } from "@orchestra/server/web-ui"
import { createRoutes } from "@orchestra/server/routes"
import type { HttpExtension } from "@orchestra/server/routes"
import type { ActivityPrivateChannelServer } from "@orchestra/server/activity-private-channel"
import { AppDockSocket } from "@orchestra/app-dock/socket-transport"
import { ProductHost } from "../../host"
import { ChildProcessSpawner } from "effect/unstable/process/ChildProcessSpawner"
import { Daemon } from "../../services/daemon"
import { listenerHosts } from "./serve-host"
import { addressInUse } from "./serve-port"
import { ServeShutdown } from "./serve-shutdown"

const SHUTDOWN_GRACE_MS = 2_000

export function runDesktopOwnedServe(port: number, trace?: (phase: string) => void) {
  serveForever({
    hostname: "127.0.0.1",
    port: Option.some(port),
    activityApprovalStdin: true,
    register: false,
    desktopStartupTrace: trace,
    onListening: () => Effect.try({
      try: () => {
        writeSync(1, `${DesktopOwnedListenerHint}\n`)
        // Seed just the counters once. A later real snapshot owns the first CPU percentage.
        ActivityMonitor.primeCPU()
      },
      catch: () => undefined,
    }).pipe(Effect.ignore),
  }).pipe(
    Effect.provide(Daemon.layer),
    Effect.provide(NodeServices.layer),
    Effect.scoped,
    NodeRuntime.runMain,
  )
}

export type ServeInput = {
  readonly hostname: string
  readonly activityApprovalStdin?: boolean
  readonly port: Option.Option<number>
  readonly installation?: Option.Option<string>
  readonly register: boolean
  readonly cors?: ReadonlyArray<string>
  readonly allowedHosts?: ReadonlyArray<string>
  /** Internal capability injection only. The command handler leaves this unset until a complete source and fence exist. */
  readonly privateActivityStopQuery?: ActivityPrivateChannelServer.StopQueryFactory
  /** Internal owned-cohort harness; the ordinary command handler never enables this. */
  readonly privateActivityOwnedStopQuery?: boolean
  /** Diagnostic milestones for the compiled macOS Desktop entry. */
  readonly desktopStartupTrace?: (phase: string) => void
  /** Runs once the server answers, within the serving scope. */
  readonly onListening?: (address: HttpServer.Address, webRoot: string | undefined) => Effect.Effect<void, unknown, ChildProcessSpawner | Scope.Scope>
}

/** The directory of the built web UI, when this install has one. */
export function webRoot() {
  return WebUi.resolveRoot([
    process.env.ORCHESTRA_WEB_UI_DIR,
    path.join(path.dirname(process.execPath), "web"),
    path.join(import.meta.dir, "../../../../web/dist"),
  ])
}

export const serveForever = Effect.fn("cli.serve")(function* (input: ServeInput) {
  const shutdown = { signal: undefined as NodeJS.Signals | undefined, startedAt: 0 }
  const note = (status: ServeShutdown.Status) => {
    if (!shutdown.signal) return
    const line = ServeShutdown.evidence({
      level: process.env.ORCHESTRA_LOG_LEVEL,
      pid: process.pid,
      signal: shutdown.signal,
      status,
      elapsedMs: Date.now() - shutdown.startedAt,
    })
    if (line) writeSync(2, line)
  }
  const onSignal = (signal: NodeJS.Signals) => {
    if (shutdown.signal) return
    shutdown.signal = signal
    shutdown.startedAt = Date.now()
    process.exitCode = ServeShutdown.exitCode(signal)
    note("started")
  }
  // Run after the listener closes and the installation has finished disposing.
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      if (!shutdown.signal) return
      note("disposed")
      process.exit()
    }),
  )
  // Capture the per-launch credentials before an installation can start subprocesses.
  const launchPassword = process.env.ORCHESTRA_SERVER_PASSWORD
  const isolation = Flag.ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES
  delete process.env.ORCHESTRA_ACTIVITY_STOP_QUERY
  delete process.env.ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES
  delete process.env.ORCHESTRA_SERVER_PASSWORD
  delete process.env.ORCHESTRA_SERVER_USERNAME
  const artifact = { provider: undefined as CapabilityArtifacts.WorktreeProvider | undefined, directories: new Set<string>(),
    registrations: [] as { directory: string; projectID: string; registrationID: string }[] }
  const privateActivity = input.activityApprovalStdin ? yield* Effect.gen(function* () {
    if (input.hostname !== "127.0.0.1" || Option.isNone(input.port) || !Number.isInteger(input.port.value) ||
      input.port.value < 1 || input.port.value > 65_535 || input.register ||
      (input.installation && Option.isSome(input.installation))) {
      return yield* Effect.fail(new Error("Activity private channel requires an unregistered loopback server and explicit port"))
    }
    const { ActivityStopBootstrap } = yield* Effect.promise(() => import("@orchestra/core/activity-stop-bootstrap"))
    const { authenticateStopBootstrap, readActivityBootstrap } = yield* Effect.promise(() => import("./stop-credential-client"))
    const memoryProtected = process.platform === "linux" ? yield* Effect.promise(async () => {
      const { Omni } = await import("@orchestra/core/omni")
      return Omni.protectProcessMemory().catch(() => false)
    }) : false
    const raw = yield* Effect.tryPromise((signal) => readActivityBootstrap(process.stdin, signal))
    input.desktopStartupTrace?.("private-frame-read")
    const artifactBootstrap = yield* Effect.try({
      try: () => ArtifactBootstrap.decode(raw),
      catch: () => new Error("Invalid artifact bootstrap"),
    }).pipe(Effect.onError(() => Effect.sync(() => { raw.fill(0) })))
    if (artifactBootstrap && !memoryProtected) {
      raw.fill(0)
      artifactBootstrap.key.fill(0)
      artifactBootstrap.activity.fill(0)
      return yield* Effect.fail(new Error("Artifact custody requires protected process memory"))
    }
    const activity = artifactBootstrap?.activity ?? Uint8Array.from(raw)
    raw.fill(0)
    yield* Effect.addFinalizer(() => Effect.sync(() => { activity.fill(0); artifactBootstrap?.key.fill(0) }))
    const bootstrap = yield* Effect.try({
      try: () => ActivityStopBootstrap.decode(activity),
      catch: () => new Error("Invalid Activity bootstrap"),
    }).pipe(Effect.onError(() => Effect.sync(() => { raw.fill(0) })))
    const frame = bootstrap?.frame ?? Uint8Array.from(activity)
    activity.fill(0)
    yield* Effect.addFinalizer(() => Effect.sync(() => { frame.fill(0) }))
    const installedStop = bootstrap && memoryProtected
      ? yield* Effect.tryPromise((signal) => authenticateStopBootstrap(bootstrap, signal))
      : undefined
    if (bootstrap && !installedStop)
      return yield* Effect.fail(new Error("Activity Stop bootstrap was refused by the custody broker"))
    const stopQueryEnabled = Boolean(installedStop) || input.privateActivityOwnedStopQuery === true
    const { ActivityPrivateChannelServer } = yield* Effect.promise(
      () => import("@orchestra/server/activity-private-channel"),
    )
    const { ActivityArmLedger } = yield* Effect.promise(() => import("@orchestra/core/activity-arm"))
    const { ActivityApplyService } = yield* Effect.promise(() => import("@orchestra/core/activity-apply"))
    const scope = yield* Layer.build(AppNodeBuilder.build(Database.node))
    const database = Context.get(scope, Database.Service)
    input.desktopStartupTrace?.("database-ready")
    const arm = process.platform === "linux" ? yield* Effect.gen(function* () {
      const { ActivityArmObjects } = yield* Effect.promise(() => import("@orchestra/core/activity-arm-objects"))
      const { AppProcess } = yield* Effect.promise(() => import("@orchestra/core/process"))
      const processScope = yield* Layer.build(AppNodeBuilder.build(AppProcess.node))
      const processService = Context.get(processScope, AppProcess.Service)
      return ActivityArmLedger.make(database, { ...ActivityArmObjects.make(database, processService), maxSelection: 1 })
    }) : ActivityArmLedger.make(database)
    const apply = ActivityApplyService.make(database)
    const stop = process.platform === "win32" || (process.platform === "linux" && Boolean(isolation?.trim()))
      ? yield* Effect.promise(async () => {
        const { ActivityStopService } = await import("@orchestra/core/activity-stop-service")
        return ActivityStopService.make(database)
      })
      : undefined
    const custody = process.platform === "win32" ? yield* Effect.promise(async () => {
      const { ActivityQuarantineCustody } = await import("@orchestra/core/activity-quarantine-custody")
      return ActivityQuarantineCustody.make(database)
    }) : undefined
    if (custody) {
      const { ActivityQuarantineArchive } = yield* Effect.promise(() => import("@orchestra/core/activity-quarantine-archive"))
      const unbind = ActivityQuarantineArchive.bind(custody)
      yield* Effect.addFinalizer(() => Effect.sync(unbind))
    }
    const freeze = process.platform === "linux" ? yield* Effect.gen(function* () {
      const { ActivityFreezeService } = yield* Effect.promise(() => import("@orchestra/core/activity-freeze-service"))
      return ActivityFreezeService.make(database)
    }) : undefined
    if (artifactBootstrap) {
      const { artifactCustodyClient } = yield* Effect.promise(() => import("@orchestra/core/capability/artifact/custody-client"))
      artifact.provider = artifactCustodyClient(artifactBootstrap.key, artifactBootstrap.socket)
      artifactBootstrap.key.fill(0)
      const { ArtifactWorktreeProvision } = yield* Effect.promise(() => import("@orchestra/core/capability/artifact/worktree-provision"))
      const registrations = yield* Effect.tryPromise(() => artifact.provider!.registrations!())
      yield* ArtifactWorktreeProvision.install(database, registrations)
      registrations.forEach((item) => { artifact.directories.add(item.directory); artifact.registrations.push(item) })

    }
    const cohort = { value: undefined as import("@orchestra/core/activity-stop-owned-cohort").ActivityStopOwnedCohort.Service | undefined }
    if (stopQueryEnabled && (process.platform !== "linux" || !isolation?.trim() || input.privateActivityStopQuery))
      return yield* Effect.fail(new Error("Activity Stop query requires the isolated owned Linux profile"))
    const stopQuery = stopQueryEnabled ? yield* Effect.gen(function* () {
      const { ActivityStopOwnedCohort } = yield* Effect.promise(() => import("@orchestra/core/activity-stop-owned-cohort"))
      const { ActivityStopQueryComposition } = yield* Effect.promise(() => import("@orchestra/core/activity-stop-query-composition"))
      const factory: ActivityPrivateChannelServer.StopQueryFactory = ({ sidecarSessionID, humanID, authorizeHuman }) => {
        if (cohort.value) throw new Error("Activity Stop query cohort already bound")
        if (installedStop && (installedStop.sidecarSessionID !== sidecarSessionID || installedStop.humanID !== humanID))
          throw new Error("Activity Stop bootstrap identity changed")
        const owned = ActivityStopOwnedCohort.make(database, { ownerID: humanID, instanceID: sidecarSessionID })
        cohort.value = owned
        return ActivityStopQueryComposition.make(database, { source: { acquire: owned.acquire, inventory: owned.inventory },
          authorizeHuman: installedStop ? async (approval) => await authorizeHuman(approval) && await installedStop.authorizeHuman(approval)
            : authorizeHuman,
          stopBatch: owned.stopSelectedBatch })
      }
      return factory
    }) : input.privateActivityStopQuery
    const extension = yield* Effect.tryPromise({
      try: (signal) => ActivityPrivateChannelServer.acquire(Readable.from([Buffer.from(frame)]), signal, arm, stop, custody, freeze, apply,
        undefined, undefined, stopQuery),
      catch: () => new Error("Activity private channel startup failed"),
    })
    frame.fill(0)
    if (stopQueryEnabled) {
      if (!cohort.value) return yield* Effect.fail(new Error("Activity Stop query requires an authenticated Desktop identity"))
      const { OmniSpawner } = yield* Effect.promise(() => import("@orchestra/core/omni-spawner"))
      const unbind = yield* Effect.try({
        try: () => OmniSpawner.bindStopCohort(cohort.value!),
        catch: () => new Error("Activity Stop query cohort could not be bound"),
      })
      yield* Effect.addFinalizer(() => Effect.promise(unbind))
    }
    if (process.platform === "linux" && isolation !== undefined) {
      const { ActivityIsolationPolicy } = yield* Effect.promise(() => import("@orchestra/core/activity-isolation-policy"))
      const unbind = yield* Effect.try({
        try: () => ActivityIsolationPolicy.bindActivityIsolation(isolation),
        catch: () => new Error("Invalid ORCHESTRA_ACTIVITY_ISOLATED_EXECUTABLES configuration"),
      })
      yield* Effect.addFinalizer(() => Effect.sync(unbind))
    }
    input.desktopStartupTrace?.("private-channel-ready")
    return { extension, database: process.platform === "darwin" ? database : undefined }
  }) : undefined
  // The private channel's macOS database scope outlives the listener. Reuse its migrated connection in both HTTP graphs.
  const database = privateActivity?.database
  const databaseReplacements: LayerNode.Replacements = database
    ? [[Database.node, Layer.succeed(Database.Service, database)]]
    : []
  const start = (wait: Effect.Effect<void>) =>
    withInstallation(input, (httpExtensions) => Effect.gen(function* () {
      const daemon = yield* Daemon.Service
      const password = launchPassword || (yield* daemon.listenerPassword())
      const root = yield* Effect.promise(() => webRoot())
      // Legacy transcripts on this database are copied to V2 before the server answers: a Session is eligible only
      // while it has no V2 message, so a prompt reaching an old Session first would skip its history forever.
      const importLegacy = Effect.gen(function* () {
        const connection = yield* Database.Service
        const imported = yield* SessionV2.SessionLegacyImport.run(connection.db)
        if (imported > 0) console.log(`imported ${imported} legacy session transcripts`)
      })
      yield* (database
        ? importLegacy.pipe(Effect.provideService(Database.Service, database))
        : importLegacy.pipe(Effect.provide(AppNodeBuilder.build(LayerNode.group([Database.node]))))
      ).pipe(Effect.catchCause((cause) => Effect.logError("legacy session import failed", cause)))
      input.desktopStartupTrace?.("legacy-import-complete")
      const allowedHosts = listenerHosts(input.hostname, input.allowedHosts)
      const bindHost = httpExtensions && input.hostname === "localhost" ? "127.0.0.1" : input.hostname
      const privateExtension = privateActivity?.extension
      const host = yield* Effect.promise(() => hosts(artifact.provider, artifact.directories, artifact.registrations))
      input.desktopStartupTrace?.("http-build-start")
      const listening = yield* listen(bindHost, input.port, password, host, root, allowedHosts, input.cors,
        privateExtension ? [...(httpExtensions ?? []), privateExtension] : httpExtensions, httpExtensions !== undefined, artifact.provider,
        databaseReplacements, input.desktopStartupTrace)
      input.desktopStartupTrace?.("listener-ready")
      const address = listening.address
      // Closing the server waits for every open connection, and the event stream never ends on its own. Scope
      // finalizers run in reverse, so this drops the connections before the server closes.
      yield* Effect.addFinalizer(() => Effect.sync(() => listening.server.closeAllConnections?.()))
      if (input.register) yield* daemon.register(address, Database.defaultFilename)
      console.log(`server listening on ${HttpServer.formatAddress(address)}`)
      if (input.onListening) yield* input.onListening(address, root)
      return yield* wait
    }))
  if (input.installation && Option.isSome(input.installation)) {
    // The explicit installation owns asynchronous cleanup, even when a signal arrives before bind.
    return yield* ServeShutdown.withSignals(process, process.platform, onSignal, start(Effect.never))
  }
  return yield* start(ServeShutdown.untilSignal(process, process.platform, (signal) => {
    onSignal(signal)
    // The desktop kills an ordinary serve child a few seconds after SIGTERM.
    setTimeout(() => process.exit(), SHUTDOWN_GRACE_MS).unref()
  }))
}, Effect.scoped)

/** Own installation acquisition and cleanup around the server startup and lifetime. */
export function withInstallation<A, E, R>(
  input: ServeInput,
  start: (extensions: readonly HttpExtension[] | undefined) => Effect.Effect<A, E, R>,
) {
  return Effect.scoped(Effect.gen(function* () {
    if (!input.installation || Option.isNone(input.installation)) return yield* start(undefined)
    if (!["127.0.0.1", "localhost", "::1"].includes(input.hostname)) {
      return yield* Effect.fail(new Error("Installation requires a loopback hostname (127.0.0.1, localhost or ::1)"))
    }
    if (Option.isNone(input.port) || !Number.isInteger(input.port.value) || input.port.value < 1 || input.port.value > 65_535) {
      return yield* Effect.fail(new Error("Installation requires an explicit port from 1 to 65535"))
    }
    const { InstallationHttp } = yield* Effect.promise(() => import("../../services/installation-http"))
    const origin = `http://${input.hostname === "::1" ? "[::1]" : input.hostname}:${input.port.value}`
    const loaded = yield* Effect.acquireRelease(
      InstallationHttp.load(input.installation.value, { origin }),
      (installation) => Effect.tryPromise({
        try: () => installation.dispose(),
        catch: () => new Error("Installation cleanup failed"),
      }).pipe(Effect.catch(() => Effect.logError("Installation cleanup failed"))),
    )
    return yield* start([loaded])
  }))
}

function listen(
  hostname: string,
  port: Option.Option<number>,
  password: string,
  host: Awaited<ReturnType<typeof hosts>>,
  root: string | undefined,
  allowedHosts: ReadonlyArray<string>,
  cors?: ReadonlyArray<string>,
  httpExtensions?: readonly HttpExtension[],
  installation = false,
  artifact?: CapabilityArtifacts.WorktreeProvider,
  databaseReplacements: LayerNode.Replacements = [],
  trace?: ServeInput["desktopStartupTrace"],
) {
  if (Option.isSome(port)) return bind(hostname, port.value, password, host, root, allowedHosts, cors, httpExtensions, installation, artifact, databaseReplacements, trace)
  const next = (port: number): ReturnType<typeof bind> =>
    bind(hostname, port, password, host, root, allowedHosts, cors, httpExtensions, installation, artifact, databaseReplacements, trace).pipe(
      Effect.catch((error) => (port === 65_535 || !addressInUse(error) ? Effect.fail(error) : next(port + 1))),
    )
  return next(4096)
}

function bind(
  hostname: string,
  port: number,
  password: string,
  host: Awaited<ReturnType<typeof hosts>>,
  root: string | undefined,
  allowedHosts: ReadonlyArray<string>,
  cors?: ReadonlyArray<string>,
  httpExtensions?: readonly HttpExtension[],
  installation = false,
  artifact?: CapabilityArtifacts.WorktreeProvider,
  databaseReplacements: LayerNode.Replacements = [],
  trace?: ServeInput["desktopStartupTrace"],
) {
  return Effect.gen(function* () {
    const server = yield* serveTransport(installation)
    if (trace) {
      const observeHealth: RequestListener = (request, response) => {
        if (request.method !== "GET" || request.url !== "/api/health") return
        trace("health-request-received")
        response.once("finish", () => {
          if (response.statusCode !== 200) return
          trace("authenticated-health-response")
          server.off("request", observeHealth)
        })
      }
      server.prependListener("request", observeHealth)
    }
    const contributions = databaseReplacements.length
      ? [...host, { id: "desktop-database", replacements: databaseReplacements }]
      : host
    const bootstrap = AppNodeBuilder.build(
      LayerNode.group([Credential.node, PermissionSaved.node, ClaudeCodeAccount.node]),
      databaseReplacements,
    )
    const authenticated = trace
      ? bootstrap.pipe(Layer.tap(() => Effect.sync(() => trace("http-auth-services-ready"))))
      : bootstrap
    return yield* Layer.build(
      HttpRouter.serve(createRoutes({ password, host: contributions, webRoot: root, cors, allowedHosts, httpExtensions, artifact }), {
        disableListenLog: true,
        disableLogger: true,
      }).pipe(
        Layer.provideMerge(NodeHttpServer.layer(() => server, { port, host: hostname })),
        Layer.provide(authenticated),
      ),
    ).pipe(Effect.map((context) => ({ address: Context.get(context, HttpServer.HttpServer).address, server })))
  })
}

/** Own connection teardown from the moment the transport starts listening. */
export function serveTransport(installation: boolean) {
  return Effect.gen(function* () {
    const server = createServer()
    if (installation) {
      // Bun can open the socket before reporting listening. Register cleanup before building the HTTP layer.
      yield* Effect.addFinalizer(() => Effect.sync(() => { server.closeAllConnections?.() }))
      const close = server.close.bind(server)
      server.close = (callback) => {
        const listening = server.listening
        server.closeAllConnections?.()
        // Bun closes the listener as part of closeAllConnections. Node still needs close().
        if (listening && !server.listening) {
          if (callback) queueMicrotask(() => callback())
          return server
        }
        return close(callback)
      }
    }
    return server
  })
}

// The Dock tools exist only when the desktop that owns this child handed it a Dock channel.
async function hosts(artifact: CapabilityArtifacts.WorktreeProvider | undefined, protectedDirectories: ReadonlySet<string>,
  registrations: readonly { directory: string; projectID: string; registrationID: string }[]) {
  if (!artifact) return ProductHost.contributions(AppDockSocket.fromEnv())
  const [{ CapabilityTools }, { Config }, { InstructionContext }, { MaestroArsenal }, { ToolRegistry }] = await Promise.all([
    import("@orchestra/core/capability/tools"),
    import("@orchestra/core/config"),
    import("@orchestra/core/instruction-context"),
    import("@orchestra/core/tool/maestro-arsenal"),
    import("@orchestra/core/tool/registry"),
  ])
  const profiled = MaestroArsenal.protectedRegistryNodes(registrations, (input) => artifact.authorize!(input))
  return [...ProductHost.contributions(AppDockSocket.fromEnv()), { id: "artifact-custody",
    replacements: [[CapabilityTools.node, CapabilityTools.makeNode({ worktree: artifact })] as const,
      [Config.node, Config.makeNode(protectedDirectories)] as const,
      [InstructionContext.node, InstructionContext.makeNode(protectedDirectories)] as const,
      [ToolRegistry.node, profiled.registry] as const, [ToolRegistry.toolsNode, profiled.tools] as const] }]

}

