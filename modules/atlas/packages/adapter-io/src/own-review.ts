import { createHash } from "node:crypto"
import { lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { compileTerritoryIndex } from "@atlas/index"
import type { NodeKey } from "@atlas/contracts"
import { EDGE_CAP, parseOwnSnapshot, territoryCatalog } from "@atlas/retrieval"
import type { OwnPackPlus, OwnSnapshot, OwnSnapshotUnit } from "@atlas/retrieval"
import type { Row, RowFreshness } from "./own-bands.js"
import type { OwnLeg } from "./own-source.js"
import { headSha, runGit } from "./run-git.js"
import { TERRITORY_CATALOG_FILE } from "./territory-write.js"

const inventory = "docs/atlas-ownership/inventory.json"

export interface OwnPartition {
  readonly members: ReadonlySet<string>
  readonly children: readonly string[]
}

export function memberRows(rows: readonly Row[], partition: OwnPartition): readonly Row[] {
  return rows.filter(({ node }) => partition.members.has(node.primaryAnchor?.split("::")[0] ?? ""))
}

// Keep CAS lineage without serializing provenance bodies, policy actors or the store itself.
// The source watermark belongs to this row, not to the last publication of the store.
export function traceOwnFacts(rows: readonly Row[], pack: OwnPackPlus, freshness: RowFreshness) {
  const facts = [...pack.invariants, ...pack.advisory]
  return rows.flatMap(({ node, fact }) => {
    const gotcha = pack.gotchas.some((item) => item.id === fact.id)
    if (!gotcha && !facts.some((item) => item.nodeId === node.nodeKey)) return []
    const anchor = node.primaryAnchor?.split("::")[0]
    const evidence = "provenance" in fact ? fact.provenance : undefined
    const attributed = node.claims.length > 0 && node.claims.every((claim) => {
      const origin = node.provenanceByClaim?.[claim] ?? (node.claims.length === 1 ? evidence : undefined)
      return !!origin?.source?.trim() && (fact.tier === "T2" || origin.trusted === true)
    })
    return [{
      id: String(gotcha ? fact.id : node.nodeKey), contentHash: node.contentHash,
      anchor: anchor ?? "", derivedAt: node.derivedAt ?? "", tier: fact.tier,
      freshness: freshness(fact), attributed,
      authority: node.tier === fact.tier && !!node.scope?.trim(),
      definition: (node.slot ?? ("predicateSlot" in fact ? fact.predicateSlot : undefined)) === "definition",
    }]
  }).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export type OwnTrace = ReturnType<typeof traceOwnFacts>


function committed(repo: string, head: string, path: string): unknown {
  if (!/^100(?:644|755) blob /.test(runGit(repo, ["ls-tree", head, "--", path]))) throw new Error("missing " + path)
  const file = path.split("/").reduce((dir, segment) => {
    const next = join(dir, segment)
    if (lstatSync(next).isSymbolicLink()) throw new Error("symlink in " + path)
    return next
  }, repo)
  const content = runGit(repo, ["show", head + ":" + path])
  if (readFileSync(file, "utf8") !== content) throw new Error("uncommitted " + path)
  return JSON.parse(content)
}

export function readMembers(input: unknown) {
  if (!input || typeof input !== "object" || !("version" in input) || input.version !== 1 || !("units" in input) || !Array.isArray(input.units))
    throw new Error("invalid ownership inventory")
  const members = new Map<string, Set<string>>()
  const seen = new Set<string>()
  const dependencies = new Map<string, string[]>()
  const pathOk = (value: string) => typeof value === "string" && !/[\\:\x00-\x1f]/.test(value) &&
    !value.split("/").some((part) => ["", ".", "..", ".atlas", ".git"].includes(part))
  for (const item of input.units) {
    if (!item || (item.id !== "." && !pathOk(item.id)) || members.has(item.id) ||
      !Array.isArray(item.members) || !item.members.length) throw new Error("invalid ownership unit")
    for (const path of item.members) {
      if (!pathOk(path) || seen.has(path) || path === inventory || path === TERRITORY_CATALOG_FILE ||
        /(^|\/)OWN-SNAPSHOT\.json$|(^|\/)\.orchestra\/skills\/own\//.test(path) ||
        (item.id !== "." && path !== item.id && !path.startsWith(item.id + "/")))
        throw new Error("invalid, duplicate or recursive ownership member: " + path)
      seen.add(path)
    }
    if (!Array.isArray(item.dependencies) || item.relationScope !== "partial")
      throw new Error("unknown inventory relations: " + item.id)
    dependencies.set(item.id, item.dependencies)
    members.set(item.id, new Set<string>(item.members))
  }
  for (const paths of dependencies.values()) {
    if (!paths.every((id) => members.has(id))) throw new Error("unresolved dependency in inventory")
  }
  return { members, dependencies }
}

function substantive(claim: string) {
  const words = claim.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []
  return new Set(words).size >= 4 && !/^(?:todo|tbd|placeholder|lorem ipsum|this (?:unit|module) owns its files)\b/i.test(claim.trim())
}

function membersDigest(blobs: Readonly<Record<string, string>>) {
  return createHash("sha256").update(JSON.stringify(blobs)).digest("hex")
}

function hostInputs(repo: string, head: string, projectId: string) {
  const catalog = territoryCatalog(projectId, committed(repo, head, TERRITORY_CATALOG_FILE))
  const match = compileTerritoryIndex(catalog)
  // A single catch-all created automatically by Genesis is not a product territory decision.
  if (catalog.territories.length === 1 && catalog.territories[0]?.globs.some((g) => ["**", "**/*", "*"].includes(g)))
    throw new Error("bootstrap catalog is not a product territory decision")
  const { members: membership, dependencies } = readMembers(committed(repo, head, inventory))
  const ids = [...membership.keys()].sort()
  const children = new Map<string, string[]>()
  for (const id of ids) {
    if (id === ".") continue
    const parent = ids.filter((key) => key !== "." && id.startsWith(key + "/")).sort((a, b) => b.length - a.length)[0] ?? (membership.has(".") ? "." : undefined)
    if (parent !== undefined) children.set(parent, [...(children.get(parent) ?? []), id])
  }
  return { catalog, match, membership, dependencies, children }
}

class ReviewGap extends Error {}

function* composedHostUnits(
  repo: string, head: string, own: OwnLeg, requested: readonly string[],
  prior: readonly OwnSnapshotUnit[], blobs: Readonly<Record<string, string>>, input: ReturnType<typeof hostInputs>,
  preparing = false,
) {
  const { catalog, match, membership, children } = input
  const selected = new Set(requested)
  const all = new Set([...selected, ...prior.map((item) => item.unit.id)])
  const checked = new Set<string>()
  const cited = new Set<string>()
  for (const id of all) {
    try {
      if (all.size > 999) throw new ReviewGap("ownership drill closure exceeds 999 units")
      const members = membership.get(id)
      if (!members) throw new ReviewGap("not in ownership inventory")
      const roles = new Set([...members].map((path) => match(path)))
      const index = [...roles][0]
      const territory = index == null ? undefined : catalog.territories[index]
      if (roles.size !== 1 || !territory?.owner.trim()) throw new ReviewGap("missing or split territory decision: " + id)
      const sourceBlobs = Object.fromEntries([...members].sort().map((path) => {
        const hash = blobs[path]
        if (!Object.hasOwn(blobs, path) || !hash) throw new ReviewGap("untracked ownership member: " + path)
        return [path, hash]
      }))
      const value = own(id, { members, children: children.get(id) ?? [] })
      const pack = value.pack
      if (!value.trace) throw new ReviewGap("missing store lineage: " + id)
      const facts = [...pack.invariants, ...pack.advisory]
      if (!pack.invariants.length && !pack.gotchas.length) throw new ReviewGap("no governing facts: " + id)
      if (facts.some((item) => !substantive(item.claim)) ||
        pack.gotchas.some((item) => item.kind !== "predicate" && (item.kind !== "advisory" || !substantive(item.claimNorm))))
        throw new ReviewGap("generic ownership content: " + id)
      if (pack.invariants.some((item) => item.tier === "T2") || pack.gotchas.some((item) => item.tier === "T2") ||
        pack.advisory.some((item) => item.tier !== "T2")) throw new ReviewGap("misclassified ownership band: " + id)
      const expected = [...facts.map((f) => String(f.nodeId)), ...pack.gotchas.map((f) => String(f.id))].sort()
      if (new Set(expected).size !== expected.length || JSON.stringify(value.trace.map((t) => t.id)) !== JSON.stringify(expected)) throw new ReviewGap("untraced claim: " + id)
      if (!value.trace.some((t) => t.definition === true && pack.invariants.some((f) =>
        f.nodeId === t.id && f.claim.split("\n")[0]?.trim() === pack.unit)))
        throw new ReviewGap("missing governing definition: " + id)
      for (const row of value.trace) {
        const source = facts.find((item) => item.nodeId === row.id) ?? pack.gotchas.find((item) => item.id === row.id)
        if (source?.tier !== row.tier || source?.freshness !== "FRESH" ||
          !/^[a-f0-9]{64}$/.test(row.contentHash) || !members.has(row.anchor) || row.attributed !== true || row.authority !== true || row.freshness !== "FRESH" ||
          !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(row.derivedAt))
          throw new ReviewGap("unverified authority, source or freshness: " + id)
        if (!checked.has(row.derivedAt)) {
          try { runGit(repo, ["merge-base", "--is-ancestor", row.derivedAt, head]) }
          catch (error) {
            if (!preparing) throw error
            throw new ReviewGap("fact revision is not an available ancestor")
          }
          checked.add(row.derivedAt)
        }
        const key = row.derivedAt + ":" + row.anchor
        if (!cited.has(key)) {
          const witness = runGit(repo, ["--literal-pathspecs", "ls-tree", row.derivedAt, "--", row.anchor])
          if (!witness.startsWith("100644 blob " + sourceBlobs[row.anchor] + "\t") &&
            !witness.startsWith("100755 blob " + sourceBlobs[row.anchor] + "\t"))
            throw new ReviewGap("source differs from derivedAt: " + row.anchor)
          cited.add(key)
        }
      }
      for (const unit of pack.drill.finer) {
        if (all.size >= 999 && !all.has(unit.id)) throw new ReviewGap("ownership drill closure exceeds 999 units")
        all.add(unit.id)
        if (!prior.some((p) => p.unit.id === unit.id)) selected.add(unit.id)
      }

      yield { id, ready: true as const, picked: selected.has(id), territory, sourceBlobs, pack, trace: value.trace }
    } catch (error) {
      if (!preparing) throw error
      // Unexpected source/store failures must not copy raw exceptions into a portable artifact.
      yield { id, ready: false as const, gap: error instanceof ReviewGap ? error.message : "could not verify current unit evidence" }
    }
  }
}

export function prepareHostReview(
  repo: string, head: string, projectId: string, own: OwnLeg, requested: readonly string[],
  prior: readonly OwnSnapshotUnit[], blobs: Readonly<Record<string, string>>,
) {
  const input = hostInputs(repo, head, projectId)
  const priorIds = new Set(prior.map((item) => item.unit.id))
  const ordered = [...composedHostUnits(repo, head, own, [...requested].sort(), prior, blobs, input, true)]
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  // Reviews require both endpoints of each inventory edge, recursively. Report
  // that lower bound without composing the other endpoint's governed facts.
  const closure = new Set(ordered.map((unit) => unit.id).filter((id) => input.membership.has(id)))
  for (const id of closure) {
    for (const dependency of input.dependencies.get(id) ?? []) closure.add(dependency)
    for (const [consumer, dependencies] of input.dependencies) if (dependencies.includes(id)) closure.add(consumer)
  }
  return {
    minimumReciprocalReviewUnits: [...closure].sort(),
    kind: "atlas-own-review-preparation", version: 1, publication: "HOLD",
    sourceRevision: head, projectId, catalogVersion: input.catalog.catalogVersion,
    units: ordered.map((unit) => ({
      id: unit.id,
      previouslyExported: priorIds.has(unit.id),
      minimumDependencies: [...(input.dependencies.get(unit.id) ?? [])].sort(),
      minimumConsumers: [...input.dependencies].filter(([, deps]) => deps.includes(unit.id)).map(([id]) => id).sort(),
      ...(unit.ready ? {
        membersDigest: membersDigest(unit.sourceBlobs),
        factsDigest: ownFactDigest(unit.pack, unit.trace),
        gaps: ["independent relation and witness review required for these digests"],
      } : { gaps: [unit.gap] }),
    })),
  }
}

export function reviewedHostExport(
  repo: string, head: string, projectId: string, own: OwnLeg, requested: readonly string[],
  prior: readonly OwnSnapshotUnit[], blobs: Readonly<Record<string, string>>,
) {
  const input = hostInputs(repo, head, projectId)
  const { catalog, membership, dependencies } = input
  const reviews = readReviews(repo, head, catalog.catalogVersion, membership, dependencies, blobs)
  const units: OwnSnapshotUnit[] = []
  const rebuilt: string[] = []
  const carried: string[] = []
  for (const result of composedHostUnits(repo, head, own, requested, prior, blobs, input)) {
    if (!result.ready) throw new Error(result.gap)
    const { id, picked, territory, sourceBlobs, pack, trace } = result
    const review = reviews.get(id)
    if (!review) throw new Error("missing relation review: " + id)
    if (review.factsDigest !== ownFactDigest(pack, trace)) throw new Error("changed fact evidence: " + id)
    const band = (nodes: readonly string[], known: readonly string[]) =>
      [...new Set([...known, ...nodes])].sort().slice(0, EDGE_CAP) as NodeKey[]
    const entry = {
      unit: { level: "module" as const, id, grounding: membersDigest(sourceBlobs) },
      sourceBlobs: { ...sourceBlobs, ...review.witnesses },
      pack: {
        ...pack, shape: { ...pack.shape, owner: territory.owner, tier: territory.tier },
        edges: {
          dependencies: band(pack.edges.dependencies, review.dependencies),
          dependents: band(pack.edges.dependents, review.consumers),
        },
      },
      review: {
        catalogVersion: catalog.catalogVersion, facts: trace, nativeEdges: pack.edges, relations: review,
      },
    }
    const original = prior.find((item) => item.unit.id === id)
    if (!picked && JSON.stringify(original) !== JSON.stringify(entry))
      throw new Error("carried unit needs review: " + id)
    if (picked) rebuilt.push(id)
    else carried.push(id)
    units.push(entry)
  }
  units.sort((a, b) => a.unit.id < b.unit.id ? -1 : a.unit.id > b.unit.id ? 1 : 0)
  return { units, rebuilt: rebuilt.sort(), carried: carried.sort() }
}

interface Review {
  readonly id: string
  readonly catalogVersion: string
  readonly membersDigest: string
  readonly factsDigest: string
  readonly dependencies: readonly string[]
  readonly consumers: readonly string[]
  readonly rationale: string
  readonly witnesses: Readonly<Record<string, string>>
}

// docs/atlas-ownership/relations.json: {version:1,units:[{id:"<unit>",catalogVersion:"<catalog digest>",
// membersDigest:"<digest>",factsDigest:"<ownFactDigest>",dependencies:["<unit>"],consumers:[],rationale:"<scope and evidence>",witnesses:{"<path>":"<blob>"},
// decision:{path:"docs/atlas-ownership/decisions/<name>.json",blob:"<git blob>"}}]}.
// The decision blob must contain the same eight fields, excluding the decision pointer. membersDigest is
// SHA-256 of UTF-8 JSON.stringify(Object.fromEntries(sortedPaths.map(path => [path, gitBlobId]))).
// This binds the human review to bytes; it neither authenticates a reviewer nor authorizes publication.
function readReviews(
  repo: string, head: string, version: string, members: ReadonlyMap<string, Set<string>>,
  dependencies: ReadonlyMap<string, string[]>, blobs: Readonly<Record<string, string>>,
) {
  const input = committed(repo, head, "docs/atlas-ownership/relations.json")
  if (!input || typeof input !== "object" || !("version" in input) || input.version !== 1 ||
    !("units" in input) || !Array.isArray(input.units)) throw new Error("invalid relation review")
  const reviews = new Map<string, Review & { decision: { path: string; blob: string } }>()
  for (const item of input.units) {
    const unit = members.get(item?.id)
    if (!unit || reviews.has(item.id)) throw new Error("unknown or duplicate relation review")
    const path = item.decision?.path
    if (typeof path !== "string" || !/^docs\/atlas-ownership\/decisions\/[a-zA-Z0-9_-]+\.json$/.test(path) ||
      blobs[path] !== item.decision?.blob || !Object.hasOwn(blobs, path)) throw new Error("unbound relation decision: " + item.id)
    const decision = committed(repo, head, path)
    const digest = membersDigest(Object.fromEntries([...unit].sort().map((member) => [member, blobs[member]!])))
    const list = (values: unknown): values is string[] =>
      Array.isArray(values) && values.every((id) => members.has(id) && id !== item.id) &&
      values.length === new Set(values).size
    if (item.membersDigest !== digest || item.catalogVersion !== version || !/^[0-9a-f]{64}$/.test(item.factsDigest) ||
      typeof item.rationale !== "string" || !substantive(item.rationale) ||
      !list(item.dependencies) || !list(item.consumers) ||
      !dependencies.get(item.id)?.every((dep) => item.dependencies.includes(dep)) ||
      [...dependencies].some(([from, deps]) => deps.includes(item.id) && !item.consumers.includes(from)))
      throw new Error("stale or incomplete relation review: " + item.id)
    const witnesses: unknown = item.witnesses
    if (!witnesses || typeof witnesses !== "object" || Array.isArray(witnesses))
      throw new Error("missing relation witness map: " + item.id)
    const sources: Record<string, string> = Object.create(null)
    for (const [file, blob] of Object.entries(witnesses).sort(([a], [b]) => a < b ? -1 : 1)) {
      if (unit.has(file) || !Object.hasOwn(blobs, file) || blobs[file] !== blob ||
        /(^|\/)(?:\.atlas|\.git|\.orchestra|docs\/atlas-ownership)(?:\/|$)|(^|\/)(?:OWN-SNAPSHOT|TERRITORY-CATALOG)\.json$/.test(file) ||
        /[\\:\x00-\x1f]/.test(file)) throw new Error("invalid or changed witness: " + file)
      sources[file] = blob
    }
    const review: Review = {
      id: item.id, catalogVersion: version, membersDigest: digest, factsDigest: item.factsDigest,
      dependencies: item.dependencies, consumers: item.consumers, rationale: item.rationale, witnesses: sources,
    }
    if (!decision || typeof decision !== "object" || Object.keys(decision).length !== Object.keys(review).length ||
      Object.entries(review).some(([key, value]) => JSON.stringify(Reflect.get(decision, key)) !== JSON.stringify(value)))
      throw new Error("decision mismatch: " + item.id)
    reviews.set(item.id, { ...review, decision: { path, blob: item.decision.blob } })
  }
  for (const row of reviews.values()) {
    if (!row.dependencies.every((id) => reviews.get(id)?.consumers.includes(row.id)) ||
      !row.consumers.every((id) => reviews.get(id)?.dependencies.includes(row.id)))
      throw new Error("missing reciprocal relation review: " + row.id)
  }
  return reviews
}

// The recorded decision carries the digest of the exact composed pack BEFORE territory and
// relation projection, plus the redacted CAS trace. Approval of that file is external to this
// reader. Never interpret an internally consistent snapshot as proof of store admission.
export function ownFactDigest(pack: OwnPackPlus, trace: OwnTrace): string {
  const { owner, tier, ...shape } = pack.shape
  return createHash("sha256").update(JSON.stringify({ pack: { ...pack, shape }, trace })).digest("hex")
}

function gitBlobs(repo: string, revision: string) {
  const files: Record<string, string> = Object.create(null)
  for (const row of runGit(repo, ["ls-tree", "-rz", revision]).split("\0")) {
    const match = /^100(?:644|755) blob ([0-9a-f]+)\t(.+)$/s.exec(row)
    if (match?.[1] && match[2]) files[match[2]] = match[1]
  }
  return files
}

/** CI without a store: recheck product, review, lineage and exact decision bytes, never mint a fact. */
export function verifyHostReview(repo: string, projectId: string, input: OwnSnapshot): void {
  const snapshot = parseOwnSnapshot(JSON.stringify(input))
  if (!snapshot?.snapshot.startsWith("atlas-own-reviewed:")) throw new Error("missing or invalid host review")
  const head = headSha(repo)
  if (!head) throw new Error("missing host HEAD")
  runGit(repo, ["merge-base", "--is-ancestor", snapshot.sourceRevision, head])
  const at = gitBlobs(repo, snapshot.sourceRevision)
  const now = snapshot.sourceRevision === head ? at : gitBlobs(repo, head)
  const entries = new Map(snapshot.units.map((entry) => [entry.unit.id, entry]))
  const stable = (path: string) => {
    if (!Object.hasOwn(at, path) || at[path] !== now[path]) throw new Error("changed host evidence: " + path)
  }
  stable(inventory)
  stable(TERRITORY_CATALOG_FILE)
  stable("docs/atlas-ownership/relations.json")
  const projection: OwnLeg = (id) => {
    const entry = entries.get(id)
    if (!entry || !("review" in entry) || !entry.review || typeof entry.review !== "object")
      throw new Error("missing host review: " + id)
    const facts: unknown = Reflect.get(entry.review, "facts")
    const relations = Reflect.get(entry.review, "relations")
    const edges = Reflect.get(entry.review, "nativeEdges")
    if (!Array.isArray(facts) || typeof relations?.decision?.path !== "string" ||
      !Array.isArray(edges?.dependencies) || !Array.isArray(edges?.dependents))
      throw new Error("invalid host review: " + id)
    stable(relations.decision.path)
    for (const path of Object.keys(entry.sourceBlobs)) stable(path)
    for (const row of facts) {
      if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(row?.derivedAt)) throw new Error("invalid fact revision")
      runGit(repo, ["merge-base", "--is-ancestor", row.derivedAt, snapshot.sourceRevision])
    }
    return { tool: "own", pack: { ...entry.pack, edges }, trace: facts }
  }
  const result = reviewedHostExport(repo, head, projectId, projection, [...entries.keys()], [], now)
  if (JSON.stringify(result.units) !== JSON.stringify(snapshot.units)) throw new Error("host review metadata drift")
  if (headSha(repo) !== head) throw new Error("ownership HEAD moved during verification")
}
