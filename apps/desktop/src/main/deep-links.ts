export const MAX_DEEP_LINK_CHARS = 16 * 1024
export const MAX_DEEP_LINKS = 128

// OS arguments are untrusted. Preserve the original valid payload for the downstream router; never normalize it.
function admit(urls: readonly string[], capacity: number) {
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

export function createDeepLinkDelivery(initial: string[], send: (target: number, urls: string[]) => boolean) {
  const admitted = admit(initial, MAX_DEEP_LINKS)
  const pending = admitted.links
  const ready = new Set<number>()
  return {
    initialRejected: admitted.rejected,
    enqueue(urls: string[], target?: number) {
      const { links, rejected } = admit(urls, MAX_DEEP_LINKS - pending.length)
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
