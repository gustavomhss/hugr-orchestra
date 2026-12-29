import {createEffect,createMemo,createResource,createSignal,For,onCleanup,Show} from "solid-js"
import type {ServerBoardNativeInsightsOutput,ServerBoardNativeProjectOutput} from "@orchestra/client"
import {useLanguage} from "@/context/language"
import {useServerSDK} from "@/context/server-sdk"
import {refusal} from "./model"

type Project = Extract<ServerBoardNativeProjectOutput,{kind:"bound"}>
type Result = Extract<ServerBoardNativeInsightsOutput,{kind:"bound"}>
type Period = Result["period"]
type Scope = Result["scope"]
type Metrics = Result["totals"]
const periods = ["day","week","month","quarter","semester","year","custom"] as const

export default function NativeInsights(p:{project:Project;visible:boolean;server:string;scope:Scope;scopeID?:string;onOpen:(id:string)=>void}) {
  const language=useLanguage(), t=language.t, sdk=useServerSDK()
  const api=()=>sdk().orchestra["server.board"]
  const [period,setPeriod]=createSignal<Period>("month"),[timezone,setTimezone]=createSignal("UTC"),[from,setFrom]=createSignal(""),[to,setTo]=createSignal("")
  const [applied,setApplied]=createSignal<{period:Period;timezone:string;fromDate?:string;toDate?:string}>({period:"month",timezone:"UTC"})
  const source=createMemo(()=>p.visible&&({server:p.server,coreProjectID:p.project.coreProjectID,projectID:p.project.project.id,through:p.project.through,scope:p.scope,scopeID:p.scopeID,...applied()}))
  const sourceKey=()=>JSON.stringify(source())
  let abort:AbortController|undefined
  const [value,actions]=createResource(source,async x=>{
    abort?.abort();const request=new AbortController();abort=request
    const key=JSON.stringify(x),{server,projectID,through,...query}=x
    const result=await api().nativeInsights(query,{signal:request.signal})
    if(result.coreProjectID!==x.coreProjectID||(result.kind==="bound"&&(result.projectID!==x.projectID||result.scope!==x.scope||result.scopeID!==(x.scopeID??null)||result.period!==x.period||result.timezone!==x.timezone)))throw Error("Insights identity mismatch")
    return {key,result}
  })
  createEffect(()=>{if(!p.visible)abort?.abort()})
  onCleanup(()=>abort?.abort())
  const current=createMemo(()=>{const r=value.loading||value.error?undefined:value();return r?.key===sourceKey()?r.result:undefined})
  const measured=()=>{const r=current();return r?.kind==="bound"?r:undefined}
  const number=(n:number|null)=>n===null?"—":new Intl.NumberFormat(language.intl(),{maximumFractionDigits:2}).format(n)
  const money=(n:number|null)=>n===null?"—":new Intl.NumberFormat(language.intl(),{style:"currency",currency:"USD",currencyDisplay:"code",maximumFractionDigits:6}).format(n)
  const elapsed=(n:number|null)=>n===null?"—":number(n/1000)+" s"
  const time=(at:number,zone:string)=>new Intl.DateTimeFormat(language.intl(),{dateStyle:"medium",timeStyle:"short",timeZone:zone}).format(at)
  const tokens=(n:Metrics["tokens"])=>n===null?null:n.input+n.output+n.reasoning+n.cacheRead+n.cacheWrite
  function MetricsLine(q:{m:Metrics}) {
    return <div class="native-insight-mini">
      <span>{t("orchestra.board.native.metrics.steps")}: <b>{number(q.m.settled)}</b></span>
      <span>{t("orchestra.board.native.metrics.cost")}: <b>{money(q.m.usd)}</b></span>
      <span>{t("orchestra.board.native.metrics.tokens")}: <b>{number(tokens(q.m.tokens))}</b></span>
      <span>{t("orchestra.board.native.metrics.errors")}: <b>{number(q.m.errors)}</b></span>
      <Show when={q.m.partial}><small class="board-quiet">{t("orchestra.board.native.metrics.partial")}</small></Show>
    </div>
  }
  return <section class="native-section native-insights">
    <form class="native-metric-controls" onSubmit={e=>{e.preventDefault();setApplied({period:period(),timezone:timezone().trim(),...(period()==="custom"?{fromDate:from(),toDate:to()}:{})})}}>
      <label>{t("orchestra.board.native.metrics.period")}<select value={period()} onChange={e=>setPeriod(e.currentTarget.value as Period)}><For each={periods}>{v=><option value={v}>{t(`orchestra.board.native.metrics.period.${v}`)}</option>}</For></select></label>
      <label>{t("orchestra.board.native.metrics.timezone")}<input value={timezone()} onInput={e=>setTimezone(e.currentTarget.value)} required placeholder="UTC"/></label>
      <Show when={period()==="custom"}>
        <label>{t("orchestra.board.native.metrics.from")}<input type="date" value={from()} onInput={e=>setFrom(e.currentTarget.value)} required/></label>
        <label>{t("orchestra.board.native.metrics.to")}<input type="date" value={to()} onInput={e=>setTo(e.currentTarget.value)} required/></label>
      </Show>
      <button class="mx-btn" type="submit">{t("orchestra.board.native.metrics.apply")}</button>
      <button class="mx-btn" type="button" onClick={()=>void actions.refetch()}>{t("orchestra.board.native.metrics.refresh")}</button>
    </form>
    <Show when={value.loading}><p role="status">{t("orchestra.board.loading")}</p></Show>
    <Show when={value.error}><p role="alert">{refusal(value.error)??t("orchestra.board.native.metrics.readFailed")}</p></Show>
    <Show when={current()?.kind==="unsupported"}><p class="board-quiet">{t("orchestra.board.native.metrics.unsupported")}</p></Show>
    <Show when={measured()} keyed>{m=><>
      <div>
        <p class="board-quiet">{time(m.from,m.timezone)} → {time(m.to,m.timezone)} ({t("orchestra.board.native.metrics.endExclusive")})</p>
        <p class="board-quiet">{t("orchestra.board.native.metrics.asOf")}: {time(m.asOf,m.timezone)} · {m.timezone}</p>
        <p class="board-quiet">{t(m.membership==="campaign-acquired"?"orchestra.board.native.metrics.campaignBasis":"orchestra.board.native.metrics.currentBasis",{members:String(m.memberCount),shared:String(m.sharedWPCount)})}</p>
      </div>
      <div class="native-metric-grid">
        <article class="board-rail"><small>{t("orchestra.board.native.metrics.cost")}</small><b>{money(m.totals.usd)}</b><small class="board-quiet">{t("orchestra.board.native.metrics.chargeCoverage",{known:String(m.totals.knownCost),unknown:String(m.totals.unknownCost)})}</small></article>
        <article class="board-rail"><small>{t("orchestra.board.native.metrics.tokens")}</small><b>{number(tokens(m.totals.tokens))}</b><small class="board-quiet">{t("orchestra.board.native.metrics.usageCoverage",{known:String(m.totals.knownUsage),unknown:String(m.totals.unknownUsage)})}</small></article>
        <article class="board-rail"><small>{t("orchestra.board.native.metrics.accepted")}</small><b>{number(m.delivery.acceptedWP)}</b><small class="board-quiet">{t("orchestra.board.native.metrics.undated",{count:String(m.delivery.undatedAcceptances)})}</small></article>
        <article class="board-rail"><small>{t("orchestra.board.native.metrics.elapsed")}</small><b>{elapsed(m.totals.durationMs)}</b><small class="board-quiet">{t("orchestra.board.native.metrics.elapsedHint")}</small></article>
      </div>
      <Show when={m.totals.tokens}>{n=><div class="native-insight-mini board-rail">
        <span>{t("orchestra.board.native.metrics.tokenInput")}: <b>{number(n().input)}</b></span>
        <span>{t("orchestra.board.native.metrics.tokenOutput")}: <b>{number(n().output)}</b></span>
        <span>{t("orchestra.board.native.metrics.tokenReasoning")}: <b>{number(n().reasoning)}</b></span>
        <span>{t("orchestra.board.native.metrics.tokenCacheRead")}: <b>{number(n().cacheRead)}</b></span>
        <span>{t("orchestra.board.native.metrics.tokenCacheWrite")}: <b>{number(n().cacheWrite)}</b></span>
      </div>}</Show>
      <div class="native-insight-mini board-rail">
        <span>{t("orchestra.board.native.metrics.started")}: <b>{number(m.totals.started)}</b></span>
        <span>{t("orchestra.board.native.metrics.steps")}: <b>{number(m.totals.settled)}</b></span>
        <span>{t("orchestra.board.native.metrics.incomplete")}: <b>{number(m.totals.incomplete)}</b></span>
        <span>{t("orchestra.board.native.metrics.errors")}: <b>{number(m.totals.errors)}</b></span>
        <span>{t("orchestra.board.native.metrics.toolCalls")}: <b>{number(m.totals.toolCalls)}</b></span>
        <span>{t("orchestra.board.native.metrics.toolErrors")}: <b>{number(m.totals.toolErrors)}</b></span>
        <span>{t("orchestra.board.native.metrics.unmatched")}: <b>{number(m.totals.unmatchedToolErrors)}</b></span>
        <span>{t("orchestra.board.native.metrics.reviewFixes")}: <b>{number(m.delivery.reviewFixes)}</b></span>
      </div>
      <section class="native-section"><h2>{t("orchestra.board.native.metrics.models")}</h2>
        <For each={m.byModel} fallback={<p class="board-quiet">{t("orchestra.board.native.metrics.noFacts")}</p>}>{g=><article class="board-rail native-metric-row"><div><b>{g.seat}</b><span class="board-quiet">{g.provider} / {g.model}<Show when={g.variant}> · {g.variant}</Show></span></div><MetricsLine m={g.metrics}/></article>}</For>
      </section>
      <section class="native-section"><h2>{t("orchestra.board.native.metrics.workPackages")}</h2>
        <For each={m.byWP} fallback={<p class="board-quiet">{t("orchestra.board.native.metrics.noFacts")}</p>}>{g=><article class="board-rail native-metric-row"><button data-native-card-id={g.issueID} class="mx-btn" onClick={()=>p.onOpen(g.issueID)}><small>{g.ref}</small> {g.title}</button><MetricsLine m={g.metrics}/></article>}</For>
      </section>
      <Show when={m.unallocatedRootActivity}>{r=><section class="native-section"><h2>{t("orchestra.board.native.metrics.unallocated")}</h2><p class="board-quiet">{t("orchestra.board.native.metrics.unallocatedHint")}</p><MetricsLine m={r()}/></section>}</Show>
      <section class="board-rail native-section"><h2>{t("orchestra.board.native.metrics.coverage")}</h2>
        <p>{t("orchestra.board.native.metrics.proofCoverage",{legacy:String(m.legacyWPCount),invalid:String(m.coverage.invalidMetadata),unavailable:String(m.coverage.unavailableAttribution),ambiguous:String(m.coverage.ambiguousFacts)})}</p><p class="board-quiet">{t("orchestra.board.native.metrics.unqualified")}</p>
      </section>
    </>}</Show>
  </section>
}
