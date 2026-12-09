import { expect, test } from "bun:test"
import type { DeepLinkDelivery } from "../src/utils/deep-link-admission"
import { listenDeepLinks } from "../src/pages/layout/deep-links"
import { listenForDeepLinks } from "../src/utils/deep-link-ingress"

const delivery = (id: number, urls: string[]): DeepLinkDelivery => ({ id: `deep-link-${id}`, urls })
const resetWindow = () => {
  ;(window as Window & { __ORCHESTRA__?: unknown }).__ORCHESTRA__ = undefined
}

test("desktop bridge acknowledges only accepted deliveries and replays stored work on remount", async () => {
  resetWindow()
  const delivered: string[] = []
  const acknowledged: string[] = []
  const initial = Promise.withResolvers<DeepLinkDelivery | undefined>()
  let consumeCount = 0
  let receive!: (value: DeepLinkDelivery) => void
  const stop = listenForDeepLinks(window, {
    consumeInitialDeepLinks: () => consumeCount++ === 0 ? initial.promise : Promise.resolve(undefined),
    acknowledgeDeepLinks: async (id) => { acknowledged.push(id); return true },
    onDeepLink(callback) { receive = callback; return () => {} },
  })
  let remove = () => {}
  let cleanup = () => {}

  try {
    remove = listenDeepLinks(window, (urls) => delivered.push(...urls))
    receive(delivery(2, ["orchestra://live"]))
    initial.resolve(delivery(1, ["orchestra://initial"]))
    await initial.promise
    await Promise.resolve()

    expect(delivered).toEqual(["orchestra://initial", "orchestra://live"])
    expect(acknowledged).toEqual(["deep-link-1", "deep-link-2"])

    remove()
    receive(delivery(3, ["orchestra://between-mounts"]))
    expect(acknowledged).toEqual(["deep-link-1", "deep-link-2"])

    const remounted: string[] = []
    cleanup = listenDeepLinks(window, (urls) => remounted.push(...urls))
    await Promise.resolve()
    expect(remounted).toEqual(["orchestra://between-mounts"])
    expect(acknowledged).toEqual(["deep-link-1", "deep-link-2", "deep-link-3"])

    receive(delivery(3, ["orchestra://between-mounts"]))
    expect(remounted).toEqual(["orchestra://between-mounts"])
    expect(acknowledged).toEqual(["deep-link-1", "deep-link-2", "deep-link-3", "deep-link-3"])
  } finally {
    cleanup()
    remove()
    stop()
    resetWindow()
  }
})

test("renderer storage is bounded and never acknowledges a delivery it could not retain", async () => {
  resetWindow()
  const acknowledged: string[] = []
  let receive!: (value: DeepLinkDelivery) => void
  let rejected = 0
  const stop = listenForDeepLinks(window, {
    consumeInitialDeepLinks: async () => undefined,
    acknowledgeDeepLinks: async (id) => { acknowledged.push(id); return true },
    onDeepLink(callback) { receive = callback; return () => {} },
  }, () => { rejected++ })
  let mounted = () => {}
  let remounted = () => {}

  try {
    mounted = listenDeepLinks(window, () => {})
    await Promise.resolve()
    mounted()

    const full = Array.from({ length: 128 }, (_, n) =>
      `orchestra://open-project?directory=/fixture/${n}`)
    receive(delivery(1, full))
    receive(delivery(2, ["orchestra://live"]))
    expect(acknowledged).toEqual([])
    expect(rejected).toBe(1)

    const delivered: string[] = []
    remounted = listenDeepLinks(window, (urls) => delivered.push(...urls))
    await Promise.resolve()
    expect(delivered).toEqual(full)
    expect(acknowledged).toEqual(["deep-link-1"])

    receive(delivery(2, ["orchestra://live"]))
    expect(delivered).toEqual([...full, "orchestra://live"])
    expect(acknowledged).toEqual(["deep-link-1", "deep-link-2"])
  } finally {
    remounted()
    mounted()
    stop()
    resetWindow()
  }
})

test("a lost acknowledgement is retried without dispatching the same delivery twice", async () => {
  resetWindow()
  const delivered: string[] = []
  let attempts = 0
  let receive!: (value: DeepLinkDelivery) => void
  const stop = listenForDeepLinks(window, {
    consumeInitialDeepLinks: async () => undefined,
    acknowledgeDeepLinks: async () => {
      attempts++
      if (attempts === 1) throw new Error("transport lost")
      return true
    },
    onDeepLink(callback) { receive = callback; return () => {} },
  })
  const remove = listenDeepLinks(window, (urls) => delivered.push(...urls))

  try {
    await Promise.resolve()
    const value = delivery(1, ["orchestra://live"])
    receive(value)
    await Promise.resolve()
    receive(value)
    await Promise.resolve()

    expect(delivered).toEqual(["orchestra://live"])
    expect(attempts).toBe(2)
  } finally {
    remove()
    stop()
    resetWindow()
  }
})
