import { batch, createMemo, onCleanup, type Accessor } from "solid-js"
import { unwrap } from "solid-js/store"
import { useMutation } from "@tanstack/solid-query"
import type { useLocal } from "@/context/local"
import { isPromptEqual, type usePrompt } from "@/context/prompt"
import type { DirectorySDK, useSDK } from "@/context/sdk"
import type { ServerSDK, useServerSDK } from "@/context/server-sdk"
import type { useServerSync } from "@/context/server-sync"
import type { useSettings } from "@/context/settings"
import type { useSync } from "@/context/sync"
import type { FollowupDraft } from "@/components/prompt-input/submit"
import { createSubmissionOwner } from "@/components/prompt-input/submission-policy"
import { type QueuedPrompt, type createQueuedPromptStore, queuedPromptPayload, queuedPromptSources } from "@/components/prompt-input/queued-prompt"
import { modelExecutionReasonKey } from "@/i18n/frontend-recovery"
import type { sessionRecoveryLanguage } from "@/i18n/session-recovery"
import { Identifier } from "@/utils/id"
import { extractPromptFromParts } from "@/utils/prompt"
import type { AppSession } from "@/utils/session"
import { showToast } from "@/utils/toast"
import type { UserMessage } from "@/v2-wire"
import type { createSessionOwnership } from "../session-ownership"
import type { SessionComposerController } from "./session-composer-state"

type SessionScope = {
  params: { readonly id?: string }
  sdk: ReturnType<typeof useSDK>
  serverSDK: ReturnType<typeof useServerSDK>
  info: () => AppSession | undefined
}

type FollowupItem = QueuedPrompt
const emptyFollowups: FollowupItem[] = []

type FollowupBinding = {
  server: ServerSDK
  sdk: DirectorySDK
  credentials: string
  scope: DirectorySDK["scope"]
  directory: DirectorySDK["directory"]
  sessionID: SessionScope["params"]["id"]
  client: DirectorySDK["orchestra"]
  api: DirectorySDK["api"]
  sessionDirectory: AppSession["directory"] | undefined
  workspaceID: AppSession["workspaceID"]
}

type SessionActionOwners = {
  followupBaseOwnership: ReturnType<typeof createSubmissionOwner<FollowupBinding & { active: boolean }>>
  followupOwnership: ReturnType<typeof createSubmissionOwner<FollowupBinding & {
    epoch: number
    policyEpoch: number | undefined
    context: ReturnType<ReturnType<typeof useLocal>["model"]["execution"]["context"]>
    policyVersion: number
  }>>
  queuedItemOwner: Accessor<Map<string, { item: QueuedPrompt; fingerprint: string; token: AbortController }>>
}

// Prepared before Page observers so edit/remove/reinsert invalidates the same queued-item generation.
export function createSessionActionOwners(input: SessionScope & {
  local: ReturnType<typeof useLocal>
  followup: ReturnType<typeof createQueuedPromptStore>[0]
}): SessionActionOwners {
  const params = input.params
  const sdk = input.sdk
  const serverSDK = input.serverSDK
  const info = input.info
  const local = input.local
  const followup = input.followup
  const followupBaseOwnership = createSubmissionOwner(() => ({
    server: serverSDK(),
    sdk: sdk(),
    credentials: JSON.stringify(serverSDK().server.http),
    scope: sdk().scope,
    directory: sdk().directory,
    sessionID: params.id,
    client: sdk().orchestra,
    api: sdk().api,
    sessionDirectory: info()?.directory,
    workspaceID: info()?.workspaceID,
    active: serverSDK().transportCurrent?.() !== false && sdk().transportCurrent?.() !== false,
  }))
  const followupOwnership = createSubmissionOwner(() => ({
    server: serverSDK(),
    sdk: sdk(),
    credentials: JSON.stringify(serverSDK().server.http),
    scope: sdk().scope,
    directory: sdk().directory,
    sessionID: params.id,
    client: sdk().orchestra,
    api: sdk().api,
    sessionDirectory: info()?.directory,
    workspaceID: info()?.workspaceID,
    epoch: serverSDK().connectionEpoch?.() ?? 0,
    policyEpoch: serverSDK().modelExecutionPolicyEpoch?.(),
    context: local.model.execution.context(),
    policyVersion: params.id ? (serverSDK().sessionManagement.subagentModelsWriteVersion?.(params.id) ?? 0) : 0,
  }))
  const queuedItemOwner = (() => {
    const entries = new Map<string, { item: QueuedPrompt; fingerprint: string; token: AbortController }>()
    onCleanup(() => {
      const tokens = [...entries.values()].map((entry) => entry.token)
      entries.clear()
      tokens.forEach((token) => token.abort())
    })
    return createMemo(() => {
      const present = new Set<string>()
      Object.entries(followup.items).forEach(([sessionID, items]) =>
        items?.forEach((item) => {
          const key = JSON.stringify([sessionID, item.id])
          present.add(key)
          const fingerprint = JSON.stringify(item)
          const previous = entries.get(key)
          if (previous?.item === item && previous.fingerprint === fingerprint) return
          entries.set(key, { item, fingerprint, token: new AbortController() })
          previous?.token.abort()
        }),
      )
      entries.forEach((value, key) => {
        if (!present.has(key)) {
          entries.delete(key)
          value.token.abort()
        }
      })
      return entries
    })
  })()
  return { followupBaseOwnership, followupOwnership, queuedItemOwner }
}

// Constructed at Page's original mutation boundary, under the existing Solid/Query owner.
export function createSessionActions(input: SessionScope & {
  ownership: ReturnType<typeof createSessionActionOwners>
  followup: ReturnType<typeof createQueuedPromptStore>[0]
  setFollowup: ReturnType<typeof createQueuedPromptStore>[1]
  sync: ReturnType<typeof useSync>
  serverSync: ReturnType<typeof useServerSync>
  language: ReturnType<typeof sessionRecoveryLanguage>
  prompt: ReturnType<typeof usePrompt>
  settings: ReturnType<typeof useSettings>
  sessionOwnership: ReturnType<typeof createSessionOwnership>
  composer: Pick<SessionComposerController, "blocked">
  isChildSession: () => boolean
  revertMessageID: () => string | undefined
  userMessages: () => readonly UserMessage[]
  resumeScroll: () => void
  busy: (sessionID: string) => boolean
  fail: (error: unknown) => void
  sendFollowupDraft: typeof import("@/components/prompt-input/submit").sendFollowupDraft
}) {
  const params = input.params
  const sdk = input.sdk
  const serverSDK = input.serverSDK
  const info = input.info
  const followup = input.followup
  const setFollowup = input.setFollowup
  const sync = input.sync
  const serverSync = input.serverSync
  const language = input.language
  const prompt = input.prompt
  const settings = input.settings
  const sessionOwnership = input.sessionOwnership
  const composer = input.composer
  const isChildSession = input.isChildSession
  const revertMessageID = input.revertMessageID
  const userMessages = input.userMessages
  const resumeScroll = input.resumeScroll
  const busy = input.busy
  const fail = input.fail
  const sendFollowupDraft = input.sendFollowupDraft
  const followupBaseOwnership = input.ownership.followupBaseOwnership
  const followupOwnership = input.ownership.followupOwnership
  const queuedItemOwner = input.ownership.queuedItemOwner

  const draft = (id: string) =>
    extractPromptFromParts(sync().data.part[id] ?? [], {
      directory: sdk().directory,
      attachmentName: language.t("common.attachment"),
    })

  const line = (id: string) => {
    const text = draft(id)
      .map((part) => (part.type === "image" ? `[image:${part.filename}]` : part.content))
      .join("")
      .replace(/\s+/g, " ")
      .trim()
    if (text) return text
    return `[${language.t("common.attachment")}]`
  }

  // Text the user typed must survive a revert. A prompt still equal to the reverted message
  // was put there by the last revert and may be replaced.
  const typedPrompt = () => {
    const id = revertMessageID()
    if (!prompt.dirty()) return false
    if (!id) return true
    return !isPromptEqual(prompt.current(), draft(id))
  }

  const draftKept = () =>
    showToast({
      title: language.t("orchestra.chat.revert.draftKept.title"),
      description: language.t("orchestra.chat.revert.draftKept.description"),
    })

  const merge = (next: NonNullable<ReturnType<typeof info>>, target = sync()) => target.session.remember(next)

  const roll = (sessionID: string, next: NonNullable<ReturnType<typeof info>>["revert"], target = sync()) => {
    const session = target.session.get(sessionID)
    if (!session) return
    target.session.remember({ ...session, revert: next })
  }

  const queuedFollowups = createMemo(() => {
    const id = params.id
    if (!id) return emptyFollowups
    return followup.items[id] ?? emptyFollowups
  })

  const editingFollowup = createMemo(() => {
    const id = params.id
    if (!id) return
    return followup.edit[id]
  })

  const followupMutation = useMutation(() => ({
    mutationFn: async (input: { sessionID: string; id: string; manual?: boolean }) => {
      const owner = sessionOwnership.capture()
      const base = followupBaseOwnership.capture()
      const binding = followupOwnership.capture()
      const directorySDK = sdk()
      const server = serverSDK()
      const directorySync = sync()
      const state = serverSync()
      const sessionID = params.id
      const directory = info()?.directory ?? directorySDK.directory
      const workspaceID = info()?.workspaceID
      const credentials = JSON.stringify(server.server.http)
      const item = (followup.items[input.sessionID] ?? []).find((entry) => entry.id === input.id)
      if (!item) return
      const capturedItem = unwrap(item)
      const draft = structuredClone(capturedItem)
      const identity = JSON.stringify([input.sessionID, input.id])
      const itemOwner = queuedItemOwner().get(identity)?.token
      if (!itemOwner) return
      const policyVersion = server.sessionManagement.subagentModelsWriteVersion?.(input.sessionID) ?? 0
      const baseCurrent = () =>
        owner.current() &&
        base.current() &&
        serverSDK() === server &&
        sdk().scope === directorySDK.scope &&
        server.transportCurrent?.() !== false &&
        directorySDK.transportCurrent?.() !== false &&
        sdk().directory === directorySDK.directory &&
        params.id === sessionID &&
        (info()?.directory ?? directorySDK.directory) === directory &&
        info()?.workspaceID === workspaceID &&
        sdk().orchestra === directorySDK.orchestra &&
        sdk().api === directorySDK.api &&
        JSON.stringify(server.server.http) === credentials
      const itemCurrent = () => queuedItemOwner().get(identity)?.token === itemOwner
      const current = () =>
        baseCurrent() &&
        binding.current() &&
        itemCurrent() &&
        (server.sessionManagement.subagentModelsWriteVersion?.(input.sessionID) ?? 0) === policyVersion

      if (input.manual) setFollowup("paused", input.sessionID, undefined)
      setFollowup("failed", input.sessionID, undefined)

      const ok = await sendFollowupDraft({
        api: directorySDK.api.session,
        sync: directorySync,
        serverSync: state,
        draft,
        signal: AbortSignal.any([base.signal, binding.signal, itemOwner.signal]),
        admissionSignal: AbortSignal.any([base.signal, itemOwner.signal]),
        onUnavailable: (reason) => showToast({ title: language.t(modelExecutionReasonKey(reason)) }),
        optimisticBusy: item.sessionDirectory === directorySDK.directory,
        deliberate: input.manual === true,
        currentSource: {
          serverScopeKey: directorySDK.scope,
          directory,
          workspaceID,
          sessionID,
          management: server.sessionManagement,
          current,
        },
      }).catch((err) => {
        if (current()) setFollowup("failed", input.sessionID, input.id)
        fail(err)
        return false
      })
      if (ok === false && current()) setFollowup("failed", input.sessionID, input.id)
      if (!ok) return

      if (!baseCurrent() || !itemCurrent()) return
      if (draft.source) queuedPromptSources.release(draft.source)
      if (!baseCurrent() || !itemCurrent()) return
      setFollowup("items", input.sessionID, (items) => (items ?? []).filter((entry) => entry !== capturedItem))
      if (input.manual) owner.run(resumeScroll)
    },
  }))

  const followupBusy = (sessionID: string) =>
    followupMutation.isPending && followupMutation.variables?.sessionID === sessionID

  const sendingFollowup = createMemo(() => {
    const id = params.id
    if (!id) return
    if (!followupBusy(id)) return
    return followupMutation.variables?.id
  })

  const queueEnabled = createMemo(() => {
    const id = params.id
    if (!id) return false
    return settings.general.followup() === "queue" && busy(id) && !composer.blocked() && !isChildSession()
  })

  const followupText = (item: FollowupDraft) => {
    const text = item.prompt
      .map((part) => {
        if (part.type === "image") return `[image:${part.filename}]`
        if (part.type === "file") return `[file:${part.path}]`
        if (part.type === "agent") return `@${part.name}`
        return part.content
      })
      .join("")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => !!line)

    if (text) return text
    return `[${language.t("common.attachment")}]`
  }

  const queueFollowup = (draft: FollowupDraft) => {
    setFollowup("items", draft.sessionID, (items) => [
      ...(items ?? []),
      queuedPromptPayload(draft, Identifier.ascending("message")),
    ])
    setFollowup("failed", draft.sessionID, undefined)
    setFollowup("paused", draft.sessionID, undefined)
  }

  const followupDock = createMemo(() => queuedFollowups().map((item) => ({ id: item.id, text: followupText(item) })))

  const sendFollowup = (sessionID: string, id: string, opts?: { manual?: boolean }) => {
    if (sync().session.get(sessionID)?.parentID) return Promise.resolve()
    const item = (followup.items[sessionID] ?? []).find((entry) => entry.id === id)
    if (!item) return Promise.resolve()
    if (followupBusy(sessionID)) return Promise.resolve()

    return followupMutation.mutateAsync({ sessionID, id, manual: opts?.manual })
  }

  const editFollowup = (id: string) => {
    const sessionID = params.id
    if (!sessionID) return
    if (followupBusy(sessionID)) return

    const item = queuedFollowups().find((entry) => entry.id === id)
    if (!item) return

    if (item.source) queuedPromptSources.release(item.source)
    setFollowup("items", sessionID, (items) => (items ?? []).filter((entry) => entry.id !== id))
    setFollowup("failed", sessionID, (value) => (value === id ? undefined : value))
    setFollowup("edit", sessionID, {
      id: item.id,
      prompt: item.prompt,
      context: item.context,
    })
  }

  const clearFollowupEdit = () => {
    const id = params.id
    if (!id) return
    setFollowup("edit", id, undefined)
  }

  // A failed interrupt rejects so the revert rolls back and toasts instead of staging over a running turn.
  const halt = (sessionID: string) => (busy(sessionID) ? sdk().api.session.interrupt({ sessionID }) : Promise.resolve())

  const revertMutation = useMutation(() => ({
    mutationFn: async (input: { sessionID: string; messageID: string }) => {
      const session = sdk().api.session
      const target = sync()
      const last = target.session.get(input.sessionID)?.revert
      const value = draft(input.messageID)
      const keep = typedPrompt()
      await runPromptRollbackMutation({
        capturePrompt: prompt.capture,
        optimistic: (prompt) => {
          roll(input.sessionID, { messageID: input.messageID }, target)
          if (!keep) prompt.set(value)
        },
        request: () => halt(input.sessionID).then(() => session.revert.stage(input)),
        complete: () => keep && draftKept(),
        rollback: () => roll(input.sessionID, last, target),
        fail,
      })
    },
  }))

  const restoreMutation = useMutation(() => ({
    mutationFn: async (id: string) => {
      const sessionID = params.id
      if (!sessionID) return

      const session = sdk().api.session
      const target = sync()
      const index = userMessages().findIndex((item) => item.id === id)
      if (index < 0) return
      const next = userMessages()[index + 1]
      const last = target.session.get(sessionID)?.revert
      const keep = typedPrompt()

      await runPromptRollbackMutation({
        capturePrompt: prompt.capture,
        optimistic: (promptSession) => {
          roll(sessionID, next ? { messageID: next.id } : undefined, target)
          if (keep) return
          if (next) {
            promptSession.set(draft(next.id))
            return
          }
          promptSession.reset()
        },
        request: () =>
          !next
            ? halt(sessionID).then(() => session.revert.clear({ sessionID }))
            : halt(sessionID).then(() => session.revert.stage({ sessionID, messageID: next.id }).then(() => undefined)),
        complete: () => keep && next && draftKept(),
        rollback: () => roll(sessionID, last, target),
        fail,
      })
    },
  }))

  const reverting = createMemo(() => revertMutation.isPending || restoreMutation.isPending)
  const restoring = createMemo(() => (restoreMutation.isPending ? restoreMutation.variables : undefined))

  const revert = (input: { sessionID: string; messageID: string }) => {
    if (reverting()) return
    return revertMutation.mutateAsync(input)
  }

  const restore = (id: string) => {
    if (!params.id || reverting()) return
    return restoreMutation.mutateAsync(id)
  }

  return {
    line,
    queuedFollowups,
    editingFollowup,
    followupMutation,
    followupBusy,
    sendingFollowup,
    queueEnabled,
    followupDock,
    queueFollowup,
    sendFollowup,
    editFollowup,
    clearFollowupEdit,
    reverting,
    restoring,
    revert,
    restore,
  }
}

async function runPromptRollbackMutation<T, R>(input: {
  capturePrompt: () => { current: () => T[]; set: (value: T[]) => void; reset: () => void }
  optimistic: (prompt: { set: (value: T[]) => void; reset: () => void }) => void
  request: () => Promise<R>
  complete: (result: R) => void
  rollback: () => void
  fail: (error: unknown) => void
}) {
  const prompt = input.capturePrompt()
  const previous = prompt.current().slice()
  batch(() => input.optimistic(prompt))
  await input
    .request()
    .then(input.complete)
    .catch((error) => {
      batch(() => {
        input.rollback()
        prompt.set(previous)
      })
      input.fail(error)
    })
}

