export * as SkillEvaluationSchema from "./evaluation-schema"

import { Schema } from "effect"
import { SessionSchema } from "@orchestra/core/session"

export const LIMITS = {
  pairs: 16,
  cases: 16,
  assertions: 16,
  messages: 64,
  messageBytes: 128 * 1024,
  suiteBytes: 128 * 1024,
  ancestors: 32,
} as const
const ID = Schema.NonEmptyString.check(Schema.isMaxLength(120))
export const Digest = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))
const Text = Schema.String.check(Schema.isMaxLength(4096))
export const Assertion = Schema.Union([
  Schema.Struct({ id: ID, kind: Schema.Literals(["contains", "excludes", "equals"]), value: Text }),
  Schema.Struct({
    id: ID,
    kind: Schema.Literal("json-equals"),
    path: Schema.Array(Text).check(Schema.isMaxLength(16)),
    expectedJSON: Text,
  }),
])
export type Assertion = typeof Assertion.Type
export const Case = Schema.Struct({
  id: ID,
  split: Schema.Literals(["training", "holdout"]),
  inputSHA256: Digest,
  shouldTrigger: Schema.Boolean,
  assertions: Schema.Array(Assertion).check(Schema.isMinLength(1), Schema.isMaxLength(LIMITS.assertions)),
  pairs: Schema.Array(Schema.Struct({ baseline: SessionSchema.ID, candidate: SessionSchema.ID })).check(
    Schema.isMinLength(1),
    Schema.isMaxLength(LIMITS.pairs),
  ),
})
export type Case = typeof Case.Type
export const Suite = Schema.Struct({
  version: Schema.Literal(1),
  skill: ID,
  baselineSHA256: Schema.NullOr(Digest),
  candidateSHA256: Digest,
  cases: Schema.Array(Case).check(Schema.isMinLength(1), Schema.isMaxLength(LIMITS.cases)),
}).annotate({ parseOptions: { onExcessProperty: "error" } })
export type Suite = typeof Suite.Type
export const Input = Schema.Union([
  Schema.Struct({
    action: Schema.Literal("inspect"),
    skill: ID,
    sessionIDs: Schema.Array(SessionSchema.ID).check(Schema.isMinLength(1), Schema.isMaxLength(LIMITS.pairs * 2)),
  }),
  Schema.Struct({ action: Schema.Literal("compare"), suite: Suite }),
])

/** Structural checks that need the complete suite; no identifier can silently overwrite another observation. */
export function problems(suite: Suite) {
  const issues: string[] = []
  const sessions = suite.cases.flatMap((item) => item.pairs.flatMap((pair) => [pair.baseline, pair.candidate]))
  if (sessions.length > LIMITS.pairs * 2) issues.push(`At most ${LIMITS.pairs} pairs are allowed`)
  if (new Set(sessions).size !== sessions.length)
    issues.push("Each baseline/candidate must be a fresh distinct Session")
  if (new Set(suite.cases.map((item) => item.id)).size !== suite.cases.length) issues.push("Case IDs must be unique")
  const splits = new Map<string, string>()
  for (const item of suite.cases) {
    if (new Set(item.assertions.map((assertion) => assertion.id)).size !== item.assertions.length)
      issues.push(`Case ${item.id} has duplicate assertion IDs`)
    if (splits.has(item.inputSHA256) && splits.get(item.inputSHA256) !== item.split)
      issues.push(`Case ${item.id} reuses a training prompt in the holdout`)
    splits.set(item.inputSHA256, item.split)
    for (const assertion of item.assertions) {
      if (assertion.kind === "contains" || assertion.kind === "excludes") {
        if (!assertion.value.trim()) issues.push(`Assertion ${item.id}/${assertion.id} has an empty search value`)
      }
      if (assertion.kind === "json-equals") {
        try {
          parseJSON(assertion.expectedJSON)
        } catch {
          issues.push(`Assertion ${item.id}/${assertion.id} has invalid expectedJSON`)
        }
      }
    }
  }
  return issues
}

/** JavaScript cannot compare overflowed or rounded integral JSON numbers as exact values. */
export function parseJSON(text: string): unknown {
  return JSON.parse(text, (_, value: unknown) => {
    if (
      typeof value === "number" &&
      (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
    )
      throw new Error("JSON number exceeds exact comparison bounds")
    return value
  })
}
