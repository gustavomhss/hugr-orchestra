import { expect, test } from "bun:test"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { publishTerritoryCatalog } from "@orchestra/atlas-boundary"
import { materializeStaticOwnSnapshot, parseOwnSnapshot } from "@orchestra/atlas-boundary/materialize"
import { AgentV2 } from "@orchestra/core/agent"
import { Config } from "@orchestra/core/config"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { GitCli } from "@orchestra/core/git-cli"
import { PermissionV2 } from "@orchestra/core/permission"
import { Project } from "@orchestra/core/project"
import { AbsolutePath } from "@orchestra/core/schema"
import { SessionStore, SessionV2 } from "@orchestra/core/session"
import { SessionMessage } from "@orchestra/core/session/message"
import { SkillV2 } from "@orchestra/core/skill"
import { ToolRegistry } from "@orchestra/core/tool/registry"
import { ToolOutputStore } from "@orchestra/core/tool-output-store"
import { DateTime, Effect, Layer } from "effect"
import { expectSpawn } from "../../../../packages/core/test/fixture/omni-expect"
import { MaestroSeats } from "../src/v2/seats-service"
import { MaestroAtlasToolV2 } from "../src/v2/tools/atlas"
import { anchor, helper, testAnchor, verifyAtlasClosure } from "./fixture/verify-sol-atlas-closure"
import { verifyAtlasLanding } from "./fixture/verify-sol-atlas-landing"

test("synthetic SOL Atlas closure binds exact qualified source, test and helper blobs at the landing", async () => {
  expectSpawn(import.meta.path)
  const directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "maestro-atlas-closure-")))
  try {
    const projectID = Project.ID.make("prj_atlas_closure")
    const sessionID = SessionV2.ID.make("ses_atlas_closure")
    const git = (...args: string[]) =>
      Effect.gen(function* () {
        const cli = yield* GitCli.Service
        const result = yield* cli.run(
          ["-c", "user.email=atlas@example.com", "-c", "user.name=Atlas", "-c", "commit.gpgsign=false", ...args],
          { cwd: directory },
        )
        if (result.exitCode !== 0 || result.truncated)
          throw new Error(`git ${args.join(" ")}: ${result.stderr.toString()}`)
        return result.text().trim()
      })

    await fs.mkdir(path.dirname(path.join(directory, anchor)), { recursive: true })
    await fs.mkdir(path.dirname(path.join(directory, testAnchor)), { recursive: true })
    await Bun.write(path.join(directory, anchor), "export const diagnostic = 'before'\n")
    await Bun.write(
      path.join(directory, helper),
      "export const isRecord = (value) => !!value && typeof value === 'object'\n",
    )
    await Bun.write(path.join(directory, testAnchor), "// Synthetic qualified regression fixture.\n")
    const landing = await Effect.runPromise(
      Effect.gen(function* () {
        yield* git("init", "-q")
        yield* git("add", "--", anchor, testAnchor, helper)
        yield* git("commit", "-q", "-m", "baseline fixture")
        const baselineBlob = yield* git("rev-parse", "--verify", `HEAD:${anchor}`)
        yield* Effect.promise(() => Bun.write(path.join(directory, anchor), "export const diagnostic = 'changed'\n"))
        yield* git("add", "--", anchor, testAnchor, helper)
        yield* git("commit", "-q", "-m", "changed source fixture")
        const ancestor = yield* git("rev-parse", "--verify", "HEAD^{commit}")
        const ancestorBlob = yield* git("rev-parse", "--verify", `HEAD:${anchor}`)
        const qualifiedHelperBlob = yield* git("rev-parse", "--verify", `HEAD:${helper}`)
        const qualifiedTestBlob = yield* git("rev-parse", "--verify", `HEAD:${testAnchor}`)
        yield* git("commit", "--allow-empty", "-q", "-m", "landed source fixture")
        const landedRevision = yield* git("rev-parse", "--verify", "HEAD^{commit}")
        const landedBlob = yield* git("rev-parse", "--verify", `${landedRevision}:${anchor}`)
        yield* git("merge-base", "--is-ancestor", ancestor, landedRevision)
        return {
          ancestor,
          ancestorBlob,
          baselineBlob,
          landedRevision,
          landedBlob,
          qualifiedHelperBlob,
          qualifiedTestBlob,
          landedHelperBlob: qualifiedHelperBlob,
        }
      }).pipe(Effect.provide(AppNodeBuilder.build(GitCli.node) as Layer.Layer<GitCli.Service>)),
    )
    expect(landing.ancestor).not.toBe(landing.landedRevision)
    expect(landing.ancestorBlob).toBe(landing.landedBlob)
    expect(landing.baselineBlob).not.toBe(landing.landedBlob)

    const layer = AppNodeBuilder.build(
      LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, MaestroAtlasToolV2.node]),
      [
        [PermissionV2.node, Layer.mock(PermissionV2.Service, { assert: () => Effect.void })],
        [SkillV2.node, Layer.mock(SkillV2.Service, { list: () => Effect.succeed([]) })],
        [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
        [MaestroSeats.node, Layer.succeed(MaestroSeats.Service, MaestroSeats.make(["maestro"]))],
        [AgentV2.node, Layer.mock(AgentV2.Service, { get: (id) => Effect.succeed(AgentV2.Info.empty(id)) })],
        [
          SessionStore.node,
          Layer.mock(SessionStore.Service, {
            get: (id) =>
              Effect.succeed(
                id === sessionID
                  ? SessionV2.Info.make({
                      id: sessionID,
                      projectID,
                      title: "atlas closure fixture",
                      cost: 0,
                      tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
                      time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
                      location: { directory: AbsolutePath.make(directory) },
                    })
                  : undefined,
              ),
          }),
        ],
        [
          Config.node,
          Layer.mock(Config.Service, {
            entries: () =>
              Effect.succeed([
                new Config.Document({
                  type: "document",
                  info: new Config.Info({ maestro: { atlas: { projectID, directory: "." } } }),
                }),
              ]),
          }),
        ],
      ],
    ) as Layer.Layer<ToolRegistry.Service>

    const read = (callID: string) =>
      Effect.runPromise(
        Effect.gen(function* () {
          const registry = yield* ToolRegistry.Service
          const materialized = yield* registry.materialize()
          const settled = yield* materialized.settle({
            sessionID,
            agent: AgentV2.defaultID,
            assistantMessageID: SessionMessage.ID.make(`msg_atlas_closure_${callID}`),
            call: {
              type: "tool-call",
              id: callID,
              name: "atlas_context",
              input: { action: "unit", unit: anchor },
            },
          })
          if (settled.result.type !== "text") throw new Error("Native Atlas fixture did not return a unit")
          return {
            body: JSON.parse(String(settled.result.value)),
            receipt: (settled.output?.structured as { atlasContext?: unknown } | undefined)?.atlasContext,
          }
        }).pipe(Effect.scoped, Effect.provide(layer)),
      )

    await Bun.write(
      path.join(directory, "TERRITORY-CATALOG.json"),
      JSON.stringify(
        publishTerritoryCatalog(projectID, [{ name: "tui", owner: "backend", tier: "T1", globs: ["packages/tui/**"] }]),
      ),
    )
    const sourceBlobs = {
      [anchor]: landing.landedBlob,
      [testAnchor]: landing.qualifiedTestBlob,
      [helper]: landing.qualifiedHelperBlob,
    }
    await publishSnapshot(directory, landing.ancestor, sourceBlobs)
    const ancestorRead = await read("same_blob_ancestor")
    expect(ancestorRead.body).toMatchObject({
      sourceRevision: landing.ancestor,
      receipt: { sourceRevision: landing.ancestor, sourceBlobs: { [anchor]: landing.landedBlob } },
      coverage: {
        state: "complete",
        graphCoverage: "COMPLETE",
        freshness: "FRESH",
        currentBlobsChecked: true,
        truncated: false,
      },
    })
    const expected = { projectID, ...landing }
    expect(verifyAtlasClosure(expected, ancestorRead)).toEqual({
      status: "HOLD",
      reason: "source-revision-is-not-exact-landing",
    })

    await publishSnapshot(directory, landing.landedRevision, sourceBlobs)
    const landedRead = await read("exact_landing")
    expect(verifyAtlasClosure(expected, landedRead)).toMatchObject({
      status: "PASS",
      sourceRevision: landing.landedRevision,
      sourceBlob: landing.landedBlob,
      receiptHash: landedRead.body.receiptHash,
    })
    expect(landedRead.body.sourceIdentity).not.toBe(ancestorRead.body.sourceIdentity)
    const verifyLanding = (landedRevision: string, native: unknown) =>
      Effect.runPromise(
        Effect.gen(function* () {
          const cli = yield* GitCli.Service
          return yield* verifyAtlasLanding(
            cli,
            {
              directory,
              projectID,
              candidateSource: landing.ancestor,
              landedRevision,
              baselineBlob: landing.baselineBlob,
            },
            native,
          )
        }).pipe(Effect.provide(AppNodeBuilder.build(GitCli.node) as Layer.Layer<GitCli.Service>)),
      )
    expect(await verifyLanding(landing.landedRevision, ancestorRead)).toEqual({
      status: "HOLD",
      reason: "source-revision-is-not-exact-landing",
    })
    expect(await verifyLanding(landing.landedRevision, landedRead)).toMatchObject({
      status: "PASS",
      sourceRevision: landing.landedRevision,
      helperBlob: landing.qualifiedHelperBlob,
    })
    expect(
      verifyAtlasClosure(expected, {
        ...landedRead,
        body: {
          ...landedRead.body,
          receipt: { ...landedRead.body.receipt, sourceBlobs: { [anchor]: landing.landedBlob } },
        },
      }),
    ).toEqual({ status: "HOLD", reason: "helper-blob-is-not-qualified-blob" })

    // Keep candidateSource fixed. Only the helper changes in the landing, with fresh exact-revision Atlas evidence.
    await Bun.write(
      path.join(directory, helper),
      "export const isRecord = (value) => !!value && Object.getPrototypeOf(value) === Object.prototype\n",
    )
    const drift = await Effect.runPromise(
      Effect.gen(function* () {
        yield* git("add", "--", helper)
        yield* git("commit", "-q", "-m", "synthetic helper-only landing drift")
        return {
          revision: yield* git("rev-parse", "--verify", "HEAD^{commit}"),
          source: yield* git("rev-parse", "--verify", `HEAD:${anchor}`),
          test: yield* git("rev-parse", "--verify", `HEAD:${testAnchor}`),
          helper: yield* git("rev-parse", "--verify", `HEAD:${helper}`),
        }
      }).pipe(Effect.provide(AppNodeBuilder.build(GitCli.node) as Layer.Layer<GitCli.Service>)),
    )
    expect(drift.source).toBe(landing.landedBlob)
    expect(drift.test).toBe(landing.qualifiedTestBlob)
    expect(drift.helper).not.toBe(landing.qualifiedHelperBlob)
    await publishSnapshot(directory, drift.revision, { ...sourceBlobs, [helper]: drift.helper })
    const driftRead = await read("fresh_helper_drift")
    expect(driftRead.body).toMatchObject({
      sourceRevision: drift.revision,
      receipt: { sourceRevision: drift.revision, sourceBlobs: { ...sourceBlobs, [helper]: drift.helper } },
      coverage: { freshness: "FRESH", currentBlobsChecked: true },
    })
    expect(await verifyLanding(drift.revision, driftRead)).toEqual({
      status: "HOLD",
      reason: "helper-blob-is-not-qualified-blob",
    })
  } finally {
    await fs.rm(directory, { force: true, recursive: true })
  }
})

async function publishSnapshot(directory: string, sourceRevision: string, sourceBlobs: Record<string, string>) {
  const snapshot = parseOwnSnapshot(
    JSON.stringify({
      schemaVersion: 1,
      snapshot: "sol-closure-fixture",
      sourceRevision,
      units: [
        {
          unit: { level: "module", id: anchor, grounding: sourceBlobs[anchor] },
          sourceBlobs,
          pack: {
            unit: "TUI diagnostic fixture.",
            invariants: [
              { nodeId: "sol:diagnostic", tier: "T1", claim: "Diagnostics are deterministic.", freshness: "FRESH" },
            ],
            shape: { contents: [anchor], owner: "backend", tier: "T1" },
            edges: { dependents: [], dependencies: [] },
            gotchas: [],
            memory: null,
            drill: { finer: [], refresh: { pull: `poke:${anchor}` }, complement: { pull: `relate:${anchor}` } },
            grounding: { source: "tree" },
            tokenEstimate: 20,
            manifest: { pointers: [], truncated: false },
            pullReachable: [],
            advisory: [],
            advisoryDropped: 0,
          },
        },
      ],
    }),
  )
  if (!snapshot) throw new Error("Atlas closure snapshot is invalid")
  const output = materializeStaticOwnSnapshot(snapshot)
  await Bun.write(path.join(directory, "OWN-SNAPSHOT.json"), JSON.stringify(snapshot))
  await Promise.all(
    [...output.skills, output.coverage].map(async (file) => {
      const destination = path.join(directory, file.path)
      await fs.mkdir(path.dirname(destination), { recursive: true })
      await Bun.write(destination, file.content)
    }),
  )
}
