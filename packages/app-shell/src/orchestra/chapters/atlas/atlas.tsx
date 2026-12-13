import { migrateAtlasHref } from "./v2/navigation-transition"
import { AtlasOperationRecovery } from "./v2/operation-recovery"
import { createAtlasHostState } from "./v2/host-execution-state"
import { AtlasSetupWorkspace } from "./v2/operations-workspace"
import { useLocation, useNavigate } from "@solidjs/router"
import { makeEventListener } from "@solid-primitives/event-listener"
import { createEffect, createMemo, createResource, lazy, Match, onCleanup, Show, Switch } from "solid-js"
import { createStore, unwrap } from "solid-js/store"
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
import {
  AtlasContext,
  type AtlasContextValue,
  type AtlasGenesisKnowledgeState,
} from "./atlas-context"
import { createAtlasController, createAtlasWarm, FOCUS_REFRESH_MS } from "./atlas-controller"
import { createAtlasModel } from "./atlas-model"
import { AtlasKeys, AtlasPalette, AtlasShortcuts } from "./atlas-palette"
import { atlasHref, parseAtlasRoute, withQuery } from "./atlas-route"
import { Btn } from "./kit/controls"
import { Icon } from "./kit/chips"
import { num } from "./kit/format"
import { createToaster, Toast } from "./kit/toast"
import { AtlasSheetHost } from "./sheets/host"
import { AtlasReadingLibrary } from "./reading/library"
import { AtlasNavigation } from "./v2/navigation"

// A renderer may reconnect to the same URL under a different identity. Bind reuse to the
// local sidecar object, and retain only its most recent successful project read.
const recentLibrary = new WeakMap<ServerConnection.Any, { directory: string; value: AtlasGenesisKnowledgeState; readAt: number }>()

const AtlasWorkspace = lazy(() => import("./v2/workspace"))
const AtlasMemoryWorkspace = lazy(async () => {
  const { AtlasMemoryWorkspace } = await import("./v2/memory-workspace")
  return { default: AtlasMemoryWorkspace }
})

// The Atlas chapter keeps one workspace, with compatibility links adapted at the URL boundary.
export default function AtlasPage(props: ChapterPageProps) {
  const language = useLanguage()
  const sdk = useSDK()
  const serverSDK = useServerSDK()
  const location = useLocation()
  const navigate = useNavigate()
  const route = createMemo(() => parseAtlasRoute(location.pathname, location.search))
  const knowledgeView = () =>
    route().view === "explore" &&
    (route().query.surface === "knowledge" || (!route().query.surface && route().query.corpus === "genesis"))
  const host = createAtlasHostState()
  const local = props.server.type === "sidecar" && props.server.variant === "base"
  const controller = createAtlasController((error) => {
    if (error instanceof AtlasAPIError)
      return {
        message: withServerReason(language.t("orchestra.atlas.frame.unavailable"), error.cause),
        unavailable: error.reason === "unsupported",
      }
    return { message: formatServerError(error, language.t, language.t("error.chain.unknown")) }
  }, local ? {} : { warm: createAtlasWarm() })
  const transport = createAtlasAPI(sdk(), serverSDK().orchestra)
  void controller.select({
    server: ServerConnection.key(props.server),
    directory: props.directory,
    transport,
  })
  // Load the workspace code alongside the snapshot and review reads.
  void AtlasWorkspace.preload().catch(() => {
    // This background preload is best-effort; rendering the lazy workspace still exposes its load error.
  })
  const genesisRead = { current: undefined as AbortController | undefined }
  onCleanup(() => genesisRead.current?.abort())
  // Genesis verifies its own corpus. A failed project projection must not prevent that independent read.
  // ChapterRoute remounts this page when server/directory changes; cleanup aborts the preceding owner's read.
  const genesisRefresh = { checkedAt: Date.now(), expiry: undefined as number | undefined }
  onCleanup(() => window.clearTimeout(genesisRefresh.expiry))
  const [genesisKnowledge, { refetch: refetchGenesis }] = createResource<AtlasGenesisKnowledgeState>(async (_, info) => {
    const held = local ? recentLibrary.get(props.server) : undefined
    if (!info.refetching && held && held.directory === props.directory && Date.now() >= held.readAt && Date.now() - held.readAt < FOCUS_REFRESH_MS) {
      genesisRefresh.checkedAt = held.readAt
      genesisRefresh.expiry = window.setTimeout(() => refreshGenesis(), held.readAt + FOCUS_REFRESH_MS - Date.now())
      return held.value
    }
    window.clearTimeout(genesisRefresh.expiry)
    recentLibrary.delete(props.server)
    genesisRead.current?.abort()
    const request = new AbortController()
    genesisRead.current = request
    try {
      const value = await transport.genesisKnowledge(request.signal)
      if (local && !request.signal.aborted && value.kind === "knowledge") {
        genesisRefresh.checkedAt = Date.now()
        recentLibrary.set(props.server, { directory: props.directory, value, readAt: genesisRefresh.checkedAt })
      }
      return value
    } catch (error) {
      if (request.signal.aborted) return { kind: "not-configured" } as const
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
  onCleanup(() => controller.dispose())
  onCleanup(() => setCrumbTrail([]))
  // D6: refetch on window focus, at most once a minute.
  const refreshGenesis = () => {
    void refetchGenesis()
  }
  makeEventListener(window, "focus", () => {
    void controller.revalidate()
    if (Date.now() - genesisRefresh.checkedAt < FOCUS_REFRESH_MS) return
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
  const libraryView = () =>
    knowledgeView() ||
    (controller.state.empty && route().view === "overview" && !genesisKnowledge.loading && genesisKnowledge()?.kind === "knowledge")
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
    const href = location.pathname + location.search
    const canonical = migrateAtlasHref(route(), href)
    if (canonical === href) return
    rememberPosition()
    navigate(canonical + location.hash, { replace: true })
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
        <AtlasNavigation route={route()} model={model()} onNavigate={go} />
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
            <Match
              when={
                route().query.hostOperation &&
                route().query.preparationOpen === "1" &&
                (!model() || !model()?.R.catalog)
              }
            >
              <AtlasOperationRecovery operationId={route().query.hostOperation} host={host} />
            </Match>
            <Match when={libraryView() && (!visibleModel() || withoutCatalog())}>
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
              {(current) => (
                <div class="atw-workspace-host">
                  <AtlasWorkspace route={route()} model={current()} host={host} />
                </div>
              )}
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
