import { createEffect, createMemo, createResource, createUniqueId, For, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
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
import { atlasHref, parseAtlasRoute, type AtlasRoute } from "../atlas-route"
import type { AtlasViewProps } from "../views"
import { atlasSheetState, closeAtlasSheet } from "../sheets/state"
import { createAtlasWorkspaceAPI } from "./workspace-api"
import type { ExplorerReaderState, ExplorerViewport } from "./exploration"
import type { AtlasResumeSelection } from "./memory-workspace"
import { AtlasHostPreparation } from "./host-preparation"
import type { AtlasHostState } from "./host-execution-state"

import { AtlasFactDetail } from "./fact-detail"
import { restoredPreparation } from "./host-restore"
import { AtlasSourceInspector } from "./source-inspector"
import { createWorkspaceModel, nativeOwnershipDocument } from "./model"
import { enterScope, investigationHref, investigationState, prepareContext, replaceExplorerSelection, selectObject } from "./state"
import { nodeIcon, ReadContext } from "./read-context"
import type { AtlasReadMode, AtlasReadView, AtlasSourceReference } from "./types"
import { AtlasWorkspaceContent } from "./workspace-content"
import { queryFacts } from "./query-data"
import { atlasObjectLocation } from "./reading-location"
import { captureWorkspaceScroll, createWorkspacePanelFocus, createWorkspacePanelFocusState, workspaceFocusSelector } from "./workspace-panel-focus"
import "./workspace.css"
import "./perspectives.css"

export default function AtlasWorkspace(props: AtlasViewProps & { active?: boolean; host: AtlasHostState }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const preparationPurposeId = createUniqueId()
  const sdk = useSDK()
  const serverSDK = useServerSDK()
  const workspaceAPI = createAtlasWorkspaceAPI(sdk(), serverSDK().orchestra)
  const viewportCache = new Map<string, ExplorerViewport>()
  const readerStateCache = new Map<string, ExplorerReaderState>()
  const retainedFacts = new Map<string, AtlasFact>()
  const model = createMemo(() => createWorkspaceModel(props.model, language.t))
  const context = createMemo(() => investigationState(props.route))
  const scope = createMemo(() => context().scope)
  const objectName = (id: string) => model()?.nodes.get(id)?.title ??
    (id === "." ? props.model.R.project : id.split("/").filter(Boolean).at(-1) || id)
  const previewTarget = () => {
    const input = preparationInput()
    return input ? input.kind === "resume" ? input.taskId : input.scope : props.route.query.prepare
  }
  const preparationNames = () => {
    const preview = previewTarget()
    const target = context().preparationTarget
    const names = { preview: preview ? objectName(preview) : "", target: objectName(target), ambiguous: false }
    if (!preview || preview === target || names.preview !== names.target) return names
    const previewPath = preview.split("/").filter(Boolean)
    const targetPath = target.split("/").filter(Boolean)
    const length = Array.from({ length: Math.max(previewPath.length, targetPath.length) }, (_, index) => index + 1)
      .find((length) => previewPath.slice(-length).join("/") !== targetPath.slice(-length).join("/"))
    return {
      preview: length ? previewPath.slice(-length).join("/") : preview,
      target: length ? targetPath.slice(-length).join("/") : target,
      ambiguous: true,
    }
  }
  const targetLabel = () => preparationNames().target
  const preparationLabel = () =>
    props.route.query.prepare
      ? language.t("orchestra.atlas.workspace.preparationContinue", { name: preparationNames().preview })
      : language.t("orchestra.atlas.v2.prepare")
  const preparationActionLabel = () => {
    const preview = previewTarget()
    return preview && props.route.query.prepare && preparationNames().ambiguous
      ? language.t("orchestra.atlas.workspace.preparationContinue", { name: preview }) : preparationLabel()
  }
  const spatial = createMemo(() => model()?.spatial(scope()))
  const exploring = () => ["explore", "unit", "how", "architecture"].includes(props.route.view)
  const surface = () =>
    props.route.view === "how" || props.route.view === "architecture"
      ? "flows"
      : (["map", "knowledge", "screens", "flows", "changes", "proposals"] as const).find(
          (value) => value === props.route.query.surface,
        ) ?? (props.route.query.corpus === "genesis" ? "knowledge" : "map")
  const mapCanvas = () => exploring() && surface() === "map" && props.route.query.mapMode !== "list"
  const ownId = () => props.route.query.own ?? context().scope
  const ownScope = () => (props.route.view === "ownership" ? ownId() : undefined)
  const ownRequest = createMemo(() => {
    const scope = ownScope()
    return scope && model()?.nodes.has(scope) ? `${model()?.manifest.manifestId}\0${scope}` : undefined
  })
  const readOwn = async (key: string) => {
    const scope = key.slice(key.indexOf("\0") + 1)
    const result = await atlas.controller.own(scope === "." ? "" : scope)
    if (!result || result.state !== "ok") {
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
  const operationReads = { generation: 0 }
  const [operationObservation, setOperationObservation] = createStore({ id: "", generation: 0, pendingAtStart: false })
  const [operation, { refetch: refreshOperation }] = createResource(
    () => (props.route.query.preparationOpen === "1" ? props.route.query.hostOperation : undefined),
    async (id) => {
      const generation = ++operationReads.generation
      const pendingAtStart = hostExecutions.pending(id)
      try {
        const cached = [...drafts.values()].find((draft) => draft.operationId === id && draft.intent)
        if (cached?.intent && (cached.receipt?.state === "delivered" || cached.receipt?.state === "materialized"))
          return { state: "ok" as const, request: cached.intent, preview: cached.preview, receipt: cached.receipt }
        const value = await workspaceAPI.operation(id)
        const input = restoredPreparation(id, value)
        if (value.state === "ok" && input) {
          if (
            cached?.intent &&
            (cached.preview.preparedDigest !== value.preview.preparedDigest ||
              cached.intent.destination !== value.request.destination ||
              cached.intent.start !== value.request.start ||
              cached.intent.model?.providerID !== value.request.model?.providerID ||
              cached.intent.model?.id !== value.request.model?.id)
          ) throw new Error("Atlas restored operation differs from its retained intent")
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
      } finally {
        // Only the active fetch may describe its result. A previous operation or retry cannot change
        // whether the current observation began before the host had admitted its execution.
        if (generation === operationReads.generation) setOperationObservation({ id, generation, pendingAtStart })
      }
    },
  )
  const retainedOperationUnavailable = () => {
    hostExecutions.version()
    const id = props.route.query.hostOperation
    const draft = id ? drafts.get(id) : undefined
    // A pending admission and a local refusal have no host receipt to recover. A later failed read cannot
    // downgrade a success that arrived through the execution response while that read was in flight.
    if (
      !id || !draft?.intent || draft.rejection || hostExecutions.pending(id) || operation.loading ||
      operationObservation.id !== id || operationObservation.generation !== operationReads.generation ||
      operationObservation.pendingAtStart ||
      draft.receipt?.state === "delivered" || draft.receipt?.state === "materialized"
    ) return false
    if (operation.error) return true
    const value = operation()
    return !!value && !restoredPreparation(id, value)
  }
  const preparationInput = (): AtlasHostPrepareInput | undefined => {
    const query = props.route.query
    if (query.hostOperation) {
      const cached = drafts.get(query.hostOperation)
      // Browser history can retain the ID of an attempt rejected while another operation was open.
      // Its local preview and refusal remain usable even though no host receipt was persisted.
      if (cached?.intent || cached?.rejection) return cached.input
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
  const preparationTitle = () => {
    // A restored operation owns its type; hostKind may still describe an earlier URL selection.
    const input = preparationInput()
    return input?.kind === "ownership"
      ? "orchestra.atlas.knowledge.operationOwnership"
      : input
        ? "orchestra.atlas.workspace.preparation"
        : "orchestra.atlas.host.openOperation"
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
  const focus = createWorkspacePanelFocusState()
  const lifecycle = { active: true }
  onCleanup(() => {
    lifecycle.active = false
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
    if (props.active === false || props.route.query.factRead || (props.route.view !== "fact" && !props.route.query.fact)) return
    const manifestId = props.model.R.readManifest?.manifestId
    // A direct fact page or legacy inspector is bound once. A later refresh must not silently
    // replace its reading when returning from the source inspector.
    if (manifestId) atlas.setQuery({ factRead: manifestId }, true)
  })
  createEffect(() => {
    if (props.active === false) return
    const labels = {
      overview: "orchestra.atlas.v2.nav.overview",
      explore: ({
        map: "orchestra.atlas.narrative.surface.map",
        knowledge: "orchestra.atlas.reading.nav",
        screens: "orchestra.atlas.narrative.surface.screens",
        flows: "orchestra.atlas.narrative.surface.flows",
        changes: "orchestra.atlas.narrative.surface.changes",
        proposals: "orchestra.atlas.narrative.surface.proposals",
      } as const)[surface()],
      unit: "orchestra.atlas.narrative.surface.map",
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
    const place = model()?.nodes.get(scope())?.title || scope().split("/").filter(Boolean).at(-1) || scope()
    atlas.crumbs([
      language.t(labels[props.route.view]),
      ...(scope() === "." || ["fact", "facts", "memory"].includes(props.route.view) ? [] : [place]),
    ])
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
    if (preparationOpen()) return preparationPanelIdentity(query)
  })
  const panel = () => !!panelIdentity()
  type ReadingOrigin = {
    href: string
    name: string
    identity?: string
    top: number
    details: number[]
    scroll: ReturnType<typeof captureWorkspaceScroll>
    opener?: HTMLElement
    selector?: string
  }
  const origins = {
    readings: new Map<string, ReadingOrigin>(),
    explorers: new Map<string, ReadingOrigin>(),
    selected: undefined as string | undefined,
    previousHref: undefined as string | undefined,
  }
  const routeHref = () => atlasHref(props.route.view, props.route.param, props.route.query)
  const explorerKey = (route: AtlasRoute) => JSON.stringify([
    investigationState(route).scope,
    route.query.read,
    route.query.revision,
  ])
  const originName = () => {
    if (props.route.query.fact || props.route.view === "fact") return language.t("orchestra.atlas.workspace.returnFact")
    if (props.route.view === "queries") return language.t("orchestra.atlas.v2.queries")
    if (surface() === "changes") return language.t("orchestra.atlas.impact.title")
    if (context().selectedId) return objectName(context().selectedId!)
    return objectName(scope())
  }
  const captureOrigin = (): ReadingOrigin => {
    return {
      href: routeHref(),
      name: originName(),
      identity: panelIdentity(),
      top: focus.workspace?.querySelector<HTMLElement>(".atw-panel-body")?.scrollTop ?? 0,
      details: [...(focus.workspace?.querySelectorAll<HTMLDetailsElement>(".atw-panel-body details") ?? [])]
        .flatMap((details, index) => details.open ? [index] : []),
      scroll: captureWorkspaceScroll(focus.workspace, panelPlace()),
      opener: document.activeElement instanceof HTMLElement ? document.activeElement : undefined,
      selector: workspaceFocusSelector(document.activeElement),
    }
  }
  const rememberOrigin = (destinations: Map<string, ReadingOrigin>, key: string, origin = captureOrigin()) => {
    const visited = new Set<string>()
    for (let ancestor: ReadingOrigin | undefined = origin; ancestor; ancestor = destinations.get(ancestor.href)) {
      if (key === ancestor.href || visited.has(ancestor.href)) return
      visited.add(ancestor.href)
    }
    destinations.delete(key)
    destinations.set(key, origin)
    while (destinations.size > 32) destinations.delete(destinations.keys().next().value!)
  }
  const panelOrigin = () => origins.readings.get(routeHref())
  const explorerOrigin = () => exploring() && surface() === "map"
    ? origins.explorers.get(explorerKey(props.route)) : undefined
  const restoreOriginFocus = (origin: ReadingOrigin) => {
    if (origin.identity) focus.resume = {
      identity: origin.identity,
      top: origin.top,
      details: origin.details,
      opener: origin.opener,
      selector: origin.selector,
      scroll: origin.scroll,
    }
    else {
      focus.restore = true
      focus.opener = origin.opener
      focus.openerSelector = origin.selector
      focus.origin = origin.scroll
    }
    // Retained query/comparison workspaces have no panel transition of their own.
    if (!origin.identity) queueMicrotask(() => {
      // A closing panel consumes this restoration in the panel focus helper.
      // Only retained workspaces without an identity transition reach here.
      if (!lifecycle.active || routeHref() !== origin.href || !focus.restore) return
      restoreReadingFocus()
    })
  }
  const restoreOrigin = (origin: ReadingOrigin) => {
    restoreOriginFocus(origin)
    if (!origin.identity) return focusBeforePanelClose(() => atlas.go(origin.href, true))
    atlas.go(origin.href, true)
  }
  const openReading = (patch: Record<string, string | undefined>) => {
    rememberPanelOrigin()
    const href = atlasHref(props.route.view, props.route.param, { ...props.route.query, ...patch })
    rememberOrigin(origins.readings, href)
    atlas.go(href)
  }
  const selectInMap = (id: string) => {
    const node = model()?.catalog.nodes.find((node) => node.id === id)
    const href = investigationHref(props.route, "explore", {
      surface: "map", mapMode: "map", object: id, relation: undefined,
      scope: node?.parentId ?? scope(), mapFilter: undefined, preparationOpen: undefined,
    })
    const url = new URL(href, "https://atlas.local")
    if (!exploring() || surface() !== "map" || panel())
      rememberOrigin(origins.explorers, explorerKey(parseAtlasRoute(url.pathname, url.search)))
    origins.selected = id
    atlas.go(href)
  }
  const searchRepository = (query: string) => {
    const href = investigationHref(props.route, "explore", {
      surface: "map", scope: ".", mapFilter: query, object: undefined, relation: undefined,
      preparationOpen: undefined,
    })
    const url = new URL(href, "https://atlas.local")
    rememberOrigin(origins.explorers, explorerKey(parseAtlasRoute(url.pathname, url.search)), {
      ...captureOrigin(),
      name: language.t("orchestra.atlas.workspace.returnSearch", { name: objectName(scope()) }),
      opener: undefined,
      selector: ".atv-search input",
    })
    atlas.go(href)
    queueMicrotask(() => focus.workspace?.querySelector<HTMLInputElement>(".atv-search input")?.focus({ preventScroll: true }))
  }
  createEffect(() => {
    const id = props.route.query.object
    if (!exploring() || surface() !== "map" || !id || id !== origins.selected || panel() || !model()) return
    queueMicrotask(() => {
      if (!lifecycle.active || props.route.query.object !== id || origins.selected !== id) return
      const heading = focus.workspace?.querySelector<HTMLElement>(
        `[data-atlas-v2="inspector"][data-selected-id="${CSS.escape(id)}"] .atv-inspector-heading h2`,
      )
      if (!heading) return
      origins.selected = undefined
      heading.focus({ preventScroll: true })
      heading.scrollIntoView({ block: "nearest", behavior: "instant" })
    })
  })
  const panelPlace = () =>
    JSON.stringify([
      props.route.view,
      props.route.param,
      props.route.query.scope,
      props.route.query.own,
      props.route.query.surface,
    ])
  createEffect(() => {
    const href = routeHref()
    const previous = origins.previousHref
    origins.previousHref = href
    if (!previous || previous === href) return
    const parent = origins.readings.get(previous)
    if (parent?.href === href) return restoreOriginFocus(parent)
    const url = new URL(previous, "https://atlas.local")
    const route = parseAtlasRoute(url.pathname, url.search)
    if (!["explore", "unit"].includes(route.view) || route.query.surface !== "map") return
    const origin = origins.explorers.get(explorerKey(route))
    if (origin?.href === href) restoreOriginFocus(origin)
  })
  const { rememberPanelOrigin, focusBeforePanelClose, restoreReadingFocus, bindPanel } = createWorkspacePanelFocus(focus, {
    active: () => props.active !== false,
    identity: panelIdentity,
    panel,
    location: routeHref,
    place: panelPlace,
    selectedId: () => context().selectedId,
  })
  const retainOperation = (id: string | undefined, expectedOperationId?: string) => {
    if (!lifecycle.active) return
    const query = props.route.query
    if (expectedOperationId && query.hostOperation !== expectedOperationId) return
    if (query.hostOperation === id) return
    const identity = panelIdentity()
    if (props.active !== false && preparationOpen() && identity && identity === preparationPanelIdentity(query))
      // This exact URL transition continues the displayed preparation. Opening another operation still focuses it.
      focus.continuation = { from: identity, to: preparationPanelIdentity({ ...query, hostOperation: id }) }
    atlas.setQuery({ hostOperation: id }, true)
  }
  const openFact = (key: string, observed = props.model) => {
    reading.factModel = observed
    const fact = observed.byKey[key]
    if (fact) retainedFacts.set(`${observed.R.readManifest?.manifestId}\0${key}`, fact)
    while (retainedFacts.size > 200) retainedFacts.delete(retainedFacts.keys().next().value!)
    openReading({
      fact: key,
      factRead: observed.R.readManifest?.manifestId,
      source: undefined,
      preparationOpen: undefined,
    })
  }
  const openRelatedFact = (key: string) => {
    // A relationship belongs to the displayed reading, including retained query results.
    // Missing related content must not be substituted from the current projection.
    openReading({
      fact: key,
      factRead: props.route.query.factRead ?? props.model.R.readManifest?.manifestId,
      source: undefined,
      preparationOpen: undefined,
    })
  }
  const openSource = (source: AtlasSourceReference) => {
    openReading({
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
    const origin = panelOrigin()
    if (origin) return restoreOrigin(origin)
    focus.restore = true
    focusBeforePanelClose(() => atlas.setQuery({
      source: undefined,
      sourceLabel: undefined,
      sourcePath: undefined,
      sourceRevision: undefined,
      sourceRead: undefined,
      sourceKind: undefined,
      fact: undefined,
      // A direct fact page owns this reading even when its source inspector closes.
      factRead: props.route.view === "fact" ? props.route.query.factRead : undefined,
      preparationOpen: undefined,
    }))
  }
  const back = () => {
    const origin = origins.readings.get(routeHref())
    if (origin) return restoreOrigin(origin)
    atlas.go(investigationHref(props.route, "explore"))
  }
  const openOwnership = (id: string) => {
    const href = investigationHref(props.route, "ownership", { own: id })
    const origin = props.route.view === "ownership" ? origins.readings.get(routeHref()) : captureOrigin()
    if (origin) rememberOrigin(origins.readings, href, origin)
    atlas.go(href)
  }
  const prepare = () => {
    rememberPanelOrigin()
    atlas.go(prepareContext(props.route, model()?.manifest.manifestId))
  }
  const replacePreparation = () => atlas.setQuery({
    prepare: context().preparationTarget,
    preparedRead: model()?.manifest.manifestId,
    preparationOpen: "1",
    hostKind: undefined,
    hostOperation: undefined,
    resumeMode: undefined,
    resumeMember: undefined,
    resumeTask: undefined,
    resumeEvent: undefined,
    resumeSession: undefined,
  })
  const openOperation = (id: string) => {
    rememberPanelOrigin()
    atlas.setQuery({
      hostOperation: id,
      prepare: `operation:${id}`,
      preparationOpen: "1",
      source: undefined,
      fact: undefined,
    })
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
    if (own.error || own.loading) return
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
          data-atlas-surface={exploring() ? surface() : props.route.view}
          data-map-canvas={mapCanvas() ? "true" : undefined}
          data-manifest-id={current().manifest.manifestId}
        >
          <Show
            when={
              !(exploring() && surface() === "knowledge") &&
              !["fact", "facts", "memory"].includes(props.route.view)
            }
          >
            <header class="atw-investigation-bar">
              <Show when={mapCanvas() && spatial()}>
                {(space) => (
                  <div class="atw-map-scope">
                    <Show when={space().breadcrumbs.length > 1}>
                      <Btn
                        icon="back"
                        ariaLabel={language.t("orchestra.atlas.v2.backScope")}
                        tip={language.t("orchestra.atlas.v2.backScope")}
                        onClick={() => atlas.go(enterScope(props.route, space().breadcrumbs[space().breadcrumbs.length - 2].id))}
                      />
                    </Show>
                    <details
                      class="atw-map-breadcrumb"
                      onKeyDown={(event) => {
                        if (event.key !== "Escape") return
                        event.preventDefault()
                        event.stopPropagation()
                        event.currentTarget.open = false
                        event.currentTarget.querySelector("summary")?.focus({ preventScroll: true })
                      }}
                    >
                      <summary aria-label={language.t("orchestra.atlas.v2.breadcrumb")} title={space().scope.path || space().scope.id}>
                        <Icon name={nodeIcon(space().scope)} />
                        <h1>{space().scope.title}</h1>
                        <Icon name="chev" />
                      </summary>
                      <nav class="atw-map-ancestors" aria-label={language.t("orchestra.atlas.v2.breadcrumb")}>
                        <For each={space().breadcrumbs}>
                          {(node) => (
                            <button
                              type="button"
                              aria-current={node.id === space().scope.id ? "page" : undefined}
                              title={node.path || node.id}
                              onClick={(event) => {
                                const details = event.currentTarget.closest("details")
                                if (details) details.open = false
                                atlas.go(enterScope(props.route, node.id))
                              }}
                            >
                              <Icon name={nodeIcon(node)} />
                              <span>{node.title}</span>
                            </button>
                          )}
                        </For>
                      </nav>
                    </details>
                    <details
                      class="atw-map-scope-info"
                      onKeyDown={(event) => {
                        if (event.key !== "Escape") return
                        event.preventDefault()
                        event.stopPropagation()
                        event.currentTarget.open = false
                        event.currentTarget.querySelector("summary")?.focus({ preventScroll: true })
                      }}
                    >
                      <summary aria-label={language.t("orchestra.atlas.exploration.canvas.scopeDetails")} title={language.t("orchestra.atlas.exploration.canvas.scopeDetails")}>
                        <Icon name="info" />
                      </summary>
                      <div class="atw-map-scope-popover">
                        <strong>{space().scope.title}</strong>
                        <code>{space().scope.path || space().scope.id}</code>
                        <Show when={space().scope.purpose}>{(purpose) => <p>{purpose().text}</p>}</Show>
                        <ReadContext read={space().read} onOpenSource={openSource} />
                        <Show when={context().impactOrigin ? current().nodes.get(context().impactOrigin!) : undefined}>
                          {(origin) => (
                            <div class="atv-impact-origin" data-impact-origin={origin().id}>
                              <Icon name="relations" />
                              <span>
                                {language.t("orchestra.atlas.v2.impact.origin")}
                                <button type="button" onClick={() => selectInMap(origin().id)}
                                  aria-label={language.t("orchestra.atlas.v2.inspect", { name: origin().title })}>
                                  {origin().title}
                                </button>
                              </span>
                            </div>
                          )}
                        </Show>
                        <Btn
                          icon="eye"
                          label={language.t("orchestra.atlas.v2.inspect", { name: space().scope.title })}
                          onClick={() => {
                            const details = focus.workspace?.querySelector<HTMLDetailsElement>(".atw-map-scope-info")
                            if (details) details.open = false
                            const id = space().scope.id
                            origins.selected = id
                            atlas.go(selectObject(props.route, id), replaceExplorerSelection(props.route, panel()))
                          }}
                        />
                      </div>
                    </details>
                  </div>
                )}
              </Show>
              <div class="atw-project">
                <Icon name="atlas" />
                <strong title={props.model.R.project}>{props.model.R.project}</strong>
                <span class="atw-divider" />
                <span class="atw-revision">
                  <span>{language.t("orchestra.atlas.v2.read.revision")}</span>
                  <code title={current().manifest.code?.revision ?? undefined}>
                    {current().manifest.code?.revision?.slice(0, 8) ?? language.t("orchestra.atlas.workspace.unknown")}
                  </code>
                </span>
              </div>
              <details
                class="atw-target"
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
                  <span>{language.t(props.route.query.prepare ? "orchestra.atlas.workspace.nextTarget" : "orchestra.atlas.v2.prepare.target")}</span>
                  <strong title={context().preparationTarget}>{targetLabel()}</strong>
                  <Icon name="chev" />
                </summary>
                <dl class="atw-context-details atw-target-details" tabindex="0">
                  <div>
                    <dt>{language.t("orchestra.atlas.v2.scope")}</dt>
                    <dd><code>{context().scope}</code></dd>
                  </div>
                  <div>
                    <dt>{language.t("orchestra.atlas.v2.prepare.target")}</dt>
                    <dd><code>{context().preparationTarget}</code></dd>
                  </div>
                  <Show when={context().selectedId && context().selectedId !== context().preparationTarget}>
                    <div>
                      <dt>{language.t("orchestra.atlas.workspace.selectedObject")}</dt>
                      <dd><code>{context().selectedId}</code></dd>
                    </div>
                  </Show>
                  <div>
                    <dt>{language.t("orchestra.atlas.workspace.targetSelection")}</dt>
                    <dd class="atw-context-explanation">{language.t("orchestra.atlas.workspace.targetUnchanged")}</dd>
                  </div>
                  <Show when={props.route.query.target}>
                    <div>
                      <dt>{language.t("orchestra.atlas.workspace.targetChoice")}</dt>
                      <dd><Btn label={language.t("orchestra.atlas.workspace.targetFollowScope")} onClick={() => atlas.setQuery({ target: undefined })} /></dd>
                    </div>
                  </Show>
                </dl>
              </details>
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
                    <span class="atw-context-target-label">{language.t(props.route.query.prepare ? "orchestra.atlas.workspace.nextTarget" : "orchestra.atlas.v2.prepare.target")}</span>
                    <strong title={context().preparationTarget}>{targetLabel()}</strong>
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
                  <Show when={context().selectedId && context().selectedId !== context().preparationTarget}>
                    <div>
                      <dt>{language.t("orchestra.atlas.workspace.selectedObject")}</dt>
                      <dd><code>{context().selectedId}</code></dd>
                    </div>
                  </Show>
                  <Show when={props.route.query.target}>
                    <div>
                      <dt>{language.t("orchestra.atlas.workspace.targetChoice")}</dt>
                      <dd><Btn label={language.t("orchestra.atlas.workspace.targetFollowScope")} onClick={() => atlas.setQuery({ target: undefined })} /></dd>
                    </div>
                  </Show>
                </dl>
              </details>
              <button
                type="button"
                class="mx-btn atw-prepare"
                classList={{ primary: !["overview", "ownership"].includes(props.route.view) && !preparationOpen() }}
                aria-label={preparationActionLabel()}
                aria-describedby={preparationPurposeId}
                title={
                  props.route.query.prepare
                    ? preparationActionLabel()
                    : language.t("orchestra.atlas.v2.prepare.for", { name: context().preparationTarget })
                }
                disabled={!props.route.query.prepare && !current().nodes.has(context().preparationTarget)}
                onClick={prepare}
              >
                <Icon name="stack" />
                <span class="atw-prepare-copy">
                  <span class="atw-prepare-label">{preparationLabel()}</span>
                  <small id={preparationPurposeId}>
                    {language.t(props.route.query.prepare
                      ? "orchestra.atlas.host.reopenPurpose"
                      : "orchestra.atlas.host.contextPurpose")}
                  </small>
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
          </Show>
          <div class="atw-layout" classList={{ "has-panel": panel(), "is-preparing": preparationOpen(), "is-reading-source": !!selectedSource() }}>
            <AtlasWorkspaceContent
              model={props.model}
              route={props.route}
              active={props.active}
              current={current}
              context={context}
              spatial={spatial}
              exploring={exploring}
              surface={surface}
              ownId={ownId}
              currentDocument={currentDocument}
              ownRead={ownRead}
              panel={panel}
              own={own}
              hostActivity={hostActivity}
              api={workspaceAPI}
              viewportCache={viewportCache}
              readerStateCache={readerStateCache}
              onSelect={selectInMap}
              originName={explorerOrigin()?.name}
              onReturnToOrigin={() => {
                const origin = explorerOrigin()
                if (origin) restoreOrigin(origin)
              }}
              onSearchRepository={searchRepository}
              onOpenSource={openSource}
              onOpenFact={openFact}
              onOpenOperation={openOperation}
              onOpenOwnership={openOwnership}
              onOpenSession={openSession}
              onAsk={ask}
              onPublishOwnership={publishOwnership}
              onResume={resume}
              preparation={preparationInput()}
              onPrepare={prepare}
              onRefreshOwn={() => void refreshOwn()}
              onRefreshHostActivity={() => void refreshHostActivity()}
              onBack={back}
              onRead={(manifest) => manifests.set(manifest.manifestId, manifest)}
              onOpenQueryFact={(fact, result) => {
                for (const related of queryFacts(result).slice(-199)) {
                  const key = `${result.manifest.manifestId}\0${related.key}`
                  retainedFacts.delete(key)
                  retainedFacts.set(key, related)
                }
                retainedFacts.delete(`${result.manifest.manifestId}\0${fact.key}`)
                retainedFacts.set(`${result.manifest.manifestId}\0${fact.key}`, fact)
                while (retainedFacts.size > 200) retainedFacts.delete(retainedFacts.keys().next().value!)
                openReading({
                  fact: fact.key,
                  factRead: result.manifest.manifestId,
                  source: undefined,
                  preparationOpen: undefined,
                })
              }}
            />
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
                  <Show when={panelOrigin()}>
                    {(origin) => (
                      <Btn
                        icon="back"
                        label={language.t("orchestra.atlas.workspace.returnTo", { name: origin().name })}
                        onClick={() => restoreOrigin(origin())}
                      />
                    )}
                  </Show>
                  <strong ref={(element) => (focus.heading = element)} tabindex="-1">
                    {language.t(
                      preparationOpen()
                        ? preparationTitle()
                        : props.route.query.fact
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
                      fallback={
                        <div>
                          <p class="atw-note" role="status">{language.t("orchestra.atlas.workspace.referenceMissing")}</p>
                          <dl class="atw-source-data">
                            <dt>{language.t("orchestra.atlas.workspace.factIdentity")}</dt>
                            <dd><code>{props.route.query.fact}</code></dd>
                            <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
                            <dd><code>{props.route.query.factRead ?? current().manifest.manifestId}</code></dd>
                          </dl>
                        </div>
                      }
                    >
                      {(fact) => (
                        <AtlasFactDetail
                          fact={fact()}
                          onOpenFact={openRelatedFact}
                          manifestId={props.route.query.factRead ?? current().manifest.manifestId}
                          objectLocation={atlasObjectLocation(
                            props.route.query.factRead ?? current().manifest.manifestId,
                            current().manifest.manifestId, current().nodes.has(fact().file),
                          )}
                          onOpenSource={openSource}
                          onOpenObject={(id) => {
                            if (atlasObjectLocation(props.route.query.factRead ?? current().manifest.manifestId, current().manifest.manifestId, current().nodes.has(id)) === "available")
                              selectInMap(id)
                          }}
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
                        <div class="ath-preparation">
                          <Show when={retainedOperationUnavailable()}>
                            <div class="ath-error" role="alert">
                              <p>{language.t("orchestra.atlas.host.operationUnavailable")}</p>
                              <Btn
                                label={language.t("orchestra.atlas.v2.retry")}
                                onClick={() => void refreshOperation()}
                              />
                            </div>
                          </Show>
                          <AtlasHostPreparation
                            project={props.model.R.project}
                            input={input()}
                            operationId={props.route.query.hostOperation}
                            currentManifestId={current().manifest.manifestId}
                            drafts={drafts}
                            executions={hostExecutions}
                            api={workspaceAPI}
                            onOpenSession={openSession}
                            onOperation={retainOperation}
                            onRefreshReading={() => atlas.setQuery({ preparedRead: current().manifest.manifestId })}
                            nextTarget={input().kind === "context" && previewTarget() !== context().preparationTarget
                              && current().nodes.has(context().preparationTarget) ? { id: context().preparationTarget, name: objectName(context().preparationTarget) } : undefined}
                            onReplacePreparation={replacePreparation}
                            onExecuted={() => {
                              if (props.route.view === "activity") void refreshHostActivity()
                              atlas.refresh()
                            }}
                            onDiscard={() => {
                              focus.restore = true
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
                            }}
                          />
                        </div>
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

function preparationPanelIdentity(query: Record<string, string | undefined>) {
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
}
