export * as ModernizationSchema from "./schema"

import { Schema } from "effect"

export const limits = { manifest: 1024 * 1024, file: 4 * 1024 * 1024, total: 64 * 1024 * 1024,
  files: 256, cases: 128, rules: 256, assertions: 512, tests: 20000, fresh: 10 } as const
export const strict = { parseOptions: { onExcessProperty: "error" } } as const
export const Id = Schema.NonEmptyString.check(Schema.isMaxLength(256), Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/))
export const Text = Schema.NonEmptyString.check(Schema.isMaxLength(8192), Schema.makeFilter((value) => value.trim().length > 0))
export const Digest = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))
export const Commit = Schema.String.check(Schema.isPattern(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/))
export const Path = Schema.NonEmptyString.check(Schema.isMaxLength(4096), Schema.makeFilter((value) =>
  !value.startsWith("/") && !/[:\\\0\r\n]/.test(value) &&
  value.split("/").every((part) => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git")))
const Count = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(limits.file))
const Line = Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(1000000))
export const Artifact = Schema.Struct({ path: Path, sha256: Digest, bytes: Count }).annotate(strict)
export type Artifact = typeof Artifact.Type
export const SourceFile = Schema.Struct({ path: Path, sha256: Digest }).annotate(strict)
export const Source = Schema.Struct({ commit: Commit,
  files: Schema.Array(SourceFile).check(Schema.isMinLength(1), Schema.isMaxLength(limits.files)),
}).annotate(strict)
export const Citation = Schema.Struct({ path: Path, sha256: Digest, startLine: Line, endLine: Line })
  .check(Schema.makeFilter((value) => value.endLine >= value.startLine && value.endLine - value.startLine < 400)).annotate(strict)
export const Rule = Schema.Struct({ id: Id, priority: Schema.Literals(["P0", "P1", "P2"]),
  given: Text, when: Text, then: Text,
  citations: Schema.Array(Citation).check(Schema.isMinLength(1), Schema.isMaxLength(16)),
}).annotate(strict)
export const Suite = Schema.Struct({ id: Id, sourceSHA: Commit,
  format: Schema.Literals(["junit", "trx"]), report: Artifact,
}).annotate(strict)
export const Case = Schema.Struct({ id: Id, phase: Schema.Literals(["development", "fresh"]),
  input: Artifact, legacy: Artifact, modern: Artifact,
}).annotate(strict)
export const Assertion = Schema.Struct({ id: Id, ruleID: Id, description: Text, source: Citation, suiteID: Id, testID: Text,
  cases: Schema.Array(Id).check(Schema.isMinLength(1), Schema.isMaxLength(limits.cases)),
}).annotate(strict)
export const Canary = Schema.Struct({ id: Id, assertionID: Id, sourceSHA: Commit,
  source: SourceFile, mutated: Artifact, format: Schema.Literals(["junit", "trx"]), report: Artifact,
}).annotate(strict)
export const Manifest = Schema.Struct({
  schema: Schema.Literal("modernization-evidence-v1"), module: Id,
  baseline: Source, target: Source,
  rules: Schema.Array(Rule).check(Schema.isMinLength(1), Schema.isMaxLength(limits.rules)),
  suites: Schema.Array(Suite).check(Schema.isMaxLength(32)),
  cases: Schema.Array(Case).check(Schema.isMaxLength(limits.cases)),
  assertions: Schema.Array(Assertion).check(Schema.isMaxLength(limits.assertions)),
  canaries: Schema.Array(Canary).check(Schema.isMaxLength(32)),
}).annotate(strict)
export type Manifest = typeof Manifest.Type
export const Input = Schema.Struct({ manifest: Path }).annotate(strict)

export function artifacts(manifest: Manifest): readonly Artifact[] {
  return [...manifest.suites.map((suite) => suite.report),
    ...manifest.cases.flatMap((item) => [item.input, item.legacy, item.modern]),
    ...manifest.canaries.flatMap((item) => [item.report, item.mutated])]
}
