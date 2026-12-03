import { createEffect, createMemo, on, onCleanup, Show } from "solid-js"
import { createStore, reconcile } from "solid-js/store"
import { useBeforeLeave, useLocation, useNavigate } from "@solidjs/router"
import { useQuery, useQueryClient } from "@tanstack/solid-query"
import type { Agent } from "@/v2-wire"
import type { AgentFileInput } from "@/v2-types"
import { getFilename } from "@orchestra/core/util/path"
import { useLanguage } from "@/context/language"
import { useLayout } from "@/context/layout"
import { withServerReason } from "@/utils/server-errors"
import { ServerConnection } from "@/context/server"
import { useServerSync } from "@/context/server-sync"
import { useSDK } from "@/context/sdk"
import { useServerSDK } from "@/context/server-sdk"
import { setCrumbTrail } from "@/orchestra/crumbs"
import { ClientError } from "@orchestra/client"
import { useTabs } from "@/context/tabs"
import { directoryKey, normalizeAgentList } from "@/context/global-sync/utils"
import { agentKey } from "@/context/agent-identity"
import type { ChapterPageProps } from "../chapter-route"
import { AgentDialog } from "./agents-dialog"
import { agentModels, agentRoster, agentUnavailable, errorStatus, isMaestro, restoreInput } from "./agents-roster"
import { modelUnavailable } from "@/components/subagent-model-rules"
import { AgentsRoster } from "./agents-view"
import { AgentScreen } from "./agents-detail"
import { modelSupportsExecution } from "@/hooks/model-execution"
import { AgentIcon } from "./agents-icon"
import { AtlasAPIError, createAtlasAPI, isAtlasEmpty } from "./atlas/atlas-api"
import { atlasHref } from "./atlas/atlas-route"
import "./agents.css"

export default function Agents(props: ChapterPageProps) {
  const language = useLanguage()
  const layout = useLayout()
  const elements = {
    root: undefined as HTMLElement | undefined,
    leaveTrigger: undefined as HTMLElement | undefined,
    modalGuard: undefined as ((proceed: () => void) => boolean) | undefined,
  }
  const sdk = useSDK()
  const serverSync = useServerSync()
  // The chapter owns its catalog query. Full directory bootstrap would read /agent again in its owner cache.
  // `mcp` keeps the configured MCP servers in the store, for the per-server rows of an agent's tool permissions.
  const sync = () => serverSync().child(props.directory, { bootstrap: false, mcp: true })
  const tabs = useTabs()
  const providers = useQuery(() => serverSync().queryOptions.providers(directoryKey(props.directory)))
  // Even a cached catalog can suspend while Solid initializes the query resource. Track its metadata and read it untracked.
  const providerCatalog = createMemo(
    on([() => providers.status, () => providers.dataUpdatedAt], ([status]) =>
      status === "success" ? providers.data : undefined,
    ),
  )
  const query = useQuery(() => {
    const options = serverSync().queryOptions.agents(directoryKey(props.directory))
    return {
      // Share bootstrap's cache and in-flight request. Page-initiated reads preserve HTTP status.
      ...options,
      queryFn: async ({ signal }) => {
        return sdk()
          .api.agent.list({ location: { directory: props.directory } }, { signal })
          .then((result) => normalizeAgentList(result.data))
      },
      staleTime: Infinity,
      retry: false,
    }
  })
  const [state, setState] = createStore({
    editing: undefined as { agent?: Agent } | undefined,
    opening: false,
    failed: false,
    // The agent just removed, until the person restores it or removes another.
    removed: undefined as { id: string; name: string } | undefined,
    restoring: false,
    memoryRequested: false,
    dirty: false,
    saving: false,
    leave: undefined as { proceed: () => void } | undefined,
    restoreFailed: false,
  })
  createEffect(() => {
    if (query.isSuccess && query.data) sync()[1]("agent", reconcile(query.data))
  })
  const roster = createMemo(() => agentRoster(query.isSuccess ? query.data : []))
  const connected = createMemo(() => new Set(providerCatalog()?.connected))
  const location = useLocation()
  const navigate = useNavigate()
  const serverSDK = useServerSDK()
  const queryClient = useQueryClient()
  // Observe the server owner's active-session query without initiating another read.
  const activity = useQuery(() => ({
    queryKey: [serverSDK().scope, "activeSessions"] as const,
    enabled: false,
  }))
  // `/orchestra/agents/<id>` opens that agent's page; the bare chapter shows the roster.
  const selectedID = createMemo(() =>
    decodeURIComponent(location.pathname.match(/^\/orchestra\/agents\/([^/]+)/)?.[1] ?? ""),
  )
  // A refetch after a save replaces the agent objects; the page stays mounted because it is keyed by the id.
  const selected = () => (query.isSuccess ? query.data.find((agent) => agentKey(agent) === selectedID()) : undefined)
  const displayed = () =>
    selectedID() ? selected() : (roster().find((item) => item.chat)?.agent ?? roster()[0]?.agent)
  const models = (agent?: Agent) =>
    agentModels(
      [...(providerCatalog()?.all.values() ?? [])].filter((provider) => connected().has(provider.id)),
      agent?.engine,
    )
  const displayedID = () => {
    const agent = displayed()
    return agent && agentKey(agent)
  }
  // The profile stays interactive while this separate catalog loads or fails.
  const detail = useQuery(() => {
    const id = displayedID() ?? ""
    return {
      queryKey: [serverSDK().scope, "agent-detail", directoryKey(props.directory), id],
      enabled: !!id,
      queryFn: ({ signal }) =>
        sdk()
          .orchestra.agents.detail({ agentID: id, location: { directory: props.directory } }, { signal })
          .then((result) => result.data),
      retry: false,
      staleTime: 60_000,
    }
  })
  // Atlas can be large; open it only when someone asks for this agent's memory.
  const atlas = useQuery(() => ({
    enabled: state.memoryRequested,
    queryKey: [serverSDK().scope, "agent-atlas", directoryKey(props.directory)],
    queryFn: ({ signal }) => createAtlasAPI(sdk(), serverSDK().orchestra).snapshot(signal),
    retry: false,
    staleTime: 60_000,
  }))
  const memory = (agent: Agent) => {
    if (atlas.isError)
      return {
        missing: atlas.error instanceof AtlasAPIError && atlas.error.reason === "unsupported" ? "unsupported" : "error",
      } as const
    if (!atlas.isSuccess) return
    if (isAtlasEmpty(atlas.data)) return { missing: "empty" } as const
    return { records: atlas.data.memory[agentKey(agent)] ?? [] }
  }
  createEffect(() => {
    const agent = selected()
    setCrumbTrail(agent ? [isMaestro(agent) ? language.t("orchestra.nav.maestro") : agent.name] : [])
  })
  onCleanup(() => setCrumbTrail([]))
  const modelName = (agent: Agent) =>
    agent.model
      ? providerCatalog()?.all.get(agent.model.providerID)?.models[agent.model.modelID]?.name
      : undefined
  const unsupportedError = () => new Error(language.t("orchestra.agents.error.unsupported"), { cause: { status: 404 } })
  // The client rejects a declared failure with the server's body and an undeclared answer with a ClientError carrying
  // its status. A 200 that is not JSON is a server's embedded web app answering a route it lacks.
  const requestError = (error: unknown): never => {
    if (error instanceof ClientError && error.reason === "UnsupportedContentType") throw unsupportedError()
    const tag = error && typeof error === "object" && "_tag" in error ? error._tag : undefined
    const status =
      error instanceof ClientError
        ? errorStatus(error)
        : tag === "ConflictError"
          ? 409
          : tag === "InvalidRequestError"
            ? 400
            : undefined
    const kind = error && typeof error === "object" && "kind" in error ? error.kind : undefined
    throw new Error(withServerReason(language.t("orchestra.agents.error.save"), error), { cause: { status, kind } })
  }

  // Agent files live in `<profile>/.orchestra/agent`; the server reloads its V2 agents after a write.
  const load = (name: string) =>
    sdk()
      .orchestra.agents.getFile({ agentID: name, location: { directory: props.directory } })
      .then((result) => result.data, requestError)
  const save = async (name: string, input: AgentFileInput) => {
    await sdk()
      .orchestra.agents.updateFile({ agentID: name, location: { directory: props.directory }, ...input })
      .catch(requestError)
    await query.refetch()
    await queryClient.invalidateQueries({
      queryKey: [serverSDK().scope, "agent-detail", directoryKey(props.directory), name],
    })
  }
  const restore = (removed: { id: string; name: string }) => {
    setState({ restoring: true, restoreFailed: false })
    void load(removed.id)
      .then((file) => {
        if (!file.exists || file.invalid) throw new Error("not restorable")
        return save(removed.id, restoreInput(file))
      })
      .then(() => setState("removed", undefined))
      .catch((error: unknown) => {
        console.error("Could not restore agent configuration", error)
        setState("restoreFailed", true)
      })
      .finally(() => setState("restoring", false))
  }
  const availability = (agent: Agent) => {
    // Unknown until this profile's provider catalog has loaded.
    const catalog = providerCatalog()
    if (!catalog) return
    const provider = agent.model?.providerID
    if (agent.model && provider && connected().has(provider)) {
      const issue = modelUnavailable(catalog.all.get(provider)?.models[agent.model.modelID])
      if (issue)
        return {
          ok: false,
          title: language.t(`orchestra.agents.model.${issue}`, { model: `${provider}/${agent.model.modelID}` }),
          modelIssue: true,
        }
    }
    if (
      agent.model &&
      provider &&
      connected().has(provider) &&
      !modelSupportsExecution(
        provider,
        catalog.all.get(provider),
        catalog.all.get(provider)?.models[agent.model.modelID],
        agent.engine,
      )
    )
      return { ok: false, title: language.t("orchestra.agents.model.executionMismatch"), modelIssue: true }
    // This is a configuration check, not a claim that an agent or session can execute.
    if (!provider || connected().has(provider)) return { ok: true, title: undefined }
    return {
      ok: false,
      title: provider
        ? language.t("orchestra.agents.providerMissingTitle", { provider })
        : language.t("orchestra.agents.noProviderTitle"),
    }
  }
  // The V2 owner receives the active-session seed and live status events. The passive directory child owns
  // the catalog and MCP configuration, but its session projection need not be bootstrapped on this page.
  const workingAgents = createMemo(() => {
    if (!activity.isSuccess) return
    const sessions = serverSync().session
    const active = Object.keys(sessions.data.session_status).filter((id) => sessions.data.session_working(id))
    // The seed resolves each active session separately; an unresolved ID cannot yet be assigned to a project.
    if (active.some((id) => !sessions.get(id))) return
    const directory = directoryKey(props.directory)
    return new Set(
      active.flatMap((id) => {
        const session = sessions.get(id)
        return session?.agent && directoryKey(session.directory) === directory && session.time.archived === undefined
          ? [session.agent]
          : []
      }),
    )
  })
  const working = (agent: Agent) => workingAgents()?.has(agentKey(agent)) ?? false

  const startChat = () => {
    setState({ opening: true, failed: false })
    void tabs
      // The main conversation opens on Maestro; direct seats use their own entry points.
      .newDraft({ server: ServerConnection.key(props.server), directory: props.directory })
      .catch((error: unknown) => {
        console.error("Could not open an agent conversation", error)
        setState({ opening: false, failed: true })
      })
  }

  const requestLeave = (proceed: () => void): boolean => {
    if (state.saving || state.restoring) return false
    // Native dialogs must present their refusal in the top layer, before a page-level draft can ask.
    if (elements.modalGuard && !elements.modalGuard(() => {
      if (requestLeave(proceed)) proceed()
    })) return false
    if (state.editing) setState("editing", undefined)
    if (!state.dirty) return true
    elements.leaveTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
    setState("leave", { proceed })
    return false
  }
  useBeforeLeave((event) => {
    if (event.defaultPrevented) return
    if (!requestLeave(() => event.retry())) event.preventDefault()
  })
  onCleanup(layout.home.beforeSelectionChange((_selection, retry) => requestLeave(retry)))
  createEffect(() => {
    const target = state.leave
    if (!target) return
    if (!state.dirty && !state.saving) {
      setState("leave", undefined)
      target.proceed()
      return
    }
    queueMicrotask(() => elements.root?.querySelector<HTMLButtonElement>(".agent-leave button")?.focus())
  })
  // Returning from a profile reveals the retained roster. Restore focus after the compact layout updates.
  createEffect(on(selectedID, (id, previous) => {
    if (id || !previous) return
    const frame = requestAnimationFrame(() => {
      const row = [...(elements.root?.querySelectorAll<HTMLAnchorElement>(".agent-row") ?? [])]
        .find((item) => item.getAttribute("href") === `/orchestra/agents/${encodeURIComponent(previous)}`)
      ;(row ?? elements.root?.querySelector<HTMLInputElement>(".agents-search input"))?.focus()
    })
    onCleanup(() => cancelAnimationFrame(frame))
  }))
  const openChat = () => {
    if (requestLeave(startChat)) startChat()
  }
  const open = (route: string) => {
    if (route === location.pathname) return
    navigate(route)
  }

  return (
    <section
      ref={(element) => { elements.root = element }}
      class="mx-page orchestra-agents"
      aria-labelledby="agents-title"
      data-detail={!!selectedID() || undefined}
    >
      <div class="agents-inner">
        <header class="agents-heading">
          <div>
            <h1 id="agents-title">{language.t("orchestra.agents.title")}</h1>
            <span class="agents-scope">
              <bdi>{getFilename(props.directory) || props.directory}</bdi>
            </span>
          </div>
          <button type="button" class="mx-btn" disabled={!query.isSuccess} onClick={() => setState("editing", {})}>
            <AgentIcon name="plus" />
            {language.t("orchestra.agents.create")}
          </button>
        </header>
        <Show when={state.removed}>
          {(removed) => (
            <p class="mx-note agents-removed" role="status">
              {language.t("orchestra.agents.removed", { name: removed().name })}{" "}
              <button type="button" class="mx-link" disabled={state.restoring} onClick={() => restore(removed())}>
                {language.t("orchestra.agents.restore")}
              </button>
            </p>
          )}
        </Show>
        <Show when={state.restoreFailed}>
          <p class="mx-error" role="alert">
            {language.t("orchestra.agents.restoreFailed")}
          </p>
        </Show>
        <Show
          when={!query.isPending}
          fallback={
            <p class="mx-empty" role="status">
              {language.t("orchestra.agents.loading")}
            </p>
          }
        >
          <Show
            when={!query.isError}
            fallback={
              <div class="mx-empty">
                <p role="alert">
                  {language.t(
                    agentUnavailable(query.error) ? "orchestra.agents.unavailable" : "orchestra.agents.error",
                  )}
                </p>
                <button type="button" class="mx-btn" disabled={query.isFetching} onClick={() => void query.refetch()}>
                  {language.t("orchestra.agents.refresh")}
                </button>
              </div>
            }
          >
            <Show
              when={roster().length > 0}
              fallback={
                <div class="mx-empty">
                  <p role="status">{language.t("orchestra.agents.empty")}</p>
                  <button type="button" class="mx-btn" disabled={query.isFetching} onClick={() => void query.refetch()}>
                    {language.t("orchestra.agents.refresh")}
                  </button>
                </div>
              }
            >
              <div class="agents-workspace" data-detail={!!selectedID() || undefined}>
                <AgentsRoster
                  agents={query.data ?? []}
                  selected={selectedID()}
                  preview={!selectedID() ? displayedID() : undefined}
                  availability={availability}
                  modelName={modelName}
                  working={workingAgents() ? working : undefined}
                  onOpen={(agent) => open(`/orchestra/agents/${encodeURIComponent(agentKey(agent))}`)}
                />
                <div class="agents-detail-pane">
                  <Show when={state.leave}>
                    {(action) => (
                      <div class="agent-leave" role="alert">
                        <p>{language.t("orchestra.agents.leaveNote")}</p>
                        <div>
                          <button
                            type="button"
                            class="mx-btn"
                            onClick={() => {
                              setState("leave", undefined)
                              const target = elements.leaveTrigger?.isConnected
                                ? elements.leaveTrigger
                                : elements.root?.querySelector<HTMLButtonElement>('.agent-tabs [aria-selected="true"]')
                              target?.focus()
                            }}
                          >
                            {language.t("orchestra.agents.keepEditing")}
                          </button>
                          <button
                            type="button"
                            class="mx-btn"
                            onClick={() => {
                              const target = action()
                              setState({ leave: undefined, dirty: false })
                              target.proceed()
                            }}
                          >
                            {language.t("orchestra.agents.discardAndOpen")}
                          </button>
                        </div>
                      </div>
                    )}
                  </Show>
                  <Show
                    when={displayedID() && `${displayedID()}:${selectedID() ? "detail" : "directory"}`}
                    keyed
                    fallback={
                      <div class="agents-empty">
                        <h2>{language.t("orchestra.agents.notFound")}</h2>
                        <button type="button" class="mx-btn" onClick={() => open("/orchestra/agents")}>
                          {language.t("orchestra.agents.back")}
                        </button>
                      </div>
                    }
                  >
                    {(_) => (
                      <Show when={displayed()}>
                        {(agent) => (
                          <AgentScreen
                            agent={agent()}
                            focusHeading={!!selectedID()}
                            agents={query.data ?? []}
                            directory={props.directory}
                            models={models(agent())}
                            modelsStatus={providers.status}
                            onRetryModels={() => void providers.refetch()}
                            status={availability(agent())}
                            working={workingAgents() ? working(agent()) : undefined}
                            modelName={modelName(agent())}
                            detail={detail.dataUpdatedAt ? detail.data : undefined}
                            mcpServers={Object.keys(sync()[0].mcp)}
                            detailFailed={detail.isError}
                            onRetryDetail={() => void detail.refetch()}
                            onRetryMemory={() => void atlas.refetch()}
                            onMemoryRequested={() => setState("memoryRequested", true)}
                            memory={memory(agent())}
                            memoryHref={atlasHref("memory", agentKey(agent()))}
                            load={load}
                            save={save}
                            onDraftState={(dirty, saving) => setState({ dirty, saving })}
                            onRemoved={(removed) => {
                              setState({ removed, restoreFailed: false, dirty: false, saving: false })
                              navigate("/orchestra/agents")
                            }}
                            onBack={() => open("/orchestra/agents")}
                            onOpenAtlas={() => open(atlasHref("memory", agentKey(agent())))}
                            onChat={openChat}
                            opening={state.opening}
                            chatReady={tabs.ready()}
                          />
                        )}
                      </Show>
                    )}
                  </Show>
                </div>
              </div>
            </Show>
          </Show>
        </Show>
        <Show when={state.failed}>
          <p class="mx-error agents-draft-error" role="alert">
            {language.t("orchestra.agents.draftError")}
          </p>
        </Show>
      </div>
      <Show when={state.editing} keyed>
        {(editing) => (
          <AgentDialog
            agent={editing.agent}
            agents={query.data ?? []}
            directory={props.directory}
            models={models(editing.agent)}
            modelsStatus={providers.status}
            onRetryModels={() => void providers.refetch()}
            load={load}
            save={save}
            onRemoved={(removed) => setState({ removed, restoreFailed: false })}
            onLeaveGuard={(guard) => { elements.modalGuard = guard }}
            onClose={() => {
              if (state.editing === editing) setState("editing", undefined)
            }}
          />
        )}
      </Show>
    </section>
  )
}
