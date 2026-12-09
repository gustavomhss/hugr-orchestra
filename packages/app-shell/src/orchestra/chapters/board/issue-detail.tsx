import { For, lazy, Show, Suspense } from "solid-js"
import type { useLanguage } from "@/context/language"
import { MxToggle } from "../kit"
import { Ring } from "./parts"
import { ExtrasProof } from "./extras"
import { unproven, steps, type Page } from "./model"
import { stageKey } from "./keys"
import { IssueDiscussion } from "./discussion"
import { IssueTabs, type IssueArea } from "./issue-tabs"
import { ExecutionReceipt, IssueExecutions } from "./executions"
import { IssueHistory } from "./history"
import { IssueProperties } from "./properties"
import { TrailView } from "./trail"
import type { createBoardController } from "./controller"
import type { createReplyDrafts } from "./reply-drafts"

const IssueDocument = lazy(() => import("./document"))

// Both views render the same issue workspace and share the same draft state.
export function IssueDetail(props: {
  page: Page
  full: boolean
  board: Pick<
    ReturnType<typeof createBoardController>,
    | "store"
    | "setStore"
    | "extras"
    | "toggleIssue"
    | "hold"
    | "closePeek"
    | "answer"
    | "attach"
    | "saveSecret"
    | "addNote"
    | "toSecret"
    | "loadPage"
    | "undo"
  >
  replies: Pick<ReturnType<typeof createReplyDrafts>, "read" | "edit">
  t: ReturnType<typeof useLanguage>["t"]
  epics: () => ReadonlyMap<number, string>
  time: (value: number) => string
  date: (value: number) => string
  openFull: () => void
  onAreaChange: (area: IssueArea) => void
  droppable: (ref: string, issue: number) => {
    onDragOver: (event: DragEvent) => void
    onDragLeave: () => void
    onDrop: (event: DragEvent) => void
  }
}) {
  const board = props.board
  const store = board.store
  const setStore = board.setStore
  const replies = props.replies
  const t = props.t
  const time = props.time
  const issue = () => props.page.issue
  const progress = () => steps(issue())
  const epic = () => {
    const number = issue().epic
    return number === null ? undefined : props.epics().get(number)
  }
  const open = () => props.page.questions.filter((question) => question.status === "open")
  const execution = () => store.execution?.ref === issue().ref ? store.execution : undefined
  let picker: HTMLInputElement | undefined
  return (
    <div class="board-detail" data-full={props.full} aria-busy={store.busy}>
      <div class="board-detail-main">
        <header class="board-issue-header">
          <div class="board-detail-top">
            <bdi class="board-id" dir="ltr">{issue().ref}</bdi>
            <span class="board-chip">
              <Ring stage={issue().stage} />
              {t(stageKey[issue().stage])}
            </span>
            <Show when={issue().paused}><span class="board-chip board-issue-paused">{t("orchestra.board.paused.plain")}</span></Show>
            <Show when={issue().holdBeforeMerge}><span class="board-chip board-issue-paused">{t("orchestra.board.hold")}</span></Show>
            <span class="board-spacer" />
            <Show when={!props.full}>
              <button type="button" class="mx-btn board-open-full" onClick={props.openFull}>
                {t("orchestra.board.openPage")}
              </button>
            </Show>
            <details class="board-issue-actions" onKeyDown={(event) => {
              if (event.defaultPrevented || event.isComposing || event.key !== "Escape" || !event.currentTarget.open) return
              event.preventDefault()
              event.stopPropagation()
              event.currentTarget.open = false
              event.currentTarget.querySelector("summary")?.focus()
            }}>
              <summary class="board-icon-button" aria-label={t("orchestra.actions.title")} title={t("orchestra.actions.title")}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M3 8h.01m4.99 0h.01m4.99 0h.01" />
                </svg>
              </summary>
              <div class="board-controls">
                <button type="button" class="mx-btn" disabled={store.busy} onClick={() => void board.toggleIssue(issue())}>
                  {issue().paused ? t("orchestra.board.resume.issue") : t("orchestra.board.pause.issue")}
                </button>
                <label class="board-hold">
                  <MxToggle
                    checked={issue().holdBeforeMerge}
                    label={t("orchestra.board.holdToggle")}
                    disabled={store.busy}
                    onChange={(next) => void board.hold(issue(), next)}
                  />
                  <span>{t("orchestra.board.holdToggle")}</span>
                </label>
              </div>
            </details>
            <button
              type="button"
              class="board-icon-button"
              aria-label={props.full ? t("orchestra.board.backToBoard") : t("orchestra.board.closePeek")}
              onClick={board.closePeek}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" />
              </svg>
            </button>
          </div>
          <h2 id="board-detail-title"><bdi>{issue().title}</bdi></h2>
          <Show
            when={unproven(
              issue(),
              props.page.trail,
              board.extras.state.proof?.ref === issue().ref ? board.extras.state.proof : undefined,
            )}
          >
            {(claim) => (
              <div class="board-claim" role="status">
                <b>{t(claim().stage === "building" ? "orchestra.board.claim.building" : "orchestra.board.claim.review")}</b>
                <ul>
                  <Show when={claim().missing.includes("branch")}>
                    <li>{t("orchestra.board.trail.none")}</li>
                  </Show>
                  <Show when={claim().missing.includes("pr")}>
                    <li>{t("orchestra.proof.pr.none")}</li>
                  </Show>
                  <Show when={claim().attempts}>
                    {(attempts) => <li>{t("orchestra.proof.attempts", { n: attempts().n, of: attempts().of })}</li>}
                  </Show>
                  <Show when={claim().missing.includes("verified")}>
                    <li>{t("orchestra.proof.verified.none")}</li>
                  </Show>
                </ul>
              </div>
            )}
          </Show>
        </header>
        <Show when={store.failure}>
          {(failure) => (
            <p class="mx-error" role="alert" dir="auto">
              {failure()}
            </p>
          )}
        </Show>
        <IssueTabs id={issue().id} value={store.issueArea} onChange={props.onAreaChange} />
        <div class="board-issue-panel board-issue-overview" role="tabpanel" id={`${issue().id}-panel-overview`} aria-labelledby={`${issue().id}-tab-overview`} hidden={store.issueArea !== "overview"} tabIndex={0}>
        <Show when={execution()}>{(report) => <ExecutionReceipt report={report()} stage={issue().stage} stageEnteredAt={issue().stageEnteredAt} time={time} />}</Show>
        <Show when={store.executionFailed && (issue().stage === "shipped" || issue().stage === "cut")}><p class="board-quiet" role="status">{t("orchestra.board.workspace.failed")}</p></Show>
        <Show when={open().length > 0}>
          <section class="board-sec board-issue-questions">
            <h3>
              {t("orchestra.board.sec.questions")}
              <span class="board-count">{open().length}</span>
            </h3>
            <For each={open()}>
              {(question) => {
                return (
                  <details class="board-question">
                    <summary><bdi>{question.text}</bdi></summary>
                    <div class="board-question-body">
                      <ul>
                        <For each={question.options}>
                          {(option) => (
                            <li>
                              <button
                                type="button"
                                class="board-option"
                                data-recommended={option.id === question.recommended}
                                disabled={store.busy}
                                onClick={() => void board.answer(question, option.id)}
                              >
                                <b dir="auto">{option.label}</b>
                                <Show when={option.id === question.recommended}>
                                  <span class="board-issue-recommendation">{t("orchestra.board.recommended")}</span>
                                </Show>
                                <Show when={option.consequence}>
                                  <small dir="auto">{option.consequence}</small>
                                </Show>
                              </button>
                            </li>
                          )}
                        </For>
                      </ul>
                      <input
                        value={replies.read(store.key!, question.id)}
                        onInput={(event) => replies.edit(store.key!, question.id, event.currentTarget.value)}
                        class="board-input"
                        dir="auto"
                        type="text"
                        aria-label={t("orchestra.board.answer.text")}
                        placeholder={t("orchestra.board.answer.text")}
                      />
                    </div>
                  </details>
                )
              }}
            </For>
          </section>
        </Show>

        <Show when={issue().body}>
          <section class="board-sec board-issue-description">
            <h3>{t("orchestra.board.workspace.description")}</h3>
            <Suspense fallback={<p class="board-body" dir="auto">{issue().body}</p>}>
              <IssueDocument text={issue().body} links={false} />
            </Suspense>
          </section>
        </Show>

        <Show when={progress().total > 0}>
          <section class="board-sec">
            <h3>
              {t("orchestra.board.sec.steps")}
              <span class="board-count">{t("orchestra.board.steps.done", { done: progress().done, total: progress().total })}</span>
            </h3>
            <ol class="board-plan">
              <For each={issue().steps}>
                {(item) => (
                  <li data-state={item.status} aria-current={item.status === "active" ? "step" : undefined}>
                    <span class="board-plan-mark" aria-hidden="true" />
                    <span>
                      <bdi>{item.title}</bdi>
                      <Show when={item.status === "active" && item.now}>
                        {(now) => <small class="board-now board-now-line" dir="auto">{now()}</small>}
                      </Show>
                    </span>
                  </li>
                )}
              </For>
            </ol>
          </section>
        </Show>

        <section class="board-sec board-issue-git">
          <h3>{t("orchestra.board.sec.git")}</h3>
          <TrailView trail={props.page.trail} branch={issue().branch} />
        </section>

        <section class="board-sec" classList={{ "board-drop": store.drop === issue().ref }} {...props.droppable(issue().ref, issue().number)}>
          <h3>
            {t("orchestra.board.sec.attachments")}
            <span class="board-count">{props.page.attachments.length}</span>
          </h3>
          <Show when={props.page.attachments.length > 0}>
            <ul class="board-files">
              <For each={props.page.attachments}>
                {(file) => (
                  <li data-kind={file.kind}>
                    {/* A secret's name is its label. Its value never reaches the app. */}
                    <bdi title={file.name}>{file.name}</bdi>
                    <span class="board-quiet">
                      {file.kind === "secret" ? t("orchestra.board.secret") : t(`orchestra.board.kind.${file.kind}`)}
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
          <Show
            when={store.secret}
            fallback={
              <div class="board-add">
                <input
                  ref={picker}
                  type="file"
                  multiple
                  hidden
                  onChange={(event) => {
                    void board.attach(issue().ref, issue().number, [...(event.currentTarget.files ?? [])])
                    event.currentTarget.value = ""
                  }}
                />
                <button type="button" class="mx-btn" disabled={store.busy} onClick={() => picker?.click()}>
                  {t("orchestra.board.attach.file")}
                </button>
                <button type="button" class="mx-btn" disabled={store.busy} onClick={() => setStore({ secret: { name: "", value: "" }, secretRevision: store.secretRevision + 1, secretBlocked: false })}>
                  {t("orchestra.board.attach.secret")}
                </button>
              </div>
            }
          >
            {(secret) => (
              <form
                class="board-secret"
                aria-busy={store.busy}
                onSubmit={(event) => {
                  event.preventDefault()
                  void board.saveSecret(issue().number)
                }}
              >
                <label class="mx-field">
                  <span>{t("orchestra.board.secret.name")}</span>
                  <input
                    type="text"
                    dir="auto"
                    value={secret().name}
                    onInput={(event) => setStore({ secret: { ...secret(), name: event.currentTarget.value }, secretRevision: store.secretRevision + 1 })}
                  />
                </label>
                <label class="mx-field">
                  <span>{t("orchestra.board.secret.value")}</span>
                  <input
                    type="password"
                    autocomplete="off"
                    value={secret().value}
                    onInput={(event) => setStore({ secret: { ...secret(), value: event.currentTarget.value }, secretRevision: store.secretRevision + 1 })}
                  />
                </label>
                <p class="board-quiet">{t("orchestra.board.secret.hint")}</p>
                <Show when={store.secretBlocked}><p class="board-quiet" role="status">{t("orchestra.board.secret.leave")}</p></Show>
                <div class="board-add">
                  <button
                    type="submit"
                    class="mx-btn"
                    disabled={store.busy || !secret().name.trim() || !secret().value}
                  >
                    {t("orchestra.board.secret.save")}
                  </button>
                  <button type="button" class="mx-btn" disabled={store.busy} onClick={() => setStore({ secret: undefined, secretRevision: store.secretRevision + 1, secretBlocked: false })}>
                    {t("orchestra.board.cancel")}
                  </button>
                </div>
              </form>
            )}
          </Show>
        </section>

        <ExtrasProof extras={board.extras} cardRef={issue().ref} />
        </div>
        <div class="board-issue-panel" role="tabpanel" id={`${issue().id}-panel-conversation`} aria-labelledby={`${issue().id}-tab-conversation`} hidden={store.issueArea !== "conversation"} tabIndex={0}>
        <IssueDiscussion channel="comments" issueID={issue().id} notes={props.page.notes} time={time}>
          <form
            class="board-composer"
            aria-busy={store.busy}
            onSubmit={(event) => {
              event.preventDefault()
              void board.addNote(issue().number)
            }}
          >
            <textarea
              class="board-input"
              dir="auto"
              rows={2}
              value={store.draft}
              aria-label={t("orchestra.board.note.placeholder")}
              placeholder={t("orchestra.board.note.placeholder")}
              onInput={(event) => setStore({ draft: event.currentTarget.value, draftRevision: store.draftRevision + 1, caught: false })}
            />
            <Show when={store.caught}>
              <div class="board-caught" role="alert">
                <p>{t("orchestra.board.note.secret")}</p>
                <button type="button" class="mx-btn" onClick={board.toSecret}>
                  {t("orchestra.board.note.toSecret")}
                </button>
              </div>
            </Show>
            <div class="board-add">
              <button type="submit" class="mx-btn primary" disabled={store.busy || store.caught || !store.draft.trim()}>
                {t("orchestra.board.note.send")}
              </button>
            </div>
          </form>
        </IssueDiscussion>
        </div>
        <div class="board-issue-panel" role="tabpanel" id={`${issue().id}-panel-executions`} aria-labelledby={`${issue().id}-tab-executions`} hidden={store.issueArea !== "executions"} tabIndex={0}>
          <IssueExecutions report={execution()} failed={store.executionFailed} page={props.page} time={time} retry={() => void board.loadPage(issue().ref)} />
        </div>

        <IssueHistory
          issueID={issue().id}
          activity={props.page.activity}
          busy={store.busy}
          active={store.issueArea === "history"}
          onUndo={(id) => void board.undo(id)}
          time={time}
        />
      </div>

        <IssueProperties
          page={props.page}
          execution={execution()}
          failed={store.executionFailed}
          epic={epic()}
          retry={() => void board.loadPage(issue().ref)}
          date={props.date}
          time={time}
        />
    </div>
  )
}
