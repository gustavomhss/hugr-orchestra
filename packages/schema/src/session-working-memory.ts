export * as SessionWorkingMemory from "./session-working-memory"

import { Schema } from "effect"
import { Agent } from "./agent"
import { Location } from "./location"
import { ProjectID } from "./project-id"
import { optional } from "./schema"

// Parsed wire/storage shape only. Custody, source completeness, current owner/scope, exact
// spans, canonical ordering, limits, semantic interpretation and seals require the domain
// and host validation. Do not infer authorization from successful decoding.
const closed = { parseOptions: { onExcessProperty: "error" } } as const

const locatorID = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_.:-]{1,160}(?![\s\S])/))
const digest = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}(?![\s\S])/))
const safeSequence = Schema.Number.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: Number.MIN_SAFE_INTEGER, maximum: Number.MAX_SAFE_INTEGER }),
)
const safeNonNegative = safeSequence.check(Schema.isGreaterThanOrEqualTo(0))
const safePositive = safeSequence.check(Schema.isGreaterThan(0))

// Positive canonical decimal ordinals, 1 through 9007199254740991 exactly.
// One-to-fifteen digits are always safe; sixteen digits are bounded by the
// lexical prefixes of MAX_SAFE_INTEGER. Keep this constraint portable in the
// public SDK rather than depending on a runtime-only arbitrary predicate.
const safeOrdinal = "(?:[1-9][0-9]{0,14}|[1-8][0-9]{15}|900[0-6][0-9]{12}|90070[0-9]{11}|" +
  "90071[0-8][0-9]{10}|900719[0-8][0-9]{9}|9007199[0-1][0-9]{8}|90071992[0-4][0-9]{7}|" +
  "900719925[0-3][0-9]{6}|9007199254[0-6][0-9]{5}|90071992547[0-3][0-9]{4}|9007199254740[0-8][0-9]{2}|" +
  "90071992547409[0-8][0-9]|900719925474099[01])"
const ordinalID = (prefix: "[uat]" | "m" | "t" | "u") =>
  Schema.String.check(Schema.isPattern(new RegExp("^" + prefix + safeOrdinal + "(?![\\s\\S])")))
const alias = ordinalID("[uat]")
const itemID = ordinalID("m")
const toolAlias = ordinalID("t")
const answerAlias = ordinalID("u")

export const VERSION = 1
export const SECTIONS = ["objective", "rules", "decisions", "findings", "failures", "values", "plan"] as const
export const IDENTITY_ARGS = ["filePath", "path", "command", "pattern", "url", "query", "include", "description"] as const

export const Section = Schema.Literals(SECTIONS).annotate({ identifier: "SessionWorkingMemory.Section" })
export type Section = typeof Section.Type
export const OwnerKind = Schema.Literals(["human", "delegator"]).annotate({ identifier: "SessionWorkingMemory.OwnerKind" })
export type OwnerKind = typeof OwnerKind.Type
export const SourceKind = Schema.Literals(["human", "answer", "delegator", "assistant", "tool", "system", "synthetic", "other"])
  .annotate({ identifier: "SessionWorkingMemory.SourceKind" })
export type SourceKind = typeof SourceKind.Type
export const SourceStatus = Schema.Literals(["closed", "completed", "error"]).annotate({ identifier: "SessionWorkingMemory.SourceStatus" })
export type SourceStatus = typeof SourceStatus.Type
export const IdentityArg = Schema.Literals(IDENTITY_ARGS).annotate({ identifier: "SessionWorkingMemory.IdentityArg" })
export type IdentityArg = typeof IdentityArg.Type

export const Boundary = Schema.Struct({
  messageID: locatorID,
  seq: safeSequence,
}).annotate({ identifier: "SessionWorkingMemory.Boundary", ...closed })
export interface Boundary extends Schema.Schema.Type<typeof Boundary> {}

// Locator IDs are structural domain identifiers, not native identity or a grant to read bytes.
// The host separately binds these locators to canonical physical source-bearing rows.
const sourceCoordinates = {
  custodyDigest: digest,
  sessionID: locatorID,
  messageID: locatorID,
  partID: optional(locatorID),
  seq: safeSequence,
  kind: SourceKind,
  status: SourceStatus,
  hash: digest,
}
// Closed, mutually exclusive structural alternatives. Wire optional keys
// are omitted, not explicit undefined; Type-side encoding omits undefined.
// A real reserved answer requires exactly a completed physical t-tool or its opaque
// metadata-only t-reservation and remains a noncitable u ordinal.
export const SourceRef = Schema.Union([
  Schema.Struct({ alias: optional(alias), reservedAlias: optional(Schema.Never), reservedAnswerAlias: optional(Schema.Never),
    ...sourceCoordinates }).annotate(closed),
  Schema.Struct({ alias: optional(Schema.Never), reservedAlias: alias, reservedAnswerAlias: optional(Schema.Never),
    ...sourceCoordinates }).annotate(closed),
  Schema.Struct({ alias: toolAlias, reservedAlias: optional(Schema.Never), reservedAnswerAlias: answerAlias,
    ...sourceCoordinates, partID: locatorID, kind: Schema.Literal("tool"), status: Schema.Literal("completed") }).annotate(closed),
  Schema.Struct({ alias: optional(Schema.Never), reservedAlias: toolAlias, reservedAnswerAlias: answerAlias,
    ...sourceCoordinates, partID: locatorID, kind: Schema.Literal("other"), status: Schema.Literal("closed") }).annotate(closed),
]).annotate({ identifier: "SessionWorkingMemory.SourceRef", ...closed })
export type SourceRef = Schema.Schema.Type<typeof SourceRef>

export const AliasHighWater = Schema.Struct({
  u: safeNonNegative,
  a: safeNonNegative,
  t: safeNonNegative,
}).annotate({ identifier: "SessionWorkingMemory.AliasHighWater", ...closed })
export interface AliasHighWater extends Schema.Schema.Type<typeof AliasHighWater> {}

export const Coverage = Schema.Struct({
  algorithm: Schema.Literal("sha256-chain-v1"),
  count: safeNonNegative,
  digest,
  aliasHighWater: AliasHighWater,
}).annotate({ identifier: "SessionWorkingMemory.Coverage", ...closed })
export interface Coverage extends Schema.Schema.Type<typeof Coverage> {}

export const ExactLocation = Schema.Struct({
  source: SourceRef,
  field: Schema.Literals(["text", "output", "error", ...IDENTITY_ARGS]),
  // UTF-16 offsets; correspondence and containment are checked against actual witnesses.
  start: safeNonNegative,
  end: safeNonNegative,
}).annotate({ identifier: "SessionWorkingMemory.ExactLocation", ...closed })
export interface ExactLocation extends Schema.Schema.Type<typeof ExactLocation> {}

export const Field = Schema.Union([Schema.String, Schema.Array(Schema.String)])
  .annotate({ identifier: "SessionWorkingMemory.Field" })
export type Field = typeof Field.Type
// Dynamic map intentionally: section-specific keys and field semantics have a single domain validator.
export const Fields = Schema.Record(Schema.String, Field).annotate({ identifier: "SessionWorkingMemory.Fields" })
export type Fields = typeof Fields.Type
export const ExactField = Schema.Literals(["quote", "error", "value"]).annotate({ identifier: "SessionWorkingMemory.ExactField" })
export type ExactField = typeof ExactField.Type
const exact = Schema.Struct({
  quote: optional(ExactLocation),
  error: optional(ExactLocation),
  value: optional(ExactLocation),
}).annotate(closed)

export const Item = Schema.Struct({
  id: itemID,
  section: Section,
  fields: Fields,
  src: Schema.Array(SourceRef),
  exact,
}).annotate({ identifier: "SessionWorkingMemory.Item", ...closed })
export interface Item extends Schema.Schema.Type<typeof Item> {}

export const Retirement = Schema.Struct({
  id: itemID,
  guarded: Schema.Boolean,
  afterSeq: safeSequence,
  src: Schema.Array(SourceRef),
  quote: optional(ExactLocation),
}).annotate({ identifier: "SessionWorkingMemory.Retirement", ...closed })
export interface Retirement extends Schema.Schema.Type<typeof Retirement> {}

export const Now = Schema.Struct({
  doing: Schema.String,
  next: Schema.String,
  src: Schema.Array(SourceRef),
}).annotate({ identifier: "SessionWorkingMemory.Now", ...closed })
export interface Now extends Schema.Schema.Type<typeof Now> {}

const artifactEntry = Schema.Struct({
  kind: Schema.Literal("artifact"),
  path: Schema.String,
  src: alias,
}).annotate(closed)
const delegationEntry = Schema.Struct({
  kind: Schema.Literal("delegation"),
  taskID: locatorID,
  member: Schema.String,
  status: Schema.Literals(["queued", "running", "waiting", "unknown"]),
  src: alias,
}).annotate(closed)
export const InventoryEntry = Schema.Union([artifactEntry, delegationEntry])
  .annotate({ identifier: "SessionWorkingMemory.InventoryEntry", ...closed })
export type InventoryEntry = typeof InventoryEntry.Type

export const Artifact = Schema.Struct({
  version: Schema.Literal(VERSION),
  sessionID: locatorID,
  inputID: locatorID,
  ownerKind: OwnerKind,
  owner: SourceRef,
  boundary: Boundary,
  coverage: Coverage,
  next: safePositive,
  items: Schema.Array(Item),
  now: Now,
  protectedIDs: Schema.Array(itemID),
  inventory: Schema.Array(InventoryEntry),
  retired: Schema.Array(Retirement),
  proofRefs: Schema.Array(SourceRef),
  seal: digest,
}).annotate({ identifier: "SessionWorkingMemory.Artifact", ...closed })
export interface Artifact extends Schema.Schema.Type<typeof Artifact> {}

// Native host scope is the existing canonical contract, not model-generated locator identity.
export const Scope = Schema.Struct({
  agentID: Agent.ID,
  projectID: ProjectID,
  location: Location.Ref,
}).annotate({ identifier: "SessionWorkingMemory.Scope", ...closed })
export interface Scope extends Schema.Schema.Type<typeof Scope> {}

export const Checkpoint = Schema.Struct({
  artifact: Artifact,
  scope: Scope,
}).annotate({ identifier: "SessionWorkingMemory.Checkpoint", ...closed })
export interface Checkpoint extends Schema.Schema.Type<typeof Checkpoint> {}

export const decodeArtifact = Schema.decodeUnknownOption(Artifact, { onExcessProperty: "error" })
export const decodeCheckpoint = Schema.decodeUnknownOption(Checkpoint, { onExcessProperty: "error" })
