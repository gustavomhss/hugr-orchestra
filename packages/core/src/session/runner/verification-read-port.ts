export * as VerificationReadPort from "./verification-read-port"

import { createHash } from "node:crypto"
import path from "node:path"
import { types } from "node:util"
import { Cause, Effect, Exit } from "effect"
import type { AppProcessError } from "../../process"
import { AppProcess } from "../../process"
import { ToolOutputStore } from "../../tool-output-store"
import { ToolSafetyInspection } from "../../tool-safety-inspection"
import { VerificationContinuation } from "./verification-continuation"
import { opaqueRef } from "./verification-continuation-ingress"

type Intent = VerificationContinuation.ReadIntent
type Binding = VerificationContinuation.PlanBinding
type Fingerprint = VerificationContinuation.WorkspaceFingerprint
export type ReadObservation = Omit<VerificationContinuation.ReadReceipt, "receiptRef">
export type ReadExecution = { readonly observation: ReadObservation; readonly stdout?: string; readonly stderr?: string }

export interface Port {
  readonly status: (intent: Intent, stillCurrent: Effect.Effect<boolean>) => Effect.Effect<ReadExecution>
  readonly diff: (intent: Intent, stillCurrent: Effect.Effect<boolean>) => Effect.Effect<ReadExecution>
}

// Host adapter, not a command exposed to the model or a permission inferred from a snapshot. Its implementation must use
// the actual approved Location, policy/materialization, exclusive candidate lease and read-only/network-denied process
// containment. It must sanitize executable/env/repository config (including filters, fsmonitor, includes and submodules).
// No such adapter is installed by default. Raw AppProcess or GitCli must NOT be supplied as an unconfined substitute.
export type Command = {
  readonly cwd: string
  readonly argv: readonly string[]
  /** Merge only into the adapter's trusted minimal environment, never inherit session GIT_* or config. */
  readonly env: Readonly<Record<string, string>>
  readonly limits: { readonly maxOutputBytes: number; readonly maxErrorBytes: number; readonly timeout: "15 seconds" }
}

/** Trusted per-path proof derived from the admitted HEAD and actual candidate bytes/modes under the exclusive lease. */
export type BlobProof = { readonly path: string; readonly oldMode: string; readonly newMode: string;
  readonly oldObject: string; readonly newObject: string }

export type Capture = {
  readonly fingerprint: Fingerprint
  /** Independent old/new blob and mode acquisition for every exact changed path, in fingerprint order. */
  readonly changes: readonly BlobProof[]
  /** Exact full-worktree porcelain status from the contained workspace; not a summary or cached UI observation. */
  readonly status: AppProcess.RunResult
}

export type RetainInput = {
  readonly intent: Intent
  readonly changes: readonly BlobProof[]
  readonly stdout: string
  readonly stderr: string
  readonly outcome: "succeeded" | "failed"
  readonly complete: boolean
  readonly failureReason?: VerificationContinuation.ReadFailureReason
}
export type Retained = { readonly ref: string; readonly stdout: string; readonly stderr: string }

export interface Lease {
  readonly binding: Binding
  readonly authorityRef: string
  readonly capture: () => Effect.Effect<Capture | undefined>
  /** Only the pinned Git executable and the supplied fixed argument vector, under verified containment. */
  readonly run: (command: Command) => Effect.Effect<AppProcess.RunResult, AppProcessError>
  /** Actual active ToolSafety/profile/policy output check under this same lease, not just a size test. Uncertainty refuses. */
  readonly inspectOutput: (input: RetainInput) => Effect.Effect<boolean>
  /** Separately attest actual diagnostic bytes (including stderr) belong to the admitted scope. Absence refuses diagnostics. */
  readonly authorizeDiagnostic?: (input: RetainInput) => Effect.Effect<boolean>
  /** Retain and reacquire complete bytes using an opaque owner-bound, currently available artifact reference. */
  readonly retainVerified: (input: RetainInput) => Effect.Effect<Retained | undefined>
}

export interface Authority {
  /** Must revalidate and hold the real authority and exclusion through capture, process exit, post-capture and retention. */
  readonly withLease: (
    intent: Intent,
    use: (lease: Lease) => Effect.Effect<ReadExecution>,
  ) => Effect.Effect<ReadExecution | undefined>
}

export const maxOutputBytes = 4 * 1024 * 1024
export const maxErrorBytes = 256 * 1024
const retainedRef = (value: unknown): value is string => opaqueRef(value) && value.length <= 256
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const hash = (value: string) => /^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(value)
// V1 is intentionally narrow: do not guess Git C-quoting, Unicode normalization, platform drive prefixes or controls.
const validPath = (value: string) => /^[A-Za-z0-9._ /-]+$/.test(value) && !path.posix.isAbsolute(value) &&
  value.split("/").every((part) => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git" && !part.endsWith(".") && !part.endsWith(" "))
const samePaths = (first: readonly string[], second: readonly string[]) =>
  first.length === second.length && first.every((entry, index) => entry === second[index])
const orderedPaths = (paths: readonly string[]) =>
  paths.every(validPath) && samePaths(paths, [...new Set(paths)].sort())
const equalFields = (first: Binding, second: Binding) =>
  Object.keys(first).length === Object.keys(second).length && (Object.keys(first) as (keyof Binding)[]).every((key) => second[key] === first[key])
const sameFingerprint = (first: Fingerprint, second: Fingerprint) =>
  first.head === second.head && first.indexTree === second.indexTree && first.candidateTree === second.candidateTree &&
  first.pathsSha256 === second.pathsSha256 && samePaths(first.changedPaths, second.changedPaths)
const validFingerprint = (value: Fingerprint) =>
  hash(value.head) && hash(value.indexTree) && hash(value.candidateTree) && value.head.length === value.indexTree.length &&
  value.head.length === value.candidateTree.length && /^[a-f0-9]{64}$/.test(value.pathsSha256) &&
  orderedPaths(value.changedPaths)

const identifiers = ["planID", "ownerSession", "inputID", "seatID", "workspaceID", "canonicalWorktree", "canonicalRepo",
  "policyRevision", "authorizationRef", "childReceiptRef", "cardBinding", "leaseID"] as const satisfies readonly (keyof Binding)[]
const nonempty = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 4096 && value.trim().length > 0 && !/[\u0000-\u001f\u007f]/.test(value)
// Only data-bearing plain records are allowed across this host ingress. Property descriptors are checked before
// reading values; native Proxy detection avoids invoking traps. The reducer's bounded digest validator guards
// nested arrays/records, cycles and accessors before their fields are read here.
function ownData(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> | undefined {
  try {
    if (!value || typeof value !== "object" || types.isProxy(value)) return
    const prototype = Object.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) return
    const descriptors = Object.getOwnPropertyDescriptors(value)
    const keys = Reflect.ownKeys(descriptors)
    if (keys.some((key) => typeof key !== "string" || (!required.includes(key) && !optional.includes(key))) ||
      required.some((key) => !Object.hasOwn(descriptors, key))) return
    if (keys.some((key) => {
      const descriptor = Reflect.get(descriptors, key) as PropertyDescriptor
      return !Object.hasOwn(descriptor, "value") || !descriptor.enumerable
    })) return
    return Object.fromEntries(keys.map((key) => [key, (Reflect.get(descriptors, key) as PropertyDescriptor).value]))
  } catch { return undefined }
}

const intentFields = ["protocol", "binding", "step", "attemptID", "callID", "authorityRef", "inputDigest", "before",
  "paths", "provenance"] as const
function snapshotIntent(value: unknown): { readonly intent: Intent; readonly valid: boolean } | undefined {
  try {
    const data = ownData(value, intentFields)
    if (!data) return
    // No nested property access occurs until the reducer's safe, bounded shape/digest validation succeeds.
    const computed = VerificationContinuation.tryReadInputDigest(data)
    if (!computed || (data.step !== "status" && data.step !== "diff") || data.protocol !== "candidate-verification/v1" ||
      data.provenance !== "host-continuation" || !nonempty(data.authorityRef) || !nonempty(data.attemptID) ||
      !nonempty(data.callID) || typeof data.inputDigest !== "string" || !/^[a-f0-9]{64}$/.test(data.inputDigest)) return
    const binding = data.binding as Binding
    const before = data.before as Fingerprint
    const paths = data.paths as readonly string[]
    if (Object.keys(binding).length !== identifiers.length || !identifiers.every((key) => nonempty(binding[key])) ||
        !path.isAbsolute(binding.canonicalWorktree) || !path.isAbsolute(binding.canonicalRepo) ||
        !Array.isArray(paths) || !Array.isArray(before.changedPaths)) return
    const intent: Intent = Object.freeze({
      protocol: data.protocol, binding: Object.freeze({ ...binding }), step: data.step,
      attemptID: data.attemptID, callID: data.callID, authorityRef: data.authorityRef, inputDigest: data.inputDigest,
      before: Object.freeze({ ...before, changedPaths: Object.freeze([...before.changedPaths]) }),
      paths: Object.freeze([...paths]), provenance: data.provenance,
    })
    // The immutable copied value, not the mutable caller object, is used across later awaits/lease callbacks.
    const valid = computed === intent.inputDigest && validFingerprint(intent.before) && orderedPaths(intent.paths) &&
      intent.paths.length > 0 && intent.before.changedPaths.length > 0 &&
      intent.before.changedPaths.every((file) => intent.paths.includes(file))
    return { intent, valid }
  } catch { return undefined }
}

export class InvalidReadIntent extends Error {
  constructor() { super("Malformed verification read intent") }
}

const text = (buffer: Uint8Array) => {
  try {
    const converted = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(buffer)
    return Buffer.from(converted, "utf8").equals(buffer) ? converted : undefined
  } catch { return undefined }
}
const separate = (result: AppProcess.RunResult) =>
  Buffer.isBuffer(result.stdout) && Buffer.isBuffer(result.stderr) && result.output === undefined
const complete = (result: AppProcess.RunResult) =>
  separate(result) && result.stdoutTruncated === false && result.stderrTruncated === false &&
  (result.outputTruncated === undefined || result.outputTruncated === false) &&
  result.stdout.length <= maxOutputBytes && result.stderr.length <= maxErrorBytes
const usable = (result: AppProcess.RunResult) => complete(result) && result.exitCode === 0 && result.stderr.length === 0

/** Parse only tracked, ordinary, unambiguous changed paths. A dirty untracked, rename, conflict or submodule is a hold. */
export function statusPaths(stdout: Uint8Array): readonly string[] | undefined {
  const raw = text(stdout)
  if (raw === undefined) return
  if (raw === "") return []
  if (!raw.endsWith("\0")) return
  const records = raw.slice(0, -1).split("\0")
  const paths = records.map((record) => {
    if (!/^[ AMD][ AMD] /.test(record) || record.startsWith("   ")) return
    const name = record.slice(3)
    return validPath(name) ? name : undefined
  })
  if (paths.some((entry) => entry === undefined)) return
  const names = paths.filter((entry): entry is string => entry !== undefined).sort()
  return orderedPaths(names) ? names : undefined
}

type RawChange = { readonly name: string; readonly oldMode: string; readonly newMode: string;
  readonly oldObject: string; readonly newObject: string; readonly kind: "A" | "M" | "D" }
const regular = (mode: string) => mode === "100644" || mode === "100755"
const zero = (object: string) => /^0+$/.test(object)
const binaryPatch = (value: string) => /(?:^|\n)(?:GIT binary patch(?:\n|$)|Binary files )/.test(value)

const proofFields = ["path", "oldMode", "newMode", "oldObject", "newObject"] as const
function snapshotChanges(value: unknown, fingerprint: Fingerprint): readonly BlobProof[] | undefined {
  try {
    if (!Array.isArray(value) || types.isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype) return
    const descriptors = Object.getOwnPropertyDescriptors(value)
    const length: unknown = Object.getOwnPropertyDescriptor(value, "length")?.value
    if (length !== fingerprint.changedPaths.length || Reflect.ownKeys(descriptors).length !== fingerprint.changedPaths.length + 1) return
    const changes: BlobProof[] = []
    for (const [index, name] of fingerprint.changedPaths.entries()) {
      const descriptor = descriptors[String(index)]
      if (!descriptor || !Object.hasOwn(descriptor, "value") || !descriptor.enumerable) return
      const item = ownData(descriptor.value, proofFields)
      if (!item || item.path !== name || typeof item.oldMode !== "string" || typeof item.newMode !== "string" ||
          typeof item.oldObject !== "string" || typeof item.newObject !== "string" ||
          !hash(item.oldObject) || !hash(item.newObject) || item.oldObject.length !== fingerprint.head.length ||
          item.newObject.length !== fingerprint.head.length) return
      const oldAbsent = zero(item.oldObject)
      const newAbsent = zero(item.newObject)
      if (oldAbsent ? item.oldMode !== "000000" : !regular(item.oldMode)) return
      if (newAbsent ? item.newMode !== "000000" : !regular(item.newMode)) return
      if ((oldAbsent && newAbsent) || (item.oldMode === item.newMode && item.oldObject === item.newObject)) return
      changes.push(Object.freeze({ path: name, oldMode: item.oldMode, newMode: item.newMode,
        oldObject: item.oldObject, newObject: item.newObject }))
    }
    return Object.freeze(changes)
  } catch { return undefined }
}
const sameChanges = (left: readonly BlobProof[], right: readonly BlobProof[]) =>
  left.length === right.length && left.every((change, index) =>
    proofFields.every((field) => change[field] === right[index]?.[field]))

const hunkHeader = /^@@ -[0-9]+(?:,([0-9]+))? \+[0-9]+(?:,([0-9]+))? @@(?: |$)/
function completeHunks(lines: readonly string[]) {
  let left = 0
  let right = 0
  let hasHunk = false
  let change = false
  let mayHaveNoNewline = false
  for (const [index, line] of lines.entries()) {
    if (index === lines.length - 1 && line === "") break
    const header = line.match(hunkHeader)
    if (header) {
      if (left !== 0 || right !== 0) return false
      left = Number(header[1] ?? 1)
      right = Number(header[2] ?? 1)
      if (!Number.isSafeInteger(left) || !Number.isSafeInteger(right)) return false
      hasHunk = true
      mayHaveNoNewline = false
      continue
    }
    if (!hasHunk) return false
    if (line === "\\ No newline at end of file") {
      if (!mayHaveNoNewline) return false
      mayHaveNoNewline = false
      continue
    }
    mayHaveNoNewline = true
    if (line.startsWith(" ")) { left--; right-- }
    else if (line.startsWith("-")) { left--; change = true }
    else if (line.startsWith("+")) { right--; change = true }
    else return false
    if (left < 0 || right < 0) return false
  }
  return hasHunk && change && left === 0 && right === 0
}

function patchMatches(change: RawChange, lines: readonly string[], proof?: BlobProof) {
  if (proof && (proof.path !== change.name || proof.oldMode !== change.oldMode || proof.newMode !== change.newMode ||
      proof.oldObject !== change.oldObject || (!zero(change.newObject) && proof.newObject !== change.newObject))) return false
  const oldFile = change.kind === "A" ? "/dev/null" : "a/" + change.name
  const newFile = change.kind === "D" ? "/dev/null" : "b/" + change.name
  const oldMode = "old mode " + change.oldMode
  const newMode = "new mode " + change.newMode
  const addedMode = "new file mode " + change.newMode
  const deletedMode = "deleted file mode " + change.oldMode
  // Binary patches require a separately qualified decoder before retention, even when Git says they are complete.
  if (binaryPatch(lines.join("\n"))) return false
  const index = lines.findIndex((line) => line.startsWith("index "))
  const metadata = change.kind === "A" ? [addedMode] : change.kind === "D" ? [deletedMode]
    : change.oldMode !== change.newMode ? [oldMode, newMode] : []
  // Exact recognized mode metadata precedes the index. Extra metadata could contradict the proven modes.
  const prefix = index === -1 ? lines.slice(0, -1) : lines.slice(0, index)
  if (!samePaths(prefix, metadata)) return false
  const objects = index < 0 ? undefined :
    lines[index]!.match(/^index ([a-f0-9]{40}|[a-f0-9]{64})\.\.([a-f0-9]{40}|[a-f0-9]{64})(?: (100644|100755))?$/)
  if (index >= 0 && (!objects || objects[1] !== change.oldObject || objects[2]!.length !== change.oldObject.length ||
      (!zero(change.newObject) && objects[2] !== change.newObject) || (proof && objects[2] !== proof.newObject) ||
      ((change.kind === "D") !== zero(objects[2]!)) ||
      (objects[3] !== undefined && (change.oldMode !== change.newMode || objects[3] !== change.newMode)) ||
      lines.some((line, position) => position !== index && line.startsWith("index ")))) return false
  const matchesPath = (line: string, prefix: string, name: string) =>
    line === prefix + name || line === prefix + name + "\t"
  const hunk = lines.findIndex((line) => hunkHeader.test(line))
  if (hunk >= 0) {
    return index !== -1 && hunk === index + 3 &&
      matchesPath(lines[hunk - 2] ?? "", "--- ", oldFile) && matchesPath(lines[hunk - 1] ?? "", "+++ ", newFile) &&
      completeHunks(lines.slice(hunk))
  }
  // Complete diffs for mode-only regular files and empty created/deleted Git blobs can legitimately contain no hunk.
  if (change.kind === "M") return index === -1 && change.oldMode !== change.newMode &&
    (zero(change.newObject) || change.newObject === change.oldObject) && (!proof || proof.newObject === proof.oldObject) &&
    lines.filter(Boolean).every((line) => line === oldMode || line === newMode)
  if (index === -1 || !objects || objects[3] !== undefined) return false
  const emptySha = (object: string) => createHash(object.length === 40 ? "sha1" : "sha256").update("blob 0\0").digest("hex")
  return (change.kind === "A" ? /^0+$/.test(objects[1]!) && objects[2] === emptySha(objects[2]!)
    : /^0+$/.test(objects[2]!) && objects[1] === emptySha(objects[1]!)) &&
    lines.filter(Boolean).every((line) => line === addedMode || line === deletedMode || line === lines[index])
}

/** Public format inspection only. Authority requires the independent per-path blob proof supplied to reconcileDiff. */
export const diffPaths = (stdout: Uint8Array): readonly string[] | undefined => reconcileDiff(stdout)

/** Structural corroboration plus trusted old/new OID and mode comparison. Still relies on pinned Git, real custody,
 * exact capture and independently acquired blob proof. Not an independent patch application/blob reconstruction oracle. */
function reconcileDiff(stdout: Uint8Array, proofs?: readonly BlobProof[]): readonly string[] | undefined {
  const raw = text(stdout)
  if (raw === undefined) return
  if (raw === "") return proofs?.length ? undefined : []
  const changes: RawChange[] = []
  let offset = 0
  while (raw[offset] === ":") {
    const delimiter = raw.indexOf("\0", offset)
    if (delimiter < 0) return
    const fields = raw.slice(offset, delimiter).match(/^:([0-7]{6}) ([0-7]{6}) ([a-f0-9]{40}|[a-f0-9]{64}) ([a-f0-9]{40}|[a-f0-9]{64}) ([AMD])$/)
    if (!fields || fields[3]!.length !== fields[4]!.length) return
    const oldMode = fields[1]!
    const newMode = fields[2]!
    const kind = fields[5] as RawChange["kind"]
    const oldObject = fields[3]!
    const newObject = fields[4]!
    // Unstaged raw new OIDs may be zero even though the full text patch contains the real new blob hash.
    if (!(kind === "A" ? oldMode === "000000" && zero(oldObject) && regular(newMode) :
          kind === "D" ? regular(oldMode) && !zero(oldObject) && newMode === "000000" && zero(newObject) :
          regular(oldMode) && !zero(oldObject) && regular(newMode))) return
    const end = raw.indexOf("\0", delimiter + 1)
    if (end < 0) return
    const name = raw.slice(delimiter + 1, end)
    if (!validPath(name)) return
    changes.push({ name, oldMode, newMode, oldObject, newObject, kind })
    offset = end + 1
  }
  if (raw[offset] === "\0") offset++
  const names = changes.map((change) => change.name).sort()
  if (!names.length || !orderedPaths(names) || !raw.startsWith("diff --git ", offset) || !raw.endsWith("\n")) return
  if (proofs && !samePaths(names, proofs.map((proof) => proof.path))) return
  const byPath = proofs && new Map(proofs.map((proof) => [proof.path, proof]))
  const sections = raw.slice(offset).split(/^(?=diff --git )/m)
  if (sections.length !== changes.length) return
  const seen = new Set<string>()
  for (const section of sections) {
    const lines = section.split("\n")
    const change = changes.find((candidate) => lines[0] === "diff --git a/" + candidate.name + " b/" + candidate.name)
    if (!change || seen.has(change.name) || !patchMatches(change, lines.slice(1), byPath?.get(change.name))) return
    seen.add(change.name)
  }
  return seen.size === names.length ? names : undefined
}
const common = [
  "--no-pager", "--no-optional-locks", "--literal-pathspecs",
  "-c", "core.fsmonitor=false", "-c", "core.quotepath=true", "-c", "core.untrackedCache=false",
  "-c", "status.renames=false", "-c", "diff.renames=false", "-c", "submodule.recurse=false",
] as const

function command(intent: Intent): Command {
  // The entire authorized worktree is the unit of evidence. No model pathspec, options, refs or command strings are accepted.
  const argv = intent.step === "status"
    ? [...common, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none", "--no-renames", "--"]
    : [...common, "diff", "--raw", "-z", "--patch", "--binary", "--full-index", "--no-abbrev",
        "--no-renames", "--no-ext-diff", "--no-textconv", "--ignore-submodules=none", intent.before.head, "--"]
  return { cwd: intent.binding.canonicalWorktree, argv,
    env: { GIT_OPTIONAL_LOCKS: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", GIT_NO_REPLACE_OBJECTS: "1", LC_ALL: "C" },
    limits: { maxOutputBytes, maxErrorBytes, timeout: "15 seconds" } }
}
export const boundedUtf8 = (value: unknown, maximum: number): value is string =>
  typeof value === "string" && Buffer.byteLength(value, "utf8") <= maximum && Buffer.from(value, "utf8").toString("utf8") === value
function admittedOutputPaths(step: VerificationContinuation.ReadStep, stdout: Uint8Array, changes: readonly BlobProof[]) {
  const paths = step === "status" ? statusPaths(stdout) : reconcileDiff(stdout, changes)
  return paths !== undefined && samePaths(paths, changes.map((change) => change.path)) ? paths : undefined
}
const diagnosticReason = (value: unknown): value is VerificationContinuation.ReadFailureReason =>
  value === "process-failed" || value === "output-incomplete"

function retentionInput(value: unknown): RetainInput | undefined {
  const data = ownData(value, ["intent", "changes", "stdout", "stderr", "outcome", "complete"], ["failureReason"])
  if (!data) return
  const snapshot = snapshotIntent(data.intent)
  // Direct helper callers cannot bypass canonical per-path proof, bounds, strict UTF-8 or binary HOLD.
  if (!snapshot?.valid || !boundedUtf8(data.stdout, maxOutputBytes) ||
      !boundedUtf8(data.stderr, maxErrorBytes) || typeof data.complete !== "boolean" ||
      (snapshot.intent.step === "diff" && binaryPatch(data.stdout))) return
  const changes = snapshotChanges(data.changes, snapshot.intent.before)
  if (!changes) return
  const paths = admittedOutputPaths(snapshot.intent.step, Buffer.from(data.stdout, "utf8"), changes)
  if (data.outcome === "failed") {
    // An unsupported or foreign candidate stream is never "diagnostic evidence". Only exact, proof-identified
    // output, or known empty stdout with actual stderr, can even be submitted to the separate diagnostic authority.
    if (!diagnosticReason(data.failureReason) || (!paths && data.stdout !== "") ||
        (data.stdout === "" && data.stderr === "")) return
    return Object.freeze({ intent: snapshot.intent, changes, stdout: data.stdout, stderr: data.stderr, outcome: "failed",
      complete: data.complete, failureReason: data.failureReason })
  }
  if (data.outcome !== "succeeded" || !data.complete || data.failureReason !== undefined || data.stderr !== "" || !paths) return
  return Object.freeze({ intent: snapshot.intent, changes, stdout: data.stdout, stderr: data.stderr, outcome: "succeeded", complete: true })
}

const base = (intent: Intent): ReadObservation => ({
  protocol: intent.protocol, binding: intent.binding, step: intent.step, attemptID: intent.attemptID,
  callID: intent.callID, authorityRef: intent.authorityRef, inputDigest: intent.inputDigest,
  provenance: intent.provenance, before: intent.before, outcome: "refused", timeout: false, truncated: false,
})
const stopped = (intent: Intent, fields?: Partial<ReadObservation>): ReadExecution =>
  ({ observation: { ...base(intent), failureReason: "authority-unavailable", ...fields } })
const disabledRead = (value: Intent) => Effect.sync(() => {
  const input = snapshotIntent(value)
  if (!input) throw new InvalidReadIntent()
  return stopped(input.intent)
})
export const disabled: Port = { status: disabledRead, diff: disabledRead }

const captureProof = (capture: Capture | undefined, fingerprint: Fingerprint) => {
  if (!capture || !validFingerprint(capture.fingerprint) || !sameFingerprint(capture.fingerprint, fingerprint) ||
      !usable(capture.status)) return
  const observed = statusPaths(capture.status.stdout)
  if (observed === undefined || !samePaths(observed, fingerprint.changedPaths)) return
  return snapshotChanges(capture.changes, fingerprint)
}

// Apply the existing native producer inspection as well as the live leased policy. Recognized-shape detection
// alone is not confinement or permission, especially for encoded/binary data. An uncertain live inspection refuses.
const inspected = (input: RetainInput, inspect: Lease["inspectOutput"]) => Effect.gen(function* () {
  const safe = yield* ToolSafetyInspection.inspect({ stdout: input.stdout, stderr: input.stderr }).pipe(
    Effect.as(true), Effect.catch(() => Effect.succeed(false)),
  )
  return safe && (yield* inspect(input)) === true
})
const diagnosticAuthorized = (input: RetainInput, authorize?: Lease["authorizeDiagnostic"]) =>
  input.outcome === "succeeded" ? Effect.succeed(true)
    : authorize ? authorize(input).pipe(Effect.map((allowed) => allowed === true)) : Effect.succeed(false)

export const make = (authority: Authority): Port => {
  const execute = (step: VerificationContinuation.ReadStep, value: Intent, stillCurrent: Effect.Effect<boolean>) =>
    Effect.gen(function* () {
      const input = snapshotIntent(value)
      // Impossible/malformed typed inputs have no safe identity from which to construct a receipt.
      if (!input) return yield* Effect.die(new InvalidReadIntent())
      const intent = input.intent
      if (!input.valid || intent.step !== step) return stopped(intent, { failureReason: "unsupported-evidence" })
      let used = false
      let dispatched = false
      let repeated = false
      let produced: ReadExecution | undefined
      const result = yield* authority.withLease(intent, (lease) => Effect.gen(function* () {
        if (used) { repeated = true; return stopped(intent, { outcome: "ambiguous", failureReason: "lease-ambiguous" }) }
        used = true
        if (!equalFields(lease.binding, intent.binding) || lease.authorityRef !== intent.authorityRef) return stopped(intent)
        const pre = yield* lease.capture()
        const changes = captureProof(pre, intent.before)
        if (!changes || !(yield* stillCurrent)) return stopped(intent, { failureReason: "stale-boundary" })
        dispatched = true
        const run = yield* lease.run(command(intent)).pipe(Effect.exit)
        // Always fail closed and preserve typed process outcomes. Interruptions are not successful receipts.
        const post = yield* lease.capture()
        const after = post?.fingerprint
        const afterChanges = captureProof(post, intent.before)
        const stable = afterChanges !== undefined && sameChanges(changes, afterChanges)
        if (Exit.isFailure(run)) {
          if (Cause.hasInterrupts(run.cause))
            return stopped(intent, { after, outcome: "interrupted", failureReason: "process-interrupted" })
          const error = Cause.findErrorOption(run.cause)
          const timed = error._tag === "Some" && error.value.cause instanceof AppProcess.TimedOut ? error.value.cause : undefined
          // AppProcessError does not guarantee two original output buffers. No invented empty-channel hash/bytes.
          return stopped(intent, { after, outcome: stable && error._tag === "Some" ? "failed" : "ambiguous",
            failureReason: timed ? "process-timeout" : stable && error._tag === "Some" ? "process-failed" : "lease-ambiguous",
            timeout: timed !== undefined,
            truncated: timed ? Boolean(timed.truncation.stdoutTruncated || timed.truncation.stderrTruncated || timed.truncation.outputTruncated) : false })
        }
        const output = run.value
        const capturedCompletely = complete(output)
        const truncated = !capturedCompletely
        const exit = Number.isSafeInteger(output.exitCode) ? output.exitCode : undefined
        if (!stable) return stopped(intent, { after, exit, truncated, outcome: "ambiguous", failureReason: "stale-boundary" })
        if (!(yield* stillCurrent)) return stopped(intent, { after, exit, truncated, outcome: "ambiguous", failureReason: "stale-boundary" })
        // The raw buffers from a failed/truncated result may still contain useful bounded diagnostic data. Separate
        // channels and real captured bytes are mandatory; opaque combined/malformed output is never reconstructed.
        if (!separate(output) || output.stdout.length > maxOutputBytes || output.stderr.length > maxErrorBytes)
          return stopped(intent, { after, exit, truncated, outcome: "failed", failureReason: "output-withheld" })
        const candidates = admittedOutputPaths(step, output.stdout, changes)
        const succeeded = usable(output) && candidates !== undefined
        const failureReason: VerificationContinuation.ReadFailureReason = !capturedCompletely ? "output-incomplete"
          : exit !== 0 || output.stderr.length !== 0 ? "process-failed" : "unsupported-evidence"
        const stdout = text(output.stdout)
        const stderr = text(output.stderr)
        if (stdout === undefined || stderr === undefined || exit === undefined || (step === "diff" && binaryPatch(stdout)))
          return stopped(intent, { after, exit, truncated, outcome: "failed", failureReason: "output-withheld" })
        // A nominal success with no exact proof is unsupported; even a failing/truncated process never gets to
        // retain foreign or opaque stdout. Known empty stdout + bounded stderr may be an authorized diagnostic.
        if (!succeeded && ((capturedCompletely && exit === 0 && !candidates) ||
            (!candidates && stdout !== "") || !diagnosticReason(failureReason)))
          return stopped(intent, { after, exit, truncated, outcome: "failed", failureReason: "unsupported-evidence" })
        const evidenceInput = retentionInput({
          intent, changes, stdout, stderr, complete: capturedCompletely, outcome: succeeded ? "succeeded" : "failed",
          ...(succeeded ? {} : { failureReason }),
        })
        if (!evidenceInput || (!succeeded && !lease.authorizeDiagnostic) ||
            !(yield* inspected(evidenceInput, lease.inspectOutput)) ||
            !(yield* diagnosticAuthorized(evidenceInput, lease.authorizeDiagnostic)))
          return stopped(intent, { after, exit, truncated, outcome: succeeded ? "refused" : "failed", failureReason: "output-withheld" })
        if (!(yield* stillCurrent))
          return stopped(intent, { after, exit, truncated, outcome: "ambiguous", failureReason: "stale-boundary" })
        const retained = yield* lease.retainVerified(evidenceInput)
        if (!retained || !retainedRef(retained.ref) || retained.stdout !== stdout || retained.stderr !== stderr)
          return stopped(intent, { after, exit, truncated, outcome: "ambiguous", failureReason: "retention-unavailable" })
        if (!(yield* stillCurrent))
          return stopped(intent, { after, exit, truncated, outcome: "ambiguous", failureReason: "stale-boundary" })
        const evidence = {
          ref: retained.ref, channel: "separate" as const,
          // Hash the unchanged, round-tripped UTF-8 snapshots that were inspected and reacquired, not mutable buffers after awaits.
          stdoutSha256: digest(Buffer.from(stdout, "utf8")), stderrSha256: digest(Buffer.from(stderr, "utf8")),
          stdoutBytes: Buffer.byteLength(stdout, "utf8"), stderrBytes: Buffer.byteLength(stderr, "utf8"),
          complete: capturedCompletely, verified: true, available: true,
        }
        // Qualified diagnostic bytes accompany their receipt transiently so the internal journal owner can independently
        // verify exact hashes/counts. They are not candidate evidence and must never be projected to a provider or raw journal.
        // All withheld/unsupported/unknown outcomes exited above without evidence or channels.
        if (!succeeded) return { ...stopped(intent, { after, exit, truncated, outcome: "failed", failureReason, evidence }),
          stdout, stderr } satisfies ReadExecution
        // Only successful, complete proof is handed to the journal owner. No receiptRef is fabricated here.
        return { observation: {
          ...base(intent), after, exit, outcome: "succeeded", evidence, observedChangedPaths: candidates,
          ...(step === "diff" ? { candidateTree: intent.before.candidateTree, fullDiffSha256: evidence.stdoutSha256 } : {}),
        }, stdout, stderr } satisfies ReadExecution
      }).pipe(Effect.tap((value) => Effect.sync(() => { produced = value }))))
      return used && !repeated && result === produced && produced ? produced
        : stopped(intent, { outcome: dispatched ? "ambiguous" : "refused", failureReason: dispatched ? "lease-ambiguous" : "authority-unavailable" })
    })
  return { status: (intent, current) => execute("status", intent, current), diff: (intent, current) => execute("diff", intent, current) }
}

/** Existing managed output retention, with an explicit durable authority-owned binder.
 * The binder owns the path-to-opaque-ref mapping, policy and lifetime; it may refuse.
 * It must commit atomically before returning a ref; undefined affirmatively means no commit. Unbound artifacts are removed;
 * an ambiguous ownership commit retains the artifact for recovery, never offering it as verified evidence.
 * The same live inspector and separate diagnostic authority are mandatory here too; no direct retention bypass.
 * Input is bounded and validated
 * UTF-8 at dispatch; base64 in managed JSON preserves every original byte.
 */
export const retainWithOutputStore = (
  store: Pick<ToolOutputStore.Interface, "retain" | "load" | "remove">,
  inspectOutput: Lease["inspectOutput"],
  bind: (intent: Intent, artifact: ToolOutputStore.RetainedArtifact) => Effect.Effect<string | undefined>,
  authorizeDiagnostic?: Lease["authorizeDiagnostic"],
): Lease["retainVerified"] => (value) => Effect.uninterruptibleMask((restore) => Effect.gen(function* () {
  const input = retentionInput(value)
  if (!input || (input.outcome === "failed" && !authorizeDiagnostic) ||
      !(yield* restore(inspected(input, inspectOutput))) || !(yield* restore(diagnosticAuthorized(input, authorizeDiagnostic)))) return undefined
  const storage: ToolOutputStore.Retention = {}
  let bindingMayHaveCommitted = false
  const payload = JSON.stringify({ protocol: input.intent.protocol, attemptID: input.intent.attemptID,
    callID: input.intent.callID, inputDigest: input.intent.inputDigest, outcome: input.outcome, complete: input.complete,
    failureReason: input.failureReason, changesSha256: digest(Buffer.from(JSON.stringify(input.changes), "utf8")),
    stdoutBase64: Buffer.from(input.stdout, "utf8").toString("base64"), stderrBase64: Buffer.from(input.stderr, "utf8").toString("base64") })
  return yield* Effect.gen(function* () {
    const artifact = yield* restore(store.retain(payload, storage))
    const loaded = yield* restore(store.load(artifact))
    if (loaded !== payload) return undefined
    bindingMayHaveCommitted = true
    const ref = yield* bind(input.intent, artifact)
    if (!ref) { bindingMayHaveCommitted = false; return undefined }
    // A malformed ref or defective binder may have committed. Keep the artifact for recovery, never expose success.
    if (!retainedRef(ref)) return undefined
    return { ref, stdout: input.stdout, stderr: input.stderr }
  }).pipe(
    Effect.catch(() => Effect.succeed(undefined)),
    Effect.ensuring(Effect.suspend(() => !bindingMayHaveCommitted && storage.artifact ? store.remove(storage.artifact).pipe(Effect.ignore) : Effect.void)),
  )
}))
