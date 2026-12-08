import { expect, test } from "bun:test"
import { listenDeepLinks } from "../src/pages/layout/deep-links"
import { listenForDeepLinks } from "../../../apps/desktop/src/renderer/deep-links"

test("desktop bridge waits for shell readiness and acknowledges live links without remount replay", async () => {
  const delivered: string[] = []
  const initial = Promise.withResolvers<string[]>()
  const calls: string[] = []
  let receive!: (urls: string[]) => void
  const stop = listenForDeepLinks(window, {
    consumeInitialDeepLinks: () => { calls.push("ready"); return initial.promise },
    onDeepLink(callback) { receive = callback; return () => {} },
  })
  expect(calls).toEqual([])
  const remove = listenDeepLinks(window, (urls) => delivered.push(...urls))
  receive(["orchestra://live"])
  initial.resolve(["orchestra://initial"])
  await initial.promise
  await Promise.resolve()
  expect(delivered).toEqual(["orchestra://initial", "orchestra://live"])
  receive(["orchestra://later"])
  expect(delivered).toEqual(["orchestra://initial", "orchestra://live", "orchestra://later"])
  remove()
  receive(["orchestra://between-mounts"])
  stop()
  const remounted: string[] = []
  const cleanup = listenDeepLinks(window, (urls) => remounted.push(...urls))
  expect(remounted).toEqual(["orchestra://between-mounts"])
  cleanup()
})

test("renderer queues remain bounded while the initial IPC reply is pending and between shell mounts", async () => {
  const initial = Promise.withResolvers<string[]>()
  const delivered: string[] = []
  let receive!: (urls: string[]) => void
  let rejected = 0
  const stop = listenForDeepLinks(window, {
    consumeInitialDeepLinks: () => initial.promise,
    onDeepLink(callback) { receive = callback; return () => {} },
  }, () => { rejected++ })
  const remove = listenDeepLinks(window, (urls) => delivered.push(...urls))
  const flood = Array.from({ length: 140 }, (_, n) => `orchestra://open-project?directory=/fixture/${n}`)
  receive(flood)
  receive(flood)
  initial.resolve(["orchestra://live"])
  await initial.promise
  await Promise.resolve()
  expect(delivered).toEqual(["orchestra://live", ...flood.slice(0, 127)])
  expect(rejected).toBe(1)
  remove()
  receive(flood)
  receive(flood)
  const remounted: string[] = []
  const cleanup = listenDeepLinks(window, (urls) => remounted.push(...urls))
  expect(remounted).toEqual(flood.slice(0, 128))
  expect(rejected).toBe(1)
  cleanup()
  stop()
})
