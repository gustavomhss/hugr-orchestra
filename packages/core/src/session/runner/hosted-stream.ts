import { InvalidProviderOutputReason, LLMError, type LLMEvent } from "@orchestra/llm"
import { Stream } from "effect"

/** Validate the host's stream, not the separate durable events emitted by runner-owned tool ports. */
export function validateHostedStream(hostID: string, source: Stream.Stream<LLMEvent, LLMError>, nativeTools: boolean) {
  return Stream.suspend(() => {
    let started: number | undefined
    let settlement: Extract<LLMEvent, { type: "step-finish" }> | undefined
    let finish: Extract<LLMEvent, { type: "finish" }> | undefined
    let failed = false
    const invalid = (message: string) => Stream.fail(new LLMError({
      module: "ExecutionHost",
      method: "stream",
      reason: new InvalidProviderOutputReason({ message, route: hostID }),
    }))

    return source.pipe(
      Stream.flatMap((event): Stream.Stream<LLMEvent, LLMError> => {
        // Preserve explicit provider errors, including failures before the first step. As in the runner,
        // later frames cannot turn a failed stream into a successful one.
        if (failed) return Stream.empty
        if (event.type === "provider-error") {
          failed = true
          return Stream.make(event)
        }
        if (event.type === "step-start") {
          if (started !== undefined) return invalid("Hosted stream emitted a duplicate step start")
          if (!Number.isSafeInteger(event.index) || event.index < 0) return invalid("Hosted stream emitted an invalid step index")
          started = event.index
          return Stream.make(event)
        }
        if (started === undefined) return invalid("Hosted stream emitted an event before its step start")
        // The host stream is not the runner-owned execute port. Only a host with qualified,
        // negotiated native tools may report native tool observations. Reject before publication;
        // a rejected observation does not prove that an external effect was prevented.
        if (!nativeTools && (event.type === "tool-input-start" || event.type === "tool-input-delta" ||
            event.type === "tool-input-end" || event.type === "tool-call" || event.type === "tool-result" ||
            event.type === "tool-error")) return invalid("Hosted stream emitted an unqualified native tool event")
        if (event.type === "step-finish") {
          if (settlement) return invalid("Hosted stream emitted a duplicate step finish")
          if (event.index !== started) return invalid("Hosted stream ended a different step")
          // Commit successful terminal evidence only after a clean source end. A later invalid
          // frame or transport failure must not publish a successful step alongside its failure.
          settlement = event
          return Stream.empty
        }
        if (event.type === "finish") {
          if (!settlement || finish || event.reason !== settlement.reason)
            return invalid("Hosted stream emitted an inconsistent final finish")
          finish = event
          return Stream.empty
        }
        if (settlement) return invalid("Hosted stream emitted content after its step finish")
        return Stream.make(event)
      }),
      Stream.concat(Stream.suspend(() => {
        if (failed) return Stream.empty
        if (!settlement) return invalid("Hosted stream ended without a terminal finish event")
        return finish ? Stream.make(settlement, finish) : Stream.make(settlement)
      })),
    )
  })
}
