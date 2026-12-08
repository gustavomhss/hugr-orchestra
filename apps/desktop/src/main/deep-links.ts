import { admitDeepLinks, MAX_DEEP_LINKS } from "@orchestra/app/deep-link-admission"
export { MAX_DEEP_LINK_CHARS, MAX_DEEP_LINKS } from "@orchestra/app/deep-link-admission"

export function createDeepLinkDelivery(initial: string[], send: (target: number, urls: string[]) => boolean) {
  const admitted = admitDeepLinks(initial, MAX_DEEP_LINKS)
  const pending = admitted.links
  const ready = new Set<number>()
  return {
    initialRejected: admitted.rejected,
    enqueue(urls: string[], target?: number) {
      let rejected = 0
      if (target !== undefined && ready.has(target) && pending.length) {
        if (send(target, [...pending])) pending.length = 0
        else {
          ready.delete(target)
          const admitted = admitDeepLinks(urls, MAX_DEEP_LINKS - pending.length)
          pending.push(...admitted.links)
          return admitted.rejected
        }
      }

      const admitted = admitDeepLinks(
        urls,
        target !== undefined && ready.has(target) ? MAX_DEEP_LINKS : MAX_DEEP_LINKS - pending.length,
      )
      rejected += admitted.rejected
      if (!admitted.links.length) return rejected

      if (target !== undefined && ready.has(target)) {
        if (send(target, admitted.links)) return rejected
        ready.delete(target)
      }
      pending.push(...admitted.links)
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
