import { readdirSync } from "node:fs"
import { join, posix, resolve } from "node:path"
import { deserializeSCIP, SymbolRole } from "@c4312/scip"
import { build, nodeHashOfPath } from "@atlas/index"
import type { ScipDocument } from "@atlas/index"
import { rootedPath, SCIP_INDEX_DIR_REL, SCIP_INDEX_REL, SCIP_ROOTS_FILE } from "../scip.js"
import { atlasReadDiagnostics, timeRead } from "./read-diagnostics.js"
import { freezeRead, readDigest } from "./read-source.js"
import type { AtlasReadSources } from "./read-source.js"
import type { AtlasCatalogEdge, AtlasReadManifest } from "./types-read.js"

export interface CatalogIndexRead {
  readonly source: NonNullable<AtlasReadManifest["index"]>
  readonly files: readonly string[]
  readonly edges: readonly AtlasCatalogEdge[]
  readonly unresolved: number
  readonly dynamic: number
  readonly unmapped: number
  readonly discardedDocuments: number
  readonly identityConflicts: number
  readonly failures: number
  readonly dependents: Readonly<Record<string, readonly string[]>>
  readonly dependentCount: Readonly<Record<string, number>>
  readonly scip: boolean
}

export interface CatalogIndexVerificationRead extends CatalogIndexRead {
  /** Decoded from the same captured bytes as source; never supplied by the compact catalog cache. */
  readonly documents: readonly ScipDocument[]
}

// One immutable compact generation globally. Switching repositories or source bytes evicts it; no captured
// sources, Buffers, protobufs or occurrence documents survive in this cache.
let catalog: { readonly key: string; readonly value: CatalogIndexRead } | undefined

/**
 * Decode the exact bytes whose digest is returned. The general SCIP reader's mtime/size memo cannot identify a
 * repeated UI read: an equal-length replacement on the same mtime would otherwise attach new identity to old edges.
 * Dependency derivation remains the native `build` operation, including its symbol canonicalization and local guard.
 */
export function readCatalogIndex(repoPath: string, sources: AtlasReadSources, mode: "summary"): CatalogIndexRead
export function readCatalogIndex(repoPath: string, sources: AtlasReadSources, mode?: "verification"): CatalogIndexVerificationRead
export function readCatalogIndex(
  repoPath: string,
  sources: AtlasReadSources,
  mode: "summary" | "verification" = "verification",
): CatalogIndexRead | CatalogIndexVerificationRead {
  const rootsPath = `${SCIP_INDEX_DIR_REL}/${SCIP_ROOTS_FILE}`
  const { directory, roots, captured } = timeRead("catalog.capture", () => {
    const directory = timeRead("catalog.enumerate", () => dumpFiles(repoPath))
    const single = sources.read(SCIP_INDEX_REL)
    const roots = directory.files.length === 0 ? {} : readRoots(sources, rootsPath)
    const dumps = [
      ...(single.artifact.state === "missing" ? [] : [{ path: SCIP_INDEX_REL, root: "" }]),
      ...directory.files.map((file) => ({ path: `${SCIP_INDEX_DIR_REL}/${file}`, root: roots?.[file] ?? "" })),
    ]
    return { directory, roots, captured: dumps.map((dump) => ({ ...dump, read: sources.read(dump.path) })) }
  })
  // Capture every current artifact before considering reuse. Roots, dump order/names and enumeration failures
  // participate independently; identical dump bytes under a different root do not describe the same catalog.
  const key = timeRead("catalog.key", () => readDigest({
    repository: resolve(repoPath),
    directoryUnreadable: directory.unreadable,
    artifacts: indexArtifacts(sources),
    dumps: captured.map((dump) => ({ path: dump.path, root: dump.root })),
  }))
  const cached = catalog
  const hit = mode === "summary" && cached !== undefined && cached.key === key
  if (atlasReadDiagnostics.hasSubscribers) atlasReadDiagnostics.publish({ stage: "catalog.cache", result: hit ? "hit" : mode === "verification" ? "verification" : "miss" })
  if (hit) return cached.value
  catalog = undefined
  const documents: ScipDocument[] = []
  const extractors: NonNullable<AtlasReadManifest["index"]>["extractors"][number][] = []
  const discarded: string[] = []
  const failed: string[] = directory.unreadable ? [SCIP_INDEX_DIR_REL] : []
  if (roots === undefined) failed.push(rootsPath)
  for (const dump of captured) {
    const bytes = dump.read.bytes
    if (bytes === undefined) {
      failed.push(dump.path)
      continue
    }
    if (roots === undefined) continue
    try {
      const raw = timeRead("catalog.deserialize", () => deserializeSCIP(bytes))
      extractors.push({
        artifact: dump.path,
        name: raw.metadata?.toolInfo?.name || null,
        version: raw.metadata?.toolInfo?.version || null,
        arguments: [...(raw.metadata?.toolInfo?.arguments ?? [])],
        root: dump.root,
      })
      for (const doc of raw.documents) {
        const relativePath = rootedPath(dump.root, doc.relativePath)
        if (relativePath === undefined || !catalogPath(relativePath)) {
          discarded.push(doc.relativePath)
          continue
        }
        documents.push({
          relativePath,
          indexer: raw.metadata?.toolInfo?.name || "unknown",
          occurrences: doc.occurrences.map((occurrence) => ({
            symbol: occurrence.symbol,
            role: (occurrence.symbolRoles & SymbolRole.Definition) !== 0 ? "definition" : "reference",
          })),
        })
      }
    } catch {
      sources.invalid(dump.path)
      failed.push(dump.path)
    }
  }
  const files = [...new Set(documents.map((doc) => doc.relativePath))].sort()
  const pathsByHash = new Map<string, string[]>()
  for (const path of files) {
    const hash = String(nodeHashOfPath(path))
    pathsByHash.set(hash, [...(pathsByHash.get(hash) ?? []), path])
  }
  // Kernel path hashing intentionally normalizes NFC. Two distinct native Git paths can share that hash;
  // their dependency endpoint is ambiguous, so never pick the last path and fabricate a correspondence.
  const pathOf = new Map([...pathsByHash].flatMap(([hash, paths]) => paths.length === 1 ? [[hash, paths[0]!] as const] : []))
  const ledger = timeRead("catalog.build", () => build({ path: ".", children: [] }, { documents })).edges
  const unmapped = ledger.filter((edge) => !pathOf.has(String(edge.from)) || (edge.to !== null && !pathOf.has(String(edge.to))))
  const edges = ledger.flatMap((edge): AtlasCatalogEdge[] => {
    const from = pathOf.get(String(edge.from))
    const to = edge.to === null ? undefined : pathOf.get(String(edge.to))
    if (edge.kind !== "resolved" || from === undefined || to === undefined) return []
    return [{ from, to, relation: "depends-on", source: "code-index" }]
  })
  const users = new Map<string, Set<string>>()
  for (const edge of edges) {
    if (edge.from === edge.to) continue
    users.set(edge.to, (users.get(edge.to) ?? new Set<string>()).add(edge.from))
  }
  const dependents = Object.fromEntries([...users].map(([path, values]) => [path, [...values].sort()]))
  const artifacts = indexArtifacts(sources)
  const state = failed.length > 0
    ? extractors.length > 0 ? "partial" : "unreadable"
    : captured.length === 0 ? "missing" : "available"
  const summary: CatalogIndexRead = timeRead("catalog.freeze", () => freezeRead({
    source: { state, digest: readDigest({ artifacts, directoryUnreadable: directory.unreadable }), sourceRevision: null, artifacts, extractors },
    files,
    edges,
    unresolved: ledger.filter((edge) => edge.kind === "unresolved").length,
    dynamic: ledger.filter((edge) => edge.kind === "dynamic").length,
    unmapped: unmapped.length,
    discardedDocuments: discarded.length,
    identityConflicts: [...pathsByHash.values()].filter((paths) => paths.length > 1).length,
    failures: failed.length,
    dependents,
    dependentCount: Object.fromEntries(Object.entries(dependents).map(([path, values]) => [path, values.length])),
    scip: captured.length > 0,
  }))
  if (state === "available" && summary.discardedDocuments === 0 && summary.identityConflicts === 0) {
    catalog = { key, value: summary }
  }
  return mode === "verification" ? { ...summary, documents } : summary
}

function indexArtifacts(sources: AtlasReadSources) {
  return sources.artifacts().filter((artifact) => artifact.path === SCIP_INDEX_REL || artifact.path.startsWith(`${SCIP_INDEX_DIR_REL}/`))
}

function dumpFiles(repoPath: string): { readonly files: readonly string[]; readonly unreadable: boolean } {
  try {
    return { files: readdirSync(join(repoPath, SCIP_INDEX_DIR_REL)).filter((file) => file.endsWith(".scip")).sort(), unreadable: false }
  } catch (cause) {
    const missing = typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT"
    return { files: [], unreadable: !missing }
  }
}

function readRoots(sources: AtlasReadSources, path: string): Readonly<Record<string, string>> | undefined {
  const captured = sources.read(path)
  if (captured.artifact.state === "missing") return {}
  if (captured.bytes === undefined) return undefined
  try {
    const raw: unknown = JSON.parse(captured.bytes.toString("utf8"))
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("invalid roots")
    return Object.fromEntries(Object.entries(raw).map(([file, root]) => {
      if (typeof root !== "string" || rootedPath("", root) === undefined) throw new Error("invalid root")
      const normalized = posix.normalize(root)
      return [file, normalized === "." ? "" : normalized]
    }))
  } catch {
    sources.invalid(path)
    return undefined
  }
}

/** An index path cannot be silently normalized into another native path. */
function catalogPath(path: string): boolean {
  return path.length > 0 && !path.includes("\0") && path.split("/").every((part) => part !== "" && part !== "." && part !== "..")
}
