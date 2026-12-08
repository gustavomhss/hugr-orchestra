import { admitDeepLinks, MAX_DEEP_LINKS } from "../deep-link-admission"
export { MAX_DEEP_LINK_CHARS, MAX_DEEP_LINKS } from "../deep-link-admission"

export function createDeepLinkDelivery(initial: string[], send: (target: number, urls: string[]) => void) {
  const admitted = admitDeepLinks(initial, MAX_DEEP_LINKS)
  const pending = admitted.links
  const ready = new Set<number>()
  return {
    initialRejected: admitted.rejected,
    enqueue(urls: string[], target?: number) {
      const deliver = target !== undefined && ready.has(target)
      const { links, rejected } = admitDeepLinks(urls, deliver ? MAX_DEEP_LINKS : MAX_DEEP_LINKS - pending.length)
      if (links.length) {
        if (deliver) send(target, links)
        else pending.push(...links)
      }
      return rejected
    },
    consume(target: number) {
      ready.add(target)
      return pending.splice(0)
    },
    pause(target: number) {
      ready.delete(target)
    },
  }
}
