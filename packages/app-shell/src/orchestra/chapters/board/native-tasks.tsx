import { For, Show, type JSX } from "solid-js"
import { useLanguage } from "@/context/language"
import BoardDocument from "./document"
import { activeTaskReviewBlockers, activeTaskReviewFindings, nativeExpandedTask, nativeTaskStatus, type VerifiedPlan, type NativeTask } from "./native-model"

export default function NativeTasks(props: {
  plan: VerifiedPlan
  expanded: string | null | undefined
  revealAction: boolean
  onExpanded: (id: string | null) => void
  action?: (task: NativeTask, highlighted: () => boolean) => JSX.Element
}) {
  const t = useLanguage().t
  const highlighted = () => nativeExpandedTask(props.plan.tasks ?? [], props.expanded, props.revealAction)
  return (
    <section class="native-workroom-tasks" data-native-workroom-tasks aria-label={t("orchestra.board.native.tasks")}>
      <header class="native-board-tools">
        <h3>{t("orchestra.board.native.tasks")}</h3>
        <Show when={props.plan.tasks}>{(tasks) => <span class="board-quiet">{tasks().length}</span>}</Show>
      </header>
      <Show
        when={props.plan.tasks}
        fallback={<p class="board-quiet">{t("orchestra.board.native.tasksUnavailable")}</p>}
      >
        {(tasks) => (
          <div class="native-task-list">
            <For each={tasks()}>
              {(task) => (
                <details class="native-plan-part" data-native-task-id={task.id} open={highlighted() === task.id} onToggle={event => {
                  if (event.currentTarget.open && highlighted() !== task.id) props.onExpanded(task.id)
                  else if (!event.currentTarget.open && highlighted() === task.id) props.onExpanded(null)
                }}>
                  <summary>
                    <span class="native-task-summary-title" dir="auto">{task.title}</span><span class="native-task-summary-divider" aria-hidden="true"> · </span>
                    <span class="native-task-summary-status" data-tone={nativeTaskStatus(task).tone}>
                      {t(nativeTaskStatus(task).label)}
                    </span>
                    <Show when={activeTaskReviewBlockers(task)?.[0]}>
                      {(blocker) => (
                        <span class="native-task-blocker" dir="auto">
                          {blocker().reason}
                        </span>
                      )}
                    </Show>
                    <Show when={activeTaskReviewFindings(task)?.[0]}>{finding=><span class="native-task-blocker" dir="auto">{finding().message}</span>}</Show>
                  </summary>
                  <Show when={task.taskMandateStatus && task.taskMandateStatus !== "accepted"}>
                    <p class="board-quiet">{t("orchestra.board.native.taskDefinition." + task.definitionStatus)}</p>
                  </Show>
                  <Show when={task.executionReadiness}>
                    {(readiness) => (
                      <p class="board-quiet">{t("orchestra.board.native.taskReadiness." + readiness())}</p>
                    )}
                  </Show>
                  <Show when={(activeTaskReviewBlockers(task)?.length ?? 0) > 1}>
                    <ul class="board-quiet">
                      <For each={activeTaskReviewBlockers(task)?.slice(1)}>{(blocker) => <li>{blocker.reason}</li>}</For>
                    </ul>
                  </Show>
                  <Show when={activeTaskReviewFindings(task)?.length}>
                    <div class="native-context-details" data-native-task-review-findings>
                      <h4>{t("orchestra.board.native.taskReviewFindings")}</h4>
                      <ul class="board-quiet"><For each={activeTaskReviewFindings(task)}>{(finding,index)=><li>
                        <code dir="ltr">{finding.path}:{finding.line}</code><Show when={finding.severity}> · {finding.severity}</Show>
                        <Show when={index()>0}><p dir="auto">{finding.message}</p></Show>
                      </li>}</For></ul>
                    </div>
                  </Show>
                  {props.action?.(task, () => highlighted() === task.id)}
                  <BoardDocument text={task.goal} links={false} />
                  <Show when={task.executionWorkflow}>
                    {(w) => (
                      <div class="native-task-scope">
                        <span class="board-quiet">{t("orchestra.board.native.taskWriteScope")}</span>
                        <Show
                          when={w().writePaths.length}
                          fallback={<span class="board-quiet">{t("orchestra.board.native.taskReadOnly")}</span>}
                        >
                          <For each={w().writePaths}>{(p) => <code>{p}</code>}</For>
                        </Show>
                      </div>
                    )}
                  </Show>
                  <details class="native-task-evidence">
                    <summary>{t("orchestra.board.native.taskEvidence")}</summary>
                    <Show when={task.taskAdmission}>
                      {(admission) => (
                        <p>
                          <span class="board-quiet">
                            {t("orchestra.board.native.taskAdmissionReceipt", { seq: String(admission().admittedSeq) })}
                          </span>
                          <span class="board-id">{admission().promptID}</span>
                        </p>
                      )}
                    </Show>
                    <Show when={task.taskTurn}>
                      {(turn) => (
                        <p>
                          <span class="board-quiet">
                            {t("orchestra.board.native.taskTurnReceipt", { position: turn().position })}
                          </span>
                          <span class="board-id">{turn().receipt.stepEndedEventID}</span>
                        </p>
                      )}
                    </Show>
                    <Show when={task.taskHeld}>
                      {(held) => (
                        <p>
                          <span class="board-quiet">{t("orchestra.board.native.taskHeldReceipt")}</span>
                          <span class="board-id">{held().receipt.executionAttemptID}</span>
                        </p>
                      )}
                    </Show>
                    <Show when={task.taskCandidate}>
                      {(c) => (
                        <p>
                          <span class="board-quiet">{t("orchestra.board.native.taskCandidateReceipt")}</span>
                          <span class="board-id">
                            {c().receipt.tree} · {c().receipt.sha256}
                          </span>
                          <span class="board-id">{c().receipt.artifactRef}</span>
                        </p>
                      )}
                    </Show>
                    <Show when={task.taskReview}>
                      {(review) => (
                        <p>
                          <span class="board-quiet">{t("orchestra.board.native.taskReviewReceipt")}</span>
                          <span class="board-id">
                            {review().model.providerID}/{review().model.id} · {review().reviewerSessionID}
                          </span>
                        </p>
                      )}
                    </Show>
                    <Show when={task.taskReviewBlocked}>
                      {(blocked) => (
                        <p>
                          <span class="board-quiet">{t("orchestra.board.native.taskReviewBlockedReceipt")}</span>
                          <span class="board-id">
                            {blocked().receipt.replyID} · {blocked().eventID}
                          </span>
                          <For each={blocked().receipt.blockers}>
                            {(blocker) => (
                              <span>
                                {blocker.reason}
                                {blocker.ref ? " (" + blocker.ref + ")" : ""}
                              </span>
                            )}
                          </For>
                        </p>
                      )}
                    </Show>
                    <Show when={task.taskReviewResult}>
                      {(result) => (
                        <p>
                          <span class="board-quiet">
                            {t("orchestra.board.native.taskReviewResultReceipt")} · {result().verdict}
                          </span>
                          <span class="board-id">{result().reviewReceiptID}</span>
                          <span class="board-id">{result().receipt.successEventID}</span>
                        </p>
                      )}
                    </Show>
                    <Show when={task.taskGradeResult}>
                      {(result) => (
                        <>
                          <p>
                            <span class="board-quiet">
                              {t("orchestra.board.native.taskGradeResultReceipt")} · {result().proof.evaluation.outcome}
                            </span>
                            <span class="board-id">{result().proof.anchor}</span>
                            <span class="board-id">{result().eventID}</span>
                          </p>
                          <For each={result().proof.checklist}>
                            {(check) => (
                              <p>
                                <span class="board-quiet">
                                  {check.item} · {t("orchestra.board.native.taskGradeCheck." + check.verdict)}
                                </span>
                                <span class="board-id">
                                  #{check.seq} · {check.oracle}
                                </span>
                              </p>
                            )}
                          </For>
                        </>
                      )}
                    </Show>
                    <Show when={task.taskAcceptance}>
                      {(accepted) => (
                        <p>
                          <span class="board-quiet">{t("orchestra.board.native.taskAcceptanceEvidence")}</span>
                          <span class="board-id">{accepted().proof.commitSHA}</span>
                          <span class="board-id">{accepted().proof.acceptedRef}</span>
                        </p>
                      )}
                    </Show>
                    <Show when={task.taskDependencyBasis}>
                      {(basis) => (
                        <p>
                          <span class="board-quiet">{t("orchestra.board.native.taskDependencyBasisEvidence")}</span>
                          <span class="board-id">{basis().commitSHA}</span>
                          <span class="board-id">{basis().acceptanceEventID}</span>
                        </p>
                      )}
                    </Show>
                    <Show when={task.executionWorkflow}>
                      {(w) => (
                        <p>
                          <span class="board-quiet">{t("orchestra.board.native.taskExecutionWorkflow")}</span>
                          <span class="board-id">
                            {w().documentID} · {w().versionID}
                          </span>
                          <span class="board-id">{w().materializationDigest}</span>
                        </p>
                      )}
                    </Show>
                    <span class="board-id">{task.id}</span>
                  </details>
                  <Show when={task.dependsOn.length}>
                    <h4>{t("orchestra.board.native.dependencies")}</h4>
                    <ul>
                      <For each={task.dependsOn}>
                        {(id) => <li>{tasks().find((other) => other.id === id)?.title ?? id}</li>}
                      </For>
                    </ul>
                  </Show>
                  <For each={task.sections}>
                    {(section) => (
                      <details class="native-plan-part">
                        <summary>{t("orchestra.board.native.axiom." + section.title)}</summary>
                        <BoardDocument text={section.body} links={false} />
                      </details>
                    )}
                  </For>
                </details>
              )}
            </For>
          </div>
        )}
      </Show>
    </section>
  )
}
