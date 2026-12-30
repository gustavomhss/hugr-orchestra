import { id } from "@atlas/kernel"
import { verifyHostReview } from "../src/own-review.js"
import { createHash } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { materializeStaticOwnSnapshot, parseOwnSnapshot, publishTerritoryCatalog, verifyHostContext } from "@atlas/retrieval"
import { buildOwnExport, buildOwnReviewPreparation } from "../src/own-export.js"
import type { OwnLeg } from "../src/own-source.js"
import { initAst } from "../src/ast.js"
import { composeRuntime } from "../src/compose.js"
import { openSurface } from "../src/surface/index.js"

let tmp = ""

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "atlas-own-export-"))
  const src = join(tmp, "packages", "a", "src")
  const bsrc = join(tmp, "packages", "b", "src")
  const atlas = join(tmp, "packages", "a", ".atlas")
  mkdirSync(src, { recursive: true })
  mkdirSync(bsrc, { recursive: true })
  mkdirSync(atlas, { recursive: true })
  writeFileSync(join(tmp, "packages", "a", "src", "x.ts"), "export const a = 1\n")
  writeFileSync(join(tmp, "packages", "a", ".atlas", "cas.json"), "{}\n")
  writeFileSync(join(tmp, "packages", "b", "src", "y.ts"), "export const b = 1\n")
  execFileSync("git", ["-C", tmp, "init"], { stdio: "ignore" })
  execFileSync("git", ["-C", tmp, "add", "."], { stdio: "ignore" })
  execFileSync("git", ["-C", tmp, "-c", "user.name=Own", "-c", "user.email=own@test.invalid", "commit", "-m", "seed"], {
    stdio: "ignore",
  })
})

afterEach(() => {
  rmSync(tmp, { recursive: true, force: true })
})

const git = (...args: string[]) => execFileSync("git", ["-C", tmp, ...args], { encoding: "utf8" }).trim()

const packFor = (unit: string, freshness = "FRESH") => ({
  unit: `${unit} owns its files.`,
  invariants: [{ nodeId: `${unit}:inv`, tier: "T1", claim: "It holds.", freshness }],
  shape: { contents: [`${unit}/src`], owner: "backend", tier: "T1" },
  edges: { dependents: [], dependencies: [] },
  gotchas: [],
  memory: null,
  drill: { finer: [], refresh: { pull: `poke:${unit}` }, complement: { pull: `relate:${unit}` } },
  grounding: { source: "tree" },
  tokenEstimate: 8,
  manifest: { pointers: [], truncated: false },
  pullReachable: [],
  advisory: [],
  advisoryDropped: 0,
})

const legOf =
  (freshness = "FRESH"): OwnLeg =>
  (scope) => ({ tool: `own_${scope}`, pack: packFor(scope, freshness) as never })

describe("buildOwnExport", () => {
  it("case 1: builds one unit from HEAD", () => {
    const result = buildOwnExport(tmp, legOf(), ["packages/a"])
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error("expected ok")
    const head = git("rev-parse", "HEAD")
    expect(result.snapshot.sourceRevision).toBe(head)
    expect(result.snapshot.snapshot).toBe(`atlas-own-export:${head}`)
    const unit = result.snapshot.units[0]
    if (unit === undefined) throw new Error("expected unit")
    expect(unit.unit).toEqual({ level: "module", id: "packages/a", grounding: git("rev-parse", "HEAD:packages/a") })
    expect(unit.sourceBlobs).toEqual({ "packages/a/src/x.ts": git("hash-object", "packages/a/src/x.ts") })
    expect(result.rebuilt).toEqual(["packages/a"])
    expect(result.carried).toEqual([])
  })

  it("case 2: carries committed units that are not named", () => {
    const b = buildOwnExport(tmp, legOf(), ["packages/b"])
    expect(b.ok).toBe(true)
    if (!b.ok) throw new Error("expected ok")
    writeFileSync(join(tmp, "OWN-SNAPSHOT.json"), JSON.stringify(b.snapshot))
    const a = buildOwnExport(tmp, legOf(), ["packages/a"])
    expect(a.ok).toBe(true)
    if (!a.ok) throw new Error("expected ok")
    expect(a.snapshot.units.map((entry) => entry.unit.id)).toEqual(["packages/a", "packages/b"])
    const carried = a.snapshot.units.find((entry) => entry.unit.id === "packages/b")
    const original = b.snapshot.units.find((entry) => entry.unit.id === "packages/b")
    if (carried === undefined || original === undefined) throw new Error("expected carried unit")
    expect(carried).toEqual(original)
    expect(a.carried).toEqual(["packages/b"])
  })

  it("case 3: de-duplicates named units", () => {
    const result = buildOwnExport(tmp, legOf(), ["packages/a", "packages/a"])
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error("expected ok")
    expect(result.snapshot.units).toHaveLength(1)
    expect(result.rebuilt).toEqual(["packages/a"])
  })

  it("case 4: refuses non-fresh packs", () => {
    const result = buildOwnExport(tmp, legOf("STALE"), ["packages/a"])
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("expected refusal")
    expect(result.reason).toContain("not FRESH: packages/a packages/a:inv (STALE)")
  })

  it("case 5: refuses a unit with no tracked file", () => {
    const result = buildOwnExport(tmp, legOf(), ["packages/zzz"])
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("expected refusal")
    expect(result.reason).toContain("no tracked file at HEAD under: packages/zzz")
  })

  it("case 6: refuses a malformed committed snapshot", () => {
    writeFileSync(join(tmp, "OWN-SNAPSHOT.json"), "{")
    const result = buildOwnExport(tmp, legOf(), ["packages/a"])
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("expected refusal")
    expect(result.reason).toContain("does not parse")
  })

  it("case 7: refuses a repository without HEAD", () => {
    const empty = mkdtempSync(join(tmpdir(), "atlas-own-export-empty-"))
    execFileSync("git", ["-C", empty, "init"], { stdio: "ignore" })
    const result = buildOwnExport(empty, legOf(), ["packages/a"])
    rmSync(empty, { recursive: true, force: true })
    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("expected refusal")
    expect(result.reason).toContain("has no readable HEAD commit")
  })

  it("closes the actual native drill graph and anchors folded symbols to their source file", async () => {
    await initAst()
    git("config", "user.email", "own@test.invalid")
    const surface = openSurface(tmp)
    expect(surface.install()).toMatchObject({ installed: true, refusal: null })
    const draft = surface.draft({ anchor: "packages/b/src/y.ts", slot: "definition", claim: "The fixture exports b." })
    if (draft.state !== "ok" || !draft.ok || !draft.data)
      throw new Error(`Native draft refused: ${JSON.stringify(draft)}`)
    expect(surface.emit({ fact: draft.data.draft.fact, at: draft.data.draft.rev })).toMatchObject({
      state: "ok",
      ok: true,
      data: { emitted: true },
    })
    const runtime = composeRuntime(tmp)
    const result = buildOwnExport(tmp, runtime.own, ["packages/b"], { includeDrill: true })
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.reason)
    const units = result.snapshot.units.map((entry) => entry.unit.id)
    expect(units).toEqual(expect.arrayContaining(["packages/b", "packages/b/src", "packages/b/src/y.ts"]))
    expect(units.some((unit) => unit.startsWith("packages/b/src/y.ts::"))).toBe(true)
    expect(
      result.snapshot.units.every((entry) => entry.pack.drill.finer.every((unit) => units.includes(unit.id))),
    ).toBe(true)
    const blobs = { "packages/b/src/y.ts": git("hash-object", "--no-filters", "packages/b/src/y.ts") }
    for (const entry of result.snapshot.units) expect(entry.sourceBlobs).toEqual(blobs)
    const output = materializeStaticOwnSnapshot(result.snapshot)
    expect(
      verifyHostContext({
        projectId: "drill-closure-fixture",
        catalog: publishTerritoryCatalog("drill-closure-fixture", [
          { name: "source", owner: "backend", tier: "T2", globs: ["packages/b/**"] },
        ]),
        snapshotContent: JSON.stringify(result.snapshot),
        files: [...output.skills, output.coverage],
        currentBlobs: blobs,
      }),
    ).toMatchObject({ status: "READY" })
  })
})

it("rejects a bootstrap catalog and a missing graph decision; binds a disposable review to exact members", () => {
  const unit = "packages/b"
  const path = unit + "/src/y.ts"
  const project = "test-project"
  const options = { hostProjectId: project }
  const dir = "docs/atlas-ownership"
  const catalogFor = (glob: string) => publishTerritoryCatalog(project, [
    { name: "fixture", owner: "test-seat", tier: "T1", globs: [glob] },
  ])
  const save = (file: string, value: unknown) => writeFileSync(join(tmp, file), JSON.stringify(value))
  const commit = () => {
    git("add", ".")
    git("-c", "user.name=Own", "-c", "user.email=own@test.invalid", "commit", "-m", "fixture")
  }
  mkdirSync(join(tmp, dir, "decisions"), { recursive: true })
  save(dir + "/inventory.json", {
    version: 1, units: [{ id: unit, members: [path], dependencies: [], relationScope: "partial" }],
  })
  save("TERRITORY-CATALOG.json", catalogFor("**"))
  commit()
  expect(buildOwnExport(tmp, legOf(), [unit], options)).toMatchObject({ ok: false, reason: expect.stringContaining("bootstrap") })
  const catalog = catalogFor("packages/b/**")
  save("TERRITORY-CATALOG.json", catalog)
  commit()
  expect(buildOwnExport(tmp, legOf(), [unit], options)).toMatchObject({ ok: false, reason: expect.stringContaining("relations.json") })
  const blobs = { [path]: git("hash-object", path) }
  const witness = "packages/a/src/x.ts"
  const witnesses = { [witness]: git("hash-object", witness) }
  const claim = "The fixture exports the constant b."
  const derivedAt = git("rev-parse", "HEAD")
  const leg: OwnLeg = () => ({
    tool: "own_b", pack: { ...packFor(unit), unit: claim, invariants: [{ nodeId: "b", tier: "T1", freshness: "FRESH", claim }] } as never,
    trace: [{
      id: "b", anchor: path, tier: "T1", contentHash: "a".repeat(64), freshness: "FRESH",
      authority: true, attributed: true, definition: true, derivedAt,
    }],
  })
  const preview = buildOwnReviewPreparation(tmp, leg, [unit], project)
  if (!preview.ok) throw new Error(preview.reason)
  const preparation = preview.preparation
  expect(preparation).toMatchObject({
    kind: "atlas-own-review-preparation", publication: "HOLD",
    minimumReciprocalReviewUnits: [unit], catalogVersion: catalog.catalogVersion,
    units: [{ id: unit, minimumDependencies: [], minimumConsumers: [], gaps: [expect.stringContaining("review")] }],
  })
  const encoded = JSON.stringify(preparation)
  expect(encoded).not.toContain(claim)
  expect(parseOwnSnapshot(encoded)).toBeUndefined()
  const candidate = preparation.units[0]
  if (!candidate || !("membersDigest" in candidate) || !("factsDigest" in candidate)) {
    throw new Error("Expected review digests for the original fixture")
  }
  expect(candidate.factsDigest).toMatch(/^[0-9a-f]{64}$/)
  expect(candidate.membersDigest).toBe(createHash("sha256").update(JSON.stringify(blobs)).digest("hex"))
  const review = {
    factsDigest: candidate.factsDigest,
    id: unit, catalogVersion: catalog.catalogVersion,
    membersDigest: createHash("sha256").update(JSON.stringify(blobs)).digest("hex"),
    dependencies: [], consumers: [], witnesses, rationale: "Fixture only exports a literal without consumers.",
  }
  const record = dir + "/decisions/b.json"
  save(record, review)
  save(dir + "/relations.json", { version: 1, units: [{ ...review, decision: { path: record, blob: git("hash-object", record) } }] })
  commit()
  expect(buildOwnExport(tmp, legOf(), [unit], options)).toMatchObject({ ok: false, reason: expect.stringContaining("missing store lineage") })
  const changed: OwnLeg = (scope, partition) => {
    const previous = leg(scope, partition)
    const claim = "The authoritative fixture exports constant b with additional context."
    return {
      ...previous,
      pack: {
        ...previous.pack, unit: claim,
        invariants: previous.pack.invariants.map((row) => ({ ...row, claim })),
      },
      trace: previous.trace!.map((row) => ({ ...row, contentHash: "c".repeat(64) })),
    }
  }
  const changedPreparation = buildOwnReviewPreparation(tmp, changed, [unit], project)
  if (!changedPreparation.ok) throw new Error(changedPreparation.reason)
  const changedCandidate = changedPreparation.preparation.units[0]
  if (!changedCandidate || !("membersDigest" in changedCandidate) || !("factsDigest" in changedCandidate)) {
    throw new Error("Expected review digests for the changed fixture")
  }
  expect(changedCandidate.membersDigest).toBe(candidate.membersDigest)
  expect(changedCandidate.factsDigest).toMatch(/^[0-9a-f]{64}$/)
  expect(changedCandidate.factsDigest).not.toBe(candidate.factsDigest)
  expect(buildOwnExport(tmp, changed, [unit], options)).toMatchObject({
    ok: false, reason: expect.stringContaining("changed fact evidence"),
  })
  const result = buildOwnExport(tmp, leg, [unit], options)
  if (!result.ok) throw new Error(result.reason)
  expect(result.snapshot.units[0]?.sourceBlobs).toEqual({ ...blobs, ...witnesses })
  expect(result).toEqual(buildOwnExport(tmp, leg, [unit], options))
  expect(parseOwnSnapshot(JSON.stringify(result.snapshot).replace("test-seat", "other"))).toBeUndefined()
  expect(materializeStaticOwnSnapshot(result.snapshot).skills[0]?.content).toContain(claim)
  verifyHostReview(tmp, project, result.snapshot)
  const output = materializeStaticOwnSnapshot(result.snapshot)
  const context = {
    projectId: project, catalog, snapshotContent: JSON.stringify(result.snapshot),
    files: [...output.skills, output.coverage], currentBlobs: { ...blobs, ...witnesses },
  }
  expect(verifyHostContext(context).status).toBe("READY")
  expect(verifyHostContext({ ...context, catalog: catalogFor("packages/**") }).status).toBe("HOLD")
  expect(verifyHostContext({ ...context, currentBlobs: { ...blobs, [witness]: "0".repeat(40) } }).status).toBe("HOLD")
  writeFileSync(join(tmp, witness), "export const a = 2\n")
  commit()
  expect(() => verifyHostReview(tmp, project, result.snapshot)).toThrow("witness")
  writeFileSync(join(tmp, witness), "export const a = 1\n")
  save("unrelated.json", { changed: true })
  commit()
  verifyHostReview(tmp, project, result.snapshot)
  const altered = JSON.parse(JSON.stringify(result.snapshot))
  altered.units[0].review.facts[0].contentHash = "b".repeat(64)
  altered.snapshot = "atlas-own-reviewed:" + altered.sourceRevision + ":" + id({ payload: JSON.stringify(altered.units) })
  expect(() => verifyHostReview(tmp, project, altered)).toThrow("changed fact evidence")
  writeFileSync(join(tmp, path), "export const b = 2\n")
  commit()
  expect(() => verifyHostReview(tmp, project, result.snapshot)).toThrow("stale")
  expect(buildOwnReviewPreparation(tmp, leg, [unit], project)).toMatchObject({
    ok: true, preparation: { publication: "HOLD", units: [{ gaps: [expect.stringContaining("source differs from derivedAt")] }] },
  })
  expect(buildOwnExport(tmp, leg, [unit], options)).toMatchObject({ ok: false, reason: expect.stringContaining("stale") })
})

it("reports the reciprocal lower bound without composing adjacent or disconnected units", () => {
  const directory = "docs/atlas-ownership"
  mkdirSync(join(tmp, directory), { recursive: true })
  const requested = "packages/a"
  const adjacent = "packages/b"
  const disconnected = "packages/c"
  mkdirSync(join(tmp, disconnected), { recursive: true })
  writeFileSync(join(tmp, disconnected, "z.ts"), "export const z = 1\n")
  const catalog = publishTerritoryCatalog("closure-fixture", [
    { name: "fixture", owner: "test-seat", tier: "T1", globs: ["packages/**"] },
  ])
  writeFileSync(join(tmp, "TERRITORY-CATALOG.json"), JSON.stringify(catalog))
  writeFileSync(join(tmp, directory, "inventory.json"), JSON.stringify({
    version: 1, units: [
      { id: requested, members: [requested + "/src/x.ts"], dependencies: [], relationScope: "partial" },
      { id: adjacent, members: [adjacent + "/src/y.ts"], dependencies: [requested], relationScope: "partial" },
      { id: disconnected, members: [disconnected + "/z.ts"], dependencies: [], relationScope: "partial" },
    ],
  }))
  git("add", ".")
  git("-c", "user.name=Own", "-c", "user.email=own@test.invalid", "commit", "-m", "fixture partition")
  writeFileSync(join(tmp, "OWN-SNAPSHOT.json"), "untracked prior must not be read")
  const calls: string[] = []
  const preparation = buildOwnReviewPreparation(tmp, (unit) => {
    calls.push(unit)
    return legOf()(unit)
  }, [requested], "closure-fixture")
  expect(calls).toEqual([requested])
  expect(preparation).toMatchObject({
    ok: true, preparation: { minimumReciprocalReviewUnits: [requested, adjacent],
      units: [{ id: requested, previouslyExported: false, minimumConsumers: [adjacent], gaps: ["missing store lineage: " + requested] }] },
  })
})
