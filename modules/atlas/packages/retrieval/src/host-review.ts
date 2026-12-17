// Synchronous, store-free validation of the public reviewed projection. This checks
// consistency, not signatures: Git ancestry, admission and reviewer trust are separate gates.
import { createHash } from "node:crypto"
import { compileTerritoryIndex } from "@atlas/index"
import type { TerritoryCatalog } from "@atlas/index"
import { EDGE_CAP } from "./own.js"
import type { OwnSnapshotUnit } from "./own-snapshot.js"

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim()) &&
    value.length === new Set(value).size
}

function oid(value: unknown) {
  return typeof value === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value)
}

export function requireOwnReview(entry: OwnSnapshotUnit, catalog: TerritoryCatalog) {
  const review = "review" in entry ? entry.review : undefined
  const unit = entry.unit.id
  const pack = entry.pack
  if (!record(review) || review.catalogVersion !== catalog.catalogVersion || !Array.isArray(review.facts))
    throw new Error("missing or mismatched catalog review: " + unit)
  const links = review.relations
  const edges = review.nativeEdges
  if (!record(links) || links.catalogVersion !== catalog.catalogVersion || links.id !== unit ||
    !record(links.witnesses) || !strings(links.dependencies) || !strings(links.consumers) ||
    links.dependencies.includes(unit) || links.consumers.includes(unit) ||
    typeof links.rationale !== "string" || !links.rationale.trim() ||
    !record(links.decision) || !oid(links.decision.blob) || typeof links.decision.path !== "string" ||
    !/^docs\/atlas-ownership\/decisions\/[a-zA-Z0-9_-]+\.json$/.test(links.decision.path) ||
    !record(edges) || !strings(edges.dependencies) || !strings(edges.dependents))
    throw new Error("invalid relationship evidence: " + unit)

  const witnesses = links.witnesses
  if (Object.entries(witnesses).some(([path, blob]) => !oid(blob) || entry.sourceBlobs[path] !== blob))
    throw new Error("unbound ownership witness: " + unit)
  const members = Object.keys(entry.sourceBlobs).filter((path) => !Object.hasOwn(witnesses, path)).sort()
  const match = compileTerritoryIndex(catalog)
  const assignments = new Set(members.map((path) => match(path)))
  const index = [...assignments][0]
  const territory = index == null ? undefined : catalog.territories[index]
  const hash = digest(Object.fromEntries(members.map((path) => [path, entry.sourceBlobs[path]])))
  if (!members.length || assignments.size !== 1 || !territory || territory.owner !== pack.shape.owner ||
    territory.tier !== pack.shape.tier || hash !== links.membersDigest || hash !== entry.unit.grounding ||
    members.some((path) => unit !== "." && path !== unit && !path.startsWith(unit + "/")))
    throw new Error("invalid territorial members: " + unit)

  const band = (raw: string[], known: string[]) => [...new Set([...known, ...raw])].sort().slice(0, EDGE_CAP)
  const { owner, tier, ...shape } = pack.shape
  if (links.factsDigest !== digest({ pack: { ...pack, shape, edges }, trace: review.facts }) ||
    JSON.stringify(band(edges.dependencies, links.dependencies)) !== JSON.stringify(pack.edges.dependencies) ||
    JSON.stringify(band(edges.dependents, links.consumers)) !== JSON.stringify(pack.edges.dependents))
    throw new Error("invalid claim or relationship digest: " + unit)

  const claims = [...pack.invariants, ...pack.advisory]
  if (pack.invariants.some((row) => row.tier === "T2") || pack.advisory.some((row) => row.tier !== "T2") ||
    pack.gotchas.some((row) => row.tier === "T2") || claims.some((row) => !row.claim.trim()))
    throw new Error("invalid ownership authority band: " + unit)
  const ids = [...claims.map((row) => String(row.nodeId)), ...pack.gotchas.map((row) => String(row.id))].sort()
  if (!strings(ids) || !ids.length || review.facts.length !== ids.length) throw new Error("invalid trace size: " + unit)
  const valid = review.facts.every((row, i) => {
    if (!record(row) || row.id !== ids[i] || row.attributed !== true || row.authority !== true ||
      row.freshness !== "FRESH" || !oid(row.derivedAt) || typeof row.anchor !== "string" ||
      !members.includes(row.anchor) || typeof row.contentHash !== "string" || !/^[a-f0-9]{64}$/.test(row.contentHash))
      return false
    const source = claims.find((claim) => claim.nodeId === row.id) ?? pack.gotchas.find((claim) => claim.id === row.id)
    return source?.freshness === "FRESH" && source.tier === row.tier
  })
  if (!valid || !review.facts.some((row) => row.definition === true && pack.invariants.some((fact) =>
    fact.nodeId === row.id && fact.claim.split("\n")[0]?.trim() === pack.unit)))
    throw new Error("invalid fact lineage or role: " + unit)
}
