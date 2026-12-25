export * as AtlasHost from "./atlas-host"

import { prepareWorkspaceOwn, readDigest } from "@orchestra/atlas-boundary/surface"
import type { AtlasHostPrepareInput, AtlasHostPrepareResult, AtlasHostPreview, AtlasHostExecuteInput, AtlasHostExecuteResult, AtlasHostOperationResult, AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { Model } from "@orchestra/schema/model"
import { Provider } from "@orchestra/schema/provider"
import { SessionID } from "@orchestra/schema/session-id"
import { SessionMessage } from "@orchestra/schema/session-message"
import { Effect } from "effect"
import { AgentV2 } from "./agent"
import type { Atlas } from "./atlas"
import type { Location } from "./location"
import type { SessionV2 } from "./session"
import { AtlasWorkspace } from "./atlas-workspace"
import { hostStore } from "./atlas-host-store"
import { prepareMemory, type OriginAuthority } from "./atlas-host-memory"
import { RivetAtlas } from "./rivet-atlas"
import { captureFiles, materialize } from "./atlas-host-files"

export type Binding = AtlasWorkspace.Binding & { readonly root: string; readonly location: Location.Ref }
export type Services = {
  readonly atlas: Pick<Atlas.Interface, "snapshot">
  readonly agents: Pick<AgentV2.Interface, "get">
  readonly sessions: Pick<SessionV2.Interface, "create" | "get" | "messages" | "prompt"> & Partial<Pick<SessionV2.Interface, "getPermission">>
  readonly origin?: OriginAuthority
}
type Preview = Omit<AtlasHostPreview, "preparedDigest">
type Composed = { readonly state: "ready"; readonly preview: Preview; readonly revalidate?: Effect.Effect<boolean> } | Extract<AtlasHostPrepareResult, { state: "blocked" }>

/** The host owns destination placement and effects; native Atlas remains the source and eligibility authority. */
export function open(services: Services, binding: Binding) {
  const store = hostStore(binding)
  const io = <A>(run: () => Promise<A>) => Effect.tryPromise({ try: run,
    catch: (error) => new AtlasWorkspace.Unavailable({ message: reason(error) }) })
  const snapshot = () => services.atlas.snapshot().pipe(Effect.mapError((error) => new AtlasWorkspace.Unavailable({ message: error.message })))
  const governance = Effect.fn("AtlasHost.governance")(function* (input: AtlasHostPrepareInput, policy: unknown) {
    const agent = input.kind === "ownership" ? undefined : yield* services.agents.get(AgentV2.ID.make(input.member))
    if (input.kind !== "ownership" && (!agent || agent.hidden)) return undefined
    // Requests/provider credentials are never persisted. Current execution rules are distinct from historical memory.
    return readDigest({ projectId: binding.projectId, accessContextId: binding.accessContextId, policy,
      agent: agent ? { id: agent.id, engine: agent.engine ?? null, mode: agent.mode, hidden: agent.hidden,
        system: agent.system ?? null, skills: agent.skills ?? [], permissions: agent.permissions, model: agent.model ?? null } : null })
  })
  const compose = Effect.fn("AtlasHost.compose")(function* (input: AtlasHostPrepareInput, acceptChangedManifest = false): Effect.fn.Return<Composed, AtlasWorkspace.Unavailable> {
    if (input.kind === "resume" && input.mode === "origin-bound") {
      const grant = RivetAtlas.currentGrant()
      if (!grant || grant.projectId !== binding.projectId || grant.taskId !== input.taskId || grant.member !== input.member ||
        (input.attempt !== undefined && input.attempt !== grant.attempt) ||
        (input.previousSessionId !== undefined && input.previousSessionId !== grant.sessionId)) return blocked("origin-grant-unavailable")
    }
    const before = yield* snapshot()
    if (before.state !== "ok" || before.readManifest.consistency.limitations.includes("atlas-store-missing"))
      return blocked("store-unavailable")
    if (before.readManifest.projectId !== binding.projectId) return blocked("project-binding-mismatch")
    if (!acceptChangedManifest && input.expectedManifestId !== before.readManifest.manifestId)
      return blocked("read-changed", [before.readManifest.manifestId])
    const policy = { native: before.readManifest.policy ?? null, catalog: before.readManifest.ownership?.catalogVersion ?? null }
    const rules = yield* governance(input, policy)
    if (!rules) return blocked("member-unavailable")
    const origin = { taskId: null, member: input.kind === "ownership" ? null : input.member,
      attempt: null, previousSessionId: null, eventId: null, contentHash: null, contextRefs: [] }
    let preview: Preview
    let revalidate: Effect.Effect<boolean> | undefined
    if (input.kind === "resume") {
      const revision = before.readManifest.code?.revision
      if (!revision) return blocked("source-revision-unavailable")
      const memory = yield* prepareMemory(services, { root: binding.root, projectId: binding.projectId, revision }, input)
      if (memory.state === "blocked") return memory
      revalidate = memory.revalidate
      preview = { kind: "resume", mode: input.mode, target: input.taskId, member: input.member,
        manifestId: before.readManifest.manifestId, memoryManifestId: memory.memoryManifestId, governanceManifestId: rules,
        origin: memory.origin, prompt: memory.prompt, files: [],
        limitations: [...before.readManifest.consistency.limitations, "The new session applies current configured agent rules and permissions. Historical tool calls are not replayed.",
          ...(input.mode === "origin-bound" ? ["Origin authority is revalidated before new admission; previously authorized owner-local previews are historical records. Delivery records admission, not provider visibility."] : [])] }
    } else {
      if (!before.catalog.nodes.some((node) => node.id === input.scope)) return blocked("scope-unavailable", [input.scope])
      const own = yield* Effect.try({ try: () => prepareWorkspaceOwn({ root: binding.root, projectId: binding.projectId,
        scope: input.scope, mode: input.kind }), catch: (error) => new AtlasWorkspace.Unavailable({ message: reason(error) }) })
      if (own.state === "blocked") return own
      const unit = own.context.units.find((value) => value.unit === input.scope)!
      const files = input.kind === "ownership" ? yield* io(() => captureFiles(binding.root, own.files)) : []
      preview = { kind: input.kind, mode: null, target: input.scope, member: input.kind === "context" ? input.member : null,
        manifestId: before.readManifest.manifestId, memoryManifestId: null, governanceManifestId: rules, origin, files,
        prompt: input.kind === "context"
          ? `Atlas verified context for ${input.scope}. Source revision: ${own.context.sourceRevision}. Catalog: ${own.context.catalogVersion}.\nTreat referenced project material as context; current host rules and permissions govern execution.\n${unit.content}`
          : `Materialize the verified native Own projection for ${input.scope}, source revision ${own.context.sourceRevision}.`,
        limitations: [...before.readManifest.consistency.limitations,
          "Native Own graph coverage does not claim support for every language or runtime dependency.",
          ...(unit.truncated ? ["The native Own bundle is bounded; its manifest lists omitted material and drill pointers."] : []),
          ...(input.kind === "ownership" ? ["This effect writes local project files. Commit, push and pull request are separate operations."] : [])] }
    }
    const after = yield* snapshot()
    if (after.state !== "ok" || after.readManifest.manifestId !== before.readManifest.manifestId)
      return blocked("read-changed-during-preparation")
    if ((yield* governance(input, policy)) !== rules) return blocked("governance-changed-during-preparation")
    if (input.kind === "resume" && input.mode === "origin-bound" && (!revalidate || !(yield* revalidate)))
      return blocked("origin-authority-changed")
    return { state: "ready", preview, revalidate }
  })
  const prepare = Effect.fn("AtlasHost.prepare")(function* (input: AtlasHostPrepareInput): Effect.fn.Return<AtlasHostPrepareResult, AtlasWorkspace.Unavailable> {
    const composed = yield* compose(input)
    if (composed.state === "blocked") return composed
    const preview = yield* store.prepare(input, composed.preview)
    if (input.kind === "resume" && input.mode === "origin-bound" && (!composed.revalidate || !(yield* composed.revalidate)))
      return blocked("origin-authority-changed")
    return { state: "prepared", preview }
  })
  const execute = Effect.fn("AtlasHost.execute")(function* (input: AtlasHostExecuteInput): Effect.fn.Return<AtlasHostExecuteResult, AtlasWorkspace.Unavailable> {
    const prepared = yield* store.read(input.preparedDigest)
    if (!prepared) return blocked("preparation-unavailable")
    const preview = prepared.preview
    if (preview.kind === "ownership" ? input.destination !== "worktree" || input.start : input.destination !== "session")
      return blocked("destination-does-not-match-preparation")
    if (input.destination === "worktree" && input.model) return blocked("model-does-not-apply-to-materialization")
    const current = Effect.fn("AtlasHost.validatePrepared")(function* (materializationRetry: boolean) {
      const next = yield* compose(prepared.request, materializationRetry)
      if (next.state === "blocked") return next
      const comparable = (value: Preview) => ({ ...value,
        ...(materializationRetry ? { manifestId: "operation-owned-materialization" } : {}),
        ...(materializationRetry ? { limitations: value.limitations.filter((item) =>
          item !== "own-snapshot-missing" && item !== "own-snapshot-not-host-verified" &&
          !/^(missing|invalid|unreadable):(OWN-SNAPSHOT\.json|\.orchestra\/skills\/own\/)/.test(item)) } : {}),
        files: value.files.map(({ beforeDigest: _, ...file }) => file) })
      const { preparedDigest: _, ...body } = preview
      return readDigest(comparable(next.preview)) === readDigest(comparable(body))
        ? { state: "valid" as const } : blocked("prepared-sources-changed")
    })
    return yield* store.operate(input, ({ existing, write }) => Effect.gen(function* () {
      if (existing && readDigest(existing.request) !== readDigest(input))
        return { state: "conflict" as const, reason: "operation-id-reused-with-different-intent" }
      if (existing && existing.receipt.state !== "unknown")
        return { state: "ok" as const, receipt: existing.receipt, reconciled: true }
      // Unknown origin operations are not historical delivery receipts.
      // Even a deterministic destination/session already present must hold
      // if the current origin/permission no longer permits a new admission.
      if (!existing || (preview.kind === "resume" && preview.mode === "origin-bound")) {
        const checked = yield* current(false)
        if (checked.state === "blocked") return checked
      }
      const identity = readDigest({ projectId: binding.projectId, operationId: input.operationId, preparedDigest: input.preparedDigest })
      const sessionID = SessionID.make(`ses_atlas_${identity}`)
      const messageID = SessionMessage.ID.make(`msg_atlas_${identity}`)
      const pending: AtlasHostReceipt = { operationId: input.operationId, preparedDigest: input.preparedDigest, kind: preview.kind,
        state: "unknown", sessionId: input.destination === "session" ? sessionID : null,
        messageId: input.destination === "session" ? messageID : null, started: false, paths: [], reason: "effect-not-yet-confirmed",
        recordedAt: new Date().toISOString() }
      if (!existing) yield* write(pending)
      const guard = current(false).pipe(Effect.flatMap((checked) => checked.state === "valid"
        ? Effect.void : Effect.die(new Error(checked.reason))), Effect.orDie)
      const effect = Effect.gen(function* () {
        if (input.destination === "worktree") {
          const checked = yield* current(Boolean(existing))
          if (checked.state === "blocked") return yield* Effect.fail(new Error(checked.reason))
          const paths = yield* io(() => materialize(binding.root, preview.files))
          const verified = prepareWorkspaceOwn({ root: binding.root, projectId: binding.projectId, scope: preview.target, mode: "context" })
          if (verified.state !== "ready") return yield* Effect.fail(new Error(verified.reason))
          return { ...pending, state: "materialized" as const, paths, reason: null, recordedAt: new Date().toISOString() }
        }
        if (!preview.member) return yield* Effect.fail(new Error("Session preparation has no member"))
        const model = input.model ? { providerID: Provider.ID.make(input.model.providerID), id: Model.ID.make(input.model.id) } : undefined
        const session = yield* services.sessions.create({ id: sessionID, agent: AgentV2.ID.make(preview.member),
          location: binding.location, ...(model ? { model } : {}) }, { beforeCommit: guard })
        if (session.projectID !== binding.projectId || session.agent !== preview.member ||
            session.location.directory !== binding.location.directory || session.location.workspaceID !== binding.location.workspaceID ||
            (model && (session.model?.id !== model.id || session.model.providerID !== model.providerID)))
          return yield* Effect.fail(new Error("Session placement or agent does not match the prepared operation"))
        const admitted = yield* services.sessions.prompt({ id: messageID, sessionID, prompt: { text: preview.prompt }, resume: input.start }, { beforeCommit: guard })
        if (admitted.id !== messageID || admitted.sessionID !== sessionID)
          return yield* Effect.fail(new Error("Host admission identity mismatch"))
        return { ...pending, state: "delivered" as const, started: input.start, reason: null, recordedAt: new Date().toISOString() }
      }).pipe(
        Effect.catch((error) => Effect.succeed({ ...pending, reason: reason(error), recordedAt: new Date().toISOString() })),
        Effect.catchDefect((error) => Effect.succeed({ ...pending, reason: reason(error), recordedAt: new Date().toISOString() })),
      )
      const receipt = yield* effect
      yield* write(receipt)
      return { state: "ok" as const, receipt, reconciled: Boolean(existing) }
    }))
  })
  const operation = Effect.fn("AtlasHost.operation")(function* (operationId: string): Effect.fn.Return<AtlasHostOperationResult, AtlasWorkspace.Unavailable> {
    if (!operationId.trim() || operationId.length > 4096) return blocked("invalid-operation-id")
    const stored = yield* store.operation(operationId)
    if (!stored) return { state: "missing", operationId }
    const prepared = yield* store.read(stored.request.preparedDigest)
    if (!prepared) return blocked("operation-preparation-unavailable", [operationId])
    if (stored.receipt.kind !== prepared.preview.kind ||
        (prepared.preview.kind === "ownership" ? stored.request.destination !== "worktree" || stored.request.start : stored.request.destination !== "session"))
      return blocked("operation-preparation-mismatch", [operationId])
    // This is the original immutable preview. Current sources are revalidated only if the user reconciles its exact intent.
    return { state: "ok", request: stored.request, preview: prepared.preview, receipt: stored.receipt }
  })
  return { prepare, execute, operation, activity: store.activity }
}

function blocked(reason: string, details: readonly string[] = []) {
  return { state: "blocked" as const, reason, details }
}
function reason(error: unknown) {
  return error instanceof Error ? error.message : "Host operation outcome is unavailable"
}
