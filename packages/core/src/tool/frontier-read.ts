export * as FrontierRead from "./frontier-read"

import { createHash } from "node:crypto"
import path from "node:path"
import { types } from "node:util"
import { Context, Effect } from "effect"
import type { ToolResultValue } from "@orchestra/llm"
import type { LocationMutation } from "../location-mutation"
import type { FrontierContract } from "../session/frontier-contract"
import type { ReadEvidence } from "./read-evidence"
import type { ToolRegistry } from "./registry"

/** Private, invocation-bound provenance. No model/tool name can issue this. */
const builtins = new WeakSet<object>()
const registrations = new WeakSet<object>()
const direct = new WeakMap<ReadEvidence.Candidate, { readonly canonical: string; readonly resource: string }>()
export function nativeRead<T extends object>(tool: T): T { builtins.add(tool); return tool }
export function registration(tool: object, identity: object) { if (builtins.has(tool)) registrations.add(identity) }
export const canonical = (identity: unknown): identity is object =>
  typeof identity === "object" && identity !== null && registrations.has(identity)

export const Current = Context.Reference<FrontierContract.ReadCapture | undefined>("orchestra/FrontierRead/Capture", {
  defaultValue: () => undefined,
})

export const MAX_RESULT_BYTES = 256 * 1024
const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex")
const validUTF8 = (value: string) => Buffer.from(value, "utf8").toString("utf8") === value

/** Exact normalized single text result, not an arbitrary JSON/text coercion. */
export function textResult(result: unknown): Extract<ToolResultValue, { type: "text" }> | undefined {
  if (!result || typeof result !== "object" || types.isProxy(result) ||
    (Object.getPrototypeOf(result) !== Object.prototype && Object.getPrototypeOf(result) !== null)) return
  const fields = Object.getOwnPropertyDescriptors(result)
  if (Reflect.ownKeys(fields).length !== 2 || fields.type?.value !== "text" || !fields.type.enumerable ||
    !fields.value || !("value" in fields.value) || !fields.value.enumerable ||
    typeof fields.value.value !== "string" || fields.value.value.length > MAX_RESULT_BYTES ||
    !validUTF8(fields.value.value)) return
  return { type: "text", value: fields.value.value }
}

export function resultDigest(result: unknown) {
  const text = textResult(result)
  if (!text) return
  const normalized = JSON.stringify(text)
  const bytes = Buffer.byteLength(normalized, "utf8")
  return bytes <= MAX_RESULT_BYTES ? { sha256: sha256(normalized), bytes } : undefined
}

/** Stage only the real builtin's directly resolved, local regular-file
 * target. No path resolution/read is performed here, and symlink aliases
 * are conservatively excluded by exact lexical/physical agreement. */
export const stage = Effect.fnUntraced(function* (candidate: ReadEvidence.Candidate,
  target: LocationMutation.Target, directory: string, requestedPath: string) {
  if (!(yield* Current) || target.externalDirectory || target.identity?.type !== "File" ||
    path.resolve(directory, requestedPath) !== target.canonical) return
  const relative = path.relative(directory, target.canonical)
  if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative) ||
    relative.replaceAll("\\", "/") !== target.resource || candidate.acquisition.source.kind !== "file" ||
    candidate.acquisition.source.canonical !== target.canonical || candidate.acquisition.source.resource !== target.resource) return
  direct.set(candidate, Object.freeze({ canonical: target.canonical, resource: target.resource }))
})

type Receipt = NonNullable<ReturnType<typeof ReadEvidence.receipt>>
const whole = (ranges: readonly { readonly start: number; readonly end: number }[], length: number) =>
  length === 0 ? ranges.length === 0 : ranges.length === 1 && ranges[0]?.start === 0 && ranges[0]?.end === length

/** Host registry calls this only after the actual canonical safety/bounds/Lean
 * result and read receipt exist. The sink receives metadata only. Observation
 * can never alter/fail the normal settlement. Runtime publication and current
 * wire/owner/access must be proved separately by the tracker. */
export function offer(capture: FrontierContract.ReadCapture, input: ToolRegistry.ExecuteInput,
  identity: object, observation: ReadEvidence.Observation, receipt: Receipt, settlement: ToolRegistry.Settlement): void {
  try {
    if (!canonical(identity) || observation.closed || input.call.name !== "read" ||
      observation.sessionID !== input.sessionID || observation.callID !== input.call.id) return
    const candidate = observation.candidate
    const target = candidate && direct.get(candidate)
    if (!candidate || !target) return
    const acquisition = candidate.acquisition
    if (acquisition.source.kind !== "file" || acquisition.revision.kind !== "sha256" ||
      !/^[a-f0-9]{64}$/.test(acquisition.revision.digest) || receipt.source.canonical !== target.canonical ||
      receipt.source.resource !== target.resource || receipt.revision.kind !== "sha256" ||
      receipt.revision.digest !== acquisition.revision.digest) return
    const result = textResult(settlement.result)
    const digest = result && resultDigest(result)
    if (!result || !digest) return
    const content = acquisition.content
    const rawBytes = content.length <= MAX_RESULT_BYTES ? Buffer.byteLength(content, "utf8") : MAX_RESULT_BYTES + 1
    const complete = acquisition.representation === "utf8" && acquisition.requested.offset === 1 &&
      acquisition.requested.limit === undefined && acquisition.requested.select === undefined &&
      acquisition.acquired.complete && acquisition.acquired.unit === "bytes" && whole(acquisition.acquired.ranges, rawBytes) &&
      !acquisition.more && !candidate.encoded && candidate.view.start === 0 && candidate.view.end === content.length &&
      rawBytes <= MAX_RESULT_BYTES && validUTF8(content) && sha256(content) === acquisition.revision.digest &&
      Number.isSafeInteger(candidate.bodyStart) && candidate.bodyStart >= 0 &&
      candidate.projectedText.slice(candidate.bodyStart) === content &&
      receipt.delivered.verified && receipt.delivered.complete && receipt.delivered.unit === "bytes" &&
      whole(receipt.delivered.ranges, rawBytes) && !settlement.outputPaths?.length && result.value === candidate.projectedText
    // Partial delivered ranges are a typed projection of this acquisition,
    // never an original. A reference requires an actual typed issued next/ref
    // and the unchanged native rendered presentation, not matching text.
    const kind: FrontierContract.ReadProof["kind"] = complete ? "original" :
      receipt.delivered.verified && receipt.delivered.ranges.length > 0 ? "projection" :
      receipt.delivered.verified && result.value === candidate.projectedText &&
        (receipt.next?.ref === candidate.next && candidate.next !== undefined ||
          receipt.replay?.ref === candidate.replay && candidate.replay !== undefined) ? "reference" : "unknown"
    capture(Object.freeze({ sessionID: input.sessionID, agentID: input.agent, assistantMessageID: input.assistantMessageID,
      callID: input.call.id, registration: identity, resource: target.resource, canonical: target.canonical,
      revision: acquisition.revision.digest, resultSHA256: digest.sha256, resultBytes: digest.bytes, kind }))
  } catch { /* Frontier never changes native read settlement, including sink defects. */ }
}
