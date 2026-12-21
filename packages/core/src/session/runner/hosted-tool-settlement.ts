export * as HostedToolSettlement from "./hosted-tool-settlement"

import { Effect } from "effect"
import type { ToolSafety } from "../../tool-safety"
import type { ExecutionHost } from "./execution-host"

/** A native call's observed decision; only an authorized built-in may carry a post-execution obligation. */
export type Decision =
  | { readonly allow: true; readonly tool?: string; readonly input?: Record<string, unknown>; readonly after?: ExecutionHost.Authorization["after"] }
  | { readonly allow: false; readonly reason: string }

/**
 * One adapter turn owns its map. The adapter must supply stable, protocol-qualified call identities and decide
 * whether repeated notifications represent the same call. This helper never invents identity or grants permission.
 */
export function decide(
  decisions: Map<string, Promise<Decision>>,
  id: string,
  signal: AbortSignal,
  unchecked: string,
  check: () => Decision | Promise<Decision>,
): Promise<Decision> {
  const known = decisions.get(id)
  // A cancelled check is not a durable refusal. A still-live observer may check again.
  if (known) return known.then((decision) =>
    decisions.get(id) === known || signal.aborted ? decision : decide(decisions, id, signal, unchecked, check),
  )
  const made = Promise.resolve().then(check).catch((): Decision => {
    if (signal.aborted && decisions.get(id) === made) decisions.delete(id)
    return { allow: false, reason: unchecked }
  })
  decisions.set(id, made)
  return made
}

/** One post-execution callback per authorized, matching native call; no inferred receipt or second executor. */
export function afterOnce(decisions: ReadonlyMap<string, Promise<Decision>>) {
  const completed = new Set<string>()
  return async (id: string, tool: string, outcome: ToolSafety.HostedOutcome, signal: AbortSignal): Promise<ReadonlyArray<string> | undefined> => {
    const decision = await decisions.get(id)
    if (!decision?.allow || decision.tool !== tool || signal.aborted || completed.has(id)) return undefined
    const after = decision.after
    if (!after) return undefined
    // Claim before invocation. An interrupted callback may have already persisted its effects.
    completed.add(id)
    return Effect.runPromise(
      Effect.suspend(() => after(outcome)).pipe(Effect.catch((denied) => Effect.succeed([denied.message]))),
      { signal },
    ).catch(() => undefined)
  }
}
