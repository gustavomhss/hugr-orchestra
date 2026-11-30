import { Navigate, useParams } from "@solidjs/router"
import {
  createMemo,
  createSignal,
  ErrorBoundary,
  lazy,
  onCleanup,
  onMount,
  Show,
  Suspense,
  type Component,
  type ParentProps,
} from "solid-js"
import { Dynamic } from "solid-js/web"
import { useGlobal } from "@/context/global"
import { useLanguage } from "@/context/language"
import { useLayout } from "@/context/layout"
import { SDKProvider } from "@/context/sdk"
import { ServerConnection, useServer } from "@/context/server"
import { ServerSDKProvider } from "@/context/server-sdk"
import { ServerSyncProvider } from "@/context/server-sync"
import { ModelsProvider } from "@/context/models"
import { showWip } from "@/orchestra/navigation"
import { pathKey } from "@/utils/path-key"

export type ChapterPageProps = { server: ServerConnection.Any; directory: string }

// Lazy pages carry `preload`, so the sidebar can fetch a chapter's chunk before it is opened.
type ChapterPage = Component<ChapterPageProps> & { preload?: () => Promise<unknown> }

export function chapterPage(load: () => Promise<{ default: Component<ChapterPageProps> }>): ChapterPage {
  const initial = lazy(load)
  const Page: Component<ChapterPageProps> = (props) => {
    const language = useLanguage()
    const [page, setPage] = createSignal(initial)
    const [retried, setRetried] = createSignal(false)
    return (
      <ErrorBoundary
        fallback={(_error, reset) => (
          <div class="mx-empty" data-slot="orchestra-chapter-error">
            <p role="alert">{language.t("orchestra.chapter.failed")}</p>
            <button
              type="button"
              class="mx-btn primary"
              onClick={() => {
                setPage(() => lazy(load))
                setRetried(true)
                reset()
              }}
            >
              {language.t("orchestra.chapter.retry")}
            </button>
            <Show when={retried()}>
              <button type="button" class="mx-btn" onClick={() => window.location.reload()}>
                {language.t("orchestra.chapter.reload")}
              </button>
            </Show>
          </div>
        )}
      >
        <Dynamic component={page()} {...props} />
      </ErrorBoundary>
    )
  }
  return Object.assign(Page, { preload: initial.preload })
}

export function ChapterLoading(props: { chapter: string }) {
  const language = useLanguage()
  const [visible, setVisible] = createSignal(false)
  onMount(() => {
    const timer = setTimeout(() => setVisible(true), 400)
    onCleanup(() => clearTimeout(timer))
  })
  return (
    <div class="flex-1" data-slot="orchestra-chapter-loading" data-chapter={props.chapter}>
      <p role="status" class="mx-empty">
        {visible() ? language.t("orchestra.chapter.loading") : ""}
      </p>
    </div>
  )
}

// Implemented chapters register their page here (lazy). Navigation opens a page only for
// registered chapters.
export const chapterPages: Partial<Record<string, ChapterPage>> = {
  inbox: chapterPage(() => import("./chapters/inbox/inbox")),
  "flight-engineer": chapterPage(() => import("./chapters/flight-engineer/flight-engineer")),
  lean: chapterPage(() => import("./chapters/lean")),
  mcp: chapterPage(() => import("./chapters/mcp")),
  skills: chapterPage(() => import("./chapters/skills")),
  cicd: chapterPage(() => import("./chapters/actions")),
  actions: chapterPage(() => import("./chapters/actions")),
  env: chapterPage(() => import("./chapters/env")),
  agents: chapterPage(() => import("./chapters/agents")),
  workspaces: chapterPage(() => import("./chapters/workspaces")),
  dock: chapterPage(() => import("./chapters/dock")),
  plugins: chapterPage(() => import("./chapters/plugins")),
  providers: chapterPage(() => import("./chapters/providers")),
  integrations: chapterPage(() => import("./chapters/integrations")),
  shortcuts: chapterPage(() => import("./chapters/shortcuts")),
  schedule: chapterPage(() => import("./chapters/schedule")),
  settings: chapterPage(() => import("./chapters/settings")),
  workflows: chapterPage(() => import("./chapters/workflows")),
  hooks: chapterPage(() => import("./chapters/hooks")),
  atlas: chapterPage(() => import("./chapters/atlas/atlas")),
  activity: chapterPage(() => import("./chapters/activity/page")),
  "rag-studio": chapterPage(() => import("./chapters/rag-studio/page")),
  board: chapterPage(() => import("./chapters/board/board")),
}

// These chapters span the whole server, so they render without a project (with an empty directory).
// Monitor is the machine ledger. A project is not a gate and not a second book.
const serverWideChapters = ["settings", "providers", "shortcuts", "board", "flight-engineer", "inbox", "activity"]

const ChapterEmpty = lazy(() => import("./chapter-empty"))

// Each chapter suspends in its own boundary, so a chunk or a pending read inside one chapter leaves the shell and the
// sidebar usable. The boundary is keyed by chapter: a fresh one shows its fallback at once, while a boundary that
// already resolved would hold the route transition (and the URL) on the previous chapter until the new one is ready.
// Delay the status so fast chapters do not flash, while slow loads still explain the wait.
function ChapterBoundary(props: ParentProps<{ chapter: string }>) {
  return (
    <Show when={props.chapter} keyed>
      {(chapter) => <Suspense fallback={<ChapterLoading chapter={chapter} />}>{props.children}</Suspense>}
    </Show>
  )
}

export function OrchestraChapterRoute() {
  const params = useParams<{ chapter: string }>()
  const layout = useLayout()
  const global = useGlobal()
  const language = useLanguage()
  const server = useServer()
  const selectedServer = () =>
    global.servers.list().find((item) => ServerConnection.key(item) === layout.home.selection().server) ??
    server.current
  // Pages are owned by the selected repository profile. Remount only when that owner changes.
  const owner = createMemo(
    () => {
      const selection = layout.home.selection()
      const server = global.servers.list().find((item) => ServerConnection.key(item) === selection.server)
      if (!server || !selection.directory) return
      return { key: `${selection.server}\0${pathKey(selection.directory)}`, server, directory: selection.directory }
    },
    undefined,
    { equals: (a, b) => a?.key === b?.key },
  )

  return (
    <Show when={chapterPages[params.chapter]} fallback={<Navigate href="/" />}>
      {(page) => (
        <div
          data-component="orchestra-chapter"
          data-chapter={params.chapter}
          class="orchestra-chapter orchestra-glass flex min-h-0 flex-1 flex-col self-stretch overflow-hidden max-md:m-2 max-md:rounded-[10px] max-md:bg-v2-background-bg-base max-md:shadow-[var(--v2-elevation-raised)]"
        >
          <Show when={showWip(params.chapter)}>
            <p class="orchestra-wip-mark" data-slot="orchestra-wip">
              {language.t("orchestra.shell.wip.page")}
            </p>
          </Show>
          {/* Wait for the persisted selection so the first read uses the correct server. */}
          <Show when={layout.ready()}>
            <Show
              when={params.chapter !== "activity" && owner()}
              keyed
              fallback={
                <Show
                  when={serverWideChapters.includes(params.chapter) && selectedServer()}
                  keyed
                  fallback={
                    <ChapterBoundary chapter={params.chapter}>
                      <ChapterEmpty server={selectedServer()} />
                    </ChapterBoundary>
                  }
                >
                  {(conn) => (
                    <ServerSDKProvider server={() => conn}>
                      <ChapterBoundary chapter={params.chapter}>
                        <Show
                          when={params.chapter === "activity"}
                          fallback={
                            <ServerSyncProvider server={() => conn}>
                              <Dynamic component={page()} server={conn} directory="" />
                            </ServerSyncProvider>
                          }
                        >
                          {/* Monitor reads the server ledger through the SDK. It never needs project sync or models. */}
                          <Dynamic component={page()} server={conn} directory="" />
                        </Show>
                      </ChapterBoundary>
                    </ServerSDKProvider>
                  )}
                </Show>
              }
            >
              {(owner) => (
                <ServerSDKProvider server={() => owner.server}>
                  <ServerSyncProvider server={() => owner.server}>
                    <SDKProvider directory={owner.directory}>
                      <ModelsProvider directory={() => owner.directory}>
                        <ChapterBoundary chapter={params.chapter}>
                          <Dynamic component={page()} server={owner.server} directory={owner.directory} />
                        </ChapterBoundary>
                      </ModelsProvider>
                    </SDKProvider>
                  </ServerSyncProvider>
                </ServerSDKProvider>
              )}
            </Show>
          </Show>
        </div>
      )}
    </Show>
  )
}
