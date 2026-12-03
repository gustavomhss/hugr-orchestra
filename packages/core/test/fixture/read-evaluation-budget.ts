import { ReadEvaluationConfig } from "./read-evaluation-config"

export type Meter = { inputTokens?: number; outputTokens?: number; cachedInputTokens?: number; cost?: number }
export type Charge = {
  attempt: string
  reserved: number
  charged: number
  accounting: "provider-cost" | "priced-provider-tokens" | "reserved-upper-bound"
  usage?: Meter
}
export type Ledger = { model: string; limit: number; charged: number; entries: Charge[] }

export function upperBound(bytes: number, profile: ReadEvaluationConfig.Profile) {
  // A byte-level token ceiling plus fixed framing allowance is intentionally far above ordinary text token counts.
  return ((bytes + ReadEvaluationConfig.settings.framingTokenAllowance) * profile.inputPerMillion +
    profile.generation.maxTokens * profile.outputPerMillion) / 1_000_000
}

export function budget(
  profile: ReadEvaluationConfig.Profile,
  initial: Ledger,
  save: (ledger: Ledger) => Promise<void>,
) {
  if (initial.model !== profile.id || !Number.isFinite(initial.limit) ||
    initial.limit <= 0 || initial.limit > ReadEvaluationConfig.settings.shardUSD + 1e-9 ||
    !Number.isFinite(initial.charged) || initial.charged < 0 || !Array.isArray(initial.entries))
    throw new Error("Invalid evaluation budget ledger")
  const ledger = structuredClone(initial)
  return {
    ledger,
    async reserve(attempt: string, bytes: number) {
      if (bytes > ReadEvaluationConfig.settings.maxInputBytes) throw new Error("input-byte-cap")
      if (ledger.entries.some((item) => item.attempt === attempt)) throw new Error("duplicate-budget-attempt")
      const reserved = upperBound(bytes, profile)
      if (ledger.charged + reserved > ledger.limit + 1e-9) throw new Error("budget-exhausted")
      const charge: Charge = { attempt, reserved, charged: reserved, accounting: "reserved-upper-bound" }
      ledger.entries.push(charge)
      ledger.charged += reserved
      // Persist before touching the network; interruption keeps this complete reservation charged.
      await save(ledger)
      return charge
    },
    async settle(charge: Charge, usage?: Meter) {
      let actual: number | undefined
      let accounting: Charge["accounting"] = "reserved-upper-bound"
      if (usage?.cost !== undefined && Number.isFinite(usage.cost) && usage.cost >= 0) {
        actual = usage.cost
        accounting = "provider-cost"
      } else if (usage?.inputTokens !== undefined && usage.outputTokens !== undefined &&
        Number.isFinite(usage.inputTokens) && Number.isFinite(usage.outputTokens) &&
        usage.inputTokens >= 0 && usage.outputTokens >= 0) {
        actual = (usage.inputTokens * profile.inputPerMillion + usage.outputTokens * profile.outputPerMillion) / 1_000_000
        accounting = "priced-provider-tokens"
      }
      if (actual === undefined) return
      ledger.charged += actual - charge.charged
      charge.charged = actual
      charge.accounting = accounting
      charge.usage = usage
      await save(ledger)
      if (actual > charge.reserved + 1e-9) throw new Error("provider-exceeded-conservative-reservation")
    },
  }
}

export * as ReadEvaluationBudget from "./read-evaluation-budget"
