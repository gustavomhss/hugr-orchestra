// Explicit, scoped manual D2-reader installation. No default Location dependency,
// no continuation wake, no ref-from-prompt and no write or decision authority.
import { Effect, Schema } from "effect"
import { ToolFailure } from "@orchestra/llm"
import { PermissionV2 } from "../../permission"
import { Tool } from "../../tool/tool"
import { ToolRegistry } from "../../tool/registry"
import { Tools } from "../../tool/tools"
import { ToolOutputStore } from "../../tool-output-store"
import * as VerificationD1 from "../../tool/verification-d1"
import * as C from "./verification-p1b-contract"
import type { VerificationHost as P1 } from "./verification-host"

export const name = "verification_evidence"
const Input = Schema.Struct({
  step: Schema.Literals(["test", "status", "diff"]),
  stream: Schema.Literals(["combined", "stdout", "stderr"]),
  offset: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  limit: Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(C.maxPageBytes)),
})
const Output = Schema.Struct({
  step: Input.fields.step, stream: Input.fields.stream, receiptRef: Schema.String, evidenceRef: Schema.String,
  offset: Schema.Number, bytes: Schema.Number, totalBytes: Schema.Number, sha256: Schema.String,
  base64: Schema.String, nextOffset: Schema.optional(Schema.Number), complete: Schema.Boolean,
})
export type DecisionAdmission = {
  readonly scope: C.OwnerScope
  /** Distinct, actually approved manual decision attempt, NOT a reused D1 attempt. */
  readonly decisionAttemptID: string
}
type Dependencies = {
  readonly admission: DecisionAdmission
  readonly reader: C.EvidenceReader
  readonly privateStore: Pick<C.PrivateStore, "current" | "lookupCommittedEvidence">
  /** Host owner authenticator must check the active same-original-input decision attempt, seat, policy,
   * scope, real registration, and exact current invocation if present. Never a model-provided callback. */
  readonly authorized: (admission: DecisionAdmission, registration: object, invocation?: Tool.Context) => Effect.Effect<boolean>
}
export const install = Effect.fnUntraced(function* (deps: Dependencies) {
  const registry = yield* ToolRegistry.Service
  const tools = yield* Tools.Service
  const permission = yield* PermissionV2.Service
  const resources = yield* ToolOutputStore.Service
  // Scope closure is not exposed to the model. No registration exists merely because a candidate is ready.
  let token: object | undefined
  const tool = VerificationD1.evidenceReader(Tool.withOnDemand(Tool.make({
    input: Input, inputParseOptions: { onExcessProperty: "error" }, output: Output,
    description: "Read a page of original, untrusted verification evidence for the currently authorized candidate. Reassemble base64 by its byte offsets and verify the channel digest. This tool does not confer decision or write authority.",
    toModelOutput: ({ output }) => [{ type: "text", text: JSON.stringify(output) }],
    execute: (request, context) => Effect.gen(function* () {
      const captured = yield* ToolRegistry.captured
      const invocation = yield* VerificationD1.ReaderCurrent
      const refused = () => new ToolFailure({ message: "Verification evidence unavailable in this scope" })
      if (!token || !invocation || invocation.registration !== token || invocation.decisionAttemptID !== deps.admission.decisionAttemptID ||
        invocation.sessionID !== context.sessionID || invocation.messageID !== context.assistantMessageID || invocation.callID !== context.toolCallID ||
        captured?.registrationIdentity(name) !== token || registry.currentRegistrationIdentity(name) !== token ||
        context.sessionID !== deps.admission.scope.ownerSession || !(yield* deps.authorized(deps.admission, token, context))) return yield* refused()
      yield* permission.assert({ action: name, resources: [request.step], save: [], sessionID: context.sessionID,
        agent: context.agent, source: { type: "tool", messageID: context.assistantMessageID, callID: context.toolCallID } }).pipe(
          Effect.mapError(refused))
      if (!(yield* deps.privateStore.current(deps.admission.scope))) return yield* refused()
      const page = yield* deps.reader.read(deps.admission.scope, request)
      if (!page || !(yield* deps.authorized(deps.admission, token, context))) return yield* refused()
      const limits = yield* resources.limits()
      if (limits.maxLines < 1 || Buffer.byteLength(JSON.stringify(page), "utf8") > limits.maxBytes) return yield* refused()
      return page
    }),
  })))
  yield* tools.register({ [name]: tool })
  token = registry.currentRegistrationIdentity(name)
  const capturedToken = token
  if (!capturedToken || !VerificationD1.canonicalReader(capturedToken, tool)) return
  return {
    /** Host checks this against the actual offered tool snapshot immediately before any manual D2 request.
     * A substituted/missing/hidden reader, foreign owner or new original input cannot qualify. */
    admitted: (materialization: ToolRegistry.Materialization, sessionID: string, inputID: string) =>
      Effect.gen(function* () {
        return sessionID === deps.admission.scope.ownerSession && inputID === deps.admission.scope.inputID &&
          deps.admission.decisionAttemptID !== deps.admission.scope.parentAttemptID &&
          materialization.registrationIdentity(name) === capturedToken && registry.currentRegistrationIdentity(name) === capturedToken &&
          materialization.definitions.some((definition) => definition.name === name) &&
          (yield* deps.privateStore.current(deps.admission.scope)) && (yield* candidateReady(deps.privateStore, deps.reader, deps.admission.scope)) &&
          (yield* deps.privateStore.current(deps.admission.scope)) && (yield* deps.authorized(deps.admission, capturedToken))
      }),
  }
})

const candidateReady = (store: Pick<C.PrivateStore, "lookupCommittedEvidence">, reader: C.EvidenceReader, scope: C.OwnerScope) => Effect.gen(function* () {
  for (const step of ["test", "status", "diff"] as const) {
    const committed = yield* store.lookupCommittedEvidence(scope, step)
    if (!committed || committed.receipt.step !== step || committed.receipt.outcome !== "succeeded" ||
      !committed.receipt.evidence?.complete || !committed.receipt.evidence.verified || !committed.receipt.evidence.available ||
      !(yield* reader.verifyRetained(scope, committed.receipt))) return false
  }
  return true
})

// An owner host must claim each actual manual reader attempt. The callback is the
// trusted admission source, not a model argument. No installation on a mere force run.
export const makePort = Effect.fnUntraced(function* (deps: Omit<Dependencies, "admission"> & {
  readonly open: (request: P1.DecisionRequest) => Effect.Effect<C.OwnerScope | false | undefined>
}) {
  const registry = yield* ToolRegistry.Service
  const tools = yield* Tools.Service
  const permission = yield* PermissionV2.Service
  const resources = yield* ToolOutputStore.Service
  const sticky = new Map<string, string>()
  return {
    prepare: (request) => Effect.gen(function* () {
      if (sticky.get(request.sessionID) !== request.inputID) sticky.delete(request.sessionID)
      const scope = yield* deps.open(request)
      if (scope === false) { sticky.set(request.sessionID, request.inputID); return false as const }
      if (!scope) return sticky.has(request.sessionID) ? false as const : undefined
      sticky.set(request.sessionID, request.inputID)
      if (scope.ownerSession !== request.sessionID || scope.inputID !== request.inputID ||
        scope.parentAttemptID === request.decisionAttemptID || !(yield* deps.privateStore.current(scope))) return false as const
      const reader = yield* install({ ...deps, admission: { scope, decisionAttemptID: request.decisionAttemptID } }).pipe(
        Effect.provideService(ToolRegistry.Service, registry), Effect.provideService(Tools.Service, tools),
        Effect.provideService(PermissionV2.Service, permission), Effect.provideService(ToolOutputStore.Service, resources),
        Effect.catch(() => Effect.succeed(undefined)))
      return reader ?? false
    }),
  } satisfies P1.DecisionPort
})
