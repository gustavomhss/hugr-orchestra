import { Binary } from "@orchestra/core/util/binary"
import type { SessionMessageInfo } from "@/session-types"
import type { PermissionRequest, PermissionV2Request, QuestionRequest } from "@/v2-types"
import type { Message, Part, SessionStatus, Todo } from "@/v2-wire"
import { batch } from "solid-js"
import { produce, reconcile, type SetStoreFunction } from "solid-js/store"
import { message as cleanMessage } from "@/utils/diffs"
import { decodeSessionLifecycleEvent, decodeSessionManagementEvent, renameSession, type AppSession } from "@/utils/session"
import { compareMessages, messageKey, normalizeSessionMessages, sameValue } from "@/utils/session-message"
import { normalizePermissionRequest } from "./global-sync/utils"
import type { ServerCurrentEvent } from "./server-sdk"
import type { ServerSessionRequests } from "./server-session-requests"
import { merge, wireMessageSource, type OptimisticItem } from "./server-session-pages"
import { projectionTargets, touchedIndexes, type createV2SessionReducer, type V2SessionReduction } from "./server-session-v2-reducer"
import { executionStatus, sessionSelection, sessionUsage } from "./server-event-native"
import { keepTranscript } from "./server-session-transcript"
import { eventSessionID, projectSessionManagementEvent } from "./session-management-state"
import type { createSessionRecovery } from "./session-recovery"
import type { createHistoryRecovery } from "./session-history-recovery"

type ProjectionStore = {
  info: Record<string, AppSession | undefined>
  session_status: Record<string, SessionStatus>
  todo: Record<string, Todo[]>
  permission: Record<string, PermissionRequest[]>
  question: Record<string, QuestionRequest[]>
  message: Record<string, Message[]>
  session_message: Record<string, SessionMessageInfo[]>
  part: Record<string, Part[]>
  session_working(id: string): boolean
}

// The facade owns the store, load markers and recovery generations; projection reuses those exact references.
export function createServerSessionProjection(input: {
  data: ProjectionStore
  setData: SetStoreFunction<ProjectionStore>
  sessionApi: Pick<ServerSessionRequests.SessionApi, "message">
  optimistic: Map<string, Map<string, OptimisticItem>>
  v2: ReturnType<typeof createV2SessionReducer>
  messageLoads: Map<string, ServerSessionRequests.MessageLoadState>
  pendingParts: Map<string, Map<string, Set<string>>>
  orphanParts: Map<string, Set<string>>
  generations: Map<string, object>
  dropped: Set<string>
  infoSeen: Set<string>
  skipParts: ReadonlySet<string>
  recovery: Pick<ReturnType<typeof createSessionRecovery>, "generation" | "resolve" | "supersede" | "forget" | "applyPolicy">
  historyRecovery: Pick<ReturnType<typeof createHistoryRecovery>, "forget">
  clearOptimistic: (sessionID: string, messageID?: string) => void
  remember: (session: AppSession) => AppSession
  statusChanged: (sessionID: string, removed?: boolean) => void
  setStatus: (sessionID: string, status: SessionStatus) => void
  protectedSessions: () => Set<string>
  touch: (sessionID: string) => void
  evict: (sessionIDs: string[]) => void
}) {
  const data = input.data
  const setData = input.setData
  const sessionApi = input.sessionApi
  const optimistic = input.optimistic
  const v2 = input.v2
  const messageLoads = input.messageLoads
  const pendingParts = input.pendingParts
  const orphanParts = input.orphanParts
  const generations = input.generations
  const dropped = input.dropped
  const infoSeen = input.infoSeen
  const SKIP_PARTS = input.skipParts
  const recovery = input.recovery
  const historyRecovery = input.historyRecovery
  const clearOptimistic = input.clearOptimistic
  const remember = input.remember
  const statusChanged = input.statusChanged
  const setStatus = input.setStatus
  const protectedSessions = input.protectedSessions
  const touch = input.touch
  const evict = input.evict

  const indexWireMessage = (message: Message) => {
    // `${id}:assistant` is a projection of a shell or compaction, not a session_message row.
    // Writing it back makes the next normalize treat it as a real assistant and wipe the summary.
    if (message.id.endsWith(":assistant")) return
    const current = data.session_message[message.sessionID] ?? []
    // Live traffic targets the newest message, so search from the end.
    if (current.findLast((item) => item.id === message.id)) return
    setData(
      "session_message",
      message.sessionID,
      reconcile([...current, ...wireMessageSource([{ info: message, parts: [] }])]),
    )
  }

  const clearOptimisticPart = (sessionID: string, messageID: string, partID: string) => {
    const items = optimistic.get(sessionID)
    const item = items?.get(messageID)
    if (!items || !item) return
    const parts = item.parts.filter((part) => part.id !== partID)
    const confirmedParts = item.confirmedParts?.filter((part) => part.id !== partID)
    if (parts.length === 0) {
      clearOptimistic(sessionID, messageID)
      return
    }
    items.set(messageID, { ...item, parts, confirmedParts, confirmedMessage: true })
  }

  const confirmOptimisticPart = (sessionID: string, messageID: string, part: Part) => {
    const items = optimistic.get(sessionID)
    const item = items?.get(messageID)
    if (!items || !item) return
    const parts = item.parts.filter((value) => value.id !== part.id)
    if (parts.length === 0) {
      clearOptimistic(sessionID, messageID)
      return
    }
    items.set(messageID, {
      ...item,
      parts,
      confirmedParts: merge(item.confirmedParts ?? [], [part]),
      confirmedMessage: true,
    })
  }

  const trackPartChange = (sessionID: string, messageID: string, partID: string) => {
    const load = messageLoads.get(sessionID)
    if (!load) return
    // A part event keeps an existing parent when the fetched page omits it without overriding fetched metadata.
    const messages = data.message[sessionID]
    if (messages?.some((message) => message.id === messageID)) load.retainedMessages.add(messageID)
    const parts = load.touchedParts.get(messageID)
    if (parts) {
      parts.add(partID)
      return
    }
    load.touchedParts.set(messageID, new Set([partID]))
  }

  // Transcript store writes: projectV2 maps each touched V2 message onto these view-model rows.
  const transcript = {
    putMessage(message: Message) {
      const info = cleanMessage(message)
      indexWireMessage(info)
      const load = messageLoads.get(info.sessionID)
      load?.touchedMessages.add(info.id)
      load?.removedMessages.delete(info.id)
      const items = optimistic.get(info.sessionID)
      const item = items?.get(info.id)
      if (items && item) {
        if (item.parts.length === 0) clearOptimistic(info.sessionID, info.id)
        if (item.parts.length > 0) items.set(info.id, { ...item, confirmedMessage: true })
      }
      const orphans = orphanParts.get(info.sessionID)
      orphans?.delete(info.id)
      if (orphans?.size === 0) orphanParts.delete(info.sessionID)
      const messages = data.message[info.sessionID]
      if (!messages) {
        setData("message", info.sessionID, [info])
        return
      }
      const result = Binary.search(messages, messageKey(info), messageKey)
      if (result.found) setData("message", info.sessionID, result.index, reconcile(info))
      if (!result.found)
        setData("message", info.sessionID, (value = []) => {
          const next = value.slice()
          next.splice(result.index, 0, info)
          return next
        })
    },
    putPart(part: Part) {
      if (SKIP_PARTS.has(part.type)) return
      const messages = data.message[part.sessionID]
      const load = messageLoads.get(part.sessionID)
      const missing = !messages?.findLast((message) => message.id === part.messageID)
      // Outside a page load, accepting a part without its ordered parent event would create an unbounded orphan.
      if (missing && (!load || load.clearedMessageParts.has(part.messageID))) return
      if (missing) {
        const orphans = orphanParts.get(part.sessionID) ?? new Set<string>()
        orphans.add(part.messageID)
        orphanParts.set(part.sessionID, orphans)
        load?.orphanParents.add(part.messageID)
      }
      const removed = load?.removedParts.get(part.messageID)
      removed?.delete(part.id)
      if (removed?.size === 0) load?.removedParts.delete(part.messageID)
      const pending = pendingParts.get(part.sessionID)?.get(part.messageID)
      pending?.delete(part.id)
      if (pending?.size === 0) pendingParts.get(part.sessionID)?.delete(part.messageID)
      if (pendingParts.get(part.sessionID)?.size === 0) pendingParts.delete(part.sessionID)
      const optimistic = load?.optimisticParts.get(part.messageID)
      optimistic?.delete(part.id)
      if (optimistic?.size === 0) load?.optimisticParts.delete(part.messageID)
      trackPartChange(part.sessionID, part.messageID, part.id)
      confirmOptimisticPart(part.sessionID, part.messageID, part)
      const parts = data.part[part.messageID]
      if (!parts) {
        setData("part", part.messageID, [part])
        return
      }
      const index = parts.findIndex((item) => item.id === part.id)
      if (index >= 0) setData("part", part.messageID, index, reconcile(part))
      if (index < 0) setData("part", part.messageID, (value = []) => [...value, part])
    },
    dropPart(props: { sessionID: string; messageID: string; partID: string }) {
      // Part removal is event-only on the server, so its tombstone lasts until a later update or eviction.
      const pending = pendingParts.get(props.sessionID) ?? new Map<string, Set<string>>()
      const parts = pending.get(props.messageID) ?? new Set<string>()
      parts.add(props.partID)
      pending.set(props.messageID, parts)
      pendingParts.set(props.sessionID, pending)
      const load = messageLoads.get(props.sessionID)
      if (load) {
        const parts = load.removedParts.get(props.messageID) ?? new Set<string>()
        parts.add(props.partID)
        load.removedParts.set(props.messageID, parts)
        const optimistic = load.optimisticParts.get(props.messageID)
        optimistic?.delete(props.partID)
        if (optimistic?.size === 0) load.optimisticParts.delete(props.messageID)
      }
      trackPartChange(props.sessionID, props.messageID, props.partID)
      clearOptimisticPart(props.sessionID, props.messageID, props.partID)
      setData(
        produce((draft) => {
          const parts = draft.part[props.messageID]
          if (!parts) return
          const index = parts.findIndex((part) => part.id === props.partID)
          if (index >= 0) parts.splice(index, 1)
          if (parts.length === 0) delete draft.part[props.messageID]
        }),
      )
    },
  }

  // Incremental: only touched source rows are written and normalized, and an equal stored part is not rewritten.
  const projectV2 = (reduction: V2SessionReduction) => {
    reduction.touched.forEach((messageID) => messageLoads.get(reduction.sessionID)?.touchedSource.add(messageID))
    const indexes = touchedIndexes(data.session_message[reduction.sessionID], reduction)
    if (!indexes) setData("session_message", reduction.sessionID, reconcile(reduction.messages))
    indexes?.forEach((index) => setData("session_message", reduction.sessionID, index, reconcile(reduction.messages[index]!)))
    if (reduction.touched.length === 0) return

    const touched = projectionTargets(reduction.messages, reduction.touched)
    const normalized = normalizeSessionMessages(reduction.sessionID, reduction.messages, touched)
    batch(() => {
      normalized.messages.forEach((message) => transcript.putMessage(message))
      for (const messageID of touched) {
        const next = normalized.parts.get(messageID) ?? []
        const nextIDs = new Set(next.map((part) => part.id))
        for (const part of next) {
          if (!partChanged(reduction.sessionID, part)) continue
          transcript.putPart(part)
        }
        for (const part of data.part[messageID] ?? []) {
          if (nextIDs.has(part.id)) continue
          transcript.dropPart({ sessionID: reduction.sessionID, messageID, partID: part.id })
        }
        // Updates append parts they have not seen, so put the message back in the server's content order.
        const order = new Map(next.map((part, index) => [part.id, index]))
        const rank = (part: Part) => order.get(part.id) ?? order.size
        const parts = data.part[messageID]
        if (parts?.some((part, index) => index > 0 && rank(parts[index - 1]!) > rank(part)))
          setData("part", messageID, parts.toSorted((a, b) => rank(a) - rank(b)))
      }
    })
  }

  // A part may be skipped only when writing it would change nothing: the store holds an equal one and no load,
  // optimistic input or removal marker is waiting on this part event.
  const partChanged = (sessionID: string, part: Part) =>
    messageLoads.has(sessionID) ||
    optimistic.get(sessionID)?.has(part.messageID) ||
    pendingParts.get(sessionID)?.get(part.messageID)?.has(part.id) ||
    !sameValue(data.part[part.messageID]?.find((item) => item.id === part.id), part)

  const hydrateV2Message = (sessionID: string, messageID: string) => {
    const active = recovery.generation(sessionID)
    void sessionApi
      .message({ sessionID, messageID })
      .then((message) => {
        if (generations.get(sessionID) !== active) return
        const current = data.session_message[sessionID] ?? []
        const messages = [...current.filter((item) => item.id !== message.id), message].sort(compareMessages)
        projectV2({ sessionID, messages, touched: [message.id], replace: true })
      })
      .catch(() => {})
  }

  const applyV2 = (event: ServerCurrentEvent) => {
    const eventType: string = event.type
    if (eventType === "session.next.subagent.models.changed") return
    if (!("data" in event) || !("sessionID" in event.data) || typeof event.data.sessionID !== "string") return
    const sessionID = event.data.sessionID
    const status = executionStatus(event)
    const reduction = v2.reduce(data.session_message[sessionID] ?? [], event)
    const loaded = data.session_message[sessionID] !== undefined
    if (reduction && keepTranscript(dropped, sessionID, status, dropped.has(sessionID) && !loaded && status !== "busy" && protectedSessions().has(sessionID), loaded)) {
      dropped.delete(sessionID)
      projectV2(reduction)
      if (reduction.missing) hydrateV2Message(sessionID, reduction.missing)
    }

    const info = data.info[sessionID]
    if (event.type === "session.agent.selected" || event.type === "session.model.selected" || event.type === "session.moved")
      recovery.supersede(sessionID)
    if (event.type === "session.moved" && info)
      remember({
        ...info,
        projectID: event.data.projectID ?? info.projectID,
        workspaceID: event.data.location.workspaceID,
        directory: event.data.location.directory,
        path: event.data.subpath,
        time: { ...info.time, updated: event.created },
      })
    const usage = info && (sessionSelection(info, event) ?? sessionUsage(info, event))
    if (usage) remember(usage)
    if (status || event.type === "session.retry.scheduled") statusChanged(sessionID)
    if (status) setStatus(sessionID, { type: status })
    if (event.type === "session.retry.scheduled")
      setStatus(sessionID, {
        type: "retry",
        attempt: event.data.attempt,
        message: event.data.error.message,
        next: event.data.at,
      })
    if (
      event.type === "session.revert.staged" ||
      event.type === "session.revert.cleared" ||
      event.type === "session.revert.committed"
    )
      void recovery.resolve(sessionID, { force: true }).catch(() => {})
  }

  const apply = (event: { type: string; properties?: unknown; current?: unknown }) => {
    const eventID = eventSessionID(event)
    if (eventID) {
      touch(eventID)
      if (
        !data.info[eventID] &&
        event.type !== "session.next.created" &&
        event.type !== "session.next.deleted" &&
        event.type !== "session.next.subagent.models.changed" &&
        event.type !== "session.next.archive.changed"
      )
        void recovery.resolve(eventID).catch(() => {})
    }
    switch (event.type) {
      case "session.next.subagent.models.changed":
        return recovery.applyPolicy(event)
      case "session.next.archive.changed": {
        const decoded = decodeSessionManagementEvent(event)
        if (!decoded) return
        const sessionID = decoded.properties.sessionID
        const active = recovery.generation(sessionID)
        return projectSessionManagementEvent(
          decoded,
          sessionID,
          data.info,
          remember,
          recovery.resolve,
          () => generations.get(sessionID) === active,
        )
      }
      case "session.next.created": {
        const decoded = decodeSessionLifecycleEvent(event)
        if (decoded?.type === "created") remember(decoded.info)
        return
      }
      case "session.next.renamed": {
        const decoded = decodeSessionLifecycleEvent(event)
        if (decoded?.type !== "renamed") return
        const info = data.info[decoded.sessionID]
        // A rename carries only the title; the guard above reads an unknown Session whole instead.
        if (info) remember(renameSession(info, decoded.title, decoded.timestamp))
        return
      }
      case "session.next.deleted": {
        const decoded = decodeSessionLifecycleEvent(event)
        if (decoded?.type !== "deleted") return
        statusChanged(decoded.sessionID, true)
        historyRecovery.forget(decoded.sessionID)
        recovery.forget(decoded.sessionID)
        infoSeen.delete(decoded.sessionID)
        setData(
          "info",
          produce((draft) => void delete draft[decoded.sessionID]),
        )
        evict([decoded.sessionID])
        return
      }
      case "todo.updated": {
        const props = event.properties as { sessionID: string; todos: Todo[] }
        setData("todo", props.sessionID, reconcile(props.todos, { key: "id" }))
        return
      }
      case "permission.v2.asked": {
        const permission = normalizePermissionRequest(event.properties as PermissionV2Request)
        const permissions = data.permission[permission.sessionID]
        if (!permissions) {
          setData("permission", permission.sessionID, [permission])
          return
        }
        const result = Binary.search(permissions, permission.id, (item) => item.id)
        if (result.found) setData("permission", permission.sessionID, result.index, reconcile(permission))
        if (!result.found)
          setData(
            "permission",
            permission.sessionID,
            produce((draft) => void draft.splice(result.index, 0, permission)),
          )
        return
      }
      case "permission.v2.replied": {
        const props = event.properties as { sessionID: string; requestID: string }
        setData(
          "permission",
          props.sessionID,
          produce((draft) => {
            if (!draft) return
            const result = Binary.search(draft, props.requestID, (item) => item.id)
            if (result.found) draft.splice(result.index, 1)
          }),
        )
        return
      }
      case "question.v2.asked": {
        const question = event.properties as QuestionRequest
        const questions = data.question[question.sessionID]
        if (!questions) {
          setData("question", question.sessionID, [question])
          return
        }
        const result = Binary.search(questions, question.id, (item) => item.id)
        if (result.found) setData("question", question.sessionID, result.index, reconcile(question))
        if (!result.found)
          setData(
            "question",
            question.sessionID,
            produce((draft) => void draft.splice(result.index, 0, question)),
          )
        return
      }
      case "question.v2.replied":
      case "question.v2.rejected": {
        const props = event.properties as { sessionID: string; requestID: string }
        setData(
          "question",
          props.sessionID,
          produce((draft) => {
            if (!draft) return
            const result = Binary.search(draft, props.requestID, (item) => item.id)
            if (result.found) draft.splice(result.index, 1)
          }),
        )
      }
    }
  }

  return { apply, applyV2, transcript }
}
