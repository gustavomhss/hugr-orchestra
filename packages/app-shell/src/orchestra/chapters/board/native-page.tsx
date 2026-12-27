import { createEffect, createMemo, createResource, createSignal, For, Match, onCleanup, onMount, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import type { ServerBoardNativeProjectOutput, ServerBoardNativeJournalOutput, ServerBoardNativePlanningOutput, ServerBoardNativePlanOutput } from "@orchestra/client"
import { useGlobal } from "@/context/global"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import {ServerConnection} from "@/context/server"
import type { ChapterPageProps } from "../../chapter-route"
import { IssueTabs, type IssueArea } from "./issue-tabs"
import { Ring } from "./parts"
import { credential, refusal } from "./model"
import BoardDocument from "./document"
import NativeScopeForm from "./native-scope-form"
import NativeWPPolicy from "./native-wp-policy"
import NativeInsights from "./native-insights"
import "./discussion.css"
import "./board.css"
import "./issue-detail.css"
import "./native-page.css"

type Snapshot = Extract<ServerBoardNativeProjectOutput, { kind: "bound" }>
type Card = Snapshot["cards"][number]
type Journal = ServerBoardNativeJournalOutput
type Entry = Journal["entries"][number]
type Preparation=NonNullable<ServerBoardNativePlanningOutput["preparation"]>
const lanes = [
  "entry",
  "archie-plan",
  "jimmy-discovery",
  "lucy-plan",
  "backend",
  "lucy-code",
  "integration",
  "finished",
] as const
type Lane = (typeof lanes)[number]
const views = ["overview", "backlog", "execution", "decisions", "insights"] as const
type View = (typeof views)[number]
const laneOf = (card: Card): Lane | undefined =>
  card.kind === "entry" ? "entry" : card.kind === "native" ? card.native?.column : undefined
const ringStage = (lane: Lane) =>
  lane === "finished"
    ? "shipped"
    : lane === "entry"
      ? "backlog"
      : lane === "lucy-code" || lane === "lucy-plan"
        ? "review"
        : lane === "backend"
          ? "building"
          : "ready"
const isClosed = (card: Card) =>
  card.kind === "native" && card.native?.column === "finished" && !!card.native.closureRef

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
    area: "overview" as IssueArea,
    stage: "entry" as Lane,
    extra: [] as Entry[],
    extraKey: "",
    next: null as number | null,
    busy: false,
    moreFailed: false,
    captureOpen: false,
    intent: "",
    pendingIntent: undefined as
      | { projectID: string; commandID: string; title: string; body: string; epic: number | null }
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
  createEffect(()=>{const project=bound();if(!project)return;const id=JSON.stringify([ServerConnection.key(props.server),project.project.id]);if(lastProfile&&lastProfile!==id)setState({epic:undefined,campaign:undefined,sprint:undefined,scopeForm:undefined,selected:undefined});lastProfile=id})

  const selected = createMemo(() => bound()?.cards.find((card) => card.issue.id === state.selected))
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
  const planSource=createMemo(()=>{const scope=journalSource(),card=selected();return scope&&card?.native?.planRef&&state.area==='overview'?{...scope,planRef:card.native.planRef}:false})
  const [planRead,planActions]=createResource(planSource,async scope=>{planAbort?.abort();const request=new AbortController();planAbort=request;const p=await api().nativePlan({coreProjectID:scope.coreProjectID,issueID:scope.issueID,through:scope.through},{signal:request.signal});if(p.coreProjectID!==scope.coreProjectID||p.issueID!==scope.issueID||p.through!==scope.through||(p.kind!=='unsupported'&&p.projectID!==scope.projectID)||(p.kind==='verified'&&p.planRef!==scope.planRef)||p.kind==='not-planned')throw Error('Recorded plan identity mismatch');return p})
  const currentPlan=createMemo(()=>{const scope=planSource(),p=planRead.error||planRead.loading?undefined:planRead();return scope&&p&&p.coreProjectID===scope.coreProjectID&&p.issueID===scope.issueID&&p.through===scope.through&&(p.kind==='unsupported'||p.projectID===scope.projectID)&&(p.kind!=='verified'||p.planRef===scope.planRef)?p:undefined})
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
    if (!bound()?.cards.some((card) => card.issue.id === id)) return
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
    planAbort?.abort()
    moreAbort?.abort()
    setState({ selected: undefined, extra: [], extraKey: "", next: null, busy: false, moreFailed: false })
    requestAnimationFrame(() => {
      scroller?.scrollTo({ top: originScroll })
      ;[...(root?.querySelectorAll<HTMLButtonElement>("[data-native-card-id]") ?? [])]
        .find((element) => element.dataset.nativeCardId === id)
        ?.focus({ preventScroll: true })
    })
  }
  const title = (lane: Lane) => t(`orchestra.board.native.stage.${lane}`)
  const CardRow = (props: { card: Card }) => (
    <button
      type="button"
      class="board-card native-card"
      data-native-card-id={props.card.issue.id}
      data-stage={laneOf(props.card) ? ringStage(laneOf(props.card)!) : undefined}
      onClick={() => open(props.card.issue.id)}
    >
      <span class="board-card-top">
        <span class="board-id">{props.card.issue.ref}</span>
        <Show when={laneOf(props.card)}>{(lane) => <Ring stage={ringStage(lane())} />}</Show>
      </span>
      <span class="board-card-title">{props.card.issue.title}</span>
      <Show when={props.card.kind === "entry"}>
        <span class="board-quiet">{t("orchestra.board.native.notAdmitted")}</span>
      </Show>
      <Show when={props.card.kind === "legacy"}>
        <span class="board-quiet">{t("orchestra.board.native.legacy")}</span>
      </Show>
      <Show when={bound()?.campaigns?.find(c=>c.activeWPIDs.includes(props.card.issue.id))}>{c=><span class="board-quiet">{state.campaign&&state.campaign!==c().campaignID?t('orchestra.board.native.scopeShared')+': ':''}{c().title}</span>}</Show>
      <Show when={props.card.native?.seat}>
        {(seat) => <span class="board-now">{t("orchestra.board.seat", { seat: seat() })}</span>}
      </Show>
      <Show when={props.card.issue.paused || props.card.issue.holdBeforeMerge}>
        <span class="board-held-note">{t("orchestra.board.paused.plain")}</span>
      </Show>
      <Show when={props.card.native?.decisionID}>
        <span class="board-held-note">{t("orchestra.board.native.decisionPending")}</span>
      </Show>
      <Show when={props.card.native?.mandateWaiting}>
        <span class="board-quiet">{t("orchestra.board.native.mandateWaiting")}</span>
      </Show>
      <Show when={isClosed(props.card)}>
        <span class="native-accepted">{t("orchestra.board.native.officialClosure")}</span>
      </Show>
    </button>
  )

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
      projectID: board.project.id,
      commandID: crypto.randomUUID(),
      title,
      body: state.intent,
      epic: state.epic ?? null,
    }
    if (pending.projectID !== board.project.id) {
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
      const result = await api().nativeCapture(
        { coreProjectID: board.coreProjectID, ...pending },
        { signal: request.signal },
      )
      if (request.signal.aborted || bound()?.project.id !== pending.projectID) return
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

  function VerifiedPlan(props:{plan:Extract<ServerBoardNativePlanOutput,{kind:'verified'}>}){
    const fields=()=>[{name:'acceptance',values:props.plan.acceptance},{name:'scope',values:props.plan.scope},{name:'constraints',values:props.plan.constraints},{name:'assumptions',values:props.plan.assumptions},{name:'risks',values:props.plan.risks}].filter(group=>group.values.length)
    return <section class="native-section native-plan-proof" aria-label={t('orchestra.board.native.planHeading')}>
      <header class="native-board-tools"><h3>{t('orchestra.board.native.planHeading')}</h3><span class={props.plan.review.status==='recorded-approval'?'native-accepted':'board-quiet'}>{t('orchestra.board.native.planReview.'+props.plan.review.status)}</span></header>
      <BoardDocument text={props.plan.goal.value} links={false}/><p class="board-quiet">{t('orchestra.board.native.planAsOf',{seq:String(props.plan.through)})} · {t('orchestra.board.native.planSource.'+props.plan.goal.source)}</p>
      <For each={fields()}>{group=><details class="native-plan-part"><summary>{t('orchestra.board.native.planField.'+group.name)} · {group.values.length}</summary><ul><For each={group.values}>{f=><li><BoardDocument text={f.value} links={false}/><small class="board-quiet">{t('orchestra.board.native.planSource.'+f.source)}</small></li>}</For></ul></details>}</For>
      <details class="native-plan-part"><summary>{t('orchestra.board.native.planReviewRequirement')}</summary><BoardDocument text={props.plan.reviewRequirement.value} links={false}/></details>
      <h4>{t('orchestra.board.native.planContract')}</h4><For each={props.plan.sections}>{section=><details class="native-plan-part"><summary>{t('orchestra.board.native.axiom.'+section.title)}</summary><BoardDocument text={section.body} links={false}/></details>}</For>
      <details class="native-plan-part"><summary>{t('orchestra.board.native.planReadiness')} · {props.plan.readiness.checks.length}</summary><p class="board-quiet">{t('orchestra.board.native.planReadinessHint')}</p><For each={props.plan.readiness.checks}>{check=><div class="native-journal-row"><b>{check.id} · {check.status}</b><p class="native-text">{check.detail}</p></div>}</For></details>
      <Show when={!props.plan.wpClosure&&props.plan.wpAcceptancePin}>{pin=><details class="native-plan-part" data-native-wp-policy><summary>{t('orchestra.board.native.wpAcceptancePin')} · {pin().policy.requiredCases.length}</summary><p class="board-quiet">{t('orchestra.board.native.wpAcceptancePin.hint')}</p><For each={pin().policy.requiredCases}>{c=><article class="native-journal-row"><b>{c.name}</b><p class="native-text">{c.file} · {t('orchestra.board.native.wpClosure.assertions',{count:String(c.minAssertions)})}</p></article>}</For><dl class="native-refs"><dt>{t('orchestra.board.native.wpClosure.policy')}</dt><dd><code>{pin().policy.policyRef}</code></dd><dt>{t('orchestra.board.native.wpAcceptancePin.hash')}</dt><dd><code>{pin().policyHash}</code></dd></dl></details>}</Show>
      <Show when={props.plan.wpAssessment}>{item=><section class="native-section native-wp-assessment"><header class="native-board-tools"><h4>{t('orchestra.board.native.wpAssessment')}</h4><span class={item().report.verdict==='blocked'?'board-held-note':'board-quiet'}>{t('orchestra.board.native.wpAssessment.'+item().report.verdict)}</span></header><p class="board-quiet">{t('orchestra.board.native.wpAssessmentAdvisory')}</p><For each={item().report.axioms}>{a=><details class="native-plan-part"><summary>{t('orchestra.board.native.axiom.'+a.name)} · {t('orchestra.board.native.wpAssessment.criterion.'+a.status)}</summary><p class="native-text">{a.note}</p><details><summary>{t('orchestra.board.native.refs')}</summary><For each={a.evidence}>{id=><p class="board-id">{id}</p>}</For></details></details>}</For><For each={item().report.notes}>{n=><p class="native-text">{n}</p>}</For></section>}</Show>
      <Show when={props.plan.wpClosure}>{item=><section class="native-section native-wp-closure" data-native-wp-closure aria-label={t('orchestra.board.native.wpClosure')}><header class="native-board-tools"><h4>{t('orchestra.board.native.wpClosure')}</h4><span class="native-accepted">{t('orchestra.board.native.wpClosure.accepted')}</span></header><p class="board-quiet">{t('orchestra.board.native.wpClosure.coverage',{count:String(item().proof.policy.requiredCases.length)})}</p><div class="native-task-scope"><span class="board-quiet">{t('orchestra.board.native.wpClosure.commit')}</span><code title={item().proof.commitSHA}>{item().proof.commitSHA.slice(0,12)}</code></div><details class="native-plan-part"><summary>{t('orchestra.board.native.wpClosure.cases')} · {item().proof.policy.requiredCases.length}</summary><For each={item().proof.policy.requiredCases}>{c=><article class="native-journal-row"><b>{c.name}</b><p class="native-text">{c.file} · {t('orchestra.board.native.wpClosure.assertions',{count:String(c.minAssertions)})}</p></article>}</For></details><details class="native-plan-part"><summary>{t('orchestra.board.native.wpClosure.evidence')}</summary><dl class="native-refs"><dt>{t('orchestra.board.native.ref.receipt')}</dt><dd><code>{item().receiptRef}</code></dd><dt>{t('orchestra.board.native.wpClosure.commit')}</dt><dd><code>{item().proof.commitSHA}</code></dd><dt>{t('orchestra.board.native.wpClosure.artifact')}</dt><dd><code>{item().proof.acceptedRef}</code></dd><dt>{t('orchestra.board.native.wpClosure.policy')}</dt><dd><code>{item().proof.policy.policyRef}</code></dd><Show when={props.plan.wpAcceptancePin}>{pin=><><dt>{t('orchestra.board.native.wpAcceptancePin.hash')}</dt><dd><code>{pin().policyHash}</code></dd></>}</Show><dt>{t('orchestra.board.native.wpClosure.package')}</dt><dd><code>{item().proof.packageObservationID}</code></dd></dl></details></section>}</Show>
      <Show when={props.plan.review.blockers.length}><details class="native-plan-part" open><summary>{t('orchestra.board.native.planBlockers')} · {props.plan.review.blockers.length}</summary><For each={props.plan.review.blockers}>{b=><article class="native-journal-row"><b>{b.kind}</b><p class="native-text">{b.reason}</p><Show when={b.ref}><small class="board-quiet">{b.ref}</small></Show></article>}</For></details></Show>
      <Show when={props.plan.review.findings.length}><details class="native-plan-part" open><summary>{t('orchestra.board.native.planFindings')} · {props.plan.review.findings.length}</summary><For each={props.plan.review.findings}>{f=><article class="native-journal-row"><b>{f.severity?f.severity+' · ':''}{f.path}:{f.line}</b><p class="native-text">{f.message}</p></article>}</For></details></Show>
      <details class="native-plan-part"><summary>{t('orchestra.board.native.refs')}</summary><dl class="native-refs"><dt>{t('orchestra.board.native.ref.plan')}</dt><dd><code>{props.plan.planRef}</code></dd><dt>{t('orchestra.board.native.ref.receipt')}</dt><dd><code>{props.plan.readiness.validationID}</code></dd><Show when={props.plan.review.receiptID}>{ref=><><dt>{t('orchestra.board.native.ref.planReview')}</dt><dd><code>{ref()}</code></dd></>}</Show></dl><button type="button" class="mx-btn" onClick={()=>setState('area','history')}>{t('orchestra.board.workspace.history')}</button></details>
    </section>
  }

  function PlanningStage(p:{card:Card;board:Snapshot}){
    const [authority,setAuthority]=createSignal(''),[pending,setPending]=createSignal(''),[busy,setBusy]=createSignal(false),[problem,setProblem]=createSignal(''),[saved,setSaved]=createSignal<Preparation|null>(null)
    let readAbort:AbortController|undefined,writeAbort:AbortController|undefined
    const key=()=>JSON.stringify([ServerConnection.key(props.server),p.board.coreProjectID,p.board.project.id,p.card.issue.id,p.card.native?.revision??-1,p.board.through])
    const identity=()=>JSON.stringify([ServerConnection.key(props.server),p.board.coreProjectID,p.board.project.id,p.card.issue.id])
    const [available,actions]=createResource(key,async()=>{
      readAbort?.abort();const controller=new AbortController();readAbort=controller
      const {coreProjectID,project}=p.board,issueID=p.card.issue.id
      const result=await api().nativePlanning({coreProjectID,issueID},{signal:controller.signal})
      if(result.coreProjectID!==coreProjectID||result.issueID!==issueID||(result.availability!=='disabled'&&result.projectID!==project.id))throw new Error('Planning authority scope mismatch')
      return result
    })
    const current=()=>{if(available.loading||available.error)return undefined;const a=available();return a?.coreProjectID===p.board.coreProjectID&&a.issueID===p.card.issue.id&&(a.projectID===p.board.project.id||a.availability==='disabled')?a:undefined}
    const picked=()=>pending()||authority()||(current()?.authorities.length===1?current()!.authorities[0]!.sessionID:'')
    const preparation=()=>{const observed=current();if(!observed||observed.availability==='unavailable'||observed.availability==='disabled')return null;const p=observed?.preparation;return p?.authorityInputID?p:saved()??p}
    const both=()=>{const p=preparation();return !!p?.planningInputID&&!!p.authorityInputID&&p.planningStatus!=='not-prepared'&&(p.authorityStatus==='queued'||p.authorityStatus==='promoted')}
    const statusText=()=>{const p=preparation();if(!p)return '';return p.admissionOutcome==='READY_TO_DRAFT'?t('orchestra.board.native.admissionReady'):p.admissionOutcome==='CLARIFY'?t('orchestra.board.native.admissionClarify'):p.admissionOutcome==='ORIENT'?t('orchestra.board.native.admissionOrient'):p.authorityStatus==='promoted'?t('orchestra.board.native.admissionUnknown'):both()?t('orchestra.board.native.stageSaved'):p.planningInputID||p.authorityStatus==='request-recorded'?t('orchestra.board.native.stagePartial'):''}

    const submit=async()=>{
      const choice=picked(),a=current(),scope=identity();if(busy()||!choice||(!pending()&&!a?.authorities.some(item=>item.sessionID===choice)))return
      const {coreProjectID,project}=p.board,issueID=p.card.issue.id
      setPending(choice);setBusy(true);setProblem('');const controller=new AbortController();writeAbort=controller
      try{const result=await api().nativeStage({coreProjectID,issueID,projectID:project.id,authoritySessionID:choice},{signal:controller.signal});if(controller.signal.aborted||identity()!==scope)return
        if(result.coreProjectID!==coreProjectID||result.projectID!==project.id||result.issueID!==issueID||result.authoritySessionID!==choice||!result.sessionID||!result.inputID||!result.dispatchEventID||!result.authorityInputID||(result.authorityStatus!=='queued'&&result.authorityStatus!=='promoted'))throw new Error('Planning stage receipt mismatch')
        setSaved({planningInputID:result.inputID,planningStatus:result.status,authorityInputID:result.authorityInputID,authorityStatus:result.authorityStatus,admissionOutcome:result.admissionOutcome});setPending('');void readActions.refetch();void actions.refetch()
      }catch(e){if(!controller.signal.aborted&&identity()===scope){setProblem(refusal(e)??t('orchestra.board.native.stageUnconfirmed'));void readActions.refetch()}}
      finally{if(writeAbort===controller)setBusy(false)}
    }
    onCleanup(()=>{readAbort?.abort();writeAbort?.abort()})
    return <Show when={current()?.availability!=='disabled'&&(!current()||current()!.availability!=='disabled')}>
      <section class="native-section native-planning-stage">
        <h3>{t('orchestra.board.native.stageTitle')}</h3>
        <Show when={available.loading&&!current()}><p role="status" class="board-quiet">{t('orchestra.board.loading')}</p></Show>
        <Show when={available.error}><button type="button" class="mx-btn" onClick={()=>void actions.refetch()}>{t('orchestra.board.retry')}</button></Show>
        <Show when={both()&&!pending()} fallback={<>
          <Show when={current()?.availability==='unavailable'}><p class="board-quiet">{current()?.reason==='Owner WP acceptance policy requires the tasks-v3 planning method.'?t('orchestra.board.native.policy.methodUnavailable'):current()?.reason}</p></Show>
          <Show when={statusText()}><p role="status" class="board-quiet">{statusText()}</p></Show>
          <Show when={current()?.availability==='available'}>
            <label>{t('orchestra.board.native.stageAuthority')}<select value={picked()} disabled={busy()||!!pending()} onChange={e=>setAuthority(e.currentTarget.value)}><option value="" disabled>{t('orchestra.board.native.chooseAuthority')}</option><For each={current()?.authorities}>{item=><option value={item.sessionID}>{item.title} · {item.model.providerID}/{item.model.id}{item.model.variant?' · '+item.model.variant:''}</option>}</For></select></label>
          </Show>
          <p class="board-quiet">{t('orchestra.board.native.stageHint')}</p>
          <Show when={problem()}><p role="alert">{problem()}</p></Show>
          <Show when={current()?.availability==='available'||pending()}><button type="button" class="mx-btn" disabled={busy()||!picked()} onClick={()=>void submit()}>{t(pending()?'orchestra.board.native.stageRetry':'orchestra.board.native.stagePrepare')}</button></Show>
        </>}><p role="status" class="native-accepted">{statusText()}</p><button type="button" class="mx-btn" onClick={()=>void actions.refetch()}>{t('orchestra.board.native.refresh')}</button></Show>
      </section>
    </Show>
  }

  function Kanban() {
    let viewport: HTMLDivElement | undefined
    let track: HTMLDivElement | undefined
    onMount(() => {
      if (!viewport) return
      const size = new ResizeObserver(() => {
        const width = viewport?.clientWidth ?? 0
        if (!width) return
        const visible = Math.max(1, Math.min(8, Math.floor((width + 8) / 182)))
        viewport?.style.setProperty("--native-lane", `${(width - 8 * (visible - 1)) / visible}px`)
        viewport?.style.setProperty("--native-visible", String(visible))
      })
      size.observe(viewport)
      onCleanup(() => size.disconnect())
    })
    const jump = (lane: Lane) => {
      setState("stage", lane)
      const target = track?.querySelector<HTMLElement>(`[data-native-lane="${lane}"]`)
      if (target && viewport && track) viewport.scrollLeft = target.offsetLeft - track.offsetLeft
    }
    return (
      <>
        <div class="native-board-tools">
          <h2>{t("orchestra.board.native.flow")}</h2>
          <label class="native-stage-picker">
            {t("orchestra.board.native.jump")}
            <select
              value={state.stage}
              onChange={(event) => {
                const lane = lanes.find((item) => item === event.currentTarget.value)
                if (lane) jump(lane)
              }}
            >
              <For each={lanes}>{(lane) => <option value={lane}>{title(lane)}</option>}</For>
            </select>
          </label>
        </div>
        <div class="native-flow-scroll" ref={viewport} tabindex={0} aria-label={t("orchestra.board.grid")}>
          <div class="native-flow-track" ref={track}>
            <For each={lanes}>
              {(lane) => {
                const members = () => cards().filter((card) => laneOf(card) === lane)
                return (
                  <section
                    class="board-col native-flow-lane"
                    data-native-lane={lane}
                    data-active={state.stage === lane}
                    aria-label={title(lane)}
                  >
                    <header class="board-col-head">
                      <Ring stage={ringStage(lane)} />
                      <b>{title(lane)}</b>
                      <span class="board-count">{members().length}</span>
                    </header>
                    <div class="board-list">
                      <For
                        each={members()}
                        fallback={<p class="board-quiet board-col-empty">{t("orchestra.board.col.empty")}</p>}
                      >
                        {(card) => <CardRow card={card} />}
                      </For>
                    </div>
                  </section>
                )
              }}
            </For>
          </div>
        </div>
      </>
    )
  }
  const legacy = () => cards().filter((card) => card.kind === "legacy")
  const nativeQuestions = () =>
    (bound()?.questions ?? []).filter((question) =>
      cards().some(
        (card) => card.kind === "native" && card.native?.decisionID === question.id && question.status === "open",
      ),
    )
  const showRefs = (card: Card) => {
    const n = card.native
    return n
      ? ([
          { label: "plan", ref: n.planRef },
          { label: "planReview", ref: n.planReviewRef },
          { label: "candidate", ref: n.candidateRef },
          { label: "backend", ref: n.backendRef },
          { label: "review", ref: n.reviewedRef },
          { label: "integration", ref: n.integrationRef },
          { label: "closure", ref: n.closureRef },
        ] as const)
      : []
  }
  const JournalRows = (props: { filter: (entry: Entry) => boolean }) => (
    <Switch>
      <Match when={selected()?.kind !== "native"}>
        <p class="board-quiet">{t("orchestra.board.native.noJournal")}</p>
      </Match>
      <Match when={journal.error}>
        <p role="alert">{t("orchestra.board.issueFailed")}</p>
        <button class="mx-btn" onClick={() => void journalActions.refetch()}>
          {t("orchestra.board.retry")}
        </button>
      </Match>
      <Match when={!currentJournal()}>
        <p role="status">{t("orchestra.board.loading")}</p>
      </Match>
      <Match when={currentJournal()}>
        <div class="native-journal">
          <For
            each={entries().filter(props.filter)}
            fallback={<p class="board-quiet">{t("orchestra.board.native.noEntries")}</p>}
          >
            {(entry) => (
              <article class="native-journal-row" data-native-event-id={entry.id}>
                <div class="native-journal-meta">
                  <b>{t(`orchestra.board.native.event.${entry.kind}`)}</b>
                  <span class="board-quiet">
                    #{entry.seq} · {entry.actor.seat ?? entry.actor.kind}
                  </span>
                </div>
                <Show when={entry.taskID}>{id=><p class="board-id">{verifiedPlan()?.tasks?.find(t=>t.id===id())?.title??id()}</p>}</Show>
                <Show when={entry.from !== entry.to}>
                  <p>
                    {entry.from ? title(entry.from) + " → " : ""}
                    {title(entry.to)}
                  </p>
                </Show>
                <Show when={entry.assessmentVerdict}>{verdict=><p>{t(`orchestra.board.native.assessment.${verdict()}`)}</p>}</Show>
                <Show when={entry.outcome}>
                  {(outcome) => <p>{t(`orchestra.board.native.outcome.${outcome()}`)}</p>}
                </Show>
                <Show when={entry.text}>{(text) => <p class="native-text">{text()}</p>}</Show>
                <Show when={entry.receiptRef}>
                  {(ref) => (
                    <p class="native-text">
                      <b>{t("orchestra.board.native.ref.receipt")}</b> <code>{ref()}</code>
                    </p>
                  )}
                </Show>
                <Show when={entry.candidateRef}>
                  {(ref) => (
                    <p class="native-text">
                      <b>{t("orchestra.board.native.ref.candidate")}</b> <code>{ref()}</code>
                    </p>
                  )}
                </Show>
              </article>
            )}
          </For>
          <Show when={state.moreFailed}>
            <p role="alert">{t("orchestra.board.issueFailed")}</p>
          </Show>
          <Show when={next() !== null}>
            <button type="button" class="mx-btn" disabled={state.busy} onClick={() => void loadMore()}>
              {t("orchestra.board.native.more")}
            </button>
          </Show>
        </div>
      </Match>
    </Switch>
  )

  return (
    <div class="board-root native-board-root" ref={root}>
      <div class="mx-page" ref={scroller}>
        <section class="board-page native-board-page">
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
                          onClick={() => {
                            setState("captureOpen", true)
                            setState("captureSaved", "")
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
                    <Show when={scopeActive()}>
                      <div class="native-board-tools">
                        <span>{scopeTitle()}</span>
                        <button class="mx-btn" onClick={()=>setState({epic:undefined,campaign:undefined,sprint:undefined,view:'overview'})}>{t("orchestra.board.native.clearScope")}</button>
                      </div>
                    </Show>
                    <Show when={state.captureSaved}>
                      <p role="status" class="native-accepted">
                        {t("orchestra.board.native.captureSaved", { ref: state.captureSaved })}
                      </p>
                    </Show>
                    <Show when={state.captureOpen}>
                      <form
                        class="board-rail native-section"
                        onSubmit={(event) => {
                          event.preventDefault()
                          void saveIntent()
                        }}
                      >
                        <label for="native-intent">{t("orchestra.board.native.captureLabel")}</label>
                        <textarea
                          id="native-intent"
                          rows={5}
                          value={state.intent}
                          readOnly={!!state.pendingIntent}
                          onInput={(event) => setState("intent", event.currentTarget.value)}
                          required
                        />
                        <p class="board-quiet">{t("orchestra.board.native.captureHint")}</p>
                        <Show when={state.captureError}>
                          <p role="alert">{state.captureError}</p>
                        </Show>
                        <div class="native-board-tools">
                          <button
                            type="button"
                            class="mx-btn"
                            disabled={state.captureBusy}
                            onClick={() => setState("captureOpen", false)}
                          >
                            {t("orchestra.board.native.captureClose")}
                          </button>
                          <button type="submit" class="mx-btn" disabled={state.captureBusy || !state.intent.trim()}>
                            {t(
                              state.pendingIntent
                                ? "orchestra.board.native.captureRetry"
                                : "orchestra.board.native.captureSave",
                            )}
                          </button>
                        </div>
                      </form>
                    </Show>
                    <Show when={state.scopeForm} keyed>{form=><NativeScopeForm server={ServerConnection.key(props.server)} board={board()} kind={form.kind} initialIDs={scopeActive()?cards().map(c=>c.issue.id):[]} sprint={form.sprintID?board().sprints?.find(s=>s.sprintID===form.sprintID):undefined} onClose={()=>setState('scopeForm',undefined)} onSaved={r=>{if(bound()?.project.id!==r.projectID)return;setState('scopeForm',undefined);void (async()=>{await readActions.refetch();if(bound()?.project.id!==r.projectID)return;setState({epic:undefined,campaign:r.kind==='campaign'?r.scopeID:undefined,sprint:r.kind==='sprint'?r.scopeID:undefined,view:'overview'})})()}}/>}</Show>
                    <Switch>
                      <Match when={state.view === "overview"}>
                        <section class="board-rail native-section">
                          <h2>{t(scopeActive()?"orchestra.board.native.scopeProgress":"orchestra.board.native.progress")}</h2>
                          <b>
                            {t("orchestra.board.native.closedCount", {
                              closed: String(cards().filter(isClosed).length),
                              total: String(cards().filter((card) => card.kind !== "legacy").length),
                            })}
                          </b>
                          <p class="board-quiet">{t("orchestra.board.native.progressHint")}</p>
                          <button class="mx-btn" onClick={() => setState("view", "execution")}>
                            {t("orchestra.board.native.view.execution")}
                          </button>
                        </section>
                        <Show when={scopeActive()} fallback={<>
                        <section class="native-section native-scope-map">
                          <h2>{t('orchestra.board.native.scope')}</h2><h3>{t('orchestra.board.native.epics')}</h3>
                          <For each={board().epics} fallback={<p class="board-quiet">{t('orchestra.board.native.noEpics')}</p>}>{epic=><button type="button" class="board-row native-scope-row" onClick={()=>setState({epic:epic.number,campaign:undefined,sprint:undefined,view:'overview'})}><span class="board-row-title">{epic.title}</span><span class="board-quiet">{t('orchestra.board.native.closedCount',{closed:String(board().cards.filter(c=>c.issue.epic===epic.number&&isClosed(c)).length),total:String(board().cards.filter(c=>c.issue.epic===epic.number).length)})}</span></button>}</For>
                          <Show when={board().cards.some(c=>c.issue.epic===null)}><button type="button" class="board-row native-scope-row" onClick={()=>setState({epic:null,campaign:undefined,sprint:undefined,view:'overview'})}><span class="board-row-title">{t('orchestra.board.native.unassigned')}</span><span class="board-quiet">{board().cards.filter(c=>c.issue.epic===null).length}</span></button></Show>
                          <div class="native-board-tools"><h3>{t('orchestra.board.native.campaigns')}</h3><Show when={scopeWritable}><button type="button" class="mx-btn" onClick={()=>setState('scopeForm',{kind:'campaign'})}>{t('orchestra.board.native.newCampaign')}</button></Show></div>
                          <For each={board().campaigns??[]} fallback={<p class="board-quiet">{t('orchestra.board.native.noCampaigns')}</p>}>{campaign=><button type="button" class="board-row native-scope-row" onClick={()=>setState({epic:undefined,campaign:campaign.campaignID,sprint:undefined,view:'overview'})}><span class="board-row-title">{campaign.title}</span><span class="board-quiet">{t('orchestra.board.native.scopeSelected',{count:String(campaign.memberWPIDs.length)})} · {t('orchestra.board.native.scopeActiveClaims',{count:String(campaign.activeWPIDs.length)})} · {t('orchestra.board.native.scopeRefCount',{count:String(campaign.memberWPIDs.length-campaign.acquiredWPIDs.length)})}</span><Show when={campaign.budgetUsd!==null}><small class="board-quiet">{t('orchestra.board.native.scopeCap',{amount:String(campaign.budgetUsd)})}</small></Show></button>}</For>
                          <div class="native-board-tools"><h3>{t('orchestra.board.native.sprints')}</h3><Show when={scopeWritable}><button type="button" class="mx-btn" onClick={()=>setState('scopeForm',{kind:'sprint'})}>{t('orchestra.board.native.newSprint')}</button></Show></div>
                          <For each={board().sprints??[]} fallback={<p class="board-quiet">{t('orchestra.board.native.noSprints')}</p>}>{sprint=><div class="native-board-tools native-scope-sprint"><button type="button" class="board-row native-scope-row" onClick={()=>setState({epic:undefined,campaign:undefined,sprint:sprint.sprintID,view:'overview'})}><span class="board-row-title">{sprint.title}</span><span class="board-quiet">{t('orchestra.board.native.scopeSelected',{count:String(sprint.memberWPIDs.length)})}</span></button><Show when={scopeWritable}><button type="button" class="mx-btn" onClick={()=>setState('scopeForm',{kind:'sprint',sprintID:sprint.sprintID})}>{t('orchestra.board.native.editSprint')}</button></Show></div>}</For>
                        </section>
                        </>}>
                          <section class="native-section native-scope-overview">
                            <div class="native-board-tools"><h2>{t("orchestra.board.native.workPackages")}</h2><span class="board-quiet">{t('orchestra.board.native.scopeSelected',{count:String(cards().length)})}</span></div>
                            <Show when={selectedCampaign()}>{c=><p class="board-quiet">{t('orchestra.board.native.scopeActiveClaims',{count:String(c().activeWPIDs.length)})} · {t('orchestra.board.native.scopeRefCount',{count:String(c().memberWPIDs.length-c().acquiredWPIDs.length)})}</p>}</Show>
                            <div class="native-row-list"><For each={cards()} fallback={<p class="board-quiet">{t('orchestra.board.col.empty')}</p>}>{card=><CardRow card={card}/>}</For></div>
                          </section>
                        </Show>
                      </Match>
                      <Match when={state.view === "backlog"}>
                        <div class="native-section">
                          <h2>{title("entry")}</h2>
                          <div class="native-row-list">
                            <For
                              each={cards().filter((card) => card.kind === "entry")}
                              fallback={<p class="board-quiet">{t("orchestra.board.col.empty")}</p>}
                            >
                              {(card) => <CardRow card={card} />}
                            </For>
                          </div>
                        </div>
                      </Match>
                      <Match when={state.view === "execution"}>
                        <Kanban />
                      </Match>
                      <Match when={state.view === "decisions"}>
                        <section class="board-rail native-section">
                          <h2>{t("orchestra.board.native.view.decisions")}</h2>
                          <For
                            each={nativeQuestions()}
                            fallback={<p class="board-quiet">{t("orchestra.board.native.noNativeDecisions")}</p>}
                          >
                            {(question) => (
                              <article>
                                <p>{question.text}</p>
                                <p class="board-quiet">{t("orchestra.board.native.decisionPending")}</p>
                              </article>
                            )}
                          </For>
                          <p class="board-quiet">{t("orchestra.board.native.readOnly")}</p>
                        </section>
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
                              <button type="button" class="mx-btn" onClick={close}>
                                {t("orchestra.board.backToBoard")}
                              </button>
                              <span class="board-id">{card().issue.ref}</span>
                              <h2 data-native-workroom-title tabindex={-1}>
                                {card().issue.title}
                              </h2>
                              <span class="board-quiet">
                                {laneOf(card()) ? title(laneOf(card())!) : t("orchestra.board.native.legacy")}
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
                                  <Show when={verifiedPlan()?.tasks} fallback={<p class="board-quiet">{t('orchestra.board.native.tasksUnavailable')}</p>}>{tasks=><div class="native-task-list"><p class="board-quiet">{t('orchestra.board.native.taskDefinitionHint')}</p><For each={tasks()}>{task=><details class="native-plan-part" data-native-task-id={task.id}><summary><span>{task.title}</span> · <span class="board-quiet">{t('orchestra.board.native.taskDefinition.'+(task.taskAcceptance&&task.taskMandateStatus==='accepted'?'accepted':task.definitionStatus))}</span></summary><Show when={task.executionReadiness}>{readiness=><p class="board-quiet">{t('orchestra.board.native.taskReadiness.'+readiness())}</p>}</Show><Show when={(task.taskMandateStatus==='review-recorded'&&task.taskReviewResult||task.taskMandateStatus==='grade-recorded'&&task.taskGradeResult||task.taskMandateStatus==='review-bound'&&task.taskReviewBlocked)?undefined:task.taskMandateStatus}>{status=><p class="native-task-status" data-status={status()}>{t('orchestra.board.native.taskMandate.'+status())}</p>}</Show><Show when={task.taskReviewBlocked}>{blocked=><><p class="native-task-status" data-status="turn-held">{t('orchestra.board.native.taskReviewBlocked')}</p><ul class="board-quiet"><For each={blocked().receipt.blockers}>{b=><li>{b.reason}{b.ref?' ('+b.ref+')':''}</li>}</For></ul></>}</Show><Show when={!task.taskGradeResult&&task.taskReviewResult}>{result=><p class="native-task-status" data-status="review-recorded">{t('orchestra.board.native.taskReviewVerdict.'+result().verdict)}</p>}</Show><Show when={task.taskMandateStatus==='grade-recorded'?task.taskGradeResult:undefined}>{result=><p class="native-task-status" data-status="grade-recorded">{t('orchestra.board.native.taskGradeOutcome.'+result().proof.evaluation.outcome)}</p>}</Show><BoardDocument text={task.goal} links={false}/><Show when={task.executionWorkflow}>{w=><div class="native-task-scope"><span class="board-quiet">{t('orchestra.board.native.taskWriteScope')}</span><Show when={w().writePaths.length} fallback={<span class="board-quiet">{t('orchestra.board.native.taskReadOnly')}</span>}><For each={w().writePaths}>{p=><code>{p}</code>}</For></Show></div>}</Show><details class="native-task-evidence"><summary>{t('orchestra.board.native.taskEvidence')}</summary><Show when={task.taskAdmission}>{admission=><p><span class="board-quiet">{t('orchestra.board.native.taskAdmissionReceipt',{seq:String(admission().admittedSeq)})}</span><span class="board-id">{admission().promptID}</span></p>}</Show><Show when={task.taskTurn}>{turn=><p><span class="board-quiet">{t('orchestra.board.native.taskTurnReceipt',{position:turn().position})}</span><span class="board-id">{turn().receipt.stepEndedEventID}</span></p>}</Show><Show when={task.taskHeld}>{held=><p><span class="board-quiet">{t('orchestra.board.native.taskHeldReceipt')}</span><span class="board-id">{held().receipt.executionAttemptID}</span></p>}</Show><Show when={task.taskCandidate}>{c=><p><span class="board-quiet">{t('orchestra.board.native.taskCandidateReceipt')}</span><span class="board-id">{c().receipt.tree} · {c().receipt.sha256}</span><span class="board-id">{c().receipt.artifactRef}</span></p>}</Show><Show when={task.taskReview}>{review=><p><span class="board-quiet">{t('orchestra.board.native.taskReviewReceipt')}</span><span class="board-id">{review().model.providerID}/{review().model.id} · {review().reviewerSessionID}</span></p>}</Show><Show when={task.taskReviewBlocked}>{blocked=><p><span class="board-quiet">{t('orchestra.board.native.taskReviewBlockedReceipt')}</span><span class="board-id">{blocked().receipt.replyID} · {blocked().eventID}</span></p>}</Show><Show when={task.taskReviewResult}>{result=><p><span class="board-quiet">{t('orchestra.board.native.taskReviewResultReceipt')}</span><span class="board-id">{result().reviewReceiptID}</span><span class="board-id">{result().receipt.successEventID}</span></p>}</Show><Show when={task.taskGradeResult}>{result=><><p><span class="board-quiet">{t('orchestra.board.native.taskGradeResultReceipt')}</span><span class="board-id">{result().proof.anchor}</span><span class="board-id">{result().eventID}</span></p><For each={result().proof.checklist}>{check=><p><span class="board-quiet">{check.item} · {t('orchestra.board.native.taskGradeCheck.'+check.verdict)}</span><span class="board-id">#{check.seq} · {check.oracle}</span></p>}</For></>}</Show><Show when={task.taskAcceptance}>{accepted=><p><span class="board-quiet">{t('orchestra.board.native.taskAcceptanceEvidence')}</span><span class="board-id">{accepted().proof.commitSHA}</span><span class="board-id">{accepted().proof.acceptedRef}</span></p>}</Show><Show when={task.taskDependencyBasis}>{basis=><p><span class="board-quiet">{t('orchestra.board.native.taskDependencyBasisEvidence')}</span><span class="board-id">{basis().commitSHA}</span><span class="board-id">{basis().acceptanceEventID}</span></p>}</Show><Show when={task.executionWorkflow}>{w=><p><span class="board-quiet">{t('orchestra.board.native.taskExecutionWorkflow')}</span><span class="board-id">{w().documentID} · {w().versionID}</span><span class="board-id">{w().materializationDigest}</span></p>}</Show><span class="board-id">{task.id}</span></details><Show when={task.dependsOn.length}><h4>{t('orchestra.board.native.dependencies')}</h4><ul><For each={task.dependsOn}>{id=><li>{tasks().find(other=>other.id===id)?.title??id}</li>}</For></ul></Show><For each={task.sections}>{section=><details class="native-plan-part"><summary>{t('orchestra.board.native.axiom.'+section.title)}</summary><BoardDocument text={section.body} links={false}/></details>}</For></details>}</For></div>}</Show>
                                  <h3>{t("orchestra.board.native.refs")}</h3>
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
                                  <Show when={card().issue.dependsOn.length}>
                                    <h3>{t("orchestra.board.native.dependencies")}</h3>
                                    <For each={card().issue.dependsOn}>{(ref) => <p class="board-id">{ref}</p>}</For>
                                  </Show>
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
