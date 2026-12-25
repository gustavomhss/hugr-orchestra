import { batch, createEffect, createMemo, createUniqueId, For, onCleanup, Show, untrack } from "solid-js"
import { createStore } from "solid-js/store"
import type {
  AtlasHostExecuteInput,
  AtlasHostPrepareInput,
  AtlasHostPreview,
  AtlasHostReceipt,
} from "@orchestra/schema/atlas-host"
import { useLanguage } from "@/context/language"
import { useModels } from "@/context/models"
import { useSync } from "@/context/sync"
import { agentKey } from "@/context/agent-identity"
import { Btn } from "../kit/controls"
import { Icon, useAtlasWords } from "../kit/chips"
import type { AtlasMemberId } from "../atlas-model"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import type { AtlasHostDraft, AtlasHostExecutionState } from "./host-execution-state"
import { AtlasHostActionSummary } from "./host-action-summary"
import { AtlasIdentityValue } from "./exploration-identity"
import { RecordedContentNote } from "./knowledge-primitives"
import { elementVerticalScale } from "./workspace-panel-focus"
import "./host-preparation.css"

const MEMBERS: readonly AtlasMemberId[] = ["backend", "jimmy", "archie", "maestro"]

// A prepared document is retained by its original request. Navigation and a newer snapshot never retarget it.
export function AtlasHostPreparation(props: {
  input: AtlasHostPrepareInput
  project: string
  currentManifestId: string
  drafts: Map<string, AtlasHostDraft>
  executions: AtlasHostExecutionState
  api: AtlasWorkspaceAPI
  onDiscard: () => void
  onRefreshReading: () => void
  onExecuted: () => void
  onOperation?: (id: string | undefined, expectedOperationId?: string) => void
  operationId?: string
  onOpenSession: (id: string) => void
  nextTarget?: { id: string; name: string }
  onReplacePreparation?: () => void
}) {
  const memberFieldId = createUniqueId()
  const discardNoteId = createUniqueId()
  const language = useLanguage()
  const words = useAtlasWords()
  const models = useModels()
  const sync = useSync()
  const memberLabel = (id: string | null) => sync().data.agent.find((agent) => agentKey(agent) === id)?.name ?? id ?? ""
  const rememberedMember =
    props.input.kind === "context"
      ? [...props.drafts.values()]
          .reverse()
          .find(
            (draft) =>
              (!props.operationId || draft.operationId === props.operationId) &&
              draft.preview.kind === "context" &&
              draft.preview.target === (props.input.kind === "context" ? props.input.scope : "") &&
              draft.preview.manifestId === props.input.expectedManifestId,
          )?.preview.member
      : undefined
  const [state, setState] = createStore({
    member: MEMBERS.find((member) => member === rememberedMember) ?? "backend",
    model: "",
    start: false,
    preparing: false,
    executing: false,
    error: "",
    errorAtAction: false,
    reason: "",
    details: [] as readonly string[],
    draft: undefined as AtlasHostDraft | undefined,
    uncertain: false,
    activeKey: "",
  })
  const request = {
    controller: undefined as AbortController | undefined,
    actions: undefined as HTMLDivElement | undefined,
    files: new Map<string, HTMLDetailsElement>(),
    active: true,
  }
  const key = createMemo(() =>
    JSON.stringify(props.input.kind === "context" ? { ...props.input, member: state.member } : props.input),
  )
  const choices = createMemo(() =>
    models.list().filter((model) => models.visible({ providerID: model.provider.id, modelID: model.id })),
  )
  const originDraft = () => state.draft?.preview.kind === "resume" && state.draft.preview.mode === "origin-bound"
  const chosen = () =>
    choices().find((model) => `${model.provider.id}/${model.id}` === state.model) ??
    (state.draft?.intent || (originDraft() && state.model) ? undefined : choices()[0])
  const explicitDestinationModel = () => state.start || (originDraft() && state.model !== "")
  const stale = () => (state.draft?.preview.manifestId ?? props.input.expectedManifestId) !== props.currentManifestId
  const ownership = () => props.input.kind === "ownership"
  const emptyInitialWrite = () =>
    state.draft?.preview.kind === "ownership" && !state.draft.preview.files.length && !state.draft.intent
  const target = () => state.draft?.preview.target ?? (props.input.kind === "resume" ? props.input.taskId : props.input.scope)
  const targetName = () =>
    target() === "."
      ? language.t("orchestra.atlas.host.projectRoot")
      : target().split("/").filter(Boolean).at(-1) || target()
  const confirmed = () => state.draft?.receipt?.state === "delivered" || state.draft?.receipt?.state === "materialized"
  const refused = () => !!state.draft?.rejection || state.draft?.receipt?.state === "blocked"
  const outcomeTitle = () =>
    language.t(
      state.draft?.receipt?.state === "blocked"
        ? "orchestra.atlas.knowledge.receiptBlocked"
        : state.draft?.receipt?.state === "materialized"
          ? state.draft.receipt.paths.length
            ? "orchestra.atlas.host.materialized"
            : "orchestra.atlas.host.operationRecorded"
          : state.draft?.receipt?.state === "delivered"
            ? "orchestra.atlas.host.delivered"
            : "orchestra.atlas.host.uncertainTitle",
    )
  const replaceDraft = (draft: AtlasHostDraft | undefined) =>
    batch(() => {
      // Store's object merge must never carry an old receipt or pinned intent into a different preview.
      setState("draft", undefined)
      if (draft) setState("draft", draft)
    })
  createEffect(() => {
    const id = key()
    const operationId = props.operationId
    request.controller?.abort()
    const input = untrack(() => props.input)
    // A refreshed reading or another resume mode cannot create a second session while this target has an unknown
    // outcome. Reopen the original intent and show its actual mode/origin until its receipt is reconciled.
    const exact = operationId
      ? [...props.drafts.entries()].find(([, draft]) => draft.operationId === operationId)
      : undefined
    const pending = !operationId
      ? [...props.drafts.entries()]
          .reverse()
          .find(
            ([, draft]) =>
              draft.intent &&
              (!draft.receipt || draft.receipt.state === "unknown") &&
              draft.preview.kind === input.kind &&
              draft.preview.target === (input.kind === "resume" ? input.taskId : input.scope) &&
              (input.kind !== "resume" || draft.preview.member === input.member),
          )
      : undefined
    // An explicit historical operation never borrows another draft while its receipt is loading.
    const sameInput = [...props.drafts.entries()].reverse().find(([, draft]) => JSON.stringify(draft.input) === id)
    const retained = operationId
      ? (exact ?? ([operationId, undefined] as const))
      : (pending ?? sameInput ?? (["", undefined] as const))
    const draft = retained[1]
    const sameOperation = untrack(
      () => draft && state.draft?.operationId === draft.operationId && state.activeKey === retained[0],
    )
    replaceDraft(draft)
    // Publishing the current operation into the URL is not a new preparation. Keep the pending request and errors.
    if (sameOperation) {
      setState(
        "executing",
        untrack(() => props.executions.pending(draft!.operationId)),
      )
      return
    }
    setState({
      activeKey: retained[0],
      error: draft?.rejection ? language.t("orchestra.atlas.host.executeBlocked") : "",
      errorAtAction: !!draft?.rejection,
      reason: draft?.rejection?.reason ?? "",
      details: draft?.rejection?.details ?? [],
      preparing: false,
      start: draft?.intent?.start ?? false,
      model: draft?.intent?.model ? `${draft.intent.model.providerID}/${draft.intent.model.id}` : "",
      uncertain: !!draft?.intent && (!draft.receipt || draft.receipt.state === "unknown"),
      executing: !!draft && untrack(() => props.executions.pending(draft.operationId)),
    })
  })
  createEffect(() => {
    props.executions.version()
    const operationId = untrack(() => state.draft?.operationId)
    if (!operationId) return
    const draft = props.drafts.get(operationId)
    if (!draft) return
    replaceDraft(draft)
    setState({
      executing: props.executions.pending(operationId),
      uncertain: !!draft.intent && (!draft.receipt || draft.receipt.state === "unknown"),
    })
    if (draft.receipt?.state === "delivered" || draft.receipt?.state === "materialized")
      setState({ error: "", reason: "", details: [] })
    else if (draft.rejection)
      setState({
        error: language.t("orchestra.atlas.host.executeBlocked"),
        errorAtAction: true,
        reason: draft.rejection.reason,
        details: draft.rejection.details,
      })
  })
  onCleanup(() => {
    request.active = false
    request.controller?.abort()
  })

  async function prepare() {
    if (state.preparing || state.executing || props.operationId) return
    const id = key()
    const input = props.input.kind === "context" ? { ...props.input, member: state.member } : props.input
    request.controller?.abort()
    const controller = new AbortController()
    request.controller = controller
    setState({ preparing: true, error: "", errorAtAction: false, reason: "", details: [] })
    try {
      const result = await props.api.prepare(input, controller.signal)
      if (controller.signal.aborted || !request.active || key() !== id) return
      if (result.state !== "prepared") {
        setState({
          error: language.t("orchestra.atlas.host.prepareBlocked"),
          reason: result.reason,
          details: result.details,
        })
        return
      }
      if (!matchesPreparation(input, result.preview)) throw new Error("Atlas preparation identity mismatch")
      const draft = { input: { ...input }, preview: result.preview, operationId: crypto.randomUUID() }
      props.drafts.set(draft.operationId, draft)
      replaceDraft(draft)
      setState("activeKey", draft.operationId)
    } catch (error) {
      if (controller.signal.aborted || !request.active || key() !== id) return
      console.error("Atlas host preparation failed", error)
      setState(
        "error",
        language.t(
          ownership() ? "orchestra.atlas.host.ownershipPrepareFailed" : "orchestra.atlas.host.prepareFailed",
        ),
      )
    } finally {
      if (request.active && request.controller === controller && key() === id) setState("preparing", false)
    }
  }

  function revealActions(focus: boolean) {
    const actions = request.actions
    const body = actions?.closest<HTMLElement>(".atw-panel-body")
    if (!actions?.isConnected || !actions.getClientRects().length) return
    const error = actions.closest(".ath-preparation")?.querySelector<HTMLElement>(".ath-error")
    if (!body) {
      // Historical recovery can render without a workspace panel or a current catalog.
      ;(error ?? actions).scrollIntoView({ block: "center", inline: "nearest" })
      if (focus) actions.focus({ preventScroll: true })
      return
    }
    const bounds = body.getBoundingClientRect()
    const scale = elementVerticalScale(body)
    const style = getComputedStyle(body)
    const top = Math.max(bounds.top, 0) + (parseFloat(style.paddingTop) || 0) * scale
    const bottom = Math.min(bounds.bottom, window.innerHeight) - (parseFloat(style.paddingBottom) || 0) * scale
    if (bottom <= top) return
    const action = actions.getBoundingClientRect()
    const start = Math.min(action.top, error?.getBoundingClientRect().top ?? Infinity)
    // Keep the reason and destination together when they fit. A taller summary remains scrollable above its action.
    body.scrollTop += (action.bottom - start <= bottom - top ? start - top : action.bottom - bottom) / scale
    if (focus) actions.focus({ preventScroll: true })
  }

  async function execute() {
    const draft = state.draft
    if (
      !draft ||
      state.executing ||
      props.executions.pending(draft.operationId) ||
      confirmed() ||
      // Empty initial previews cannot create a write intent; a retained intent must still be reconcilable.
      emptyInitialWrite() ||
      draft.receipt?.state === "blocked"
    )
      return
    const model = explicitDestinationModel() ? chosen() : undefined
    const id = state.activeKey
    const viewKey = key()
    const visible = () =>
      request.active &&
      key() === viewKey &&
      state.activeKey === id &&
      state.draft?.operationId === draft.operationId &&
      (!props.operationId || props.operationId === draft.operationId)
    const revealFailure = () =>
      queueMicrotask(() => {
        if (visible()) revealActions(false)
      })
    const intent = draft.intent ?? {
      operationId: draft.operationId,
      preparedDigest: draft.preview.preparedDigest,
      destination: ownership() ? ("worktree" as const) : ("session" as const),
      start: ownership() ? false : state.start,
      ...(!ownership() && model ? { model: { providerID: model.provider.id, id: model.id } } : {}),
    }
    const knownSuccess = () => {
      const stored = props.drafts.get(id)
      return stored?.receipt &&
        (stored.receipt.state === "delivered" || stored.receipt.state === "materialized") &&
        matchesReceipt(intent, draft.preview, stored.receipt)
        ? stored
        : undefined
    }
    const known = knownSuccess()
    if (known) {
      replaceDraft(known)
      setState("uncertain", false)
      return
    }
    const pinned = { ...draft, intent, rejection: undefined }
    props.drafts.set(id, pinned)
    replaceDraft(pinned)
    props.executions.start(draft.operationId)
    setState({ executing: true, uncertain: true, error: "", errorAtAction: true, reason: "", details: [] })
    props.onOperation?.(draft.operationId)
    try {
      const result = await props.api.execute(intent)
      if (result.state !== "ok") {
        const known = knownSuccess()
        if (known) {
          if (visible()) {
            replaceDraft(known)
            setState("uncertain", false)
          }
          return
        }
        // A first, explicitly blocked admission performed no effect. A previously unknown attempt stays pinned.
        if (result.state === "blocked" && !draft.intent) {
          const rejected = { ...draft, rejection: { reason: result.reason, details: result.details } }
          props.drafts.set(id, rejected)
          if (visible()) {
            replaceDraft(rejected)
            setState("uncertain", false)
          }
          // Closing the panel does not turn an unadmitted attempt into a persisted operation.
          // The workspace releases this URL only if it still belongs to the rejected attempt.
          props.onOperation?.(undefined, draft.operationId)
        }
        if (visible()) {
          setState({
            error: language.t("orchestra.atlas.host.executeBlocked"),
            reason: result.reason,
            details: result.state === "blocked" ? result.details : [],
          })
          revealFailure()
        }
        return
      }
      if (!matchesReceipt(intent, draft.preview, result.receipt))
        throw new Error("Atlas host receipt identity mismatch")
      const retained = knownSuccess() ?? { ...draft, intent, receipt: result.receipt, rejection: undefined }
      props.drafts.set(id, retained)
      if (visible()) {
        replaceDraft(retained)
        setState("uncertain", retained.receipt?.state === "unknown")
      }
      props.onExecuted()
    } catch (error) {
      console.error("Atlas host result could not be confirmed", error)
      if (visible()) {
        const known = knownSuccess()
        if (known) {
          replaceDraft(known)
          setState("uncertain", false)
        } else {
          setState({ error: language.t("orchestra.atlas.host.uncertain"), uncertain: true })
          revealFailure()
        }
      }
    } finally {
      props.executions.finish(draft.operationId)
      if (visible()) setState("executing", false)
    }
  }

  function Failure() {
    const reason = () => state.reason || state.draft?.receipt?.reason
    const translated = (value: string) => {
      if (value === "origin-payload-over-budget") return language.t("orchestra.atlas.host.originBudgetRefused")
      if (value === "origin-model-capacity-unavailable" || value === "origin-model-variant-requires-selection")
        return language.t("orchestra.atlas.host.originModelUnavailable")
      if (value === "origin-model-intent-unavailable" || value === "origin-model-intent-mismatch" || value === "origin-model-evidence-changed")
        return language.t("orchestra.atlas.host.originModelIntentChanged")
      if (value === "origin-destination-changed") return language.t("orchestra.atlas.host.originDestinationChanged")
      return words.refusal(value)
    }
    const budgetDetail = () => {
      if (reason() !== "origin-payload-over-budget") return
      const needed = /^prompt-bytes:([0-9]+)$/.exec(state.details[0] ?? "")
      const maximum = /^max-prompt-bytes:([0-9]+)$/.exec(state.details[1] ?? "")
      if (needed && maximum) return language.t("orchestra.atlas.host.originBudgetDetail", { needed: needed[1]!, maximum: maximum[1]! })
    }
    return (
      <Show when={state.error || state.draft?.receipt?.state === "blocked"}>
        <div class="ath-error" role="alert">
          <p>
            {state.draft?.rejection
              ? language.t("orchestra.atlas.host.requestRefused")
              : state.error || language.t("orchestra.atlas.host.blockedReceipt")}
          </p>
          <Show when={reason()}>
            {(value) => (
              <div class="ath-error-reason">
                <strong>{language.t("orchestra.atlas.host.reason")}</strong>
                <Show when={translated(value()) !== value()}>
                  <p>{translated(value())}</p>
                </Show>
                <code>{value()}</code>
                <Show when={translated(value()) === value()}>
                  <p class="ath-reason-translation">{language.t("orchestra.atlas.host.untranslatedReason")}</p>
                </Show>
              </div>
            )}
          </Show>
          <Show when={budgetDetail() ?? state.details[0]}>
            <p class="ath-error-detail">{budgetDetail() ?? state.details[0]}</p>
          </Show>
          <Show when={state.draft?.rejection}>
            <p class="ath-recovery-note">
              {language.t(ownership() ? "orchestra.atlas.host.retryReviewFiles" : "orchestra.atlas.host.retryReview")}
            </p>
          </Show>
          <Show when={state.draft?.receipt?.state === "blocked"}>
            <p class="ath-recovery-note">{language.t("orchestra.atlas.host.blockedRecovery")}</p>
          </Show>
          <Show when={state.details.length > 1 && !budgetDetail()}>
            <details>
              <summary>{language.t("orchestra.atlas.host.reasonDetails")}</summary>
              <For each={state.details.slice(1)}>{(detail) => <p>{detail}</p>}</For>
            </details>
          </Show>
        </div>
      </Show>
    )
  }

  return (
    <section
      class="ath-preparation"
      data-atlas-v2="host-preparation"
      data-preparation-target={target()}
      aria-busy={state.preparing || state.executing}
    >
      <header class="ath-summary">
        <div class="ath-summary-actions">
          <span class="ath-preparation-status">
            {state.preparing
              ? language.t("orchestra.atlas.host.preparing")
              : state.draft?.rejection
                ? language.t("orchestra.atlas.host.requestRefused")
                : state.draft?.intent
                  ? state.executing
                    ? language.t("orchestra.atlas.host.executing")
                    : outcomeTitle()
                  : language.t(state.draft ? "orchestra.atlas.host.preview" : "orchestra.atlas.host.reviewTarget")}
          </span>
          <Show when={!confirmed() && (!props.operationId || state.draft)}>
            <Btn
              label={language.t("orchestra.atlas.host.viewNextAction")}
              icon="chev"
              onClick={() => revealActions(true)}
            />
          </Show>
        </div>
        <span class="ath-target-label">
          {language.t(props.input.kind === "resume" ? "orchestra.atlas.host.taskTarget" : "orchestra.atlas.host.scopeTarget")}
        </span>
        <h3>{targetName()}</h3>
        <code class="ath-target-path">{target()}</code>
        <Show when={state.draft?.preview.member}>
          {(member) => (
            <div class="ath-member">
              <Icon name="agents" />
              <span>
                <small>{language.t("orchestra.atlas.host.member")}</small>
                <strong>{memberLabel(member())}</strong>
              </span>
            </div>
          )}
        </Show>
        <Show when={state.draft}>
          <p>
            {language.t(
              ownership() ? "orchestra.atlas.host.materializationOnly" : "orchestra.atlas.host.deliveryNote",
            )}
          </p>
        </Show>
      </header>
      <Show when={props.nextTarget}>
        {(next) => (
          <div class="ath-notice" data-next-preparation-target={next().id}>
            <Icon name="info" />
            <div>
              <strong>{language.t("orchestra.atlas.workspace.previewAndTarget", { preview: targetName(), target: next().name })}</strong>
              <p>{language.t("orchestra.atlas.workspace.previewKeepsTarget")}</p>
              <dl class="atw-source-data" data-preparation-target-identities>
                <dt>{language.t("orchestra.atlas.workspace.previewTarget")}</dt>
                <dd><code>{target()}</code></dd>
                <dt>{language.t("orchestra.atlas.workspace.nextTarget")}</dt>
                <dd><code>{next().id}</code></dd>
              </dl>
              <Btn
                label={language.t("orchestra.atlas.workspace.preparationReplace", { preview: targetName(), target: next().name })}
                ariaLabel={targetName() === next().name
                  ? language.t("orchestra.atlas.workspace.preparationReplace", { preview: target(), target: next().id }) : undefined}
                disabled={state.executing || state.preparing || state.uncertain}
                onClick={() => {
                  props.drafts.delete(state.activeKey)
                  props.onReplacePreparation?.()
                }}
              />
            </div>
          </div>
        )}
      </Show>
      <Show when={!state.draft}>
        <p class="ath-introduction">
          {language.t(
            ownership()
              ? "orchestra.atlas.host.ownershipDescription"
              : props.input.kind === "resume"
                ? "orchestra.atlas.host.resumeDescription"
                : "orchestra.atlas.host.contextDescription",
          )}
        </p>
      </Show>
      <ol class="ath-stages" aria-label={language.t("orchestra.atlas.host.stages")}>
        <For
          each={
            ownership()
              ? (["prepare", "review", "writeFiles"] as const)
              : (["prepare", "validate", "deliver"] as const)
          }
        >
          {(stage, index) => (
            <li
              data-complete={
                index() === 0
                  ? !!state.draft
                  : ownership()
                    ? index() === 1
                      ? !!state.draft?.intent
                      : state.draft?.receipt?.state === "materialized"
                    : confirmed()
              }
              aria-current={
                ownership() &&
                !confirmed() &&
                index() === (!state.draft ? 0 : !state.draft.intent ? 1 : 2)
                  ? "step"
                  : undefined
              }
            >
              <span>{index() + 1}</span>
              {language.t(`orchestra.atlas.host.stage.${stage}`)}
            </li>
          )}
        </For>
      </ol>
      <Show when={props.input.kind === "context" && !state.draft}>
        <div class="atv-field">
          <label for={memberFieldId}>{language.t("orchestra.atlas.host.member")}</label>
          <select
            id={memberFieldId}
            value={state.member}
            disabled={state.preparing}
            onChange={(event) => {
              const member = MEMBERS.find((value) => value === event.currentTarget.value)
              if (member) setState("member", member)
            }}
          >
            <For each={MEMBERS}>{(member) => <option value={member}>{memberLabel(member)}</option>}</For>
          </select>
        </div>
      </Show>
      <Show when={props.input.kind === "resume"}>
        <div class="ath-mode">
          <Icon name="memory" />
          <span>
            {language.t(
              (state.draft?.preview.mode ?? (props.input.kind === "resume" ? props.input.mode : null)) ===
                "origin-bound"
                ? "orchestra.atlas.host.originBound"
                : "orchestra.atlas.host.currentMemory",
            )}
          </span>
        </div>
      </Show>
      <Show when={stale() && !confirmed()}>
        <div class="ath-notice">
          <Icon name="info" />
          <p>
            {language.t(
              !props.currentManifestId
                ? "orchestra.atlas.host.readUnavailable"
                : state.uncertain
                  ? ownership()
                    ? "orchestra.atlas.host.ownershipReadingChanged"
                    : "orchestra.atlas.host.operationReadingChanged"
                  : "orchestra.atlas.host.stale",
            )}
          </p>
          <Show when={!props.operationId && !state.draft?.intent}>
            <Btn
              label={language.t("orchestra.atlas.host.refreshReading")}
              disabled={state.executing || state.uncertain}
              onClick={props.onRefreshReading}
            />
          </Show>
        </div>
      </Show>
      <Show when={!state.errorAtAction && !state.draft}>
        <Failure />
      </Show>
      <Show
        when={state.draft}
        fallback={
          <Show
            when={!props.operationId}
            fallback={<p role="status">{language.t("orchestra.atlas.host.operationUnavailable")}</p>}
          >
            <div
              class="ath-next-action"
              data-atlas-v2="host-next-action"
              role="group"
              aria-label={language.t("orchestra.atlas.host.nextAction")}
              tabIndex={-1}
              ref={(element) => { request.actions = element }}
            >
              <Btn
                primary
                icon="stack"
                label={language.t(
                  state.preparing ? "orchestra.atlas.host.preparing" : "orchestra.atlas.host.preparePreview",
                )}
                disabled={stale() || state.preparing}
                onClick={() => void prepare()}
              />
            </div>
          </Show>
        }
      >
        {(draft) => (
          <>
            <section class="ath-review" aria-label={language.t("orchestra.atlas.host.reviewContent")}>
              <Show when={draft().preview.files.length}>
                <h3>{language.t("orchestra.atlas.host.reviewFiles")}</h3>
              </Show>
              <For each={draft().preview.files}>
                {(file) => (
                  <details class="ath-prompt" ref={(element) => { request.files.set(file.path, element) }}>
                    <summary>
                      <span>
                        <strong class="ath-file-name">{file.path.split(/[\\/]/).at(-1) || file.path}</strong>
                        <code class="ath-file-path" title={file.path}>{file.path}</code>
                        <small>
                          {language.t(
                            file.beforeDigest ? "orchestra.atlas.host.replaceFile" : "orchestra.atlas.host.createFile",
                          )}
                        </small>
                      </span>
                      <Icon name="chev" />
                    </summary>
                    <pre tabindex="0" aria-label={file.path}>{file.content}</pre>
                    <details class="ath-file-identity">
                      <summary>{language.t("orchestra.atlas.host.fileDigests")}</summary>
                      <dl>
                        <dt>{language.t("orchestra.atlas.host.before")}</dt>
                        <dd>
                          <code>{file.beforeDigest ?? "∅"}</code>
                        </dd>
                        <dt>{language.t("orchestra.atlas.host.after")}</dt>
                        <dd>
                          <code>{file.afterDigest}</code>
                        </dd>
                      </dl>
                    </details>
                  </details>
                )}
              </For>
              <Show when={draft().preview.prompt}>
                <Show when={props.input.kind === "context"}>
                  <p class="ath-action-note">{language.t("orchestra.atlas.host.contextContentsNote")}</p>
                </Show>
                <RecordedContentNote content={{
                  text: draft().preview.prompt,
                  origin: {
                    id: draft().preview.preparedDigest,
                    label: language.t(ownership() ? "orchestra.atlas.host.ownershipContent" : "orchestra.atlas.host.contextContent"),
                    manifestId: draft().preview.manifestId,
                  },
                }} />
                <details class="ath-prompt" open>
                  <summary>
                    {language.t(
                      ownership() ? "orchestra.atlas.host.ownershipContent" : "orchestra.atlas.host.contextContent",
                    )}
                    <Icon name="chev" />
                  </summary>
                  <pre tabindex="0" aria-label={language.t(ownership() ? "orchestra.atlas.host.ownershipContent" : "orchestra.atlas.host.contextContent")}>
                    {draft().preview.prompt}
                  </pre>
                </details>
              </Show>
            </section>
            <Show when={draft().preview.limitations.length}>
              <div class="ath-notice">
                <Icon name="info" />
                <div>
                  <strong>{language.t("orchestra.atlas.host.limitations")}</strong>
                  <p class="ath-limitations-note">{language.t("orchestra.atlas.host.limitationsNote")}</p>
                  <details class="ath-limitations">
                    <summary>{language.t("orchestra.atlas.host.limitationsDetails")}</summary>
                    <ul>
                      <For each={draft().preview.limitations}>{(limit) => <li>{limit}</li>}</For>
                    </ul>
                  </details>
                </div>
              </div>
            </Show>
            <Show when={!confirmed()}>
              <div class="ath-decision">
                <Show when={!ownership()}>
                  <label class="ath-check">
                    <input
                      type="checkbox"
                      checked={state.start}
                      disabled={state.executing || state.uncertain}
                      onChange={(event) => setState("start", event.currentTarget.checked)}
                    />
                    <span>
                      <strong>{language.t("orchestra.atlas.host.start")}</strong>
                      <small>{language.t("orchestra.atlas.host.startNote")}</small>
                    </span>
                  </label>
                  <Show when={state.start || originDraft()}>
                    <label class="atv-field">
                      <span>{language.t("orchestra.atlas.sheets.delegate.model")}</span>
                      <select
                        aria-label={language.t("orchestra.atlas.sheets.delegate.model")}
                        disabled={state.executing || state.uncertain || !choices().length}
                        value={
                          draft().intent?.model
                            ? `${draft().intent!.model!.providerID}/${draft().intent!.model!.id}`
                            : explicitDestinationModel() && chosen()
                              ? `${chosen()!.provider.id}/${chosen()!.id}`
                              : ""
                        }
                        onChange={(event) => setState("model", event.currentTarget.value)}
                      >
                        <Show when={draft().intent?.model && !chosen()}>
                          <option value={`${draft().intent!.model!.providerID}/${draft().intent!.model!.id}`}>
                            {draft().intent!.model!.providerID}/{draft().intent!.model!.id}
                          </option>
                        </Show>
                        <Show when={originDraft() && !state.start && !draft().intent?.model}>
                          <option value="">{language.t("orchestra.atlas.host.recordedModel")}</option>
                        </Show>
                        <Show when={!choices().length && !draft().intent?.model && (!originDraft() || state.start)}>
                          <option value="">{language.t("orchestra.atlas.sheets.delegate.noModel")}</option>
                        </Show>
                        <For each={choices()}>
                          {(model) => (
                            <option value={`${model.provider.id}/${model.id}`}>
                              {model.provider.name} · {model.name}
                            </option>
                          )}
                        </For>
                      </select>
                    </label>
                  </Show>
                </Show>
                <div
                  class="ath-execution-actions ath-next-action"
                  data-atlas-v2="host-next-action"
                  role="group"
                  aria-label={language.t("orchestra.atlas.host.nextAction")}
                  tabIndex={-1}
                  ref={(element) => { request.actions = element }}
                >
                  <AtlasHostActionSummary
                    project={props.project}
                    preview={draft().preview}
                    member={memberLabel(draft().preview.member)}
                    onReviewFile={(path) => {
                      const detail = request.files.get(path)
                      if (!detail?.isConnected) return
                      detail.open = true
                      detail.querySelector("summary")?.focus()
                    }}
                  />
                  <Show when={state.errorAtAction || draft().receipt?.state === "blocked"}>
                    <Failure />
                  </Show>
                  <Show when={state.uncertain && !state.executing && !state.error}>
                    <div class="ath-notice" role="status">
                      <Icon name="info" />
                      <p>{draft().receipt?.reason || language.t("orchestra.atlas.host.uncertain")}</p>
                    </div>
                  </Show>
                  <Show
                    when={!emptyInitialWrite()}
                    fallback={
                      <p class="ath-empty-files" role="status">
                        {language.t("orchestra.atlas.host.emptyFilesRecovery")}
                      </p>
                    }
                  >
                    <p class="ath-action-note">
                      {language.t(
                        state.uncertain
                          ? "orchestra.atlas.host.reconcileEffect"
                          : ownership()
                            ? "orchestra.atlas.host.filesEffect"
                            : state.start
                              ? "orchestra.atlas.host.startEffect"
                              : "orchestra.atlas.host.sessionEffect",
                      )}
                    </p>
                    <Btn
                      primary={!refused()}
                      icon={refused() ? "info" : ownership() ? "fact" : "play"}
                      label={language.t(
                        state.executing
                          ? "orchestra.atlas.host.executing"
                          : state.uncertain
                            ? "orchestra.atlas.host.reconcile"
                            : draft().rejection
                              ? "orchestra.atlas.host.retryAfterReview"
                              : ownership()
                                ? "orchestra.atlas.host.materialize"
                                : state.start
                                  ? "orchestra.atlas.host.createAndStart"
                                  : "orchestra.atlas.host.createSession",
                      )}
                      disabled={
                        state.executing ||
                        draft().receipt?.state === "blocked" ||
                        (!state.uncertain && stale()) ||
                        (!draft().intent && explicitDestinationModel() && !chosen())
                      }
                      onClick={() => void execute()}
                    />
                  </Show>
                </div>
              </div>
            </Show>
            <Show when={draft().receipt}>
              {(receipt) => (
                <section class="ath-receipt" data-state={receipt().state} role="status">
                  <Icon name={confirmed() ? "checkc" : "info"} />
                  <div>
                    <h3>{outcomeTitle()}</h3>
                    <p>
                      {receipt().reason ||
                        language.t(
                          receipt().state === "unknown"
                            ? "orchestra.atlas.host.uncertain"
                            : receipt().state === "blocked"
                              ? "orchestra.atlas.host.blockedReceipt"
                              : receipt().state === "materialized"
                                ? receipt().paths.length
                                  ? "orchestra.atlas.host.localFiles"
                                  : "orchestra.atlas.host.receiptNoPaths"
                                : receipt().started
                                  ? "orchestra.atlas.host.started"
                                  : "orchestra.atlas.host.waitingSession",
                        )}
                    </p>
                    <Show when={draft().preview.kind === "ownership"}>
                      <span class="ath-receipt-count">
                        {language.plural("orchestra.atlas.host.receiptFiles", receipt().paths.length, { n: receipt().paths.length })}
                      </span>
                    </Show>
                    <For each={receipt().paths}>
                      {(path) => (
                        <details class="ath-receipt-file" data-receipt-path={path}>
                          <summary aria-label={language.t("orchestra.atlas.host.fullDestinationNamed", { path })}>
                            <strong>{path.split(/[\\/]/).at(-1) || path}</strong>
                            <span>{language.t("orchestra.atlas.host.fullDestination")}</span>
                          </summary>
                          <AtlasIdentityValue label={path} value={path} sourcePath />
                        </details>
                      )}
                    </For>
                    <details class="ath-receipt-identities">
                      <summary>{language.t("orchestra.atlas.host.receiptIdentity")}</summary>
                      <AtlasIdentityValue
                        label={language.t("orchestra.atlas.host.operation")}
                        value={receipt().operationId}
                      />
                    </details>
                    <Show when={receipt().state === "delivered" && receipt().sessionId}>
                      {(session) => (
                        <Btn
                          label={language.t("orchestra.atlas.host.openSession")}
                          icon="arrow"
                          onClick={() => props.onOpenSession(session())}
                        />
                      )}
                    </Show>
                  </div>
                </section>
              )}
            </Show>
            <details class="ath-identities">
              <summary>
                {language.t("orchestra.atlas.host.provenance")}
                <Icon name="chev" />
              </summary>
              <dl>
                <dt>{language.t("orchestra.atlas.host.reading")}</dt>
                <dd>
                  <code>{draft().preview.manifestId}</code>
                </dd>
                <dt>{language.t("orchestra.atlas.host.governance")}</dt>
                <dd>
                  <code>{draft().preview.governanceManifestId}</code>
                </dd>
                <Show when={draft().preview.memoryManifestId}>
                  <dt>{language.t("orchestra.atlas.host.memory")}</dt>
                  <dd>
                    <code>{draft().preview.memoryManifestId}</code>
                  </dd>
                </Show>
                <Show when={draft().preview.origin.eventId}>
                  <dt>{language.t("orchestra.atlas.host.checkpoint")}</dt>
                  <dd>
                    <code>{draft().preview.origin.eventId}</code>
                  </dd>
                </Show>
                <Show when={draft().preview.origin.previousSessionId}>
                  <dt>{language.t("orchestra.atlas.host.previousSession")}</dt>
                  <dd>
                    <code>{draft().preview.origin.previousSessionId}</code>
                  </dd>
                </Show>
                <dt>{language.t("orchestra.atlas.host.operation")}</dt>
                <dd>
                  <code>{draft().operationId}</code>
                </dd>
              </dl>
              <For each={draft().preview.origin.contextRefs}>{(ref) => <code class="ath-reference">{ref}</code>}</For>
            </details>
          </>
        )}
      </Show>
      <div
        class="ath-discard"
        role="group"
        aria-label={language.t("orchestra.atlas.workspace.preparationDiscard")}
        aria-describedby={confirmed() ? discardNoteId : undefined}
      >
        <Show when={confirmed()}>
          <p class="ath-action-note" id={discardNoteId}>
            {language.t(
              state.draft?.receipt?.state === "materialized"
                ? "orchestra.atlas.host.discardFilesNote"
                : "orchestra.atlas.host.discardSessionNote",
            )}
          </p>
        </Show>
        <Btn
          label={language.t("orchestra.atlas.workspace.preparationDiscard")}
          disabled={state.executing || state.preparing || state.uncertain}
          onClick={() => {
            props.drafts.delete(state.activeKey)
            props.onDiscard()
          }}
        />
      </div>
    </section>
  )
}

function matchesPreparation(input: AtlasHostPrepareInput, preview: AtlasHostPreview) {
  if (
    preview.kind !== input.kind ||
    preview.manifestId !== input.expectedManifestId ||
    preview.target !== (input.kind === "resume" ? input.taskId : input.scope) ||
    preview.member !== (input.kind === "ownership" ? null : input.member)
  )
    return false
  if (input.kind !== "ownership" && preview.files.length > 0) return false
  if (input.kind !== "resume") return preview.mode === null
  if (preview.mode !== input.mode || preview.origin.taskId !== input.taskId || preview.origin.member !== input.member)
    return false
  if (input.mode === "current-memory") return preview.origin.eventId === null && preview.origin.attempt === null
  return (
    preview.origin.eventId === input.eventId &&
    preview.origin.previousSessionId !== null &&
    preview.origin.attempt !== null &&
    preview.origin.contextRefs.length > 0 &&
    (input.attempt === undefined || preview.origin.attempt === input.attempt) &&
    (input.previousSessionId === undefined || preview.origin.previousSessionId === input.previousSessionId)
  )
}

function matchesReceipt(intent: AtlasHostExecuteInput, preview: AtlasHostPreview, receipt: AtlasHostReceipt) {
  if (
    receipt.operationId !== intent.operationId ||
    receipt.preparedDigest !== intent.preparedDigest ||
    receipt.kind !== preview.kind
  )
    return false
  if (receipt.state === "delivered")
    return (
      intent.destination === "session" && !!receipt.sessionId && !!receipt.messageId && receipt.started === intent.start
    )
  if (receipt.state === "materialized")
    return (
      intent.destination === "worktree" &&
      !receipt.started &&
      receipt.paths.length === preview.files.length &&
      new Set(receipt.paths).size === receipt.paths.length &&
      preview.files.every((file) => receipt.paths.includes(file.path))
    )
  return true
}
