import { For, Show } from "solid-js"
import { createStore, unwrap } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { isAtlasEmpty } from "../atlas-api"
import type { AtlasInterviewQuestion } from "../atlas-types"
import type { AtlasViewProps } from "../views"
import { interviewAnswer } from "../views/genesis-data"
import { GenesisKnowledgeNotice, GenesisKnowledgeResults } from "../views/genesis-knowledge"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { num } from "../kit/format"
import { openAtlasSheet } from "../sheets/state"
import { investigationHref } from "./state"
import "./discovery.css"

export function AtlasDiscoveryWorkspace(props: AtlasViewProps & { active: boolean }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const [form, setForm] = createStore({
    selected: {} as Record<string, boolean>,
    answers: {} as Record<string, string>,
    submitting: false,
    error: "",
    outcomes: {} as Record<string, { ok: boolean; message: string }>,
  })
  const review = () => atlas.controller.state.review
  const available = () => !!review() && !review()?.unreadable
  const questions = () => (available() ? review()!.interview.batch : [])
  const selected = () => questions().filter((question) => form.selected[question.id])
  const writable = () => props.model.writable() && available()
  const busy = () => form.submitting || atlas.controller.state.pending.length > 0
  const answered = () => questions().filter((question) => form.answers[question.id]?.trim()).length
  // Freeze the question and typed answer before the first write. A refresh cannot silently change a later item.
  async function record(entries: readonly { question: AtlasInterviewQuestion; answer: string }[]) {
    if (busy() || !writable() || !entries.length) return
    const captured = entries.map(({ question, answer }) => ({ question: structuredClone(unwrap(question)), answer }))
    setForm({ submitting: true, error: "" })
    for (const entry of captured) {
      try {
        const current = questions().find((question) => question.id === entry.question.id)
        if (
          !current ||
          current.ask !== entry.question.ask ||
          current.site !== entry.question.site ||
          current.kind !== entry.question.kind ||
          JSON.stringify(current.options) !== JSON.stringify(entry.question.options)
        )
          throw new Error(language.t("orchestra.atlas.operations.questionChanged"))
        const result = await atlas.controller.answer({ questionId: entry.question.id, answer: entry.answer })
        if (!result || isAtlasEmpty(result) || !result.ok) {
          const reason = result && !isAtlasEmpty(result) && !result.ok ? result.rejected : undefined
          throw new Error(reason || atlas.controller.state.error || language.t("orchestra.atlas.knowledge.writeFailed"))
        }
        setForm("outcomes", entry.question.id, { ok: true, message: entry.question.ask })
        setForm("answers", entry.question.id, "")
      } catch (error) {
        console.error("Atlas discovery answer could not be recorded", error)
        const message = error instanceof Error ? error.message : language.t("orchestra.atlas.knowledge.writeFailed")
        setForm("outcomes", entry.question.id, { ok: false, message })
        setForm("error", language.t("orchestra.atlas.operations.answerFailed"))
      }
    }
    setForm("submitting", false)
  }

  return (
    <div class="atd-discovery" data-atlas-v2="discovery-workspace" hidden={!props.active}>
      <section class="atd-introduction">
        <div>
          <span class="atw-eyebrow">{language.t("orchestra.atlas.operations.discovery")}</span>
          <h2>{language.t("orchestra.atlas.operations.discoverTitle")}</h2>
          <p>{language.t("orchestra.atlas.operations.discoverDescription")}</p>
        </div>
        <div class="atd-introduction-actions">
          <Btn
            primary
            icon="sparkle"
            label={language.t("orchestra.atlas.review.mine")}
            disabled={!props.model.writable() || busy()}
            onClick={() => openAtlasSheet({ kind: "mine" })}
          />
          <Btn
            icon="settings"
            label={language.t("orchestra.atlas.review.producers")}
            onClick={() => openAtlasSheet({ kind: "producers" })}
          />
        </div>
      </section>
      <Show
        when={
          atlas.genesisKnowledge.loading ||
          atlas.genesisKnowledge()?.kind === "knowledge" ||
          atlas.genesisKnowledge()?.kind === "unavailable"
        }
      >
        <div class="atd-genesis" data-atlas-v2="genesis-knowledge" aria-busy={atlas.genesisKnowledge.loading}>
          <GenesisKnowledgeNotice />
          <Show when={!atlas.genesisKnowledge.loading && atlas.genesisKnowledge()?.kind === "knowledge"}>
            <div class="atk-toolbar">
              <label class="atk-search">
                <Icon name="search" />
                <input
                  type="search"
                  aria-label={language.t("common.search.placeholder")}
                  placeholder={language.t("common.search.placeholder")}
                  value={props.route.query.genesisSearch ?? ""}
                  onInput={(event) => atlas.setQuery({ genesisSearch: event.currentTarget.value }, true)}
                />
              </label>
            </div>
            <GenesisKnowledgeResults inline query={(props.route.query.genesisSearch ?? "").trim().toLowerCase()} />
          </Show>
          <Show when={!atlas.genesisKnowledge.loading && atlas.genesisKnowledge()?.kind === "unavailable"}>
            <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => atlas.refresh()} />
          </Show>
        </div>
      </Show>
      <div class="atd-review-entry">
        <Icon name="inbox" />
        <div>
          <strong>{language.t("orchestra.atlas.operations.reviewTitle")}</strong>
          <p>{language.t("orchestra.atlas.operations.reviewDescription")}</p>
        </div>
        <Btn
          icon="arrow"
          label={language.t("orchestra.atlas.genesis.accept.review")}
          onClick={() => atlas.go(investigationHref(props.route, "review", { tab: "mined" }))}
        />
      </div>
      <section class="atd-questions" aria-busy={busy()}>
        <header>
          <div>
            <span class="atw-eyebrow">{language.t("orchestra.atlas.operations.humanReview")}</span>
            <h2>{language.t("orchestra.atlas.genesis.iv.title")}</h2>
            <p>{language.t("orchestra.atlas.genesis.iv.purpose")}</p>
          </div>
          <span class="atk-state">{available() ? questions().length : "—"}</span>
        </header>
        <Show when={!available()}>
          <p class="atk-notice" role="status">
            <Icon name="info" />
            {language.t("orchestra.atlas.operations.questionsUnavailable")}
          </p>
        </Show>
        <Show when={available()}>
          <Show
            when={questions().length}
            fallback={<p class="atd-empty">{language.t("orchestra.atlas.genesis.iv.empty")}</p>}
          >
            <div class="atd-question-toolbar">
              <label>
                <input
                  type="checkbox"
                  checked={!!questions().length && selected().length === questions().length}
                  disabled={busy()}
                  onChange={(event) =>
                    setForm(
                      "selected",
                      Object.fromEntries(questions().map((question) => [question.id, event.currentTarget.checked])),
                    )
                  }
                />
                {language.t("orchestra.atlas.genesis.iv.selectAll")}
              </label>
              <Btn
                icon="sparkle"
                label={language.t("orchestra.atlas.genesis.iv.delegate")}
                disabled={!selected().length || busy() || !writable()}
                onClick={() =>
                  openAtlasSheet({ kind: "iv-delegate", questionIds: selected().map((question) => question.id) })
                }
              />
            </div>
            <ol class="atd-question-list">
              <For each={questions()}>
                {(question, index) => (
                  <li data-question-id={question.id}>
                    <div class="atd-question-number">
                      <input
                        type="checkbox"
                        aria-label={language.t("orchestra.atlas.genesis.iv.select", { n: index() + 1 })}
                        checked={!!form.selected[question.id]}
                        disabled={busy()}
                        onChange={(event) => setForm("selected", question.id, event.currentTarget.checked)}
                      />
                      <span>{String(index() + 1).padStart(2, "0")}</span>
                    </div>
                    <div class="atd-question-content">
                      <header>
                        <span class="atk-state">{language.t(`orchestra.atlas.genesis.iv.kind.${question.kind}`)}</span>
                        <code>{question.site}</code>
                      </header>
                      <h3>{question.ask}</h3>
                      <Show
                        when={question.options}
                        fallback={
                          <label class="atv-field">
                            <span>{language.t("orchestra.atlas.genesis.iv.placeholder")}</span>
                            <textarea
                              rows={3}
                              value={form.answers[question.id] ?? ""}
                              disabled={busy() || !writable()}
                              onInput={(event) => setForm("answers", question.id, event.currentTarget.value)}
                            />
                          </label>
                        }
                      >
                        {(options) => (
                          <div class="atd-options">
                            <For each={options()}>
                              {(option, optionIndex) => (
                                <button
                                  type="button"
                                  aria-pressed={form.answers[question.id] === interviewAnswer(question, optionIndex())}
                                  disabled={busy() || !writable()}
                                  onClick={() =>
                                    setForm("answers", question.id, interviewAnswer(question, optionIndex()))
                                  }
                                >
                                  {option}
                                </button>
                              )}
                            </For>
                          </div>
                        )}
                      </Show>
                      <Show when={question.draft}>
                        {(draft) => (
                          <details class="atd-suggestion">
                            <summary>
                              <Icon name="sparkle" />
                              {language.t("orchestra.atlas.operations.modelSuggestion")}
                            </summary>
                            <p>{draft().answer}</p>
                            <p class="atn-muted">
                              {language.t("orchestra.atlas.genesis.iv.drafted", {
                                model: draft().model,
                                why: draft().why,
                              })}
                            </p>
                            <Btn
                              label={language.t("orchestra.atlas.genesis.iv.accept")}
                              disabled={busy() || !writable()}
                              onClick={() => void record([{ question, answer: draft().answer }])}
                            />
                          </details>
                        )}
                      </Show>
                    </div>
                  </li>
                )}
              </For>
            </ol>
            <footer>
              <p>{language.t("orchestra.atlas.genesis.iv.note")}</p>
              <Btn
                primary
                icon="check"
                label={language.t("orchestra.atlas.genesis.iv.ratify")}
                disabled={busy() || !writable() || !answered()}
                onClick={() =>
                  void record(
                    questions()
                      .filter((question) => form.answers[question.id]?.trim())
                      .map((question) => ({ question, answer: form.answers[question.id].trim() })),
                  )
                }
              />
            </footer>
          </Show>
          <Show when={review()?.interview.deferred}>
            <p class="atn-muted">
              {language.t("orchestra.atlas.operations.remainingQuestions", {
                count: num(review()!.interview.deferred),
              })}
            </p>
          </Show>
        </Show>
        <Show when={form.error}>
          <p role="alert" class="atk-error">
            {form.error}
          </p>
        </Show>
        <Show when={Object.keys(form.outcomes).length}>
          <ul class="atd-answer-results" aria-label={language.t("orchestra.atlas.operations.answerResults")}>
            <For each={Object.entries(form.outcomes)}>
              {([id, outcome]) => (
                <li data-state={outcome.ok ? "success" : "error"}>
                  <Icon name={outcome.ok ? "checkc" : "warning"} />
                  <div>
                    <strong>
                      {language.t(
                        outcome.ok
                          ? "orchestra.atlas.operations.answerRecorded"
                          : "orchestra.atlas.operations.answerRefused",
                      )}
                    </strong>
                    <p>{outcome.message}</p>
                    <code>{id}</code>
                  </div>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>
    </div>
  )
}
