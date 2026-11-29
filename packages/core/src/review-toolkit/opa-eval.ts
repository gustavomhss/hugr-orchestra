export * as ReviewOpaEval from "./opa-eval"

import { createHash } from "node:crypto"
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect, Option, Schema } from "effect"
import type { ResearchProcess } from "../research-toolkit/process"
import { ReviewLocalReadProcess } from "./local-read-process"
import { ReviewLocalTools } from "./local-tools"

export const QUERY = "data.lucy.review.deny"
const LIMIT = 1024 * 1024
const Input = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
const Output = Schema.fromJsonString(Schema.Struct({
  result: Schema.Tuple([Schema.Struct({
    expressions: Schema.Tuple([Schema.Struct({ value: Schema.Array(Schema.String) })]),
  })]),
}))

/** The host grants exact policy bytes. A review target may supply only document bytes. */
type Request = {
  readonly policy: Readonly<{ data: Uint8Array; sha256: string }>
  readonly document: Uint8Array
}

type Result =
  | { readonly status: "not-run"; readonly reason: string }
  | { readonly status: "acquisition-error"; readonly reason: string; readonly raw: ResearchProcess.Outcome }
  | { readonly status: "pass" | "fail"; readonly messages: readonly string[]; readonly raw: ResearchProcess.Outcome
      readonly input: { readonly policySha256: string; readonly documentSha256: string }
      readonly runtime: ReviewLocalTools.Identity }

/** A local, read-only Rego evaluation after explicit host preparation. The host owns selection and approval. */
export const run = Effect.fn("ReviewOpaEval.run")(function* (request: Request) {
  if (request.policy.data.byteLength === 0 || request.policy.data.byteLength > LIMIT ||
    request.document.byteLength === 0 || request.document.byteLength > LIMIT)
    return skipped("opa-input-size-invalid")
  const policy = Buffer.from(request.policy.data)
  const document = Buffer.from(request.document)
  const policySha256 = digest(policy)
  if (policySha256 !== request.policy.sha256) return skipped("opa-policy-unapproved")
  if (Option.isNone(Schema.decodeUnknownOption(Input)(document.toString("utf8")))) return skipped("opa-document-invalid")
  const prepared = yield* ReviewLocalTools.locate("opa")
  if (!prepared.ok) return skipped(prepared.reason)
  const projection = yield* Effect.acquireRelease(
    Effect.promise(() => mkdtemp(path.join(tmpdir(), "orchestra-opa-")).catch(() => undefined)),
    (directory) => directory ? Effect.promise(() => rm(directory, { recursive: true, force: true })) : Effect.void,
  )
  if (!projection) return skipped("opa-projection-unavailable")
  const root = yield* Effect.promise(() =>
    Promise.all([
      writeFile(path.join(projection, "policy.rego"), policy, { flag: "wx", mode: 0o400 }),
      writeFile(path.join(projection, "input.json"), document, { flag: "wx", mode: 0o400 }),
    ]).then(() => realpath(projection)).catch(() => undefined),
  )
  if (!root) return skipped("opa-projection-unavailable")
  const result = yield* ReviewLocalReadProcess.run({
    executable: prepared.identity.executable,
    args: ["eval", "--format=json", "--strict-builtin-errors", "--data", "policy.rego", "--input", "input.json", QUERY],
    root,
  })
  if ("denied" in result) return skipped(result.denied)
  const current = yield* ReviewLocalTools.locate("opa")
  const raw = result.outcome
  if (!current.ok || current.identity.executable !== prepared.identity.executable)
    return failed("opa-runtime-changed", raw)
  if (raw.exitCode !== 0 || raw.failure !== undefined || raw.timedOut || raw.memoryExceeded ||
    raw.overflow || raw.stdout.truncated || raw.stderr.truncated || raw.stderr.bytes !== 0)
    return failed("opa-evaluation-failed", raw)
  const output = Schema.decodeUnknownOption(Output)(raw.stdout.data.toString("utf8"))
  if (Option.isNone(output)) return failed("opa-output-invalid", raw)
  const messages = output.value.result[0].expressions[0].value
  if (messages.some((message) => message.trim().length === 0)) return failed("opa-output-invalid", raw)
  return {
    status: messages.length ? "fail" : "pass", messages: [...messages].sort(), raw,
    input: { policySha256, documentSha256: digest(document) }, runtime: prepared.identity,
  } satisfies Result
}, Effect.scoped)

function skipped(reason: string) {
  return { status: "not-run", reason } as const satisfies Result
}

function failed(reason: string, raw: ResearchProcess.Outcome) {
  return { status: "acquisition-error", reason, raw } as const satisfies Result
}

function digest(data: Uint8Array) {
  return createHash("sha256").update(data).digest("hex")
}
