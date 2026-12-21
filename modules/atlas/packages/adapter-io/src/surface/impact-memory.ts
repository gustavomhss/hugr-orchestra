import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import type { MemoryRecord, Ref } from "@atlas/memory"
import { createDurableMemory } from "../memory-store.js"
import { createDurableOrientation } from "../orientation-store.js"
import { readDigest } from "./read-source.js"
import type { AtlasReadSources } from "./read-source.js"
import type { ImpactEntry } from "./impact-revision.js"
import type { ImpactOrientationCapture, ImpactOrientationSource } from "./impact-orientation-types.js"
import type { AtlasReadArtifact } from "./types-read.js"
import { inspectCapturedMemoryRecord } from "./captured-memory.js"

const FIXED = [
  ".atlas/memory.jsonl",
  ".atlas/review.jsonl",
  ".atlas/orientation.jsonl",
  ".atlas/project/review.jsonl",
  ".atlas/project/orientation.jsonl",
]

/** Native readers consume an isolated projection of the captured bytes, with no symlinks or mutable HEAD. */
export function captureImpactMemory(
  entries: ReadonlyMap<string, ImpactEntry>,
  sources: AtlasReadSources,
): ImpactOrientationCapture {
  const paths = [...new Set([...FIXED, ...[...entries.keys()].filter(memoryPath)])].sort()
  const obstructed = [...entries.values()].filter(
    (entry) =>
      [".atlas", ".atlas/project", ".atlas/members", ".atlas/project/memory-decisions"].includes(entry.path) ||
      /^\.atlas\/members\/[^/]+(?:\/memory)?$/.test(entry.path) ||
      (entry.mode !== "100644" &&
        entry.mode !== "100755" &&
        (entry.path.startsWith(".atlas/members/") ||
          entry.path.startsWith(".atlas/project/memory-decisions/") ||
          paths.includes(entry.path))),
  )
  obstructed.forEach((entry) => sources.read(entry.path))
  const artifacts = [...new Set([...paths, ...obstructed.map((entry) => entry.path)])].map(
    (path) => sources.read(path).artifact,
  )
  const temporary = mkdtempSync(join(tmpdir(), "atlas-impact-memory-"))
  const witnesses = new Map<string, AtlasReadArtifact[]>()
  try {
    for (const path of paths) {
      const captured = sources.read(path)
      if (captured.bytes === undefined) continue
      mkdirSync(dirname(join(temporary, path)), { recursive: true })
      writeFileSync(join(temporary, path), captured.bytes)
      indexWitnesses(captured.bytes.toString("utf8"), captured.artifact, witnesses)
    }
    const memory = createDurableMemory(temporary).read()
    const orientation = createDurableOrientation(temporary).read()
    const events = [...memory.log.values()]
    const records = events.flatMap((event) => {
      const inspected = inspectCapturedMemoryRecord(event.payload)
      if (
        inspected === undefined ||
        inspected.eventId !== String(event.id) ||
        inspected.contentHash !== String(event.contentHash)
      )
        return []
      const record = inspected.record
      const refs = refsOf(record)
      const grounded = refs.flatMap((ref): ImpactOrientationSource["refs"][number][] =>
        typeof ref === "string"
          ? []
          : [
              {
                kind: "code",
                id: ref.qualifiedPath,
                version: String(ref.subtreeHash),
                relation: "memory-grounding",
                descendants: ref.kind === "directory" || ref.kind === "repo" || ref.kind === "project",
              },
            ],
      )
      const row: ImpactOrientationSource = {
        value: {
          kind: "memory-record",
          nativeId: String(event.id),
          version: String(event.contentHash),
          sourceRevision: null,
          artifacts: witnesses.get(String(event.id)) ?? artifacts,
          // The content-keyed event is valid; structural freshness is not inferred from the current revision.
          status: "parsed",
          limitations: [
            ...(grounded.length
              ? ["memory-structural-reference-not-reverified"]
              : ["memory-structural-reference-unavailable"]),
            ...(refs.some((ref) => typeof ref === "string") ? ["memory-opaque-reference-not-traversed"] : []),
          ],
        },
        refs: grounded,
      }
      return [row]
    })
    const unreadable =
      obstructed.length > 0 ||
      artifacts.some((artifact) => artifact.state === "unreadable") ||
      memory.unreadable === true ||
      ("unreadable" in orientation && orientation.unreadable === true)
    const rejected = memory.rejected + orientation.rejected + events.length - records.length
    const limitations = [
      ...(unreadable ? ["historical-memory-unreadable"] : []),
      ...(rejected > 0 ? ["historical-memory-records-rejected"] : []),
      ...(orientation.log.size > 0 ? ["orientation-labels-without-source-anchors"] : []),
      ...(records.some((record) => record.refs.length === 0) ? ["memory-structural-reference-unavailable"] : []),
      ...(records.some((record) => record.value.limitations.includes("memory-opaque-reference-not-traversed"))
        ? ["memory-opaque-reference-not-traversed"]
        : []),
    ]
    return {
      sources: records,
      artifacts,
      scanned: events.length + orientation.log.size,
      partial: unreadable || rejected > 0,
      unreadable,
      limitations,
      memory: {
        digest: readDigest({ artifacts, events, orientation: [...orientation.log.values()], rejected, unreadable }),
        eventIds: events.map((event) => String(event.id)),
        orientationEventIds: [...orientation.log.keys()].map(String),
        rejected,
        unreadable,
      },
    }
  } catch {
    return {
      sources: [],
      artifacts,
      scanned: 0,
      partial: true,
      unreadable: true,
      limitations: ["historical-memory-unreadable"],
      memory: {
        digest: readDigest({ artifacts, unreadable: true }),
        eventIds: [],
        orientationEventIds: [],
        rejected: 0,
        unreadable: true,
      },
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

function memoryPath(path: string): boolean {
  return (
    /^\.atlas\/members\/[^/]+\/memory\/.+\.jsonl$/.test(path) ||
    /^\.atlas\/project\/memory-decisions\/[^/]+\.jsonl$/.test(path)
  )
}

function refsOf(record: MemoryRecord): readonly Ref[] {
  const entry = record.entry
  if ("grounding" in entry) return entry.grounding === undefined ? [] : [entry.grounding]
  if ("ref" in entry) return entry.ref === undefined ? [] : [entry.ref]
  if ("links" in entry) return entry.links
  return []
}

/** This maps already-validated native events back to their byte witnesses; it never admits a record. */
function indexWitnesses(text: string, artifact: AtlasReadArtifact, witnesses: Map<string, AtlasReadArtifact[]>): void {
  for (const line of text.split("\n")) {
    try {
      const value: unknown = JSON.parse(line)
      if (!recordOf(value)) continue
      const eventId = recordOf(value.indexed) && recordOf(value.indexed.ref) ? value.indexed.ref.eventId : value.id
      if (typeof eventId === "string") witnesses.set(eventId, [...(witnesses.get(eventId) ?? []), artifact])
    } catch {
      // The native durable readers count invalid lines; this lookup does not discard their diagnostics.
    }
  }
}

function recordOf(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
