import { getFilename } from "@orchestra/core/util/path"
import { useLocation, useNavigate } from "@solidjs/router"
import { useQuery } from "@tanstack/solid-query"
import { createEffect, createMemo, Match, on, onCleanup, Switch } from "solid-js"
import { useGlobal } from "@/context/global"
import { ServerConnection } from "@/context/server"
import { displayName } from "@/pages/layout/helpers"
import { pathKey } from "@/utils/path-key"
import { sessionHref } from "@/utils/session-route"
import type { ChapterPageProps } from "../chapter-route"
import { MxPage } from "../chapters/kit"
import "../chapters/kit.css"
import { setCrumbTrail } from "../crumbs"
import type { RelayKind } from "./client"
import { Editor } from "./editor"
import { HookLibrary } from "./hook-library"
import { createLibraryView, WorkflowLibrary } from "./library"
import { chapterOf, parseRelayRoute, type RelayRoute } from "./route"
import { createRelaySource, relayKey } from "./source"
import { useRelayCopy } from "./ui"
import "./relay.css"
import "./relay-canvas-refinement.css"
import "./relay-hooks-refinement.css"
import "./relay-list-refinement.css"

// The Workflows and Hooks chapters: one library, one editor, every view and layer on its own URL.
export function RelayChapter(props: ChapterPageProps & { kind: RelayKind }) {
  const copy = useRelayCopy()
  const global = useGlobal()
  const location = useLocation()
  const navigate = useNavigate()
  const prefix = `/orchestra/${chapterOf(props.kind)}`
  const route = createMemo(() =>
    parseRelayRoute(props.kind, location.pathname.startsWith(prefix) ? location.pathname.slice(prefix.length) : ""),
  )
  const source = createRelaySource({
    server: props.server,
    directory: props.directory,
    kind: props.kind,
    runsVisible: () => route().tab === "runs",
  })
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
  // A folder outside git resolves to the one "global" project every such folder shares, so a hook or workflow made
  // there would apply to all of them. The server refuses new ones there; the pages say so before anyone tries.
  const ctx = global.ensureServerCtx(props.server)
  const owner = useQuery(
    () => ({
      queryKey: relayKey(ctx.sdk.scope, props.directory, "project"),
      queryFn: () => ctx.sdk.api.project.current({ location: { directory: props.directory } }),
      retry: false,
      // A folder gets its own project once it is a repository with a commit, so each visit asks again.
      refetchOnMount: "always" as const,
    }),
    () => ctx.queryClient,
  )
  const shared = () => owner.data?.id === "global"
  // Closing a layer goes back when the layer was opened from that view, and replaces the entry otherwise, so
  // Escape never leaves the page and back never reopens a closed layer. `previous` is the entry below the current
  // one: a replace swaps the current entry and leaves the one below alone, so add, pick, then Done still finds the
  // editor underneath instead of stacking a second copy of it.
  const history = { previous: "", current: location.pathname, replacing: undefined as string | undefined }
  createEffect(
    on(
      () => location.pathname,
      (path) => {
        if (history.replacing !== path) history.previous = history.current
        history.replacing = undefined
        history.current = path
      },
      { defer: true },
    ),
  )
  const go = (path: string, replace?: boolean) => {
    if (replace && path !== history.current) history.replacing = path
    return navigate(path, { replace })
  }
  const close = (path: string) => {
    // The router's own back: the desktop app runs on a memory history, where window.history.back() does nothing.
    if (history.previous === path) return navigate(-1)
    go(path, true)
  }
  // Search and filter of the Workflows library outlive its view, so coming back from an editor finds them as left.
  const libraryView = createLibraryView()
  createEffect(() => {
    const current = route()
    if (current.page === "library")
      setCrumbTrail(
        current.tab === "runs"
          ? [copy.t(props.kind === "workflow" ? "orchestra.workflows.tab.runs" : "orchestra.hooks.tab.activity")]
          : [],
      )
  })
  onCleanup(() => setCrumbTrail([]))
  const unsupported = () => !source.supported()
  // Retain each view's last route through cleanup. Query observers can rerun while a route leaves;
  // a Match accessor throws once its condition becomes false, before the editor finishes disposing.
  const library = createMemo((previous: Extract<RelayRoute, { page: "library" }> | undefined) => {
    const current = route()
    return current.page === "library" ? current : previous
  })
  const editor = createMemo((previous: Extract<RelayRoute, { page: "editor" }> | undefined) => {
    const current = route()
    return current.page === "editor" ? current : previous
  })

  return (
    <div
      class="wf-scope"
      data-relay={props.kind}
      style={{ display: "flex", "flex-direction": "column", flex: "1", "min-height": "0" }}
    >
      <Switch>
        <Match when={unsupported()}>
          <MxPage
            id={`orchestra-${chapterOf(props.kind)}`}
            eyebrow={copy.t("orchestra.workflows.eyebrow", { profile: profile() })}
            title={copy.t(props.kind === "workflow" ? "orchestra.workflows.title" : "orchestra.hooks.title")}
            description={copy.t(
              props.kind === "workflow" ? "orchestra.workflows.description" : "orchestra.hooks.description",
            )}
          >
            <p class="mx-empty" role="status" data-slot="relay-unsupported">
              {copy.t(props.kind === "workflow" ? "orchestra.workflows.unsupported" : "orchestra.hooks.unsupported")}
            </p>
            {/* A proxy or a restarting server can answer like a server without Relay; asking again needs no remount. */}
            <button
              type="button"
              class="mx-btn"
              disabled={source.documents.isFetching}
              onClick={() => void source.documents.refetch()}
            >
              {copy.t("orchestra.workflows.checkAgain")}
            </button>
          </MxPage>
        </Match>
        <Match when={route().page === "library"}>
          {props.kind === "workflow" ? (
            <WorkflowLibrary
              source={source}
              directory={props.directory}
              route={library()!}
              profile={profile()}
              shared={shared()}
              view={libraryView}
              go={go}
              close={close}
            />
          ) : (
            <HookLibrary
              source={source}
              route={library()!}
              profile={profile()}
              shared={shared()}
              go={go}
              close={close}
            />
          )}
        </Match>
        <Match when={route().page === "editor"}>
          <Editor
            source={source}
            directory={props.directory}
            route={editor()!}
            profile={profile()}
            go={go}
            close={close}
            crumbs={setCrumbTrail}
            openSession={(sessionID) => navigate(sessionHref(ServerConnection.key(props.server), sessionID))}
          />
        </Match>
      </Switch>
    </div>
  )
}
