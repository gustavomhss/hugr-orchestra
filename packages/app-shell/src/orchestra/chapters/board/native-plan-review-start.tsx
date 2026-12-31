import { createSignal, onCleanup, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { ServerConnection } from "@/context/server"
import type { ChapterPageProps } from "../../chapter-route"
import { refusal } from "./model"
import type { Card, Snapshot, VerifiedPlan } from "./native-model"

export default function NativePlanReviewStart(p:{card:Card;board:Snapshot;plan:VerifiedPlan;server:ChapterPageProps["server"];onRefresh:()=>void}) {
  const t=useLanguage().t,sdk=useServerSDK()
  const [busy,setBusy]=createSignal(false),[problem,setProblem]=createSignal("")
  let active:AbortController|undefined
  const identity=()=>JSON.stringify([ServerConnection.key(p.server),p.board.coreProjectID,p.board.project.id,p.card.issue.id,p.plan.planRef])
  const checkpoint=()=>p.plan.review.status==="pending"&&p.plan.through===p.board.through&&p.card.native?.column==="lucy-plan"&&p.card.native.planRef===p.plan.planRef&&!p.card.issue.paused&&!p.card.issue.holdBeforeMerge?p.plan.reviewStartCheckpoint:undefined
  const submit=async()=>{
    const start=checkpoint();if(!start||busy())return
    const scope=identity(),{coreProjectID,project}=p.board,issueID=p.card.issue.id,planRef=p.plan.planRef
    setBusy(true);setProblem("")
    const controller=new AbortController();active=controller
    try{
      const result=await sdk().orchestra["server.board"].nativePlanReviewStart({coreProjectID,projectID:project.id,issueID,planRef,...start},{signal:controller.signal})
      if(controller.signal.aborted||identity()!==scope)return
      if(result.kind!=="plan-review-recorded"||result.coreProjectID!==coreProjectID||result.projectID!==project.id||result.issueID!==issueID||result.planRef!==planRef||result.dispatchEventID!==start.dispatchEventID||result.revision!==start.expectedRevision)throw Error("Plan review receipt mismatch")
      p.onRefresh()
    }catch(e){if(!controller.signal.aborted&&identity()===scope){setProblem(refusal(e)??t("orchestra.board.native.reviewStartUnconfirmed"));p.onRefresh()}}
    finally{if(active===controller)setBusy(false)}
  }
  onCleanup(()=>active?.abort())
  return <Show when={checkpoint()}><section class="native-checkpoint-action native-planning-stage" data-native-plan-review-start>
    <h3>{t("orchestra.board.native.planReview.pending")}</h3>
    <p class="board-quiet">{t("orchestra.board.native.reviewStartHint")}</p>
    <Show when={problem()}><p role="alert">{problem()}</p></Show>
    <button type="button" class="mx-btn" classList={{primary:!busy()}} disabled={busy()} onClick={()=>void submit()}>{t(busy()?"orchestra.board.native.reviewStarting":"orchestra.board.native.reviewStart")}</button>
  </section></Show>
}
