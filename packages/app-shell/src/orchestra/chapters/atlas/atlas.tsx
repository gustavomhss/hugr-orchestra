import { migrateAtlasHref } from "./v2/navigation-transition"
import { createAtlasHostState } from "./v2/host-execution-state"
import { useLocation, useNavigate } from "@solidjs/router"
import { makeEventListener } from "@solid-primitives/event-listener"
import { createEffect, createMemo, createResource, lazy, Match, onCleanup, Show, Switch, untrack } from "solid-js"
import { createStore, unwrap } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { ServerConnection } from "@/context/server"
import { useServerSDK, type ServerSDK } from "@/context/server-sdk"
import type { ChapterPageProps } from "@/orchestra/chapter-route"
import { setCrumbTrail } from "@/orchestra/crumbs"
import { formatServerError, withServerReason } from "@/utils/server-errors"
import "../kit.css"
import "../../relay/relay.css"
import "./atlas.css"
import { AtlasAPIError, createAtlasAPI } from "./atlas-api"
import {
  AtlasContext,
  type AtlasContextValue,
  type AtlasGenesisKnowledgeState,
} from "./atlas-context"
import { createAtlasController, createAtlasWarm } from "./atlas-controller"
import { GENESIS_READ_FRESH_MS, readAtlasGenesis, releaseAtlasGenesisRead } from "./genesis-read"
import { createAtlasModel } from "./atlas-model"
import { AtlasKeys, AtlasPalette, AtlasShortcuts } from "./atlas-palette"
import { atlasExploreQuery, atlasHref, parseAtlasRoute, withQuery } from "./atlas-route"
import { Btn } from "./kit/controls"
import { Icon } from "./kit/chips"
import { num } from "./kit/format"
import { createToaster, Toast } from "./kit/toast"
import { AtlasSheetHost } from "./sheets/host"
import { AtlasReadingLibrary } from "./reading/library"
import { AtlasNavigation } from "./v2/navigation"

// The SDK lifetime changes when a connection's credentials change, even if its key is unchanged.
const recentProjection = new WeakMap<ServerSDK, ReturnType<typeof createAtlasWarm>>()

const AtlasWorkspace = lazy(() => import("./v2/workspace"))
const AtlasOperationRecovery = lazy(async () => {
  const { AtlasOperationRecovery } = await import("./v2/operation-recovery")
  return { default: AtlasOperationRecovery }
})
const AtlasSetupWorkspace = lazy(async () => {
  const { AtlasSetupWorkspace } = await import("./v2/operations-workspace")
  return { default: AtlasSetupWorkspace }
})
const AtlasMemoryWorkspace = lazy(async () => {
  const { AtlasMemoryWorkspace } = await import("./v2/memory-workspace")
  return { default: AtlasMemoryWorkspace }
})

// The Atlas chapter keeps one workspace, with compatibility links adapted at the URL boundary.
export default function AtlasPage(props: ChapterPageProps) {
  const serverSDK = useServerSDK()
  return (
    <Show when={serverSDK()} keyed>
      {(server) => <AtlasProject server={server} directory={props.directory} />}
    </Show>
  )
}

function AtlasProject(props: { server: ServerSDK; directory: string }) {
  const language = useLanguage()
  const location = useLocation()
  const navigate = useNavigate()
  const href = () => location.pathname + location.search
  const requestedRoute = createMemo(() => parseAtlasRoute(location.pathname, location.search))
  const canonicalHref = createMemo(() => migrateAtlasHref(requestedRoute(), href()))
  const route = createMemo(() => {
    const canonical = canonicalHref()
    if (canonical === href()) return requestedRoute()
    const url = new URL(canonical, "https://atlas.invalid")
    return parseAtlasRoute(url.pathname, url.search)
  })
  const knowledgeView = createMemo(() =>
    route().view === "explore" &&
    (route().query.surface === "knowledge" || (!route().query.surface && route().query.corpus === "genesis")),
  )
  const projectionPanel = createMemo(() => !!(route().query.fact || route().query.source || route().query.preparationOpen === "1"))
  const host = createAtlasHostState()
  const local = ServerConnection.builtin(props.server.server)
  const warm = (local ? recentProjection.get(props.server) : undefined) ?? createAtlasWarm()
  if (local) recentProjection.set(props.server, warm)
  const controller = createAtlasController((error) => {
    if (error instanceof AtlasAPIError)
      return {
        message: withServerReason(language.t("orchestra.atlas.frame.unavailable"), error.cause),
        unavailable: error.reason === "unsupported",
      }
    return { message: formatServerError(error, language.t, language.t("error.chain.unknown")) }
  }, { warm })
  const transport = createAtlasAPI(props, props.server.orchestra)
  const genesisRead = { current: undefined as ReturnType<typeof readAtlasGenesis> | undefined }
  onCleanup(() => releaseAtlasGenesisRead(genesisRead.current))
  // Genesis verifies its own corpus. A failed project projection must not prevent that independent read.
  // A project or SDK lifetime change disposes the previous owner's requests.
  const genesisRefresh = { checkedAt: Date.now(), expiry: undefined as number | undefined }
  onCleanup(() => window.clearTimeout(genesisRefresh.expiry))
  const [genesisKnowledge, { refetch: refetchGenesis }] = createResource<AtlasGenesisKnowledgeState>(async (_, info) => {
    window.clearTimeout(genesisRefresh.expiry)
    releaseAtlasGenesisRead(genesisRead.current)
    const read = readAtlasGenesis(props.server, props.directory, { refresh: !!info.refetching })
    genesisRead.current = read
    if (read.value && read.readAt !== undefined) {
      genesisRefresh.checkedAt = read.readAt
      genesisRefresh.expiry = window.setTimeout(() => refreshGenesis(), read.readAt + GENESIS_READ_FRESH_MS - Date.now())
      return read.value
    }
    try {
      const value = await read.result
      if (read.readAt !== undefined) genesisRefresh.checkedAt = read.readAt
      return value
    } catch (error) {
      if (read.abort.signal.aborted) return { kind: "not-configured" } as const
      if (error instanceof AtlasAPIError && error.reason === "unsupported") {
        return { kind: "unsupported" } as const
      }
      console.error("Genesis knowledge could not be verified", error)
      return {
        kind: "unavailable",
        message: formatServerError(
          error,
          language.t,
          language.t("orchestra.atlas.genesis.knowledge.unavailable"),
        ),
      } as const
    }
  })
  const workspaceDemand = createMemo(() => !knowledgeView() || projectionPanel())
  const projectionDemand = createMemo(() =>
    workspaceDemand() || (!genesisKnowledge.loading && genesisKnowledge()?.kind === "not-configured"),
  )
  const projection = { selected: false, workspaceOpened: false }
  const selectProjection = () => {
    if (projection.selected) return
    projection.selected = true
    void controller.select({
      server: ServerConnection.key(props.server.server),
      directory: props.directory,
      transport,
    })
  }
  createEffect(() => {
    if (!projectionDemand()) return
    untrack(selectProjection)
    if (!workspaceDemand()) return
    // This background preload is best-effort; rendering the lazy workspace still exposes its load error.
    void AtlasWorkspace.preload().catch(() => undefined)
  })
  onCleanup(() => controller.dispose())
  onCleanup(() => setCrumbTrail([]))
  // D6: refetch on window focus, at most once a minute.
  const refreshGenesis = () => {
    void refetchGenesis()
  }
  makeEventListener(window, "focus", () => {
    if (projection.selected && projectionDemand() && !controller.state.loading) void controller.revalidate()
    if (Date.now() - genesisRefresh.checkedAt < GENESIS_READ_FRESH_MS) return
    genesisRefresh.checkedAt = Date.now()
    refreshGenesis()
  })
  const model = createMemo(() => {
    const snapshot = controller.state.snapshot ?? controller.preview()
    return snapshot ? createAtlasModel(unwrap(snapshot)) : undefined
  })
  const visibleModel = createMemo(() => {
    const current = model()
    if (!controller.preview()) return current
    const view = route().view
    if (view === "overview") return current
    if (view === "explore" && !route().query.fact && (!route().query.surface || route().query.surface === "map")) return current
  })
  const withoutCatalog = createMemo(() => {
    const current = visibleModel()
    if (!current) return
    if (!current.R.catalog || current.R.catalog.manifestId !== current.R.readManifest?.manifestId) return current
  })
  const libraryView = () => knowledgeView()
  // Keep the standalone reading mounted if an optional projection arrives after opening it.
  const directLibrary = () =>
    libraryView() &&
    ((!projection.workspaceOpened && !projectionPanel()) || !visibleModel() || withoutCatalog())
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
    const current = route()
    const place =
      current.view === "explore" || current.view === "unit"
        ? (current.query.scope ?? (current.view === "unit" ? current.param : "."))
        : current.view === "ownership"
          ? (current.query.own ?? current.query.scope ?? ".")
          : current.param
    return `${current.view}\0${current.query.surface ?? ""}\0${place}`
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
    const canonical = canonicalHref()
    if (canonical === href()) return
    rememberPosition()
    navigate(canonical + location.hash, { replace: true })
  })
  const value: AtlasContextValue = {
    route,
    model,
    controller,
    genesisKnowledge,
    refresh: () => {
      if (projectionDemand()) void controller.refresh()
      genesisRefresh.checkedAt = Date.now()
      refreshGenesis()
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
    palette: (prefix) => {
      selectProjection()
      setFrame("palette", prefix ?? "")
    },
    shortcuts: () => setFrame("shortcuts", true),
  }
  // The store banner: a store in git serves only machine-proven facts and refuses writes (mock app.js:60).
  const banner = () => {
    const current = model()
    return !libraryView() && !!current && current.provenance() !== "trusted" && !frame.bannerHidden
  }

  return (
    <AtlasContext.Provider value={value}>
      <div
        class="atlas-scope wf-scope atlas-workbench atw-frame"
        data-component="orchestra-atlas"
        data-atlas-experience="2"
      >
        <AtlasNavigation route={route()} model={model()} onNavigate={go} onToolsOpen={selectProjection} />
        <main
          ref={(element) => (elements.main = element)}
          onScroll={rememberPosition}
          class="atlas-main atw-main"
          classList={{ flush: frame.flush }}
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
          <Show when={!libraryView() && controller.state.error}>
            {(error) => (
              <div class="mx-error" role="alert">
                <p>{language.t("orchestra.atlas.v2.read.error")}</p>
                <details>
                  <summary>{language.t("orchestra.atlas.frame.errorDetail")}</summary>
                  <p>{error()}</p>
                </details>
              </div>
            )}
          </Show>
          <Show when={!libraryView() && (controller.state.empty || controller.state.unavailable || withoutCatalog() || (!model() && controller.state.error))}>
            <div class="at-banner">
              <Btn
                label={language.t("orchestra.atlas.reading.nav")}
                onClick={() => go(atlasHref("explore", "", { experience: "2", ...atlasExploreQuery("knowledge") }))}
              />
            </div>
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
            <Match
              when={
                route().query.hostOperation &&
                route().query.preparationOpen === "1" &&
                (!model() || !model()?.R.catalog)
              }
            >
              <AtlasOperationRecovery operationId={route().query.hostOperation} host={host} />
            </Match>
            <Match when={directLibrary()}>
              <AtlasReadingLibrary />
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
            <Match when={route().view === "memory" && withoutCatalog()}>
              {(current) => <AtlasMemoryWorkspace model={current()} route={route()} />}
            </Match>
            <Match when={controller.state.empty}>
              <AtlasSetupWorkspace />
            </Match>
            <Match when={visibleModel()}>
              {(current) => {
                projection.workspaceOpened = true
                return (
                  <div class="atw-workspace-host">
                    <AtlasWorkspace route={route()} model={current()} host={host} />
                  </div>
                )
              }}
            </Match>
            <Match when={controller.state.error && !controller.state.loading}>
              <div class="at-page narrow">
                <Btn label={language.t("orchestra.atlas.frame.retry")} onClick={() => void controller.refresh()} />
              </div>
            </Match>
          </Switch>
        </main>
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
