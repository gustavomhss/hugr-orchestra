export * as MaestroAtlasSourceV2 from "./atlas-source"

import { Buffer } from "node:buffer"
import { createHash } from "node:crypto"
import path from "node:path"
import { inspectOwnSnapshot, OWN_CAP, verifyHostContext } from "@orchestra/atlas-boundary"
import { parseOwnSnapshot } from "@orchestra/atlas-boundary/materialize"
import type { VerifiedHostContext, VerifiedOwnUnit } from "@orchestra/atlas-boundary"
import { Config } from "@orchestra/core/config"
import { ConfigMarkdown } from "@orchestra/core/config/markdown"
import { FSUtil } from "@orchestra/core/fs-util"
import { GitCli } from "@orchestra/core/git-cli"
import { SkillV2 } from "@orchestra/core/skill"
import { AgentV2 } from "@orchestra/core/agent"
import { Effect, Option, Schema } from "effect"
import { Seats } from "../seats"
import type { MaestroSeats } from "./seats-service"

// The verified Atlas Own reader, over V2 services. Config comes from the Location's documents (`maestro.atlas`), Git from the process git command line, and
// files through the Location's filesystem. Every failure is an explicit hold, never an absence claim.

export type Owner = "backend" | "jimmy" | "archie" | "live"

/** The Atlas Memory owner an agent is: a native seat of this Location whose seat definition carries Atlas Memory. */
export function owner(id: string, seats: MaestroSeats.Interface): Owner | undefined {
  if (!seats.has(id) || Seats.all[id]?.atlasMemory !== true) return undefined
  return id === "backend" || id === "jimmy" || id === "archie" || id === "live" ? id : undefined
}

/**
 * Atlas context reads (catalog, unit) also reach Maestro and the verified native review seat.
 * Anchor and the memory tools stay with the owners. A profile alias is not a seat.
 */
export function reader(id: string, seats: MaestroSeats.Interface): Owner | "maestro" | "lucy" | undefined {
  if (id === AgentV2.defaultID) return "maestro"
  const owned = owner(id, seats)
  if (owned) return owned
  const seat = Seats.all[id]
  if (id !== "lucy" || !seats.has(id) || seat?.id !== "lucy" || seat.review !== true || seat.atlasMemory) return undefined
  return "lucy"
}

export class Held extends Schema.TaggedErrorClass<Held>()("MaestroAtlasV2.Held", {
  reason: Schema.String,
  evidence: Schema.Array(Schema.String),
}) {}

export type Placement = { readonly projectID: string; readonly directory: string }

export type Source = {
  readonly directory: string
  readonly identityHash: string
  readonly context: VerifiedHostContext
}

export type Services = {
  readonly config: Config.Interface
  readonly git: GitCli.Interface
  readonly fs: FSUtil.Interface
  readonly skills: SkillV2.Interface
}

const rolloutInventory = "docs/atlas-ownership/inventory.json"
const reviewedPrefix = "atlas-own-reviewed:"
const gitHash = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/

/** Bounded unit and territory metadata of the verified Own catalog; bodies are verified but never returned. */
export const catalog = Effect.fn("MaestroAtlasV2.catalog")(function* (services: Services, placement: Placement, file?: string) {
  if (file !== undefined && !canonicalPath(file)) return yield* held("path-not-canonical", [])
  const source = yield* read(services, placement)
  // Filter the full verified set before bounding; an anchor is evidence, not a territory assignment.
  const matches = file === undefined
    ? source.context.units
    : source.context.units.filter((unit) => Object.hasOwn(unit.receipt.sourceBlobs, file))
  if (!matches.length) return yield* held("file-not-anchored", [])
  const units = boundedRows(
    matches.map((unit) => ({
      unit: unit.unit,
      skillName: unit.skillName,
      graphCoverage: unit.receipt.graphCoverage,
      tokenEstimate: unit.tokenEstimate,
      complete: complete(unit),
    })),
  )
  const territories = boundedRows(
    source.context.territories.map((territory) => ({
      name: territory.name,
      owner: territory.owner,
      tier: territory.tier,
      globs: territory.globs,
    })),
  )
  return {
    projectID: placement.projectID,
    sourceIdentity: source.identityHash,
    sourceRevision: source.context.sourceRevision,
    catalogVersion: source.context.catalogVersion,
    units,
    territories,
    coverage: {
      state:
        units.length === matches.length && territories.length === source.context.territories.length
          ? ("complete" as const)
          : ("partial" as const),
      scope: "verified-own-catalog" as const,
      ...(file !== undefined && { anchoredFile: file, catalogUnits: source.context.units.length }),
      units: { returned: units.length, total: matches.length },
      territories: { returned: territories.length, total: source.context.territories.length },
      bodiesLoaded: false,
    },
  }
})

/** The complete, fresh, verified bytes of one exact unit. */
export const unit = Effect.fn("MaestroAtlasV2.unit")(function* (services: Services, placement: Placement, id: string) {
  const source = yield* read(services, placement)
  const loaded = yield* loadSkill(services, placement, source, id)
  const selected = source.context.units.find((candidate) => candidate.unit === loaded.unit)
  if (!selected) return yield* held("unit-missing-or-ambiguous", [id])
  return {
    projectID: placement.projectID,
    sourceIdentity: source.identityHash,
    sourceRevision: source.context.sourceRevision,
    ...loaded,
    receipt: selected.receipt,
    coverage: {
      state: "complete" as const,
      scope: "verified-own-unit" as const,
      graphCoverage: selected.receipt.graphCoverage,
      freshness: "FRESH" as const,
      currentBlobsChecked: true,
      truncated: false,
      // COMPLETE is Atlas's declared graph coverage, not universal semantic-language support.
      note: "Verified Atlas Own coverage; no additional semantic-language coverage is claimed.",
    },
  }
})

export const read = Effect.fn("MaestroAtlasV2.read")(
  function* (services: Services, placement: Placement) {
    const provider = yield* configured(services.config)
    if (!provider) return yield* held("provider-unconfigured", [placement.projectID])
    if (provider.projectID !== placement.projectID)
      return yield* held("provider-project-mismatch", [])
    if (provider.directory !== "." && !canonicalPath(provider.directory))
      return yield* held("provider-path-invalid", [provider.directory])
    const top = yield* services.git.run(["rev-parse", "--show-toplevel"], { cwd: placement.directory })
    if (top.exitCode !== 0 || top.truncated || !top.text().trim())
      return yield* held("repository-unavailable", [placement.directory, top.stderr.toString()])
    const repository = yield* services.fs.realPath(top.text().replace(/\r?\n$/, ""))
    const sessionDirectory = yield* services.fs.realPath(placement.directory)
    if (sessionDirectory !== path.resolve(placement.directory) || !inside(repository, sessionDirectory))
      return yield* held("session-directory-invalid", [placement.directory, sessionDirectory, repository])
    const directory = yield* fencedPath(services.fs, repository, provider.directory, "Directory")
    const sourceDirectory = yield* fencedPath(services.fs, repository, provider.sourceDirectory ?? ".", "Directory")
    const catalogContent = yield* readStatic(services.fs, directory, "TERRITORY-CATALOG.json")
    const snapshotContent = yield* readStatic(services.fs, directory, "OWN-SNAPSHOT.json")
    const catalog = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)(catalogContent)
    if (Option.isNone(catalog)) return yield* held("catalog-json-invalid", [directory])
    const inspection = inspectOwnSnapshot(snapshotContent)
    if (inspection.status === "HOLD")
      return yield* held(inspection.reason, [path.join(directory, "OWN-SNAPSHOT.json"), ...inspection.evidence])
    const head = yield* services.git.run(["rev-parse", "--verify", "HEAD^{commit}"], { cwd: repository })
    if (head.exitCode !== 0 || head.truncated || !gitHash.test(head.text().trim()))
      return yield* held("repository-head-invalid", [repository])
    const inventoryPath = path.resolve(directory, rolloutInventory)
    const committedInventory = yield* services.git.run(
      ["--no-replace-objects", "--literal-pathspecs", "ls-tree", "-z", head.text().trim(), "--",
        path.relative(repository, inventoryPath).split(path.sep).join("/")],
      { cwd: repository },
    )
    if (committedInventory.exitCode !== 0 || committedInventory.truncated)
      return yield* held("inventory-revision-unavailable", [])
    const reviewed = inspection.snapshot.startsWith(reviewedPrefix)
    const rollout = !!committedInventory.text() || (yield* services.fs.exists(inventoryPath))
    if (!reviewed && rollout)
      return yield* held("reviewed-own-required", [])
    if (reviewed && !rollout) return yield* held("review-inventory-required", [])
    const ancestor = yield* services.git.run(
      ["--no-replace-objects", "merge-base", "--is-ancestor", inspection.sourceRevision, head.text().trim()],
      { cwd: repository },
    )
    if (ancestor.exitCode !== 0 || ancestor.truncated)
      return yield* held("source-revision-not-ancestor", [inspection.sourceRevision, head.text().trim()])
    const files = yield* Effect.forEach(inspection.artifactPaths, (file) =>
      readStatic(services.fs, directory, file).pipe(Effect.map((content) => ({ path: file, content }))),
    )
    // Metadata and source roots are explicit, separate bindings; neither comes from model scope.
    const batches = sourceBatches(sourceDirectory, inspection.sourcePaths)
    const currentBlobs = yield* readBlobs(services, repository, sourceDirectory, batches)
    const verified = verifyHostContext({
      projectId: placement.projectID,
      catalog: catalog.value,
      snapshotContent,
      files,
      currentBlobs,
    })
    if (verified.status === "HOLD") return yield* held(verified.reason, verified.evidence)
    if (!verified.context.units.length) return yield* held("context-empty", [directory])
    yield* verifyRevision(services.git, repository, sourceDirectory, inspection.sourceRevision, batches, currentBlobs)
    // Restoring old working files must not conceal a committed change to a reviewed source.
    if (reviewed && inspection.sourceRevision !== head.text().trim())
      yield* verifyRevision(services.git, repository, sourceDirectory, head.text().trim(), batches, currentBlobs)
    const staticFiles = [
      { path: "TERRITORY-CATALOG.json", content: catalogContent },
      { path: "OWN-SNAPSHOT.json", content: snapshotContent },
      ...files,
    ]
    const review = reviewed
      ? yield* verifyReviewFiles(services, repository, directory, inspection.sourceRevision, head.text().trim(), staticFiles, snapshotContent)
      : undefined
    // A read cannot authorize a mix of old snapshot/artifact bytes and newer source bytes.
    yield* Effect.forEach(
      staticFiles,
      Effect.fnUntraced(function* (file) {
        if ((yield* readStatic(services.fs, directory, file.path)) !== file.content)
          return yield* held("static-data-changed-during-read", [file.path])
      }),
    )
    const after = yield* readBlobs(services, repository, sourceDirectory, batches)
    const changed = inspection.sourcePaths.find((file) => currentBlobs[file] !== after[file])
    if (changed !== undefined) return yield* held("source-changed-during-read", [changed])
    if (review) {
      const after = yield* readBlobs(services, repository, directory, review.batches)
      if (Object.keys(review.blobs).some((file) => review.blobs[file] !== after[file]))
        return yield* held("review-evidence-changed-during-read", [])
    }
    const currentHead = yield* services.git.run(["rev-parse", "--verify", "HEAD^{commit}"], { cwd: repository })
    const currentProvider = yield* configured(services.config)
    if (
      currentHead.exitCode !== 0 ||
      currentHead.truncated ||
      currentHead.text() !== head.text() ||
      currentProvider?.projectID !== provider.projectID ||
      currentProvider.directory !== provider.directory ||
      currentProvider.sourceDirectory !== provider.sourceDirectory ||
      (yield* fencedPath(services.fs, repository, provider.directory, "Directory")) !== directory ||
      (yield* fencedPath(services.fs, repository, provider.sourceDirectory ?? ".", "Directory")) !== sourceDirectory
    )
      return yield* held("provider-changed-during-read", [directory])
    if (!reviewed && (yield* services.fs.exists(inventoryPath))) return yield* held("reviewed-own-required", [])
    return {
      directory,
      identityHash: sha256(
        JSON.stringify({ directory, sourceDirectory, catalogContent, snapshotContent, files, currentBlobs }),
      ),
      context: verified.context,
    } satisfies Source
  },
  Effect.catch((error) => Effect.fail(normalize(error))),
  Effect.catchDefect((error) => Effect.fail(normalize(error))),
)

const loadSkill = Effect.fn("MaestroAtlasV2.loadSkill")(
  function* (services: Services, placement: Placement, source: Source, unit: string) {
    const fresh = yield* read(services, placement)
    if (fresh.identityHash !== source.identityHash || fresh.directory !== source.directory)
      return yield* held("source-identity-changed", [source.identityHash, fresh.identityHash])
    const matches = fresh.context.units.filter((candidate) => candidate.unit === unit)
    if (matches.length !== 1) return yield* held("unit-missing-or-ambiguous", [unit])
    const selected = matches[0]
    if (
      !Number.isSafeInteger(selected.tokenEstimate) ||
      selected.tokenEstimate < 0 ||
      selected.tokenEstimate > OWN_CAP ||
      !complete(selected)
    )
      return yield* held("unit-context-incomplete", [unit])
    const expected = yield* fencedPath(services.fs, fresh.directory, selected.path, "File")
    const raw = yield* readStatic(services.fs, fresh.directory, selected.path)
    if (raw !== selected.content) return yield* held("skill-bytes-changed", [expected])
    const parsed = yield* Effect.try({ try: () => ConfigMarkdown.parse(raw), catch: normalize })
    if (parsed.data.name !== selected.skillName) return yield* held("skill-name-mismatch", [expected])
    // The earlier runtime also requires the skill registry to serve these bytes. V2 discovers Own skills only under a project skill
    // root, so the check binds a registered skill of this name to the verified file and refuses a shadowing one.
    const registered = (yield* services.skills.list()).find((skill) => skill.name === selected.skillName)
    if (registered) {
      const location = yield* services.fs.realPath(registered.location)
      if (location !== expected || path.resolve(registered.location) !== expected)
        return yield* held("skill-location-mismatch", [registered.location, expected])
      if (registered.content !== parsed.content)
        return yield* held("skill-cache-content-mismatch", [registered.name, expected])
    }
    if ((yield* readStatic(services.fs, fresh.directory, selected.path)) !== selected.content)
      return yield* held("skill-bytes-changed", [expected])
    const after = yield* read(services, placement)
    if (after.directory !== fresh.directory || after.identityHash !== fresh.identityHash)
      return yield* held("source-changed-during-load", [fresh.identityHash, after.identityHash])
    return {
      unit,
      name: selected.skillName,
      content: parsed.content,
      contentHash: selected.receipt.contentHash,
      receiptHash: sha256(stableJSON(selected.receipt)),
    }
  },
  Effect.catch((error) => Effect.fail(normalize(error))),
  Effect.catchDefect((error) => Effect.fail(normalize(error))),
)

const configured = Effect.fnUntraced(function* (config: Config.Interface) {
  return Config.latest(yield* config.entries(), "maestro")?.atlas
})

const fencedPath = Effect.fn("MaestroAtlasV2.fencedPath")(function* (
  fs: FSUtil.Interface,
  root: string,
  relative: string,
  type: "File" | "Directory",
) {
  if (!(type === "Directory" && relative === ".") && !canonicalPath(relative))
    return yield* held("path-not-canonical", [relative])
  const expected = path.resolve(root, relative)
  const actual = yield* fs.realPath(expected)
  if (!inside(root, actual) || actual !== expected) return yield* held("path-escape-or-alias", [relative, actual, root])
  if ((yield* fs.stat(actual)).type !== type) return yield* held("path-type-invalid", [relative, type])
  return actual
})

const readStatic = Effect.fn("MaestroAtlasV2.readStatic")(function* (
  fs: FSUtil.Interface,
  root: string,
  relative: string,
) {
  const file = yield* fencedPath(fs, root, relative, "File")
  const bytes = yield* fs.readFile(file)
  const content = Buffer.from(bytes).toString("utf8")
  if (!Buffer.from(content, "utf8").equals(Buffer.from(bytes))) return yield* held("static-encoding-invalid", [file])
  if ((yield* fencedPath(fs, root, relative, "File")) !== file) return yield* held("path-changed-during-read", [file])
  return content
})

// Keep argv bounded on Windows too. All paths still pass both fences, including on a repeated read.
function sourceBatches(root: string, paths: readonly string[]) {
  const batches: string[][] = []
  let bytes = 0
  for (const file of paths) {
    const size = Buffer.byteLength(path.resolve(root, file)) + 4
    if (!batches.length || bytes + size > 16_384) {
      batches.push([])
      bytes = 0
    }
    batches[batches.length - 1].push(file)
    bytes += size
  }
  return batches
}

const readBlobs = Effect.fn("MaestroAtlasV2.readBlobs")(function* (
  services: Services,
  repository: string,
  root: string,
  batches: string[][],
) {
  const entries: [string, string][] = []
  for (const batch of batches) {
    const files = yield* Effect.forEach(batch, (file) => fencedPath(services.fs, root, file, "File"))
    const result = yield* services.git.run(["hash-object", "--no-filters", "--", ...files], { cwd: repository })
    const hashes = result.text().trim().split(/\r?\n/)
    if (result.exitCode !== 0 || result.truncated || hashes.length !== files.length || hashes.some((hash) => !gitHash.test(hash)))
      return yield* held("source-blob-unavailable", [])
    yield* Effect.forEach(batch, (file) => fencedPath(services.fs, root, file, "File"))
    batch.forEach((file, index) => entries.push([file, hashes[index]]))
  }
  return Object.fromEntries(entries)
})

// An ancestor alone does not prove that its tree ever contained the bytes named by the receipt.
const verifyRevision = Effect.fn("MaestroAtlasV2.verifyRevision")(function* (
  git: GitCli.Interface,
  repository: string,
  root: string,
  revision: string,
  batches: string[][],
  current: Record<string, string>,
) {
  const prefix = path.relative(repository, root).split(path.sep).join("/")
  for (const batch of batches) {
    const paths = batch.map((file) => prefix ? `${prefix}/${file}` : file)
    const result = yield* git.run(
      ["--no-replace-objects", "--literal-pathspecs", "ls-tree", "-z", revision, "--", ...paths],
      { cwd: repository },
    )
    if (result.exitCode !== 0 || result.truncated) return yield* held("source-revision-unavailable", [revision])
    const tree = new Map<string, string>()
    for (const row of result.text().split("\0").filter(Boolean)) {
      const match = /^100(?:644|755) blob ([0-9a-f]+)\t(.+)$/u.exec(row)
      if (!match || tree.has(match[2])) return yield* held("source-revision-entry-invalid", [revision])
      tree.set(match[2], match[1])
    }
    const missing = batch.find((file, index) => tree.get(paths[index]) !== current[file])
    if (missing !== undefined) return yield* held("source-revision-blob-mismatch", [revision, missing])
  }
})

// Committed review inputs must still be current; newly rebuilt Own outputs belong to HEAD,
// not necessarily to the earlier commit from which their source facts were exported.
const verifyReviewFiles = Effect.fn("MaestroAtlasV2.verifyReviewFiles")(function* (
  services: Services,
  repository: string,
  directory: string,
  revision: string,
  head: string,
  staticFiles: readonly { path: string; content: string }[],
  snapshotContent: string,
) {
  const snapshot = parseOwnSnapshot(snapshotContent)
  if (!snapshot) return yield* held("review-projection-invalid", [])
  const decisions = new Map<string, string>()
  for (const unit of snapshot.units) {
    const review = "review" in unit ? unit.review : undefined
    const relations = review && typeof review === "object" && "relations" in review ? review.relations : undefined
    const decision = relations && typeof relations === "object" && "decision" in relations ? relations.decision : undefined
    if (!decision || typeof decision !== "object" || !("path" in decision) || typeof decision.path !== "string" ||
        !/^docs\/atlas-ownership\/decisions\/[a-zA-Z0-9_-]+\.json$/.test(decision.path) ||
        !("blob" in decision) || typeof decision.blob !== "string" || !gitHash.test(decision.blob) ||
        (decisions.has(decision.path) && decisions.get(decision.path) !== decision.blob))
      return yield* held("review-projection-invalid", [])
    decisions.set(decision.path, decision.blob)
  }
  const reviewPaths = [rolloutInventory, "docs/atlas-ownership/relations.json", ...decisions.keys()]
  const batches = sourceBatches(directory, reviewPaths)
  const blobs = yield* readBlobs(services, repository, directory, batches)
  if ([...decisions].some(([file, blob]) => blobs[file] !== blob)) return yield* held("review-decision-changed", [])
  // Bind the exact bytes already parsed, not a second independent read of the artifact files.
  const algorithm = head.length === 40 ? "sha1" : "sha256"
  const projection = Object.fromEntries(staticFiles.map(({ path, content }) => [
    path, createHash(algorithm).update(`blob ${Buffer.byteLength(content, "utf8")}\0`).update(content, "utf8").digest("hex"),
  ]))
  yield* verifyRevision(
    services.git, repository, directory, head,
    sourceBatches(directory, [...reviewPaths, ...staticFiles.map((file) => file.path)]),
    { ...blobs, ...projection },
  )
  if (revision !== head) yield* verifyRevision(
    services.git, repository, directory, revision,
    sourceBatches(directory, [...reviewPaths, "TERRITORY-CATALOG.json"]),
    { ...blobs, "TERRITORY-CATALOG.json": projection["TERRITORY-CATALOG.json"] },
  )
  return { batches, blobs }
})

function complete(unit: VerifiedOwnUnit) {
  return (
    unit.truncated === false &&
    unit.pullReachable.length === 0 &&
    unit.advisoryDropped === 0 &&
    unit.receipt.graphCoverage === "COMPLETE"
  )
}

// Each metadata list is bounded independently; omitted rows remain explicit in coverage, never an absence claim.
function boundedRows<T>(rows: readonly T[]) {
  return rows.reduce<{ rows: T[]; bytes: number }>(
    (result, row) => {
      const bytes = Buffer.byteLength(JSON.stringify(row), "utf8") + 1
      if (result.rows.length === 50 || result.bytes + bytes > 6 * 1024) return result
      return { rows: [...result.rows, row], bytes: result.bytes + bytes }
    },
    { rows: [], bytes: 2 },
  ).rows
}

function canonicalPath(value: string) {
  return (
    value.length > 0 &&
    !/[\\:\p{Cc}]/u.test(value) &&
    !path.posix.isAbsolute(value) &&
    value.split("/").every((part) => part !== "" && part !== "." && part !== "..")
  )
}

function inside(root: string, value: string) {
  const relative = path.relative(root, value)
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(`..${path.sep}`))
}

function held(reason: string, evidence: readonly string[]) {
  return new Held({ reason, evidence })
}

function normalize(error: unknown) {
  return error instanceof Held ? error : held("atlas-source-unavailable", [String(error)])
}

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex")
}

function stableJSON(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJSON).join(",")}]`
  if (typeof value === "object" && value !== null)
    return `{${Object.entries(value)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJSON(entry)}`)
      .join(",")}}`
  return JSON.stringify(value)
}
