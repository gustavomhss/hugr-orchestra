import { admitDeepLinks, MAX_DEEP_LINKS } from "../deep-link-admission"

type Target = Window & { __ORCHESTRA__?: { deepLinks?: string[] } }
type Bridge = {
  consumeInitialDeepLinks(): Promise<string[]>
  onDeepLink(callback: (urls: string[]) => void): () => void
}

export function listenForDeepLinks(target: Target, api: Bridge, reportRejected: () => void = () => {}) {
  const state = { pending: undefined as string[] | undefined, disposed: false, rejectionReported: false }
  const bounded = (urls: string[], capacity = MAX_DEEP_LINKS) => {
    const { links, rejected } = admitDeepLinks(urls, capacity)
    if (rejected && !state.rejectionReported) {
      state.rejectionReported = true
      reportRejected()
    }
    return links
  }
  const emit = (incoming: string[]) => {
    if (!incoming.length || state.disposed) return
    const urls = bounded(incoming)
    if (!urls.length) return
    const event = new CustomEvent("orchestra:deep-link", { detail: { urls }, cancelable: true })
    target.dispatchEvent(event)
    if (event.defaultPrevented) return
    target.__ORCHESTRA__ ??= {}
    const backlog = bounded(target.__ORCHESTRA__.deepLinks ?? [])
    target.__ORCHESTRA__.deepLinks = [...backlog, ...bounded(urls, MAX_DEEP_LINKS - backlog.length)]
  }
  const ready = () => {
    if (state.pending) return
    state.pending = []
    void api
      .consumeInitialDeepLinks()
      .then((urls) => {
        const pending = state.pending ?? []
        state.pending = undefined
        emit([...urls, ...pending])
      })
      .catch(() => {
        const pending = state.pending ?? []
        state.pending = undefined
        emit(pending)
      })
  }
  target.addEventListener("orchestra:deep-link-ready", ready)
  const unsubscribe = api.onDeepLink((urls) => {
    if (state.disposed) return
    if (state.pending) state.pending.push(...bounded(urls, MAX_DEEP_LINKS - state.pending.length))
    else emit(urls)
  })
  return () => {
    state.disposed = true
    target.removeEventListener("orchestra:deep-link-ready", ready)
    unsubscribe()
  }
}
