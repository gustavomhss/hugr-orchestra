// @atlas/adapter-io — src/surface/read-store.ts  (the Atlas UI surface: what the store files say)
//
// The store half of specs/atlas-ui/mock/extract.py: the projection and staging MIRRORS (`projection.json`,
// `staging.json`), the CAS value files they name, and `policy.json`. It reads the files directly instead of through
// `readSidecarSet`, because the snapshot reports what is ON DISK, including a store `store-provenance.ts` would refuse
// to serve; the snapshot's `tracked` field tells the screen which case it is looking at.
//
// TOTAL, like extract.py is not: a missing, unreadable, malformed or content-address-mismatched file reads as empty,
// and a row whose CAS bytes are absent keeps its row fields and reports its CAS fields as null. A CAS name is read only
// when it is one exact native lowercase-hex address, so a hash taken from the store can never name a path outside
// `.atlas/cas/`.

import { readdirSync, readFileSync } from "node:fs"
import { join, relative, sep } from "node:path"
import { id } from "@atlas/kernel"
import type { CurrentNode } from "@atlas/knowledge"
import { loadPolicy } from "../policy.js"
import { mirrorPath } from "../sidecar.js"
import type { WireProjection } from "../sidecar.js"
import type { AtlasCasAudit, AtlasFact, AtlasReasoningResult, AtlasSnapshot } from "./types.js"
import type { AtlasReadSources } from "./read-source.js"

/** The two sidecar mirrors of one store, read once per snapshot. */
export interface StoreFiles {
  readonly atlasDir: string
  readonly projection: WireProjection
  readonly staging: WireProjection
  readonly sources?: AtlasReadSources
  readonly repoPath?: string
}

/** A fact row before its git drift is known, with the full rev it was derived at ("" when unknown). */
export interface PendingFact {
  readonly fact: AtlasFact
  readonly rev: string
}

/** The snapshot fields that come from the store files alone. */
export type StoreSummary = Pick<
  AtlasSnapshot,
  | "builtAt"
  | "gen"
  | "stagingGen"
  | "identity"
  | "casObjects"
  | "policy"
  | "t0Keywords"
  | "sealed"
  | "casAudit"
  | "generations"
  | "abstained"
>

/** The fields of a CAS fact object the snapshot reads. Untrusted bytes: every field is optional. */
interface CasFact {
  readonly kind?: string
  readonly authoring?: string
  readonly freshness?: string
  readonly obviousness?: { readonly rank?: string; readonly by?: string }
  readonly grounding?: {
    readonly entries?: readonly {
      readonly anchor?: { readonly kind?: string; readonly qualifiedPath?: string; readonly subtreeHash?: string }
    }[]
  }
}

const EMPTY_WIRE: WireProjection = { current: [], cas: [] }
const GENERATION = /^(projection|staging)(\.\d+)?\.json$/
const CAS_NAME = /^[0-9a-f]{64}$/

/** Read the projection and staging mirrors of the store at `<repoPath>/.atlas`. */
export function readStoreFiles(repoPath: string, sources?: AtlasReadSources): StoreFiles {
  const atlasDir = join(repoPath, ".atlas")
  return {
    atlasDir,
    projection: readWire(mirrorPath(atlasDir, "projection"), repoPath, sources),
    staging: readWire(mirrorPath(atlasDir, "staging"), repoPath, sources),
    ...(sources === undefined ? {} : { sources, repoPath }),
  }
}

/**
 * extract.py `entry()` for every projection row and every staging key not in the projection.
 *
 * A promoted row may inherit an answer reference from staging only when staging carries the exact same fact revision.
 * A node key is mutable lifecycle identity, not immutable fact identity: binding an answer by key alone could show the
 * explanation for staged revision B beside promoted revision A.
 */
export function pendingFacts(files: StoreFiles): {
  readonly facts: readonly PendingFact[]
  readonly candidates: readonly PendingFact[]
} {
  const promoted = new Set(files.projection.current.map(([key]) => key))
  const answerFor = (key: string, row: CurrentNode): string | undefined => {
    if (typeof row.answerRef === "string" && row.answerRef.length > 0) return row.answerRef
    const refs = new Set(
      files.staging.current.flatMap(([candidateKey, candidate]) =>
        candidateKey === key && sameFactRevision(row, candidate) && typeof candidate.answerRef === "string" && candidate.answerRef.length > 0
          ? [candidate.answerRef]
          : [],
      ),
    )
    return refs.size === 1 ? [...refs][0] : undefined
  }
  const entry = (key: string, row: CurrentNode, isPromoted: boolean, builtAt: string | undefined) =>
    factRow(files, key, row, answerFor(key, row), isPromoted, row.derivedAt ?? builtAt ?? "")
  return {
    facts: files.projection.current.map(([key, row]) => entry(key, row, true, files.projection.builtAt)),
    // Staging still has one current row per node key. A conflicting same-key successor remains a lifecycle concern
    // outside this inspection shape; critically, it can no longer lend its evidence to the promoted predecessor.
    candidates: files.staging.current
      .filter(([key]) => !promoted.has(key))
      .map(([key, row]) => entry(key, row, false, files.staging.builtAt)),
  }
}

/** The snapshot fields read from the store files, the policy and the CAS directory. */
export function storeSummary(repoPath: string, files: StoreFiles): StoreSummary {
  const policy = loadPolicy(repoPath)
  const present = casNames(files.atlasDir)
  return {
    builtAt: typeof files.projection.builtAt === "string" ? files.projection.builtAt.slice(0, 8) : "",
    gen: typeof files.projection.gen === "number" ? files.projection.gen : 0,
    stagingGen: typeof files.staging.gen === "number" ? files.staging.gen : 0,
    identity: typeof files.projection.identity === "string" ? files.projection.identity : null,
    casObjects: present.length,
    // `loadPolicy` builds null-prototype maps; the snapshot is plain JSON.
    policy: Object.fromEntries(Object.entries(policy.authz.scopes).map(([scope, actors]) => [scope, [...actors]])),
    t0Keywords: [...policy.t0Heuristic.keywords],
    sealed: files.projection.current.filter(([, row]) => row.seal === "proven").length,
    casAudit: casAudit(present, new Set(files.projection.cas)),
    generations: listNames(files.atlasDir)
      .filter((name) => GENERATION.test(name))
      .sort(),
    abstained: Array.isArray(files.projection.abstained) ? files.projection.abstained.length : 0,
  }
}

/** The CAS value an exact projection or staging answerRef names, found by the 12-character display prefix. */
export function readReasoning(files: StoreFiles, idPrefix: string): AtlasReasoningResult {
  const refs = new Set(
    [...files.projection.current, ...files.staging.current].flatMap(([, row]) =>
      typeof row.answerRef === "string" && row.answerRef.length > 0 && row.answerRef.slice(0, 12) === idPrefix
        ? [row.answerRef]
        : [],
    ),
  )
  // Prefix collisions are ambiguous evidence, never an arbitrary first answer.
  if (refs.size !== 1) return { state: "missing", id: idPrefix }
  const value = readCas(files, [...refs][0]!)
  if (value === undefined) return { state: "missing", id: idPrefix }
  return { state: "ok", id: idPrefix, text: typeof value === "string" ? value : JSON.stringify(value) }
}

function factRow(
  files: StoreFiles,
  key: string,
  row: CurrentNode,
  answerRef: string | undefined,
  promoted: boolean,
  rev: string,
): PendingFact {
  const obj = casFact(readCas(files, row.contentHash))
  const anchor = obj?.grounding?.entries?.[0]?.anchor
  return {
    rev,
    fact: {
      key,
      hash: row.contentHash,
      claim: row.claims[0] ?? "",
      file: row.primaryAnchor ?? "",
      family: row.family,
      tier: row.tier ?? "",
      scope: row.scope ?? "",
      derivedAt: rev.slice(0, 8),
      subtree: (anchor?.subtreeHash ?? "").slice(0, 16),
      obvious: obj?.obviousness?.rank ?? null,
      promoted,
      why: answerRef !== undefined && answerRef.length > 0 ? answerRef.slice(0, 12) : null,
      kind: obj?.kind ?? null,
      authoring: obj?.authoring ?? null,
      storedFreshness: obj?.freshness ?? null,
      obviousBy: obj?.obviousness?.by ?? null,
      anchor: anchor === undefined ? null : { kind: anchor.kind ?? "", qualifiedPath: anchor.qualifiedPath ?? "" },
      slot: row.slot ?? null,
      seal: row.seal ?? null,
      supersededBy: row.supersededBy ?? null,
      sameAs: row.sameAs ?? null,
      provenance: row.provenanceByClaim ?? null,
    },
  }
}

function sameFactRevision(left: CurrentNode, right: CurrentNode): boolean {
  return (
    left.contentHash === right.contentHash &&
    sameStrings(left.claims, right.claims) &&
    left.primaryAnchor === right.primaryAnchor &&
    left.family === right.family &&
    left.tier === right.tier &&
    left.scope === right.scope &&
    left.derivedAt === right.derivedAt &&
    left.slot === right.slot
  )
}

function sameStrings(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function casAudit(present: readonly string[], referenced: ReadonlySet<string>): AtlasCasAudit {
  const names = new Set(present)
  return {
    objects: names.size,
    referenced: referenced.size,
    missing: [...referenced].filter((hash) => !names.has(hash)).length,
    orphan: [...names].filter((hash) => !referenced.has(hash)).length,
  }
}

/** Every CAS value file name, `.atlas/cas/<dir>/<name>`; dot-names are skipped, as extract.py's glob skips them. */
function casNames(atlasDir: string): readonly string[] {
  const root = join(atlasDir, "cas")
  return listNames(root)
    .filter((dir) => !dir.startsWith("."))
    .flatMap((dir) => listNames(join(root, dir)).filter((name) => !name.startsWith(".")))
}

/**
 * Inspection keeps the carrier row when CAS is bad, but never derives kind, freshness or grounding from bytes that the
 * native content-address primitive rejects. With captured read sources, the exact artifact is also marked invalid.
 */
function readCas(files: StoreFiles, hash: string): unknown {
  if (!CAS_NAME.test(hash)) return undefined
  const path = join(files.atlasDir, "cas", hash.slice(0, 2), hash)
  const value = readJson(path, files.repoPath, files.sources)
  if (value === undefined) return undefined
  try {
    if (String(id(value)) === hash) return value
  } catch {
    // Canonicalization refusal is the same inspection outcome as an address mismatch.
  }
  if (files.repoPath !== undefined) files.sources?.invalid(relative(files.repoPath, path).split(sep).join("/"))
  return undefined
}

function casFact(value: unknown): CasFact | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as CasFact) : undefined
}

function readWire(path: string, repoPath?: string, sources?: AtlasReadSources): WireProjection {
  const raw = readJson(path, repoPath, sources)
  if (typeof raw !== "object" || raw === null) {
    if (repoPath !== undefined) sources?.invalid(relative(repoPath, path).split(sep).join("/"))
    return EMPTY_WIRE
  }
  const wire = raw as WireProjection
  if (!Array.isArray(wire.current) || !Array.isArray(wire.cas)) {
    if (repoPath !== undefined) sources?.invalid(relative(repoPath, path).split(sep).join("/"))
    return EMPTY_WIRE
  }
  if (wire.current.some((entry) => !isEntry(entry)) && repoPath !== undefined) {
    sources?.invalid(relative(repoPath, path).split(sep).join("/"))
  }
  return { ...wire, current: wire.current.filter(isEntry) }
}

/** A `[key, row]` pair whose row has the two fields every snapshot row reads; any other entry is dropped. */
function isEntry(entry: unknown): entry is readonly [string, CurrentNode] {
  if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string") return false
  const row: unknown = entry[1]
  if (typeof row !== "object" || row === null) return false
  const fields = row as { readonly contentHash?: unknown; readonly claims?: unknown }
  return typeof fields.contentHash === "string" && Array.isArray(fields.claims)
}

function readJson(path: string, repoPath?: string, sources?: AtlasReadSources): unknown {
  const rel = repoPath === undefined ? undefined : relative(repoPath, path).split(sep).join("/")
  try {
    const bytes = sources !== undefined && rel !== undefined ? sources.read(rel).bytes : readFileSync(path)
    return bytes === undefined ? undefined : JSON.parse(bytes.toString("utf8")) as unknown
  } catch {
    if (rel !== undefined) sources?.invalid(rel)
    return undefined
  }
}

function listNames(dir: string): readonly string[] {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}
