import {
  admitDeepLinks,
  MAX_DEEP_LINKS,
  type DeepLinkDelivery,
} from "@orchestra/app/deep-link-admission"
export { MAX_DEEP_LINK_CHARS, MAX_DEEP_LINKS } from "@orchestra/app/deep-link-admission"

const copyDelivery = (delivery: DeepLinkDelivery): DeepLinkDelivery => ({
  id: delivery.id,
  urls: [...delivery.urls],
})

export function createDeepLinkDelivery(
  initial: string[],
  send: (target: number, delivery: DeepLinkDelivery) => boolean,
) {
  const admitted = admitDeepLinks(initial, MAX_DEEP_LINKS)
  const pending = admitted.links
  const ready = new Set<number>()
  let sequence = 0
  let current: { owner?: number; delivery: DeepLinkDelivery } | undefined

  const claim = (target: number) => {
    if (current) {
      current.owner ??= target
      return current.owner === target ? current.delivery : undefined
    }
    if (!pending.length) return
    current = {
      owner: target,
      delivery: {
        id: `deep-link-${++sequence}`,
        urls: pending.splice(0, MAX_DEEP_LINKS),
      },
    }
    return current.delivery
  }

  const deliver = (target: number) => {
    const delivery = claim(target)
    if (!delivery) return true
    if (send(target, copyDelivery(delivery))) return true
    ready.delete(target)
    if (current?.owner === target) current.owner = undefined
    return false
  }

  return {
    initialRejected: admitted.rejected,

    enqueue(urls: string[], target?: number) {
      const accepted = admitDeepLinks(urls, MAX_DEEP_LINKS - pending.length)
      pending.push(...accepted.links)
      if (target !== undefined && ready.has(target) && current === undefined && pending.length) deliver(target)
      return accepted.rejected
    },

    consume(target: number): DeepLinkDelivery | undefined {
      if (current?.owner !== undefined && current.owner !== target && ready.has(current.owner)) return
      ready.add(target)
      if (current && current.owner !== target) current.owner = target
      const delivery = claim(target)
      return delivery ? copyDelivery(delivery) : undefined
    },

    acknowledge(target: number, id: string) {
      if (!current || current.owner !== target || current.delivery.id !== id) return false
      current = undefined
      if (ready.has(target) && pending.length) deliver(target)
      return true
    },

    pause(target: number) {
      ready.delete(target)
      if (current?.owner === target) current.owner = undefined
    },
  }
}
