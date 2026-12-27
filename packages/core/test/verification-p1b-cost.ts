// Offline instrumentation, not serialized provider wire or observed billing.
import { createHash } from "node:crypto"
import type { LLMEvent, LLMRequest } from "@orchestra/llm"
import { VerificationReadPort } from "../src/session/runner/verification-read-port"
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex")
export const evidenceChannels = ["test:combined", "status:stdout", "status:stderr", "diff:stdout", "diff:stderr"] as const
export function verdict(observed: ReadonlyMap<string, Buffer>, exitZero: boolean, admittedPaths: readonly string[]) {
  const originals = evidenceChannels.map((channel) => {
    const bytes = observed.get(channel)
    if (!bytes) throw new Error("Missing actual evidence channel " + channel)
    return bytes
  })
  const [combined, status, statusError, diff, diffError] = originals
  const testsRun = Number(/\bran\s+(\d+)\s+tests?\b/i.exec(combined!.toString("utf8"))?.[1] ?? 0)
  const statusPaths = VerificationReadPort.statusPaths(status!) ?? []
  const diffPaths = VerificationReadPort.diffPaths(diff!) ?? []
  const matches = (paths: readonly string[]) => JSON.stringify(paths) === JSON.stringify(admittedPaths)
  return {
    manualReviewEligible: exitZero && testsRun > 0 && statusError!.length === 0 && diffError!.length === 0 &&
      admittedPaths.length > 0 && matches(statusPaths) && matches(diffPaths),
    testExitZero: exitZero, testsRun, statusPaths, diffPaths,
    // Bytes are compared per original channel, not merely concatenated (which can hide boundary swaps).
    evidence: Object.fromEntries(evidenceChannels.map((channel, index) => [channel, { sha256: digest(originals[index]!), bytes: originals[index]!.length }])),
  }
}
export const selectedInputBytes = (request: LLMRequest) => Buffer.byteLength(JSON.stringify({ system: request.system, messages: request.messages,
  tools: request.tools, generation: request.generation, toolChoice: request.toolChoice }), "utf8")
export class CostLedger {
  readonly calls: { readonly category: string; readonly selectedInputBytes: number; readonly scriptedProviderEventBytes: number; readonly newToolResultBytesDelivered: number }[] = []
  add(request: LLMRequest, category: string, events: readonly LLMEvent[], delivered: number) {
    this.calls.push({ category, selectedInputBytes: selectedInputBytes(request),
      scriptedProviderEventBytes: Buffer.byteLength(JSON.stringify(events), "utf8"), newToolResultBytesDelivered: delivered })
    return events
  }
  summary() {
    return { requests: this.calls.length, selectedInputBytes: this.calls.reduce((n, call) => n + call.selectedInputBytes, 0),
      scriptedProviderEventBytes: this.calls.reduce((n, call) => n + call.scriptedProviderEventBytes, 0),
      newToolResultBytesDelivered: this.calls.reduce((n, call) => n + call.newToolResultBytesDelivered, 0), calls: this.calls,
      exclusions: ["provider-specific serialization/HTTP framing", "model and provider options", "tokenizer/billing/cache", "filesystem/host compute"] }
  }
}
