import { createEffect, createMemo, createResource, For, Match, onCleanup, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { useGlobal } from "@/context/global"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import {ServerConnection} from "@/context/server"
import type { ChapterPageProps } from "../../chapter-route"
import { IssueTabs, type IssueArea } from "./issue-tabs"
import { credential, refusal } from "./model"
import BoardDocument from "./document"
import NativeScopeForm from "./native-scope-form"
import NativeWPPolicy from "./native-wp-policy"
import NativeInsights from "./native-insights"
import "./discussion.css"
import "./board.css"
import "./issue-detail.css"
import "./native-page.css"
import "./native-workbench.css"

import { type Card, type Snapshot, type Entry, type Lane, type FlowColumn, type View, views, laneOf, flowColumnOf, isClosed, showRefs, hasOpenOwnerDecision } from "./native-model"
import { NativeCardRow, NativeKanban } from "./native-flow"
import { NativeOverview } from "./native-overview"
import { NativeDecisions, NativeOwnerQuestion } from "./native-decisions"
import NativeVerifiedPlan from "./native-verified-plan"
import NativePlanningStage from "./native-planning-stage"
import NativeJournalRows from "./native-journal-rows"

export default function NativePage(props: ChapterPageProps) {
  const language = useLanguage()
  const t = language.t
  const sdk = useServerSDK()
  const ctx = useGlobal().ensureServerCtx(props.server)
  const api = () => sdk().orchestra["server.board"]
  const [state, setState] = createStore({
    view: "overview" as View,
    epic: undefined as number | null | undefined,
    campaign:undefined as string|undefined,
    sprint:undefined as string|undefined,
    scopeForm:undefined as {kind:"campaign"|"sprint";sprintID?:string}|undefined,
    selected: undefined as string | undefined,
    preview: undefined as string | undefined,
    area: "overview" as IssueArea,
    stage: "entry" as FlowColumn,
    extra: [] as Entry[],
    extraKey: "",
    next: null as number | null,
    busy: false,
    moreFailed: false,
    captureOpen: false,
    intent: "",
    pendingIntent: undefined as
      | { server: string; projectID: string; commandID: string; title: string; body: string; epic: number | null }
      | undefined,
    captureBusy: false,
    captureError: "",
    captureSaved: "",
  })
  let boardAbort: AbortController | undefined
  let journalAbort: AbortController | undefined
  let planAbort:AbortController|undefined
  let moreAbort: AbortController | undefined
  let captureAbort: AbortController | undefined
  let root: HTMLDivElement | undefined
  let scroller: HTMLDivElement | undefined
  let originScroll = 0
  let scopeDisclosure: HTMLDetailsElement | undefined

  const [owner, ownerActions] = createResource(
    () => props.directory || false,
    async (directory) => {
      const project = await ctx.sdk.api.project.current({ location: { directory } })
      return project.id === "global" ? null : project.id
    },
  )
  const coreID = () => (owner.error ? null : owner())
  const [read, readActions] = createResource(
    () => coreID() || false,
    async (coreProjectID) => {
      boardAbort?.abort()
      const request = new AbortController()
      boardAbort = request
      const result = await api().nativeProject({ coreProjectID }, { signal: request.signal })
      if (
        result.coreProjectID !== coreProjectID ||
        (result.kind === "bound" && result.project.repoProjectID !== coreProjectID)
      )
        throw new Error("Board profile identity mismatch")
      return result
    },
  )
  const bound = createMemo(() => {
    const result = read.error ? undefined : read()
    return result?.kind === "bound" && result.coreProjectID === coreID() ? result : undefined
  })
  const scopeWritable=import.meta.env.DEV&&import.meta.env.VITE_ORCHESTRA_NATIVE_BOARD_SCOPE==='1'
  const selectedCampaign=()=>bound()?.campaigns?.find(x=>x.campaignID===state.campaign)
  const selectedSprint=()=>bound()?.sprints?.find(x=>x.sprintID===state.sprint)
  const cards=createMemo(()=>(bound()?.cards??[]).filter(c=>(state.epic===undefined||c.issue.epic===state.epic)&&(!state.campaign||!!selectedCampaign()?.memberWPIDs.includes(c.issue.id))&&(!state.sprint||!!selectedSprint()?.memberWPIDs.includes(c.issue.id))))
  const scopeActive=()=>state.epic!==undefined||!!state.campaign||!!state.sprint
  const scopeTitle=()=>selectedCampaign()?.title??selectedSprint()?.title??(state.epic===null?t('orchestra.board.native.unassigned'):bound()?.epics.find(e=>e.number===state.epic)?.title)
  let lastProfile:string|undefined
  createEffect(()=>{const project=bound();if(!project)return;const id=JSON.stringify([ServerConnection.key(props.server),project.project.id]);if(lastProfile&&lastProfile!==id)setState({epic:undefined,campaign:undefined,sprint:undefined,scopeForm:undefined,selected:undefined,preview:undefined});lastProfile=id})

  const selected = createMemo(() => bound()?.cards.find((card) => card.issue.id === state.selected))
  const preview = createMemo(() => cards().find(card => card.issue.id === state.preview && card.kind !== "legacy"))
  const journalSource = createMemo(() => {
    const board = bound(),
      card = selected()
    return board && card?.kind === "native" && board.through !== null
      ? {
          coreProjectID: board.coreProjectID,
          projectID: board.project.id,
          issueID: card.issue.id,
          through: board.through,
        }
      : false
  })
  const sourceKey = () => JSON.stringify(journalSource())
  const [journal, journalActions] = createResource(journalSource, async (scope) => {
    journalAbort?.abort()
    moreAbort?.abort()
    const request = new AbortController()
    journalAbort = request
    const result = await api().nativeJournal(
      { coreProjectID: scope.coreProjectID, issueID: scope.issueID, through: scope.through },
      { signal: request.signal },
    )
    if (
      result.coreProjectID !== scope.coreProjectID ||
      result.projectID !== scope.projectID ||
      result.issueID !== scope.issueID ||
      result.through !== scope.through
    )
      throw new Error("Board journal identity mismatch")
    return result
  })
  const planSource = createMemo(() => {
    const board = bound()
    const card = state.selected ? state.area === "overview" ? selected() : undefined : state.view === "overview" ? preview() : undefined
    return board && board.through !== null && card?.native?.planRef
      ? { server: ServerConnection.key(props.server), coreProjectID: board.coreProjectID, projectID: board.project.id, issueID: card.issue.id, through: board.through, planRef: card.native.planRef }
      : false
  })
  createEffect(() => { if (!planSource()) planAbort?.abort() })
  const [planRead,planActions]=createResource(planSource,async scope=>{planAbort?.abort();const request=new AbortController();planAbort=request;const p=await api().nativePlan({coreProjectID:scope.coreProjectID,issueID:scope.issueID,through:scope.through},{signal:request.signal});if(p.coreProjectID!==scope.coreProjectID||p.issueID!==scope.issueID||p.through!==scope.through||(p.kind!=='unsupported'&&p.projectID!==scope.projectID)||(p.kind==='verified'&&p.planRef!==scope.planRef)||p.kind==='not-planned')throw Error('Recorded plan identity mismatch');return {key:JSON.stringify(scope),result:p}})
  const currentPlan = createMemo(() => {
    const scope = planSource(), value = planRead.error || planRead.loading ? undefined : planRead()
    return scope && value && value.key === JSON.stringify(scope) ? value.result : undefined
  })
  const verifiedPlan=()=>{const p=currentPlan();return p?.kind==='verified'?p:undefined}
  const currentJournal = createMemo(() => {
    const scope = journalSource(),
      page = journal.error ? undefined : journal()
    return scope &&
      page &&
      page.issueID === scope.issueID &&
      page.projectID === scope.projectID &&
      page.coreProjectID === scope.coreProjectID &&
      page.through === scope.through
      ? page
      : undefined
  })
  const entries = createMemo(() => [
    ...(currentJournal()?.entries ?? []),
    ...(state.extraKey === sourceKey() ? state.extra : []),
  ])
  const next = () => (state.extraKey === sourceKey() ? state.next : (currentJournal()?.next ?? null))
  const loadMore = async () => {
    const scope = journalSource(),
      first = currentJournal(),
      after = next(),
      key = sourceKey()
    if (!scope || !first || after === null || state.busy) return
    moreAbort?.abort()
    const request = new AbortController()
    moreAbort = request
    setState({ busy: true, moreFailed: false })
    try {
      const page = await api().nativeJournal(
        { coreProjectID: scope.coreProjectID, issueID: scope.issueID, through: scope.through, after },
        { signal: request.signal },
      )
      if (request.signal.aborted || sourceKey() !== key) return
      if (
        page.coreProjectID !== scope.coreProjectID ||
        page.projectID !== scope.projectID ||
        page.issueID !== scope.issueID ||
        page.through !== scope.through ||
        page.entries.some((item) => item.seq <= after)
      )
        throw new Error("Board journal page identity mismatch")
      const known = new Set(entries().map((item) => item.id))
      if (page.entries.some((item) => known.has(item.id))) throw new Error("Duplicate journal page")
      setState({
        extra: [...(state.extraKey === key ? state.extra : []), ...page.entries],
        extraKey: key,
        next: page.next,
      })
    } catch (error) {
      if (!request.signal.aborted && sourceKey() === key) {
        console.error("Board journal page failed", error)
        setState("moreFailed", true)
      }
    } finally {
      if (moreAbort === request) setState("busy", false)
    }
  }
  onCleanup(() => {
    boardAbort?.abort()
    journalAbort?.abort()
    planAbort?.abort()
    moreAbort?.abort()
    captureAbort?.abort()
  })
  onCleanup(
    sdk().event.listen((event) => {
      const details = event.details as { type: string; properties?: { project?: unknown } }
      const project = bound()?.project.id
      if (details.type === "board.changed" && project && details.properties?.project === project)
        void readActions.refetch()
    }),
  )

  const open = (id: string) => {
    const card = bound()?.cards.find(card => card.issue.id === id)
    if (!card) return
    const column = flowColumnOf(card)
    if (state.view === "execution" && column) setState("stage", column)
    originScroll = scroller?.scrollTop ?? 0
    planAbort?.abort()
    moreAbort?.abort()
    setState({ selected: id, area: "overview", extra: [], extraKey: "", next: null, busy: false, moreFailed: false })
    requestAnimationFrame(() => {
      scroller?.scrollTo({ top: 0 })
      root?.querySelector<HTMLElement>("[data-native-workroom-title]")?.focus({ preventScroll: true })
    })
  }
  const close = () => {
    const id = state.selected
    const card = bound()?.cards.find(card => card.issue.id === id)
    const column = card && flowColumnOf(card)
    if (state.view === "execution" && column) setState("stage", column)
    planAbort?.abort()
    moreAbort?.abort()
    setState({ selected: undefined, extra: [], extraKey: "", next: null, busy: false, moreFailed: false })
    requestAnimationFrame(() => {
      scroller?.scrollTo({ top: originScroll })
      const target = [...(root?.querySelectorAll<HTMLButtonElement>("[data-native-card-id]") ?? [])]
        .find(element => element.dataset.nativeCardId === id && element.getClientRects().length)
      target?.focus({ preventScroll: true })
      const track = target?.closest(".native-flow-scroll, .native-workbench-list")
      if (target && track) {
        const item = target.getBoundingClientRect(), viewport = track.getBoundingClientRect()
        if (item.left < viewport.left || item.right > viewport.right || item.top < viewport.top || item.bottom > viewport.bottom)
          target.scrollIntoView({ block: "nearest", inline: "nearest" })
      }
    })
  }
  const title = (lane: Lane) => t(`orchestra.board.native.stage.${lane}`)
  const CardRow = (p: { card: Card; overview?: boolean }) => <NativeCardRow card={p.card} board={bound()} campaign={state.campaign} onOpen={open} overview={p.overview} />

  const saveIntent = async () => {
    const board = bound()
    if (!board || state.captureBusy) return
    const title =
      state.intent
        .split(/\r?\n/)
        .find((line) => line.trim())
        ?.trim() ?? ""
    if (!title) return
    const pending = state.pendingIntent ?? {
      server: ServerConnection.key(props.server),
      projectID: board.project.id,
      commandID: crypto.randomUUID(),
      title,
      body: state.intent,
      epic: state.epic ?? null,
    }
    if (pending.projectID !== board.project.id || pending.server !== ServerConnection.key(props.server)) {
      setState("captureError", t("orchestra.board.native.captureUnconfirmed"))
      return
    }
    if (credential(pending.body)) {
      setState("captureError", t("orchestra.board.native.captureSecret"))
      return
    }
    setState({ pendingIntent: pending, captureBusy: true, captureError: "", captureSaved: "" })
    const request = new AbortController()
    captureAbort = request
    try {
      const { server, ...intent } = pending
      const result = await api().nativeCapture(
        { coreProjectID: board.coreProjectID, ...intent },
        { signal: request.signal },
      )
      if (request.signal.aborted || ServerConnection.key(props.server) !== server || bound()?.project.id !== pending.projectID) return
      if (!result.issue || !result.activity) throw new Error("Native capture receipt missing")
      setState({
        captureSaved: result.issue.ref,
        intent: "",
        pendingIntent: undefined,
        captureOpen: false,
        view: "backlog",
        epic: pending.epic ?? undefined,
        campaign:undefined,sprint:undefined,
      })
      void readActions.refetch()
    } catch (error) {
      if (!request.signal.aborted) {
        console.error("Native intention capture failed", error)
        setState("captureError", refusal(error) ?? t("orchestra.board.native.captureUnconfirmed"))
      }
    } finally {
      if (captureAbort === request) setState("captureBusy", false)
    }
  }

  const VerifiedPlan = (p: { plan: import("./native-model").VerifiedPlan }) => <NativeVerifiedPlan plan={p.plan} onHistory={() => setState("area", "history")} />

  const PlanningStage = (p: { card: Card; board: Snapshot }) => <NativePlanningStage card={p.card} board={p.board} server={props.server} onRefresh={() => void readActions.refetch()} />

  const Kanban = () => <NativeKanban cards={cards()} stage={state.stage} onStage={lane => setState("stage", lane)} board={bound()} campaign={state.campaign} onOpen={open} />
  const legacy = () => cards().filter(card => card.kind === "legacy")
  const selectScope = (scope: {epic?: number | null; campaign?: string; sprint?: string}) => {
    setState({epic:scope.epic,campaign:scope.campaign,sprint:scope.sprint,preview:undefined})
    if (scopeDisclosure) {
      scopeDisclosure.open = false
      scopeDisclosure.querySelector("summary")?.focus({ preventScroll: true })
    }
  }
  const captureMatches = () => !state.pendingIntent || state.pendingIntent.projectID === bound()?.project.id && state.pendingIntent.server === ServerConnection.key(props.server)
  const captureEpic = () => state.pendingIntent ? state.pendingIntent.epic : state.epic ?? null
  const captureEpicTitle = () => bound()?.epics.find(epic => epic.number === captureEpic())?.title
  const CaptureForm = () => (
    <form onSubmit={event => { event.preventDefault(); void saveIntent() }}>
      <label for="native-intent">{t("orchestra.board.native.captureLabel")}</label>
      <textarea id="native-intent" rows={5} value={captureMatches() ? state.intent : ""} readOnly={!!state.pendingIntent}
        onInput={event => setState("intent", event.currentTarget.value)} required />
      <p class="board-quiet">{t("orchestra.board.native.captureHint")}</p>
      <Show when={captureMatches()} fallback={<p role="alert">{t("orchestra.board.native.captureDifferentProject")}</p>}>
        <p class="board-quiet">{t("orchestra.board.native.captureTarget", { project: bound()?.project.name ?? "", epic: captureEpicTitle() ?? (captureEpic() === null ? t("orchestra.board.native.unassigned") : String(captureEpic())) })}</p>
      </Show>
      <Show when={state.captureError}><p role="alert">{state.captureError}</p></Show>
      <div class="native-board-tools">
        <button type="button" class="mx-btn" disabled={state.captureBusy} onClick={() => {
          setState("captureOpen", false)
          requestAnimationFrame(() => root?.querySelector<HTMLButtonElement>("[data-native-capture-trigger]")?.focus({ preventScroll: true }))
        }}>{t("orchestra.board.native.captureClose")}</button>
        <button type="submit" class="mx-btn primary" disabled={state.captureBusy || !state.intent.trim() || !captureMatches()}>
          {t(state.pendingIntent ? "orchestra.board.native.captureRetry" : "orchestra.board.native.captureSave")}
        </button>
      </div>
    </form>
  )
  const JournalRows = (p: { filter: (entry: Entry) => boolean }) => <NativeJournalRows kind={selected()?.kind} failed={!!journal.error} current={currentJournal()} entries={entries()} verifiedPlan={verifiedPlan()} moreFailed={state.moreFailed} next={next()} busy={state.busy} retry={() => void journalActions.refetch()} loadMore={() => void loadMore()} filter={p.filter} />

  return (
    <div class="board-root native-board-root" ref={root}>
      <div class="mx-page" ref={scroller}>
        <section class="board-page native-board-page" classList={{ "native-board-wide-flow": state.view === "execution" && !state.selected }}>
          <Switch>
            <Match when={owner.error || read.error}>
              <div class="mx-empty">
                <strong>{t("orchestra.board.boardFailed")}</strong>
                <button
                  class="mx-btn"
                  onClick={() => (owner.error ? void ownerActions.refetch() : void readActions.refetch())}
                >
                  {t("orchestra.board.retry")}
                </button>
              </div>
            </Match>
            <Match when={owner.loading || (coreID() && read.loading && !bound())}>
              <p role="status">{t("orchestra.board.loading")}</p>
            </Match>
            <Match when={!coreID()}>
              <div class="mx-empty">{t("orchestra.board.native.selectProject")}</div>
            </Match>
            <Match when={read()?.kind === "missing"}>
              <div class="mx-empty">{t("orchestra.board.native.missing")}</div>
            </Match>
            <Match when={read()?.kind === "conflict"}>
              <div class="mx-empty" role="alert">
                {t("orchestra.board.native.conflict")}
              </div>
            </Match>
            <Match when={bound()}>
              {(board) => (
                <>
                  <div hidden={!!state.selected}>
                    <header class="board-head">
                      <div>
                        <h1>{board().project.name}</h1>
                        <p class="board-sub">{board().project.goal}</p>
                      </div>
                      <div class="native-board-tools">
                        <button type="button" class="mx-btn" onClick={() => void readActions.refetch()}>
                          {t("orchestra.board.native.refresh")}
                        </button>
                        <button
                          type="button"
                          class="mx-btn"
                          data-native-capture-trigger
                          classList={{ primary: !state.captureOpen || state.view !== "backlog" }}
                          disabled={state.captureOpen && state.view === "backlog"}
                          onClick={() => {
                            setState({ captureOpen: true, captureSaved: "", view: "backlog" })
                            requestAnimationFrame(() => { if (state.view === "backlog" && state.captureOpen) root?.querySelector<HTMLTextAreaElement>("#native-intent")?.focus() })
                          }}
                        >
                          {t("orchestra.board.native.captureOpen")}
                        </button>
                      </div>
                    </header>
                    <nav class="native-view-tabs" aria-label={t("orchestra.board.view.label")}>
                      <For each={views}>
                        {(view) => (
                          <button
                            type="button"
                            aria-current={state.view === view ? "page" : "false"}
                            onClick={() => setState("view", view)}
                          >
                            {t(`orchestra.board.native.view.${view}`)}
                          </button>
                        )}
                      </For>
                    </nav>
                    <details class="native-scope-disclosure" ref={scopeDisclosure}>
                      <summary><span>{t("orchestra.board.native.scope")} · {scopeTitle() ?? t("orchestra.board.native.allWork")}</span><span class="board-quiet">{t("orchestra.board.native.scopeSelected", { count: String(cards().filter(card => card.kind !== "legacy").length) })}</span></summary>
                      <Show when={scopeActive()}>
                        <button class="mx-btn" type="button" onClick={() => selectScope({})}>{t("orchestra.board.native.clearScope")}</button>
                      </Show>
                              <section class="native-section native-scope-map">
                                <h3>{t('orchestra.board.native.epics')}</h3>
                                <For each={board().epics} fallback={<p class="board-quiet">{t('orchestra.board.native.noEpics')}</p>}>{epic=><button type="button" class="board-row native-scope-row" onClick={()=>selectScope({epic:epic.number})}><span class="board-row-title">{epic.title}</span><span class="board-quiet">{t('orchestra.board.native.closedCount',{closed:String(board().cards.filter(c=>c.issue.epic===epic.number&&isClosed(c)).length),total:String(board().cards.filter(c=>c.issue.epic===epic.number&&c.kind!=='legacy').length)})}</span></button>}</For>
                                <Show when={board().cards.some(c=>c.issue.epic===null)}><button type="button" class="board-row native-scope-row" onClick={()=>selectScope({epic:null})}><span class="board-row-title">{t('orchestra.board.native.unassigned')}</span><span class="board-quiet">{board().cards.filter(c=>c.issue.epic===null).length}</span></button></Show>
                                <div class="native-board-tools"><h3>{t('orchestra.board.native.campaigns')}</h3><Show when={scopeWritable}><button type="button" class="mx-btn" onClick={()=>setState('scopeForm',{kind:'campaign'})}>{t('orchestra.board.native.newCampaign')}</button></Show></div>
                                <For each={board().campaigns??[]} fallback={<p class="board-quiet">{t('orchestra.board.native.noCampaigns')}</p>}>{campaign=><button type="button" class="board-row native-scope-row" onClick={()=>selectScope({campaign:campaign.campaignID})}><span class="board-row-title">{campaign.title}</span><span class="board-quiet">{t('orchestra.board.native.scopeSelected',{count:String(campaign.memberWPIDs.length)})} · {t('orchestra.board.native.scopeActiveClaims',{count:String(campaign.activeWPIDs.length)})} · {t('orchestra.board.native.scopeAcquired',{count:String(campaign.acquiredWPIDs.length)})} · {t('orchestra.board.native.scopeRefCount',{count:String(campaign.memberWPIDs.length-campaign.acquiredWPIDs.length)})}</span><Show when={campaign.budgetUsd!==null}><small class="board-quiet">{t('orchestra.board.native.scopeCap',{amount:String(campaign.budgetUsd)})}</small></Show></button>}</For>
                                <div class="native-board-tools"><h3>{t('orchestra.board.native.sprints')}</h3><Show when={scopeWritable}><button type="button" class="mx-btn" onClick={()=>setState('scopeForm',{kind:'sprint'})}>{t('orchestra.board.native.newSprint')}</button></Show></div>
                                <For each={board().sprints??[]} fallback={<p class="board-quiet">{t('orchestra.board.native.noSprints')}</p>}>{sprint=><div class="native-board-tools native-scope-sprint"><button type="button" class="board-row native-scope-row" onClick={()=>selectScope({sprint:sprint.sprintID})}><span class="board-row-title">{sprint.title}</span><span class="board-quiet">{t('orchestra.board.native.scopeSelected',{count:String(sprint.memberWPIDs.length)})}</span></button><Show when={scopeWritable}><button type="button" class="mx-btn" onClick={()=>setState('scopeForm',{kind:'sprint',sprintID:sprint.sprintID})}>{t('orchestra.board.native.editSprint')}</button></Show></div>}</For>
                              </section>
                    </details>
                    <Show when={selectedCampaign()}>{campaign => <p class="board-quiet">{t("orchestra.board.native.scopeAcquired", { count: String(campaign().acquiredWPIDs.length) })} · {t("orchestra.board.native.scopeActiveClaims", { count: String(campaign().activeWPIDs.length) })} · {t("orchestra.board.native.scopeRefCount", { count: String(campaign().memberWPIDs.length - campaign().acquiredWPIDs.length) })}</p>}</Show>
                    <Show when={state.captureSaved}>
                      <p role="status" class="native-accepted">
                        {t("orchestra.board.native.captureSaved", { ref: state.captureSaved })}
                      </p>
                    </Show>
                    <Show when={state.scopeForm} keyed>{form=><NativeScopeForm server={ServerConnection.key(props.server)} board={board()} kind={form.kind} initialIDs={scopeActive()?cards().map(c=>c.issue.id):[]} sprint={form.sprintID?board().sprints?.find(s=>s.sprintID===form.sprintID):undefined} onClose={()=>setState('scopeForm',undefined)} onSaved={r=>{if(bound()?.project.id!==r.projectID)return;setState('scopeForm',undefined);void (async()=>{await readActions.refetch();if(bound()?.project.id!==r.projectID)return;setState({epic:undefined,campaign:r.kind==='campaign'?r.scopeID:undefined,sprint:r.kind==='sprint'?r.scopeID:undefined,view:'overview'})})()}}/>}</Show>
                    <Switch>
                      <Match when={state.view === "overview"}>
                        <NativeOverview board={board()} cards={cards()} visible={!state.selected && state.view === "overview"}
                          preview={preview()} onPreview={id => setState("preview", id)} onOpen={open}
                          onExecution={() => setState("view", "execution")} plan={verifiedPlan()}
                          planLoading={!!planRead.loading} planFailed={!!planRead.error}
                          planUnavailable={currentPlan()?.kind === "unsupported"} onRetryPlan={() => void planActions.refetch()} />
                      </Match>
                      <Match when={state.view === "backlog"}>
                        <div class="native-capture-workbench" data-capture-open={state.captureOpen}>
                          <div class="native-workbench-list">
                            <header class="native-workbench-head"><h2>{title("entry")}</h2><span class="board-count">{cards().filter(card => card.kind === "entry").length}</span></header>
                            <For each={cards().filter(card => card.kind === "entry")} fallback={<p class="board-quiet">{t("orchestra.board.col.empty")}</p>}>
                              {card => <button type="button" class="native-workbench-row" data-native-card-id={card.issue.id} onClick={() => open(card.issue.id)}>
                                <span class="native-workbench-identity"><b dir="auto">{card.issue.title}</b><span class="board-quiet">{t("orchestra.board.native.notAdmitted")}</span></span>
                                <span class="native-workbench-row-meta"><span class="board-id">{card.issue.ref}</span></span>
                              </button>}
                            </For>
                          </div>
                          <Show when={state.captureOpen}><CaptureForm /></Show>
                        </div>
                      </Match>
                      <Match when={state.view === "execution"}>
                        <Kanban />
                      </Match>
                      <Match when={state.view === "decisions"}>
                        <NativeDecisions board={board()} cards={cards()} onOpen={open} />
                      </Match>
                      <Match when={state.view === "insights"}>
                          <NativeInsights project={board()} visible={!state.selected} server={ServerConnection.key(props.server)}
                            scope={state.campaign?"campaign":state.sprint?"sprint":state.epic===null?"unassigned":state.epic!==undefined?"epic":"project"}
                            scopeID={state.campaign??state.sprint??(state.epic===null||state.epic===undefined?undefined:board().epics.find(e=>e.number===state.epic)?.id)}
                            onOpen={open}/>
                      </Match>
                    </Switch>
                    <Show when={(state.view === "overview" || state.view === "execution") && legacy().length}>
                      <section class="native-section">
                        <h2>{t("orchestra.board.native.legacy")}</h2>
                        <p class="board-quiet">{t("orchestra.board.native.legacyHint")}</p>
                        <div class="native-row-list">
                          <For each={legacy()}>{(card) => <CardRow card={card} />}</For>
                        </div>
                      </section>
                    </Show>
                  </div>
                  <Show when={state.selected}>
                    <Show
                      when={selected()}
                      fallback={
                        <div class="mx-empty">
                          <p>{t("orchestra.board.issueMissing")}</p>
                          <button class="mx-btn" onClick={close}>
                            {t("orchestra.board.backToBoard")}
                          </button>
                        </div>
                      }
                    >
                      {(card) => (
                        <section
                          class="board-detail native-workroom"
                          data-full="true"
                          onKeyDown={(event) => {
                            if (event.key === "Escape") {
                              event.preventDefault()
                              close()
                            }
                          }}
                        >
                          <div class="board-detail-main">
                            <header class="board-issue-header">
                              <div class="board-detail-top native-workroom-nav">
                                <button type="button" class="mx-btn" onClick={close}>
                                  {t("orchestra.board.backToBoard")}
                                </button>
                                <span class="board-id">{card().issue.ref}</span>
                              </div>
                              <h2 data-native-workroom-title tabindex={-1}>
                                {card().issue.title}
                              </h2>
                              <span class="board-quiet">
                                {laneOf(card()) === "finished" && !isClosed(card()) ? t("orchestra.board.native.closureUnrecorded") : laneOf(card()) ? title(laneOf(card())!) : t("orchestra.board.native.legacy")}
                              </span>
                            </header>
                            <IssueTabs
                              id={"native-" + card().issue.id}
                              value={state.area}
                              onChange={(area) => setState("area", area)}
                            />
                            <section
                              class="native-workroom-content"
                              role="tabpanel"
                              id={"native-" + card().issue.id + "-panel-" + state.area}
                              aria-labelledby={"native-" + card().issue.id + "-tab-" + state.area}
                            >
                              <Switch>
                                <Match when={state.area === "overview"}>
                                  <div class="native-workroom-layout">
                                    <div class="native-workroom-main">
                                      <Show when={hasOpenOwnerDecision(card(), board().questions ?? []) && board().questions.find(question => question.id === card().native?.decisionID && question.status === "open")}>
                                        {question => <NativeOwnerQuestion question={question()} />}
                                      </Show>
                                  <h3>{t("orchestra.board.workspace.description")}</h3>
                                  <p class="native-text">
                                    {card().issue.body || t("orchestra.board.workspace.unknown")}
                                  </p>
                                  <Show when={scopeWritable&&card().kind!=='legacy'&&!isClosed(card())}><Show when={JSON.stringify([ServerConnection.key(props.server),board().coreProjectID,board().project.id,card().issue.id])} keyed>{_key=><NativeWPPolicy server={ServerConnection.key(props.server)} board={board()} card={card()} plan={verifiedPlan()} onSaved={r=>{const server=ServerConnection.key(props.server),sameScope=()=>ServerConnection.key(props.server)===server&&bound()?.project.id===r.projectID&&bound()?.coreProjectID===r.coreProjectID&&selected()?.issue.id===r.scopeID&&state.area==='overview';if(!sameScope())return;void (async()=>{try{await readActions.refetch()}catch{return}requestAnimationFrame(()=>{const target=root?.querySelector<HTMLElement>('[data-native-policy-editor] > summary');if(sameScope()&&(document.activeElement===document.body||document.activeElement===target))target?.focus({preventScroll:true})})})()}}/>}</Show></Show>
                                  <Show when={card().kind==="entry"||card().native?.column==="archie-plan"}>
                                    <Show when={JSON.stringify([ServerConnection.key(props.server),board().coreProjectID,board().project.id,card().issue.id])} keyed>
                                      {(_key)=> <PlanningStage card={card()} board={board()}/>}
                                    </Show>
                                  </Show>
                                  <Show when={card().native?.planRef}>
                                    <Switch>
                                      <Match when={planRead.error}><p role="alert">{t('orchestra.board.native.planUnavailable')}</p><button class="mx-btn" onClick={()=>void planActions.refetch()}>{t('orchestra.board.retry')}</button></Match>
                                      <Match when={!currentPlan()}><p role="status">{t('orchestra.board.loading')}</p></Match>
                                      <Match when={currentPlan()?.kind==='unsupported'}><p class="board-quiet">{t('orchestra.board.native.planUnavailable')}</p></Match>
                                      <Match when={verifiedPlan()}>{p=><VerifiedPlan plan={p()}/>}</Match>
                                    </Switch>
                                  </Show>
                                  <h3>{t("orchestra.board.native.tasks")}</h3>
                                  <Show when={verifiedPlan()?.tasks} fallback={<p class="board-quiet">{t('orchestra.board.native.tasksUnavailable')}</p>}>{tasks=><div class="native-task-list"><p class="board-quiet">{t('orchestra.board.native.taskDefinitionHint')}</p><For each={tasks()}>{task=><details class="native-plan-part" data-native-task-id={task.id}><summary><span>{task.title}</span> · <span class="board-quiet">{t('orchestra.board.native.taskDefinition.'+(task.taskAcceptance&&task.taskMandateStatus==='accepted'?'accepted':task.definitionStatus))}</span><Show when={task.taskMandateStatus==='queued'}> · <span class="board-quiet">{t('orchestra.board.native.taskMandate.queued')}</span></Show></summary><Show when={task.executionReadiness}>{readiness=><p class="board-quiet">{t('orchestra.board.native.taskReadiness.'+readiness())}</p>}</Show><Show when={(task.taskMandateStatus==='queued'||task.taskMandateStatus==='review-recorded'&&task.taskReviewResult||task.taskMandateStatus==='grade-recorded'&&task.taskGradeResult||task.taskMandateStatus==='review-bound'&&task.taskReviewBlocked)?undefined:task.taskMandateStatus}>{status=><p class="native-task-status" data-status={status()}>{t('orchestra.board.native.taskMandate.'+status())}</p>}</Show><Show when={task.taskReviewBlocked}>{blocked=><><p class="native-task-status" data-status="turn-held">{t('orchestra.board.native.taskReviewBlocked')}</p><ul class="board-quiet"><For each={blocked().receipt.blockers}>{b=><li>{b.reason}{b.ref?' ('+b.ref+')':''}</li>}</For></ul></>}</Show><Show when={!task.taskGradeResult&&task.taskReviewResult}>{result=><p class="native-task-status" data-status="review-recorded">{t('orchestra.board.native.taskReviewVerdict.'+result().verdict)}</p>}</Show><Show when={task.taskMandateStatus==='grade-recorded'?task.taskGradeResult:undefined}>{result=><p class="native-task-status" data-status="grade-recorded">{t('orchestra.board.native.taskGradeOutcome.'+result().proof.evaluation.outcome)}</p>}</Show><BoardDocument text={task.goal} links={false}/><Show when={task.executionWorkflow}>{w=><div class="native-task-scope"><span class="board-quiet">{t('orchestra.board.native.taskWriteScope')}</span><Show when={w().writePaths.length} fallback={<span class="board-quiet">{t('orchestra.board.native.taskReadOnly')}</span>}><For each={w().writePaths}>{p=><code>{p}</code>}</For></Show></div>}</Show><details class="native-task-evidence"><summary>{t('orchestra.board.native.taskEvidence')}</summary><Show when={task.taskAdmission}>{admission=><p><span class="board-quiet">{t('orchestra.board.native.taskAdmissionReceipt',{seq:String(admission().admittedSeq)})}</span><span class="board-id">{admission().promptID}</span></p>}</Show><Show when={task.taskTurn}>{turn=><p><span class="board-quiet">{t('orchestra.board.native.taskTurnReceipt',{position:turn().position})}</span><span class="board-id">{turn().receipt.stepEndedEventID}</span></p>}</Show><Show when={task.taskHeld}>{held=><p><span class="board-quiet">{t('orchestra.board.native.taskHeldReceipt')}</span><span class="board-id">{held().receipt.executionAttemptID}</span></p>}</Show><Show when={task.taskCandidate}>{c=><p><span class="board-quiet">{t('orchestra.board.native.taskCandidateReceipt')}</span><span class="board-id">{c().receipt.tree} · {c().receipt.sha256}</span><span class="board-id">{c().receipt.artifactRef}</span></p>}</Show><Show when={task.taskReview}>{review=><p><span class="board-quiet">{t('orchestra.board.native.taskReviewReceipt')}</span><span class="board-id">{review().model.providerID}/{review().model.id} · {review().reviewerSessionID}</span></p>}</Show><Show when={task.taskReviewBlocked}>{blocked=><p><span class="board-quiet">{t('orchestra.board.native.taskReviewBlockedReceipt')}</span><span class="board-id">{blocked().receipt.replyID} · {blocked().eventID}</span></p>}</Show><Show when={task.taskReviewResult}>{result=><p><span class="board-quiet">{t('orchestra.board.native.taskReviewResultReceipt')}</span><span class="board-id">{result().reviewReceiptID}</span><span class="board-id">{result().receipt.successEventID}</span></p>}</Show><Show when={task.taskGradeResult}>{result=><><p><span class="board-quiet">{t('orchestra.board.native.taskGradeResultReceipt')}</span><span class="board-id">{result().proof.anchor}</span><span class="board-id">{result().eventID}</span></p><For each={result().proof.checklist}>{check=><p><span class="board-quiet">{check.item} · {t('orchestra.board.native.taskGradeCheck.'+check.verdict)}</span><span class="board-id">#{check.seq} · {check.oracle}</span></p>}</For></>}</Show><Show when={task.taskAcceptance}>{accepted=><p><span class="board-quiet">{t('orchestra.board.native.taskAcceptanceEvidence')}</span><span class="board-id">{accepted().proof.commitSHA}</span><span class="board-id">{accepted().proof.acceptedRef}</span></p>}</Show><Show when={task.taskDependencyBasis}>{basis=><p><span class="board-quiet">{t('orchestra.board.native.taskDependencyBasisEvidence')}</span><span class="board-id">{basis().commitSHA}</span><span class="board-id">{basis().acceptanceEventID}</span></p>}</Show><Show when={task.executionWorkflow}>{w=><p><span class="board-quiet">{t('orchestra.board.native.taskExecutionWorkflow')}</span><span class="board-id">{w().documentID} · {w().versionID}</span><span class="board-id">{w().materializationDigest}</span></p>}</Show><span class="board-id">{task.id}</span></details><Show when={task.dependsOn.length}><h4>{t('orchestra.board.native.dependencies')}</h4><ul><For each={task.dependsOn}>{id=><li>{tasks().find(other=>other.id===id)?.title??id}</li>}</For></ul></Show><For each={task.sections}>{section=><details class="native-plan-part"><summary>{t('orchestra.board.native.axiom.'+section.title)}</summary><BoardDocument text={section.body} links={false}/></details>}</For></details>}</For></div>}</Show>
                                    </div>
                                    <aside class="native-workroom-context">
                                      <h3>{t("orchestra.board.native.workPackageContext")}</h3>
                                      <Show when={card().native?.seat}>{seat => <p class="board-now">{t("orchestra.board.seat", { seat: seat() })}</p>}</Show>
                                      <Show when={card().issue.paused || card().issue.holdBeforeMerge}><p class="board-held-note">{t("orchestra.board.paused.plain")}</p></Show>
                                      <Show when={card().native?.mandateWaiting}><p class="board-quiet">{t("orchestra.board.native.mandateWaiting")}</p></Show>
                                      <Show when={isClosed(card())}><p class="native-accepted">{t("orchestra.board.native.officialClosure")}</p></Show>
                                  <details class="native-evidence-refs">
                                    <summary>{t("orchestra.board.native.refs")}</summary>
                                    <dl class="native-refs">
                                      <For
                                        each={showRefs(card()).filter((ref) => !!ref.ref)}
                                        fallback={<p class="board-quiet">{t("orchestra.board.workspace.unknown")}</p>}
                                      >
                                        {(ref) => (
                                          <>
                                            <dt>{t(`orchestra.board.native.ref.${ref.label}`)}</dt>
                                            <dd>
                                              <code>{ref.ref}</code>
                                            </dd>
                                          </>
                                        )}
                                      </For>
                                    </dl>
                                  </details>
                                  <Show when={card().issue.dependsOn.length}>
                                    <h3>{t("orchestra.board.native.dependencies")}</h3>
                                    <For each={card().issue.dependsOn}>{ref => (
                                      <p><Show when={board().cards.find(dependency => dependency.issue.ref === ref)}>{dependency => <>{dependency().issue.title} · </>}</Show><span class="board-id">{ref}</span></p>
                                    )}</For>
                                  </Show>
                                    </aside>
                                  </div>
                                </Match>
                                <Match when={state.area === "conversation"}>
                                  <JournalRows
                                    filter={(entry) =>
                                      entry.kind === "message" ||
                                      entry.kind === "decision-request" ||
                                      entry.kind === "decision-resolve"
                                    }
                                  />
                                </Match>
                                <Match when={state.area === "executions"}>
                                  <JournalRows filter={(entry) => entry.kind === "result" || entry.kind === "close"} />
                                  <p class="board-quiet">{t("orchestra.board.native.noMetrics")}</p>
                                </Match>
                                <Match when={state.area === "history"}>
                                  <JournalRows filter={() => true} />
                                </Match>
                              </Switch>
                            </section>
                          </div>
                        </section>
                      )}
                    </Show>
                  </Show>
                </>
              )}
            </Match>
          </Switch>
        </section>
      </div>
    </div>
  )
}
