import { afterAll, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import { createRequire } from "node:module"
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
import { AtlasKnowledge } from "@orchestra/schema/atlas-knowledge"
import { DateTime, Effect, Layer, Schema } from "effect"
import { expectSpawn } from "../../../../packages/core/test/fixture/omni-expect"
import { MaestroSeats } from "../src/v2/seats-service"
import { MaestroAtlasToolV2 } from "../src/v2/tools/atlas"

// Real checked-in product bytes and real Atlas boundary, Git, tool registry and reader. The disposable
// Git revision, non-authoritative territories, session, permissions and advisory candidates are fixtures.
// This is an executable review decision, not an inference run, published coverage or a ratification.
const repo = path.resolve(import.meta.dir, "../../../..")
const pilot: {
  readonly pilotPaths: readonly string[]
  readonly pilotSnapshot: (root: string, revision: string) => unknown
} = await import(path.join(repo, "modules/atlas/scripts/own-pilot.mjs"))
const projectID = Project.ID.make("prj_own_fixture")
const other = Project.ID.make("prj_unrelated")
const sessionID = SessionV2.ID.make("ses_own_fixture")
const directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "atlas-host-")))
afterAll(() => fs.rm(directory, { recursive: true, force: true }))
const desktop = "apps/desktop"
const cli = "apps/cli"
const main = "apps/desktop/src/main/desktop-main.ts"
const daemon = "apps/cli/src/services/daemon.ts"
const guide = "docs/guides/desktop-startup.md"
const files = [main, "apps/desktop/src/main/background-cli.ts", daemon, guide]

const gitEffect = (args: string[]) =>
  Effect.gen(function* () {
    const cli = yield* GitCli.Service
    const result = yield* cli.run(
      ["-c", "user.email=atlas@example.com", "-c", "user.name=Atlas", "-c", "commit.gpgsign=false", ...args],
      { cwd: directory },
    )
    if (result.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr.toString()}`)
    return result.text().trim()
  })

const gitLayer = AppNodeBuilder.build(GitCli.node) as Layer.Layer<GitCli.Service>
const git = (args: string[]) => Effect.runPromise(gitEffect(args).pipe(Effect.provide(gitLayer)))

async function history() {
  for (const file of files) {
    await fs.mkdir(path.dirname(path.join(directory, file)), { recursive: true })
    await fs.copyFile(path.join(repo, file), path.join(directory, file))
  }
  return Effect.runPromise(
    Effect.gen(function* () {
      yield* gitEffect(["init", "-q"])
      yield* gitEffect(["commit", "-q", "--allow-empty", "-m", "before sources"])
      const before = yield* gitEffect(["rev-parse", "HEAD"])
      yield* gitEffect(["add", "--", ...files])
      yield* gitEffect(["commit", "-q", "-m", "real source copies"])
      return { before, revision: yield* gitEffect(["rev-parse", "HEAD"]) }
    }).pipe(Effect.provide(gitLayer)),
  )
}

async function install(revision: string, overflow = false) {
  const snapshot = parseOwnSnapshot(JSON.stringify(pilot.pilotSnapshot(directory, revision)))
  if (!snapshot) throw new Error("pilot fixture is not a canonical snapshot")
  // Only a capacity control. These rows do not appear in the decision trace.
  const seed = snapshot.units[0]
  const padding = Array.from({ length: overflow ? 51 : 0 }, (_, index) => ({
    ...seed,
    unit: { ...seed.unit, id: "apps/aaa-" + index },
    sourceBlobs: { [guide]: seed.sourceBlobs[guide] },
    pack: {
      ...seed.pack,
      unit: "Capacity control",
      shape: { ...seed.pack.shape, contents: [guide] },
      edges: { dependencies: [], dependents: [] },
      advisory: [{ ...seed.pack.advisory[0], nodeId: "pad:" + index, claim: "Test padding" }],
    },
  }))
  const projection = parseOwnSnapshot(JSON.stringify({ ...snapshot, units: [...padding, ...snapshot.units] }))
  if (!projection) throw new Error("invalid capacity control")
  const catalog = publishTerritoryCatalog(projectID, [
    { name: "disposable", owner: "unassigned", tier: "T2", globs: ["apps/**"] },
  ])
  await Bun.write(path.join(directory, "TERRITORY-CATALOG.json"), JSON.stringify(catalog))
  await Bun.write(path.join(directory, "OWN-SNAPSHOT.json"), JSON.stringify(projection))
  const output = materializeStaticOwnSnapshot(projection)
  for (const file of [...output.skills, output.coverage]) {
    await fs.mkdir(path.dirname(path.join(directory, file.path)), { recursive: true })
    await Bun.write(path.join(directory, file.path), file.content)
  }
  return output
}

const assertions: PermissionV2.AssertInput[] = []
function host(provider = projectID) {
  const layer = AppNodeBuilder.build(
    LayerNode.group([ToolRegistry.node, ToolRegistry.toolsNode, MaestroAtlasToolV2.node]),
    [
      [PermissionV2.node, Layer.mock(PermissionV2.Service, {
        assert: (input) => Effect.sync(() => { assertions.push(input) }),
      })],
      [SkillV2.node, Layer.mock(SkillV2.Service, { list: () => Effect.succeed([]) })],
      [Config.node, Layer.mock(Config.Service, {
        entries: () => Effect.succeed([
          new Config.Document({
            type: "document",
            info: new Config.Info({ maestro: { atlas: { projectID: provider, directory: ".", sourceDirectory: "." } } }),
          }),
        ]),
      })],
      [ToolOutputStore.node, ToolOutputStore.nodeWithoutConfig],
      [MaestroSeats.node, Layer.succeed(MaestroSeats.Service, MaestroSeats.make(["backend", "archie", "lucy"]))],
      [
        AgentV2.node,
        Layer.mock(AgentV2.Service, {
          get: (id) =>
            Effect.succeed(
              ["maestro", "backend", "archie", "lucy", "general"].includes(id) ? AgentV2.Info.empty(id) : undefined,
            ),
        }),
      ],
      [
        SessionStore.node,
        Layer.mock(SessionStore.Service, {
          get: (id) =>
            Effect.succeed(
              id === sessionID
                ? SessionV2.Info.make({
                    id: sessionID,
                    projectID,
                    title: "atlas",
                    cost: 0,
                    tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
                    time: { created: DateTime.makeUnsafe(0), updated: DateTime.makeUnsafe(0) },
                    location: { directory: AbsolutePath.make(directory) },
                  })
                : undefined,
            ),
        }),
      ],
    ],
  ) as Layer.Layer<ToolRegistry.Service>
  return (agent: string, input: Record<string, unknown>) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const registry = yield* ToolRegistry.Service
        const materialized = yield* registry.materialize()
        const settled = yield* materialized.settle({
          sessionID,
          agent: AgentV2.ID.make(agent),
          assistantMessageID: SessionMessage.ID.make("msg_atlas_v2"),
          call: { type: "tool-call", id: `call_${agent}_${String(input.action)}_${assertions.length}`, name: "atlas_context", input },
        })
        const text = settled.result.type === "text" ? String(settled.result.value) : undefined
        return {
          result: settled.result,
          body: text === undefined ? undefined : JSON.parse(text),
          receipt: (settled.output?.structured as { atlasContext?: Record<string, unknown> } | undefined)?.atlasContext,
        }
      }).pipe(Effect.scoped, Effect.provide(layer)),
    )
}

test("#2042: verify the CLI custody decision via atlas_context and withdraw it on drift", async () => {
  expectSpawn(import.meta.path)
  const { before, revision } = await history()
  expect([...pilot.pilotPaths].sort()).toEqual([...files].sort())
  const output = await install(revision)
  expect(await install(revision)).toEqual(output)
  const call = host()
  const query = { action: "catalog", file: daemon }
  const request = { action: "unit", unit: desktop }
  const proposal = { action: "anchor", target: { kind: "assignment" as const, id: "review-2042" }, units: [desktop, cli] }
  const catalog = await call("maestro", query)
  expect(catalog.body).toMatchObject({
    projectID, sourceRevision: revision,
    coverage: { state: "complete", bodiesLoaded: false, anchoredFile: daemon, units: { total: 2, returned: 2 } },
  })
  expect(catalog.body.units.map((row: { unit: string }) => row.unit).sort()).toEqual([cli, desktop])
  expect(JSON.stringify(catalog.body)).not.toContain("owner-live")
  expect(assertions[0]).toMatchObject({ action: "atlas_context", resources: ["maestro"], sessionID })
  expect((await call("maestro", { ...query, file: daemon + "x" })).body.reason).toBe("file-not-anchored")
  expect((await call("maestro", { ...query, file: "../" + daemon })).body.reason).toBe("path-not-canonical")
  expect((await call("maestro", { ...request, unit: desktop + "x" })).body.reason).toBe("unit-missing-or-ambiguous")
  const foreign = await host(other)("maestro", query)
  expect(foreign.body).toEqual({ status: "held", reason: "provider-project-mismatch", notRun: true, evidence: [] })
  expect(JSON.stringify(foreign)).not.toContain(other)
  expect((await call("general", query)).body.status).toBe("unavailable")
  expect((await call("maestro", proposal)).body.reason).toBe("native-archie-required")

  const app = await call("maestro", request)
  const service = await call("maestro", { action: "unit", unit: cli })
  for (const value of [app, service]) {
    const unit = value.body.unit
    const fact = "candidate:2042:" + (unit === desktop ? "desktop" : "cli")
    expect(value.body.receipt).toMatchObject({ unit, sourceRevision: revision, factIds: [fact] })
    expect(Object.keys(value.body.receipt.sourceBlobs).sort()).toEqual([...files].sort())
    expect(value.body.content.split("## Advisory Facts")[1]).toContain(fact)
    expect(value.receipt).toMatchObject({
      projectID, unit, sourceIdentity: catalog.body.sourceIdentity,
      contentHash: value.body.receipt.contentHash, receiptHash: value.body.receiptHash,
      coverage: { state: "complete", freshness: "FRESH", currentBlobsChecked: true, truncated: false },
    })
  }
  // Reject an unconditional attach or a change that tears down a CLI service when Desktop quits.
  expect(app.body.content).toContain("Try a Desktop-owned sidecar first")
  expect(app.body.content).toContain("Only on owner-live in default installed macOS startup")
  expect(app.body.content).toContain("verified healthy same-version CLI server")
  expect(app.body.content).toContain("Explicit choices or required custody forbid fallback")
  expect(app.body.content).toContain("private activity approvals stay unavailable in shared mode")
  expect(service.body.content).toContain("CLI retains lifecycle control")
  expect(service.body.content).toContain("matching version and exact absolute database path")
  expect(service.body.content).toContain("Quitting Desktop leaves the CLI service running")
  const anchor = await call("archie", proposal)
  const binding = anchor.receipt?.anchor as AtlasKnowledge.Anchor
  expect(Schema.is(AtlasKnowledge.Anchor)(binding)).toBe(true)
  expect(binding.units.map((unit) => unit.receiptHash)).toEqual([app.body.receiptHash, service.body.receiptHash])
  expect(binding.target).toEqual(proposal.target)
  expect(JSON.stringify(anchor.body)).not.toContain("owner-live")
  console.log("atlas_context #2042 fixture only", JSON.stringify({
    review: "reject unconditional attach, approval custody or CLI shutdown in shared recovery",
    revision, units: [app, service].map((value) => ({
      receipt: value.receipt, facts: value.body.receipt.factIds, sources: value.body.receipt.sourceBlobs,
    })), reference: binding.reference,
  }))

  const changed = path.join(directory, daemon)
  await fs.appendFile(changed, "\n// changed\n")
  const stale = await call("maestro", request)
  expect(stale.body).toMatchObject({ status: "held", reason: "artifacts-invalid", notRun: true })
  expect(stale.receipt).toMatchObject({ sourceIdentity: null, coverage: { state: "held" } })
  expect(JSON.stringify(stale)).not.toContain("owner-live")
  expect((await call("archie", proposal)).body.status).toBe("held")
  console.log("atlas_context #2042 fixture drift", JSON.stringify(stale.receipt))
  await fs.copyFile(path.join(repo, daemon), changed)
  expect((await call("maestro", request)).receipt).toEqual(app.receipt)
  for (const relative of [output.skills[0].path, output.coverage.path, "TERRITORY-CATALOG.json"]) {
    const file = path.join(directory, relative)
    const bytes = await fs.readFile(file)
    await fs.appendFile(file, "!")
    const denied = await call("maestro", query)
    expect(denied.body.status).toBe("held")
    expect(JSON.stringify(denied)).not.toContain("owner-live")
    await fs.writeFile(file, bytes)
  }
  await install(revision, true)
  const partial = await call("maestro", { action: "catalog" })
  expect(partial.body.coverage.state).toBe("partial")
  expect(partial.body.units.some((row: { unit: string }) => row.unit === desktop)).toBe(false)
  const selected = await call("maestro", query)
  expect(selected.body.coverage).toMatchObject({ state: "complete", catalogUnits: 53, units: { returned: 2, total: 2 } })
  expect(selected.body.units.map((row: { unit: string }) => row.unit).sort()).toEqual([cli, desktop])
  // Self-consistent artifacts from current files, but the claimed ancestor contained none of them.
  await install("0".repeat(40))
  expect((await call("maestro", request)).body.reason).toBe("source-revision-not-ancestor")
  await install(before)
  expect((await call("maestro", request)).body.reason).toBe("source-revision-blob-mismatch")
  await install(revision)
  expect((await call("maestro", request)).receipt).toEqual(app.receipt)

  // Standalone catalog and unit worked above. Any rollout inventory witnesses an opted-in provider,
  // including an untracked inventory before the first merge and a tracked one deleted in the worktree.
  const inventory = "docs/atlas-ownership/inventory.json"
  await fs.mkdir(path.join(directory, "docs/atlas-ownership"), { recursive: true })
  await Bun.write(path.join(directory, inventory), "{}")
  expect((await call("maestro", query)).body.reason).toBe("reviewed-own-required")
  expect((await call("archie", proposal)).body.reason).toBe("reviewed-own-required")
  await git(["add", "--", inventory])
  await git(["commit", "-q", "-m", "require reviewed Own"])
  await fs.unlink(path.join(directory, inventory))
  const downgrade = await call("maestro", request)
  expect(downgrade.body).toEqual({ status: "held", notRun: true, reason: "reviewed-own-required", evidence: [] })
  expect(downgrade.receipt).toMatchObject({ sourceIdentity: null, coverage: { state: "held" } })
  expect(JSON.stringify(downgrade)).not.toContain("owner-live")

  // Reviewed fixture: do not copy these non-authoritative records into the product tree.
  // The host workspace declares Noble v1 for building the boundary. The Atlas source workspace
  // has a separate install; never import it from a Maestro CI test.
  const requireBoundary = createRequire(path.join(repo, "modules/atlas/boundary/package.json"))
  const { blake3 } = requireBoundary("@noble/hashes/blake3") as { blake3: (input: Uint8Array) => Uint8Array }
  const digest = (object: unknown) => createHash("sha256").update(JSON.stringify(object)).digest("hex")
  const seed = parseOwnSnapshot(JSON.stringify(pilot.pilotSnapshot(directory, revision)))?.units.find((row) => row.unit.id === desktop)
  if (!seed) throw new Error("missing #2042 desktop fixture")
  const relationsPath = "docs/atlas-ownership/relations.json"
  const decisionPath = "docs/atlas-ownership/decisions/desktop.json"
  const catalogPath = "TERRITORY-CATALOG.json"
  const reviewedCatalog = publishTerritoryCatalog(projectID, [
    { name: "fixture-desktop", owner: "fixture-only", tier: "T1", globs: ["apps/desktop/**"] },
  ])
  const sourceBlobs = Object.fromEntries(Object.keys(seed.sourceBlobs).filter((file) => file.startsWith(desktop + "/")).sort()
    .map((file) => [file, seed.sourceBlobs[file]]))
  const membersDigest = digest(sourceBlobs)
  const facts = [{
    id: "test:desktop:definition", contentHash: "0".repeat(64), anchor: main, derivedAt: revision,
    tier: "T1", freshness: "FRESH", attributed: true, authority: true, definition: true,
  }]
  const edges = { dependents: [], dependencies: [] }
  const shape = { contents: Object.keys(sourceBlobs) }
  const pack = {
    ...seed.pack, shape, edges, advisory: [],
    invariants: [{ nodeId: facts[0].id, claim: seed.pack.unit, tier: "T1", freshness: "FRESH" }],
  }
  const reviewedRelation = {
    id: desktop, catalogVersion: reviewedCatalog.catalogVersion, membersDigest, factsDigest: digest({ pack, trace: facts }),
    dependencies: [], consumers: [], rationale: "Fixture for stale decision withdrawal", witnesses: {},
  }
  await fs.mkdir(path.dirname(path.join(directory, decisionPath)), { recursive: true })
  await Bun.write(path.join(directory, inventory), JSON.stringify({ version: 1, units: [{ id: desktop, members: Object.keys(sourceBlobs), dependencies: [], relationScope: "partial" }] }))
  await Bun.write(path.join(directory, catalogPath), JSON.stringify(reviewedCatalog))
  const record = JSON.stringify(reviewedRelation)
  await Bun.write(path.join(directory, decisionPath), record)
  const decision = { path: decisionPath, blob: await git(["hash-object", "--", decisionPath]) }
  await Bun.write(path.join(directory, relationsPath), JSON.stringify({ version: 1, units: [{ ...reviewedRelation, decision }] }))
  await git(["add", "--", inventory, relationsPath, decisionPath, catalogPath])
  await git(["commit", "-q", "-m", "fixture reviewed inputs"])
  const sourceRevision = await git(["rev-parse", "HEAD"])
  const reviewedUnits = [{
    unit: { ...seed.unit, grounding: membersDigest },
    sourceBlobs, pack: { ...pack, shape: { ...shape, owner: "fixture-only", tier: "T1" } },
    review: {
      catalogVersion: reviewedCatalog.catalogVersion, facts,
      nativeEdges: edges, relations: { ...reviewedRelation, decision },
    },
  }]
  const snapshotFile = "OWN-SNAPSHOT.json"
  // For this one-string envelope, JSON.stringify gives the canonical preimage after NFC.
  // The real boundary parser still checks the seal and rejects any mismatch.
  const envelope = JSON.stringify({ payload: JSON.stringify(reviewedUnits).normalize("NFC") })
  const seal = Buffer.from(blake3(new TextEncoder().encode(envelope))).toString("hex")
  const parsed = parseOwnSnapshot(JSON.stringify({
    schemaVersion: 1, sourceRevision, units: reviewedUnits,
    snapshot: "atlas-own-reviewed:" + sourceRevision + ":" + seal,
  }))
  if (!parsed) throw new Error("invalid reviewed test snapshot")
  await Bun.write(path.join(directory, snapshotFile), JSON.stringify(parsed))
  const projection = materializeStaticOwnSnapshot(parsed)
  const generated = [...projection.skills, projection.coverage]
  for (const file of generated) {
    await fs.mkdir(path.dirname(path.join(directory, file.path)), { recursive: true })
    await Bun.write(path.join(directory, file.path), file.content)
  }
  expect((await call("maestro", request)).body.status).toBe("held")
  await git(["add", "--", snapshotFile, ...generated.map((file) => file.path)])
  await git(["commit", "-q", "-m", "fixture reviewed projection"])
  expect((await call("maestro", request)).body.coverage.freshness).toBe("FRESH")
  for (const file of [decisionPath, relationsPath, inventory, catalogPath, snapshotFile]) {
    const absolute = path.join(directory, file)
    const original = await fs.readFile(absolute)
    await fs.appendFile(absolute, "\n")
    const held = await call("maestro", request)
    expect(held.body.status).toBe("held")
    expect(held.receipt?.sourceIdentity).toBe(null)
    await fs.writeFile(absolute, original)
  }
  // An old local copy must not make committed source drift look fresh.
  const source = path.join(directory, main)
  const saved = await fs.readFile(source)
  await fs.appendFile(source, "\n// changed after review\n")
  await git(["add", "--", main])
  await git(["commit", "-q", "-m", "change reviewed source"])
  await fs.writeFile(source, saved)
  for (const input of [request, { action: "catalog", file: main }]) {
    const stale = await call("maestro", input)
    expect(stale.body.reason).toBe("source-revision-blob-mismatch")
    expect(stale.receipt?.sourceIdentity).toBe(null)
    expect(stale.body.content).toBeUndefined()
  }
  await git(["add", "--", main])
  await git(["commit", "-q", "-m", "restore reviewed source"])
  expect((await call("maestro", request)).body.coverage.freshness).toBe("FRESH")

  // A working-copy rollback of the revoked decision must not hide the current committed bytes.
  await Bun.write(path.join(directory, decisionPath), "{}")
  await git(["add", "--", decisionPath])
  await git(["commit", "-q", "-m", "fixture decision revoked"])
  await Bun.write(path.join(directory, decisionPath), record)
  expect((await call("maestro", request)).body.status).toBe("held")

  // A valid reviewed seal must not silently downgrade when the project removes its inventory.
  await fs.unlink(path.join(directory, inventory))
  await git(["add", "--", inventory])
  await git(["commit", "-q", "-m", "fixture rollout marker removed"])
  const orphan = await call("maestro", request)
  expect(orphan.body).toEqual({ status: "held", notRun: true, reason: "review-inventory-required", evidence: [] })
  expect(orphan.receipt?.sourceIdentity).toBe(null)
}, 120_000)
