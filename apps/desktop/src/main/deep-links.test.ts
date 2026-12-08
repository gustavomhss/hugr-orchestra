import { expect, test } from "bun:test"
import { createDeepLinkDelivery, MAX_DEEP_LINK_CHARS, MAX_DEEP_LINKS } from "./deep-links"

test("delivery remains in flight until the exact renderer acknowledges it", () => {
  const sent: unknown[] = []
  const first = "orchestra://open-project?directory=/repo"
  const second = "orchestra://new-session?directory=/repo"
  const queue = createDeepLinkDelivery(["electron", first], (target, delivery) => {
    sent.push([target, delivery])
    return true
  })

  const initial = queue.consume(1)
  expect(initial).toEqual({ id: "deep-link-1", urls: [first] })
  expect(queue.consume(1)).toEqual(initial)
  expect(queue.acknowledge(2, initial!.id)).toBe(false)
  expect(queue.acknowledge(1, "deep-link-999")).toBe(false)

  expect(queue.enqueue([second], 1)).toBe(0)
  expect(sent).toEqual([])
  expect(queue.acknowledge(1, initial!.id)).toBe(true)
  expect(sent).toEqual([[1, { id: "deep-link-2", urls: [second] }]])
  expect(queue.consume(1)).toEqual({ id: "deep-link-2", urls: [second] })
})

test("transport failure retains the exact delivery for a recovered renderer", () => {
  const sent: unknown[] = []
  const first = "orchestra://open-project?directory=/a"
  const second = "orchestra://live"
  const queue = createDeepLinkDelivery([], (target, delivery) => {
    sent.push([target, delivery])
    return target === 2
  })

  expect(queue.consume(1)).toBeUndefined()
  expect(queue.enqueue([first], 1)).toBe(0)
  const retained = queue.consume(2)
  expect(retained).toEqual({ id: "deep-link-1", urls: [first] })
  expect(queue.enqueue([second], 2)).toBe(0)
  expect(queue.acknowledge(2, retained!.id)).toBe(true)
  expect(sent).toEqual([
    [1, { id: "deep-link-1", urls: [first] }],
    [2, { id: "deep-link-2", urls: [second] }],
  ])
})

test("a healthy renderer owns its in-flight delivery until it pauses", () => {
  const first = "orchestra://open-project?directory=/a"
  const queue = createDeepLinkDelivery([first], () => true)
  const owned = queue.consume(1)
  expect(queue.consume(2)).toBeUndefined()
  queue.pause(1)
  expect(queue.consume(2)).toEqual(owned)
  expect(queue.acknowledge(1, owned!.id)).toBe(false)
  expect(queue.acknowledge(2, owned!.id)).toBe(true)
})

test("rejects malformed or oversized OS inputs without rewriting valid URLs", () => {
  const valid = "orchestra://open-project?directory=%2Frepo%20space"
  const rejected = [
    "orchestra://[invalid",
    "orchestra://open-project?directory=" + "x".repeat(MAX_DEEP_LINK_CHARS),
    "orchestra://open-project?directory=/repo\nignored",
  ]
  const queue = createDeepLinkDelivery(["electron", valid, ...rejected], () => true)
  expect(queue.initialRejected).toBe(rejected.length)
  expect(queue.consume(1)).toEqual({ id: "deep-link-1", urls: [valid] })
  expect(queue.enqueue(rejected, 1)).toBe(rejected.length)
})

test("bounds both the in-flight batch and the pending batch while preserving order", () => {
  const links = Array.from({ length: MAX_DEEP_LINKS * 2 + 3 }, (_, n) =>
    `orchestra://open-project?directory=/repo/${n}`)
  const sent: unknown[] = []
  const queue = createDeepLinkDelivery(links, (target, delivery) => {
    sent.push([target, delivery])
    return true
  })
  expect(queue.initialRejected).toBe(MAX_DEEP_LINKS + 3)

  const first = queue.consume(1)!
  expect(first.urls).toEqual(links.slice(0, MAX_DEEP_LINKS))
  expect(queue.enqueue(links.slice(MAX_DEEP_LINKS), 1)).toBe(3)
  expect(queue.acknowledge(1, first.id)).toBe(true)
  expect(sent).toEqual([[
    1,
    { id: "deep-link-2", urls: links.slice(MAX_DEEP_LINKS, MAX_DEEP_LINKS * 2) },
  ]])
})
