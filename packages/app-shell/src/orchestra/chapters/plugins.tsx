import { useDialog } from "@orchestra/ui/context/dialog"
import { getFilename } from "@orchestra/core/util/path"
import { createEffect, createMemo, createSignal, For, Match, onCleanup, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { useGlobal } from "@/context/global"
import { useLanguage } from "@/context/language"
import { usePlatform } from "@/context/platform"
import { useServerSDK } from "@/context/server-sdk"
import { useServerSync } from "@/context/server-sync"
import type { ChapterPageProps } from "@/orchestra/chapter-route"
import {
  behaviorInstructions,
  behaviorProfileDirectory,
  filterBehaviors,
  removeBehavior,
  saveBehavior,
  seedText,
  sendsInstructions,
  toggleBehavior,
  type BehaviorCardLabels,
  type LlmBehavior,
} from "@/utils/llm-behaviors"
import { llmBehaviors } from "@/utils/llm-behaviors-store"
import { pathKey } from "@/utils/path-key"
import { errorStatus } from "./agents-roster"
import { MxBadge, MxPage, MxToggle } from "./kit"
import { BehaviorDialog, PluginIcon, RemoveDialog } from "./plugins-dialog"
import "./plugins.css"

// A profile store outlives its page. Keep writes ordered when the person leaves and reopens that page.
const syncs = new WeakMap<ReturnType<typeof llmBehaviors>, { latest: number; queue: Promise<void> }>()

export default function PluginsPage(props: ChapterPageProps) {
  const language = useLanguage()
  const global = useGlobal()
  const serverSDK = useServerSDK()
  const serverSync = useServerSync()
  const platform = usePlatform()
  const dialog = useDialog()
  // Same profile resolution as the composer, so a sandbox selection still edits its repository's behaviors.
  const directory = createMemo(() => behaviorProfileDirectory(serverSync().data.project, props.directory))
  const store = createMemo(() => llmBehaviors(platform, serverSDK().scope, directory()))
  const [state, setState] = createStore({ query: "", saveFailed: false })
  const blocked = () => store().loading() || store().failed() || store().pending()
  // The server keeps the profile's active set and applies it to every turn of the profile's sessions; until it accepts the set this page shows, enabled behaviors are saved, not active.
  const [server, setServer] = createSignal<"pending" | "supported" | "unsupported" | "failed">()
  const applied = () => server() === "supported"
  const note = () => {
    if (server() === "pending") return "orchestra.plugins.syncPending"
    if (server() === "supported") return "orchestra.plugins.appliedServer"
    if (server() === "unsupported") return "orchestra.plugins.notApplied"
    if (server() === "failed") return "orchestra.plugins.syncFailed"
  }
  // Push the set this page shows when it opens and after every change, one request at a time so the server ends on
  // the latest set. Only the latest request's answer sets the status.
  const lifetime = { active: true }
  onCleanup(() => (lifetime.active = false))
  // Retry bumps this so the effect pushes the same set again.
  const [attempt, setAttempt] = createSignal(0)
  createEffect(() => {
    attempt()
    const profileStore = store()
    if (profileStore.loading() || profileStore.failed()) return
    const client = serverSDK()
    const scope = client.scope
    const push = syncs.get(profileStore) ?? { latest: 0, queue: Promise.resolve() }
    syncs.set(profileStore, push)
    const input = {
      location: { directory: directory() },
      behaviors: behaviorInstructions(profileStore.behaviors()),
    }
    const id = ++push.latest
    setServer("pending")
    push.queue = push.queue.then(async () => {
      const status = await client
        .orchestra.behaviors.set(input)
        .then(
          () => 200,
          (error: unknown) => errorStatus(error),
        )
      if (!lifetime.active || id !== push.latest || serverSDK().scope !== scope) return
      if (status === 200) return void setServer("supported")
      setServer(status === 404 || status === 405 || status === 501 ? "unsupported" : "failed")
    })
  })
  const labels: BehaviorCardLabels = {
    get kind() {
      return language.t("orchestra.plugins.kind")
    },
    get custom() {
      return language.t("orchestra.plugins.custom")
    },
    get configure() {
      return language.t("orchestra.plugins.configure")
    },
    name: (behavior) => seedText(behavior, "name", language.t("orchestra.plugins.caveman.name")),
    description: (behavior) => seedText(behavior, "description", language.t("orchestra.plugins.caveman.description")),
    intensity: (level) => language.t(`orchestra.plugins.intensity.${level}`),
    status: (behavior) =>
      language.t(
        !behavior.enabled
          ? "orchestra.plugins.disabled"
          : !sendsInstructions(behavior)
            ? "orchestra.plugins.noInstructions"
            : applied()
              ? "orchestra.plugins.active"
              : "orchestra.plugins.enabled",
      ),
  }
  const visible = createMemo(() => filterBehaviors(store().behaviors(), state.query, labels))
  const profile = createMemo(() => {
    const project = global
      .ensureServerCtx(props.server)
      .projects.list()
      .find((item) => pathKey(item.worktree) === pathKey(props.directory))
    return project?.name || getFilename(props.directory) || props.directory
  })

  function edit(behavior?: LlmBehavior) {
    if (blocked()) return
    const profileStore = store()
    void dialog.showOwned(() => (
      <BehaviorDialog
        behavior={behavior}
        applied={applied()}
        onSave={(next) => profileStore.update(saveBehavior(profileStore.behaviors(), next))}
        onRemove={(id) => confirmRemove(id)}
      />
    ))
  }

  function confirmRemove(id: string) {
    if (blocked()) return
    const profileStore = store()
    void dialog.showOwned(() => (
      <RemoveDialog
        profile={profile()}
        onConfirm={() => profileStore.update(removeBehavior(profileStore.behaviors(), id))}
      />
    ))
  }

  return (
    <MxPage
      id="orchestra-plugins"
      eyebrow={language.t("orchestra.plugins.eyebrow", { profile: profile() })}
      title={language.t("orchestra.plugins.title")}
      description={language.t("orchestra.plugins.description")}
      action={
        <button type="button" class="mx-btn primary" disabled={blocked()} onClick={() => edit()}>
          {language.t("orchestra.plugins.add")}
        </button>
      }
    >
      <div class="mx-toolbar">
        <input
          class="mx-search"
          placeholder={language.t("orchestra.plugins.search")}
          aria-label={language.t("orchestra.plugins.searchLabel")}
          value={state.query}
          onInput={(event) => setState("query", event.currentTarget.value)}
        />
        <MxBadge>
          <bdi>{profile()}</bdi>
        </MxBadge>
      </div>
      <Show when={state.saveFailed}>
        <p class="mx-error" role="alert">{language.t("orchestra.plugins.writeFailed")}</p>
      </Show>
      <Switch>
        <Match when={store().loading()}>
          <div class="mx-empty" role="status">
            {language.t("orchestra.plugins.loading")}
          </div>
        </Match>
        <Match when={store().failed()}>
          <div class="mx-error" role="alert">
            <p>{language.t("orchestra.plugins.readFailed")}</p>
            <button type="button" class="mx-btn" onClick={() => store().retry()}>
              {language.t("orchestra.plugins.syncRetry")}
            </button>
          </div>
        </Match>
        <Match when={!store().behaviors().length}>
          <div class="mx-empty">
            <strong>{language.t("orchestra.plugins.empty")}</strong>
            {language.t("orchestra.plugins.emptyHint")}
          </div>
        </Match>
        <Match when={!visible().length}>
          <div class="mx-empty" role="status">
            {language.t("prompt.popover.emptyResults")}
          </div>
        </Match>
        <Match when={true}>
          <div class="mx-grid">
            <For each={visible()}>
              {(behavior) => (
                <article class="mx-card" data-mx-card data-behavior={behavior.id}>
                  <div class="mx-card-top">
                    <span class="mx-mark">
                      <PluginIcon />
                    </span>
                    <h3>
                      <bdi>{labels.name(behavior)}</bdi>
                    </h3>
                  </div>
                  <p>{labels.description(behavior)}</p>
                  <div class="mx-meta">
                    <MxBadge>{labels.kind}</MxBadge>
                    <MxBadge>{behavior.intensity ? labels.intensity(behavior.intensity) : labels.custom}</MxBadge>
                    <MxBadge tone={behavior.enabled && sendsInstructions(behavior) && applied() ? "good" : undefined}>
                      {labels.status(behavior)}
                    </MxBadge>
                  </div>
                  <footer class="mx-card-foot">
                    <button type="button" class="mx-btn" disabled={blocked()} onClick={() => edit(behavior)}>
                      {labels.configure}
                    </button>
                    <MxToggle
                      checked={behavior.enabled}
                      disabled={blocked()}
                      label={language.t("orchestra.plugins.enable", { name: labels.name(behavior) })}
                      onChange={async (enabled) => {
                        if (blocked()) return
                        setState("saveFailed", false)
                        try {
                          await store().update(toggleBehavior(store().behaviors(), behavior.id, enabled))
                        } catch (error) {
                          console.error("failed to save plugin catalog", error)
                          setState("saveFailed", true)
                        }
                      }}
                    />
                  </footer>
                </article>
              )}
            </For>
          </div>
        </Match>
      </Switch>
      <Show when={note()}>
        {(key) => (
          <p class="mx-note" data-slot="plugins-application" role={server() === "pending" ? "status" : undefined}>
            {language.t(key())}
            <Show when={server() === "failed"}>
              <button type="button" class="mx-btn" data-slot="plugins-sync-retry" onClick={() => setAttempt((count) => count + 1)}>
                {language.t("orchestra.plugins.syncRetry")}
              </button>
            </Show>
          </p>
        )}
      </Show>
    </MxPage>
  )
}
