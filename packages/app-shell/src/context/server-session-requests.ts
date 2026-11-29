import type { retry } from "@orchestra/core/util/retry"
import type { ServerApi } from "@/utils/server"

export namespace ServerSessionRequests {
  export type SessionApi = Pick<ServerApi["session"], "get" | "message">
  export type MessageApi = ServerApi["message"]
  export type TodoRead = (sessionID: string) => Promise<readonly { content: string; status: string; priority: string }[]>
  export type Options = {
    retry?: typeof retry
    todo: TodoRead
    historyRecovery?: { delays: readonly number[]; backgroundDelay: number }
  }

  // The markers describe the current HTTP attempt.
  export type MessageLoadState = {
    touchedMessages: Set<string>
    removedMessages: Set<string>
    retainedMessages: Set<string>
    touchedParts: Map<string, Set<string>>
    removedParts: Map<string, Set<string>>
    optimisticParts: Map<string, Set<string>>
    orphanParents: Set<string>
    clearedMessageParts: Set<string>
    touchedSource: Set<string>
  }

  export type MessageLoadBaseline = Pick<
    MessageLoadState,
    "touchedMessages" | "retainedMessages" | "touchedParts" | "clearedMessageParts"
  >

  export function runInflight(map: Map<string, Promise<void>>, key: string, task: () => Promise<void>) {
    const pending = map.get(key)
    if (pending) return pending
    const promise = task().finally(() => {
      if (map.get(key) === promise) map.delete(key)
    })
    map.set(key, promise)
    return promise
  }
}
