import { createEffect, createMemo, onCleanup } from "solid-js"

type SessionOwner = { session: string; key: string }

export function createSessionOwnership(sessionKey: () => string) {
  let generation = 0
  let disposed = false
  let committed: SessionOwner | undefined
  // Solid retains the committed token while a destination is prepared under Suspense.
  const current = createMemo<SessionOwner>((previous) => {
    const session = sessionKey()
    if (committed?.session === session) return committed
    if (previous?.session === session) return previous
    return { session, key: `${generation++}:${session}` }
  })
  createEffect(() => {
    committed = current()
  })
  onCleanup(() => (disposed = true))

  return {
    key: () => current().key,
    capture() {
      const captured = current()
      const active = () => !disposed && current() === captured
      return {
        key: captured.key,
        current: active,
        run<T>(action: () => T) {
          if (!active()) return
          return action()
        },
      }
    },
  }
}
