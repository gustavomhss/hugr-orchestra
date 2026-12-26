export * as ToolSafety from "./tool-safety"

import path from "path"
import { Cause, Context, Effect, Exit, Layer, Option, Result } from "effect"
import { makeLocationNode } from "./effect/app-node"
import { FSUtil } from "./fs-util"
import { Patch } from "./patch"
import { ToolSafetyCommands } from "./tool-safety-commands"
import { ToolSafetyGit } from "./tool-safety-git"
import { AppProcess } from "./process"
import { Global } from "./global"
import { LayerNode } from "./effect/layer-node"
import type { RelayHook } from "@orchestra/schema/relay-hook"
import type { ToolOutput, ToolResultValue } from "@orchestra/llm"
import { ToolSafetyHooks } from "./tool-safety-hooks"
import {
  Denied,
  HookedCall,
  HostedHooks,
  NativeContext,
  NativeHost,
  ProfileInvocation,
  RuntimeProfile,
  RuntimeProfileLoader,
  ShellReport,
  worse,
  type Invocation,
  type Profile,
  type SessionEvent,
  type ShellFact,
} from "./tool-safety-contract"
import { inspect, sanitizeFailure } from "./tool-safety-inspection"

export {
  Denied,
  HookedCall,
  HostedHooks,
  NativeContext,
  NativeHost,
  ProfileInvocation,
  RuntimeProfile,
  RuntimeProfileLoader,
  ShellReport,
  reportShell,
  type Approval,
  type HostedCallHooks,
  type HostedOutcome,
  type Invocation,
  type Profile,
  type SessionEvent,
  type ShellFact,
} from "./tool-safety-contract"
export { inspect, sanitizeFailure } from "./tool-safety-inspection"

// Profiles a loader made only to carry hooks: to the native checks and to the tool they are no profile at all, as
// before any hook was installed.
const hookCarriers = new WeakSet<Profile>()

/** Attaches installed hooks to a loaded profile without making a profile where there was none. */
export const withHooks = (
  profile: Profile | undefined,
  hooks: ReadonlyArray<RelayHook.Install>,
): Profile | undefined => {
  if (hooks.length === 0) return profile
  const base = native(profile)
  if (base) return { ...base, hooks } satisfies Profile
  const carrier = { hooks } satisfies Profile
  hookCarriers.add(carrier)
  return carrier
}

// The profile the native checks and the tool see; hooks are ToolSafety.run's alone.
const native = (profile: Profile | undefined): Profile | undefined => {
  if (!profile?.hooks) return profile
  if (hookCarriers.has(profile)) return undefined
  return { ...profile, hooks: undefined }
}

// Process-local worst fact per Session, read by the backend work result. Bounded; the oldest Sessions drop first.
const shells = new Map<string, ShellFact>()
export const shellFact = (sessionID: string) => shells.get(sessionID)

/** Audit observations carry identities and outcomes only; they never grant execution authority. */
export type Observation = {
  readonly tool: string
  readonly sessionID: string
  readonly callID: string
  readonly directory?: string
  readonly projectID?: string
  readonly outcome: "started" | "success" | "failure" | "cancelled" | "held"
  readonly reason?: string
  readonly shellWrites?: ShellFact["shellWrites"]
  readonly shellSandbox?: ShellFact["shellSandbox"]
}

/** A settled native tool call as the registry returns it, after bounding and projection. */
export type Settlement = {
  readonly result: ToolResultValue
  readonly output?: ToolOutput
  readonly outputPaths?: ReadonlyArray<string>
}

export interface Interface {
  readonly before: (input: Invocation) => Effect.Effect<void, Denied>
  /** Check a result path under the active call's profile, without repeating its already requested approvals.
   * This grants no access; the native leaf must still evaluate read/external-directory permissions. */
  readonly readPath: (input: { readonly path: string; readonly directory?: string; readonly projectID?: string }) => Effect.Effect<void, Denied>
  readonly inspect: (output: unknown) => Effect.Effect<void, Denied>
  readonly run: <A, E, R>(
    input: Invocation,
    effect: Effect.Effect<A, E, R>,
    observe: (observation: Observation) => Effect.Effect<void>,
    outcome?: (value: A) => "success" | "failure" | "cancelled",
  ) => Effect.Effect<A, E | Denied, R>
  /**
   * Wraps one native tool call's settlement inside `run`, for a host that retains what a call returned (the research
   * seat's acquisition receipts). Absent, the settlement passes through.
   */
  readonly acquire?: <E, R>(input: Invocation, effect: Effect.Effect<Settlement, E, R>) => Effect.Effect<Settlement, E | Denied, R>
  /** Installed hooks on a Session event, over the profile loaded for it; only a `prompt` denial has an effect to stop. */
  readonly session: (input: SessionEvent) => Effect.Effect<ReadonlyArray<string>, Denied>
}

export class Service extends Context.Service<Service, Interface>()("@orchestra/ToolSafety") {}

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}

const contains = (root: string, target: string) => {
  const relative = path.relative(root, target)
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative))
}

export const make = Effect.gen(function* () {
  const fs = Option.getOrUndefined(yield* Effect.serviceOption(FSUtil.Service))
  const processService = Option.getOrUndefined(yield* Effect.serviceOption(AppProcess.Service))
  const global = Option.getOrUndefined(yield* Effect.serviceOption(Global.Service))
  // Hook services missing from a call's context are looked up where ToolSafety was built.
  const ambient = yield* Effect.context<never>()

  const canonical = (target: string): Effect.Effect<string, Denied> =>
    fs ? physical(fs, target) : Effect.fail(new Denied({ reason: "filesystem-acquisition" }))

  const checkPaths = Effect.fn("ToolSafety.checkPaths")(function* (input: {
    readonly directory: string
    readonly paths: readonly string[]
    readonly writing: boolean
    readonly reading: boolean
    readonly sourceRead: boolean
    readonly limit: unknown
  }, profile: Profile) {
    if (!fs) return yield* new Denied({ reason: "filesystem-acquisition" })
    const directory = yield* fs
      .realPath(input.directory)
      .pipe(Effect.mapError(() => new Denied({ reason: "binding-acquisition" })))
    yield* Effect.forEach(
      input.paths,
      (target) =>
        Effect.gen(function* () {
          const physical = yield* canonical(path.resolve(directory, target))
          const relative = path.relative(directory, physical).replaceAll("\\", "/")
          if (profile.neverTouch?.some((pattern) => fs.globMatch(pattern, relative) || fs.globMatch(pattern, physical)))
            return yield* new Denied({ reason: "project-never-touch" })
          const literalDenies = yield* Effect.forEach(
            (profile.neverTouch ?? []).filter((pattern) => !/[*?[]/.test(pattern)),
            (entry) => canonical(path.resolve(directory, entry)).pipe(Effect.map((entry) => contains(entry, physical))),
          )
          if (literalDenies.some(Boolean)) return yield* new Denied({ reason: "project-never-touch" })
          const matches = (entries: ReadonlyArray<string> = []) =>
            Effect.forEach(entries, (entry) =>
              canonical(path.resolve(directory, entry)).pipe(Effect.map((entry) => contains(entry, physical))),
            ).pipe(Effect.map((entries) => entries.some(Boolean)))
          if (input.writing) {
            if (profile.writeRoots !== undefined) {
              // A root may be a file or a path not created yet; it resolves through its nearest existing ancestor on
              // every call, so a root later replaced by a symlink is judged by where it points now.
              const roots = yield* Effect.forEach(profile.writeRoots, (root) =>
                canonical(path.resolve(directory, root)).pipe(
                  Effect.mapError(() => new Denied({ reason: "write-root-acquisition" })),
                ),
              )
              if (!roots.some((root) => contains(root, physical)))
                return yield* new Denied({ reason: "write-outside-physical-roots" })
            }
            if ((yield* matches(profile.protectedWrites)) && !(yield* matches(profile.allowedConfigEdits)))
              return yield* new Denied({ reason: "protected-instruction-or-config-write" })
            // Native leaf edit/external_directory permissions still decide authorization.
            if (!input.reading) return
          }
          if (yield* matches(profile.corpusFiles)) {
            const info = yield* fs
              .stat(physical)
              .pipe(Effect.mapError(() => new Denied({ reason: "corpus-stat-acquisition" })))
            if (info.type !== "File") return yield* new Denied({ reason: "corpus-not-file" })
            if (input.sourceRead || typeof input.limit !== "number" || !Number.isInteger(input.limit) || input.limit <= 0 || input.limit > 400)
              return yield* new Denied({ reason: "defense-corpus-bulk-read" })
          }
          if (yield* matches(profile.transcriptFiles)) {
            const cap = profile.maxTranscriptBytes ?? 400_000
            if (!Number.isSafeInteger(cap) || cap <= 0)
              return yield* new Denied({ reason: "invalid-transcript-budget" })
            const info = yield* fs
              .stat(physical)
              .pipe(Effect.mapError(() => new Denied({ reason: "transcript-stat-acquisition" })))
            if (info.type !== "File") return yield* new Denied({ reason: "transcript-not-file" })
            if (info.size > cap) return yield* new Denied({ reason: "transcript-context-budget" })
          }
        }),
      { discard: true },
    )
  })

  const readPath: Interface["readPath"] = (input) => Effect.gen(function* () {
    const profile = native(yield* RuntimeProfile)
    if (!profile) return
    if (!input.directory || !input.projectID) return yield* new Denied({ reason: "missing-native-binding" })
    yield* checkPaths({ directory: input.directory, paths: [input.path], writing: false,
      reading: true, sourceRead: true, limit: undefined }, profile)
  })

  const before = Effect.fn("ToolSafety.before")(function* (input: Invocation) {
    const args = record(input.args)
    const command = ToolSafetyCommands.command(input.tool, input.args)
    const policyCommand = command ? ToolSafetyCommands.commandForPolicy(command) : undefined
    if (policyCommand) {
      const reason = ToolSafetyCommands.reason(policyCommand)
      if (reason) return yield* new Denied({ reason })
    }
    const profile = native(yield* RuntimeProfile)
    if (policyCommand && /\bgit\b[^\n;&|]*\b(?:add|commit)\b/.test(policyCommand)) {
      if (!input.directory || !fs || !processService)
        return yield* new Denied({ reason: "git-hygiene-native-binding-missing" })
      yield* ToolSafetyGit.before({
        command: policyCommand,
        directory: input.directory,
        projectDirectory: input.projectDirectory,
        cwd: typeof args.workdir === "string" ? args.workdir : typeof args.cwd === "string" ? args.cwd : undefined,
        managedPaths: [
          ...(global
            ? [
                global.data,
                global.state,
                path.join(global.home, ".git-credentials"),
                path.join(global.home, ".npmrc"),
                path.join(global.home, ".aws"),
                path.join(global.home, ".ssh"),
              ]
            : []),
          ...(profile?.managedPaths ?? []),
        ],
        neverTouch: profile?.neverTouch,
      }).pipe(Effect.provideService(FSUtil.Service, fs), Effect.provideService(AppProcess.Service, processService))
    }
    if (!profile) return
    if (!input.directory || !input.projectID) return yield* new Denied({ reason: "missing-native-binding" })
    // Symbol edits acquire source to resolve the declaration, so both native read and write policy apply.
    const symbolEdit = input.tool === "edit" && typeof record(args.select).symbol === "string"
    const sourceRead = symbolEdit || input.tool === "lsp"
    const actions = command ? ToolSafetyCommands.actions(command) : sourceRead ? [input.tool, "read"] : [input.tool]
    const required = actions.filter((action) => profile.askBefore?.includes(action))
    if (required.length) {
      const hosted = yield* HostedHooks
      const host = yield* NativeHost
      const approve = hosted?.approve ?? host?.ask
      if (!approve) return yield* new Denied({ reason: "ask-before-native-binding-missing" })
      yield* Effect.forEach(
        required,
        (action) =>
          approve({
            action,
            resources: command ? [command] : [input.tool],
            invocation: input,
          }),
        { discard: true },
      )
    }
    if (profile.requireSandbox && command !== undefined && !["bash", "shell", "task", "process", "process_control"].includes(input.tool))
      return yield* new Denied({ reason: "required-process-sandbox-unbound" })

    const writing = ["write", "edit", "multiedit", "apply_patch"].includes(input.tool)
    const reading = input.tool === "read" || sourceRead
    if (!writing && !reading) return
    // Patch.parse is the grammar the apply_patch tools apply, so these are exactly the files a patch writes
    const paths =
      input.tool === "apply_patch"
        ? yield* Effect.try({
            try: () =>
              Patch.parse(typeof args.patchText === "string" ? args.patchText : "").flatMap((hunk) =>
                hunk.type === "update" && hunk.movePath ? [hunk.path, hunk.movePath] : [hunk.path],
              ),
            catch: () => new Denied({ reason: "invalid-patch-acquisition" }),
          })
        : [args.path, args.filePath].filter((path) => typeof path === "string")
    if (paths.length === 0) return yield* new Denied({ reason: "missing-native-path" })
    yield* checkPaths({ directory: input.directory, paths, writing, reading, sourceRead, limit: args.limit }, profile)
  })

  const run: Interface["run"] = (input, effect, observe, outcome) => {
    const observation = {
      tool: input.tool.slice(0, 128),
      sessionID: input.sessionID,
      callID: input.callID,
      directory: input.directory,
      projectID: input.projectID,
    }
    // Nested runs (the registry's durable observation inside the session's) share the outermost cell, so every
    // observation of the call carries the fact.
    const report: { cell: { fact?: ShellFact } } = { cell: {} }
    return Effect.gen(function* () {
      report.cell = (yield* ShellReport) ?? report.cell
      const loader = yield* RuntimeProfileLoader
      // Loaded once: the whole call, its after hooks included, keeps this snapshot even if hooks.json changes meanwhile.
      const loaded = loader ? yield* loader().pipe(Effect.provideService(ProfileInvocation, input.tool)) : yield* RuntimeProfile
      const profile = native(loaded)
      yield* before(input).pipe(Effect.provideService(RuntimeProfile, profile))
      const outer = yield* HookedCall
      const hosted = yield* HostedHooks
      const beforeHooks =
        loaded?.hooks && outer !== input.callID
          ? ToolSafetyHooks.before({ installs: loaded.hooks, call: input, profile, resolve: canonical, ambient })
          : Effect.succeed(undefined)
      const hooked = hosted ? undefined : yield* beforeHooks
      yield* observe({ ...observation, outcome: "started" })
      const ran = effect.pipe(
        Effect.provideService(RuntimeProfile, profile),
        Effect.provideService(
          NativeContext,
          input.directory ? { directory: input.directory, projectID: input.projectID } : undefined,
        ),
        Effect.provideService(ShellReport, report.cell),
        Effect.provideService(HookedCall, hooked ? input.callID : outer),
        sanitizeFailure,
      )
      if (hooked) {
        const value = yield* ToolSafetyHooks.failing(hooked, ran)
        return yield* ToolSafetyHooks.after(hooked, value, (outcome?.(value) ?? "success") === "success")
      }
      const value = yield* ran
      if (!hosted) return value
      // A hosted effect only prepares the engine's call, including its sandbox. Run before hooks once preparation succeeds.
      const prepared = yield* beforeHooks
      if (prepared) {
        const context = yield* Effect.context<never>()
        hosted.after = (outcome) =>
          ToolSafetyHooks.settle(prepared, outcome.succeeded, outcome.succeeded ? outcome.response : undefined).pipe(
            Effect.provideContext(context),
          )
      }
      return value
    }).pipe(
      Effect.onExit((exit) => {
        const shell = report.cell.fact
        if (shell) {
          const recorded = worse(shells.get(input.sessionID), shell)
          shells.delete(input.sessionID)
          shells.set(input.sessionID, recorded)
          if (shells.size > 1024) shells.delete(shells.keys().next().value!)
        }
        if (Exit.isSuccess(exit))
          return observe({ ...observation, ...shell, outcome: outcome?.(exit.value) ?? "success" })
        const error =
          Option.getOrUndefined(Cause.findErrorOption(exit.cause)) ??
          Result.getOrUndefined(Cause.findDefect(exit.cause))
        return observe({
          ...observation,
          ...shell,
          outcome: Cause.hasInterrupts(exit.cause) ? "cancelled" : error instanceof Denied ? "held" : "failure",
          ...(error instanceof Denied ? { reason: error.reason } : {}),
        })
      }),
    )
  }

  const session: Interface["session"] = (input) =>
    Effect.gen(function* () {
      const loader = yield* RuntimeProfileLoader
      // Profile loaders never read hooks from state inside the project, so that placement has no installs to fire:
      // only the host profile applies. Every other acquisition failure still refuses the event, and tool calls keep
      // refusing this placement.
      const loaded = loader
        ? yield* loader().pipe(
            Effect.catchIf(
              (error) => error.reason === "profile-state-inside-project",
              () => RuntimeProfile,
            ),
          )
        : yield* RuntimeProfile
      if (!loaded?.hooks) return []
      return yield* ToolSafetyHooks.session({ installs: loaded.hooks, event: input, profile: native(loaded), ambient })
    })

  return Service.of({ before, readPath, inspect, run, session })
})

export const node = makeLocationNode({
  service: Service,
  layer: Layer.effect(Service, make),
  deps: [FSUtil.node, AppProcess.node, Global.node],
})

/** Legacy plugin producer hook: call with its native Instance placement before def.execute, never model roots. */
export const beforeInvocation = (input: Invocation) =>
  Effect.gen(function* () {
    const safety = yield* make
    const loader = yield* RuntimeProfileLoader
    const profile = loader ? yield* loader() : yield* RuntimeProfile
    yield* safety.before(input).pipe(Effect.provideService(RuntimeProfile, profile))
  }).pipe(Effect.provide(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node, Global.node]))))

/**
 * `beforeInvocation`, then the installed hooks' `before`, over one profile snapshot, for a host whose call's before and
 * after are separate callbacks (Claude Code's PreToolUse and PostToolUse). Hand what it returns to
 * ToolSafetyHooks.settle once the call has ended; undefined when no install is enabled.
 */
export const beforeHooked = (input: Invocation) =>
  Effect.gen(function* () {
    const safety = yield* make
    const fs = yield* FSUtil.Service
    const loader = yield* RuntimeProfileLoader
    const loaded = loader ? yield* loader().pipe(Effect.provideService(ProfileInvocation, input.tool)) : yield* RuntimeProfile
    yield* safety.before(input).pipe(Effect.provideService(RuntimeProfile, loaded))
    if (!loaded?.hooks) return undefined
    return yield* ToolSafetyHooks.before({
      installs: loaded.hooks,
      call: input,
      profile: native(loaded),
      resolve: (target) => physical(fs, target),
      ambient: yield* Effect.context<never>(),
    })
  }).pipe(Effect.provide(LayerNode.compile(LayerNode.group([FSUtil.node, AppProcess.node, Global.node]))))

// The physical path of a target that may not exist yet: its nearest existing ancestor's, then the rest as written.
const physical = Effect.fnUntraced(function* (fs: FSUtil.Interface, target: string): Effect.fn.Return<string, Denied> {
  return yield* fs.realPath(target).pipe(
    Effect.catchReason("PlatformError", "NotFound", () =>
      Effect.gen(function* () {
        const parent = path.dirname(target)
        if (parent === target) return yield* new Denied({ reason: "path-acquisition-missing-root" })
        const anchor = yield* physical(fs, parent)
        const info = yield* fs.stat(anchor).pipe(
          Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(undefined)),
          Effect.mapError(() => new Denied({ reason: "path-acquisition-stat" })),
        )
        if (info && info.type !== "Directory") return yield* new Denied({ reason: "path-acquisition-non-directory" })
        // A dangling symlink is not missing: a write through it creates the file where it points.
        const link = yield* fs.readLink(target).pipe(Effect.orElseSucceed(() => undefined))
        if (link !== undefined) return yield* physical(fs, path.resolve(anchor, link))
        return path.join(anchor, path.basename(target))
      }),
    ),
    Effect.mapError((error) => (error instanceof Denied ? error : new Denied({ reason: "path-acquisition" }))),
  )
})
