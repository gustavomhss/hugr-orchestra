import { getFilename } from "@orchestra/core/util/path"
import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useGlobal } from "@/context/global"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import { ClientError } from "@orchestra/client"
import { useServerSDK } from "@/context/server-sdk"
import { displayName } from "@/pages/layout/helpers"
import { pathKey } from "@/utils/path-key"
import { withServerReason } from "@/utils/server-errors"
import type { ChapterPageProps } from "../chapter-route"
import { createWarm } from "../warm"
import { errorStatus } from "./agents-roster"
import { MxBadge, MxPage } from "./kit"
import { SkillDialog, type SkillDialogState, type SkillSaveInput } from "./skills-dialog"
import {
  filterSkills,
  listedSkills,
  readSkill,
  readSkillCatalog,
  readSkills,
  skillReply,
  skillAccess,
  skillErrorMessage,
  skillSource,
  sortSkills,
  type SkillEntry,
  type SkillCatalogEntry,
  type SkillSource,
} from "./skills-data"
import "./skills.css"

const warm = createWarm<SkillCatalogEntry[]>(8)

export default function Skills(props: ChapterPageProps) {
  const language = useLanguage()
  const global = useGlobal()
  const sdk = useSDK()
  const serverSDK = useServerSDK()
  const abort = new AbortController()
  const warmKey = `${serverSDK().scope}\0${pathKey(props.directory)}`
  // The last list paints at once; the page still asks the server for a fresh one.
  const warmed = warm.read(warmKey)
  const [state, setState] = createStore({
    status: (warmed ? "ready" : "loading") as "loading" | "ready" | "error" | "unavailable",
    cause: undefined as unknown,
    skills: warmed ?? ([] as SkillCatalogEntry[]),
    query: "",
    source: "all" as SkillSource | "all",
    opening: undefined as string | undefined,
    readFailure: undefined as { name: string; location: string; cause: unknown } | undefined,
    refreshing: false,
    refreshFailure: undefined as unknown,
    // A saved file the server has not listed yet (its configuration predates the skill folder).
    pending: undefined as string | undefined,
  })
  // A signal, not a store field: setting a store path to an object merges into the previous object, so the keyed
  // dialog would not remount and the previous dialog's pending close event would clear the next one.
  let searchInput: HTMLInputElement | undefined
  const clearFilters = () => {
    setState({ query: "", source: "all" })
    searchInput?.focus()
  }
  const [dialog, setDialog] = createSignal<SkillDialogState>()
  const close = (current: SkillDialogState) => {
    if (dialog() === current) setDialog(undefined)
  }
  const unlisted = createMemo(() =>
    state.pending && !state.skills.some((skill) => skill.location === state.pending) ? state.pending : undefined,
  )
  const matches = createMemo(() => filterSkills(state.skills, state.query))
  const filtered = createMemo(() =>
    matches().filter(
      (skill) => state.source === "all" || skillSource(skill.location, props.directory) === state.source,
    ),
  )
  const sourceCount = (source: SkillSource | "all") =>
    source === "all"
      ? matches().length
      : matches().filter((skill) => skillSource(skill.location, props.directory) === source).length
  const profile = createMemo(() => {
    const directory = pathKey(props.directory)
    const project = global
      .ensureServerCtx(props.server)
      .projects.list()
      .find(
        (item) =>
          pathKey(item.worktree) === directory || item.sandboxes?.some((sandbox) => pathKey(sandbox) === directory),
      )
    return project ? displayName(project) : getFilename(props.directory) || props.directory
  })
  const message = createMemo(() => {
    if (state.status === "loading") return language.t("orchestra.skills.loading")
    if (state.status === "error") return withServerReason(language.t("orchestra.skills.error"), state.cause)
    if (state.status === "unavailable") return language.t("orchestra.skills.unavailable")
    if (!state.skills.length) return language.t("orchestra.skills.empty")
    if (!filtered().length) return language.t("orchestra.skills.noMatches")
  })

  async function load() {
    const entries = await serverSDK().ready.then(async () => {
      if (abort.signal.aborted) return []
      return skillReply(
        async () =>
          (await sdk().orchestra.skills.catalog({ location: { directory: props.directory } }, { signal: abort.signal }))
            .data,
        async () =>
          (
            await serverSDK().currentApi.skill.list(
              { location: { directory: props.directory } },
              { signal: abort.signal },
            )
          ).data,
      )
    })
    if (abort.signal.aborted) return
    const skills = sortSkills(listedSkills(readSkillCatalog(entries)), props.directory)
    warm.write(warmKey, skills)
    setState({ skills, status: "ready", refreshFailure: undefined })
  }

  async function open(selected: SkillCatalogEntry) {
    if (state.opening || state.refreshing) return
    setState({ opening: selected.location, readFailure: undefined })
    const result = await skillReply(
      async () =>
        (
          await sdk().orchestra.skills.get(
            { name: selected.name, location: { directory: props.directory } },
            { signal: abort.signal },
          )
        ).data,
      async () =>
        readSkills(
          (
            await serverSDK().currentApi.skill.list(
              { location: { directory: props.directory } },
              { signal: abort.signal },
            )
          ).data,
        ).find((skill) => skill.name === selected.name),
    )
      .then((value) => ({ skill: readSkill(value, selected) }))
      .catch((cause: unknown) => ({ cause }))
    if (abort.signal.aborted) return
    setState("opening", undefined)
    if ("cause" in result) {
      console.error("Could not open skill", result.cause)
      return setState("readFailure", { name: selected.name, location: selected.location, cause: result.cause })
    }
    setDialog({ type: "read", skill: result.skill, access: skillAccess(result.skill.location, props.directory) })
  }

  function refresh(quiet = false) {
    if (state.refreshing || state.opening) return
    const keepCatalog = state.status === "ready"
    setState("refreshing", true)
    if (!quiet && !keepCatalog) setState("status", "loading")
    void load().then(
      () => {
        if (abort.signal.aborted) return
        setState({ refreshing: false, readFailure: undefined })
      },
      (error: unknown) => {
        if (abort.signal.aborted) return
        console.error("Could not refresh skill catalog", error)
        if (keepCatalog) return setState({ refreshing: false, refreshFailure: error })
        const cause = error instanceof Error ? error.cause : undefined
        const status = cause && typeof cause === "object" && "status" in cause ? cause.status : undefined
        setState({
          status: status === 404 || status === 405 || status === 501 ? "unavailable" : "error",
          cause: error,
          refreshing: false,
        })
      },
    )
  }

  async function save(current: SkillDialogState, input: SkillSaveInput) {
    const result = await sdk()
      .orchestra.skills.save({ location: { directory: props.directory }, ...input })
      .then(
        (saved) => ({ saved, error: undefined }),
        (error: unknown) => ({ saved: undefined, error }),
      )
    if (!result.saved) return writeFailure(result.error)
    if (abort.signal.aborted) return
    close(current)
    setState("pending", result.saved.data.location)
    await load().catch(() => refresh())
  }

  async function remove(current: SkillDialogState, skill: SkillEntry) {
    const error = await sdk()
      .orchestra.skills.remove({ location: { directory: props.directory }, path: skill.location })
      .then(
        () => undefined,
        (error: unknown) => ({ error }),
      )
    if (error) return writeFailure(error.error)
    if (abort.signal.aborted) return
    close(current)
    setState("pending", undefined)
    await load().catch(() => refresh())
  }

  // An undeclared answer throws a ClientError with its status and no message worth showing.
  function writeFailure(error: unknown) {
    const status = errorStatus(error)
    if (status === 404 || status === 405 || status === 501) return language.t("orchestra.skills.writeUnavailable")
    return (
      (error instanceof ClientError ? undefined : skillErrorMessage(error)) ??
      language.t("orchestra.skills.writeFailed")
    )
  }

  onMount(() => refresh(warmed !== undefined))
  onCleanup(() => abort.abort())

  return (
    <MxPage
      id="orchestra-skills"
      eyebrow={language.t("orchestra.skills.eyebrow", { profile: profile() })}
      title={language.t("orchestra.skills.title")}
      description={language.t("orchestra.skills.description")}
      action={
        <button
          type="button"
          class="mx-btn primary"
          disabled={state.status !== "ready" || !!state.opening || state.refreshing}
          onClick={() => setDialog({ type: "add" })}
        >
          {language.t("orchestra.skills.add")}
        </button>
      }
    >
      <div class="skills-catalog-toolbar">
        <div class="mx-toolbar">
          <input
            ref={searchInput}
            class="mx-search"
            type="search"
            dir="auto"
            aria-label={language.t("orchestra.skills.search")}
            placeholder={language.t("orchestra.skills.search")}
            value={state.query}
            disabled={state.status !== "ready"}
            onInput={(event) => setState("query", event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || event.isComposing || !state.query) return
              event.preventDefault()
              event.stopPropagation()
              setState("query", "")
            }}
          />
          <Show when={state.query || state.source !== "all"}>
            <button type="button" class="mx-btn skills-clear-filters" onClick={clearFilters}>{language.t("orchestra.skills.clearFilters")}</button>
          </Show>
          <MxBadge>
            <bdi>{profile()}</bdi>
          </MxBadge>
          <Show when={state.status === "ready"}>
            <button
              type="button"
              class="mx-btn"
              disabled={state.refreshing || !!state.opening}
              aria-busy={state.refreshing}
              onClick={() => refresh(true)}
            >
              {language.t(state.refreshing ? "orchestra.skills.reloading" : "orchestra.skills.reload")}
            </button>
          </Show>
        </div>
        <Show when={state.refreshFailure}>
          <p class="mx-error" role="alert" dir="auto">
            {withServerReason(language.t("orchestra.skills.refreshError"), state.refreshFailure)}
          </p>
        </Show>
        <Show when={state.status === "ready" && state.skills.length}>
          <div class="skills-catalog-filters">
            <div class="skills-source-filters" role="group" aria-label={language.t("orchestra.skills.sourceFilter")}>
              <For each={["all", "project", "global", "builtin"] as const}>
                {(source) => (
                  <button
                    type="button"
                    class="skills-source-filter"
                    aria-pressed={state.source === source}
                    onClick={() => setState("source", source)}
                  >
                    <span>
                      {language.t(
                        source === "all" ? "orchestra.skills.allSources" : `orchestra.skills.source.${source}`,
                      )}
                    </span>
                    <span class="skills-source-count">{sourceCount(source).toLocaleString(language.intl())}</span>
                  </button>
                )}
              </For>
            </div>
            <span class="skills-results" aria-live="polite" aria-atomic="true">
              {language.t("orchestra.skills.results", {
                shown: filtered().length.toLocaleString(language.intl()),
                total: state.skills.length.toLocaleString(language.intl()),
              })}
            </span>
          </div>
        </Show>
      </div>
      <div class="orchestra-skills-empty" classList={{ "mx-empty": !!message() }}>
        <p role="status" aria-live="polite">
          {message()}
        </p>
        <Show when={state.status === "ready" && state.skills.length && !filtered().length}>
          <button type="button" class="mx-btn" onClick={clearFilters}>
            {language.t("orchestra.skills.clearFilters")}
          </button>
        </Show>
      </div>
      <Show when={state.status === "error" || state.status === "unavailable"}>
        <button type="button" class="mx-btn orchestra-skills-retry" onClick={() => refresh()}>
          {language.t("orchestra.skills.retry")}
        </button>
      </Show>
      <Show when={state.status === "ready" && filtered().length}>
        <ul class="mx-grid orchestra-skills-grid" aria-label={language.t("orchestra.skills.catalog")} aria-busy={state.refreshing}>
          <For each={filtered()}>
            {(skill) => {
              const source = () => skillSource(skill.location, props.directory)
              const access = () => skillAccess(skill.location, props.directory)
              return (
                <li class="mx-card skills-card" data-skill-location={skill.location} aria-busy={state.opening === skill.location}>
                  <div class="mx-card-top">
                    <span class="mx-mark">
                      <svg class="orchestra-skills-ic" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M8 3v11M2 2.5h3c1.5 0 3 .5 3 1.5 0-1 1.5-1.5 3-1.5h3v10h-3c-1.5 0-3 .5-3 1.5 0-1-1.5-1.5-3-1.5H2Z" />
                      </svg>
                    </span>
                    <h3>
                      <bdi title={skill.name}>{skill.name}</bdi>
                    </h3>
                  </div>
                  <p class="skills-card-description" dir="auto" tabIndex={0} title={skill.description ?? undefined}>
                    {skill.description || language.t("orchestra.skills.noDescription")}
                  </p>
                  <div class="mx-meta">
                    <MxBadge>{language.t(`orchestra.skills.source.${source()}`)}</MxBadge>
                  </div>
                  <footer class="mx-card-foot">
                    <button
                      type="button"
                      class="mx-btn"
                      disabled={!!state.opening || state.refreshing}
                      onClick={() => void open(skill)}
                    >
                      {language.t(access() === "edit" ? "orchestra.skills.read" : "orchestra.skills.readOnly")}
                      <svg class="orchestra-skills-ic skills-read-arrow" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M3 8h10m-4-4 4 4-4 4" />
                      </svg>
                    </button>
                    <Show when={state.opening === skill.location}>
                      <span class="skills-opening" role="status">
                        {language.t("orchestra.skills.opening")}
                      </span>
                    </Show>
                  </footer>
                  <Show when={state.readFailure?.location === skill.location ? state.readFailure : undefined}>
                    {(failure) => (
                      <div class="skills-read-error" role="alert">
                        <p>
                          <bdi>
                            {withServerReason(
                              language.t("orchestra.skills.openError", { name: failure().name }),
                              failure().cause,
                            )}
                          </bdi>
                        </p>
                        <button
                          type="button"
                          class="mx-btn"
                          disabled={!!state.opening || state.refreshing}
                          onClick={() => void open(skill)}
                        >
                          {language.t("orchestra.skills.retry")}
                        </button>
                      </div>
                    )}
                  </Show>
                </li>
              )
            }}
          </For>
        </ul>
      </Show>
      <Show when={unlisted()}>
        {(location) => (
          <p class="mx-note orchestra-skills-notice">
            {language.t("orchestra.skills.notListed", { location: location() })}{" "}
            <button
              type="button"
              class="mx-link"
              disabled={state.refreshing || !!state.opening}
              onClick={() => refresh()}
            >
              {language.t("orchestra.skills.reload")}
            </button>
          </p>
        )}
      </Show>
      <Show when={dialog()} keyed>
        {(current) => (
          <SkillDialog
            state={current}
            onClose={() => close(current)}
            onEdit={() => {
              if (dialog() === current && current.type === "read" && current.access === "edit")
                setDialog({ ...current, type: "edit" })
            }}
            onSave={(input) => save(current, input)}
            onRemove={(skill) => remove(current, skill)}
            onAskRemove={(skill) => {
              if (dialog() === current) setDialog({ type: "remove", skill })
            }}
          />
        )}
      </Show>
    </MxPage>
  )
}
