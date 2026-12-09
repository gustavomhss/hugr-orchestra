export * as ClaudeCodeDelivery from "./delivery"

import { HostedDelivery, type ExecutionHost } from "@orchestra/core/session/runner"

/** Preserve the existing adapter entrypoint and diagnostic; the cursor belongs to Orchestra's durable history. */
export function select(turn: Pick<ExecutionHost.Turn, "history" | "historyEntries">, stored: unknown) {
  return HostedDelivery.select(turn, stored, "Claude Code")
}
