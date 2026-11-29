export * as ActivityLandedEvidence from "./activity-landed-evidence"

import { createHash } from "node:crypto"
import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { Effect, Option } from "effect"
import path from "node:path"
import { eq } from "drizzle-orm"
import { ActivityActionLedger } from "./activity-action-ledger"
import { ActivityActionLedgerTable } from "./activity-action-ledger.sql"
import { ActivityCustodyProvision } from "./activity-custody-provision"
import type { AppProcess } from "./process"
import type { Database } from "./database/database"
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

export type RegisteredUseProof = {
  readonly fingerprint: string
  readonly idle: boolean
  readonly isCurrent: (signal?: AbortSignal) => Promise<boolean>
}

export type RegisteredUseReader = (input: {
  readonly custodyRoot: string
  readonly worktree: string
  readonly identity: string
}, signal?: AbortSignal) => Promise<RegisteredUseProof | undefined>

export interface Interface {
  /** Returns undefined unless an injected trusted source proves the exact current object and named commit objects. */
  readonly readCurrent: (request: ActivityAttestation.Request) =>
    Effect.Effect<{ readonly target: ActivityActionLedger.Target; readonly proof: ActivityAttestationLedger.LiveProof } | undefined, unknown>
}

/** Composes protected checkout evidence with a fresh privileged whole-checkout use scan. */
export function registeredCheckoutSource(input: {
  readonly root: string
  readonly copyPairID: string
  readonly primaryRegistrationID: string
  readonly secondRegistrationID: string
  readonly database: Database.Interface
  readonly processService: AppProcess.Interface
  readonly actions: Effect.Success<typeof ActivityActionLedger.make>
  readonly inspectUse: RegisteredUseReader
}): Source {
  const readFacts = (request: ActivityAttestation.LandedCommits) => Effect.gen(function* () {
    if (request.target.targetID !== `landed-checkout-pair:${input.copyPairID}`) return undefined
    const checkout = yield* ActivityCustodyProvision.observeCheckoutPair({
      root: input.root,
      copyPairID: input.copyPairID,
      primaryRegistrationID: input.primaryRegistrationID,
      secondRegistrationID: input.secondRegistrationID,
      commitSHAs: request.commitSHAs,
    }, input.database, input.processService)
    if (!checkout) {
      const previous = yield* input.database.db.select().from(ActivityActionLedgerTable)
        .where(eq(ActivityActionLedgerTable.target_id, request.target.targetID)).get()
      if (previous?.observation.identity === request.objectIdentity && previous.observation.eligible.includes("attest"))
        yield* input.actions.record({ ...previous.observation, dirty: null, eligible: [] })
      return undefined
    }
    if (checkout.directory !== request.directory || checkout.observation.identity !== request.objectIdentity ||
      JSON.stringify(checkout.commitSHAs) !== JSON.stringify(request.commitSHAs)) return undefined
    const use = yield* Effect.tryPromise(async (signal) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const proof = await input.inspectUse({
          custodyRoot: input.root,
          worktree: checkout.primary.worktree,
          identity: checkout.primary.identity,
        }, signal)
        if (proof || signal.aborted) return proof
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 25))
      }
      return undefined
    }).pipe(Effect.orElseSucceed(() => undefined))
    if (!use?.idle || !use.fingerprint.trim()) return {
      checkout,
      use,
      observation: undefined,
    }
    const copyIdentity = createHash("sha256").update(JSON.stringify([
      checkout.copyPairID, checkout.primary.registrationID, checkout.second.registrationID,
      checkout.primary.identity, checkout.second.identity, checkout.primary.signature, checkout.second.signature,
      checkout.head, checkout.checkoutFingerprints, checkout.contentDigest, checkout.commitSHAs.toSorted(),
    ])).digest("hex")
    return {
      checkout,
      use,
      observation: {
        objectIdentity: checkout.observation.identity!,
        directory: { path: checkout.directory, kind: "directory" as const },
        copyProof: {
          identity: copyIdentity,
          objectIdentity: checkout.observation.identity!,
          directory: checkout.directory,
          multiplicity: "multiple" as const,
        },
        active: false,
        foreign: false,
        trackedDirty: false,
        cache: false,
        commitObjects: checkout.commitSHAs.map((sha) => ({
          sha: sha as ActivityAttestation.CommitSHA,
          type: "commit" as const,
          objectIdentity: checkout.observation.identity!,
          directory: checkout.directory,
        })),
      } satisfies Omit<Observation, "isCurrent" | "target">,
    }
  })

  return {
    observe(request) {
      return Effect.gen(function* () {
        const facts = yield* readFacts(request)
        if (!facts) return undefined
        if (!facts.observation) {
          yield* input.actions.record({ ...facts.checkout.observation, dirty: null, eligible: [] })
          return undefined
        }
        const target = yield* input.actions.record({ ...facts.checkout.observation, dirty: false, eligible: ["attest"] })
        const snapshot = facts.observation
        return {
          ...snapshot,
          target,
          isCurrent: () => Effect.gen(function* () {
            const current = yield* readFacts(request)
            if (!current?.observation || JSON.stringify(current.checkout.observation) !== JSON.stringify(facts.checkout.observation) ||
              JSON.stringify(current.observation) !== JSON.stringify(snapshot) || current.use?.fingerprint !== facts.use?.fingerprint ||
              !(yield* Effect.tryPromise((signal) => current.use!.isCurrent(signal)).pipe(Effect.orElseSucceed(() => false)))) return false
            return true
          }),
        }
      })
    },
  }
}

export function makeRegisteredCheckout(input: Parameters<typeof registeredCheckoutSource>[0]): Interface {
  return make({
    actions: input.actions,
    source: registeredCheckoutSource(input),
    refreshBeforeCapture: true,
  })
}

/** Without a trusted source this adapter refuses every request. */
export function make(options?: {
  readonly actions: Effect.Success<typeof ActivityActionLedger.make>
  readonly source: Source
  /** Refresh and admit a live source before capture when that source owns action eligibility. */
  readonly refreshBeforeCapture?: boolean
}): Interface {
  return {
    readCurrent(request) {
      return Effect.gen(function* () {
        if (!options || request.kind !== "landed-commits") return undefined
        const decoded = ActivityAttestation.decodeRequest(request)
        if (Option.isNone(decoded) || decoded.value.kind !== "landed-commits") return undefined
        const input = decoded.value
        if (!safeDirectory(input.directory) || new Set(input.commitSHAs).size !== input.commitSHAs.length) return undefined
        const observed = options.refreshBeforeCapture ? yield* options.source.observe(structuredClone(input)) : undefined
        if (options.refreshBeforeCapture && !observed) return undefined
        if (observed && (observed.target.targetID !== input.target.targetID || observed.objectIdentity !== input.objectIdentity)) return undefined
        const boundInput = observed ? { ...input, target: { targetID: observed.target.targetID, generation: observed.target.generation } } : input
        const registered = yield* options.actions.capture("attest", [boundInput.target])
        if (!registered || registered.length !== 1) return undefined
        const durableTarget = registered[0]
        const observation = options.refreshBeforeCapture ? observed : (yield* options.source.observe(structuredClone(input)))
        if (!observation || !sameTarget(observation.target, durableTarget) || !matches(boundInput, observation)) return undefined
        if (!(yield* observation.isCurrent())) {
          if (options.refreshBeforeCapture)
            yield* options.actions.record({ ...observation.target, dirty: null, eligible: [] })
          return undefined
        }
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
