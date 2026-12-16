import { expect, test } from "bun:test"
import { Cause, Effect, Exit, Schema } from "effect"
import { Entry, Match } from "@orchestra/schema/filesystem"
import { Plugin } from "@orchestra/schema/plugin"
import { ProjectCopy } from "@orchestra/core/project/copy"
import { Atlas } from "@orchestra/core/atlas"
import { FileSystem } from "@orchestra/core/filesystem"
import { PluginV2 } from "@orchestra/core/plugin"
import { ReviewAnalyze } from "@orchestra/core/review-toolkit/analyze"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionRecoveryControl } from "@orchestra/core/session"
import { SystemContext } from "@orchestra/core/system-context/index"
import { ToolSafety } from "@orchestra/core/tool-safety"
import { Unavailable } from "../src/atlas-error"
import { DirectoryUnavailableError } from "../src/project/copy-error"
import { Failed } from "../src/review-toolkit/analyze-contract"
import { SessionRecovery } from "../src/session/recovery"
import {
  combine,
  DuplicateKeyError,
  empty,
  initialize,
  InitializationBlocked,
  Key,
  make,
  reconcile,
  replace,
  Snapshot,
  SourceSnapshot,
  unavailable,
} from "../src/system-context/algebra"
import { SystemContextRegistry } from "../src/system-context/registry"
import { ToolSafetyContract } from "../src/tool-safety-contract"
import { ToolSafetyInspection } from "../src/tool-safety-inspection"

test("public domain facades preserve canonical schemas and error constructors", () => {
  expect(FileSystem.Entry).toBe(Entry)
  expect(FileSystem.Match).toBe(Match)
  expect(PluginV2.ID).toBe(Plugin.ID)
  expect(Atlas.Unavailable).toBe(Unavailable)
  expect(ProjectCopy.DirectoryUnavailableError).toBe(DirectoryUnavailableError)
  expect(ReviewAnalyze.Failed).toBe(Failed)
  expect(new Unavailable({ message: "unavailable" })).toBeInstanceOf(Atlas.Unavailable)
  expect(new DirectoryUnavailableError({ directory: AbsolutePath.make("/contract") })).toBeInstanceOf(
    ProjectCopy.DirectoryUnavailableError,
  )
  expect(new Failed({ reason: "unavailable" })).toBeInstanceOf(ReviewAnalyze.Failed)
})

test("the session control facade exposes only the canonical receipt reader from recovery", () => {
  expect(SessionRecoveryControl.recentToolReceipts).toBe(SessionRecovery.recentToolReceipts)
  expect(Object.keys(SessionRecoveryControl).filter((key) => Object.hasOwn(SessionRecovery, key))).toEqual([
    "recentToolReceipts",
  ])
})

test("SystemContext keeps its public namespace and canonical algebra", async () => {
  expect(Object.keys(SystemContext).sort()).toEqual([
    "DuplicateKeyError", "InitializationBlocked", "Key", "Snapshot", "SourceSnapshot", "SystemContext",
    "SystemContextRegistry", "combine", "empty", "initialize", "make", "reconcile", "replace", "unavailable",
  ].sort())
  expect(SystemContext.SystemContextRegistry).toBe(SystemContextRegistry)
  expect(SystemContext.SystemContext.combine).toBe(combine)
  expect(SystemContext.DuplicateKeyError).toBe(DuplicateKeyError)
  expect(SystemContext.InitializationBlocked).toBe(InitializationBlocked)
  expect(SystemContext.Key).toBe(Key)
  expect(SystemContext.Snapshot).toBe(Snapshot)
  expect(SystemContext.SourceSnapshot).toBe(SourceSnapshot)
  expect(SystemContext.empty).toBe(empty)
  expect(SystemContext.initialize).toBe(initialize)
  expect(SystemContext.make).toBe(make)
  expect(SystemContext.reconcile).toBe(reconcile)
  expect(SystemContext.replace).toBe(replace)
  expect(SystemContext.unavailable).toBe(unavailable)
  const source: SystemContext.Source<string> = {
    key: Key.make("core/boundary-identity"),
    codec: Schema.String,
    load: Effect.succeed("kept"),
    baseline: (value) => value,
    update: (_, value) => value,
  }
  const context: SystemContext.SystemContext = combine([make(source), empty])
  expect(await Effect.runPromise(SystemContext.initialize(context))).toEqual({
    baseline: "kept",
    snapshot: { "core/boundary-identity": { value: "kept" } },
  })
  const blocked = await Effect.runPromise(
    SystemContext.initialize(make({ ...source, load: Effect.succeed(unavailable) })).pipe(Effect.flip),
  )
  expect(blocked).toBeInstanceOf(InitializationBlocked)
})

test("ToolSafety contracts share the public References and invocation cell", async () => {
  expect(ToolSafety.Denied).toBe(ToolSafetyContract.Denied)
  expect(ToolSafety.ShellReport).toBe(ToolSafetyContract.ShellReport)
  expect(ToolSafety.RuntimeProfile).toBe(ToolSafetyContract.RuntimeProfile)
  expect(ToolSafety.NativeContext).toBe(ToolSafetyContract.NativeContext)
  expect(ToolSafety.NativeHost).toBe(ToolSafetyContract.NativeHost)
  expect(ToolSafety.ProfileInvocation).toBe(ToolSafetyContract.ProfileInvocation)
  expect(ToolSafety.RuntimeProfileLoader).toBe(ToolSafetyContract.RuntimeProfileLoader)
  expect(ToolSafety.HookedCall).toBe(ToolSafetyContract.HookedCall)
  expect(ToolSafety.HostedHooks).toBe(ToolSafetyContract.HostedHooks)
  expect(ToolSafety.reportShell).toBe(ToolSafetyContract.reportShell)
  const profile: ToolSafety.Profile = { writeRoots: ["/contract"], requireSandbox: true }
  const placement = { directory: "/contract", projectID: "project" }
  const report: { fact?: ToolSafety.ShellFact } = {}
  const enforced: ToolSafety.ShellFact = { shellWrites: "enforced", shellSandbox: { kind: "srt" } }
  const unenforced: ToolSafety.ShellFact = { shellWrites: "unenforced", shellSandbox: { kind: "none" } }
  const observed = await Effect.runPromise(
    Effect.gen(function* () {
      expect(yield* ToolSafetyContract.RuntimeProfile).toBe(profile)
      expect(yield* ToolSafetyContract.NativeContext).toBe(placement)
      yield* ToolSafetyContract.reportShell(enforced)
      yield* ToolSafety.reportShell(unenforced)
      yield* ToolSafetyContract.reportShell(enforced)
      return yield* ToolSafetyContract.ShellReport
    }).pipe(
      Effect.provideService(ToolSafety.RuntimeProfile, profile),
      Effect.provideService(ToolSafety.NativeContext, placement),
      Effect.provideService(ToolSafety.ShellReport, report),
    ),
  )
  expect(observed).toBe(report)
  expect(report.fact).toBe(unenforced)
  expect(await Effect.runPromise(ToolSafetyContract.RuntimeProfile)).toBeUndefined()
  expect(await Effect.runPromise(ToolSafetyContract.ShellReport)).toBeUndefined()
})

test("ToolSafety inspection keeps canonical HOLD errors and interruption", async () => {
  expect(ToolSafety.inspect).toBe(ToolSafetyInspection.inspect)
  expect(ToolSafety.sanitizeFailure).toBe(ToolSafetyInspection.sanitizeFailure)
  const held = await Effect.runPromise(
    ToolSafety.inspect(`token ${"gh" + "p_" + "y".repeat(40)}`).pipe(Effect.flip),
  )
  expect(held).toBeInstanceOf(ToolSafetyContract.Denied)
  expect(held.reason).toBe("recognized-secret-output")
  expect(held.message.startsWith("Tool safety HOLD: recognized-secret-output")).toBe(true)
  const failure = new Error("ordinary failure")
  expect(await Effect.runPromise(
    ToolSafety.sanitizeFailure(Effect.fail(failure)).pipe(Effect.flip),
  )).toBe(failure)
  const interrupted = await Effect.runPromise(
    Effect.exit(ToolSafety.sanitizeFailure(Effect.interrupt)),
  )
  expect(Exit.isFailure(interrupted) && Cause.hasInterrupts(interrupted.cause)).toBe(true)
})
