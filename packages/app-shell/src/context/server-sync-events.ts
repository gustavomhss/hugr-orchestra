import type { SessionActiveOutput } from "@/v2-wire"
import type { QueryClient } from "@tanstack/solid-query"
import { decodeSessionLifecycleEvent, decodeSessionManagementEvent, type AppSession } from "@/utils/session"
import { applyDirectoryEvent, applyGlobalEvent } from "./global-sync/event-reducer"
import { directoryKey } from "./global-sync/utils"
import type { createChildStoreManager } from "./global-sync/child-store"
import type { createHomeSessionIndexCache } from "./global-sync/home-session-index"
import type { createRefreshQueue } from "./global-sync/queue"
import type { ServerConnection } from "./server"
import type { ServerEvent } from "./server-sdk"
import type { ServerSession } from "./server-session"
import type { QueryOptionsApi } from "./server-queries"
import { closeDeletedSession } from "./server-resync"
import { applySessionPolicyEvent, sessionManagementFences } from "./session-management-state"

// The caller owns subscription and disposal. Boot getters keep this handler on that owner's current state.
export function createServerSyncEvents(input: {
  session: ServerSession
  children: Pick<ReturnType<typeof createChildStoreManager>, "children" | "active" | "mark" | "vcsCache">
  homeSessions: ReturnType<typeof createHomeSessionIndexCache>
  queue: Pick<ReturnType<typeof createRefreshQueue>, "push">
  sessionMeta: Map<string, { limit: number }>
  queryClient: QueryClient
  queryOptionsApi: Pick<QueryOptionsApi, "references">
  lifetime: { readonly disposed: boolean }
  recoveryEpoch: { current: number }
  boot: { readonly bootedAt: number; readonly bootingRoot: boolean; connectedBefore: boolean }
  activeSessionsQuery: { readonly data: SessionActiveOutput | undefined; readonly isFetching: boolean; refetch: () => unknown }
  bootstrap: { refetch: () => unknown }
  readActiveSessions: (recover: boolean) => Promise<SessionActiveOutput>
  refreshProviders: () => Promise<void>
  indexSession: (info: AppSession) => void
  publishSession: (info: AppSession) => void
  serverKey: () => ServerConnection.Key
  forwardJanitorReport: (properties: unknown, source: string) => void
}) {
  const session = input.session
  const children = input.children
  const homeSessions = input.homeSessions
  const queue = input.queue
  const sessionMeta = input.sessionMeta
  const queryClient = input.queryClient
  const queryOptionsApi = input.queryOptionsApi
  const lifetime = input.lifetime
  const recoveryEpoch = input.recoveryEpoch
  const boot = input.boot
  const activeSessionsQuery = input.activeSessionsQuery
  const bootstrap = input.bootstrap
  const readActiveSessions = input.readActiveSessions
  const refreshProviders = input.refreshProviders
  const indexSession = input.indexSession
  const publishSession = input.publishSession
  const forwardJanitorReport = input.forwardJanitorReport

  return (e: { name: string; details: ServerEvent }) => {
    const directory = e.name
    const key = directoryKey(directory)
    const event = e.details
    const eventType: string = event.type
    if (eventType === "janitor.report") forwardJanitorReport(event.properties, input.serverKey())
    const recent = boot.bootingRoot || Date.now() - boot.bootedAt < 1500
    const lifecycle = decodeSessionLifecycleEvent(event)
    // The delete event names no directory and applying it forgets the session, so read where it lived first.
    const deleted = lifecycle?.type === "deleted" ? session.get(lifecycle.sessionID) : undefined

    if (event.current) session.applyV2(event.current)
    const recovery = eventType === "session.next.subagent.models.changed" || eventType === "session.next.archive.changed"
      ? applySessionPolicyEvent({
          event, session, children: children.children, disposed: () => lifetime.disposed,
          indexSession: publishSession,
        })
      : session.apply(event)
    void recovery?.catch(() => {})
    if (lifecycle?.type === "created") homeSessions.apply({ type: "upsert", info: session.get(lifecycle.sessionID) ?? lifecycle.info })
    if (lifecycle?.type === "renamed")
      homeSessions.apply({ type: "rename", sessionID: lifecycle.sessionID, title: lifecycle.title, timestamp: lifecycle.timestamp })
    if (lifecycle?.type === "deleted")
      closeDeletedSession({
        homeSessions,
        server: input.serverKey(),
        directory: deleted?.directory ?? directory,
        sessionID: lifecycle.sessionID,
      })
    if (eventType === "session.next.subagent.models.changed" || eventType === "session.next.archive.changed") {
      const properties = event.properties
      if (properties && typeof properties === "object" && "sessionID" in properties && typeof properties.sessionID === "string") {
        const info = session.get(properties.sessionID)
        if (info) publishSession(info)
      }
    }
    if (eventType !== "session.next.subagent.models.changed") homeSessions.refresh(event.type)
    if (eventType === "integration.connection.updated") void refreshProviders()

    if (directory === "global") {
      if (eventType === "server.connected" && activeSessionsQuery.data === undefined && !activeSessionsQuery.isFetching)
        void activeSessionsQuery.refetch()
      const gap = eventType === "server.connected" && boot.connectedBefore
      if (eventType === "server.connected") {
        if (gap) {
          recoveryEpoch.current++
          // A query may still own a pre-gap request: recovery needs a new HTTP snapshot after this greeting.
          void readActiveSessions(true).catch(() => undefined)
        }
        boot.connectedBefore = true
      }
      applyGlobalEvent({
        event,
        refresh: () => {
          if (recent) return
          bootstrap.refetch()
        },
      })
      if (eventType === "catalog.updated" || eventType === "project.directories.updated") bootstrap.refetch()
      if (eventType === "server.connected") {
        if (recent) return
        for (const directory of Object.keys(children.children)) {
          if (!children.active(directory)) continue
          queue.push(directory)
        }
      }
      return
    }

    if (event.current?.type === "session.moved") {
      const info = session.get(event.current.data.sessionID)
      if (info) indexSession(info)
    }

    const existing = children.children[key]
    if (!existing) {
      const decoded = decodeSessionManagementEvent(event)
      if (decoded) sessionManagementFences(session, key).apply(decoded)
      if (lifecycle?.type === "deleted") sessionManagementFences(session, key).delete(lifecycle.sessionID)
      return
    }
    children.mark(key)
    if (event.current?.type === "session.moved") queue.push(key)
    const [store, setStore] = existing
    applyDirectoryEvent({
      event,
      directory,
      store,
      fenceOwner: session,
      readSession: session.get,
      setStore,
      push: (directory) => {
        if (children.active(directory)) queue.push(directory)
      },
      retainedLimit: sessionMeta.get(key)?.limit,
      sessionContent: false,
      permission: session.data.permission,
      vcsCache: children.vcsCache.get(key),
      loadReferences: () => {
        if (!children.active(key)) return
        void queryClient.fetchQuery(queryOptionsApi.references(key))
      },
    })
  }
}
