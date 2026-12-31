import { createSignal, onCleanup, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { ServerConnection } from "@/context/server"
import type { ChapterPageProps } from "../../chapter-route"
import { refusal } from "./model"
import type { Card, Snapshot, VerifiedPlan, NativeTask } from "./native-model"

export function NativeTaskAction(p:{card:Card;board:Snapshot;plan:VerifiedPlan;task:NativeTask;primary?:boolean;server:ChapterPageProps["server"];onRefresh:()=>void}) {
  const t=useLanguage().t,sdk=useServerSDK()
  const [busy,setBusy]=createSignal(false),[problem,setProblem]=createSignal("")
  let active:AbortController|undefined
  const identity=()=>JSON.stringify([ServerConnection.key(p.server),p.board.coreProjectID,p.board.project.id,p.card.issue.id,p.plan.planRef,p.task.id])
  const current=()=>p.plan.through===p.board.through&&p.card.native?.column==="backend"&&p.card.native.planRef===p.plan.planRef&&!p.card.issue.paused&&!p.card.issue.holdBeforeMerge&&p.plan.review.status==="recorded-approval"
  const action=()=>{
    if(!current())return
    const task=p.task
    if(task.taskPrepareCheckpoint)return {kind:"prepare" as const,checkpoint:task.taskPrepareCheckpoint,label:"taskPrepareAction",hint:"taskPrepareHint"}
    if(task.taskStartCheckpoint)return {kind:"start" as const,checkpoint:task.taskStartCheckpoint,label:task.taskStartCheckpoint.status==="promoted"?"taskRecoverAction":"taskStartAction",hint:task.taskStartCheckpoint.status==="promoted"?"taskRecoverHint":"taskStartHint"}
    if(task.taskReviewPrepareCheckpoint)return {kind:"review-prepare" as const,checkpoint:task.taskReviewPrepareCheckpoint,label:"taskReviewPrepareAction",hint:"taskReviewPrepareHint"}
    if(task.taskReviewStartCheckpoint)return {kind:"review-start" as const,checkpoint:task.taskReviewStartCheckpoint,label:"taskReviewStartAction",hint:"taskReviewStartHint"}
    if(task.taskGradeStartCheckpoint)return {kind:"grade" as const,checkpoint:task.taskGradeStartCheckpoint,label:"taskGradeStartAction",hint:"taskGradeStartHint"}
    if(task.taskAcceptCheckpoint)return {kind:"accept" as const,checkpoint:task.taskAcceptCheckpoint,label:"taskAcceptAction",hint:"taskAcceptHint"}
  }
  const submit=async()=>{
    const step=action();if(!step||busy())return
    const scope=identity(),{coreProjectID,project}=p.board,issueID=p.card.issue.id,taskID=p.task.id,checkpoint=step.checkpoint
    const input={coreProjectID,projectID:project.id,issueID,taskID}
    setBusy(true);setProblem("")
    const controller=new AbortController();active=controller
    try{
      const api=sdk().orchestra["server.board"],options={signal:controller.signal}
      const result=step.kind==="prepare"?await api.nativeTaskPrepare({...input,...step.checkpoint},options)
        :step.kind==="start"?await api.nativeTaskStart({...input,queueEventID:step.checkpoint.queueEventID,expectedTaskRevision:step.checkpoint.expectedTaskRevision},options)
        :step.kind==="review-prepare"?await api.nativeTaskReviewPrepare({...input,...step.checkpoint},options)
        :step.kind==="review-start"?await api.nativeTaskReviewStart({...input,...step.checkpoint},options)
        :step.kind==="grade"?await api.nativeTaskGradeStart({...input,...step.checkpoint},options)
        :await api.nativeTaskAccept({...input,...step.checkpoint},options)
      if(controller.signal.aborted||identity()!==scope)return
      if(result.coreProjectID!==coreProjectID||result.projectID!==project.id||result.issueID!==issueID||result.taskID!==taskID||result.expectedTaskRevision!==checkpoint.expectedTaskRevision)throw Error("Task action receipt scope mismatch")
      if(step.kind==="prepare"&&(result.kind!=="task-queue-recorded"||result.planRef!==p.plan.planRef||result.planReviewEventID!==step.checkpoint.planReviewEventID||result.status!=="queued"||result.wakeRequested!==false))throw Error("Task preparation receipt mismatch")
      if(step.kind==="start"&&((result.kind!=="task-turn-recorded"&&result.kind!=="task-turn-held")||result.queueEventID!==step.checkpoint.queueEventID))throw Error("Task execution receipt mismatch")
      if(step.kind==="review-prepare"&&(result.kind!=="task-review-prepared"||result.turnEventID!==step.checkpoint.turnEventID||result.status!=="review-bound"))throw Error("Immutable review preparation receipt mismatch")
      if(step.kind==="review-start"&&((result.kind!=="task-review-recorded"&&result.kind!=="task-review-blocked")||result.reviewBindEventID!==step.checkpoint.reviewBindEventID))throw Error("Task review receipt mismatch")
      if(step.kind==="grade"&&(result.kind!=="task-grade-recorded"||result.reviewEventID!==step.checkpoint.reviewEventID))throw Error("Task grade receipt mismatch")
      if(step.kind==="accept"&&(result.kind!=="task-accepted"||result.gradeEventID!==step.checkpoint.gradeEventID||result.status!=="accepted"))throw Error("Task official acceptance receipt mismatch")
      p.onRefresh()
    }catch(e){if(!controller.signal.aborted&&identity()===scope)setProblem(refusal(e)??t("orchestra.board.native.taskActionUnconfirmed"))}
    finally{if(active===controller)setBusy(false)}
  }
  onCleanup(()=>active?.abort())
  return <Show when={action()}>{step=><section class="native-task-action" data-native-task-action>
    <p class="board-quiet">{t("orchestra.board.native."+step().hint)}</p>
    <Show when={problem()}><p role="alert">{problem()}</p></Show>
    <div class="native-action-buttons">
      <Show when={problem()}><button type="button" class="mx-btn" classList={{primary:!!p.primary&&!busy()}} disabled={busy()} onClick={()=>{setProblem("");p.onRefresh()}}>{t("orchestra.board.native.refresh")}</button></Show>
      <button type="button" class="mx-btn" classList={{primary:!!p.primary&&!busy()&&!problem()}} disabled={busy()||!!problem()} onClick={()=>void submit()}>{t(busy()?"orchestra.board.native.taskActionWorking":"orchestra.board.native."+step().label)}</button>
    </div>
  </section>}</Show>
}
