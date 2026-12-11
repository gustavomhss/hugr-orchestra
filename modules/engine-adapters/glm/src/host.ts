export * as ZCodeHost from "./host"

import { ExecutionHost } from "@orchestra/core/session/runner"
import type { ProviderV2 } from "@orchestra/core/provider"
import { Effect, Stream } from "effect"

export const ID = "glm"
export const STATE_KEY = "zcode"

/**
 * Composition seam for qualification only. The global account service is supplied by the caller,
 * so separate Location registries never create their own login processes or credential state.
 * No catalog identity is guessed: the caller must supply the explicit provider mapping.
 * Deliberately unqualified for execution until model, session, delivery and tool evidence exists.
 */
export function make(account: ExecutionHost.AccountPort, providerID: ProviderV2.ID): ExecutionHost.Interface {
  return {
    id: ID,
    stateKey: STATE_KEY,
    providerID,
    account,
    capabilities: { documented: [], qualified: [] },
    describeModel: () => Effect.succeed({ status: "unavailable", reason: "host-unavailable" }),
    stream: () => Stream.die(new Error("GLM execution has not been qualified")),
  }
}
