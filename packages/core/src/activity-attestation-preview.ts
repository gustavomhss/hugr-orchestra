export * as ActivityAttestationPreview from "./activity-attestation-preview"

import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { Effect, Option } from "effect"
import path from "node:path"
import type { ActivityActionLedger } from "./activity-action-ledger"
import type { ActivityAttestationLedger } from "./activity-attestation-ledger"

export type ApprovalRequest = ActivityAttestation.ApprovalRequest

export function decodeApprovalRequest(input: unknown) {
  return ActivityAttestation.decodeApprovalRequest(input)
}

export function sameAttestationRequest(left: ActivityAttestation.Request, right: ActivityAttestation.Request) {
  return ActivityAttestation.sameRequest(left, right)
}

const confirmationBrand: unique symbol = Symbol("activity-attestation-confirmation")

export type Preview = {
  readonly previewID: string
  readonly kind: ActivityAttestation.Request["kind"]
  readonly target: ActivityAttestation.Binding
  readonly objectIdentity: string
  readonly statement: string
  readonly expiresAt: number
  readonly request: ActivityAttestation.Request
}

/** Opaque capability minted only after the injected Native Desktop approval verifier accepts a preview. */
export type ApprovedConfirmation = { readonly [confirmationBrand]: true }
export type BootstrapVerifier = (preview: Preview, authorization: unknown) => Effect.Effect<boolean, unknown>

type Evidence = {
  readonly target: ActivityActionLedger.Target
  readonly proof: ActivityAttestationLedger.LiveProof
}

type Entry = {
  readonly preview: Preview
  readonly request: ActivityAttestation.Request
  readonly evidence: Evidence
}

export interface Interface {
  readonly preview: (request: ActivityAttestation.Request) => Effect.Effect<Preview | undefined, unknown>
  readonly approve: (previewID: string, authorization: unknown) => Effect.Effect<ApprovedConfirmation | undefined, unknown>
  readonly confirm: (confirmation: ApprovedConfirmation) => Effect.Effect<ActivityAttestation.Receipt | undefined, unknown>
}

/** Core-only preview gate. With no injected evidence reader and verifier it remains unavailable. */
export function make(ledger: ActivityAttestationLedger.Interface, options?: {
  readonly readCurrent?: (request: ActivityAttestation.Request) => Effect.Effect<Evidence | undefined, unknown>
  readonly verifyApproval?: (input: {
    readonly preview: Preview
    readonly request: ActivityAttestation.Request
    readonly authorization: unknown
    readonly target: ActivityActionLedger.Target
  }) => Effect.Effect<boolean, unknown>
  readonly now?: () => number
  readonly ttlMs?: number
}): Interface {
  const entries = new Map<string, Entry>()
  const capabilities = new WeakMap<object, Entry & { readonly authorization: unknown }>()
  const now = options?.now ?? Date.now
  const ttlMs = options?.ttlMs ?? 60_000

  return {
    preview(request) {
      return Effect.gen(function* () {
        if (!options?.readCurrent || !options.verifyApproval || ttlMs <= 0 || ttlMs > 60_000) return undefined
        const decoded = ActivityAttestation.decodeRequest(request)
        if (Option.isNone(decoded)) return undefined
        const input = decoded.value
        if (input.kind === "landed-commits" && (new Set(input.commitSHAs).size !== input.commitSHAs.length || !safeDirectory(input.directory)) ||
          input.kind === "regenerates-directory" && !safeDirectory(input.directory)) return undefined
        const evidence = yield* options.readCurrent(structuredClone(input))
        if (!evidence) return undefined
        const boundInput = input.kind === "landed-commits" && evidence.target.targetID === input.target.targetID &&
          evidence.target.identity === input.objectIdentity
          ? { ...input, target: { targetID: evidence.target.targetID, generation: evidence.target.generation } }
          : input
        if (!eligible(boundInput, evidence)) return undefined
        const time = now()
        for (const [id, entry] of entries) if (entry.preview.expiresAt <= time) entries.delete(id)
        if (entries.size >= 64) return undefined
        const preview: Preview = {
          previewID: crypto.randomUUID(),
          kind: boundInput.kind,
          target: structuredClone(boundInput.target),
          objectIdentity: boundInput.objectIdentity,
          statement: boundInput.phrase,
          expiresAt: time + ttlMs,
          request: structuredClone(boundInput),
        }
        const entry = { preview: structuredClone(preview), request: structuredClone(boundInput), evidence: structuredClone(evidence) }
        entries.set(preview.previewID, entry)
        return structuredClone(preview)
      })
    },
    approve(previewID, authorization) {
      return Effect.gen(function* () {
        if (!options?.readCurrent || !options.verifyApproval || authorization === undefined || authorization === null) return undefined
        const entry = entries.get(previewID)
        if (!entry || entry.preview.expiresAt <= now()) {
          entries.delete(previewID)
          return undefined
        }
        entries.delete(previewID)
        const current = yield* options.readCurrent(structuredClone(entry.request))
        if (!current || !eligible(entry.request, current) || !sameEvidence(entry.evidence, current)) {
          entries.delete(previewID)
          return undefined
        }
        const approved = yield* options.verifyApproval({
          preview: structuredClone(entry.preview),
          request: structuredClone(entry.request),
          authorization,
          target: structuredClone(current.target),
        })
        if (!approved || entry.preview.expiresAt <= now()) return undefined
        const capability = Object.freeze({ [confirmationBrand]: true as const })
        capabilities.set(capability, { ...entry, authorization: structuredClone(authorization) })
        return capability
      })
    },
    confirm(confirmation) {
      return Effect.gen(function* () {
        if (!options?.readCurrent || !options.verifyApproval || typeof confirmation !== "object" || confirmation === null) return undefined
        const entry = capabilities.get(confirmation)
        if (!entry) return undefined
        capabilities.delete(confirmation)
        if (entry.preview.expiresAt <= now()) return undefined
        const current = yield* options.readCurrent(structuredClone(entry.request))
        if (!current || !eligible(entry.request, current) || !sameEvidence(entry.evidence, current) || entry.preview.expiresAt <= now()) return undefined
        const receipt = yield* ledger.record(structuredClone(entry.request), entry.authorization)
        return receipt && sameRequest(receipt, entry.request) ? receipt : undefined
      })
    },
  }
}

function eligible(request: ActivityAttestation.Request, evidence: Evidence) {
  const target = evidence.target
  const proof = evidence.proof
  const action = request.kind === "accept-cost" ? "accept-cost" : "attest"
  if (target.kind !== "object" || target.targetID !== request.target.targetID || target.generation !== request.target.generation ||
    target.identity !== request.objectIdentity || target.dirty !== false || !target.owner.trim() || !target.eligible.includes(action) ||
    proof.objectIdentity !== request.objectIdentity || proof.active || proof.foreign || proof.trackedDirty) return false
  if (request.kind === "landed-commits") return target.label === request.directory && !proof.cache && proof.snapshotState === "has-commits" &&
    proof.directory?.path === request.directory && proof.directory.kind === "directory" && !!proof.copyProof && !!proof.copyProof.identity.trim() &&
    proof.copyProof.objectIdentity === request.objectIdentity && proof.copyProof.directory === request.directory &&
    (proof.copyProof.multiplicity === "unique") === proof.uniqueCopy
  if (request.kind === "accept-cost") return !proof.cache && !proof.uniqueCopy && proof.snapshotState === "no-commit"
  return proof.directory?.path === request.directory && proof.directory.kind === "directory"
}

function sameEvidence(before: Evidence, after: Evidence) {
  return JSON.stringify(before) === JSON.stringify(after)
}

function sameRequest(receipt: ActivityAttestation.Receipt, request: ActivityAttestation.Request) {
  if (receipt.kind !== request.kind || receipt.target.targetID !== request.target.targetID ||
    receipt.target.generation !== request.target.generation || receipt.objectIdentity !== request.objectIdentity ||
    receipt.phrase !== request.phrase) return false
  if (request.kind === "landed-commits") return receipt.kind === request.kind && receipt.directory === request.directory &&
    JSON.stringify(receipt.commitSHAs) === JSON.stringify(request.commitSHAs)
  if (request.kind === "regenerates-directory") return receipt.kind === request.kind && receipt.directory === request.directory
  return receipt.kind === request.kind && receipt.cost === request.cost
}

function safeDirectory(directory: string) {
  return !directory.includes("\\") && !/[\u0000-\u001f\u007f]/.test(directory) && !path.posix.isAbsolute(directory) &&
    !path.win32.isAbsolute(directory) && path.posix.normalize(directory) === directory &&
    directory.split("/").every((part) => part && part !== "." && part !== "..")
}
