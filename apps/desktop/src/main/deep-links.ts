import { admitDeepLinks, MAX_DEEP_LINKS } from "../deep-link-admission"
export { MAX_DEEP_LINK_CHARS, MAX_DEEP_LINKS } from "../deep-link-admission"

export function createDeepLinkDelivery(initial: string[], send: (target: number, urls: string[]) => boolean) {
  const admitted = admitDeepLinks(initial, MAX_DEEP_LINKS)
  const pending = admitted.links
  const ready = new Set<number>()
  return {
    initialRejected: admitted.rejected,
    enqueue(urls: string[], target?: number) {
      const { links, rejected } = admitDeepLinks(urls, MAX_DEEP_LINKS - pending.length)
      if (target !== undefined && ready.has(target) && (pending.length || links.length)) {
        if (send(target, [...pending, ...links])) {
          pending.length = 0
          return rejected
        }
        ready.delete(target)
      }
      pending.push(...links)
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
