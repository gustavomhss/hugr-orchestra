import { basename, posix } from "node:path"
import { compileTerritoryIndex, nodeHashOfPath } from "@atlas/index"
import type { TerritoryCatalog } from "@atlas/index"
import { runGit } from "../run-git.js"
import type { CatalogIndexRead } from "./read-catalog-index.js"
import { readDigest } from "./read-source.js"
import type { AtlasCatalog, AtlasCatalogEdge, AtlasCatalogNode, AtlasReadManifest, AtlasSurfaceOptions } from "./types-read.js"

export interface CatalogCodeRead {
  readonly source: NonNullable<AtlasReadManifest["code"]>
  readonly files: readonly string[]
  readonly matchesHead: boolean
}

export interface CatalogCodeWitness {
  readonly source: Pick<CatalogCodeRead["source"], "revision" | "trackedDigest">
}

/** Enumerate the Git index even when no knowledge store, facts or code index exists. */
export function readCatalogCode(repoPath: string, mode?: "local"): CatalogCodeRead & { readonly recaptureWitness: () => CatalogCodeWitness } {
  const read = (args: readonly string[]) => gitRead(repoPath, args, mode)
  const stage = read(["ls-files", "--stage", "-z"])
  const revision = read(["rev-parse", "--verify", "HEAD"])?.trim() ?? null
  const tree = revision === null ? null : read(["rev-parse", `${revision}^{tree}`])?.trim() ?? null
  const files = [...new Set((stage ?? "").split("\0").filter(Boolean).flatMap((entry) => {
    const tab = entry.indexOf("\t")
    return tab === -1 ? [] : [entry.slice(tab + 1)]
  }))].sort()
  const trackedDigest = stage === undefined ? null : readDigest(stage)
  return {
    source: {
      revision,
      tree,
      trackedDigest,
      mode: "git-index",
      enumeration: stage === undefined ? "unavailable" : "complete",
      workingTreeConsumed: false,
    },
    files,
    matchesHead: revision !== null && read([
      "diff-index", "--cached", "--name-only", "-z",
      ...(mode === "local" ? ["--no-ext-diff", "--no-textconv"] : []),
      revision, "--",
    ]) === "",
    recaptureWitness() {
      const currentStage = read(["ls-files", "--stage", "-z"])
      const currentRevision = read(["rev-parse", "--verify", "HEAD"])?.trim() ?? null
      // Reuse only the deterministic digest of an identical input from this read. Both Git observations stay fresh.
      const currentDigest = currentStage === stage
        ? trackedDigest
        : currentStage === undefined ? null : readDigest(currentStage)
      return { source: { revision: currentRevision, trackedDigest: currentDigest } }
    },
  }
}

export function structuralCatalog(
  repoPath: string,
  code: CatalogCodeRead,
  index: CatalogIndexRead,
  territory: TerritoryCatalog | null,
  options: AtlasSurfaceOptions,
): Omit<AtlasCatalog, "manifestId"> {
  // Git and index files can repeat the same paths. Reuse their deterministic ancestors only for this call.
  const ancestors = new Map<string, readonly string[]>()
  const parentPaths = (path: string): readonly string[] => {
    const present = ancestors.get(path)
    if (present !== undefined) return present
    const value = parents(path)
    ancestors.set(path, value)
    return value
  }
  const tracked = new Set(code.files)
  const trackedDirectories = new Set(code.files.flatMap((file) => parentPaths(file)))
  const indexFiles = new Set(index.files)
  const indexDirectories = new Set(index.files.flatMap((file) => parentPaths(file)))
  // A stale index may call a current directory a file (or put a child under a current file). Preserve Git identity
  // and expose the conflict as a gap instead of changing the kind of a tracked object to make its edges fit.
  const conflicting = new Set(index.files.filter((file) => trackedDirectories.has(file) || indexDirectories.has(file) || parentPaths(file).some((parent) => tracked.has(parent) || indexFiles.has(parent))))
  const indexed = new Set(index.files.filter((file) => !conflicting.has(file)))
  const files = [...new Set([...tracked, ...indexed])].sort()
  const directories = [...new Set(files.flatMap((file) => parentPaths(file)))].sort()
  const territoryIndex = territory && territory.projectId === options.projectId ? compileTerritoryIndex(territory) : undefined
  const node = (path: string, kind: AtlasCatalogNode["kind"]): AtlasCatalogNode => ({
    id: path,
    path,
    kind,
    parentId: path === "." ? null : posix.dirname(path),
    label: path === "." ? basename(repoPath) : posix.basename(path),
    tracked: path === "." ? code.source.enumeration === "complete" : kind === "file" ? tracked.has(path) : trackedDirectories.has(path),
    indexed: kind === "file" && indexed.has(path),
    dependencyId: kind === "file" && indexed.has(path) ? String(nodeHashOfPath(path)) : null,
    territoryIndex: territoryIndex?.(path) ?? null,
  })
  const nodes = [node(".", "repo"), ...directories.filter((path) => path !== ".").map((path) => node(path, "directory")), ...files.map((path) => node(path, "file"))]
  const ids = new Set(nodes.map((entry) => entry.id))
  const dependencies = index.edges.filter((edge) => indexed.has(edge.from) && indexed.has(edge.to))
  const contains = nodes.flatMap((entry): AtlasCatalogEdge[] => entry.parentId === null || !ids.has(entry.parentId) ? [] : [{
    from: entry.parentId,
    to: entry.id,
    relation: "contains",
    source: entry.tracked ? "git-index" : "code-index",
  }])
  const unindexed = code.files.filter((path) => !indexed.has(path)).length
  const reasons = [
    ...(code.source.enumeration === "unavailable" ? ["git-enumeration-unavailable"] : []),
    ...(code.source.revision === null ? ["git-revision-unavailable"] : []),
    ...(!code.matchesHead ? ["git-index-not-bound-to-head"] : []),
    ...(index.source.state === "missing" ? ["code-index-missing"] : []),
    ...(index.failures > 0 ? ["code-index-artifact-unreadable"] : []),
    ...(index.source.state !== "missing" ? ["code-index-source-revision-unavailable"] : []),
    ...(unindexed > 0 ? ["tracked-files-without-index-coverage"] : []),
    ...(index.unresolved > 0 ? ["unresolved-dependency-edges"] : []),
    ...(index.dynamic > 0 ? ["dynamic-dependency-edges"] : []),
    ...(index.unmapped > 0 || index.discardedDocuments > 0 ? ["unmapped-index-document-or-edge"] : []),
    ...(index.identityConflicts > 0 ? ["ambiguous-native-dependency-identity"] : []),
    ...(conflicting.size > 0 ? ["catalog-path-kind-conflict"] : []),
    ...(territory !== null && territory.projectId !== options.projectId ? ["territory-project-identity-unavailable-or-mismatched"] : []),
  ]
  return {
    schemaVersion: 1,
    rootId: ".",
    nodes,
    edges: [...contains, ...dependencies],
    coverage: {
      // This is a combined structural/dependency catalog. File enumeration can be complete while dependencies
      // cannot: absence of a currentness attestation or unsupported-language inventory never licenses `complete`.
      classification: code.source.enumeration === "unavailable" ? "unknown" : "partial",
      universe: {
        scope: ".",
        revisions: code.source.revision === null ? [] : [code.source.revision],
        granularity: "file",
        relations: ["contains", "depends-on"],
        enumerated: code.source.enumeration === "complete",
        accessContextId: options.accessContextId ?? null,
      },
      extraction: {
        trackedFiles: tracked.size,
        indexedFiles: indexed.size,
        unindexedFiles: unindexed,
        unsupportedFiles: null,
        failedArtifacts: index.failures,
        // Native edge ledger counts are deduplicated by source/target/resolution, not SCIP occurrence counts.
        unresolvedReferences: index.unresolved,
        dynamicReferences: index.dynamic,
        unmappedReferences: index.unmapped,
        sourceRevisionKnown: false,
      },
      traversal: { direction: "none", maxDepth: null, reached: nodes.length, completed: code.source.enumeration === "complete", reason: code.source.enumeration === "complete" ? null : "git-enumeration-unavailable" },
      presentation: { returned: nodes.length, aggregated: 0, omitted: 0, paginated: false },
      reasons,
    },
  }
}

function parents(path: string): readonly string[] {
  const parts = path.split("/")
  return [".", ...parts.slice(0, -1).map((_, index) => parts.slice(0, index + 1).join("/"))]
}

function gitRead(repoPath: string, args: readonly string[], mode?: "local"): string | undefined {
  try {
    if (mode !== "local") return runGit(repoPath, args)
    // First read is safe before the project is trusted for execution. Use this project's own index,
    // disable fsmonitor and keep missing promisor objects from causing network traffic.
    const invoke = (timeout: number) => runGit(repoPath, ["--no-optional-locks", "--git-dir=.git", "--work-tree=.", "-c", "core.fsmonitor=false", ...args], {
      env: {
        ...process.env,
        GIT_ALLOW_PROTOCOL: "",
        GIT_NO_LAZY_FETCH: "1",
        GIT_OPTIONAL_LOCKS: "0",
        GIT_COMMON_DIR: undefined,
        GIT_INDEX_FILE: undefined,
        GIT_OBJECT_DIRECTORY: undefined,
        GIT_ALTERNATE_OBJECT_DIRECTORIES: undefined,
      },
      timeout,
      maxBuffer: 8 * 1024 * 1024,
    })
    const budget = 2_000
    const started = performance.now()
    try {
      return invoke(budget)
    } catch (error) {
      // Bun 1.3 on Windows can time out a synchronous spawn immediately after idle (oven-sh/bun#33932).
      // Only these read-only commands may use the remainder of the original deadline, once.
      const remaining = budget - Math.ceil(performance.now() - started)
      if (process.platform !== "win32" || !process.versions.bun || remaining <= 0 ||
        !(error instanceof Error) || !("code" in error) || error.code !== "ETIMEDOUT") return undefined
      return invoke(remaining)
    }
  } catch {
    return undefined
  }
}

