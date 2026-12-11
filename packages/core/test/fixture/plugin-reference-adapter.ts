// A fourth, independently implemented scripted adapter. No provider, process, network or credential access.
import { randomUUID } from "node:crypto"
import { InvalidProviderOutputReason, LLMError, LLMEvent } from "@orchestra/llm"
import { ModelV2 } from "@orchestra/core/model"
import { ProviderV2 } from "@orchestra/core/provider"
import { ExecutionHost, HostedDelivery } from "@orchestra/core/session/runner"
import { Effect, Stream } from "effect"

export const id = "fixture-reference-four"
export const stateKey = "fixtureReferenceFour"
export const providerID = ProviderV2.ID.make("fixture-reference-provider")
export const model = ModelV2.Ref.make({ providerID, id: ModelV2.ID.make("fixture-exact-model") })

export type Request = {
  readonly conversation: string
  readonly attempt: string
  readonly inputIDs: readonly string[]
  readonly context?: string
}
export type Receipt = Request & { readonly answer: string }

function fault(message: string) {
  return new LLMError({ module: "ReferenceFixture", method: "stream",
    reason: new InvalidProviderOutputReason({ message, route: id }) })
}

function read(value: unknown, conversation: string): Record<string, unknown> {
  if (value === undefined) return {}
  if (!value || typeof value !== "object" || Array.isArray(value)) throw fault("Invalid reference metadata")
  const state = value as Record<string, unknown>
  if (state.conversation !== conversation || state.pending !== undefined) throw fault("Reference delivery outcome unresolved")
  return state
}

function sameModel(ref: ModelV2.Ref | undefined) {
  return ref?.providerID === model.providerID && ref.id === model.id && ref.variant === undefined
}

export function make(exchange: (request: Request) => Effect.Effect<Receipt, LLMError>): ExecutionHost.Interface {
  const required = ["stream", "cancel", "session-identity", "context-delivery", "resume", "model-selection"] as const
  return {
    id, stateKey, providerID,
    capabilities: { documented: required, qualified: required },
    account: { observe: Effect.succeed({ installation: "installed", authentication: "not-applicable" }), login: "unsupported" },
    describeModel: ({ ref }) => Effect.succeed(sameModel(ref)
      ? { status: "ready" } : { status: "unsupported", reason: "host-model-unsupported" }),
    stream: (turn) => Stream.unwrap(Effect.gen(function* () {
      if (!sameModel(turn.model) || !turn.historyEntries)
        return yield* Effect.fail(fault("Reference selection or durable history unavailable"))
      const conversation = "reference:" + turn.session.id
      const stored = yield* turn.state.get
      const prepared = yield* Effect.try({
        try: () => {
          const state = read(stored, conversation)
          const delivery = HostedDelivery.prepare(turn, state, "Reference fixture")
          const request: Request = {
            conversation, attempt: randomUUID(), inputIDs: delivery.pending.map((item) => item.id),
            context: delivery.takeContext(),
          }
          return { state, delivery, request }
        },
        catch: () => fault("Reference delivery cannot be prepared"),
      })
      const { state, delivery, request } = prepared
      yield* turn.state.update((current) => {
        if (JSON.stringify(read(current, conversation)) !== JSON.stringify(state)) throw fault("Reference metadata changed")
        return { ...state, conversation, pending: request.attempt }
      })
      const receipt = yield* exchange(request)
      if (receipt.conversation !== request.conversation || receipt.attempt !== request.attempt ||
          JSON.stringify(receipt.inputIDs) !== JSON.stringify(request.inputIDs) ||
          receipt.context !== request.context || typeof receipt.answer !== "string" || !receipt.answer.trim())
        return yield* Effect.fail(fault("Reference receipt does not match the pending attempt"))
      yield* turn.state.update((value) => {
        const current = value as Record<string, unknown>
        if (current?.conversation !== conversation || current.pending !== request.attempt)
          throw fault("Reference receipt lost its owner")
        const next: Record<string, unknown> = { ...delivery.acknowledgeTurn(current), conversation }
        delete next.pending
        return next
      })
      return Stream.make(
        LLMEvent.stepStart({ index: 0 }),
        LLMEvent.textStart({ id: "reference-answer" }),
        LLMEvent.textDelta({ id: "reference-answer", text: receipt.answer }),
        LLMEvent.textEnd({ id: "reference-answer" }),
        LLMEvent.stepFinish({ index: 0, reason: "stop" }),
      )
    })),
  }
}
