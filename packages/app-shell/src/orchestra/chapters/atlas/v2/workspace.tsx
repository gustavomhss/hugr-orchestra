import {
  createEffect,
  createMemo,
  createResource,
  For,
  Match,
  onCleanup,
  Show,
  Switch,
  type ParentProps,
} from "solid-js"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import { useServerSDK } from "@/context/server-sdk"
import { ServerConnection } from "@/context/server"
import { sessionHref } from "@/utils/session-route"
import type { AtlasHostPrepareInput } from "@orchestra/schema/atlas-host"
import type { AtlasReadManifest } from "@orchestra/schema/atlas-read"
import { useAtlas } from "../atlas-context"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import type { AtlasFact, AtlasModel } from "../atlas-model"
import type { AtlasOutput } from "../atlas-types"
import type { AtlasViewProps } from "../views"
import { AtlasExplorer } from "./explorer"
import { AtlasHomeWorkspace } from "./home-workspace"
import { AtlasFlowWorkspace } from "./flow-workspace"
import { AtlasProposalWorkspace } from "./proposal-workspace"
import { AtlasImpactWorkspace } from "./impact-workspace"
import { AtlasScreenWorkspace } from "./screen-workspace"
import { atlasSheetState, closeAtlasSheet, openAtlasSheet } from "../sheets/state"
import { AtlasOwnershipDocument } from "./ownership-document"
import { AtlasQueryWorkspace } from "./query-workspace"
import { createAtlasWorkspaceAPI } from "./workspace-api"
import type { ExplorerViewport } from "./exploration"
import { AtlasKnowledgeLibrary } from "./knowledge-library"
import { AtlasReviewWorkspace } from "./review-workspace"
import { AtlasMemoryWorkspace, type AtlasResumeSelection } from "./memory-workspace"
import { AtlasHostPreparation } from "./host-preparation"
import type { AtlasHostState } from "./host-execution-state"
import { AtlasActivityWorkspace } from "./activity-workspace"
import { AtlasOperationsWorkspace } from "./operations-workspace"

import { AtlasFactDetail } from "./fact-detail"
import { restoredPreparation } from "./host-restore"
import { AtlasSourceInspector } from "./source-inspector"
import { createWorkspaceModel, nativeOwnershipDocument } from "./model"
import { enterScope, investigationHref, investigationState, prepareContext, selectObject } from "./state"
import type { AtlasReadMode, AtlasReadView, AtlasSourceReference } from "./types"
import "./workspace.css"
import "./perspectives.css"

export default function AtlasWorkspace(props: AtlasViewProps & { active?: boolean; host: AtlasHostState }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const sdk = useSDK()
  const serverSDK = useServerSDK()
  const workspaceAPI = createAtlasWorkspaceAPI(sdk(), serverSDK().orchestra)
  const viewportCache = new Map<string, ExplorerViewport>()
  const retainedFacts = new Map<string, AtlasFact>()
  const model = createMemo(() => createWorkspaceModel(props.model, language.t))
  const context = createMemo(() => investigationState(props.route))
  const targetLabel = () =>
    context().preparationTarget === "."
      ? props.model.R.project
      : context().preparationTarget.split("/").filter(Boolean).at(-1) || context().preparationTarget
  const preparationLabel = () =>
    language.t(props.route.query.prepare ? "orchestra.atlas.workspace.preparationReopen" : "orchestra.atlas.v2.prepare")
  const spatial = createMemo(() => model()?.spatial(context().scope))
  const exploring = () => ["explore", "unit", "how", "architecture"].includes(props.route.view)
  const surface = () =>
    props.route.view === "how"
      ? "flows"
      : props.route.view === "architecture"
        ? "flows"
        : ["screens", "flows", "changes", "proposals"].includes(props.route.query.surface)
          ? props.route.query.surface
          : "map"
  function bindPerspectives(nav: HTMLElement) {
    const reveal = () => {
      const selected = nav.querySelector<HTMLElement>(`[data-atlas-perspective="${surface()}"]`)
      if (!selected || !nav.clientWidth) return
      const bounds = nav.getBoundingClientRect()
      const item = selected.getBoundingClientRect()
      const left = bounds.left + nav.clientLeft
      const right = left + nav.clientWidth
      const distance = item.left < left ? item.left - left : item.right > right ? item.right - right : 0
      // Move only this horizontal strip. Deep links and resizes must not move
      // the reading position or take focus from the user's current control.
      if (distance) nav.scrollBy({ left: distance, behavior: "instant" })
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(nav)
    createEffect(() => {
      for (const button of nav.children) observer.observe(button)
      reveal()
    })
    onCleanup(() => observer.disconnect())
  }
  const selectInMap = (id: string) =>
    atlas.go(investigationHref(props.route, "explore", { surface: "map", object: id }))
  const ownId = () => props.route.query.own ?? context().scope
  const ownScope = () => (props.route.view === "ownership" ? ownId() : undefined)
  const ownRequest = createMemo(() => {
    const scope = ownScope()
    return scope && model()?.nodes.has(scope) ? `${model()?.manifest.manifestId}\0${scope}` : undefined
  })
  const readOwn = async (key: string) => {
    const scope = key.slice(key.indexOf("\0") + 1)
    const result = await atlas.controller.own(scope === "." ? "" : scope)
    if (!result || result.state !== "ok" || result.readRefusal) {
      const error = new Error(language.t("orchestra.atlas.workspace.ownError"))
      console.error("Atlas ownership reading failed", error)
      throw error
    }
    return result
  }
  const [own, { refetch: refreshOwn }] = createResource(ownRequest, readOwn)
  const drafts = props.host.drafts
  const hostExecutions = props.host.executions
  const [hostActivity, { refetch: refreshHostActivity }] = createResource(
    () => props.active !== false && props.route.view === "activity",
    async () => {
      try {
        return await workspaceAPI.activity()
      } catch (error) {
        console.error("Atlas host activity unavailable", error)
        throw error
      }
    },
  )
  const openSession = (id: string) => atlas.go(sessionHref(ServerConnection.key(serverSDK().server), id))
  const [operation, { refetch: refreshOperation }] = createResource(
    () => (props.route.query.preparationOpen === "1" ? props.route.query.hostOperation : undefined),
    async (id) => {
      const cached = [...drafts.values()].find((draft) => draft.operationId === id && draft.intent && draft.receipt)
      if (cached?.intent && cached.receipt)
        return { state: "ok" as const, request: cached.intent, preview: cached.preview, receipt: cached.receipt }
      try {
        const value = await workspaceAPI.operation(id)
        const input = restoredPreparation(id, value)
        if (value.state === "ok" && input) {
          const known = [...drafts.values()].find(
            (draft) =>
              draft.operationId === id &&
              draft.preview.preparedDigest === value.preview.preparedDigest &&
              (draft.receipt?.state === "delivered" || draft.receipt?.state === "materialized"),
          )
          drafts.set(
            id,
            known ?? { input, preview: value.preview, receipt: value.receipt, intent: value.request, operationId: id },
          )
          hostExecutions.changed()
        }
        return value
      } catch (error) {
        console.error("Atlas operation could not be restored", error)
        throw error
      }
    },
  )
  const preparationInput = (): AtlasHostPrepareInput | undefined => {
    const query = props.route.query
    if (query.hostOperation) {
      const cached = drafts.get(query.hostOperation)
      if (cached?.intent) return cached.input
      if (operation.error || operation.loading) return
      const stored = operation()
      return stored ? restoredPreparation(query.hostOperation, stored) : undefined
    }
    const expectedManifestId = query.preparedRead ?? "unavailable"
    if (query.hostKind === "ownership") return { kind: "ownership", scope: query.prepare ?? ".", expectedManifestId }
    if (query.hostKind === "resume" && query.resumeMember && query.resumeTask)
      return {
        kind: "resume",
        mode: query.resumeMode === "current-memory" ? "current-memory" : "origin-bound",
        member: query.resumeMember,
        taskId: query.resumeTask,
        expectedManifestId,
        eventId: query.resumeEvent,
        previousSessionId: query.resumeSession,
      }
    if (query.hostKind === "resume") return
    return { kind: "context", scope: query.prepare ?? ".", member: "backend", expectedManifestId }
  }
  const resume = (selection: AtlasResumeSelection) => {
    rememberPanelOrigin()
    atlas.setQuery({
      hostKind: "resume",
      hostOperation: undefined,
      resumeMode: selection.mode,
      resumeMember: selection.member,
      resumeTask: selection.taskId,
      resumeEvent: selection.record?.eventId,
      resumeSession: selection.record?.previousSessionId,
      prepare: selection.taskId || selection.member,
      preparedRead: model()?.manifest.manifestId,
      preparationOpen: "1",
      source: undefined,
      fact: undefined,
    })
  }
  const publishOwnership = () => {
    rememberPanelOrigin()
    atlas.setQuery({
      hostKind: "ownership",
      hostOperation: undefined,
      prepare: ownId(),
      preparedRead: model()?.manifest.manifestId,
      preparationOpen: "1",
      source: undefined,
      fact: undefined,
    })
  }
  const reading = {
    sequence: 0,
    factModel: undefined as AtlasModel | undefined,
  }
  const manifests = new Map<string, AtlasReadManifest>()
  const focus = {
    workspace: undefined as HTMLElement | undefined,
    opener: undefined as HTMLElement | undefined,
    heading: undefined as HTMLElement | undefined,
    origin: undefined as { main: HTMLElement; top: number; place: string } | undefined,
    identity: undefined as string | undefined,
    sequence: 0,
    restore: false,
  }
  onCleanup(() => {
    reading.sequence++
    focus.sequence++
  })
  createEffect(() => {
    const manifest = model()?.manifest
    if (!manifest) return
    manifests.set(manifest.manifestId, manifest)
    if (manifests.size > 8) manifests.delete(manifests.keys().next().value!)
  })
  createEffect(() => {
    if (props.active === false) return
    const labels = {
      overview: "orchestra.atlas.v2.nav.home",
      explore: "orchestra.atlas.v2.explore",
      unit: "orchestra.atlas.v2.explore",
      fact: "orchestra.atlas.workspace.facts",
      facts: "orchestra.atlas.workspace.facts",
      ownership: "orchestra.atlas.v2.ownership",
      queries: "orchestra.atlas.v2.queries",
      review: "orchestra.atlas.v2.nav.review",
      memory: "orchestra.atlas.v2.nav.memory",
      activity: "orchestra.atlas.v2.nav.activity",
      genesis: "orchestra.atlas.workspace.operations",
      how: "orchestra.atlas.narrative.surface.flows",
      architecture: "orchestra.atlas.narrative.surface.flows",
    } as const
    atlas.crumbs([language.t(labels[props.route.view]), ...(context().scope === "." ? [] : [context().scope])])
  })
  const selectedFactModel = () => {
    const id = props.route.query.factRead
    if (reading.factModel && reading.factModel.R.readManifest?.manifestId === id) return reading.factModel
    return !id || id === props.model.R.readManifest?.manifestId ? props.model : undefined
  }
  const selectedFact = () =>
    props.route.query.fact
      ? (retainedFacts.get(`${props.route.query.factRead}\0${props.route.query.fact}`) ??
        selectedFactModel()?.byKey[props.route.query.fact])
      : undefined
  const selectedSource = (): AtlasSourceReference | undefined => {
    const query = props.route.query
    if (!query.source) return
    const kind = ["code", "knowledge", "ownership", "policy", "manifest"].find((value) => value === query.sourceKind)
    return {
      id: query.source,
      label: query.sourceLabel ?? query.sourcePath ?? query.source,
      path: query.sourcePath,
      revision: query.sourceRevision,
      manifestId: query.sourceRead,
      kind: kind as AtlasSourceReference["kind"],
    }
  }
  const selectedManifest = () => manifests.get(selectedSource()?.manifestId ?? "")
  const preparationOpen = () => props.route.query.preparationOpen === "1" && !!props.route.query.prepare
  const panelIdentity = createMemo(() => {
    const query = props.route.query
    if (query.fact) return JSON.stringify(["fact", query.fact, query.factRead])
    const source = selectedSource()
    if (source)
      return JSON.stringify(["source", source.id, source.path, source.kind, source.manifestId, source.revision])
    if (preparationOpen())
      return JSON.stringify([
        "preparation",
        query.prepare,
        query.preparedRead,
        query.hostKind,
        query.hostOperation,
        query.resumeMode,
        query.resumeMember,
        query.resumeTask,
        query.resumeEvent,
        query.resumeSession,
      ])
  })
  const panel = () => !!panelIdentity()
  const panelPlace = () =>
    JSON.stringify([
      props.route.view,
      props.route.param,
      props.route.query.scope,
      props.route.query.own,
      props.route.query.surface,
    ])
  function rememberPanelOrigin() {
    if (panel()) return
    focus.opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    const main = focus.workspace?.closest<HTMLElement>(".atw-main")
    focus.origin = main ? { main, top: main.scrollTop, place: panelPlace() } : undefined
  }
  function mainViewport(element: HTMLElement) {
    const main = element.closest<HTMLElement>(".atw-main")
    if (!main || !element.getClientRects().length) return
    const bounds = main.getBoundingClientRect()
    const bar = focus.workspace?.querySelector<HTMLElement>(":scope > .atw-investigation-bar")
    const top = Math.max(
      bounds.top,
      bar?.contains(element) ? bounds.top : (bar?.getBoundingClientRect().bottom ?? 0),
      0,
    )
    const bottom = Math.min(bounds.bottom, window.innerHeight)
    return { main, top, bottom }
  }
  function revealInMain(element: HTMLElement, alignStart = false) {
    const area = mainViewport(element)
    if (!area) return
    const target = element.getBoundingClientRect()
    if (alignStart || target.top < area.top || target.bottom > area.bottom)
      area.main.scrollBy({ top: target.top - area.top, behavior: "instant" })
  }
  function fitPanel(header: HTMLElement) {
    const area = mainViewport(header)
    const panel = header.closest<HTMLElement>(".atw-inspector")
    if (!area || !panel) return
    const style = getComputedStyle(panel)
    const border = (parseFloat(style.borderBlockStartWidth) || 0) + (parseFloat(style.borderBlockEndWidth) || 0)
    const bounds = header.getBoundingClientRect()
    const height = Math.max(0, area.bottom - Math.max(area.top, bounds.top) - bounds.height - border)
    panel.style.setProperty("--atw-panel-body-limit", `${height}px`)
  }
  function bindPanel(panel: HTMLElement) {
    let connected = true
    const update = () => {
      const header = panel.querySelector<HTMLElement>(".atw-panel-head")
      if (!connected || !panel.isConnected || !header) return
      revealInMain(header, getComputedStyle(panel).position === "static")
      fitPanel(header)
    }
    const observer = new ResizeObserver(update)
    queueMicrotask(() => {
      if (!connected || !panel.isConnected) return
      for (const element of [
        panel.closest<HTMLElement>(".atw-main"),
        focus.workspace?.querySelector<HTMLElement>(":scope > .atw-investigation-bar"),
        panel.querySelector<HTMLElement>(".atw-panel-head"),
      ])
        if (element) observer.observe(element)
      update()
    })
    onCleanup(() => {
      connected = false
      observer.disconnect()
    })
  }
  createEffect(() => {
    const identity = panelIdentity()
    const changed = identity !== focus.identity
    focus.identity = identity
    const sequence = ++focus.sequence
    if (props.active === false) return
    if (identity)
      return queueMicrotask(() => {
        if (sequence !== focus.sequence || !focus.heading?.isConnected) return
        focus.heading.focus({ preventScroll: true })
        const header = focus.heading.closest<HTMLElement>(".atw-panel-head")
        if (header) {
          const body = header.parentElement?.querySelector<HTMLElement>(".atw-panel-body")
          if (changed && body) body.scrollTop = 0
          revealInMain(header, getComputedStyle(header.parentElement!).position === "static")
          fitPanel(header)
        }
      })
    if (!focus.restore) {
      focus.origin = undefined
      focus.opener = undefined
      return
    }
    focus.restore = false
    const origin = focus.origin
    focus.origin = undefined
    queueMicrotask(() => {
      if (sequence !== focus.sequence || panel()) return
      const samePlace = !origin || origin.place === panelPlace()
      if (samePlace && origin?.main.isConnected) origin.main.scrollTo({ top: origin.top, behavior: "instant" })
      const selected = focus.workspace?.querySelector<HTMLElement>(
        `[data-node-id="${CSS.escape(context().selectedId ?? "")}"] .atv-node-select`,
      )
      const opener =
        samePlace && focus.opener?.isConnected && focus.opener.getClientRects().length ? focus.opener : undefined
      const element = opener ?? selected ?? focus.workspace?.closest<HTMLElement>(".atw-main")
      focus.opener = undefined
      element?.focus({ preventScroll: true })
      if (element && !element.matches(".atw-main")) revealInMain(element)
    })
  })
  const openFact = (key: string, observed = props.model) => {
    rememberPanelOrigin()
    reading.factModel = observed
    atlas.setQuery({
      fact: key,
      factRead: observed.R.readManifest?.manifestId,
      source: undefined,
      preparationOpen: undefined,
    })
  }
  const openSource = (source: AtlasSourceReference) => {
    rememberPanelOrigin()
    atlas.setQuery({
      source: source.id,
      sourceLabel: source.label,
      sourcePath: source.path,
      sourceRevision: source.revision,
      sourceRead: source.manifestId,
      sourceKind: source.kind,
      fact: undefined,
      preparationOpen: undefined,
    })
  }
  const closePanel = () => {
    focus.restore = true
    atlas.setQuery({
      source: undefined,
      sourceLabel: undefined,
      sourcePath: undefined,
      sourceRevision: undefined,
      sourceRead: undefined,
      sourceKind: undefined,
      fact: undefined,
      factRead: undefined,
      preparationOpen: undefined,
    })
  }
  const back = () => atlas.go(investigationHref(props.route, "explore"))
  const openOwnership = (id: string) => atlas.go(investigationHref(props.route, "ownership", { own: id }))
  const prepare = () => {
    rememberPanelOrigin()
    atlas.go(prepareContext(props.route, model()?.manifest.manifestId))
  }
  const ask = (id: string, mode: AtlasReadMode = "facts") =>
    atlas.go(
      investigationHref(props.route, "queries", {
        queryScope: id,
        mode,
        saved: undefined,
        execution: undefined,
        ...(mode === "dependents" ? { impact: id } : {}),
      }),
    )
  createEffect(() => {
    if (props.active === false) return
    const sheet = atlasSheetState.sheet
    if (!sheet) return
    if (sheet.kind === "republish") {
      closeAtlasSheet()
      publishOwnership()
    }
    if (sheet.kind === "respawn") {
      closeAtlasSheet()
      atlas.go(investigationHref(props.route, "memory", {}, sheet.member + "/task/" + sheet.unit))
    }
    if (sheet.kind === "verify") {
      closeAtlasSheet()
      ask(sheet.scope || ".", "verify")
    }
    if (sheet.kind === "promote-all") {
      closeAtlasSheet()
      atlas.go(investigationHref(props.route, "review", { tab: "promote" }))
    }
  })
  const currentDocument = createMemo(() => {
    if (own.error) return
    const result = own()
    if (result?.scope !== (ownId() === "." ? "" : ownId())) return
    return nativeOwnershipDocument(result, props.model)
  })
  const ownRead = (): AtlasReadView => ({
    consistency: "unknown",
    coverage: { classification: "unknown", summary: language.t("orchestra.atlas.workspace.ownUnbound"), details: [] },
    sources: currentDocument()?.source ? [currentDocument()!.source!] : [],
  })

  return (
    <Show
      when={model()}
      fallback={
        <section class="atw-unavailable" role="status">
          <Icon name="atlas" />
          <h1>{language.t("orchestra.atlas.v2.explore")}</h1>
          <p>{language.t("orchestra.atlas.workspace.noCatalog")}</p>
          <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => atlas.refresh()} />
        </section>
      }
    >
      {(current) => (
        <div
          ref={(element) => (focus.workspace = element)}
          class="atw-workspace"
          data-atlas-experience="2"
          data-manifest-id={current().manifest.manifestId}
        >
          <header class="atw-investigation-bar">
            <div class="atw-project">
              <Icon name="atlas" />
              <strong title={props.model.R.project}>{props.model.R.project}</strong>
              <span class="atw-divider" />
              <code title={current().manifest.code?.revision ?? undefined}>
                {current().manifest.code?.revision?.slice(0, 8) ?? language.t("orchestra.atlas.workspace.unknown")}
              </code>
            </div>
            <div class="atw-target">
              <span>{language.t("orchestra.atlas.v2.prepare.target")}</span>
              <code title={context().preparationTarget}>
                {context().preparationTarget === "." ? props.model.R.project : context().preparationTarget}
              </code>
            </div>
            <details
              class="atw-context-compact"
              onFocusOut={(event) => {
                if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
                event.currentTarget.open = false
              }}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return
                event.preventDefault()
                event.stopPropagation()
                event.currentTarget.open = false
                event.currentTarget.querySelector("summary")?.focus()
              }}
            >
              <summary>
                <span class="atw-context-labels">
                  <strong>{props.model.R.project}</strong>
                  <span class="atw-context-target">
                    <span>{language.t("orchestra.atlas.v2.prepare.target")}</span>
                    <code>{targetLabel()}</code>
                  </span>
                </span>
                <Icon name="chev" />
              </summary>
              <dl class="atw-context-details" tabindex="0">
                <div>
                  <dt>{language.t("command.category.project")}</dt>
                  <dd>{props.model.R.project}</dd>
                </div>
                <div>
                  <dt>{language.t("orchestra.atlas.v2.scope")}</dt>
                  <dd>
                    <code>{context().scope}</code>
                  </dd>
                </div>
                <div>
                  <dt>{language.t("orchestra.atlas.v2.prepare.target")}</dt>
                  <dd>
                    <code>{context().preparationTarget}</code>
                  </dd>
                </div>
                <div>
                  <dt>{language.t("orchestra.atlas.v2.read.revision")}</dt>
                  <dd>
                    <code>{current().manifest.code?.revision ?? language.t("orchestra.atlas.workspace.unknown")}</code>
                  </dd>
                </div>
              </dl>
            </details>
            <button
              type="button"
              class="mx-btn primary atw-prepare"
              aria-label={preparationLabel()}
              title={language.t("orchestra.atlas.v2.prepare.for", { name: context().preparationTarget })}
              disabled={!current().nodes.has(context().preparationTarget)}
              onClick={prepare}
            >
              <Icon name="stack" />
              <span class="atw-prepare-label">{preparationLabel()}</span>
              <span class="atw-prepare-label-compact" aria-hidden="true">
                {language.t(
                  props.route.query.prepare
                    ? "orchestra.atlas.workspace.preparationReopen"
                    : "orchestra.atlas.host.stage.prepare",
                )}
              </span>
            </button>
            <Show when={props.route.query.flow && !(exploring() && surface() === "flows")}>
              <Btn
                icon="workflow"
                label={language.t("orchestra.atlas.narrative.resumeFlow")}
                onClick={() => atlas.go(investigationHref(props.route, "explore", { surface: "flows" }))}
              />
            </Show>
          </header>
          <div class="atw-layout" classList={{ "has-panel": panel() }}>
            <div class="atw-content">
              <Show when={exploring()}>
                <nav
                  ref={bindPerspectives}
                  class="atw-perspectives"
                  aria-label={language.t("orchestra.atlas.narrative.surfaceLabel")}
                >
                  <For each={["map", "screens", "flows", "changes", "proposals"] as const}>
                    {(id) => (
                      <button
                        type="button"
                        data-atlas-perspective={id}
                        aria-current={surface() === id ? "page" : undefined}
                        onClick={() => atlas.go(investigationHref(props.route, "explore", { surface: id }))}
                      >
                        {language.t(`orchestra.atlas.narrative.surface.${id}`)}
                      </button>
                    )}
                  </For>
                </nav>
              </Show>
              <RetainedWorkspace active={props.active !== false && props.route.view === "overview"}>
                <AtlasHomeWorkspace
                  active={props.active !== false && props.route.view === "overview"}
                  model={props.model}
                  route={props.route}
                  workspace={current()}
                  api={workspaceAPI}
                />
              </RetainedWorkspace>
              <RetainedWorkspace active={props.active !== false && props.route.view === "genesis"}>
                <AtlasOperationsWorkspace
                  active={props.active !== false && props.route.view === "genesis"}
                  model={props.model}
                  route={props.route}
                />
              </RetainedWorkspace>
              <RetainedWorkspace active={props.active !== false && exploring() && surface() === "flows"}>
                <AtlasFlowWorkspace
                  active={props.active !== false && exploring() && surface() === "flows"}
                  route={props.route}
                  workspace={current()}
                  api={workspaceAPI}
                  onSelect={selectInMap}
                  onOpenSource={openSource}
                />
              </RetainedWorkspace>
              <RetainedWorkspace active={props.active !== false && exploring() && surface() === "proposals"}>
                <AtlasProposalWorkspace
                  active={props.active !== false && exploring() && surface() === "proposals"}
                  route={props.route}
                  workspace={current()}
                  api={workspaceAPI}
                  onSelect={selectInMap}
                  onOpenSource={openSource}
                />
              </RetainedWorkspace>
              <RetainedWorkspace active={props.active !== false && exploring() && surface() === "changes"}>
                <AtlasImpactWorkspace
                  active={props.active !== false && exploring() && surface() === "changes"}
                  route={props.route}
                  workspace={current()}
                  api={workspaceAPI}
                  onSelect={selectInMap}
                  onOpenSource={openSource}
                  onRead={(manifest) => manifests.set(manifest.manifestId, manifest)}
                />
              </RetainedWorkspace>
              <RetainedWorkspace active={props.active !== false && exploring() && surface() === "screens"}>
                <AtlasScreenWorkspace
                  active={props.active !== false && exploring() && surface() === "screens"}
                  model={props.model}
                  route={props.route}
                  workspace={current()}
                  api={workspaceAPI}
                  onSelect={selectInMap}
                  onOpenSource={openSource}
                  onOwnership={openOwnership}
                  onQuery={ask}
                />
              </RetainedWorkspace>
              <RetainedWorkspace active={props.route.view === "queries" && props.active !== false}>
                <AtlasQueryWorkspace
                  active={props.route.view === "queries" && props.active !== false}
                  route={props.route}
                  model={props.model}
                  workspace={current()}
                  api={workspaceAPI}
                  onOpenFlow={(id) =>
                    atlas.go(investigationHref(props.route, "explore", { surface: "flows", flow: id, step: undefined }))
                  }
                  onRead={(result) => manifests.set(result.manifest.manifestId, result.manifest)}
                  onOpenFact={(fact, result) => {
                    rememberPanelOrigin()
                    retainedFacts.set(`${result.manifest.manifestId}\0${fact.key}`, fact)
                    if (retainedFacts.size > 200) retainedFacts.delete(retainedFacts.keys().next().value!)
                    atlas.setQuery({
                      fact: fact.key,
                      factRead: result.manifest.manifestId,
                      source: undefined,
                      preparationOpen: undefined,
                    })
                  }}
                  onOpenSource={openSource}
                  onSelect={selectInMap}
                />
              </RetainedWorkspace>
              <Switch
                fallback={
                  <section class="atw-unavailable" role="status">
                    <p>{language.t("orchestra.atlas.workspace.unavailableScope")}</p>
                    <Btn
                      label={language.t("orchestra.atlas.workspace.repository")}
                      onClick={() => atlas.go(enterScope(props.route, "."))}
                    />
                  </section>
                }
              >
                <Match when={props.route.view === "ownership" && current().spatial(ownId())}>
                  {(owned) => (
                    <>
                      <Show when={own.error}>
                        <p class="atw-error" role="alert">
                          {language.t("orchestra.atlas.workspace.ownError")}
                          <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refreshOwn()} />
                        </p>
                      </Show>
                      <Show when={own.loading}>
                        <p class="atw-status" role="status">
                          {language.t("orchestra.atlas.v2.read.loading")}
                        </p>
                      </Show>
                      <AtlasOwnershipDocument
                        scope={owned().scope}
                        {...current().ownership(ownId())}
                        onPublish={publishOwnership}
                        onManage={
                          props.model.writable()
                            ? () =>
                                openAtlasSheet({
                                  kind: "territory",
                                  unit: ownId() === "." ? "(root)" : ownId(),
                                  globs: [
                                    ownId() === "." ? "**" : owned().scope.kind === "file" ? ownId() : `${ownId()}/**`,
                                  ],
                                })
                            : undefined
                        }
                        document={currentDocument()}
                        publication={{ state: "unknown" }}
                        delivery={{ state: "unknown" }}
                        consumers={owned().consumers}
                        dependencies={owned().dependencies}
                        read={ownRead()}
                        onBack={() => back()}
                        onOpenFact={openFact}
                        onOpenSource={openSource}
                        onSelect={selectInMap}
                      />
                    </>
                  )}
                </Match>
                <Match
                  when={
                    props.route.view === "queries" ||
                    props.route.view === "overview" ||
                    (exploring() && surface() !== "map")
                  }
                >
                  <></>
                </Match>
                <Match when={props.route.view === "facts"}>
                  <AtlasKnowledgeLibrary
                    model={props.model}
                    route={props.route}
                    onOpenFact={openFact}
                    onOpenSource={openSource}
                    onSelect={selectInMap}
                  />
                </Match>
                <Match when={props.route.view === "review"}>
                  <AtlasReviewWorkspace
                    model={props.model}
                    route={props.route}
                    onOpenFact={openFact}
                    onOpenSource={openSource}
                    onSelect={selectInMap}
                  />
                </Match>
                <Match when={props.route.view === "memory"}>
                  <AtlasMemoryWorkspace
                    onResume={resume}
                    model={props.model}
                    route={props.route}
                    onOpenFact={openFact}
                    onOpenSource={openSource}
                    onSelect={selectInMap}
                  />
                </Match>
                <Match when={props.route.view === "activity"}>
                  <AtlasActivityWorkspace
                    receipts={!hostActivity.error ? hostActivity()?.receipts : undefined}
                    receiptsAvailable={!hostActivity.error && !!hostActivity()}
                    loading={hostActivity.loading}
                    error={hostActivity.error ? language.t("orchestra.atlas.host.activityError") : undefined}
                    onRetry={() => void refreshHostActivity()}
                    onOpenSession={openSession}
                    onOpenOperation={(id) => {
                      rememberPanelOrigin()
                      atlas.setQuery({
                        hostOperation: id,
                        prepare: `operation:${id}`,
                        preparationOpen: "1",
                        source: undefined,
                        fact: undefined,
                      })
                    }}
                    model={props.model}
                    route={props.route}
                    onOpenFact={openFact}
                    onOpenSource={openSource}
                  />
                </Match>
                <Match when={props.route.view === "genesis"}>{null}</Match>
                <Match when={props.route.view === "fact" && props.model.byKey[props.route.param]}>
                  {(fact) => (
                    <section class="atlas-v2">
                      <AtlasFactDetail
                        fact={fact()}
                        manifestId={current().manifest.manifestId}
                        onOpenSource={openSource}
                        onOpenFact={openFact}
                        onOpenObject={selectInMap}
                      />
                    </section>
                  )}
                </Match>
                <Match when={spatial()}>
                  {(space) => (
                    <AtlasExplorer
                      {...space()}
                      catalogNodes={[...current().nodes.values()]}
                      catalogEdges={current().catalog.edges}
                      getDetail={current().detail}
                      viewportCache={viewportCache}
                      relationSelection={props.route.query.relation}
                      onSelectRelation={(id) => atlas.setQuery({ relation: id, object: undefined })}
                      detailLevel={
                        props.route.query.mapDetail === "overview"
                          ? "overview"
                          : props.route.query.mapDetail === "detail"
                            ? "detail"
                            : "standard"
                      }
                      onChangeDetailLevel={(level) => atlas.setQuery({ mapDetail: level }, true)}
                      selection={panel() ? undefined : current().detail(context().selectedId ?? "")}
                      loading={atlas.controller.state.loading}
                      error={atlas.controller.state.error}
                      preparationTarget={current().nodes.get(context().preparationTarget)}
                      impactOrigin={current().nodes.get(context().impactOrigin ?? "")}
                      filter={props.route.query.mapFilter ?? ""}
                      presentation={props.route.query.mapMode === "list" ? "list" : "map"}
                      onChangeFilter={(filter) => atlas.setQuery({ mapFilter: filter }, true)}
                      onChangePresentation={(presentation) => atlas.setQuery({ mapMode: presentation })}
                      onSelect={(id) => atlas.go(selectObject(props.route, id))}
                      onDrill={(id) => atlas.go(enterScope(props.route, id))}
                      onClearSelection={() => atlas.go(selectObject(props.route, undefined))}
                      onBack={
                        space().breadcrumbs.length > 1
                          ? () =>
                              atlas.go(enterScope(props.route, space().breadcrumbs[space().breadcrumbs.length - 2].id))
                          : undefined
                      }
                      onRetry={atlas.refresh}
                      onOpenFact={openFact}
                      onOpenOwnership={openOwnership}
                      onOpenSource={openSource}
                      onPrepare={prepare}
                      onSetPreparationTarget={(id) => atlas.setQuery({ target: id })}
                      onInvestigateImpact={(id) => ask(id, "dependents")}
                      onAsk={(id) => ask(id)}
                    />
                  )}
                </Match>
              </Switch>
            </div>
            <Show when={panel()}>
              <aside
                ref={bindPanel}
                class="atw-inspector"
                aria-label={language.t("orchestra.atlas.v2.inspector")}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return
                  event.preventDefault()
                  event.stopPropagation()
                  closePanel()
                }}
              >
                <header class="atw-panel-head">
                  <strong ref={(element) => (focus.heading = element)} tabindex="-1">
                    {language.t(
                      preparationOpen()
                        ? "orchestra.atlas.workspace.preparation"
                        : selectedFact()
                          ? "orchestra.atlas.workspace.facts"
                          : "orchestra.atlas.workspace.source",
                    )}
                  </strong>
                  <Btn icon="close" ariaLabel={language.t("orchestra.atlas.workspace.close")} onClick={closePanel} />
                </header>
                <div class="atw-panel-body">
                  <Show when={props.route.query.fact}>
                    <Show
                      when={selectedFact()}
                      fallback={<p class="atw-note">{language.t("orchestra.atlas.workspace.referenceMissing")}</p>}
                    >
                      {(fact) => (
                        <AtlasFactDetail
                          fact={fact()}
                          onOpenFact={openFact}
                          manifestId={props.route.query.factRead ?? current().manifest.manifestId}
                          onOpenSource={openSource}
                          onOpenObject={selectInMap}
                        />
                      )}
                    </Show>
                  </Show>
                  <Show when={selectedSource()}>
                    {(source) => <AtlasSourceInspector source={source()} manifest={selectedManifest()} />}
                  </Show>
                  <Show when={preparationOpen() && props.route.query.prepare}>
                    <Show
                      when={preparationInput()}
                      fallback={
                        <div class="ath-notice">
                          <p role="status">
                            {language.t(
                              operation.loading
                                ? "orchestra.atlas.v2.read.loading"
                                : "orchestra.atlas.host.operationUnavailable",
                            )}
                          </p>
                          <Show when={props.route.query.hostOperation && !operation.loading}>
                            <Btn
                              label={language.t("orchestra.atlas.v2.retry")}
                              onClick={() => void refreshOperation()}
                            />
                          </Show>
                        </div>
                      }
                    >
                      {(input) => (
                        <AtlasHostPreparation
                          input={input()}
                          operationId={props.route.query.hostOperation}
                          currentManifestId={current().manifest.manifestId}
                          drafts={drafts}
                          executions={hostExecutions}
                          api={workspaceAPI}
                          onOpenSession={openSession}
                          onOperation={(id) => atlas.setQuery({ hostOperation: id }, true)}
                          onRefreshReading={() => atlas.setQuery({ preparedRead: current().manifest.manifestId })}
                          onExecuted={() => {
                            if (props.route.view === "activity") void refreshHostActivity()
                            atlas.refresh()
                          }}
                          onDiscard={() =>
                            atlas.setQuery({
                              prepare: undefined,
                              preparedRead: undefined,
                              preparationOpen: undefined,
                              hostKind: undefined,
                              hostOperation: undefined,
                              resumeMode: undefined,
                              resumeMember: undefined,
                              resumeTask: undefined,
                              resumeEvent: undefined,
                              resumeSession: undefined,
                            })
                          }
                        />
                      )}
                    </Show>
                  </Show>
                </div>
              </aside>
            </Show>
          </div>
        </div>
      )}
    </Show>
  )
}

// Defer never-visited surfaces, then retain their state when navigation hides them.
function RetainedWorkspace(props: ParentProps<{ active: boolean }>) {
  const mounted = createMemo<boolean>((previous) => previous || props.active, false)
  return <Show when={mounted()}>{props.children}</Show>
}
