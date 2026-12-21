import {
  admitDeepLinkDelivery,
  DEEP_LINK_ACCEPTED_EVENT,
  DEEP_LINK_EVENT,
  DEEP_LINK_READY_EVENT,
  type DeepLinkDelivery,
} from "../../utils/deep-link-admission"

export const deepLinkEvent = DEEP_LINK_EVENT

const parseUrl = (input: string) => {
  if (!input.startsWith("orchestra://")) return
  if (typeof URL.canParse === "function" && !URL.canParse(input)) return
  try {
    return new URL(input)
  } catch {
    return
  }
}

export const parseDeepLink = (input: string) => {
  const url = parseUrl(input)
  if (!url) return
  if (url.hostname !== "open-project") return
  const directory = url.searchParams.get("directory")
  if (!directory) return
  return directory
}

export const parseNewSessionDeepLink = (input: string) => {
  const url = parseUrl(input)
  if (!url) return
  if (url.hostname !== "new-session") return
  const directory = url.searchParams.get("directory")
  if (!directory) return
  const prompt = url.searchParams.get("prompt") || undefined
  if (!prompt) return { directory }
  return { directory, prompt }
}

// The live tray opens the Flight Engineer, or one meeting when it names it.
export const parseLiveDeepLink = (input: string) => {
  const url = parseUrl(input)
  if (!url) return
  if (url.hostname !== "live") return
  const meeting = url.searchParams.get("meeting") || undefined
  if (!meeting) return {}
  return { meeting }
}

export const collectOpenProjectDeepLinks = (urls: string[]) =>
  urls.map(parseDeepLink).filter((directory): directory is string => !!directory)

export const collectNewSessionDeepLinks = (urls: string[]) =>
  urls.map(parseNewSessionDeepLink).filter((link): link is { directory: string; prompt?: string } => !!link)

type OrchestraWindow = Window & {
  __ORCHESTRA__?: {
    deepLinks?: string[]
    deepLinkDeliveries?: DeepLinkDelivery[]
  }
}

export const drainPendingDeepLinks = (target: OrchestraWindow) => {
  const pending = target.__ORCHESTRA__?.deepLinks ?? []
  if (pending.length === 0) return []
  if (target.__ORCHESTRA__) target.__ORCHESTRA__.deepLinks = []
  return pending
}

const takePendingDeliveries = (target: OrchestraWindow) => {
  const pending = (target.__ORCHESTRA__?.deepLinkDeliveries ?? [])
    .map(admitDeepLinkDelivery)
    .filter((delivery): delivery is DeepLinkDelivery => !!delivery)
  if (target.__ORCHESTRA__) target.__ORCHESTRA__.deepLinkDeliveries = []
  return pending
}

const acceptStoredDelivery = (
  target: OrchestraWindow,
  delivery: DeepLinkDelivery,
  handle: (urls: string[]) => void,
) => {
  handle(delivery.urls)
  target.dispatchEvent(new CustomEvent(DEEP_LINK_ACCEPTED_EVENT, { detail: { id: delivery.id } }))
}

// Both shells use this ingress. A cancelable event acknowledges ownership to the desktop bridge.
export function listenDeepLinks(target: OrchestraWindow, handle: (urls: string[]) => void) {
  const listener = (event: Event) => {
    if (event.defaultPrevented) return
    const delivery = admitDeepLinkDelivery((event as CustomEvent<unknown>).detail)
    if (!delivery) return
    handle(delivery.urls)
    event.preventDefault()
  }
  target.addEventListener(deepLinkEvent, listener)

  const legacy = drainPendingDeepLinks(target)
  if (legacy.length) handle(legacy)

  const pending = takePendingDeliveries(target)
  for (let index = 0; index < pending.length; index++) {
    try {
      acceptStoredDelivery(target, pending[index]!, handle)
    } catch (error) {
      target.__ORCHESTRA__ ??= {}
      target.__ORCHESTRA__.deepLinkDeliveries = pending.slice(index)
      throw error
    }
  }

  target.dispatchEvent(new CustomEvent(DEEP_LINK_READY_EVENT))
  return () => target.removeEventListener(deepLinkEvent, listener)
}
