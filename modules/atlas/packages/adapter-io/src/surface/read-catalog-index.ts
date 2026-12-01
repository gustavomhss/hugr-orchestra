import { readdirSync } from "node:fs"
import { join, posix } from "node:path"
import { deserializeSCIP, SymbolRole } from "@c4312/scip"
import { build, nodeHashOfPath } from "@atlas/index"
import type { ScipDocument } from "@atlas/index"
import { rootedPath, SCIP_INDEX_DIR_REL, SCIP_INDEX_REL, SCIP_ROOTS_FILE } from "../scip.js"
import { readDigest } from "./read-source.js"
import type { AtlasReadSources } from "./read-source.js"
import type { AtlasCatalogEdge, AtlasReadManifest } from "./types-read.js"

export interface CatalogIndexRead {
  readonly source: NonNullable<AtlasReadManifest["index"]>
  /** Decoded from the same captured bytes as source; used by the native verification oracle. */
  readonly documents: readonly ScipDocument[]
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

/**
 * Decode the exact bytes whose digest is returned. The general SCIP reader's mtime/size memo cannot identify a
 * repeated UI read: an equal-length replacement on the same mtime would otherwise attach new identity to old edges.
 * Dependency derivation remains the native `build` operation, including its symbol canonicalization and local guard.
 */
export function readCatalogIndex(repoPath: string, sources: AtlasReadSources): CatalogIndexRead {
  const directory = dumpFiles(repoPath)
  const single = sources.read(SCIP_INDEX_REL)
  const rootsPath = `${SCIP_INDEX_DIR_REL}/${SCIP_ROOTS_FILE}`
  const roots = directory.files.length === 0 ? {} : readRoots(sources, rootsPath)
  const dumps = [
    ...(single.artifact.state === "missing" ? [] : [{ path: SCIP_INDEX_REL, root: "" }]),
    ...directory.files.map((file) => ({ path: `${SCIP_INDEX_DIR_REL}/${file}`, root: roots?.[file] ?? "" })),
  ]
  const documents: ScipDocument[] = []
  const extractors: NonNullable<AtlasReadManifest["index"]>["extractors"][number][] = []
  const discarded: string[] = []
  const failed: string[] = directory.unreadable ? [SCIP_INDEX_DIR_REL] : []
  if (roots === undefined) failed.push(rootsPath)
  for (const dump of dumps) {
    const captured = sources.read(dump.path)
    if (captured.bytes === undefined) {
      failed.push(dump.path)
      continue
    }
    if (roots === undefined) continue
    try {
      const raw = deserializeSCIP(captured.bytes)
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
  const ledger = build({ path: ".", children: [] }, { documents }).edges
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
  const artifacts = sources.artifacts().filter((artifact) => artifact.path === SCIP_INDEX_REL || artifact.path.startsWith(`${SCIP_INDEX_DIR_REL}/`))
  const state = failed.length > 0
    ? extractors.length > 0 ? "partial" : "unreadable"
    : dumps.length === 0 ? "missing" : "available"
  return {
    source: { state, digest: readDigest({ artifacts, directoryUnreadable: directory.unreadable }), sourceRevision: null, artifacts, extractors },
    documents,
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
    scip: dumps.length > 0,
  }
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
