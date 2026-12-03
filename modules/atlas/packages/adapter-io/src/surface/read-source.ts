import { createHash } from "node:crypto"
import { readFileSync, statSync } from "node:fs"
import { join, resolve } from "node:path"
import { id } from "@atlas/kernel"
import { atlasReadDiagnostics, timeRead } from "./read-diagnostics.js"
import type { AtlasReadArtifact, AtlasReadManifest, AtlasReadOperation, AtlasReadOperationIdentity } from "./types-read.js"

export interface AtlasArtifactRead {
  readonly artifact: AtlasReadArtifact
  readonly bytes?: Buffer
}

/** A snapshot consumes each captured artifact once, including absent/invalid artifacts. */
export interface AtlasReadSources {
  read(path: string): AtlasArtifactRead
  invalid(path: string): void
  artifacts(): readonly AtlasReadArtifact[]
}

// Only short identities survive a capture. Bound retention across artifacts and repositories; never retain the
// input Buffer, hexadecimal or canonical preimage. A fresh byte fingerprint, not file metadata, permits a hit.
const artifactDigests = new Map<string, { readonly fingerprint: string; readonly bytes: number; readonly digest: string }>()
const ARTIFACT_DIGEST_LIMIT = 32

export function createReadSources(repoPath: string): AtlasReadSources {
  const reads = new Map<string, AtlasArtifactRead>()
  return {
    read(path) {
      const present = reads.get(path)
      if (present !== undefined) return present
      const captured = readArtifact(repoPath, path)
      reads.set(path, captured)
      return captured
    },
    invalid(path) {
      const present = reads.get(path)
      if (present?.artifact.state !== "available") return
      reads.set(path, { ...present, artifact: { ...present.artifact, state: "invalid" } })
    },
    artifacts: () => [...reads.values()].map((value) => value.artifact).sort((a, b) => compare(a.path, b.path)),
  }
}

export function readArtifact(repoPath: string, path: string): AtlasArtifactRead {
  try {
    if (!timeRead("artifact.stat", () => statSync(join(repoPath, path))).isFile()) {
      if (atlasReadDiagnostics.hasSubscribers) atlasReadDiagnostics.publish({ stage: "artifact.capture", result: "unreadable" })
      return { artifact: { path, state: "unreadable", digest: null, bytes: null } }
    }
    const bytes = timeRead("artifact.readFile", () => readFileSync(join(repoPath, path)))
    if (atlasReadDiagnostics.hasSubscribers) atlasReadDiagnostics.publish({ stage: "artifact.capture", result: "available", bytes: bytes.length })
    return { artifact: { path, state: "available", digest: artifactDigest(repoPath, path, bytes), bytes: bytes.length }, bytes }
  } catch (cause) {
    const missing = typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT"
    const state = missing ? "missing" : "unreadable"
    if (atlasReadDiagnostics.hasSubscribers) atlasReadDiagnostics.publish({ stage: "artifact.capture", result: state })
    return { artifact: { path, state, digest: null, bytes: null } }
  }
}

function artifactDigest(repoPath: string, path: string, bytes: Buffer): string {
  const key = JSON.stringify([resolve(repoPath), path])
  // Hash current bytes through the host's native crypto implementation, including on a cache hit. This SHA-256
  // is only a private discriminator: artifacts and manifests keep the original canonical kernel id below.
  const fingerprint = timeRead("artifact.freshSha256", () => createHash("sha256").update(bytes).digest("hex"))
  const previous = artifactDigests.get(key)
  const hit = previous !== undefined && previous.fingerprint === fingerprint && previous.bytes === bytes.length
  if (atlasReadDiagnostics.hasSubscribers) atlasReadDiagnostics.publish({ stage: "artifact.digestCache", result: hit ? "hit" : "miss" })
  const digest = hit
    ? previous.digest
    : timeRead("artifact.canonicalDigest", () => String(id({ bytes: bytes.toString("hex") })))
  artifactDigests.delete(key)
  artifactDigests.set(key, { fingerprint, bytes: bytes.length, digest })
  if (artifactDigests.size > ARTIFACT_DIGEST_LIMIT) {
    const oldest = artifactDigests.keys().next().value
    if (oldest !== undefined) artifactDigests.delete(oldest)
  }
  return digest
}

/**
 * Versioned adapter canonicalization around the native Atlas identity primitive. Records become sorted tuples:
 * the kernel's fact-only exclusions (`status`, `grounding`, `freshness`) must NOT erase read semantics. Strings
 * become UTF-8 hex so distinct native Git paths are not collapsed by the kernel's intentional NFC treatment.
 * Presentation and observation time never enter the semantic object supplied by callers.
 */
export function readDigest(value: unknown): string {
  return timeRead("read.canonicalDigest", () => String(id({ canonicalization: "atlas-read-tuples-v1", value: tuples(value) })))
}

export function identifyReadManifest(value: Omit<AtlasReadManifest, "manifestId">): AtlasReadManifest {
  return freezeRead({ ...structuredClone(value), manifestId: readDigest(value) })
}

/** Used by read consumers to refuse single-revision claims before performing a calculation. */
export function identifyReadOperation(
  manifest: AtlasReadManifest,
  operation: AtlasReadOperation,
  options: { readonly requireCoherent?: boolean } = {},
): AtlasReadOperationIdentity {
  if (options.requireCoherent === true && manifest.consistency.state !== "coherent") {
    throw new Error("mixed-read-manifest: this operation requires a coherent source revision")
  }
  if (operation.maxDepth !== null && (!Number.isSafeInteger(operation.maxDepth) || operation.maxDepth < 0)) {
    throw new Error("invalid-read-operation: maxDepth must be a non-negative integer or null")
  }
  const normalized: AtlasReadOperation = {
    kind: operation.kind,
    scope: operation.scope,
    granularity: operation.granularity,
    relations: [...new Set(operation.relations)].sort(compare),
    direction: operation.direction,
    maxDepth: operation.maxDepth,
    quantifier: operation.quantifier,
    predicates: structuredClone(operation.predicates),
    policy: structuredClone(operation.policy),
  }
  const operationDigest = readDigest(normalized)
  return freezeRead({
    operation: normalized,
    operationDigest,
    manifestId: manifest.manifestId,
    cacheKey: readDigest({ manifestId: manifest.manifestId, operationDigest }),
  })
}

function tuples(value: unknown): unknown {
  if (value === null) return ["null"]
  if (value === undefined) return ["undefined"]
  if (typeof value === "string") return ["string", Buffer.from(value, "utf8").toString("hex")]
  if (typeof value === "boolean") return ["boolean", value]
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("read identity requires finite JSON numbers")
    return ["number", Object.is(value, -0) ? "0" : String(value)]
  }
  if (Array.isArray(value)) return ["array", value.map(tuples)]
  if (typeof value === "object") {
    return ["record", Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => compare(a, b)).map(([key, item]) => [tuples(key), tuples(item)])]
  }
  throw new Error("read identity requires JSON values")
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function freezeRead<T>(value: T): T {
  if (typeof value !== "object" || value === null || Object.isFrozen(value)) return value
  Object.values(value).forEach(freezeRead)
  return Object.freeze(value)
}
