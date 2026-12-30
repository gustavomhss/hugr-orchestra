import { createSignal, onCleanup, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useServerSDK } from "@/context/server-sdk"
import { ServerConnection } from "@/context/server"
import type { ChapterPageProps } from "../../chapter-route"
import { refusal } from "./model"
import type { Card, Snapshot, VerifiedPlan, NativeTask } from "./native-model"

export function NativeTaskAction(p:{card:Card;board:Snapshot;plan:VerifiedPlan;task:NativeTask;server:ChapterPageProps["server"];onRefresh:()=>void}) {
  const t=useLanguage().t,sdk=useServerSDK()
  const [busy,setBusy]=createSignal(false),[problem,setProblem]=createSignal("")
  let active:AbortController|undefined
  const identity=()=>JSON.stringify([ServerConnection.key(p.server),p.board.coreProjectID,p.board.project.id,p.card.issue.id,p.plan.planRef,p.task.id])
  const current=()=>p.plan.through===p.board.through&&p.card.native?.column==="backend"&&p.card.native.planRef===p.plan.planRef&&!p.card.issue.paused&&!p.card.issue.holdBeforeMerge&&p.plan.review.status==="recorded-approval"
  const prepare=()=>current()?p.task.taskPrepareCheckpoint:undefined
  const start=()=>current()?p.task.taskStartCheckpoint:undefined
  const submit=async()=>{
    const q=prepare(),run=start();if(busy()||(!q&&!run))return
    const scope=identity(),{coreProjectID,project}=p.board,issueID=p.card.issue.id,taskID=p.task.id
    setBusy(true);setProblem("")
    const controller=new AbortController();active=controller
    try{
      const api=sdk().orchestra["server.board"]
      if(q){
        const result=await api.nativeTaskPrepare({coreProjectID,projectID:project.id,issueID,taskID,...q},{signal:controller.signal})
        if(controller.signal.aborted||identity()!==scope)return
        if(result.kind!=="task-queue-recorded"||result.coreProjectID!==coreProjectID||result.projectID!==project.id||result.issueID!==issueID||result.taskID!==taskID||result.planRef!==p.plan.planRef||result.planReviewEventID!==q.planReviewEventID||result.expectedTaskRevision!==q.expectedTaskRevision||result.status!=="queued"||result.wakeRequested!==false)throw Error("Task preparation receipt mismatch")
      }else if(run){
        const result=await api.nativeTaskStart({coreProjectID,projectID:project.id,issueID,taskID,queueEventID:run.queueEventID,expectedTaskRevision:run.expectedTaskRevision},{signal:controller.signal})
        if(controller.signal.aborted||identity()!==scope)return
        if((result.kind!=="task-turn-recorded"&&result.kind!=="task-turn-held")||result.coreProjectID!==coreProjectID||result.projectID!==project.id||result.issueID!==issueID||result.taskID!==taskID||result.queueEventID!==run.queueEventID||result.expectedTaskRevision!==run.expectedTaskRevision)throw Error("Task execution receipt mismatch")
      }
      p.onRefresh()
    }catch(e){if(!controller.signal.aborted&&identity()===scope){setProblem(refusal(e)??t("orchestra.board.native.taskActionUnconfirmed"));p.onRefresh()}}
    finally{if(active===controller)setBusy(false)}
  }
  onCleanup(()=>active?.abort())
  return <Show when={prepare()||start()}><section class="native-task-scope" data-native-task-action>
    <p class="board-quiet">{t(prepare()?"orchestra.board.native.taskPrepareHint":start()?.status==="promoted"?"orchestra.board.native.taskRecoverHint":"orchestra.board.native.taskStartHint")}</p>
    <Show when={problem()}><p role="alert">{problem()}</p></Show>
    <button type="button" class="mx-btn" disabled={busy()} onClick={()=>void submit()}>{t(busy()?"orchestra.board.native.taskActionWorking":prepare()?"orchestra.board.native.taskPrepareAction":start()?.status==="promoted"?"orchestra.board.native.taskRecoverAction":"orchestra.board.native.taskStartAction")}</button>
  </section></Show>
}
