import { lstatSync } from "node:fs"
import { join } from "node:path"
import { deserializeSCIP, SymbolRole } from "@c4312/scip"
import type { ScipDocument } from "@atlas/index"
import { readArtifact, readDigest } from "./read-source.js"
import type { AtlasReadArtifact, AtlasReadManifest } from "./types-read.js"
import type { AtlasImpactIndexerPlan, AtlasImpactIndexRun } from "./types-impact.js"
import type { ImpactEntry } from "./impact-revision.js"

/** Only artifacts freshly created by a successful isolated run can enter a revision's dependency graph. */
export function readImpactIndex(
  directory: string,
  revision: string,
  entries: ReadonlyMap<string, ImpactEntry>,
  plans: readonly AtlasImpactIndexerPlan[],
  runs: readonly AtlasImpactIndexRun[],
): {
  readonly source: NonNullable<AtlasReadManifest["index"]>
  readonly documents: readonly ScipDocument[]
  readonly files: ReadonlySet<string>
  readonly failures: number
  readonly discarded: number
  readonly reasons: readonly string[]
} {
  const documents: ScipDocument[] = []
  const artifacts: AtlasReadArtifact[] = []
  const extractors: NonNullable<AtlasReadManifest["index"]>["extractors"][number][] = []
  const reasons = new Set<string>()
  const counters = { failures: 0, discarded: 0, accepted: 0 }
  for (const plan of plans) {
    const matching = runs.filter(
      (run) =>
        run.tool === plan.tool &&
        run.version === plan.version &&
        run.output === plan.output &&
        readDigest(run.arguments) === readDigest(plan.arguments),
    )
    if (matching.length !== 1 || matching[0]!.exitCode !== 0) {
      if (matching.length) counters.failures++
      reasons.add(matching.length ? "indexer-execution-failed" : "revision-index-unavailable")
      continue
    }
    matching[0]!.limitations.forEach((reason) => reasons.add(reason))
    const read = regularOutput(directory, plan.output)
      ? readArtifact(directory, plan.output)
      : { artifact: { path: plan.output, state: "unreadable" as const, digest: null, bytes: null }, bytes: undefined }
    artifacts.push(read.artifact)
    if (!read.bytes) {
      counters.failures++
      reasons.add("revision-index-unreadable")
      continue
    }
    try {
      const raw = deserializeSCIP(read.bytes)
      counters.accepted++
      extractors.push({
        artifact: plan.output,
        name: plan.tool,
        version: plan.version,
        arguments: plan.arguments,
        root: "",
      })
      for (const doc of raw.documents) {
        const entry = entries.get(doc.relativePath)
        if (!entry || (entry.mode !== "100644" && entry.mode !== "100755")) {
          counters.discarded++
          reasons.add("index-document-outside-pinned-sources")
          continue
        }
        if (doc.text && doc.text !== entry.bytes.toString("utf8")) {
          counters.discarded++
          reasons.add("index-document-source-mismatch")
          continue
        }
        documents.push({
          relativePath: entry.path,
          indexer: plan.tool,
          occurrences: doc.occurrences.map((occurrence) => ({
            symbol: occurrence.symbol,
            role: (occurrence.symbolRoles & SymbolRole.Definition) !== 0 ? "definition" : "reference",
          })),
        })
      }
    } catch {
      counters.failures++
      artifacts[artifacts.length - 1] = { ...read.artifact, state: "invalid" }
      reasons.add("revision-index-unreadable")
    }
  }
  if (!counters.accepted) reasons.add("revision-index-unavailable")
  const state = counters.accepted
    ? reasons.size
      ? "partial"
      : "available"
    : counters.failures
      ? "unreadable"
      : "missing"
  return {
    source: {
      state,
      digest: readDigest({ artifacts, runs }),
      sourceRevision: counters.accepted ? revision : null,
      artifacts,
      extractors,
    },
    documents,
    files: new Set(documents.map((doc) => doc.relativePath)),
    failures: counters.failures,
    discarded: counters.discarded,
    reasons: [...reasons].sort(),
  }
}

function regularOutput(directory: string, path: string): boolean {
  const parts = path.split("/")
  try {
    return parts.every((_part, index) => {
      const stat = lstatSync(join(directory, ...parts.slice(0, index + 1)))
      return !stat.isSymbolicLink() && (index === parts.length - 1 ? stat.isFile() : stat.isDirectory())
    })
  } catch {
    return false
  }
}
