import type { QueryClient } from "@tanstack/solid-query"
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show, type JSX } from "solid-js"
import { createStore } from "solid-js/store"
import { useNavigate } from "@solidjs/router"
import { useLanguage } from "@/context/language"
import type { ServerSDK } from "@/context/server-sdk"
import { Persist, persisted } from "@/utils/persist"
import { openPullRequests, pullRequestCall, pullRequestCli, type PullRequestFailure } from "@/utils/pull-request"
import {
  change,
  compact,
  dayDate,
  gitWindow,
  heights,
  hours,
  localEnd,
  parseActivity,
  parseGit,
  PERIODS,
  settleTile,
  summarizeActivity,
  summarizeGit,
  usageCsv,
  type Activity,
  type GitActivity,
  type Period,
  type Totals,
} from "./kpis-data"
import { HomeSessionStart } from "./home-start"
import { createWarm } from "../warm"
import "./kit.css"
import "./kpis.css"

type Tile = "tokens" | "hours" | "messages" | "commits" | "pullRequests" | "merges" | "models" | "failed"
type TileView = {
  id: Tile
  state?: string
  value?: { text: string; unit: string; csv: string; raw: number }
  change?: { text: string; trend: string; percent: number | undefined }
  note: string
  bars: number[]
}
type Outcome<T> =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "error" }
  | { status: "complete"; data: T }
  | { status: "failed"; failure: PullRequestFailure }
type OpenPullRequests = NonNullable<ReturnType<typeof openPullRequests>>

// Reads stay fresh this long per profile and period, so switching periods back and forth is instant.
const STALE_MS = 30_000

// The last complete read of each tile per server, directory and period, so opening Home again paints the
// previous numbers at once and the tiles refresh in place instead of going back to loading.
const lasts = {
  activity: createWarm<Outcome<Activity>>(24),
  vcs: createWarm<Outcome<GitActivity>>(24),
  pullRequests: createWarm<Outcome<OpenPullRequests>>(8),
}

export function KpiDashboard(props: {
  directory: string
  sdk: ServerSDK
  queryClient: QueryClient
  name: string
  // Live titles win over the cached read so a rename shows at once.
  title: (sessionID: string, fallback: string) => string
  running: (sessionID: string) => boolean
  openSession: (sessionID: string) => void
  openProviders: () => void
  // Extra card under the masthead (the Flight Engineer entry).
  extra?: JSX.Element
  newSession: () => void
}) {
  const language = useLanguage()
  const navigate = useNavigate()
  const openModels = () => navigate("/orchestra/settings?section=models")
  const [prefs, setPrefs, , ready] = persisted(
    Persist.serverWorkspace(props.sdk.scope, props.directory, "orchestra-home"),
    createStore({ period: "30d" as Period }),
  )
  const [activity, setActivity] = createSignal<Outcome<Activity>>({ status: "loading" })
  const [repository, setRepository] = createSignal<Outcome<GitActivity>>({ status: "loading" })
  const [pulls, setPulls] = createSignal<Outcome<OpenPullRequests>>({ status: "loading" })
  const [state, setState] = createStore({ branch: undefined as string | undefined, expanded: false })
  const lifecycle = { abort: new AbortController() }
  onCleanup(() => lifecycle.abort.abort())

  const number = (value: number, digits = 0) =>
    new Intl.NumberFormat(language.intl(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(
      value,
    )
  const shortDate = (time: number) =>
    new Intl.DateTimeFormat(language.intl(), { month: "short", day: "numeric" }).format(time)
  const sinceDay = (day: string) =>
    language.t("orchestra.home.note.since", {
      date: new Intl.DateTimeFormat(language.intl(), {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }).format(dayDate(day)),
    })
  const sinceTime = (time: number) =>
    language.t("orchestra.home.note.since", {
      date: new Intl.DateTimeFormat(language.intl(), { year: "numeric", month: "short", day: "numeric" }).format(time),
    })
  const tokens = (value: number) => {
    const scaled = compact(value)
    return { text: number(scaled.value, scaled.digits), unit: scaled.unit }
  }

  // One cached read per profile, scope (the period, for period-bound reads) and day. Only complete reads stay cached.
  async function cached<T>(name: string, scope: string, read: (signal: AbortSignal) => Promise<Outcome<T>>) {
    const queryKey = ["orchestra-home", props.directory, name, scope, localEnd(Date.now())]
    const result = await props.queryClient
      .fetchQuery({ queryKey, queryFn: ({ signal }) => read(signal), staleTime: STALE_MS, retry: false })
      .catch(() => ({ status: "error" }) as const)
    if (result.status !== "complete") props.queryClient.removeQueries({ queryKey, exact: true })
    return result
  }

  const tileKey = (name: keyof typeof lasts, scope: string) =>
    `${props.sdk.scope}\0${props.directory}\0${name}\0${scope}`

  // Tiles with a previous read paint it; only a first visit shows loading.
  function paint(period: Period) {
    setActivity(lasts.activity.read(tileKey("activity", period)) ?? { status: "loading" })
    setRepository(lasts.vcs.read(tileKey("vcs", period)) ?? { status: "loading" })
    setPulls(lasts.pullRequests.read(tileKey("pullRequests", "open")) ?? { status: "loading" })
  }

  function load(period: Period) {
    lifecycle.abort.abort()
    lifecycle.abort = new AbortController()
    const signal = lifecycle.abort.signal
    setState("expanded", false)
    const location = { directory: props.directory }
    void cached("activity", period, (abort) =>
      current(props.sdk.orchestra.vcs.sessionActivity({ location, period }, { signal: abort }), parseActivity),
    ).then((result) => {
      if (!signal.aborted) settleTile(lasts.activity, tileKey("activity", period), setActivity, result)
    })
    // The git read covers the previous window in any time zone; days outside the window are not counted.
    const now = Date.now()
    const days = { "7d": 7, "30d": 30, "90d": 90, all: undefined }[period]
    const since = days === undefined ? 0 : now - (2 * days + 2) * 86_400_000
    void cached("vcs", period, (abort) =>
      current(props.sdk.orchestra.vcs.activity({ location, since, until: now }, { signal: abort }), parseGit),
    ).then((result) => {
      if (!signal.aborted) settleTile(lasts.vcs, tileKey("vcs", period), setRepository, result)
    })
    // Open pull requests are a count of now, the same for every period.
    void cached("pullRequests", "open", (abort) =>
      pullRequestCall(
        props.sdk.orchestra.pullRequests.list({ location }, { signal: abort }),
        openPullRequests,
      ).then(
        (result): Outcome<OpenPullRequests> =>
          "data" in result ? { status: "complete", data: result.data } : { status: "failed", failure: result.failure },
      ),
    ).then((result) => {
      if (!signal.aborted) settleTile(lasts.pullRequests, tileKey("pullRequests", "open"), setPulls, result)
    })
    void props.sdk.orchestra.vcs
      .get({ location }, { signal })
      .then((result) => result.data.branch)
      .then((branch) => {
        if (!signal.aborted && typeof branch === "string") setState("branch", branch)
      })
      .catch(() => undefined)
  }

  function retry() {
    props.queryClient.removeQueries({ queryKey: ["orchestra-home", props.directory] })
    paint(prefs.period)
    load(prefs.period)
  }

  createEffect(
    on(
      () => (ready() ? prefs.period : undefined),
      (period) => {
        if (!period) return
        // Paint the last numbers now, then let Home settle before requesting fresh ones.
        paint(period)
        const frame = requestAnimationFrame(() => load(period))
        onCleanup(() => cancelAnimationFrame(frame))
      },
    ),
  )

  const loaded = () => {
    const current = activity()
    return current.status === "complete" ? current.data : undefined
  }
  const repositoryData = () => {
    const current = repository()
    return current.status === "complete" ? current.data : undefined
  }
  const summary = createMemo(() => {
    const data = loaded()
    return data ? summarizeActivity(data) : undefined
  })
  const git = createMemo(() => {
    const data = repositoryData()
    // A directory outside git has no commit counts, whatever days the response carries.
    if (!data?.repository) return
    // Git days and activity buckets are both the server's local days.
    return summarizeGit(data, gitWindow(prefs.period, loaded()?.days.at(-1) ?? localEnd(Date.now()), data))
  })
  const truncated = () => loaded()?.truncated === true

  const changeView = (current: number, previous: number | undefined) => {
    const result = change(current, previous)
    if (!result) return
    if (result.percent === undefined)
      return { text: language.t("orchestra.home.change.new"), trend: "up", percent: undefined as number | undefined }
    const text =
      result.trend === "flat"
        ? language.t("orchestra.home.change.flat")
        : language.t(result.trend === "up" ? "orchestra.home.change.up" : "orchestra.home.change.down", {
            percent: number(Math.abs(result.percent)),
          })
    return { text, trend: result.trend as string, percent: result.percent as number | undefined }
  }

  const count = (value: number) => ({ text: number(value), unit: "", csv: language.t("orchestra.home.unit.count") })

  const tiles = createMemo(() => {
    const current = summary()
    const repository = git()
    const activity = (
      id: Tile,
      read: (totals: Totals) => number,
      view: (value: number) => { text: string; unit: string; csv: string; raw?: number },
      note: (totals: Totals) => string,
      delta = true,
    ): TileView => {
      if (!current || truncated()) return blank(id, activityState(), truncated() ? partialNote() : "")
      const value = read(current.current)
      return {
        id,
        value: { raw: value, ...view(value) },
        change: delta ? changeView(value, current.previous && read(current.previous)) : undefined,
        note: note(current.current),
        bars: heights(current.bars.map(read)),
      }
    }
    const commits = (
      id: Tile,
      read: (totals: { commits: number; merges: number }) => number,
      note: string,
    ): TileView => {
      if (!repository) return blank(id, gitState(), gitNote())
      // A scan cut short by the server's limits undercounts; it is not shown as a number.
      if (repository.partial) return blank(id, "partial", partialNote())
      const value = read(repository.current)
      return {
        id,
        value: { ...count(value), raw: value },
        change: id === "commits" ? changeView(value, repository.previous && read(repository.previous)) : undefined,
        note: [note, prefs.period === "all" && repositoryData()?.since ? sinceTime(repositoryData()!.since) : ""]
          .filter(Boolean)
          .join(" · "),
        bars: heights(repository.bars.map(read)),
      }
    }
    return [
      activity(
        "tokens",
        (totals) => totals.tokens,
        (value) => ({ ...tokens(value), csv: language.t("orchestra.home.unit.tokens") }),
        () => (prefs.period === "all" && current ? sinceDay(current.start) : language.t("orchestra.home.note.tokens")),
      ),
      activity(
        "hours",
        (totals) => totals.activeMs,
        (value) => {
          const scaled = hours(value)
          return {
            text: number(scaled.value, scaled.digits),
            unit: "h",
            csv: language.t("orchestra.home.unit.hours"),
            raw: Math.round(scaled.value * 100) / 100,
          }
        },
        () => language.t("orchestra.home.note.hours"),
      ),
      activity(
        "messages",
        (totals) => totals.messages,
        count,
        () => language.t("orchestra.home.note.messages"),
      ),
      commits(
        "commits",
        (totals) => totals.commits,
        state.branch
          ? language.t("orchestra.home.note.commits", { branch: state.branch })
          : language.t("orchestra.home.note.commitsCurrent"),
      ),
      pullRequestTile(),
      commits("merges", (totals) => totals.merges, language.t("orchestra.home.note.merges")),
      activity(
        "models",
        (totals) => totals.models,
        count,
        (totals) =>
          language.t(totals.providers === 1 ? "orchestra.home.note.provider" : "orchestra.home.note.providers", {
            count: number(totals.providers),
          }),
        false,
      ),
      failedTile(),
    ].map((tile) => ({ ...tile, label: language.t(`orchestra.home.tile.${tile.id}`) }))
  })

  function failedTile(): TileView {
    const current = summary()
    if (!current || truncated()) return blank("failed", activityState(), truncated() ? partialNote() : "")
    const totals = current.current
    return {
      id: "failed" as Tile,
      value: { ...count(totals.failed), raw: totals.failed },
      // The mock puts the run total in the change slot.
      change: {
        text: language.t("orchestra.home.note.failedOf", { count: number(totals.runs) }),
        trend: "",
        percent: undefined,
      },
      note:
        totals.runs > 0
          ? language.t("orchestra.home.note.failedRate", { percent: number((totals.failed / totals.runs) * 100, 1) })
          : "",
      bars: heights(current.bars.map((bar) => bar.failed)),
    }
  }

  // The real open count from the host CLI; when it cannot be known the tile says why instead of a number.
  function pullRequestTile(): TileView {
    const current = pulls()
    if (current.status === "loading") return blank("pullRequests", "loading", "")
    if (current.status === "complete")
      return {
        id: "pullRequests",
        value: { ...count(current.data.count), raw: current.data.count },
        note: language.t(`orchestra.home.note.pullRequests.${current.data.host}`),
        bars: [],
      }
    const failure: PullRequestFailure =
      current.status === "failed"
        ? current.failure
        : { reason: current.status === "unavailable" ? "unavailable" : "error" }
    const cli = pullRequestCli(failure.host)
    if (failure.reason === "not_installed")
      return blank("pullRequests", "notConnected", language.t("orchestra.home.note.cliMissing", { cli }))
    if (failure.reason === "not_authenticated")
      return blank("pullRequests", "notConnected", language.t("orchestra.home.note.cliSignedOut", { cli }))
    if (failure.reason === "no_remote")
      return blank("pullRequests", "notConnected", language.t("orchestra.home.note.notConnected"))
    if (failure.reason === "unavailable")
      return blank("pullRequests", "unavailable", language.t("orchestra.home.note.pullRequestsUnavailable"))
    return blank("pullRequests", "unavailable", language.t("orchestra.home.note.pullRequestsError"))
  }

  function blank(id: Tile, tileState: string, note: string): TileView {
    return { id, state: tileState, note, bars: [] }
  }

  function activityState() {
    if (truncated()) return "partial"
    return activity().status === "loading" ? "loading" : "unavailable"
  }

  function gitState() {
    if (repository().status === "loading") return "loading"
    if (repositoryData()?.repository === false) return "noRepository"
    return "unavailable"
  }

  function gitNote() {
    if (repositoryData()?.repository === false) return language.t("orchestra.home.note.noRepository")
    if (repository().status === "unavailable") return language.t("orchestra.home.note.gitUnavailable")
    if (repository().status === "error") return language.t("orchestra.home.note.gitError")
    return ""
  }

  const partialNote = () => language.t("orchestra.home.note.partial")

  const stateText = (value: string | undefined) => {
    if (value === "notConnected") return language.t("orchestra.home.state.notConnected")
    if (value === "noRepository") return language.t("orchestra.home.state.noRepository")
    if (value === "unavailable") return language.t("orchestra.home.state.unavailable")
    if (value === "partial") return language.t("orchestra.home.state.partial")
    return ""
  }

  const ranked = createMemo(() => (truncated() ? [] : (summary()?.sessions ?? [])))
  const sessions = createMemo(() => (state.expanded ? ranked() : ranked().slice(0, 5)))
  const models = createMemo(() => (truncated() ? [] : (summary()?.models ?? [])))
  const sessionSub = (session: ReturnType<typeof sessions>[number]) =>
    [
      shortDate(session.updated),
      session.files
        ? language.t("orchestra.home.sessionFiles", {
            count: number(session.files),
            additions: number(session.additions ?? 0),
            deletions: number(session.deletions ?? 0),
          })
        : language.t(session.messages === 1 ? "orchestra.home.sessionMessage" : "orchestra.home.sessionMessages", {
            count: number(session.messages),
          }),
    ].join(" · ")
  const peak = (values: readonly number[]) => values.reduce((max, value) => Math.max(max, value), 1)
  const exportable = () => activity().status === "complete" && !truncated()

  function exportCsv() {
    const data = loaded()
    if (!data || truncated()) return
    const days = data.days
    const offset = data.previous ? 1 : 0
    const rows = [
      [language.t("orchestra.home.csv.period"), language.t(`orchestra.home.period.${prefs.period}`)],
      [language.t("orchestra.home.csv.from"), days[offset]!],
      [language.t("orchestra.home.csv.to"), new Date(dayDate(days.at(-1)!) - 86_400_000).toISOString().slice(0, 10)],
      [
        language.t("orchestra.home.csv.metric"),
        language.t("orchestra.home.csv.value"),
        language.t("orchestra.home.csv.unit"),
        language.t("orchestra.home.csv.change"),
      ],
      ...tiles().map((tile) =>
        tile.value
          ? [tile.label, tile.value.raw, tile.value.csv, tile.change?.percent ?? ""]
          : [tile.label, stateText(tile.state), "", ""],
      ),
      [
        language.t("orchestra.home.csv.session"),
        language.t("orchestra.home.csv.tokens"),
        language.t("orchestra.home.csv.messages"),
        language.t("orchestra.home.csv.files"),
        language.t("orchestra.home.csv.additions"),
        language.t("orchestra.home.csv.deletions"),
      ],
      ...sessions().map((session) => [
        props.title(session.id, session.title),
        session.tokens,
        session.messages,
        session.files ?? "",
        session.additions ?? "",
        session.deletions ?? "",
      ]),
      [
        language.t("orchestra.home.csv.model"),
        language.t("orchestra.home.csv.tokens"),
        language.t("orchestra.home.csv.runs"),
      ],
      ...models().map((model) => [`${model.providerID}/${model.modelID}`, model.tokens, model.runs]),
    ]
    const url = URL.createObjectURL(new Blob([usageCsv(rows)], { type: "text/csv;charset=utf-8" }))
    const link = document.createElement("a")
    link.href = url
    link.download = language.t("orchestra.home.filename", { name: props.name, period: prefs.period })
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  return (
    <section
      class="orchestra-home-dashboard"
      data-component="orchestra-kpis"
      aria-labelledby="orchestra-home-title"
      aria-busy={activity().status === "loading" || repository().status === "loading" || pulls().status === "loading"}
    >
      <div class="home-inner">
        <header class="home-mast">
          <div>
            <div class="home-kicker">{language.t("orchestra.home.eyebrow", { name: props.name })}</div>
            <h1 id="orchestra-home-title">
              {language.t("orchestra.home.titleLead")}
              <br />
              <span>{language.t("orchestra.home.titleTail")}</span>
            </h1>
          </div>
          <div class="home-range" role="group" aria-label={language.t("orchestra.home.period")}>
            <For each={PERIODS}>
              {(period) => (
                <button type="button" aria-pressed={prefs.period === period} onClick={() => setPrefs("period", period)}>
                  {language.t(`orchestra.home.period.${period}`)}
                </button>
              )}
            </For>
          </div>
        </header>
        <Show when={exportable() && !sessions().length}>
          <HomeSessionStart sdk={props.sdk} directory={props.directory} openProviders={props.openProviders} newSession={props.newSession} />
        </Show>
        {props.extra}
        <Show when={activity().status === "loading"}>
          <p class="orchestra-sr-only" role="status">
            {language.t("orchestra.home.loading")}
          </p>
        </Show>
        <div class="home-grid" data-slot="home-kpis">
          <For each={tiles()}>
            {(tile) => (
              <article class="home-kpi" data-tile={tile.id}>
                <h2 class="home-kpi-label">{tile.label}</h2>
                <Show
                  when={tile.value}
                  fallback={
                    <div class="home-kpi-value" data-state={tile.state} role={tile.state === "error" ? "status" : undefined}>
                      {stateText(tile.state)}
                    </div>
                  }
                >
                  {(value) => (
                    <div class="home-kpi-value">
                      {value().text}
                      <Show when={value().unit}>
                        <small>{value().unit}</small>
                      </Show>
                    </div>
                  )}
                </Show>
                <div class="home-kpi-foot">
                  <Show when={tile.change}>
                    {(delta) => (
                      <span class="home-delta" data-trend={delta().trend || undefined}>
                        {delta().text}
                      </span>
                    )}
                  </Show>
                  <span dir="auto" title={tile.note || undefined}>{tile.note}</span>
                </div>
                <div class="home-bars" aria-hidden="true">
                  <For each={tile.bars}>{(height) => <i style={{ height: `${height}%` }} />}</For>
                </div>
              </article>
            )}
          </For>
        </div>
        <Show when={activity().status === "error"}>
          <p class="home-status" role="alert">
            <span>{language.t("orchestra.home.error")}</span>
            <button type="button" onClick={retry}>
              {language.t("orchestra.home.retry")}
            </button>
          </p>
        </Show>
        <Show when={activity().status === "unavailable"}>
          <p class="home-status" role="status">
            {language.t("orchestra.home.unavailable")}
          </p>
        </Show>
        <div class="home-split">
          <section class="home-block" aria-labelledby="orchestra-home-sessions">
            <header class="home-block-head">
              <h2 id="orchestra-home-sessions">{language.t("orchestra.home.sessions")}</h2>
              <button
                type="button"
                aria-expanded={state.expanded}
                aria-controls="orchestra-home-session-rows"
                disabled={ranked().length <= 5}
                onClick={() => setState("expanded", (value) => !value)}
              >
                {language.t(state.expanded ? "orchestra.home.viewTop" : "orchestra.home.viewAll")}
              </button>
            </header>
            <div class="home-rows" id="orchestra-home-session-rows">
              <Show when={activity().status === "loading" && !sessions().length}>
                <p class="home-list-state" role="status">{language.t("orchestra.home.loading")}</p>
              </Show>
              <Show when={exportable() && sessions().length === 0}>
                <div class="home-first">
                  <strong>{language.t("orchestra.home.sessionsEmpty")}</strong>
                </div>
              </Show>
              <For each={sessions()}>
                {(session) => (
                  <button
                    type="button"
                    class="home-row"
                    data-component="home-impact-row"
                    data-session-id={session.id}
                    onClick={() => props.openSession(session.id)}
                  >
                    <div>
                      <div class="home-row-title">
                        <bdi title={props.title(session.id, session.title)}>{props.title(session.id, session.title)}</bdi>
                        <Show when={props.running(session.id)}>
                          <span class="home-live">{language.t("orchestra.home.running")}</span>
                        </Show>
                      </div>
                      <div class="home-row-sub" dir="auto" title={sessionSub(session)}>{sessionSub(session)}</div>
                      <div class="home-track" aria-hidden="true">
                        <i
                          style={{
                            width: `${Math.round((session.tokens / peak(sessions().map((item) => item.tokens))) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div class="home-row-value">
                      {language.t("orchestra.home.sessionTokens", {
                        value: `${tokens(session.tokens).text}${tokens(session.tokens).unit}`,
                      })}
                    </div>
                  </button>
                )}
              </For>
            </div>
          </section>
          <section class="home-block" aria-labelledby="orchestra-home-models">
            <header class="home-block-head">
              <h2 id="orchestra-home-models">{language.t("orchestra.home.models")}</h2>
              <button type="button" onClick={openModels}>
                {language.t("orchestra.home.manage")}
              </button>
            </header>
            <div class="home-rows">
              <Show when={activity().status === "loading" && !models().length}>
                <p class="home-list-state" role="status">{language.t("orchestra.home.loading")}</p>
              </Show>
              <Show when={exportable() && models().length === 0}>
                <div class="home-first">
                  <strong>{language.t("orchestra.home.modelsEmpty")}</strong>
                  <span>{language.t("orchestra.home.modelsHint")}</span>
                </div>
              </Show>
              <For each={models()}>
                {(model) => (
                  <div class="home-row" data-component="home-model-row" title={`${model.providerID}/${model.modelID}`}>
                    <div>
                      <div class="home-row-title">
                        <span class="home-chip">
                          <i aria-hidden="true" />
                          <bdi dir="ltr" title={`${model.providerID}/${model.modelID}`}>{model.modelID}</bdi>
                        </span>
                      </div>
                      <div class="home-track" aria-hidden="true">
                        <i
                          style={{
                            width: `${Math.round((model.tokens / peak(models().map((item) => item.tokens))) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div class="home-row-value">{`${tokens(model.tokens).text}${tokens(model.tokens).unit}`}</div>
                  </div>
                )}
              </For>
            </div>
          </section>
        </div>
        <footer class="home-foot">
          <span>
            {language.t("orchestra.home.footer", { name: props.name })} ·{" "}
            <b>{language.t("orchestra.home.footerSource")}</b> {language.t("orchestra.home.footerDetail")}
          </span>
          <span>
            <button type="button" disabled={!exportable()} onClick={exportCsv}>
              {language.t("orchestra.home.export")}
            </button>
            <span aria-hidden="true" class="home-foot-separator">{" · "}</span>
            <button type="button" onClick={props.openProviders}>
              {language.t("orchestra.home.configure")}
            </button>
          </span>
        </footer>
      </div>
    </section>
  )
}

// Maps a V2 read to complete data, a missing route, or an error. Malformed data is an error.
async function current<T>(call: Promise<{ data: unknown }>, parse: (value: unknown) => T | undefined): Promise<Outcome<T>> {
  const result = await call.then(
    (value) => ({ data: parse(value.data) }),
    (error: unknown) => ({ status: error instanceof Error && isRecord(error.cause) ? error.cause.status : undefined }),
  )
  if ("status" in result && typeof result.status === "number" && [404, 405, 501].includes(result.status))
    return { status: "unavailable" }
  if (!("data" in result) || !result.data) return { status: "error" }
  return { status: "complete", data: result.data }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}
