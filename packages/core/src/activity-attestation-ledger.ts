export * as ActivityAttestationLedger from "./activity-attestation-ledger"

import { ActivityAttestation } from "@orchestra/schema/activity-attestation"
import { eq } from "drizzle-orm"
import { Effect, Option } from "effect"
import path from "node:path"
import type { Database } from "./database/database"
import type { ActivityActionLedger } from "./activity-action-ledger"
import { ActivityActionLedgerTable } from "./activity-action-ledger.sql"
import { ActivityAttestationLedgerTable } from "./activity-attestation-ledger.sql"

type Verification = {
  readonly verifyApproval: (
    input: { readonly request: ActivityAttestation.Request; readonly authorization: unknown; readonly target: ActivityActionLedger.Target },
  ) => Effect.Effect<ActivityAttestation.Approval | undefined, unknown>
  readonly verifyCurrent: (
    input: { readonly request: ActivityAttestation.Request; readonly target: ActivityActionLedger.Target },
  ) => Effect.Effect<LiveProof | undefined, unknown>
}

export type LiveProof = {
  readonly objectIdentity: string
  readonly active: boolean
  readonly foreign: boolean
  readonly trackedDirty: boolean
  readonly cache: boolean
  readonly uniqueCopy: boolean
  readonly copyProof?: { readonly identity: string; readonly objectIdentity: string; readonly directory: string; readonly multiplicity: "unique" | "multiple" }
  readonly snapshotState: "has-commits" | "no-commit" | "unknown"
  readonly directory?: { readonly path: string; readonly kind: "directory" | "file" }
}

export interface Interface {
  readonly record: (request: ActivityAttestation.Request, authorization: unknown) => Effect.Effect<ActivityAttestation.Receipt | undefined, unknown>
  readonly list: (targetID: string) => Effect.Effect<readonly ActivityAttestation.Receipt[], unknown>
}

/** Stores exact, non-transferable R17 acknowledgements. Both trust checks are mandatory. */
export function make(database: Database.Interface, verification: Verification): Interface {
  return {
    record(request, authorization) {
      return Effect.gen(function* () {
        const decoded = ActivityAttestation.decodeRequest(request)
        if (Option.isNone(decoded)) return undefined
        const input = decoded.value
        if (authorization === undefined || authorization === null ||
          input.kind === "landed-commits" && new Set(input.commitSHAs).size !== input.commitSHAs.length ||
          input.kind === "accept-cost" && input.phrase !== ActivityAttestation.costPhrase(input.cost) ||
          (input.kind === "landed-commits" || input.kind === "regenerates-directory") && (
            input.directory.includes("\\") || path.posix.isAbsolute(input.directory) || path.win32.isAbsolute(input.directory) ||
            /[\u0000-\u001f\u007f]/.test(input.directory) || path.posix.normalize(input.directory) !== input.directory ||
            input.directory.split("/").some((part) => !part || part === "." || part === "..")
          )) return undefined
        const action = input.kind === "accept-cost" ? "accept-cost" : "attest"
        const target = yield* database.db.transaction((tx) => Effect.gen(function* () {
          const row = yield* tx.select().from(ActivityActionLedgerTable)
            .where(eq(ActivityActionLedgerTable.target_id, input.target.targetID)).get()
          if (!row || row.generation !== input.target.generation || row.observation.kind !== "object" ||
            row.observation.identity !== input.objectIdentity || row.observation.dirty !== false ||
            !row.observation.owner.trim() || !row.observation.eligible.includes(action)) return undefined
          return { ...row.observation, generation: row.generation }
        }), { behavior: "immediate" })
        if (!target) return undefined
        const current = yield* verification.verifyCurrent({ request: input, target: structuredClone(target) })
        if (!current || current.objectIdentity !== input.objectIdentity || current.active || current.foreign || current.trackedDirty ||
          input.kind === "landed-commits" && (
            current.snapshotState !== "has-commits" || current.cache ||
            target.label !== input.directory || !current.directory || current.directory.path !== input.directory || current.directory.kind !== "directory" ||
            !current.copyProof || !current.copyProof.identity.trim() || current.copyProof.objectIdentity !== input.objectIdentity ||
            current.copyProof.directory !== input.directory ||
            (current.copyProof.multiplicity === "unique") !== current.uniqueCopy
          ) ||
          input.kind === "accept-cost" && (
            current.cache || current.uniqueCopy || current.snapshotState !== "no-commit"
          ) ||
          input.kind === "regenerates-directory" && (
            !current.directory || current.directory.path !== input.directory || current.directory.kind !== "directory"
          )) return undefined
        const approval = yield* verification.verifyApproval({
          request: input,
          authorization,
          target: structuredClone(target),
        })
        if (!approval) return undefined
        const decodedReceipt = ActivityAttestation.decodeReceipt({
          ...input,
          ...approval,
          receiptID: crypto.randomUUID(),
        })
        if (Option.isNone(decodedReceipt)) return undefined
        const receipt = decodedReceipt.value
        return yield* database.db.transaction((tx) => Effect.gen(function* () {
          const row = yield* tx.select().from(ActivityActionLedgerTable)
            .where(eq(ActivityActionLedgerTable.target_id, input.target.targetID)).get()
          if (!row || row.generation !== input.target.generation || row.observation.kind !== "object" ||
            row.observation.identity !== input.objectIdentity || row.observation.dirty !== false ||
            !row.observation.eligible.includes(action)) return undefined
          const duplicate = yield* tx.select().from(ActivityAttestationLedgerTable)
            .where(eq(ActivityAttestationLedgerTable.approval_id, approval.approvalID)).get()
          if (duplicate) return undefined
          yield* tx.insert(ActivityAttestationLedgerTable).values({
            receipt_id: receipt.receiptID,
            approval_id: receipt.approvalID,
            target_id: input.target.targetID,
            generation: input.target.generation,
            kind: receipt.kind,
            receipt,
          }).run()
          return receipt
        }), { behavior: "immediate" })
      })
    },
    list(targetID) {
      if (!targetID.trim()) return Effect.succeed([])
      return Effect.gen(function* () {
        const [target, rows] = yield* Effect.all([
          database.db.select().from(ActivityActionLedgerTable)
            .where(eq(ActivityActionLedgerTable.target_id, targetID)).get(),
          database.db.select().from(ActivityAttestationLedgerTable)
            .where(eq(ActivityAttestationLedgerTable.target_id, targetID))
            .orderBy(ActivityAttestationLedgerTable.receipt_id).all(),
        ])
        if (!target) return []
        return rows.filter((row) => row.generation === target.generation && row.receipt.objectIdentity === target.observation.identity)
          .map((row) => row.receipt)
      })
    },
  }
}
