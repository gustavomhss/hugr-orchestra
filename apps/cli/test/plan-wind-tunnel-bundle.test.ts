import { expect } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { Effect, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { AppProcess } from "@orchestra/core/process"
import { expectSpawn } from "@orchestra/core/test/fixture/omni-expect"
import { testEffect } from "@orchestra/core/test/lib/effect"
import { seatSkillsFiles } from "@orchestra/maestro/seat-skills-module"
import { Seats } from "@orchestra/maestro/seats"

const it = testEffect(LayerNode.compile(AppProcess.node))
const leaf = "archie-plan/wind-tunnel/SKILL.md"

// Exercise the standalone CLI's embedded skill map and split Bun ESM loading seam.
// This is not the release executable, a model turn or a grant of Task authority.
it.live("the planning bundle extracts the shipped skill and executes its lazy handler outside the checkout", () =>
  Effect.gen(function* () {
    const app = yield* AppProcess.Service
    const dir = yield* Effect.acquireRelease(
      Effect.promise(() => fs.mkdtemp(path.join(os.tmpdir(), "planning-bundle-"))),
      (root) => Effect.promise(() => fs.rm(root, { recursive: true, force: true })),
    )
    const cwd = path.resolve(import.meta.dir, "..")
    const outdir = path.join(dir, "dist")
    const relative = path.relative(path.resolve(cwd, "../.."), outdir)
    expect(relative.startsWith(".." + path.sep) || path.isAbsolute(relative)).toBe(true)
    const build = path.join(dir, "build.ts")
    const entry = "planning-proof.ts"
    const modulePath = (name: string) => JSON.stringify(Bun.resolveSync(name, cwd).replaceAll("\\", "/"))
    const files = yield* Effect.promise(() => seatSkillsFiles())
    const config: Bun.BuildConfig = {
      target: "bun",
      format: "esm",
      minify: true,
      splitting: true,
      naming: { entry: "[name].js" },
      tsconfig: path.join(cwd, "tsconfig.json"),
      external: ["node-gyp"],
      entrypoints: [entry],
      outdir,
      metafile: true,
      define: { ORCHESTRA_SEAT_SKILLS_EMBEDDED: "true" },
      files: {
        ...files,
        [entry]: `
          import path from "node:path"
          import { SeatSkillRoot } from ${modulePath("@orchestra/maestro/seat-skill-root")}
          import { Seats } from ${modulePath("@orchestra/maestro/seats")}
          import { loadArsenal } from ${modulePath("@orchestra/core/tool/maestro-arsenal-omni")}

          const leaf = ${JSON.stringify(leaf)}
          if (await Bun.file(path.join(Seats.skillSource("archie"), leaf)).exists())
            throw new Error("Authored skill source is visible")
          const root = SeatSkillRoot.roots.archie
          const content = await Bun.file(path.join(root, leaf)).text()
          const { Arsenal } = await loadArsenal()
          const name = "plan-wind-tunnel"
          const descriptor = await Arsenal.describe(name)
          const result = await Arsenal.execute(name, {
            graph: { coverage: "partial", nodes: [
              { id: "quote", depends_on: ["rate"] },
              { id: "rate", depends_on: [] },
              { id: "help", depends_on: [] },
            ] },
            scenarios: [{ id: "change", seeds: ["rate"] }],
          })
          if (result.isError) throw new Error(result.content[0].text)
          const step = { id: "plan", depends_on: [], fingerprint: "a".repeat(64) }
          const item = { id: "AC-1", source: "spec:1", instruction: "Retain exact cents.", test: "node smoke.mjs" }
          const native = async (operation, arguments_) => {
            const meta = await Arsenal.describe(operation)
            if (meta.effects.length) throw new Error(operation + " is not pure")
            const receipt = await Arsenal.execute(operation, arguments_)
            if (receipt.isError) throw new Error(operation + ": " + receipt.content[0].text)
            return JSON.parse(receipt.content[0].text)
          }
          const diff = await native("plan-revision-diff", {
            baseline: { revision: "before", coverage: "complete", nodes: [step] },
            candidate: { revision: "after", coverage: "complete", nodes: [{ ...step, fingerprint: "b".repeat(64) }] },
          })
          const handoff = await native("plan-handoff", {
            target: "task", coverage: "complete", baselineSha: "a".repeat(40),
            goal: "Retain cents.", exclusions: "No API changes.", reads: ["smoke.mjs"], writes: ["ledger.mjs"],
            items: [item],
            slices: [{ id: "plan", title: "Fix rounding", reads: ["smoke.mjs"], writes: ["ledger.mjs"],
              covers: ["AC-1"], inputs: [], output: { id: "rows", description: "Corrected rows" }, stop: "Report evidence." }],
          })
          const proof = await native("plan-proof-map", {
            target: "task", coverage: "complete", artifact: handoff.artifact,
            expectedSha256: handoff.sha256, items: [{ id: item.id, test: item.test }], links: handoff.links,
          })
          const alternatives = await native("plan-option-core", {
            revision: "draft", coverage: "complete", items: [{ id: "AC-1", source: "spec:1" }],
            options: [
              { id: "replay", artifactSha256: "a".repeat(64), cells: [{ item: "AC-1", state: "violates", ref: "case:rounding" }] },
              { id: "approximate", artifactSha256: "b".repeat(64), cells: [{ item: "AC-1", state: "violates", ref: "case:minor-units" }] },
            ],
          })
          console.log(JSON.stringify({ content, effects: descriptor.effects, report: JSON.parse(result.content[0].text),
            companion: { direct: diff.direct, proposed: handoff.scope, identity: proof.identity, evidence: proof.rows,
              alternatives: { status: alternatives.status, core: alternatives.core } } }))
        `,
      },
    }
    // A separate builder process keeps Bun's virtual file resolver out of the test and probe processes.
    yield* Effect.promise(() => Bun.write(build, `
      const built = await Bun.build(${JSON.stringify(config)})
      if (!built.success) throw new Error(built.logs.join("\\n"))
      if (!Object.keys(built.metafile.inputs).some(key => key.replaceAll("\\\\", "/").endsWith("tools/plan-wind-tunnel.ts")))
        throw new Error("The production handler was not included in the bundle")
    `))
    const limits = { timeout: "30 seconds", maxOutputBytes: 65536, maxErrorBytes: 65536, requireCompleteOutput: true } as const
    expectSpawn(import.meta.path)
    yield* app.run(ChildProcess.make(process.execPath, [build], { cwd }), limits).pipe(Effect.flatMap(AppProcess.requireSuccess))
    const result = yield* app.run(ChildProcess.make(process.execPath, ["--no-install", "planning-proof.js"], {
      cwd: outdir,
      env: {
        HOME: dir,
        XDG_CACHE_HOME: path.join(dir, "cache"),
        XDG_DATA_HOME: path.join(dir, "data"),
        XDG_STATE_HOME: path.join(dir, "state"),
        XDG_CONFIG_HOME: path.join(dir, "config"),
      },
    }), limits).pipe(Effect.flatMap(AppProcess.requireSuccess))
    const content = yield* Effect.promise(() => Bun.file(path.join(Seats.skillSource("archie"), leaf)).text())
    expect(content).toContain("plan-wind-tunnel")
    expect(Schema.decodeUnknownSync(Schema.UnknownFromJsonString)(result.stdout.toString())).toEqual({
      content,
      effects: [],
      companion: {
        direct: [{ id: "plan", reasons: ["fingerprint"] }],
        proposed: "proposal-only", identity: "matched",
        alternatives: { status: "all-blocked", core: ["AC-1"] },
        evidence: [{ id: "AC-1", instruction: "quoted", oracle: "quoted" }],
      },
      report: {
        scope: "declared-graph",
        coverage: "partial",
        scenarios: [{
          id: "change",
          direct: ["rate"],
          transitive: [{ id: "quote", via: "rate", depth: 1 }],
          unaffected: [],
          unknown: ["help"],
        }],
      },
    })
  }), 90_000)
