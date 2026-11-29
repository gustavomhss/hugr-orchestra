export * as ReviewOpaEval from "./opa-eval"

import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { mkdtemp, open, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Effect, Option, Schema, Scope } from "effect"
import type { AppProcess } from "../process"
import type { FSUtil } from "../fs-util"
import type { ResearchProcess } from "../research-toolkit/process"
import { ReviewLocalReadProcess } from "./local-read-process"
import { ReviewLocalTools } from "./local-tools"

export const RUNTIME = { id: "opa", version: "1.23.0", target: "linux-x64",
  integrity: "sha256-Wj/irulMNwpc31msyiEB4qSK4X0s+RHUXwr2zdP+Tmo=" } as const
export const QUERY = "data.lucy.review.deny"
// Only this host-owned, offline policy is admitted. The caller explicitly selects the JSON document.
export const HOST_POLICY = `package lucy.review

deny contains "owner is missing or empty" if {
  not is_string(object.get(input, "owner", null))
}
deny contains "owner is missing or empty" if {
  owner := object.get(input, "owner", null)
  is_string(owner)
  trim_space(owner) == ""
}
`
const LIMIT = 1024 * 1024
const Input = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown))
const Output = Schema.fromJsonString(Schema.Struct({
  result: Schema.Tuple([Schema.Struct({
    expressions: Schema.Tuple([Schema.Struct({ text: Schema.Literal(QUERY), value: Schema.Array(Schema.String) })]),
  })]),
}))

/** The host grants exact policy bytes. A review target may supply only document bytes. */
type Request = {
  readonly policy: Readonly<{ data: Uint8Array; sha256: string }>
  readonly document: Uint8Array
}

type Settlement =
  | { readonly status: "acquisition-error"; readonly reason: string; readonly raw: ResearchProcess.Outcome }
  | { readonly status: "pass" | "fail"; readonly messages: readonly string[]; readonly raw: ResearchProcess.Outcome }

type Result =
  | { readonly status: "not-run"; readonly reason: string }
  | Extract<Settlement, { status: "acquisition-error" }>
  | (Extract<Settlement, { status: "pass" | "fail" }> & {
      readonly input: { readonly policySha256: string; readonly documentSha256: string }
      readonly runtime: ReviewLocalTools.Identity })

/** A local, read-only Rego evaluation after explicit host preparation. The host owns selection and approval. */
export const run = Effect.fn("ReviewOpaEval.run")(function* (request: Request): Effect.fn.Return<Result, never, AppProcess.Service | FSUtil.Service | Scope.Scope> {
  if (request.policy.data.byteLength === 0 || request.policy.data.byteLength > LIMIT ||
    request.document.byteLength === 0 || request.document.byteLength > LIMIT)
    return skipped("opa-input-size-invalid")
  const policy = Buffer.from(request.policy.data)
  const document = Buffer.from(request.document)
  const policySha256 = digest(policy)
  const documentSha256 = digest(document)
  if (policySha256 !== request.policy.sha256 || !policy.equals(Buffer.from(HOST_POLICY))) return skipped("opa-policy-unapproved")
  if (!parseDocument(document)) return skipped("opa-document-invalid")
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
  const unchanged = yield* Effect.promise(() => Promise.all([
    matches(path.join(root, "policy.rego"), policy), matches(path.join(root, "input.json"), document),
  ]).then((files) => files.every(Boolean), () => false))
  if (!unchanged) return failed("opa-projection-changed", raw)
  const settled = replay(document, raw)
  if (settled.status === "not-run" || settled.status === "acquisition-error") return settled
  return { ...settled, input: { policySha256, documentSha256 }, runtime: prepared.identity } satisfies Result
}, Effect.scoped)

/** Interpret the completed, retained response for this exact query without starting a process. */
export function settle(raw: ResearchProcess.Outcome): Settlement {
  if (raw.exitCode !== 0 || raw.failure !== undefined || raw.timedOut || raw.memoryExceeded ||
    raw.overflow || raw.stdout.truncated || raw.stderr.truncated || raw.stdout.bytes !== raw.stdout.data.byteLength ||
    raw.stderr.bytes !== 0 || raw.stderr.data.byteLength !== 0)
    return failed("opa-evaluation-failed", raw)
  const output = Schema.decodeUnknownOption(Output)(raw.stdout.data.toString("utf8"))
  if (Option.isNone(output)) return failed("opa-output-invalid", raw)
  const messages = output.value.result[0].expressions[0].value
  if (messages.some((message) => message.trim().length === 0)) return failed("opa-output-invalid", raw)
  return { status: messages.length ? "fail" : "pass", messages: [...messages].sort(), raw }
}

/** Bind retained OPA output to the only admitted policy and the actual captured JSON bytes. */
export function replay(document: Uint8Array, raw: ResearchProcess.Outcome) {
  if (!document.byteLength || document.byteLength > LIMIT) return skipped("opa-input-size-invalid")
  const input = parseDocument(document)
  if (!input) return skipped("opa-document-invalid")
  const result = settle(raw)
  if (result.status === "acquisition-error") return result
  const owner = input.owner
  // Go's strings.TrimSpace uses Unicode White_Space, which includes NEL and excludes U+FEFF.
  const missing = typeof owner !== "string" || /^\p{White_Space}*$/u.test(owner)
  const expected = missing ? ["owner is missing or empty"] : []
  if (result.messages.length !== expected.length || result.messages.some((message, i) => message !== expected[i]))
    return failed("opa-document-result-mismatch", raw)
  return result
}

function parseDocument(bytes: Uint8Array) {
  try {
    const input = Schema.decodeUnknownOption(Input)(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
    return Option.isSome(input) ? input.value : undefined
  } catch { return undefined }
}

function skipped(reason: string) {
  return { status: "not-run", reason } as const satisfies Result
}

function failed(reason: string, raw: ResearchProcess.Outcome) {
  return { status: "acquisition-error", reason, raw } as const satisfies Result
}

function digest(data: Uint8Array) {
  return createHash("sha256").update(data).digest("hex")
}

async function matches(file: string, expected: Buffer) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const before = await handle.stat()
    if (!before.isFile() || before.size !== expected.length || before.nlink !== 1) return false
    const bytes = Buffer.alloc(expected.length + 1)
    const read = await handle.read(bytes, 0, bytes.length, 0)
    return read.bytesRead === expected.length && bytes.subarray(0, read.bytesRead).equals(expected)
  } finally {
    await handle.close()
  }
}
