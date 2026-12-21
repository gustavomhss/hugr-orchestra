import { ServerSessionRequests } from "./server-session-requests"
import { createServerSessionProjection } from "./server-session-projection"
import { needsOlderTurnRoot, mergeOptimisticPage, merge, reconcileFetched, type OptimisticItem, type MessagePage } from "./server-session-pages"
import { retry } from "@orchestra/core/util/retry"
import type { SessionMessageInfo } from "@/session-types"
import type { PermissionRequest, QuestionRequest } from "@/v2-types"
import type { Message, Part, SessionStatus, Todo } from "@/v2-wire"
import { batch, getOwner, onCleanup } from "solid-js"
import { createStore, produce, reconcile } from "solid-js/store"
import { rootSession } from "@/utils/session-route"
import { normalizeSessionInfo, type AppSession } from "@/utils/session"
import { compareMessages, normalizeSessionMessages } from "@/utils/session-message"
import { dropSessionCaches, pickSessionCacheEvictions, SESSION_CACHE_LIMIT } from "./global-sync/session-cache"
import { createV2SessionReducer } from "./server-session-v2-reducer"
import { createSessionRecovery } from "./session-recovery"
import { createHistoryRecovery, type HistoryRecoveryState } from "./session-history-recovery"

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const SKIP_PARTS = new Set(["patch", "step-start", "step-finish"])
const initialMessagePageSize = 20
const historyMessagePageSize = 200
const sessionInfoLimit = 2_048
const emptyIDs: ReadonlySet<string> = new Set()

export function createServerSession(
  sessionApi: ServerSessionRequests.SessionApi,
  messageApi: ServerSessionRequests.MessageApi,
  options: ServerSessionRequests.Options,
) {
  const [data, setData] = createStore({
    info: {} as Record<string, AppSession | undefined>,
    session_status: {} as Record<string, SessionStatus>,
    todo: {} as Record<string, Todo[]>,
    permission: {} as Record<string, PermissionRequest[]>,
    question: {} as Record<string, QuestionRequest[]>,
    message: {} as Record<string, Message[]>,
    session_message: {} as Record<string, SessionMessageInfo[]>,
    part: {} as Record<string, Part[]>,
    session_working(id: string) {
      return (this.session_status[id]?.type ?? "idle") !== "idle"
    },
  })
  const statusReads = new Set<{ touched: Set<string>; removed: Set<string>; optimistic: Set<string> }>()
  const statusChanged = (sessionID: string, removed = false) => statusReads.forEach((read) => {
    read.touched.add(sessionID)
    if (removed) read.removed.add(sessionID)
  })
  const busyOwners = new Map<string, Set<symbol>>()
  const setStatus = (sessionID: string, status: SessionStatus) => {
    busyOwners.delete(sessionID)
    setData("session_status", sessionID, reconcile(status))
  }
  const optimisticBusy = (sessionID: string) => {
    const pending = busyOwners.get(sessionID)
    if (!pending && (data.session_status[sessionID]?.type ?? "idle") !== "idle") return
    const owners = pending ?? new Set<symbol>()
    const owner = Symbol()
    owners.add(owner)
    busyOwners.set(sessionID, owners)
    statusReads.forEach((read) => read.optimistic.add(sessionID))
    if (!pending) setData("session_status", sessionID, { type: "busy" })
    return () => {
      if (busyOwners.get(sessionID) !== owners || !owners.delete(owner) || owners.size > 0) return
      busyOwners.delete(sessionID)
      if (data.session_status[sessionID]?.type === "busy") setData("session_status", sessionID, { type: "idle" })
    }
  }
  const requests = new Map<string, Promise<AppSession>>()
  const inflight = new Map<string, Promise<void>>()
  const inflightPagination = new Map<string, Promise<void>>()
  const trailing = new Map<string, { predecessor: Promise<void>; task: Promise<void> }>()
  const lifetime = { disposed: false }
  const inflightTodo = new Map<string, Promise<void>>()
  const optimistic = new Map<string, Map<string, OptimisticItem>>()
  const v2 = createV2SessionReducer()
  const messageLoads = new Map<string, ServerSessionRequests.MessageLoadState>()
  const pendingParts = new Map<string, Map<string, Set<string>>>()
  const orphanParts = new Map<string, Set<string>>()
  const deleteMessageParts = (cache: { part: Record<string, Part[] | undefined> }, messageID: string) => {
    delete cache.part[messageID]
  }
  const seen = new Set<string>()
  const infoSeen = new Set<string>()
  const pinned = new Map<string, number>()
  const generations = new Map<string, object>()
  if (getOwner()) onCleanup(() => {
    lifetime.disposed = true
    historyRecovery.dispose()
    generations.clear()
    inflight.clear()
    inflightPagination.clear()
    trailing.clear()
    statusReads.clear()
    busyOwners.clear()
  })
  const [meta, setMeta] = createStore({
    limit: {} as Record<string, number | undefined>,
    cursor: {} as Record<string, string | undefined>,
    complete: {} as Record<string, boolean | undefined>,
    loading: {} as Record<string, boolean | undefined>,
    at: {} as Record<string, number | undefined>,
    resync: {} as Record<string, HistoryRecoveryState | undefined>,
  })

  const remember = (session: AppSession) => {
    setData("info", session.id, reconcile(recovery.merge(session)))
    infoSeen.delete(session.id)
    infoSeen.add(session.id)
    if (infoSeen.size > sessionInfoLimit) {
      const preserve = protectedSessions()
      for (const sessionID of preserve) {
        let current = data.info[sessionID]
        while (current) {
          preserve.add(current.id)
          current = current.parentID ? data.info[current.parentID] : undefined
        }
      }
      const stale: string[] = []
      for (const sessionID of infoSeen) {
        if (infoSeen.size - stale.length <= sessionInfoLimit) break
        if (!preserve.has(sessionID)) stale.push(sessionID)
      }
      stale.forEach((sessionID) => infoSeen.delete(sessionID))
      stale.forEach((sessionID) => generations.delete(sessionID))
      setData(
        "info",
        produce((draft) => stale.forEach((sessionID) => delete draft[sessionID])),
      )
    }
    return data.info[session.id]!
  }

  const recovery = createSessionRecovery({
    requests,
    generations,
    read: (sessionID) => data.info[sessionID],
    source: "canonical",
    request: (sessionID) => sessionApi.get({ sessionID }).then(normalizeSessionInfo),
    retain: remember,
    busy: (sessionID) =>
      messageLoads.has(sessionID) ||
      inflight.has(sessionID) ||
      inflightPagination.has(sessionID) ||
      inflightTodo.has(sessionID),
  })

  const peekLineage = (sessionID: string) => {
    const session = data.info[sessionID]
    if (!session) return
    const seen = new Set([session.id])
    let root = session
    while (root.parentID) {
      if (seen.has(root.parentID)) throw new Error(`Session parent cycle: ${root.parentID}`)
      seen.add(root.parentID)
      const parent = data.info[root.parentID]
      if (!parent) return
      root = parent
    }
    return { session, root }
  }

  const clearOptimistic = (sessionID: string, messageID?: string) => {
    if (!messageID) {
      optimistic.delete(sessionID)
      return
    }
    const items = optimistic.get(sessionID)
    if (!items) return
    items.delete(messageID)
    if (items.size === 0) optimistic.delete(sessionID)
  }

  const confirmOptimistic = (sessionID: string, messageID: string, confirmedParts: Part[]) => {
    const items = optimistic.get(sessionID)
    const item = items?.get(messageID)
    if (!items || !item) return
    const confirmed = new Set(confirmedParts.map((part) => part.id))
    const parts = item.parts.filter((part) => !confirmed.has(part.id))
    if (parts.length === 0) {
      clearOptimistic(sessionID, messageID)
      return
    }
    items.set(messageID, {
      ...item,
      parts,
      confirmedParts: merge(item.confirmedParts ?? [], confirmedParts),
      confirmedMessage: true,
    })
  }

  const resetMessageLoad = (sessionID: string, load: ServerSessionRequests.MessageLoadState, baseline?: ServerSessionRequests.MessageLoadBaseline) => {
    load.touchedMessages.clear()
    load.retainedMessages.clear()
    load.touchedParts.clear()
    load.clearedMessageParts.clear()
    for (const messageID of load.removedMessages) {
      load.touchedMessages.add(messageID)
      load.clearedMessageParts.add(messageID)
    }
    for (const [messageID, parts] of load.removedParts) {
      const touched = load.touchedParts.get(messageID) ?? new Set<string>()
      parts.forEach((partID) => touched.add(partID))
      load.touchedParts.set(messageID, touched)
      const messages = data.message[sessionID]
      if (messages?.some((message) => message.id === messageID)) load.retainedMessages.add(messageID)
    }
    for (const [messageID, parts] of load.optimisticParts) {
      load.removedMessages.delete(messageID)
      load.clearedMessageParts.add(messageID)
      load.touchedMessages.add(messageID)
      const touched = load.touchedParts.get(messageID) ?? new Set<string>()
      parts.forEach((partID) => touched.add(partID))
      load.touchedParts.set(messageID, touched)
    }
    baseline?.touchedMessages.forEach((messageID) => load.touchedMessages.add(messageID))
    baseline?.retainedMessages.forEach((messageID) => load.retainedMessages.add(messageID))
    baseline?.clearedMessageParts.forEach((messageID) => load.clearedMessageParts.add(messageID))
    baseline?.touchedParts.forEach((parts, messageID) => {
      const touched = load.touchedParts.get(messageID) ?? new Set<string>()
      parts.forEach((partID) => touched.add(partID))
      load.touchedParts.set(messageID, touched)
    })
  }

  const messageLoadBaseline = (load: ServerSessionRequests.MessageLoadState, exclude: string): ServerSessionRequests.MessageLoadBaseline => ({
    touchedMessages: new Set([...load.touchedMessages].filter((messageID) => messageID !== exclude)),
    retainedMessages: new Set([...load.retainedMessages].filter((messageID) => messageID !== exclude)),
    touchedParts: new Map(
      [...load.touchedParts]
        .filter(([messageID]) => messageID !== exclude)
        .map(([messageID, parts]) => [messageID, new Set(parts)]),
    ),
    clearedMessageParts: new Set([...load.clearedMessageParts].filter((messageID) => messageID !== exclude)),
  })

  const dropped = new Set<string>()
  const evict = (sessionIDs: string[]) => {
    if (sessionIDs.length === 0) return
    sessionIDs.forEach((sessionID) => {
      statusChanged(sessionID, true)
      busyOwners.delete(sessionID)
      dropped.add(sessionID)
      historyRecovery.forget(sessionID)
      generations.delete(sessionID)
      clearOptimistic(sessionID)
      requests.delete(sessionID)
      inflight.delete(sessionID)
      inflightPagination.delete(sessionID)
      trailing.delete(sessionID)
      inflightTodo.delete(sessionID)
      messageLoads.delete(sessionID)
      v2.clear(sessionID)
      pendingParts.delete(sessionID)
      orphanParts.delete(sessionID)
    })
    setData(
      produce((draft) => {
        dropSessionCaches(draft, sessionIDs)
      }),
    )
    setMeta(
      produce((draft) => {
        for (const sessionID of sessionIDs) {
          delete draft.limit[sessionID]
          delete draft.cursor[sessionID]
          delete draft.complete[sessionID]
          delete draft.loading[sessionID]
          delete draft.at[sessionID]
        }
      }),
    )
  }

  const protectedSessions = () =>
    new Set([
      ...pinned.keys(),
      ...requests.keys(),
      ...inflight.keys(),
      ...inflightPagination.keys(),
      ...inflightTodo.keys(),
      ...messageLoads.keys(),
      ...optimistic.keys(),
      ...Object.entries(data.permission)
        .filter(([, items]) => items.length > 0)
        .map(([sessionID]) => sessionID),
      ...Object.entries(data.question)
        .filter(([, items]) => items.length > 0)
        .map(([sessionID]) => sessionID),
      ...Object.entries(data.session_status)
        .filter(([, status]) => status.type !== "idle")
        .map(([sessionID]) => sessionID),
    ])

  const touch = (sessionID: string) =>
    evict(
      pickSessionCacheEvictions({ seen, keep: sessionID, limit: SESSION_CACHE_LIMIT, preserve: protectedSessions() }),
    )

  const fetchMessages = async (sessionID: string, count: number, before?: string, onAttempt?: () => void) => {
    // A reconnect can cover an empty history or several retained pages. Each wire request must fit the API.
    const pageSize = Number.isSafeInteger(count) && count > 0 ? Math.min(count, historyMessagePageSize) : initialMessagePageSize
    const request = (cursor?: string, limit = pageSize) =>
      (options.retry ?? retry)(() => {
        onAttempt?.()
        return messageApi.list(cursor ? { sessionID, limit, cursor } : { sessionID, limit, order: "desc" })
      })
    const first = await request(before)
    const pages = [first]
    let remaining = count - first.data.length
    while (pages.at(-1)?.cursor.next) {
      const fill = count > pageSize && remaining > 0
      if (!fill && !needsOlderTurnRoot(pages.flatMap((page) => page.data).toReversed())) break
      const response = await request(pages.at(-1)!.cursor.next ?? undefined, fill ? Math.min(remaining, pageSize) : pageSize)
      remaining -= response.data.length
      pages.push(response)
      if (!response.data.length) break
    }
    const response = pages.at(-1)!
    const source = pages.flatMap((page) => page.data).toReversed()
    const normalized = normalizeSessionMessages(sessionID, source)
    return {
      session: normalized.messages.sort(compareMessages),
      part: [...normalized.parts.entries()]
        .map(([id, part]) => ({ id, part: part.sort((a, b) => cmp(a.id, b.id)) }))
        .sort((a, b) => cmp(a.id, b.id)),
      source,
      sourceMode: before ? ("older" as const) : ("latest" as const),
      projectSource: true,
      cursor: response.cursor.next ?? undefined,
      complete: response.data.length === 0,
    }
  }

  const fetchMessage = async (sessionID: string, messageID: string, onAttempt?: () => void) => {
    const response = await (options.retry ?? retry)(() => {
      onAttempt?.()
      return sessionApi.message({ sessionID, messageID })
    })
    const normalized = normalizeSessionMessages(sessionID, [response])
    const message = normalized.messages[0]
    if (!message) throw new Error(`Message not found: ${messageID}`)
    return { message, parts: normalized.parts.get(messageID) ?? [] }
  }

  const replaceMessages = (sessionID: string, messages: Message[]) => {
    const messageIDs = new Set(messages.map((message) => message.id))
    const dropped = (data.message[sessionID] ?? []).filter((message) => !messageIDs.has(message.id))
    setData("message", sessionID, reconcile(messages, { key: "id" }))
    setData(
      produce((draft) => {
        for (const message of dropped) deleteMessageParts(draft, message.id)
      }),
    )
    return messageIDs
  }

  const replaceParts = (
    sessionID: string,
    items: MessagePage["part"],
    messageIDs: Set<string>,
    load?: ServerSessionRequests.MessageLoadState,
  ) => {
    for (const item of items) {
      if (!messageIDs.has(item.id)) continue
      const fetched = load?.clearedMessageParts.has(item.id)
        ? []
        : item.part.filter((part) => !SKIP_PARTS.has(part.type))
      const pending = pendingParts.get(sessionID)?.get(item.id)
      const touched = new Set([...(load?.touchedParts.get(item.id) ?? []), ...(pending ?? [])])
      const parts = reconcileFetched(fetched, data.part[item.id] ?? [], { touched })
      if (!parts.length) {
        orphanParts.get(sessionID)?.delete(item.id)
        setData(produce((draft) => deleteMessageParts(draft, item.id)))
        continue
      }
      setData("part", item.id, reconcile(parts, { key: "id" }))
      orphanParts.get(sessionID)?.delete(item.id)
    }
  }

  const applyMessagePage = (
    sessionID: string,
    page: MessagePage,
    load: ServerSessionRequests.MessageLoadState | undefined,
    preserveUnfetched: boolean | ((message: Message) => boolean),
    cleanupOrphans: boolean,
  ) => {
    const source = page.source
      ? (() => {
          const incoming = new Map(page.source.map((message) => [message.id, message]))
          const existing = data.session_message[sessionID] ?? []
          const current = existing.filter((message) => !incoming.has(message.id))
          const live = new Map(existing.map((message) => [message.id, message]))
          return (page.sourceMode === "older" ? [...page.source, ...current] : [...current, ...page.source]).map(
            (message) => (load?.touchedSource.has(message.id) ? (live.get(message.id) ?? message) : message),
          )
        })()
      : undefined
    const projected =
      page.projectSource && source
        ? (() => {
            const normalized = normalizeSessionMessages(sessionID, source)
            return {
              ...page,
              session: normalized.messages.sort(compareMessages),
              part: [...normalized.parts.entries()]
                .map(([id, part]) => ({ id, part }))
                .sort((a, b) => cmp(a.id, b.id)),
            }
          })()
        : page
    const merged = mergeOptimisticPage(projected, [...(optimistic.get(sessionID)?.values() ?? [])])
    merged.observed.forEach((item) => {
      if (!load?.clearedMessageParts.has(item.messageID)) confirmOptimistic(sessionID, item.messageID, item.parts)
    })
    const messages = reconcileFetched(merged.session, data.message[sessionID] ?? [], {
      touched: load?.touchedMessages,
      retained: load?.retainedMessages,
      removed: load?.removedMessages,
      preserveUnfetched,
      compare: compareMessages,
    })
    batch(() => {
      if (source) setData("session_message", sessionID, reconcile(source))
      const messageIDs = replaceMessages(sessionID, messages)
      replaceParts(sessionID, merged.part, messageIDs, load)
      const orphans = orphanParts.get(sessionID)
      if (cleanupOrphans && page.complete && orphans) {
        for (const messageID of orphans) {
          if (!messageIDs.has(messageID)) setData(produce((draft) => deleteMessageParts(draft, messageID)))
        }
        orphanParts.delete(sessionID)
      }
      setMeta("limit", sessionID, messages.length)
      setMeta("cursor", sessionID, merged.cursor)
      setMeta("complete", sessionID, merged.complete)
      setMeta("at", sessionID, Date.now())
    })
  }

  const loadMessages = async (sessionID: string, limit: number, before?: string, mode?: "replace" | "prepend") => {
    if (meta.loading[sessionID]) return
    const active = recovery.generation(sessionID)
    const load: ServerSessionRequests.MessageLoadState = {
      touchedMessages: new Set(),
      removedMessages: new Set(),
      retainedMessages: new Set(),
      touchedParts: new Map(),
      removedParts: new Map(),
      optimisticParts: new Map(),
      orphanParents: new Set(),
      clearedMessageParts: new Set(),
      touchedSource: new Set(),
    }
    messageLoads.set(sessionID, load)
    setMeta("loading", sessionID, true)
    let applied = false
    try {
      const page = await fetchMessages(sessionID, limit, before, () => resetMessageLoad(sessionID, load))
      const first = page.session.reduce<Message | undefined>(
        (oldest, message) => (!oldest || compareMessages(message, oldest) < 0 ? message : oldest),
        undefined,
      )
      if (generations.get(sessionID) !== active) return

      const parents = [] as Awaited<ReturnType<typeof fetchMessage>>[]
      if (mode !== "prepend") {
        const users = new Set([
          ...page.session.filter((message) => message.role === "user").map((message) => message.id),
          ...(data.message[sessionID] ?? [])
            .filter((message) => {
              if (message.role !== "user") return false
              const item = optimistic.get(sessionID)?.get(message.id)
              return load.touchedMessages.has(message.id) && (!item || item.confirmedMessage === true)
            })
            .map((message) => message.id),
        ])
        const parentIDs = [
          ...new Set(
            page.session.flatMap((message) =>
              message.role === "assistant" && !users.has(message.parentID) ? [message.parentID] : [],
            ),
          ),
        ]
        for (const parentID of parentIDs) {
          if (generations.get(sessionID) !== active) break
          const parent = await fetchMessage(sessionID, parentID, () =>
            resetMessageLoad(sessionID, load, messageLoadBaseline(load, parentID)),
          ).catch((error) => {
            const cause = error instanceof Error && typeof error.cause === "object" ? error.cause : undefined
            if (cause && "status" in cause && cause.status === 404) {
              load.removedMessages.add(parentID)
              return
            }
            throw error
          })
          if (!parent) continue
          if (parent.message.role !== "user") throw new Error(`Assistant parent is not a user message: ${parentID}`)
          parents.push(parent)
        }
      }
      if (generations.get(sessionID) !== active) return
      const result =
        mode === "prepend"
          ? page
          : {
              ...page,
              session: merge(
                page.session,
                parents.map((parent) => parent.message),
              ).sort(compareMessages),
              part: merge(
                page.part,
                parents.map((parent) => ({ id: parent.message.id, part: parent.parts })),
              ),
            }
      const preserveUnfetched =
        mode === "prepend" ||
        (!result.complete && (!first || ((message: Message) => compareMessages(message, first) < 0)))
      applyMessagePage(
        sessionID,
        result,
        messageLoads.get(sessionID) === load ? load : undefined,
        preserveUnfetched,
        mode !== "prepend",
      )
      applied = true
    } finally {
      if (!applied && generations.get(sessionID) === active && messageLoads.get(sessionID) === load) {
        for (const messageID of load.orphanParents) {
          if (!orphanParts.get(sessionID)?.has(messageID)) continue
          setData(produce((draft) => deleteMessageParts(draft, messageID)))
          orphanParts.get(sessionID)?.delete(messageID)
        }
        if (orphanParts.get(sessionID)?.size === 0) orphanParts.delete(sessionID)
      }
      if (messageLoads.get(sessionID) === load) messageLoads.delete(sessionID)
      if (generations.get(sessionID) === active) setMeta("loading", sessionID, false)
    }
  }

  const sync = (sessionID: string, options?: { force?: boolean; messageLimit?: number }) => {
    if (lifetime.disposed) return Promise.resolve()
    touch(sessionID)
    const active = recovery.generation(sessionID)
    const read = () => ServerSessionRequests.runInflight(inflight, sessionID, async () => {
      const cached = data.message[sessionID] !== undefined && meta.limit[sessionID] !== undefined
      const dirty = historyRecovery.token(sessionID)
      if (cached && data.info[sessionID] && !options?.force && dirty === undefined) return
      // A rejected metadata read must not release ownership while history is still on the wire.
      const results = await Promise.allSettled([
        recovery.resolve(sessionID, options).catch((error: unknown) => {
          if (generations.get(sessionID) !== active && error instanceof DOMException && error.name === "AbortError") return
          throw error
        }),
        cached && !options?.force && dirty === undefined
          ? Promise.resolve()
          : loadMessages(sessionID, options?.messageLimit ?? meta.limit[sessionID] ?? initialMessagePageSize),
      ])
      const failure = results.find((result) => result.status === "rejected")
      if (failure?.status === "rejected") throw failure.reason
      if (generations.get(sessionID) === active) historyRecovery.complete(sessionID, dirty)
    })
    const pending = inflight.get(sessionID)
    if (!options?.force || !pending) return read()
    const queued = trailing.get(sessionID)
    if (queued?.predecessor === pending) return queued.task
    const next = () => lifetime.disposed || generations.get(sessionID) !== active ? undefined : read()
    const task = pending.then(next, next).finally(() => {
      if (trailing.get(sessionID)?.task === task) trailing.delete(sessionID)
    })
    trailing.set(sessionID, { predecessor: pending, task })
    return task
  }

  const historyRecovery = createHistoryRecovery({
    read: (sessionID) => sync(sessionID, { force: true }),
    owner: (sessionID) => generations.get(sessionID),
    changed: (sessionID, state) => setMeta("resync", sessionID, state),
    ...options.historyRecovery,
  })

  const prefetch = async (sessionID: string, limit: number) => {
    if (lifetime.disposed) return
    touch(sessionID)
    if (meta.resync[sessionID]) return sync(sessionID, { force: true })
    const active = recovery.generation(sessionID)
    await inflight.get(sessionID)
    if (lifetime.disposed || generations.get(sessionID) !== active) return
    if (
      Date.now() - (meta.at[sessionID] ?? 0) <= 15_000 &&
      (meta.complete[sessionID] || (data.message[sessionID]?.length ?? 0) >= limit)
    )
      return
    await ServerSessionRequests.runInflight(inflight, sessionID, () => loadMessages(sessionID, limit))
  }

  const projection = createServerSessionProjection({
    data,
    setData,
    sessionApi,
    optimistic,
    v2,
    messageLoads,
    pendingParts,
    orphanParts,
    generations,
    dropped,
    infoSeen,
    skipParts: SKIP_PARTS,
    recovery,
    historyRecovery,
    clearOptimistic,
    remember,
    statusChanged,
    setStatus,
    protectedSessions,
    touch,
    evict,
  })

  return {
    data,
    set: setData,
    setStatus,
    optimisticBusy,
    captureStatusChanges() {
      const read = { touched: new Set<string>(), removed: new Set<string>(), optimistic: new Set<string>() }
      if (!lifetime.disposed) statusReads.add(read)
      return {
        get touched() {
          // A refused optimistic send releases its lease before the snapshot arrives.
          return new Set([...read.touched, ...Array.from(read.optimistic).filter((id) => busyOwners.has(id))])
        },
        removed: read.removed,
        release: () => { statusReads.delete(read) },
      }
    },
    get: (sessionID: string) => data.info[sessionID],
    peek: (sessionID: string) => data.info[sessionID],
    remember,
    resolve: (sessionID: string, options?: { force?: boolean }) => recovery.resolve(sessionID, options),
    lineage: {
      peek: peekLineage,
      async resolve(sessionID: string) {
        const session = await recovery.resolve(sessionID)
        return { session, root: await rootSession(session, recovery.resolve) }
      },
    },
    sync,
    resync(sessionIDs: readonly string[]) {
      if (lifetime.disposed) return Promise.resolve()
      sessionIDs.forEach((sessionID) => recovery.generation(sessionID))
      return historyRecovery.mark(sessionIDs)
    },
    retryResync: historyRecovery.retry,
    resyncState: (sessionID: string) => meta.resync[sessionID],
    prefetch,
    shouldPrefetch(sessionID: string, limit: number) {
      if (meta.resync[sessionID]) return true
      if (data.message[sessionID] === undefined) return true
      if (Date.now() - (meta.at[sessionID] ?? 0) > 15_000) return true
      if (meta.complete[sessionID]) return false
      return (meta.limit[sessionID] ?? 0) <= limit
    },
    fresh(sessionID: string, ttl: number) {
      return !meta.resync[sessionID] && Date.now() - (meta.at[sessionID] ?? 0) <= ttl
    },
    optimistic: {
      add(input: { sessionID: string; message: Message; parts: Part[] }) {
        const parts = input.parts.filter((part) => !!part?.id && !SKIP_PARTS.has(part.type))
        const load = messageLoads.get(input.sessionID)
        if (load?.clearedMessageParts.has(input.message.id)) {
          const touched = load.touchedParts.get(input.message.id) ?? new Set<string>()
          parts.forEach((part) => touched.add(part.id))
          load.touchedParts.set(input.message.id, touched)
        }
        if (load) {
          load.removedMessages.delete(input.message.id)
          load.optimisticParts.set(input.message.id, new Set(parts.map((part) => part.id)))
        }
        const items = optimistic.get(input.sessionID)
        if (items) items.set(input.message.id, { ...input, parts, confirmedParts: [] })
        if (!items)
          optimistic.set(input.sessionID, new Map([[input.message.id, { ...input, parts, confirmedParts: [] }]]))
        setData("message", input.sessionID, (messages = []) => merge(messages, [input.message]).sort(compareMessages))
        setData("part", input.message.id, parts)
      },
      remove(input: { sessionID: string; messageID: string }) {
        const item = optimistic.get(input.sessionID)?.get(input.messageID)
        if (!item) return
        messageLoads.get(input.sessionID)?.optimisticParts.delete(input.messageID)
        clearOptimistic(input.sessionID, input.messageID)
        if (item.confirmedMessage) {
          const partIDs = new Set(item.parts.map((part) => part.id))
          setData(
            produce((draft) => {
              const parts = draft.part[input.messageID]
              if (!parts) return
              draft.part[input.messageID] = parts.filter((part) => !partIDs.has(part.id))
              if (draft.part[input.messageID]?.length === 0) delete draft.part[input.messageID]
            }),
          )
          return
        }
        setData("message", input.sessionID, (messages) => messages?.filter((message) => message.id !== input.messageID))
        setData(produce((draft) => deleteMessageParts(draft, input.messageID)))
      },
    },
    async todo(sessionID: string, request?: { force?: boolean }) {
      if (lifetime.disposed) return
      touch(sessionID)
      if (data.todo[sessionID] !== undefined && !request?.force) return
      return ServerSessionRequests.runInflight(inflightTodo, sessionID, () => {
        const active = recovery.generation(sessionID)
        const read = (): Promise<Todo[]> => options.todo(sessionID).then((todos) => [...todos])
        return (options.retry ?? retry)(read).then((todos) => {
          if (generations.get(sessionID) !== active) return
          setData("todo", sessionID, reconcile(todos, { key: "id" }))
        })
      })
    },
    history: {
      loaded: (sessionID: string) => meta.limit[sessionID] !== undefined && !meta.loading[sessionID],
      more: (sessionID: string) =>
        meta.limit[sessionID] !== undefined && !meta.complete[sessionID] && !!meta.cursor[sessionID],
      loading: (sessionID: string) => meta.loading[sessionID] ?? false,
      async loadMore(sessionID: string, count = historyMessagePageSize) {
        if (lifetime.disposed) return
        touch(sessionID)
        // Keep an explicit pagination request made while a refresh is loading; the cursor is checked again after it settles.
        if (meta.complete[sessionID] || !meta.cursor[sessionID]) return
        const active = recovery.generation(sessionID)
        await ServerSessionRequests.runInflight(inflightPagination, sessionID, async () => {
          // The initial page may already be visible while its sync still waits for session metadata.
          for (let pending = inflight.get(sessionID); pending; pending = inflight.get(sessionID)) {
            await pending.catch(() => undefined)
            if (lifetime.disposed || generations.get(sessionID) !== active) return
          }
          const cursor = meta.cursor[sessionID]
          if (meta.loading[sessionID] || meta.complete[sessionID] || !cursor) return
          await ServerSessionRequests.runInflight(inflight, sessionID, () =>
            loadMessages(sessionID, count, cursor, "prepend"),
          )
        })
      },
    },
    evict(sessionID: string) {
      historyRecovery.forget(sessionID)
      if (protectedSessions().has(sessionID)) return
      seen.delete(sessionID)
      evict([sessionID])
    },
    open: () => [...pinned.keys()],
    pin(sessionID: string) {
      pinned.set(sessionID, (pinned.get(sessionID) ?? 0) + 1)
      touch(sessionID)
    },
    unpin(sessionID: string) {
      const count = pinned.get(sessionID) ?? 0
      void (count > 1 ? pinned.set(sessionID, count - 1) : pinned.delete(sessionID))
    },
    apply: projection.apply,
    applyV2: projection.applyV2,
    transcript: projection.transcript,
  }
}

export type ServerSession = ReturnType<typeof createServerSession>
