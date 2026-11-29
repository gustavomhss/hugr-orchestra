export * as ReviewRepoCI from "./repo-ci"

import { createHash, createPublicKey, randomUUID, verify } from "node:crypto"
import { constants } from "node:fs"
import { open, realpath, rename, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { Schema } from "effect"
import { RelayArm } from "@orchestra/schema/relay-arm"
import { FSUtil } from "../fs-util"

const Limit = 128 * 1024
const GitOID = Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/))
const Positive = Schema.Int.check(Schema.isGreaterThan(0))
const SingleLine = Schema.String.check(Schema.isPattern(/^[^\r\n\0]{1,400}$/))
const Receipt = Schema.Struct({
  version: Schema.Literal(1),
  platform: Schema.Literal("linux"),
  repository: Schema.String.check(Schema.isPattern(/^[\w.-]+\/[\w.-]+$/)),
  worktree: Schema.String,
  base: GitOID,
  head: GitOID,
  tree: GitOID,
  holdChallenge: Schema.optional(Schema.String.check(Schema.isPattern(/^[a-f0-9]{32}$/))),
  expectedPackageCases: Schema.optional(Schema.Array(RelayArm.WorkflowTestCase).check(Schema.isMinLength(1), Schema.isMaxLength(4096))),
  checks: Schema.Array(Schema.Struct({
    id: SingleLine,
    invocation: SingleLine,
    workflow: SingleLine,
    status: Schema.Literals(["pass", "fail"]),
    snapshot: GitOID,
    run: Positive,
    job: Positive,
    attempt: Positive,
    testCases: Schema.optional(Schema.Array(RelayArm.WorkflowTestCase).check(Schema.isMinLength(1), Schema.isMaxLength(4096))),
  })),
})
const Envelope = Schema.Struct({ receipt: Schema.String, signature: Schema.String })
const decode = <S extends Schema.Decoder<unknown>>(schema: S) =>
  Schema.decodeUnknownSync(Schema.fromJsonString(schema))

type Input = { readonly worktree: string; readonly base: string; readonly head?: string }
export type Captured = NonNullable<Awaited<ReturnType<typeof capture>>>

type Config = {
  readonly worktree?: string
  readonly directory?: string
  readonly publicKey?: string
  readonly required?: boolean
}

const unavailable = { reason: "hosted repository checks require verified Actions evidence for this review" } as const

/** Only the host operator's key can admit a receipt. Worktree files and model inputs carry no authority. */
export async function capture(input: Input, config: Config = {
  worktree: process.env.ORCHESTRA_REVIEW_CI_WORKTREE,
  directory: process.env.ORCHESTRA_REVIEW_CI_DIRECTORY,
  publicKey: process.env.ORCHESTRA_REVIEW_CI_PUBLIC_KEY,
  required: process.env.ORCHESTRA_REVIEW_CI_REQUIRED === "1",
}) {
  if (!config.worktree) return config.required ? unavailable : undefined
  const root = await realpath(input.worktree).catch(() => undefined)
  if (root !== config.worktree) return config.required ? unavailable : undefined
  if (!config.directory || !path.isAbsolute(config.directory) || !config.publicKey ||
      !input.head || !Schema.is(GitOID)(input.head)) return unavailable
  const directory = await realpath(config.directory).catch(() => undefined)
  if (!directory || FSUtil.contains(root, directory)) return unavailable
  try {
    const file = await open(path.join(directory, `${input.head}.json`), constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
    const raw = await (async () => {
      const stats = await file.stat()
      if (!stats.isFile() || stats.size > Limit) return
      const bytes = Buffer.alloc(Limit + 1)
      const { bytesRead } = await file.read(bytes, 0, bytes.length, 0)
      return bytesRead === stats.size ? bytes.subarray(0, bytesRead).toString("utf8") : undefined
    })().finally(() => file.close())
    if (!raw) return unavailable
    const envelope = decode(Envelope)(raw, { onExcessProperty: "error" })
    const bytes = Buffer.from(envelope.receipt, "base64")
    const signature = Buffer.from(envelope.signature, "base64")
    const key = createPublicKey({ format: "der", type: "spki", key: Buffer.from(config.publicKey, "base64") })
    if (key.asymmetricKeyType !== "ed25519" || signature.length !== 64 || !verify(null, bytes, key, signature)) return unavailable
    const receipt = decode(Receipt)(bytes.toString("utf8"), { onExcessProperty: "error" })
    if (receipt.worktree !== root || receipt.base !== input.base || receipt.head !== input.head) return unavailable
    if (!receipt.checks.length || new Set(receipt.checks.map((check) => check.id)).size !== receipt.checks.length) return unavailable
    return { receipt, raw, digest: createHash("sha256").update(bytes).digest("hex") }
  } catch {
    return unavailable
  }
}

/** Previously recorded reviews remain usable only with the same host policy and evidence. */
export async function current(artifact: { readonly worktree: string; readonly baseSHA: string; readonly headSHA: string }, digest?: string) {
  const captured = await capture({ worktree: artifact.worktree, base: artifact.baseSHA, head: artifact.headSHA })
  if (captured === undefined) return digest === undefined
  return "digest" in captured && captured.digest === digest
}

/** Keeps the exact passing JUnit bytes in the trusted host directory for independent digest verification. */
export async function retainPackageReport(worktree: string, bytes: Uint8Array) {
  const configured = process.env.ORCHESTRA_REVIEW_CI_DIRECTORY
  if (!configured || !path.isAbsolute(configured) || worktree !== process.env.ORCHESTRA_REVIEW_CI_WORKTREE) return
  const directory = await realpath(configured).catch(() => undefined)
  if (!directory || FSUtil.contains(worktree, directory)) return
  const digest = createHash("sha256").update(bytes).digest("hex")
  const temporary = path.join(directory, `.package-report-${randomUUID()}`)
  const report = path.join(directory, `package-report-${digest}.xml`)
  try {
    await writeFile(temporary, bytes, { flag: "wx", mode: 0o600 })
    await rename(temporary, report)
    return digest
  } catch {
    return
  } finally {
    await unlink(temporary).catch(() => undefined)
  }
}
