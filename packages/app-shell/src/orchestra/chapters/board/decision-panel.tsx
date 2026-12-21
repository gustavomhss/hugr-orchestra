import { createEffect, createSignal, For, Match, Show, Switch } from "solid-js"
import { useLanguage } from "@/context/language"
import { against, chain, type Decision } from "./model"
import { decidedKey } from "./keys"
import { Sheet } from "./sheet"

export function DecisionsPanel(props: {
  decisions: readonly Decision[] | undefined
  failed: boolean
  focus: string | undefined
  cardRef: (number: number) => string | undefined
  onOverturn: (id: string, option: string, text: string) => Promise<string | undefined>
  onClose: () => void
}) {
  const language = useLanguage()
  const t = language.t
  const day = (at: number) => new Intl.DateTimeFormat(language.intl(), { month: "short", day: "numeric" }).format(at)
  const rows = () => chain(props.decisions ?? [])
  const [open, setOpen] = createSignal<string>()
  const [pick, setPick] = createSignal("")
  const [why, setWhy] = createSignal("")
  const [failure, setFailure] = createSignal<string>()
  let list: HTMLDivElement | undefined
  createEffect(() => {
    const id = props.focus
    if (!id || !props.decisions) return
    requestAnimationFrame(() => list?.querySelector(`[data-decision="${id}"]`)?.scrollIntoView?.({ block: "center" }))
  })
  const start = (id: string) => {
    setOpen(id)
    setPick("")
    setWhy("")
    setFailure(undefined)
  }
  const submit = (id: string) => {
    if (!pick()) return
    void props.onOverturn(id, pick(), why()).then((error) => (error ? setFailure(error) : setOpen(undefined)))
  }
  const label = (decision: Decision, option: string) => decision.options.find((item) => item.id === option)?.label ?? option
  return (
    <Sheet title={t("orchestra.decisions.title")} wide onClose={props.onClose}>
      <p class="money-quiet">{t("orchestra.decisions.description")}</p>
      <Switch>
        <Match when={props.failed && !props.decisions}>
          <p class="mx-error" role="alert">
            {t("orchestra.decisions.failed")}
          </p>
        </Match>
        <Match when={props.decisions && props.decisions.length === 0}>
          <p class="board-quiet" role="status">{t("orchestra.decisions.empty")}</p>
        </Match>
        <Match when={props.decisions}>
          <div class="money-decisions" ref={list}>
            <For each={rows()}>
              {(row) => (
                <article
                  class="money-decision"
                  data-decision={row.decision.id}
                  data-focus={props.focus === row.decision.id}
                  data-overturned={row.decision.overturnedBy !== null}
                >
                  <header>
                    <span>{day(row.decision.date)}</span>
                    <span class="money-quiet">
                      {t(decidedKey[row.decision.answeredBy])}
                    </span>
                    <Show when={row.decision.issue !== null && props.cardRef(row.decision.issue ?? 0)}>
                      {(ref) => <span class="board-id">{ref()}</span>}
                    </Show>
                    <Show when={row.decision.overturnedBy !== null}>
                      <span class="board-chip">{t("orchestra.decisions.overturned")}</span>
                    </Show>
                  </header>
                  <h3 dir="auto">{row.decision.question}</h3>
                  <ul class="money-options" aria-label={t("orchestra.decisions.options")}>
                    <For each={row.decision.options}>
                      {(option) => (
                        <li data-chosen={option.id === row.decision.chosen} data-recommended={option.id === row.decision.recommended}>
                          <span dir="auto">{option.label}</span>
                          <Show when={option.id === row.decision.recommended}>
                            <em>{t("orchestra.decisions.recommended")}</em>
                          </Show>
                        </li>
                      )}
                    </For>
                  </ul>
                  <p class="money-answer">
                    <span class="money-quiet">{t("orchestra.decisions.answer")}</span> <b><bdi>{row.decision.chosenLabel}</bdi></b>
                    <Show when={row.decision.text}>{(text) => <> · {text()}</>}</Show>
                  </p>
                  <Show when={against(row.decision)}>
                    <p class="board-held-note">{t("orchestra.decisions.against")}</p>
                  </Show>
                  <p class="money-answer">
                    <span class="money-quiet">{t("orchestra.decisions.outcome")}</span> <bdi>{row.decision.outcome}</bdi>
                  </p>
                  <Show when={row.replaces}>
                    {(old) => (
                      <p class="money-link">
                        {t("orchestra.decisions.replaces", { date: day(old().date) })} · {t("orchestra.decisions.before")}:{" "}
                        {old().chosenLabel}
                      </p>
                    )}
                  </Show>
                  <Show when={row.replacedBy}>
                    {(next) => (
                      <p class="money-link">
                        {t("orchestra.decisions.overturnedBy", { date: day(next().date) })} · {t("orchestra.decisions.after")}:{" "}
                        {next().chosenLabel}
                      </p>
                    )}
                  </Show>
                  <Show when={row.decision.overturnedBy === null}>
                    <Show
                      when={open() === row.decision.id}
                      fallback={
                        <button type="button" class="mx-btn" onClick={() => start(row.decision.id)}>
                          {t("orchestra.decisions.overturn")}
                        </button>
                      }
                    >
                      <form
                        class="money-form"
                        onSubmit={(event) => {
                          event.preventDefault()
                          submit(row.decision.id)
                        }}
                      >
                        <fieldset>
                          <legend>{t("orchestra.decisions.overturn.pick")}</legend>
                          <For each={row.decision.options.filter((option) => option.id !== row.decision.chosen)}>
                            {(option) => (
                              <label>
                                <input
                                  type="radio"
                                  name={`overturn-${row.decision.id}`}
                                  checked={pick() === option.id}
                                  onChange={() => setPick(option.id)}
                                />
                                <span class="money-option-label" dir="auto">{label(row.decision, option.id)}</span>
                                <span class="money-quiet money-option-consequence" dir="auto">{option.consequence}</span>
                              </label>
                            )}
                          </For>
                        </fieldset>
                        <label class="money-field">
                          <span>{t("orchestra.decisions.overturn.text")}</span>
                          <input class="board-input" dir="auto" value={why()} onInput={(event) => setWhy(event.currentTarget.value)} />
                        </label>
                        <Show when={failure()}>
                          {(error) => (
                            <p class="mx-error" role="alert" dir="auto">
                              {error()}
                            </p>
                          )}
                        </Show>
                        <div class="money-actions">
                          <button type="submit" class="mx-btn" disabled={!pick()}>
                            {t("orchestra.decisions.overturn.confirm")}
                          </button>
                          <button type="button" class="mx-btn" onClick={() => setOpen(undefined)}>
                            {t("orchestra.decisions.overturn.cancel")}
                          </button>
                        </div>
                      </form>
                    </Show>
                  </Show>
                </article>
              )}
            </For>
          </div>
        </Match>
        <Match when={true}>
          <p class="board-quiet board-loading" role="status">{t("orchestra.board.loading")}</p>
        </Match>
      </Switch>
    </Sheet>
  )
}
