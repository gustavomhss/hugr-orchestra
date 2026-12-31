import { createSignal, createResource, onCleanup, Show, For } from "solid-js"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { ServerConnection } from "@/context/server"
import type { ChapterPageProps } from "../../chapter-route"
import { refusal } from "./model"
import type { Card, Snapshot, Preparation } from "./native-model"

export default function NativePlanningStage(p: { card: Card; board: Snapshot; server: ChapterPageProps["server"]; onRefresh: () => void }) {
    const t = useLanguage().t
    const sdk = useServerSDK()
    const api = () => sdk().orchestra["server.board"]
    const [authority,setAuthority]=createSignal(''),[pending,setPending]=createSignal(''),[busy,setBusy]=createSignal(false),[problem,setProblem]=createSignal(''),[saved,setSaved]=createSignal<Preparation|null>(null)
    const [savedKey,setSavedKey]=createSignal(''),[clarificationDraft,setClarificationDraft]=createSignal<{key:string;text:string}>(),[confirmedClarification,setConfirmedClarification]=createSignal('')
    let readAbort:AbortController|undefined,writeAbort:AbortController|undefined
    const key=()=>JSON.stringify([ServerConnection.key(p.server),p.board.coreProjectID,p.board.project.id,p.card.issue.id,p.card.native?.revision??-1,p.board.through])
    const identity=()=>JSON.stringify([ServerConnection.key(p.server),p.board.coreProjectID,p.board.project.id,p.card.issue.id])
    const [available,actions]=createResource(key,async()=>{
      readAbort?.abort();const controller=new AbortController();readAbort=controller
      const {coreProjectID,project}=p.board,issueID=p.card.issue.id
      const result=await api().nativePlanning({coreProjectID,issueID},{signal:controller.signal})
      if(result.coreProjectID!==coreProjectID||result.issueID!==issueID||(result.availability!=='disabled'&&result.projectID!==project.id))throw new Error('Planning authority scope mismatch')
      return result
    })
    const current=()=>{if(available.loading||available.error)return undefined;const a=available();return a?.coreProjectID===p.board.coreProjectID&&a.issueID===p.card.issue.id&&(a.projectID===p.board.project.id||a.availability==='disabled')?a:undefined}
    const picked=()=>pending()||authority()||(current()?.authorities.length===1?current()!.authorities[0]!.sessionID:'')
    const preparation=()=>{const observed=current();if(!observed||observed.availability==='unavailable'||observed.availability==='disabled')return null;const p=observed?.preparation;return p?.authorityInputID?p:(savedKey()===key()?saved()??p:p)}
    // A retained review repair reuses the existing admission and seat, not a new staging request.
    const clarification=()=>{const a=current()?.preparation;return a?.admissionOutcome==='CLARIFY'?a.admissionClarification:undefined}
    const repair=()=>p.card.native?.column==='archie-plan'&&!!p.card.native.planRef&&!!current()?.preparation?.startCheckpoint
    const clarificationKey=(receiptID:string)=>JSON.stringify([identity(),receiptID])
    const clarifyCheckpoint=()=>{const a=current(),c=a?.preparation?.clarifyCheckpoint;return a?.availability==='available'&&c&&c.priorReceiptID===clarification()?.receiptID&&c.expectedRevision===p.card.native?.revision&&confirmedClarification()!==clarificationKey(c.priorReceiptID)?c:undefined}
    const clarificationText=()=>{const c=clarifyCheckpoint(),draft=clarificationDraft();return c&&draft?.key===clarificationKey(c.priorReceiptID)?draft.text:''}
    const editClarification=(text:string)=>{const c=clarifyCheckpoint();if(c)setClarificationDraft({key:clarificationKey(c.priorReceiptID),text})}
    const both=()=>{const p=preparation();return !!p?.authorityInputID&&(!!p.planningInputID&&p.planningStatus!=='not-prepared'||repair())&&(p.authorityStatus==='queued'||p.authorityStatus==='promoted')}
    const statusText=()=>{const p=preparation();if(!p)return '';if(repair())return t(p.planningStatus==='promoted'?'orchestra.board.native.repairRecoverHint':'orchestra.board.native.repairReady');return p.admissionOutcome==='READY_TO_DRAFT'?t('orchestra.board.native.admissionReady'):p.admissionOutcome==='CLARIFY'?t('orchestra.board.native.admissionClarify'):p.admissionOutcome==='ORIENT'?t('orchestra.board.native.admissionOrient'):p.authorityStatus==='promoted'?t('orchestra.board.native.admissionUnknown'):both()?t('orchestra.board.native.stageSaved'):p.planningInputID||p.authorityStatus==='request-recorded'?t('orchestra.board.native.stagePartial'):''}

    const submit=async()=>{
      const choice=picked(),a=current(),scope=identity();if(busy()||!choice||(!pending()&&!a?.authorities.some(item=>item.sessionID===choice)))return
      const {coreProjectID,project}=p.board,issueID=p.card.issue.id
      setPending(choice);setBusy(true);setProblem('');const controller=new AbortController();writeAbort=controller
      try{const result=await api().nativeStage({coreProjectID,issueID,projectID:project.id,authoritySessionID:choice},{signal:controller.signal});if(controller.signal.aborted||identity()!==scope)return
        if(result.coreProjectID!==coreProjectID||result.projectID!==project.id||result.issueID!==issueID||result.authoritySessionID!==choice||!result.sessionID||!result.inputID||!result.dispatchEventID||!result.authorityInputID||(result.authorityStatus!=='queued'&&result.authorityStatus!=='promoted'))throw new Error('Planning stage receipt mismatch')
        setSavedKey(key());setSaved({planningInputID:result.inputID,planningStatus:result.status,authorityInputID:result.authorityInputID,authorityStatus:result.authorityStatus,admissionOutcome:result.admissionOutcome});setPending('');p.onRefresh();void actions.refetch()
      }catch(e){if(!controller.signal.aborted&&identity()===scope){setProblem(refusal(e)??t('orchestra.board.native.stageUnconfirmed'));p.onRefresh()}}
      finally{if(writeAbort===controller)setBusy(false)}
    }
    // Only an exact server-observed checkpoint offers the separate, explicit cost-bearing start action.
    const [started,setStarted]=createSignal(''),[confirmedRepair,setConfirmedRepair]=createSignal('')
    const checkpointKey=(c:{dispatchEventID:string;expectedRevision:number})=>JSON.stringify([c.dispatchEventID,c.expectedRevision])
    const startCheckpoint=()=>{const a=current(),checkpoint=a?.preparation?.startCheckpoint,outcome=a?.preparation?.admissionOutcome;return a?.availability==='available'&&(!outcome||outcome==='READY_TO_DRAFT')&&checkpoint&&checkpoint.expectedRevision===p.card.native?.revision&&(!repair()||confirmedRepair()!==checkpointKey(checkpoint))?checkpoint:undefined}
    const start=async()=>{
      const checkpoint=startCheckpoint(),scope=identity()
      if(busy()||!checkpoint)return
      const {coreProjectID,project}=p.board,issueID=p.card.issue.id,previousPlan=repair()?p.card.native?.planRef:undefined
      setBusy(true);setProblem('');setStarted('')
      const controller=new AbortController();writeAbort=controller
      try{
        const result=await api().nativePlanningStart({coreProjectID,issueID,projectID:project.id,...checkpoint},{signal:controller.signal})
        if(controller.signal.aborted||identity()!==scope)return
        if(result.coreProjectID!==coreProjectID||result.projectID!==project.id||result.issueID!==issueID||result.dispatchEventID!==checkpoint.dispatchEventID||result.revision!==checkpoint.expectedRevision||(result.kind!=='admission-recorded'&&result.kind!=='plan-ready')||(previousPlan&&(result.kind!=='plan-ready'||!result.planRef||result.planRef===previousPlan||!result.eventID)))throw Error('Planning start receipt mismatch')
        if(result.kind==='plan-ready'){setStarted(t('orchestra.board.native.startPlanReady'));if(previousPlan)setConfirmedRepair(checkpointKey(checkpoint))}
        p.onRefresh();void actions.refetch()
      }catch(e){if(!controller.signal.aborted&&identity()===scope){setProblem(refusal(e)??t('orchestra.board.native.startUnconfirmed'));p.onRefresh();void actions.refetch()}}
      finally{if(writeAbort===controller)setBusy(false)}
    }
    const clarify=async()=>{
      const checkpoint=clarifyCheckpoint(),scope=identity(),clarification=clarificationText().trim()
      if(busy()||!checkpoint||!clarification)return
      const {coreProjectID,project}=p.board,issueID=p.card.issue.id
      setBusy(true);setProblem('');setSaved(null);setSavedKey('')
      const controller=new AbortController();writeAbort=controller
      try{
        const result=await api().nativeAdmissionClarify({coreProjectID,issueID,projectID:project.id,...checkpoint,clarification},{signal:controller.signal})
        if(controller.signal.aborted||identity()!==scope)return
        if(result.kind!=='admission-clarified'||result.coreProjectID!==coreProjectID||result.projectID!==project.id||result.issueID!==issueID||result.priorReceiptID!==checkpoint.priorReceiptID||result.revision!==checkpoint.expectedRevision+1||!result.eventID)throw Error('Clarification receipt mismatch')
        setConfirmedClarification(clarificationKey(checkpoint.priorReceiptID));setClarificationDraft(undefined);setStarted('');p.onRefresh();void actions.refetch()
      }catch(e){if(!controller.signal.aborted&&identity()===scope){setProblem(refusal(e)??t('orchestra.board.native.clarifyUnconfirmed'));p.onRefresh();void actions.refetch()}}
      finally{if(writeAbort===controller)setBusy(false)}
    }
    onCleanup(()=>{readAbort?.abort();writeAbort?.abort()})
    return <Show when={current()?.availability!=='disabled'&&(!current()||current()!.availability!=='disabled')}>
      <section class="native-checkpoint-action native-planning-stage">
        <h3>{t('orchestra.board.native.stage.archie-plan')}</h3>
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
          <Show when={current()?.availability==='available'||pending()}><button type="button" class="mx-btn" classList={{primary:!busy()&&!!picked()}} disabled={busy()||!picked()} onClick={()=>void submit()}>{t(pending()?'orchestra.board.native.stageRetry':'orchestra.board.native.stagePrepare')}</button></Show>
        </>}><p role="status" class={clarification()?"board-held-note":"native-accepted"}>{started()||statusText()}</p>
          <Show when={clarification()}>{item=><div class="native-context-details" data-native-admission-clarification>
            <h4>{t("orchestra.board.native.admissionReason."+item().reason)}</h4>
            <p class="native-text" dir="auto">{item().explanation}</p>
            <Show when={item().unknowns.length}><ul class="board-quiet"><For each={item().unknowns}>{unknown=><li dir="auto">{unknown}</li>}</For></ul></Show>
            <p class="board-quiet">{t("orchestra.board.native.admissionClarificationHeld")}</p>
            <Show when={clarifyCheckpoint()}>
              <label>{t('orchestra.board.native.clarifyLabel')}<textarea value={clarificationText()} maxLength={4096} rows={3} disabled={busy()} onInput={e=>editClarification(e.currentTarget.value)} /></label>
              <button type="button" class="mx-btn primary" disabled={busy()||!clarificationText().trim()} onClick={()=>void clarify()}>{t('orchestra.board.native.clarifyRecord')}</button>
            </Show>
          </div>}</Show>
          <Show when={problem()}><p role="alert">{problem()}</p></Show>
          <Show when={startCheckpoint()}><p class="board-quiet">{t(repair()?'orchestra.board.native.repairHint':'orchestra.board.native.startHint')}</p></Show>
          <div class="native-action-buttons">
            <Show when={startCheckpoint()}><button type="button" class="mx-btn" classList={{primary:!busy()}} disabled={busy()} onClick={()=>void start()}>{t(busy()?'orchestra.board.native.startRunning':repair()?(preparation()?.planningStatus==='promoted'?'orchestra.board.native.repairRecover':'orchestra.board.native.repairStart'):'orchestra.board.native.startPlanning')}</button></Show>
            <button type="button" class="mx-btn" disabled={busy()} onClick={()=>void actions.refetch()}>{t('orchestra.board.native.refresh')}</button>
          </div></Show>
      </section>
    </Show>
  }
