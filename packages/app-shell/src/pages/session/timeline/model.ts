import type { Message, SnapshotFileDiff, UserMessage } from "@/v2-wire"

import { createEffect, createMemo, createResource, onCleanup, untrack, type Accessor } from "solid-js"
import { useServerSDK } from "@/context/server-sdk"
import { useServerSync } from "@/context/server-sync"
import { useSync } from "@/context/sync"
import { same } from "@/utils/same"
import { turnDiffsOf } from "./turn-diffs"

const emptyUserMessages: UserMessage[] = []
const sessionFreshness = 15_000

export function createTimelineModel(input: {
  sessionID: Accessor<string | undefined>
  revertMessageID: Accessor<string | undefined>
}) {
  const serverSDK = useServerSDK()
  const serverSync = useServerSync()
  const sync = useSync()
  let refreshFrame: number | undefined
  let refreshTimer: number | undefined

  const [resource, { refetch }] = createResource(
    () => input.sessionID(),
    (id, request) => {
      clearRefresh()
      if (!id) return
      const session = serverSync().session
      if (request.refetching) return sync().session.sync(id, { force: true })
      if (
        session.data.message[id] === undefined ||
        !session.get(id) ||
        !session.history.loaded(id) ||
        session.resyncState(id)
      ) {
        return sync().session.sync(id)
      }

      // A warm tab already has a settled transcript. Avoid suspending its route transition on a no-op Promise.
      if (session.fresh(id, sessionFreshness)) return
      refreshFrame = requestAnimationFrame(() => {
        refreshFrame = undefined
        refreshTimer = window.setTimeout(() => {
          refreshTimer = undefined
          if (input.sessionID() !== id || serverSync().session !== session) return
          untrack(() => {
            if (!session.fresh(id, sessionFreshness)) void sync().session.sync(id, { force: true })
          })
        }, 0)
      })
    },
  )
  const projection = createMemo(() => {
    const id = input.sessionID()
    if (!id) return { ready: true, messages: [] }
    const session = serverSync().session
    const loading = session.history.loading(id)
    const current = session.data.message[id]
    // History reconciles the store array in place. Snapshot membership when a page settles so
    // the row index sees appended messages while existing turns keep their object identities.
    return { ready: isTimelineReady(current, loading), messages: current?.slice() ?? [] }
  })
  const messages = createMemo(() => projection().messages, [] as Message[], { equals: same })
  const ready = createMemo(() => projection().ready)
  const userMessages = createMemo(() => selectUserMessages(messages()), emptyUserMessages, { equals: same })
  const visibleUserMessages = createMemo(
    () => {
      return selectVisibleUserMessages(userMessages(), input.revertMessageID())
    },
    emptyUserMessages,
    { equals: same },
  )
  // Kept per server so a remounted timeline reuses the diffs it already fetched.
  const turnDiffs = createMemo(() => {
    const server = serverSDK()
    return turnDiffsOf(server, (sessionID, messageID) =>
      server.orchestra.sessions.diff({ sessionID, messageID }).then((files) =>
        files.map((file): SnapshotFileDiff => ({
          file: file.path,
          patch: file.patch,
          additions: file.additions,
          deletions: file.deletions,
          status: file.status,
        })),
      ),
    )
  })
  createEffect(() => {
    const id = input.sessionID()
    if (!id) return
    turnDiffs().sync({
      sessionID: id,
      users: userMessages(),
      running: (sync().data.session_status[id]?.type ?? "idle") !== "idle",
    })
  })
  const more = createMemo(() => {
    const id = input.sessionID()
    return id ? sync().session.history.more(id) : false
  })
  const loading = createMemo(() => {
    const id = input.sessionID()
    return id ? sync().session.history.loading(id) : false
  })
  const loadOlder = async (options?: { before?: () => void; after?: (done: boolean) => void }) => {
    return loadOlderTimeline({
      sessionID: input.sessionID,
      more,
      loading,
      loadMore: (sessionID) => sync().session.history.loadMore(sessionID),
      before: options?.before,
      after: options?.after,
    })
  }

  onCleanup(clearRefresh)

  return {
    history: { loadOlder, loading, more },
    lastUserMessage: createMemo(() => visibleUserMessages().at(-1)),
    messages,
    ready,
    resource,
    refetch,
    turnDiffs: (messageID: string) => turnDiffs().files(messageID),
    userMessages,
    visibleUserMessages,
  }

  function clearRefresh() {
    if (refreshFrame !== undefined) cancelAnimationFrame(refreshFrame)
    if (refreshTimer !== undefined) window.clearTimeout(refreshTimer)
    refreshFrame = undefined
    refreshTimer = undefined
  }
}

export function selectUserMessages(messages: Message[]) {
  return messages.filter((message): message is UserMessage => message.role === "user")
}

export function isTimelineReady(messages: Message[] | undefined, loading: boolean) {
  // An empty projection already in the store stays rendered during a refresh; unmounting it would drop
  // in-progress UI (e.g. an open menu) on every background reload of an empty session.
  return messages !== undefined && (messages.length === 0 || messages.some((message) => message.role === "user") || !loading)
}

export function selectVisibleUserMessages(messages: UserMessage[], revertMessageID?: string) {
  if (!revertMessageID) return messages
  const boundary = messages.findIndex((message) => message.id === revertMessageID)
  return boundary < 0 ? messages : messages.slice(0, boundary)
}

export async function loadOlderTimeline(input: {
  sessionID: Accessor<string | undefined>
  more: Accessor<boolean>
  loading: Accessor<boolean>
  loadMore: (sessionID: string) => Promise<void>
  before?: () => void
  after?: (done: boolean) => void
}) {
  const id = input.sessionID()
  if (!id || !input.more() || input.loading()) return

  input.before?.()
  await input.loadMore(id).catch((error) => {
    if (input.sessionID() === id) input.after?.(true)
    throw error
  })
  if (input.sessionID() !== id) return
  input.after?.(true)
}
