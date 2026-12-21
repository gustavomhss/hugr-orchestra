export const MAX_DEEP_LINK_CHARS = 16 * 1024
export const MAX_DEEP_LINKS = 128
export const DEEP_LINK_EVENT = "orchestra:deep-link"
export const DEEP_LINK_READY_EVENT = "orchestra:deep-link-ready"
export const DEEP_LINK_ACCEPTED_EVENT = "orchestra:deep-link-accepted"
export const DEEP_LINK_DELIVERY_ID = /^deep-link-[1-9]\d*$/

export type DeepLinkDelivery = {
  id: string
  urls: string[]
}

// OS arguments are untrusted. Preserve the original valid payload for the downstream router; never normalize it.
export function admitDeepLinks(urls: readonly string[], capacity = MAX_DEEP_LINKS) {
  const links: string[] = []
  let rejected = 0
  for (const value of urls) {
    if (!value.startsWith("orchestra://")) continue
    if (links.length >= capacity || value.length > MAX_DEEP_LINK_CHARS ||
      /[\u0000-\u001f\u007f]/.test(value) || !URL.canParse(value)) {
      rejected++
      continue
    }
    links.push(value)
  }
  return { links, rejected }
}

export function admitDeepLinkDelivery(value: unknown): DeepLinkDelivery | undefined {
  if (!value || typeof value !== "object") return
  const delivery = value as { id?: unknown; urls?: unknown }
  if (typeof delivery.id !== "string" || delivery.id.length > 64 ||
    !DEEP_LINK_DELIVERY_ID.test(delivery.id) || !Array.isArray(delivery.urls) ||
    !delivery.urls.every((url): url is string => typeof url === "string")) return
  const admitted = admitDeepLinks(delivery.urls)
  if (admitted.rejected || admitted.links.length !== delivery.urls.length) return
  return { id: delivery.id, urls: admitted.links }
}
