import { migrateAtlasHref } from "./v2/navigation-transition"
import { AtlasOperationRecovery } from "./v2/operation-recovery"
import { createAtlasHostState } from "./v2/host-execution-state"
import { AtlasSetupWorkspace } from "./v2/operations-workspace"
import { useLocation, useNavigate } from "@solidjs/router"
import { makeEventListener } from "@solid-primitives/event-listener"
import { createEffect, createMemo, createResource, lazy, Match, onCleanup, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { Dynamic } from "solid-js/web"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import { ServerConnection } from "@/context/server"
import { useServerSDK } from "@/context/server-sdk"
import type { ChapterPageProps } from "@/orchestra/chapter-route"
import { setCrumbTrail } from "@/orchestra/crumbs"
import { formatServerError, withServerReason } from "@/utils/server-errors"
import "../kit.css"
import "../../relay/relay.css"
import "./atlas.css"
import { AtlasAPIError, createAtlasAPI } from "./atlas-api"
import { AtlasContext, type AtlasContextValue } from "./atlas-context"
import { createAtlasController } from "./atlas-controller"
import { createAtlasModel } from "./atlas-model"
import { AtlasRail } from "./atlas-rail"
import { AtlasKeys, AtlasPalette, AtlasShortcuts } from "./atlas-palette"
import { atlasHref, parseAtlasRoute, withQuery } from "./atlas-route"
import { Btn } from "./kit/controls"
import { Icon } from "./kit/chips"
import { num } from "./kit/format"
import { createToaster, Toast } from "./kit/toast"
import { AtlasSheetHost } from "./sheets/host"
import { AtlasSetup } from "./views/setup"
import { GenesisKnowledgeOnly } from "./views/genesis-knowledge"
import { atlasInspector, atlasViews } from "./views"
import { AtlasNavigation } from "./v2/navigation"

const AtlasWorkspace = lazy(() => import("./v2/workspace"))

// The Atlas chapter (D7): the sub-navigation rail, the main view chosen by the URL, the fact inspector, the toast.
export default function AtlasPage(props: ChapterPageProps) {
  const language = useLanguage()
  const sdk = useSDK()
  const serverSDK = useServerSDK()
  const location = useLocation()
  const navigate = useNavigate()
  const route = createMemo(() => parseAtlasRoute(location.pathname, location.search))
  const v2 = () => route().query.experience !== "1"
  const workspace = () => v2()
  const host = createAtlasHostState()
  const controller = createAtlasController((error) => {
    if (error instanceof AtlasAPIError)
      return {
        message: withServerReason(language.t("orchestra.atlas.frame.unavailable"), error.cause),
        unavailable: error.reason === "unsupported",
      }
    return { message: formatServerError(error, language.t, language.t("error.chain.unknown")) }
  })
  const transport = createAtlasAPI(sdk(), serverSDK().orchestra)
  void controller.select({
    server: ServerConnection.key(props.server),
    directory: props.directory,
    transport,
  })
  const genesisRead = { current: undefined as AbortController | undefined }
  onCleanup(() => genesisRead.current?.abort())
  const canReadGenesis = () => !!controller.state.snapshot || controller.state.empty
  const [genesisKnowledge, { refetch: refetchGenesis }] = createResource(canReadGenesis, async () => {
    genesisRead.current?.abort()
    const request = new AbortController()
    genesisRead.current = request
    try {
      return await transport.genesisKnowledge(request.signal)
    } catch (error) {
      if (request.signal.aborted || (error instanceof AtlasAPIError && error.reason === "unsupported"))
        return { kind: "not-configured" } as const
      console.error("Genesis knowledge could not be verified", error)
      return { kind: "unavailable" } as const
    }
  })
  onCleanup(() => controller.dispose())
  onCleanup(() => setCrumbTrail([]))
  // D6: refetch on window focus, at most once a minute.
  const refreshGenesis = () => {
    if (canReadGenesis()) void refetchGenesis()
  }
  const genesisRefresh = { checkedAt: Date.now() }
  makeEventListener(window, "focus", () => {
    void controller.revalidate()
    if (Date.now() - genesisRefresh.checkedAt < 60_000) return
    genesisRefresh.checkedAt = Date.now()
    refreshGenesis()
  })
  const model = createMemo(() => (controller.state.snapshot ? createAtlasModel(controller.state.snapshot) : undefined))
  const toaster = createToaster()
  const [frame, setFrame] = createStore({
    flush: false,
    palette: undefined as string | undefined,
    shortcuts: false,
    bannerHidden: readBannerHidden(),
  })
  const elements: { main?: HTMLElement } = {}
  const positions = new Map<string, number>()
  const scrolling = { key: undefined as string | undefined, restoring: false, sequence: 0 }
  const rememberPosition = () => {
    if (!scrolling.key || scrolling.restoring || !elements.main) return
    positions.set(scrolling.key, elements.main.scrollTop)
    if (positions.size > 32) positions.delete(positions.keys().next().value!)
  }
  const scrollKey = createMemo(() => {
    if (!v2()) return
    const current = route()
    const place =
      current.view === "explore" || current.view === "unit"
        ? (current.query.scope ?? (current.view === "unit" ? current.param : "."))
        : current.view === "ownership"
          ? (current.query.own ?? current.query.scope ?? ".")
          : current.param
    return `${controller.state.key ?? ""}\0${current.view}\0${current.query.surface ?? ""}\0${place}`
  })
  createEffect(() => {
    const key = scrollKey()
    if (key === scrolling.key) return
    scrolling.key = key
    scrolling.restoring = true
    const sequence = ++scrolling.sequence
    queueMicrotask(() => {
      if (sequence !== scrolling.sequence) return
      if (key) elements.main?.scrollTo({ top: positions.get(key) ?? 0, behavior: "instant" })
      scrolling.restoring = false
    })
  })
  onCleanup(() => scrolling.sequence++)
  const go = (href: string, replace?: boolean) => {
    rememberPosition()
    navigate(migrateAtlasHref(route(), href), { replace })
  }
  createEffect(() => {
    const current = route()
    if (current.query.experience !== "1" && current.view === "overview" && current.query.show === "health")
      go(atlasHref(current.view, current.param, current.query), true)
  })
  const value: AtlasContextValue = {
    route,
    model,
    controller,
    genesisKnowledge,
    refresh: () => {
      genesisRefresh.checkedAt = Date.now()
      refreshGenesis()
      void controller.refresh()
    },
    go,
    setQuery: (patch, replace) => go(withQuery(route(), patch), replace),
    open: (key) =>
      go(route().view === "fact" ? atlasHref("fact", key) : withQuery(route(), { fact: key, why: undefined })),
    close: () => {
      const key = route().query.fact
      go(withQuery(route(), { fact: undefined, why: undefined }))
      setTimeout(
        () =>
          elements.main
            ?.querySelector<HTMLElement>(`[data-value="${CSS.escape(key ?? "")}"][data-action="open"]`)
            ?.focus({ preventScroll: true }),
        0,
      )
    },
    toast: (text, icon) => toaster.show(text, icon),
    crumbs: (items) => setCrumbTrail(items),
    setFlush: (on) => setFrame("flush", on),
    palette: (prefix) => setFrame("palette", prefix ?? ""),
    shortcuts: () => setFrame("shortcuts", true),
  }
  const view = () => atlasViews[route().view]
  const inspected = () => {
    const key = route().query.fact
    const current = model()
    if (workspace() || !key || !current || !current.byKey[key] || route().view === "fact" || !atlasInspector) return
    return { key, model: current }
  }
  // The store banner: a store in git serves only machine-proven facts and refuses writes (mock app.js:60).
  const banner = () => {
    const current = model()
    return !!current && current.provenance() !== "trusted" && !frame.bannerHidden
  }

  return (
    <AtlasContext.Provider value={value}>
      <div
        class="atlas-scope wf-scope atlas-workbench"
        classList={{ "atw-frame": v2() }}
        data-component="orchestra-atlas"
        data-atlas-experience={v2() ? "2" : "1"}
      >
        <Show when={v2()} fallback={<AtlasRail />}>
          <AtlasNavigation route={route()} model={model()} onNavigate={go} />
        </Show>
        <main
          ref={(element) => (elements.main = element)}
          onScroll={rememberPosition}
          class="atlas-main"
          classList={{ flush: frame.flush, "atw-main": v2() }}
          tabindex="-1"
        >
          <Show when={banner()}>
            <div class="at-banner warm">
              <Icon name="lock" />
              <span>
                {language.t("orchestra.atlas.frame.banner.store", { total: num(model()?.facts.length ?? 0) })}
              </span>
              <a
                class="mx-link"
                href={atlasHref("overview", "", { show: "health" })}
                onClick={(event) => {
                  event.preventDefault()
                  go(atlasHref("overview", "", { show: "health" }))
                }}
              >
                {language.t("orchestra.atlas.frame.banner.why")}
              </a>
              <Btn
                icon="close"
                ariaLabel={language.t("orchestra.atlas.frame.banner.dismiss")}
                onClick={() => {
                  writeBannerHidden()
                  setFrame("bannerHidden", true)
                }}
              />
            </div>
          </Show>
          <Show when={controller.state.error}>
            {(error) => (
              <p class="mx-error" role="alert">
                {error()}
              </p>
            )}
          </Show>
          <Switch
            fallback={
              <div class="at-page narrow">
                <p class="mx-empty" role="status">
                  {language.t("orchestra.atlas.frame.loading")}
                </p>
              </div>
            }
          >
            <Match when={v2() && route().query.hostOperation && (!model() || !model()?.R.catalog)}>
              <AtlasOperationRecovery operationId={route().query.hostOperation} host={host} />
            </Match>
            <Match when={controller.state.unavailable}>
              <div class="at-page narrow">
                <div class="mx-empty at-held">
                  <span class="mx-mark">
                    <Icon name="atlas" />
                  </span>
                  <strong>{language.t("orchestra.atlas.frame.unavailable")}</strong>
                </div>
              </div>
            </Match>
            <Match
              when={
                controller.state.empty &&
                (route().view === "overview" || route().view === "explore") &&
                (genesisKnowledge.loading ||
                  genesisKnowledge()?.kind === "unavailable" ||
                  genesisKnowledge()?.kind === "knowledge")
              }
            >
              <GenesisKnowledgeOnly />
            </Match>
            <Match when={controller.state.empty}>
              <Show
                when={v2()}
                fallback={
                  <div class="at-page narrow">
                    <div class="mx-empty at-held">
                      <span class="mx-mark">
                        <Icon name="atlas" />
                      </span>
                      <strong>{language.t("orchestra.atlas.frame.empty.title")}</strong>
                      <p>{language.t("orchestra.atlas.frame.empty.body")}</p>
                      <AtlasSetup />
                    </div>
                  </div>
                }
              >
                <AtlasSetupWorkspace />
              </Show>
            </Match>
            <Match when={model()}>
              {(current) => (
                <>
                  <Show when={v2()}>
                    <div class="atw-workspace-host" hidden={!workspace()}>
                      <AtlasWorkspace route={route()} model={current()} active={workspace()} host={host} />
                    </div>
                  </Show>
                  <Show when={!workspace()}>
                    <Show
                      when={view()}
                      fallback={
                        <div class="at-page narrow">
                          <p class="mx-empty">{language.t("orchestra.atlas.frame.pending")}</p>
                        </div>
                      }
                    >
                      {(component) => <Dynamic component={component()} route={route()} model={current()} />}
                    </Show>
                  </Show>
                </>
              )}
            </Match>
            <Match when={controller.state.error && !controller.state.loading}>
              <div class="at-page narrow">
                <Btn label={language.t("orchestra.atlas.frame.retry")} onClick={() => void controller.refresh()} />
              </div>
            </Match>
          </Switch>
        </main>
        <Show when={inspected()}>
          {(entry) => (
            <aside class="at-inspector" aria-label={language.t("orchestra.atlas.frame.inspector")}>
              <Dynamic component={atlasInspector} route={route()} model={entry().model} factKey={entry().key} />
            </aside>
          )}
        </Show>
        <Toast toaster={toaster} />
        <AtlasSheetHost />
        <AtlasKeys
          main={() => elements.main}
          blocked={() =>
            frame.palette !== undefined ||
            frame.shortcuts ||
            !!elements.main?.parentElement?.querySelector("dialog[open]")
          }
        />
        <Show when={frame.palette !== undefined}>
          <AtlasPalette prefix={frame.palette ?? ""} onClose={() => setFrame("palette", undefined)} />
        </Show>
        <Show when={frame.shortcuts}>
          <AtlasShortcuts onClose={() => setFrame("shortcuts", false)} />
        </Show>{" "}
      </div>
    </AtlasContext.Provider>
  )
}

// The banner stays dismissed for this browser session (the mock's sessionStorage "atlas-banner").
function readBannerHidden() {
  try {
    return sessionStorage.getItem("atlas-banner") === "0"
  } catch {
    return false
  }
}

function writeBannerHidden() {
  try {
    sessionStorage.setItem("atlas-banner", "0")
  } catch {
    return
  }
}
