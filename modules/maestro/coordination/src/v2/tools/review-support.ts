import { Board } from "@orchestra/schema/board"

import { createHash } from "node:crypto"

import { and, desc, eq, sql } from "drizzle-orm"

import { Cause, Context, Effect, Layer, Option, Schema } from "effect"

import { BoardProjectTable } from "@orchestra/core/board/sql"

import { Database } from "@orchestra/core/database/database"

import { EventV2 } from "@orchestra/core/event"

import { ReviewPrecisionStore } from "@orchestra/core/review/precision-store"

import { ReviewSettings } from "@orchestra/core/review/settings"

import { SessionInput, SessionSchema, type SessionV2 } from "@orchestra/core/session"

import { Tool } from "@orchestra/core/tool/tool"

import { MaestroEvent } from "@orchestra/schema/maestro-event"

import { validateWorkContract, workContractSections, type WorkContractValidation } from "../../work-contract"

import { MaestroChainTools } from "./chain"

import { MaestroReviewRecords } from "./review-records"

import { ReviewRoundV2 } from "./review-round"

import { ReviewFanoutV2 } from "../workflow/review-fanout"



export function workCardRejection(contract: Extract<WorkContractValidation, { status: "HOLD" }>) {
  const offending = contract.reasons.map(
    (reason) =>
      `${reason} (${contract.issues
        .filter((issue) => issue.reason === reason)
        .map((issue) => `## ${issue.section}`)
        .join(", ")})`,
  )
  return `Validation rejected workCard: ${offending.join("; ")}. Write exactly one non-empty section under each of these exact headings, each alone on its line at column zero and outside code fences: ${workContractSections.map((name) => `## ${name}`).join(", ")}.`
}

// A plan review that judged the committed branch asked for the planned work itself; the plan stage rules that out.
export const PLAN_STAGE = [
  "Stage: plan. This review runs before the owner approves and before any worker runs.",
  "Judge the plan revision (goal, acceptance, scope, units and their Atlas grounding, constraints, risks) and the committed diff (spec, tests and any code already there). The Relay workflow appears only as its binding in the plan revision: publication checksums, parameters, resolved skills and writePaths. Judge those; you cannot read its work packages, so never assume their content.",
  "The planned implementation does not exist yet. A work package that has not run, or a file the plan will change that is still unchanged, is expected and is never a finding.",
  "Return FIX_FIRST or REJECT only for a defect in the plan, its workflow binding or the committed diff: a wrong or untestable acceptance criterion, scope or writePaths that miss or exceed the goal, a wrong spec, test or code, an unguarded risk. Cite each finding on an added line of the diff.",
].join("\n")

export const CODE_STAGE = [
  "Stage: code. The owner approved the plan and the workers ran.",
  "The diff is exactly what the workers changed in the working tree since the plan-reviewed head (the artifact baseSHA); the artifact headSHA is that result written as a Git tree. Judge it against the work card and the approved plan revision: correct, complete, tests that exercise the change, no regression or unsafe behavior. The host already holds it inside the approved writePaths.",
  "Cite each finding on an added line of the diff.",
].join("\n")

export function leadID(parentID: string, validationRecordID: string, stage: string, reviewed: string) {
  return SessionSchema.ID.make(`ses_lucy_review_${sha256([parentID, validationRecordID, stage, reviewed].join("\0"))}`)
}

export function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex")
}

function codeReceipt(data: unknown, validationRecordID: string) {
  if (!data || typeof data !== "object") return false
  if (!("validationRecordID" in data) || data.validationRecordID !== validationRecordID) return false
  return "stage" in data && data.stage === "code"
}

const authorityFailure: {
  readonly unavailable: { readonly reason: "round-authority-unavailable"; readonly detail: string }
  readonly corrupt: { readonly reason: "round-authority-corrupt"; readonly detail: string }
  readonly mismatch: { readonly reason: "round-authority-mismatch"; readonly detail: string }
} = {
  unavailable: { reason: "round-authority-unavailable", detail: "newest code receipt has no host round" },
  corrupt: { reason: "round-authority-corrupt", detail: "host round or findings do not decode" },
  mismatch: { reason: "round-authority-mismatch", detail: "host round does not match the receipt binding" },
}

function roundFailure(reason: "round-authority-unavailable" | "round-authority-corrupt" | "round-authority-mismatch" | "round-not-fix-first", detail: string) {
  return new Tool.Failure({ message: `${reason}: ${detail}`, metadata: { reason } })
}

function unverified(detail: string) {
  return new Tool.Failure({ message: `unverified-finding: ${detail}`, metadata: { reason: "unverified-finding" } })
}

export function quoteOnHead(git: MaestroChainTools.Services["atlas"]["git"], finding: MaestroEvent.Review.Finding, head: string, cwd: string) {
  return Effect.gen(function* () {
    if (finding.evidence?.kind !== "quote") return yield* unverified("quote evidence is required")
    const start = finding.evidence.startLine
    const end = finding.evidence.endLine
    if (!Number.isInteger(start) || !Number.isInteger(end) || start > end) return yield* unverified("quote range is reversed")
    const blob = yield* git.run(["show", `${head}:${finding.path}`], { cwd, maxOutputBytes: 4 * 1024 * 1024 }).pipe(
      Effect.mapError((error) => unverified(`head blob unavailable: ${String(error)}`)),
    )
    if (blob.exitCode !== 0 || blob.truncated) return yield* unverified("head blob unavailable")
    const text = yield* Effect.try({
      try: () => new TextDecoder("utf-8", { fatal: true }).decode(blob.stdout),
      catch: () => unverified("head blob is not UTF-8"),
    })
    const lines = text.split("\n")
    const actualLineCount = text.length === 0 ? 0 : lines.length - Number(text.endsWith("\n"))
    const quoted = lines.slice(start - 1, end).join("\n")
    if (end > actualLineCount || quoted.trim().length === 0) return yield* unverified("quote range is empty or outside the head blob")
  })
}

export function catalogDigest(value: string | undefined) {
  return value?.replace(/^sha256:/, "")
}

export function sameOutcomes(
  submitted: ReadonlyArray<{ readonly pack: string; readonly rule: string; readonly fingerprint: string; readonly outcome: string }> | undefined,
  host: ReadonlyArray<{ readonly pack: string; readonly rule: string; readonly fingerprint: string; readonly outcome: string }>,
) {
  if (submitted === undefined) return false
  const got = submitted
  const key = (item: { readonly pack: string; readonly rule: string; readonly fingerprint: string }) => JSON.stringify([item.pack, item.rule, item.fingerprint])
  if (new Set(got.map(key)).size !== got.length) return false
  if (got.length !== host.length) return false
  const wanted = new Map(host.map((item) => [key(item), item.outcome]))
  return got.every((item) => wanted.get(key(item)) === item.outcome)
}

export function admitPrecision(services: MaestroChainTools.Services, input: { readonly review: string; readonly project: string; readonly reads: ReviewFanoutV2.FinishAuthorization["outcomes"] }) {
  return ReviewPrecisionStore.append(input).pipe(
    Effect.provideService(Database.Service, { db: services.db }),
    Effect.provideService(EventV2.Service, services.events),
    Effect.catchCause((cause) => Effect.fail(new Tool.Failure({
      message: `precision-admission: ${Cause.pretty(cause)}`,
      metadata: { reason: "precision-admission" },
    }))),
  )
}

const decodeReceipt = Schema.decodeUnknownOption(MaestroEvent.Review.ReceivedV2.data)

// The round a rereview continues: the newest code receipt and the host routing published on it.
export const firstRound = Effect.fn("MaestroReviewTools.firstRound")(function* (
  db: Database.Interface["db"],
  parentID: SessionSchema.ID,
  validationRecordID: string,
) {
  const rows = yield* db
    .select({ data: EventV2.EventTable.data })
    .from(EventV2.EventTable)
    .where(
      and(
        eq(EventV2.EventTable.aggregate_id, parentID),
        eq(EventV2.EventTable.type, EventV2.versionedType(MaestroEvent.Review.ReceivedV2.type, 2)),
      ),
    )
    .orderBy(desc(EventV2.EventTable.seq))
    .all()
    .pipe(Effect.orDie)
  const row = rows.find((item) => codeReceipt(item.data, validationRecordID))
  if (!row) return undefined
  const receipt = Option.getOrUndefined(decodeReceipt(row.data, { onExcessProperty: "error" }))
  if (!receipt) return yield* roundFailure("round-authority-corrupt", "newest code receipt does not decode")
  const loaded = ReviewRoundV2.read(receipt)
  if (loaded.status !== "ok") return yield* roundFailure(authorityFailure[loaded.status].reason, authorityFailure[loaded.status].detail)
  if (receipt.verdict !== "FIX_FIRST")
    return yield* roundFailure("round-not-fix-first", "rereview continues only a FIX_FIRST code receipt")
  return { routing: loaded.routing, findings: loaded.findings, reviewed: receipt.artifact.headSHA, executionTier: loaded.executionTier }
})

// The tier pin and accepted-unavailable lanes of the board project over this repository; several name no single pin.
export const reviewSettings = Effect.fn("MaestroReviewTools.reviewSettings")(function* (
  db: Database.Interface["db"],
  projectID: NonNullable<(typeof BoardProjectTable.$inferSelect)["repo_project_id"]>,
) {
  const rows = yield* db
    .select({ tier: BoardProjectTable.review_tier, acceptedUnavailable: BoardProjectTable.review_accepted_unavailable })
    .from(BoardProjectTable)
    .where(eq(BoardProjectTable.repo_project_id, projectID))
    .all()
    .pipe(Effect.orDie)
  return ReviewSettings.read(rows.length === 1 ? { review: rows[0] } : {})
})

// A Task binds the selected Board project's actual policy; an unrelated board in the repo cannot change it.
export const taskReviewSettings=Effect.fn("MaestroReviewTools.taskReviewSettings")(function*(db:Database.Interface["db"],boardProjectID:string,projectID:string){
 const row=yield* db.select({tier:BoardProjectTable.review_tier,acceptedUnavailable:BoardProjectTable.review_accepted_unavailable,repo:BoardProjectTable.repo_project_id}).from(BoardProjectTable).where(eq(BoardProjectTable.id,Board.ProjectID.make(boardProjectID))).get().pipe(Effect.orDie)
 if(!row||row.repo!==projectID)return yield* new Tool.Failure({message:"Task review project settings unavailable"})
 const settings=ReviewSettings.read({review:row})
 return MaestroReviewRecords.canonicalTaskReviewSettings(settings)
})
