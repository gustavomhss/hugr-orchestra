export * as ActivityLandedEvidence from "./activity-landed-evidence"

import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { Effect, Option } from "effect"
import path from "node:path"
import { ActivityActionLedger } from "./activity-action-ledger"
import type { ActivityAttestationLedger } from "./activity-attestation-ledger"

export type CommitObject = {
  /** This brand is distinct from Snapshot.ID / Git.TreeID, which identifies undo trees rather than commits. */
  readonly sha: ActivityAttestation.CommitSHA
  readonly type: "commit"
  readonly objectIdentity: string
  readonly directory: string
}

/** A trusted server-side reader must bind every fact to one current registered object and directory. */
export type Observation = {
  readonly target: ActivityActionLedger.Target
  readonly objectIdentity: string
  readonly directory: { readonly path: string; readonly kind: "directory" | "file" }
  /** Independent filesystem witness for copy identity and multiplicity, rechecked by isCurrent. */
  readonly copyProof: { readonly identity: string; readonly objectIdentity: string; readonly directory: string; readonly multiplicity: "unique" | "multiple" }
  readonly active: boolean
  readonly foreign: boolean
  readonly trackedDirty: boolean
  readonly cache: boolean
  /** Commit objects observed in this exact object store; this is not a landing or ancestry claim. */
  readonly commitObjects: readonly CommitObject[]
  readonly isCurrent: () => Effect.Effect<boolean, unknown>
}

export interface Source {
  readonly observe: (request: ActivityAttestation.LandedCommits) => Effect.Effect<Observation | undefined, unknown>
}

export interface Interface {
  /** Returns undefined unless an injected trusted source proves the exact current object and named commit objects. */
  readonly readCurrent: (request: ActivityAttestation.Request) =>
    Effect.Effect<{ readonly target: ActivityActionLedger.Target; readonly proof: ActivityAttestationLedger.LiveProof } | undefined, unknown>
}

/** No production source is currently wired; the absent-source adapter intentionally refuses every request. */
export function make(options?: { readonly actions: Effect.Success<typeof ActivityActionLedger.make>; readonly source: Source }): Interface {
  return {
    readCurrent(request) {
      return Effect.gen(function* () {
        if (!options || request.kind !== "landed-commits") return undefined
        const decoded = ActivityAttestation.decodeRequest(request)
        if (Option.isNone(decoded) || decoded.value.kind !== "landed-commits") return undefined
        const input = decoded.value
        if (!safeDirectory(input.directory) || new Set(input.commitSHAs).size !== input.commitSHAs.length) return undefined
        const registered = yield* options.actions.capture("attest", [input.target])
        if (!registered || registered.length !== 1) return undefined
        const durableTarget = registered[0]
        const observation = yield* options.source.observe(structuredClone(input))
        if (!observation || !sameTarget(observation.target, durableTarget) || !matches(input, observation)) return undefined
        if (!(yield* observation.isCurrent())) return undefined
        return {
          target: structuredClone(observation.target),
          proof: {
            objectIdentity: observation.objectIdentity,
            active: observation.active,
            foreign: observation.foreign,
            trackedDirty: observation.trackedDirty,
            cache: observation.cache,
            uniqueCopy: observation.copyProof.multiplicity === "unique",
            copyProof: structuredClone(observation.copyProof),
            snapshotState: "has-commits",
            directory: structuredClone(observation.directory),
          },
        }
      })
    },
  }
}

function sameTarget(observed: ActivityActionLedger.Target, durable: ActivityActionLedger.Target) {
  return observed.targetID === durable.targetID && observed.generation === durable.generation &&
    observed.kind === durable.kind && observed.label === durable.label && observed.owner === durable.owner &&
    observed.identity === durable.identity && observed.dirty === durable.dirty &&
    JSON.stringify(observed.members.toSorted()) === JSON.stringify(durable.members.toSorted()) &&
    JSON.stringify(observed.eligible.toSorted()) === JSON.stringify(durable.eligible.toSorted())
}

function matches(request: ActivityAttestation.LandedCommits, observation: Observation) {
  const target = observation.target
  if (target.kind !== "object" || target.targetID !== request.target.targetID || target.generation !== request.target.generation ||
    target.identity !== request.objectIdentity || target.label !== request.directory || observation.objectIdentity !== request.objectIdentity || target.dirty !== false ||
    !target.owner.trim() || !target.eligible.includes("attest") || observation.active || observation.foreign || observation.trackedDirty ||
    observation.cache || observation.directory.kind !== "directory" || observation.directory.path !== request.directory ||
    !safeDirectory(observation.directory.path) || !observation.copyProof.identity.trim() ||
    observation.copyProof.objectIdentity !== request.objectIdentity ||
    observation.copyProof.directory !== request.directory || !["unique", "multiple"].includes(observation.copyProof.multiplicity)) return false
  const seen = new Set(observation.commitObjects.map((object) => object.sha))
  return seen.size === observation.commitObjects.length && observation.commitObjects.every((object) =>
    /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(object.sha)) && request.commitSHAs.every((sha) =>
    observation.commitObjects.some((object) => object.sha === sha && object.type === "commit" &&
      object.objectIdentity === observation.objectIdentity && object.directory === observation.directory.path))
}

function safeDirectory(directory: string) {
  return !directory.includes("\\") && !/[\u0000-\u001f\u007f]/.test(directory) && !path.posix.isAbsolute(directory) &&
    !path.win32.isAbsolute(directory) && path.posix.normalize(directory) === directory &&
    directory.split("/").every((part) => part && part !== "." && part !== "..")
}
