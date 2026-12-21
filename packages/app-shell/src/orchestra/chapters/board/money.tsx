import { createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import {
  budgetValue,
  checkTick,
  costliest,
  dayInput,
  dayValue,
  fill,
  monogram,
  proofChecks,
  shares,
  usd,
  type Meter,
  type Proof,
  type SpendReport,
} from "./model"
import { budgetKey, checkKey } from "./keys"
import { Sheet } from "./sheet"
import "./money.css"

export { DecisionsPanel } from "./decision-panel"

type Budget = SpendReport["budget"]

// The header's spend chip. It reads as a quiet chip while the budget is fine and turns amber past 80%.
export function SpendChip(props: { spend: SpendReport | undefined; paused: boolean; onOpen: () => void }) {
  const language = useLanguage()
  const t = language.t
  const money = (value: number) => usd(value, language.intl())
  return (
    <Show when={props.spend}>
      {(spend) => (
        <button
          type="button"
          class="board-chip money-chip"
          data-state={spend().budget.state}
          aria-label={t("orchestra.money.chip.label")}
          onClick={props.onOpen}
        >
          <Show
            when={props.paused}
            fallback={
              <Show
                when={spend().budget.budgetUsd !== null}
                fallback={t("orchestra.money.chip.open", { spent: money(spend().budget.spentUsd) })}
              >
                {t("orchestra.money.chip", {
                  spent: money(spend().budget.spentUsd),
                  budget: money(spend().budget.budgetUsd ?? 0),
                })}
              </Show>
            }
          >
            {t("orchestra.money.paused")}
          </Show>
        </button>
      )}
    </Show>
  )
}

function Amount(props: { value: Meter }) {
  const language = useLanguage()
  const value = () => props.value
  return (
    <Show
      when={(() => {
        const current = value()
        return current.kind === "usd" ? current : undefined
      })()}
      fallback={
        <span class="money-unmetered">
          {language.t("orchestra.money.notMetered", { source: (() => {
            const current = value()
            if (current.kind !== "not-metered") return ""
            // Also translate the old server wording; a withdrawn scan was not necessarily never fetched.
            return current.source === "GitHub Actions measurements unavailable" || current.source === "GitHub Actions not fetched yet"
              ? language.t("orchestra.board.workspace.ciMissing")
              : current.source
          })() })}
        </span>
      }
    >
      {(metered) => <b>{usd(metered().usd, language.intl())}</b>}
    </Show>
  )
}

export function MoneyPanel(props: {
  spend: SpendReport
  failed: boolean
  epicTitle: (number: number) => string | undefined
  cardTitle: (number: number) => string | undefined
  onSettings: () => void
  onCard: (ref: string) => void
  onClose: () => void
}) {
  const language = useLanguage()
  const t = language.t
  const money = (value: number) => usd(value, language.intl())
  const budget = () => props.spend.budget
  const models = () => shares(props.spend.project.byModel)
  const seats = () => [...props.spend.seats].sort((a, b) => b.usd - a.usd || a.seat.localeCompare(b.seat))
  const epics = () => [...props.spend.epics].sort((a, b) => b.usd - a.usd || a.epic - b.epic)
  const cards = () => costliest(props.spend.cards).filter((card) => card.usd > 0 || card.models.kind === "not-metered")
  const top = () => Math.max(1, ...models().map((row) => row.usd))
  return (
    <Sheet title={t("orchestra.money.title")} onClose={props.onClose}>
      <div class="money-body">
        <Show when={props.failed}>
          <p class="board-quiet">{t("orchestra.money.failed")}</p>
        </Show>
        <section class="money-hero" data-state={budget().state}>
          <div class="money-figure">
            <strong>{money(budget().spentUsd)}</strong>
            <Show when={budget().budgetUsd !== null}>
              <span>{t("orchestra.money.of", { budget: money(budget().budgetUsd ?? 0) })}</span>
              <span class="money-percent">{t("orchestra.money.percent", { percent: Math.round(budget().percent ?? 0) })}</span>
            </Show>
          </div>
          <Show when={budget().budgetUsd !== null}>
            <div
              class="money-meter"
              role="meter"
              aria-valuemin="0"
              aria-valuemax="100"
              aria-valuenow={Math.round(fill(budget().percent))}
              aria-label={t(budgetKey[budget().state])}
            >
              <i style={{ "inline-size": `${fill(budget().percent)}%` }} />
            </div>
          </Show>
          <p class="money-state">{t(budgetKey[budget().state])}</p>
          <Show when={props.spend.project.partial}>
            <p class="money-quiet">{t("orchestra.money.partial")}</p>
          </Show>
          <div class="money-forecast">
            <span>{t("orchestra.money.forecast")}</span>
            <Show
              when={budget().forecastUsd !== null && budget().forecastUsd}
              keyed
              fallback={<span class="money-quiet">{t("orchestra.money.forecast.none")}</span>}
            >
              {(forecast) => (
                <b>
                  {budget().forecastPercent === null
                    ? money(forecast)
                    : t("orchestra.money.forecast.line", {
                        forecast: money(forecast),
                        percent: Math.round(budget().forecastPercent ?? 0),
                      })}
                </b>
              )}
            </Show>
          </div>
        </section>

        <section class="money-bands">
          <div class="money-band">
            <span>{t("orchestra.money.models")}</span>
            <Amount value={props.spend.project.models} />
          </div>
          <div class="money-band">
            <span>{t("orchestra.money.infra")}</span>
            <Amount value={props.spend.project.infra} />
          </div>
        </section>
        <section class="board-sec money-infra">
          <h3>{t("orchestra.money.infraItems")}</h3>
          <div class="money-row">
            <span>{t("orchestra.money.ci")}</span>
            <Amount value={props.spend.project.infra} />
          </div>
          <div class="money-row">
            <span>{t("orchestra.money.sandboxes")}</span>
            <span class="money-unmetered">{t("orchestra.money.notMetered", { source: t("orchestra.money.source.sandboxes") })}</span>
          </div>
          <div class="money-row">
            <span>{t("orchestra.money.hosting")}</span>
            <span class="money-unmetered">{t("orchestra.money.notMetered", { source: t("orchestra.money.source.hosting") })}</span>
          </div>
        </section>
        <Show when={props.spend.infraSyncedAt}>
          {(at) => (
            <p class="money-quiet">
              {t("orchestra.money.synced", {
                time: new Intl.DateTimeFormat(language.intl(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(at()),
              })}
            </p>
          )}
        </Show>

        <Show when={models().length > 0}>
          <section class="board-sec">
            <h3>{t("orchestra.money.byModel")}</h3>
            <For each={models()}>
              {(row) => (
                <div class="money-row">
                  <span>{row.model}</span>
                  <i class="money-share" aria-hidden="true">
                    <i style={{ "inline-size": `${(row.usd / top()) * 100}%` }} />
                  </i>
                  <b>{money(row.usd)}</b>
                </div>
              )}
            </For>
          </section>
        </Show>

        <Show when={seats().length > 0}>
          <section class="board-sec">
            <h3>{t("orchestra.money.bySeat")}</h3>
            <For each={seats()}>
              {(row) => (
                <div class="money-row">
                  <span>
                    <span class="board-seat" aria-hidden="true">
                      {monogram(row.seat)}
                    </span>{" "}
                    {row.seat}
                  </span>
                  <Amount value={{ kind: "usd", usd: row.usd }} />
                </div>
              )}
            </For>
          </section>
        </Show>

        <Show when={epics().length > 0}>
          <section class="board-sec">
            <h3>{t("orchestra.money.byEpic")}</h3>
            <For each={epics()}>
              {(row) => (
                <div class="money-row">
                  <span>{props.epicTitle(row.epic) ?? row.ref}</span>
                  <Amount value={{ kind: "usd", usd: row.usd }} />
                </div>
              )}
            </For>
          </section>
        </Show>

        <section class="board-sec">
          <h3>{t("orchestra.money.byCard")}</h3>
          <Show when={cards().length > 0} fallback={<p class="money-quiet">{t("orchestra.money.none")}</p>}>
            <For each={cards()}>
              {(card) => (
                <button type="button" class="money-card" data-flagged={card.flagged} onClick={() => props.onCard(card.ref)}>
                  <span class="board-id">{card.ref}</span>
                  <span class="money-card-title" dir="auto" title={props.cardTitle(card.issue)}>{props.cardTitle(card.issue)}</span>
                  <Amount value={card.usd === 0 && card.models.kind === "not-metered" ? card.models : { kind: "usd", usd: card.usd }} />
                  <Show when={card.flagged && card.epicMedianUsd !== null}>
                    <span class="money-quiet money-card-note">
                      {t("orchestra.money.outlier", { median: money(card.epicMedianUsd ?? 0) })}
                    </span>
                  </Show>
                </button>
              )}
            </For>
          </Show>
        </section>

        <div class="money-actions">
          <button type="button" class="mx-btn" onClick={props.onSettings}>
            {t("orchestra.money.edit")}
          </button>
        </div>
      </div>
    </Sheet>
  )
}

export function SettingsPanel(props: {
  targetDate: number | null
  budgetUsd: number | null
  onSave: (input: { target_date?: number | null; budget_usd?: number | null; reason?: string }) => Promise<string | undefined>
  onClose: () => void
}) {
  const t = useLanguage().t
  const [target, setTarget] = createSignal(dayInput(props.targetDate))
  const [budget, setBudget] = createSignal(props.budgetUsd === null ? "" : String(props.budgetUsd))
  const [reason, setReason] = createSignal("")
  const [failure, setFailure] = createSignal<string>()
  const [saved, setSaved] = createSignal(false)
  const submit = (event: Event) => {
    event.preventDefault()
    setSaved(false)
    const day = dayValue(target())
    const money = budgetValue(budget())
    if (day === undefined) return setFailure(t("orchestra.settings.invalid.date"))
    if (money === undefined) return setFailure(t("orchestra.settings.invalid.budget"))
    setFailure(undefined)
    // Only what changed is sent, so saving one field never rewrites the other.
    void props
      .onSave({
        ...(target() === dayInput(props.targetDate) ? {} : { target_date: day }),
        ...(money === props.budgetUsd ? {} : { budget_usd: money }),
        ...(reason().trim() ? { reason: reason().trim() } : {}),
      })
      .then((error) => (error ? setFailure(error) : setSaved(true)))
  }
  return (
    <Sheet title={t("orchestra.board.settings.title")} onClose={props.onClose}>
      <form class="money-form money-settings" onSubmit={submit}>
        <label class="money-field">
          <span>{t("orchestra.settings.target")}</span>
          <input class="board-input" type="date" value={target()} onInput={(event) => setTarget(event.currentTarget.value)} />
          <small class="money-quiet">{t("orchestra.settings.target.hint")}</small>
        </label>
        <label class="money-field">
          <span>{t("orchestra.settings.budget")}</span>
          <input
            class="board-input"
            inputmode="decimal"
            value={budget()}
            onInput={(event) => setBudget(event.currentTarget.value)}
          />
          <small class="money-quiet">{t("orchestra.settings.budget.hint")}</small>
        </label>
        <label class="money-field">
          <span>{t("orchestra.settings.reason")}</span>
          <input class="board-input" value={reason()} onInput={(event) => setReason(event.currentTarget.value)} />
        </label>
        <Show when={failure()}>
          {(error) => (
            <p class="mx-error" role="alert">
              {error()}
            </p>
          )}
        </Show>
        <div class="money-actions">
          <button type="submit" class="mx-btn">
            {t("orchestra.settings.save")}
          </button>
          <Show when={saved()}>
            <span class="money-quiet" role="status">
              {t("orchestra.settings.saved")}
            </span>
          </Show>
        </div>
      </form>
    </Sheet>
  )
}

// The proof block inside a card's detail: what the PR, the checks and the guardrail say, and which decision led here.
export function ProofPanel(props: { proof: Proof; onDecision: (id: string) => void }) {
  const language = useLanguage()
  const t = language.t
  const checks = () => proofChecks(props.proof)
  const running = () => checks().some((check) => checkTick(check) === "run")
  return (
    <details class="board-sec money-proof" open={!!(props.proof.pr || props.proof.guardrail || props.proof.crashReason || props.proof.banner)}>
      <summary>{t("orchestra.proof.title")}</summary>
      <Show when={props.proof.banner}>
        <p class="money-banner" role="status">
          {t("orchestra.proof.banner")}
        </p>
      </Show>
      <div class="money-proof-block">
        <h4>{t("orchestra.proof.pr")}</h4>
        <Show when={props.proof.pr} fallback={<p class="money-quiet">{t("orchestra.proof.pr.none")}</p>}>
          {(pr) => (
            <p>
              <span class="board-mono">#{pr().number}</span>{" "}
              {pr().merged
                ? t("orchestra.proof.pr.merged")
                : t("orchestra.proof.pr.state", { state: pr().state, commits: pr().commits })}
              <Show when={pr().lastSha}>
                {(sha) => (
                  <>
                    {" "}
                    · <span class="money-quiet">{t("orchestra.proof.pr.last")}</span>{" "}
                    <span class="board-mono">{sha().slice(0, 7)}</span>
                  </>
                )}
              </Show>
            </p>
          )}
        </Show>
      </div>
      <div class="money-proof-block">
        <h4>{t("orchestra.proof.ci")}</h4>
        <Show when={checks().length > 0} fallback={<p class="money-quiet">{t("orchestra.proof.ci.none")}</p>}>
          <p class="money-ci-line" data-failing={props.proof.ci?.failing !== null}>
            {props.proof.ci?.failing
              ? t("orchestra.proof.ci.failing", { name: props.proof.ci.failing })
              : running()
                ? t("orchestra.proof.ci.running")
                : t("orchestra.proof.ci.passing")}
          </p>
          <ul class="money-checks">
            <For each={checks()}>
              {(check) => (
                <li data-state={checkTick(check)}>
                  <i aria-hidden="true" />
                  <span>{check.name}</span>
                  <span class="money-quiet">{t(checkKey[checkTick(check)])}</span>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Show when={props.proof.attempts.n > 0}>
          <p class="money-quiet">{t("orchestra.proof.attempts", { n: props.proof.attempts.n, of: props.proof.attempts.of })}</p>
        </Show>
      </div>
      <Show when={props.proof.guardrail}>
        {(rule) => (
          <div class="money-proof-block">
            <h4>{t("orchestra.proof.guardrail")}</h4>
            <p>
              <span class="board-mono">{rule().rule}</span>
            </p>
            <Show when={rule().summary}>{(summary) => <p class="money-quiet">{summary()}</p>}</Show>
          </div>
        )}
      </Show>
      <Show when={props.proof.crashReason}>
        {(reason) => (
          <div class="money-proof-block">
            <h4>{t("orchestra.proof.crash")}</h4>
            <p class="board-held-note">{reason()}</p>
          </div>
        )}
      </Show>
      <p class="money-quiet">
        {props.proof.verifiedAt === null
          ? t("orchestra.proof.verified.none")
          : t("orchestra.proof.verified", {
              time: new Intl.DateTimeFormat(language.intl(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(props.proof.verifiedAt),
            })}
      </p>
      <Show when={props.proof.decidedBy}>
        {(decision) => (
          <p>
            <span class="money-quiet">{t("orchestra.proof.decided")}</span>{" "}
            <button type="button" class="money-linkbtn" onClick={() => props.onDecision(decision().id)}>
              {t("orchestra.proof.decided.open", { question: decision().question })}
            </button>
          </p>
        )}
      </Show>
    </details>
  )
}
