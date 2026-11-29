export * as ReviewKyvernoEval from "./kyverno-eval"

import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { mkdtemp, open, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect, Option, Schema, Scope } from "effect"
import { parseDocument } from "yaml"
import type { AppProcess } from "../process"
import type { FSUtil } from "../fs-util"
import type { ResearchProcess } from "../research-toolkit/process"
import { ReviewLocalReadProcess } from "./local-read-process"
import { ReviewKyvernoPrepare } from "./kyverno-prepare"

export const RUNTIME = { id: "kyverno", version: "1.20.0", target: "linux-x64",
  integrity: "sha256-JgVMzUL08e0LDMMYfAkHFIiE8vMLk+aYSaeC5nFO9Ig=" } as const

// This closed capability deliberately admits only this audited, offline policy. Approval of a
// different digest alone does not authorize Kyverno context, image, registry, or network features.
export const POLICY = `apiVersion: policies.kyverno.io/v1
kind: ValidatingPolicy
metadata:
  name: require-label
spec:
  validationActions: [Deny]
  matchConstraints:
    resourceRules:
    - apiGroups: [""]
      apiVersions: ["v1"]
      operations: ["CREATE", "UPDATE"]
      resources: ["configmaps"]
  validations:
  - expression: "'team' in object.metadata.?labels.orValue({})"
    message: team label required
`
const LIMIT = 1024 * 1024
const Resource = Schema.Struct({ apiVersion: Schema.Literal("v1"), kind: Schema.Literal("ConfigMap"),
  metadata: Schema.Struct({ name: Schema.String, namespace: Schema.optional(Schema.String), uid: Schema.optional(Schema.String),
    labels: Schema.optional(Schema.Record(Schema.String, Schema.String)) }) })
const Report = Schema.fromJsonString(Schema.Struct({ kind: Schema.Literal("ClusterReport"),
  results: Schema.Tuple([Schema.Struct({ source: Schema.Literal("KyvernoValidatingPolicy"), policy: Schema.Literal("require-label"), result: Schema.Literals(["pass", "fail"]),
    message: Schema.optional(Schema.String), description: Schema.optional(Schema.String),
    resources: Schema.Tuple([Schema.Struct({ apiVersion: Schema.Literal("v1"), kind: Schema.Literal("ConfigMap"), name: Schema.String,
      namespace: Schema.optional(Schema.String) })]) })]),
  summary: Schema.Struct({ pass: Schema.Number, fail: Schema.Number, warn: Schema.Number, error: Schema.Number, skip: Schema.Number }),
}))
type Request = { readonly policy: { readonly data: Uint8Array; readonly sha256: string }; readonly document: Uint8Array }
type Settlement =
  | { readonly status: "acquisition-error"; readonly reason: string; readonly raw: ResearchProcess.Outcome }
  | { readonly status: "pass" | "fail"; readonly messages: readonly string[]; readonly raw: ResearchProcess.Outcome }
type Result =
  | { readonly status: "not-run"; readonly reason: string }
  | { readonly status: "acquisition-error"; readonly reason: string; readonly raw: ResearchProcess.Outcome }
  | { readonly status: "pass" | "fail"; readonly messages: readonly string[]; readonly raw: ResearchProcess.Outcome
      readonly input: { readonly policySha256: string; readonly documentSha256: string }; readonly runtime: ReviewKyvernoPrepare.Identity }

/** Evaluate exactly one immutable resource under the one locally approved, offline policy. */
export const run = Effect.fn("ReviewKyvernoEval.run")(function* (request: Request): Effect.fn.Return<Result, never, AppProcess.Service | FSUtil.Service | Scope.Scope> {
  if (!request.policy.data.byteLength || request.policy.data.byteLength > LIMIT || !request.document.byteLength || request.document.byteLength > LIMIT)
    return skipped("kyverno-input-size-invalid")
  const policy = Buffer.from(request.policy.data)
  const document = Buffer.from(request.document)
  const policySha256 = digest(policy)
  if (policySha256 !== request.policy.sha256 || !policy.equals(Buffer.from(POLICY))) return skipped("kyverno-policy-unapproved")
  const resource = parseResource(document)
  if (!resource) return skipped("kyverno-document-invalid")
  const prepared = yield* ReviewKyvernoPrepare.locate()
  if (!prepared.ok) return skipped(prepared.reason)
  const projection = yield* Effect.acquireRelease(
    Effect.promise(() => mkdtemp(path.join(tmpdir(), "orchestra-kyverno-")).catch(() => undefined)),
    (directory) => directory ? Effect.promise(() => rm(directory, { recursive: true, force: true })) : Effect.void,
  )
  if (!projection) return skipped("kyverno-projection-unavailable")
  const root = yield* Effect.promise(() => Promise.all([
    writeFile(path.join(projection, "policy.yaml"), policy, { flag: "wx", mode: 0o400 }),
    writeFile(path.join(projection, "resource.yaml"), document, { flag: "wx", mode: 0o400 }),
  ]).then(() => realpath(projection)).catch(() => undefined))
  if (!root) return skipped("kyverno-projection-unavailable")
  const result = yield* ReviewLocalReadProcess.run({ executable: prepared.identity.executable, root,
    args: ["apply", "policy.yaml", "--resource", "resource.yaml", "--continue-on-error=false", "--warn-no-pass",
      "--warn-exit-code=3", "--remove-color", "--policy-report", "--output-format", "json"] })
  if ("denied" in result) return skipped(result.denied)
  const current = yield* ReviewKyvernoPrepare.locate()
  const raw = result.outcome
  if (!current.ok || current.identity.executable !== prepared.identity.executable) return failed("kyverno-runtime-changed", raw)
  const unchanged = yield* Effect.promise(() => Promise.all([
    matches(path.join(root, "policy.yaml"), policy), matches(path.join(root, "resource.yaml"), document),
  ]).then((files) => files.every(Boolean), () => false))
  if (!unchanged) return failed("kyverno-projection-changed", raw)
  const settled = replay(document, raw)
  if (settled.status === "not-run" || settled.status === "acquisition-error") return settled
  return { ...settled, input: { policySha256, documentSha256: digest(document) }, runtime: prepared.identity } satisfies Result
}, Effect.scoped)

/** Replay the same resource admission and exact report binding used by the native run. */
export function replay(document: Uint8Array, raw: ResearchProcess.Outcome) {
  if (!document.byteLength || document.byteLength > LIMIT) return skipped("kyverno-input-size-invalid")
  const resource = parseResource(document)
  if (!resource) return skipped("kyverno-document-invalid")
  const result = settle(raw, { name: resource.metadata.name, namespace: resource.metadata.namespace || "default" })
  if (result.status === "acquisition-error") return result
  const expected = Object.hasOwn(resource.metadata.labels ?? {}, "team") ? "pass" : "fail"
  if (result.status !== expected) return failed("kyverno-document-result-mismatch", raw)
  return result
}

/** Replay only the pinned policy-report response against its captured ConfigMap identity. */
export function settle(raw: ResearchProcess.Outcome, resource: { readonly name: string; readonly namespace: string }): Settlement {
  if (raw.failure !== undefined || raw.timedOut || raw.memoryExceeded || raw.overflow || raw.stdout.truncated || raw.stderr.truncated ||
    raw.stdout.bytes !== raw.stdout.data.byteLength || raw.stderr.bytes !== raw.stderr.data.byteLength)
    return failed("kyverno-evaluation-failed", raw)
  const output = Schema.decodeUnknownOption(Report)(raw.stdout.data.toString("utf8"))
  if (Option.isNone(output)) return failed("kyverno-output-invalid", raw)
  const row = output.value.results[0]
  const subject = row.resources[0]
  const counts = output.value.summary
  if (subject.name !== resource.name || (subject.namespace ?? "") !== resource.namespace ||
    counts.warn !== 0 || counts.error !== 0 || counts.skip !== 0 ||
    (row.result === "pass" ? counts.pass !== 1 || counts.fail !== 0 || raw.exitCode !== 0
      : counts.fail !== 1 || counts.pass !== 0 || raw.exitCode !== 1)) return failed("kyverno-output-invalid", raw)
  const message = row.message ?? row.description ?? ""
  if (row.result === "fail" && !message.trim()) return failed("kyverno-output-invalid", raw)
  return { status: row.result, messages: message ? [message] : [], raw }
}

async function matches(file: string, expected: Buffer) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const before = await handle.stat()
    if (!before.isFile() || before.size !== expected.length || before.nlink !== 1) return false
    const bytes = Buffer.alloc(expected.length + 1)
    const read = await handle.read(bytes, 0, bytes.length, 0)
    return read.bytesRead === expected.length && bytes.subarray(0, read.bytesRead).equals(expected)
  } finally { await handle.close() }
}

function parseResource(bytes: Uint8Array) {
  const text = new TextDecoder("utf-8", { fatal: true })
  try {
    const parsed = parseDocument(text.decode(bytes), { uniqueKeys: true })
    if (parsed.errors.length) return undefined
    const resource = Schema.decodeUnknownOption(Resource)(parsed.toJS({ maxAliasCount: 0 }))
    if (Option.isNone(resource) || !resource.value.metadata.name || resource.value.metadata.uid) return undefined
    return resource.value
  } catch { return undefined }
}
function skipped(reason: string) { return { status: "not-run", reason } as const satisfies Result }
function failed(reason: string, raw: ResearchProcess.Outcome) { return { status: "acquisition-error", reason, raw } as const satisfies Result }
function digest(data: Uint8Array) { return createHash("sha256").update(data).digest("hex") }
