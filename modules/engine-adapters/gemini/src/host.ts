export * as GeminiHost from "./host"

import { ExecutionHost } from "@orchestra/core/session/runner"
import type { ProviderV2 } from "@orchestra/core/provider"
import { Effect, Stream } from "effect"

export const ID = "gemini"
export const STATE_KEY = "gemini"

/**
 * Private composition counterpart to the GLM qualification host. The global account port
 * is caller-owned and the provider mapping is explicit. This is deliberately not an eligible
 * execution host: fixture text delivery does not qualify native permissions or entitlement.
 */
export function make(account: ExecutionHost.AccountPort, providerID: ProviderV2.ID): ExecutionHost.Interface {
  return {
    id: ID,
    stateKey: STATE_KEY,
    providerID,
    account,
    capabilities: { documented: [], qualified: [] },
    describeModel: () => Effect.succeed({ status: "unavailable", reason: "host-unavailable" }),
    stream: () => Stream.die(new Error("Gemini execution has not been qualified")),
  }
}
