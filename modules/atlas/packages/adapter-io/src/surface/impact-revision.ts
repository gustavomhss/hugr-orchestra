import { createHash } from "node:crypto"
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { build, nodeHashOfPath } from "@atlas/index"
import type { Axes, FileTree } from "@atlas/index"
import { planTreeIndexers } from "../indexer-report.js"
import { runGit } from "../run-git.js"
import { identifyReadManifest, readDigest } from "./read-source.js"
import type { AtlasReadSources } from "./read-source.js"
import { pendingFacts, readStoreFiles } from "./read-store.js"
import type { StoreFiles } from "./read-store.js"
import { readImpactIndex } from "./impact-index.js"
import { captureImpactOwn } from "./impact-own.js"
import { captureImpactMemory } from "./impact-memory.js"
import type { ImpactOrientationCapture } from "./impact-orientation-types.js"
import type { AtlasFact } from "./types.js"
import type { AtlasCoverage, AtlasReadArtifact, AtlasReadManifest } from "./types-read.js"
import type { AtlasImpactIndexerPlan, AtlasImpactIndexRun, AtlasImpactOptions } from "./types-impact.js"

export interface ImpactEntry {
  readonly path: string
  readonly mode: string
  readonly oid: string
  readonly bytes: Buffer
}

export interface ImpactRevision {
  readonly revision: string
  readonly entries: ReadonlyMap<string, ImpactEntry>
  readonly axes: Axes
  readonly manifest: AtlasReadManifest
  readonly coverage: AtlasCoverage
  readonly facts: readonly AtlasFact[]
  readonly knowledgeState: "available" | "missing" | "unreadable"
  readonly orientation: ImpactOrientationCapture
}

/** A side is read from its own detached checkout, then removed. The caller's checkout is never changed. */
export async function readImpactRevision(
  repoPath: string,
  revision: string,
  options: AtlasImpactOptions,
): Promise<ImpactRevision> {
  const temporary = mkdtempSync(join(tmpdir(), "atlas-impact-"))
  const directory = join(temporary, "revision")
  const lifecycle = { added: false }
  try {
    runGit(repoPath, [
      "-c",
      "core.autocrlf=false",
      "-c",
      "core.eol=lf",
      "worktree",
      "add",
      "--detach",
      directory,
      revision,
    ])
    lifecycle.added = true
    return await captureRevision(repoPath, directory, revision, options)
  } finally {
    try {
      if (lifecycle.added) runGit(repoPath, ["worktree", "remove", "--force", directory])
    } finally {
      rmSync(temporary, { recursive: true, force: true })
    }
  }
}

async function captureRevision(
  repoPath: string,
  directory: string,
  revision: string,
  options: AtlasImpactOptions,
): Promise<ImpactRevision> {
  const entries = captureEntries(directory, revision)
  const tree = entryTree(entries)
  const hashes = new Map<string, string>()
  const inspect = (node: FileTree) => {
    const hash = String(nodeHashOfPath(node.path))
    if (hashes.has(hash) && hashes.get(hash) !== node.path) throw new Error("native-path-identity-conflict")
    hashes.set(hash, node.path)
    node.children.forEach(inspect)
  }
  inspect(tree)
  const sources = retainedSources(entries)
  const store = readStoreFiles(directory, sources)
  // Promoted facts are inspected at the chosen commit; candidates do not become historical guidance.
  const facts = capturedFacts(store, sources)
  const projection = sources.read(".atlas/projection.json").artifact
  const staging = sources.read(".atlas/staging.json").artifact
  const policy = sources.read(".atlas/policy.json").artifact
  const own = captureImpactOwn(directory, entries, sources, options.projectId)
  const memory = captureImpactMemory(entries, sources)
  const orientation: ImpactOrientationCapture = {
    sources: [...own.sources, ...memory.sources],
    artifacts: [...own.artifacts, ...memory.artifacts],
    scanned: own.scanned + memory.scanned,
    partial: own.partial || memory.partial,
    unreadable: own.unreadable || memory.unreadable,
    limitations: [...new Set([...own.limitations, ...memory.limitations])].sort(),
  }
  const knowledgeState =
    projection.state === "available" ? "available" : projection.state === "missing" ? "missing" : "unreadable"
  const planned = planTreeIndexers(tree, basename(repoPath))
  const plans = planned.configured.flatMap((item): AtlasImpactIndexerPlan[] => {
    const output = item.plan.args[item.plan.args.indexOf("--output") + 1]
    if (!item.plan.version || !output || !canonicalImpactPath(output)) return []
    const arguments_ = [
      ...item.plan.args,
      ...(item.plan.tool === "scip-typescript" && !entries.has("tsconfig.json") ? ["--infer-tsconfig"] : []),
    ]
    return [{ tool: item.plan.tool, version: item.plan.version, arguments: arguments_, output, files: item.files }]
  })
  const writable = plans.filter((plan) => safeOutput(entries, plan.output))
  const runs: AtlasImpactIndexRun[] = []
  if (options.indexRevision && writable.length > 0) {
    for (const plan of writable) {
      // A successful process must create its output anew; a committed stale dump cannot satisfy the receipt.
      rmSync(join(directory, plan.output), { force: true })
      mkdirSync(dirname(join(directory, plan.output)), { recursive: true })
    }
    try {
      const packageRoots = [...entries.keys()]
        .filter((path) => path === "package.json" || path.endsWith("/package.json"))
        .map((path) => (path === "package.json" ? "." : path.slice(0, -"/package.json".length)))
      runs.push(...(await options.indexRevision({ directory, revision, plans: writable, packageRoots })))
    } catch {
      runs.push(
        ...writable.map((plan) => ({ ...plan, exitCode: null, reason: "indexer-execution-failed", limitations: [] })),
      )
    }
    assertUnchanged(directory, revision, entries, new Set(writable.map((plan) => plan.output)))
  }
  const index = readImpactIndex(directory, revision, entries, writable, runs)
  const axes = build(tree, { documents: index.documents })
  const casArtifacts = sources.artifacts().filter((artifact) => artifact.path.startsWith(".atlas/cas/"))
  const reasons = [
    ...index.reasons,
    ...(writable.length !== plans.length ? ["index-output-obstructed"] : []),
    ...(planned.holes.length ? ["unsupported-source-regions"] : []),
    ...(knowledgeState === "missing" ? ["historical-knowledge-unavailable"] : []),
    ...(knowledgeState === "unreadable" ? ["historical-knowledge-unreadable"] : []),
    ...(casArtifacts.some((artifact) => artifact.state !== "available")
      ? ["historical-fact-versions-unavailable"]
      : []),
    ...(!options.projectId ? ["host-project-identity-unavailable"] : []),
    ...(!options.accessContextId ? ["host-access-context-unavailable"] : []),
  ]
  const trackedFiles = entries.size
  const unindexedFiles = [...entries.keys()].filter((path) => !index.files.has(path)).length
  const unsupportedFiles =
    planned.holes.reduce((count, item) => count + item.files, 0) +
    [...entries.values()].filter((entry) => entry.mode !== "100644" && entry.mode !== "100755").length
  // The universe includes every tracked file, including configuration and unknown language extensions.
  // A known closure cannot prove that an unextracted region contains no additional consumer.
  const coverageReasons = [
    ...new Set([
      ...reasons,
      ...(unindexedFiles ? ["unindexed-source-regions"] : []),
      ...(unsupportedFiles ? ["unsupported-source-regions"] : []),
      ...(axes.edges.some((edge) => edge.kind === "unresolved") ? ["unresolved-targets-in-universe"] : []),
      ...(axes.edges.some((edge) => edge.kind === "dynamic") ? ["dynamic-targets-in-universe"] : []),
    ]),
  ].sort()
  const manifest = identifyReadManifest({
    schemaVersion: 1,
    canonicalization: "atlas-read-tuples-v1",
    projectId: options.projectId ?? null,
    code: {
      revision,
      tree: runGit(directory, ["rev-parse", `${revision}^{tree}`]).trim(),
      trackedDigest: readDigest([...entries.values()].map(({ path, mode, oid }) => ({ path, mode, oid }))),
      mode: "git-tree",
      enumeration: "complete",
      workingTreeConsumed: false,
    },
    index: index.source,
    knowledge: {
      projection: {
        ...projection,
        generation: generation(store.projection.gen),
        sourceRevision: typeof store.projection.builtAt === "string" ? store.projection.builtAt : null,
      },
      staging: {
        ...staging,
        generation: generation(store.staging.gen),
        sourceRevision: typeof store.staging.builtAt === "string" ? store.staging.builtAt : null,
      },
      casDigest: readDigest(casArtifacts),
      casArtifacts,
      readMode: "inspection",
    },
    ...(own.ownership === undefined ? {} : { ownership: own.ownership }),
    ...(memory.memory === undefined ? {} : { memory: memory.memory }),
    policy: { digest: readDigest(policy), artifact: policy, accessContextId: options.accessContextId ?? null },
    observationDigest: readDigest({
      revision,
      entries: [...entries.values()].map(({ path, mode, oid }) => ({ path, mode, oid })),
      facts,
      index: index.source,
      orientation,
    }),
    consistency: {
      // Knowledge bytes are historical observations; their stored grounding revision remains explicit above.
      // Only the revision-bound code/index pair supplies path witnesses.
      state: "coherent",
      sources: ["code", "index", "knowledge", "ownership", "memory", "policy"],
      limitations: coverageReasons,
    },
  })
  const coverage: AtlasCoverage = {
    classification: coverageReasons.length ? "partial" : "complete",
    universe: {
      scope: ".",
      revisions: [revision],
      granularity: "file",
      relations: ["contains", "depends-on"],
      enumerated: true,
      accessContextId: options.accessContextId ?? null,
    },
    extraction: {
      trackedFiles,
      indexedFiles: index.files.size,
      unindexedFiles,
      unsupportedFiles,
      failedArtifacts: index.failures,
      unresolvedReferences: axes.edges.filter((edge) => edge.kind === "unresolved").length,
      dynamicReferences: axes.edges.filter((edge) => edge.kind === "dynamic").length,
      unmappedReferences: index.discarded,
      sourceRevisionKnown: index.source.sourceRevision === revision,
    },
    traversal: { direction: "dependents", maxDepth: null, reached: 0, completed: true, reason: null },
    presentation: { returned: 0, aggregated: 0, omitted: 0, paginated: false },
    reasons: coverageReasons,
  }
  return { revision, entries, axes, manifest, coverage, facts, knowledgeState, orientation }
}

function captureEntries(directory: string, revision: string): ReadonlyMap<string, ImpactEntry> {
  const format = runGit(directory, ["rev-parse", "--show-object-format"]).trim()
  if (format !== "sha1" && format !== "sha256") throw new Error("git-object-format-unsupported")
  return new Map(
    runGit(directory, ["ls-tree", "-r", "-z", "--full-tree", revision])
      .split("\0")
      .filter(Boolean)
      .map((record) => {
        const tab = record.indexOf("\t")
        const [mode, kind, oid] = record.slice(0, tab).split(" ")
        const path = record.slice(tab + 1)
        if (tab < 0 || !mode || !oid || !canonicalImpactPath(path) || path.includes("\ufffd"))
          throw new Error("git-tree-entry-invalid")
        const bytes =
          mode === "160000" && kind === "commit"
            ? Buffer.from(oid)
            : mode === "120000"
              ? Buffer.from(runGit(directory, ["cat-file", "blob", oid]))
              : readFileSync(join(directory, path))
        if (mode !== "160000" && gitBlobHash(bytes, format) !== oid) throw new Error("checkout-source-mismatch")
        return [path, { path, mode, oid, bytes }] as const
      }),
  )
}

function assertUnchanged(
  directory: string,
  revision: string,
  entries: ReadonlyMap<string, ImpactEntry>,
  outputs: ReadonlySet<string>,
): void {
  if (runGit(directory, ["rev-parse", "HEAD"]).trim() !== revision) throw new Error("revision-mutated-during-indexing")
  runGit(directory, ["diff-index", "--cached", "--quiet", revision, "--"])
  for (const entry of entries.values()) {
    if (outputs.has(entry.path) || entry.mode === "160000") continue
    const path = join(directory, entry.path)
    const bytes =
      entry.mode === "120000" && lstatSync(path).isSymbolicLink() ? Buffer.from(readlinkSync(path)) : readFileSync(path)
    if (!bytes.equals(entry.bytes)) throw new Error("revision-mutated-during-indexing")
  }
}

function gitBlobHash(bytes: Buffer, algorithm: "sha1" | "sha256"): string {
  return createHash(algorithm).update(`blob ${bytes.length}\0`).update(bytes).digest("hex")
}

function entryTree(entries: ReadonlyMap<string, ImpactEntry>): FileTree {
  const root = { path: ".", children: [] as FileTree[] }
  const directories = new Map<string, { path: string; children: FileTree[] }>([[".", root]])
  for (const entry of entries.values()) {
    const parts = entry.path.split("/")
    const parent = parts.slice(0, -1).reduce((previous, _part, index) => {
      const path = parts.slice(0, index + 1).join("/")
      const current = directories.get(path) ?? { path, children: [] as FileTree[] }
      if (!directories.has(path)) {
        directories.set(path, current)
        previous.children.push(current)
      }
      return current
    }, root)
    parent.children.push({ path: entry.path, children: [], content: entry.bytes.toString("utf8") })
  }
  return root
}

function retainedSources(entries: ReadonlyMap<string, ImpactEntry>): AtlasReadSources {
  const artifacts = new Map<string, AtlasReadArtifact>()
  return {
    read(path) {
      const entry = entries.get(path)
      const bytes = entry && (entry.mode === "100644" || entry.mode === "100755") ? entry.bytes : undefined
      // A tracked file/symlink where a parent directory is required is unreadable, never proven absent.
      const obstructed = path
        .split("/")
        .slice(0, -1)
        .some((_part, index) =>
          entries.has(
            path
              .split("/")
              .slice(0, index + 1)
              .join("/"),
          ),
        )
      const artifact: AtlasReadArtifact = artifacts.get(path) ?? {
        path,
        state: entry ? (bytes ? "available" : "unreadable") : obstructed ? "unreadable" : "missing",
        digest: bytes ? readDigest({ bytes: bytes.toString("hex") }) : null,
        bytes: bytes?.length ?? null,
      }
      artifacts.set(path, artifact)
      return { artifact, ...(bytes ? { bytes } : {}) }
    },
    invalid(path) {
      const artifact = artifacts.get(path)
      if (artifact?.state === "available") artifacts.set(path, { ...artifact, state: "invalid" })
    },
    artifacts: () => [...artifacts.values()].sort((a, b) => a.path.localeCompare(b.path)),
  }
}

function safeOutput(entries: ReadonlyMap<string, ImpactEntry>, output: string): boolean {
  const segments = output.split("/")
  return segments.every((_segment, index) => {
    const entry = entries.get(segments.slice(0, index + 1).join("/"))
    return !entry || (index === segments.length - 1 && (entry.mode === "100644" || entry.mode === "100755"))
  })
}

export function canonicalImpactPath(path: string): boolean {
  return (
    path.length > 0 &&
    !path.includes("\0") &&
    !path.includes("\\") &&
    path.split("/").every((part) => part !== "" && part !== "." && part !== "..")
  )
}

function generation(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function capturedFacts(store: StoreFiles, sources: AtlasReadSources): readonly AtlasFact[] {
  try {
    const observed = pendingFacts({ ...store, staging: { current: [], cas: [] } }).facts.map((item) => item.fact)
    const facts = observed.filter(
      (fact) =>
        typeof fact.key === "string" &&
        typeof fact.hash === "string" &&
        typeof fact.claim === "string" &&
        typeof fact.file === "string" &&
        (fact.anchor === null || typeof fact.anchor.qualifiedPath === "string"),
    )
    if (facts.length !== observed.length) sources.invalid(".atlas/projection.json")
    return facts
  } catch {
    sources.invalid(".atlas/projection.json")
    return []
  }
}
