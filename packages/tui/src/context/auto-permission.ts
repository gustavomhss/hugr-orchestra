import type { PermissionV2Request } from "../types"

/** Own each automatic decision until its reply is acknowledged, settled elsewhere, or the TUI is disposed. */
export function createAutoPermissionReplies(
  reply: (request: PermissionV2Request, signal: AbortSignal) => Promise<unknown>,
  settled: Set<string>,
) {
  const state = { disposed: false }
  const pending = new Map<string, {
    controller: AbortController
    delay: number
    timer?: ReturnType<typeof setTimeout>
  }>()

  function settle(id: string) {
    const entry = pending.get(id)
    entry?.controller.abort()
    clearTimeout(entry?.timer)
    pending.delete(id)
    settled.add(id)
  }

  return {
    accept(request: PermissionV2Request) {
      if (state.disposed) return false
      if (settled.has(request.id) || pending.has(request.id)) return true
      const entry = { controller: new AbortController(), delay: 250, timer: undefined as ReturnType<typeof setTimeout> | undefined }
      pending.set(request.id, entry)
      const send = () => {
        if (entry.controller.signal.aborted) return
        void reply(request, entry.controller.signal).then(
          () => {
            if (!entry.controller.signal.aborted) settle(request.id)
          },
          (error: unknown) => {
            if (entry.controller.signal.aborted) return
            if (typeof error === "object" && error !== null && "_tag" in error &&
              (error._tag === "PermissionNotFoundError" || error._tag === "SessionNotFoundError")) {
              settle(request.id)
              return
            }
            console.error("tui permission reply failed; retrying the accepted decision", error)
            entry.timer = setTimeout(send, entry.delay)
            entry.delay = Math.min(entry.delay * 2, 2_000)
          },
        )
      }
      send()
      return true
    },
    settle,
    dispose() {
      state.disposed = true
      for (const entry of pending.values()) {
        entry.controller.abort()
        clearTimeout(entry.timer)
      }
      pending.clear()
    },
  }
}
