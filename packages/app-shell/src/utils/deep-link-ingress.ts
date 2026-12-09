import {
  admitDeepLinkDelivery,
  DEEP_LINK_ACCEPTED_EVENT,
  DEEP_LINK_DELIVERY_ID,
  DEEP_LINK_EVENT,
  DEEP_LINK_READY_EVENT,
  MAX_DEEP_LINKS,
  type DeepLinkDelivery,
} from "./deep-link-admission"

type Target = Window & {
  __ORCHESTRA__?: {
    deepLinks?: string[]
    deepLinkDeliveries?: DeepLinkDelivery[]
  }
}
type Bridge = {
  consumeInitialDeepLinks(): Promise<DeepLinkDelivery | undefined>
  acknowledgeDeepLinks(id: string): Promise<boolean>
  onDeepLink(callback: (delivery: DeepLinkDelivery) => void): () => void
}

const copyDelivery = (delivery: DeepLinkDelivery): DeepLinkDelivery => ({
  id: delivery.id,
  urls: [...delivery.urls],
})

export function listenForDeepLinks(target: Target, api: Bridge, reportRejected: () => void = () => {}) {
  const state = {
    disposed: false,
    ready: false,
    requesting: false,
    rejectionReported: false,
    pending: [] as DeepLinkDelivery[],
    pendingURLs: 0,
    receipts: [] as string[],
  }

  const reject = () => {
    if (state.rejectionReported) return
    state.rejectionReported = true
    reportRejected()
  }

  const normalize = (value: unknown) => {
    const delivery = admitDeepLinkDelivery(value)
    if (!delivery) reject()
    return delivery
  }

  const remember = (id: string) => {
    if (state.receipts.includes(id)) return
    state.receipts.push(id)
    if (state.receipts.length > MAX_DEEP_LINKS) state.receipts.shift()
  }

  const acknowledge = (id: string) => {
    void api.acknowledgeDeepLinks(id).catch(() => undefined)
  }

  const store = (delivery: DeepLinkDelivery) => {
    target.__ORCHESTRA__ ??= {}
    const existing = (target.__ORCHESTRA__.deepLinkDeliveries ?? [])
      .map(admitDeepLinkDelivery)
      .filter((item): item is DeepLinkDelivery => !!item)
    if (existing.some((item) => item.id === delivery.id)) return true
    const used = existing.reduce((count, item) => count + item.urls.length, 0)
    if (used + delivery.urls.length > MAX_DEEP_LINKS) {
      reject()
      return false
    }
    target.__ORCHESTRA__.deepLinkDeliveries = [...existing, copyDelivery(delivery)]
    return true
  }

  const emit = (delivery: DeepLinkDelivery) => {
    if (state.disposed) return
    if (state.receipts.includes(delivery.id)) {
      acknowledge(delivery.id)
      return
    }
    const event = new CustomEvent(DEEP_LINK_EVENT, {
      detail: copyDelivery(delivery),
      cancelable: true,
    })
    target.dispatchEvent(event)
    if (event.defaultPrevented) {
      remember(delivery.id)
      acknowledge(delivery.id)
      return
    }
    store(delivery)
  }

  const buffer = (delivery: DeepLinkDelivery) => {
    if (state.pending.some((item) => item.id === delivery.id)) return
    if (state.pendingURLs + delivery.urls.length > MAX_DEEP_LINKS) {
      reject()
      return
    }
    state.pending.push(copyDelivery(delivery))
    state.pendingURLs += delivery.urls.length
  }

  const flush = (initial?: DeepLinkDelivery) => {
    const pending = state.pending
    state.pending = []
    state.pendingURLs = 0
    if (initial) emit(initial)
    pending.forEach(emit)
  }

  const ready = () => {
    state.ready = true
    if (state.requesting || state.disposed) return
    state.requesting = true
    void api.consumeInitialDeepLinks().then(
      (value) => {
        state.requesting = false
        if (state.disposed) return
        const initial = value === undefined ? undefined : normalize(value)
        flush(initial)
      },
      () => {
        state.requesting = false
        if (!state.disposed) flush()
      },
    )
  }

  const accepted = (event: Event) => {
    const id = (event as CustomEvent<{ id?: unknown }>).detail?.id
    if (typeof id !== "string" || id.length > 64 || !DEEP_LINK_DELIVERY_ID.test(id)) return
    remember(id)
    acknowledge(id)
  }

  target.addEventListener(DEEP_LINK_READY_EVENT, ready)
  target.addEventListener(DEEP_LINK_ACCEPTED_EVENT, accepted)
  const unsubscribe = api.onDeepLink((value) => {
    if (state.disposed) return
    const delivery = normalize(value)
    if (!delivery) return
    if (!state.ready || state.requesting) buffer(delivery)
    else emit(delivery)
  })

  return () => {
    state.disposed = true
    target.removeEventListener(DEEP_LINK_READY_EVENT, ready)
    target.removeEventListener(DEEP_LINK_ACCEPTED_EVENT, accepted)
    unsubscribe()
  }
}
