import { expect, test } from "bun:test"
import { AbsolutePath } from "@orchestra/schema/schema"
import { Effect } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { Atlas, AtlasHost } from "../src/atlas"
import { LayerNode } from "../src/effect/layer-node"
import { Npm } from "../src/npm"
import { AppProcess } from "../src/process"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"

test("a fresh project's first Atlas read maps the Git index without installing a store", async () => {
  expectSpawn(import.meta.path)
  await using checkout = await tmpdir()
  await using data = await tmpdir()
  await mkdir(path.join(checkout.path, "src"))
  await writeFile(path.join(checkout.path, "src/value.ts"), "export const value = 42\n")
  await writeFile(path.join(checkout.path, "local-only.ts"), "export const privateValue = 0\n")

  await Effect.runPromise(Effect.gen(function* () {
    const npm = yield* Npm.Service
    const processes = yield* AppProcess.Service
    const atlas = Atlas.open({ npm, processes }, checkout.path, "bootstrap-test")
    const git = (...args: string[]) => processes.run(ChildProcess.make("git", args, { cwd: checkout.path })).pipe(
      Effect.flatMap(AppProcess.requireSuccess),
      Effect.map((result) => result.stdout.toString("utf8").trim()),
    )

    expect(yield* atlas.snapshot()).toEqual({ state: "empty" })
    yield* Effect.promise(() => writeFile(path.join(checkout.path, ".git"), "malformed repository file\n"))
    expect(yield* atlas.snapshot()).toEqual({ state: "empty" })
    yield* Effect.promise(() => rm(path.join(checkout.path, ".git")))
    yield* git("init", "-q")
    expect(yield* atlas.snapshot()).toEqual({ state: "empty" })
    yield* git("add", "--", "src/value.ts")
    const indexPath = path.join(checkout.path, ".git", "index")
    const stagedIndex = yield* Effect.promise(() => readFile(indexPath))

    // Age Bun's Windows synchronous spawn clock beyond the read deadline, as on the first open after onboarding.
    if (process.platform === "win32") yield* Effect.sleep("2250 millis")
    const first = yield* atlas.snapshot()
    if (first.state !== "ok") throw new Error("Fresh Atlas project has no structural catalog")
    expect(first.catalog.nodes.map((node) => node.id)).toEqual([".", "src", "src/value.ts"])
    expect(first.catalog.nodes.at(-1)).toMatchObject({ id: "src/value.ts", tracked: true, indexed: false })
    expect(first.catalog.edges).toContainEqual({ from: "src", to: "src/value.ts", relation: "contains", source: "git-index" })
    expect(first.catalog.coverage.classification).toBe("partial")
    expect(first.readManifest.code).toMatchObject({ revision: null, enumeration: "complete", workingTreeConsumed: false })
    expect(first.readManifest.consistency.limitations).toContain("atlas-store-missing")
    expect(first.readManifest.policy?.accessContextId).toBe("project:bootstrap-test:local-project-read")
    expect(first.scip).toBe(false)
    expect(first.facts).toEqual([])
    expect(yield* atlas.snapshot()).toEqual(first)
    expect(yield* atlas.health()).toEqual({ state: "empty" })
    expect(yield* atlas.review()).toEqual({ state: "empty" })
    expect(yield* atlas.draft({ anchor: "src/value.ts", slot: "invariant", claim: "value is 42" })).toEqual({ state: "empty" })
    const forbidden = () => Effect.die(new Error("Structural reads must not access agents or sessions"))
    const host = AtlasHost.open({
      atlas,
      agents: { get: forbidden },
      sessions: { create: forbidden, get: forbidden, messages: forbidden, prompt: forbidden },
    }, {
      root: checkout.path,
      data: data.path,
      projectId: "bootstrap-test",
      accessContextId: "project:bootstrap-test:local-project-read",
      location: { directory: AbsolutePath.make(checkout.path) },
    })
    expect(yield* host.prepare({ kind: "context", member: "backend", scope: "src", expectedManifestId: first.readManifest.manifestId }))
      .toMatchObject({ state: "blocked", reason: "store-unavailable" })
    expect(yield* Effect.promise(() => readFile(indexPath))).toEqual(stagedIndex)
    expect((yield* Effect.promise(() => readdir(checkout.path))).sort()).toEqual([".git", "local-only.ts", "src"])
  }).pipe(Effect.provide(LayerNode.compile(LayerNode.group([Npm.node, AppProcess.node]))), Effect.scoped))
}, 30_000)
