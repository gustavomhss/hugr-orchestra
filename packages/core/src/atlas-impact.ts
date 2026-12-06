export * as AtlasImpact from "./atlas-impact"

import { compareWorkspaceImpact } from "@orchestra/atlas-boundary/surface"
import type { AtlasImpactIndexRequest, AtlasImpactIndexRun } from "@orchestra/atlas-boundary/surface"
import type { AtlasImpactInput, AtlasImpactResult } from "@orchestra/schema/atlas-impact"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { Unavailable } from "./atlas-error"
import { attachImpactDependencies } from "./atlas-impact-dependencies"
import { attachImpactHistory } from "./atlas-impact-history"
import { hostStore } from "./atlas-host-store"
import type { AtlasWorkspace } from "./atlas-workspace"
import type { Npm } from "./npm"
import type { AppProcess } from "./process"

type Dependencies = { readonly npm: Npm.Interface; readonly processes: AppProcess.Interface }
const Packages: Readonly<Record<string, string>> = {
  "scip-typescript": "@sourcegraph/scip-typescript",
  "scip-python": "@sourcegraph/scip-python",
}

/** The host executes only the native pinned indexer plans in throwaway revision checkouts. */
export const run = Effect.fn("AtlasImpact.run")(function* (
  dependencies: Dependencies,
  root: string,
  binding: AtlasWorkspace.Binding,
  input: AtlasImpactInput,
) {
  const result: AtlasImpactResult = yield* Effect.tryPromise({
    try: (signal) =>
      compareWorkspaceImpact(root, input, {
        projectId: binding.projectId,
        accessContextId: binding.accessContextId,
        indexRevision: (request) => Effect.runPromise(indexRevision(dependencies, root, request), { signal }),
      }),
    catch: (error) =>
      new Unavailable({ message: error instanceof Error ? error.message : "Atlas comparison unavailable" }),
  })
  if (result.state !== "ok") return result
  const history = yield* hostStore(binding).history()
  return attachImpactHistory(result, binding, history)
})

const indexRevision = Effect.fn("AtlasImpact.indexRevision")(function* (
  dependencies: Dependencies,
  root: string,
  request: AtlasImpactIndexRequest,
) {
  const limitations = yield* Effect.sync(() => attachImpactDependencies(root, request))
  const runs: AtlasImpactIndexRun[] = []
  for (const plan of request.plans) {
    const pkg = Packages[plan.tool]
    if (!pkg) {
      runs.push({ ...plan, exitCode: null, reason: "indexer-unsupported", limitations })
      continue
    }
    const binary = yield* dependencies.npm
      .which(`${pkg}@${plan.version}`, plan.tool)
      .pipe(Effect.catch(() => Effect.succeed(undefined)))
    if (!binary) {
      runs.push({ ...plan, exitCode: null, reason: "indexer-unavailable", limitations })
      continue
    }
    const ran = yield* dependencies.processes
      .run(
        ChildProcess.make(process.execPath, [binary, ...plan.arguments], {
          cwd: request.directory,
          env: { BUN_BE_BUN: "1" },
          extendEnv: true,
          stdin: "ignore",
        }),
        { timeout: "10 minutes", maxOutputBytes: 1_000_000, maxErrorBytes: 64_000 },
      )
      .pipe(
        Effect.map((value) => ({
          exitCode: value.exitCode,
          reason: value.exitCode === 0 ? null : "indexer-process-failed",
        })),
        Effect.catch(() => Effect.succeed({ exitCode: null, reason: "indexer-process-unavailable" })),
      )
    runs.push({ ...plan, ...ran, limitations })
  }
  return runs
})
