import { createSignal, onCleanup, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { ServerConnection } from "@/context/server"
import type { ChapterPageProps } from "../../chapter-route"
import { refusal } from "./model"
import type { Card, Snapshot, VerifiedPlan } from "./native-model"

export function NativeWPAction(p:{card:Card;board:Snapshot;plan:VerifiedPlan;server:ChapterPageProps["server"];onRefresh:()=>void}) {
  const t=useLanguage().t,sdk=useServerSDK()
  const [busy,setBusy]=createSignal(false),[problem,setProblem]=createSignal("")
  let active:AbortController|undefined
  const identity=()=>JSON.stringify([ServerConnection.key(p.server),p.board.coreProjectID,p.board.project.id,p.card.issue.id,p.plan.planRef])
  const action=()=>{
    if(p.plan.through!==p.board.through||p.card.native?.planRef!==p.plan.planRef||p.card.issue.paused||p.card.issue.holdBeforeMerge)return
    return p.plan.wpAction
  }
  const label=()=>{const a=action();return a?.kind==="start"&&a.status==="promoted"?"recover":a?.kind??"prepare"}
  const submit=async()=>{
    const step=action();if(!step||busy())return
    const scope=identity(),{coreProjectID,project}=p.board,issueID=p.card.issue.id
    const input={coreProjectID,projectID:project.id,issueID}
    const controller=new AbortController();active=controller;setBusy(true);setProblem("")
    try{
      const api=sdk().orchestra["server.board"],options={signal:controller.signal}
      const result=step.kind==="prepare"?await api.nativeWPIntegrationPrepare({...input,taskID:step.taskID,acceptanceEventID:step.acceptanceEventID,expectedTaskRevision:step.expectedTaskRevision},options)
        :step.kind==="start"?await api.nativeWPAssessmentStart({...input,queueEventID:step.queueEventID,expectedRevision:step.expectedRevision},options)
        :await api.nativeWPClose({...input,assessmentEventID:step.assessmentEventID,expectedRevision:step.expectedRevision},options)
      if(controller.signal.aborted||identity()!==scope)return
      if(result.coreProjectID!==coreProjectID||result.projectID!==project.id||result.issueID!==issueID)throw Error("WP action receipt scope mismatch")
      if(step.kind==="prepare"&&(result.kind!=="wp-integration-queued"||result.acceptanceEventID!==step.acceptanceEventID||result.taskID!==step.taskID||result.expectedTaskRevision!==step.expectedTaskRevision||result.wakeRequested!==false))throw Error("WP integration queue receipt mismatch")
      if(step.kind==="start"&&(result.kind!=="wp-assessment-recorded"||result.queueEventID!==step.queueEventID||result.expectedRevision!==step.expectedRevision))throw Error("General assessment receipt mismatch")
      if(step.kind==="close"&&(result.kind!=="wp-officially-closed"||result.assessmentEventID!==step.assessmentEventID||result.expectedRevision!==step.expectedRevision||result.status!=="officially-closed"))throw Error("WP official closure receipt mismatch")
      p.onRefresh()
    }catch(e){if(!controller.signal.aborted&&identity()===scope)setProblem(refusal(e)??t("orchestra.board.native.taskActionUnconfirmed"))}
    finally{if(active===controller)setBusy(false)}
  }
  onCleanup(()=>active?.abort())
  return <Show when={action()}><section class="native-checkpoint-action" data-native-wp-action>
    <p class="board-quiet">{t("orchestra.board.native.wpAction."+label()+".hint")}</p>
    <Show when={problem()}><p role="alert">{problem()}</p></Show>
    <div class="native-action-buttons">
      <Show when={problem()}><button type="button" class="mx-btn" classList={{primary:!busy()}} disabled={busy()} onClick={()=>{setProblem("");p.onRefresh()}}>{t("orchestra.board.native.refresh")}</button></Show>
      <button type="button" class="mx-btn" classList={{primary:!busy()&&!problem()}} disabled={busy()||!!problem()} onClick={()=>void submit()}>{t(busy()?"orchestra.board.native.taskActionWorking":"orchestra.board.native.wpAction."+label())}</button>
    </div>
  </section></Show>
}
