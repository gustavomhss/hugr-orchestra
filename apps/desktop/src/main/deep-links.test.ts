import { expect, test } from "bun:test"
import { createDeepLinkDelivery, MAX_DEEP_LINK_CHARS, MAX_DEEP_LINKS } from "./deep-links"

test("desktop recovery: argv links wait for readiness; delivered links never replay on reload", () => {
  const sent: unknown[] = []
  const first = "orchestra://open-project?directory=/repo"
  const second = "orchestra://new-session?directory=/repo"
  const queue = createDeepLinkDelivery(["electron", "main.js", first], (target, urls) => { sent.push([target, urls]); return true })
  queue.enqueue([second], 1)
  expect(sent).toEqual([])
  expect(queue.consume(1)).toEqual([first, second])
  queue.enqueue([first], 1)
  expect(sent).toEqual([[1, [first]]])
  expect(queue.consume(1)).toEqual([])
  queue.pause(1)
  queue.enqueue([second], 1)
  expect(queue.consume(2)).toEqual([second])
  expect(queue.consume(1)).toEqual([])
})

test("failed delivery retains the batch and revokes stale readiness", () => {
  const sent: string[][] = []
  const first = "orchestra://open-project?directory=/a"
  const second = "orchestra://new-session?directory=/b"
  const third = "orchestra://live"
  const queue = createDeepLinkDelivery([], (_target, urls) => {
    sent.push(urls)
    return false
  })
  expect(queue.consume(1)).toEqual([])
  queue.enqueue([first, second], 1)
  queue.enqueue([third], 1)
  expect(sent).toEqual([[first, second]])
  expect(queue.consume(2)).toEqual([first, second, third])
  expect(queue.consume(2)).toEqual([])
})

test("a ready receiver delivers a retained batch before new links", () => {
  const sent: unknown[] = []
  const first = "orchestra://open-project?directory=/a"
  const second = "orchestra://live"
  const queue = createDeepLinkDelivery([], (target, urls) => {
    sent.push([target, urls])
    return target === 2
  })
  expect(queue.consume(1)).toEqual([])
  expect(queue.consume(2)).toEqual([])
  queue.enqueue([first], 1)
  queue.enqueue([second], 2)
  expect(sent).toEqual([[1, [first]], [2, [first]], [2, [second]]])
  expect(queue.consume(2)).toEqual([])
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
  expect(queue.consume(1)).toEqual([valid])
  expect(queue.enqueue(rejected, 1)).toBe(rejected.length)
  expect(queue.consume(1)).toEqual([])
})

test("bounds both startup backlog and live delivery, preserves order, and admits new links after drain", () => {
  const links = Array.from({ length: MAX_DEEP_LINKS + 3 }, (_, n) =>
    `orchestra://open-project?directory=/repo/${n}`)
  const sent: string[][] = []
  const queue = createDeepLinkDelivery(links, (_, urls) => { sent.push(urls); return true })
  expect(queue.initialRejected).toBe(3)
  expect(queue.enqueue([links[0]!])).toBe(1)
  expect(queue.consume(1)).toEqual(links.slice(0, MAX_DEEP_LINKS))
  expect(queue.enqueue(links, 1)).toBe(3)
  expect(sent).toEqual([links.slice(0, MAX_DEEP_LINKS)])
  queue.pause(1)
  expect(queue.enqueue([links[MAX_DEEP_LINKS]!], 1)).toBe(0)
  expect(queue.consume(2)).toEqual([links[MAX_DEEP_LINKS]])
  expect(queue.consume(1)).toEqual([])
})

test("a recovered receiver drains a full backlog and delivers the current link without loss", () => {
  const links = Array.from({ length: MAX_DEEP_LINKS + 2 }, (_, n) =>
    `orchestra://open-project?directory=/repo/${n}`)
  const sent: unknown[] = []
  const queue = createDeepLinkDelivery([], (target, urls) => {
    sent.push([target, urls])
    return target === 2
  })
  expect(queue.consume(1)).toEqual([])
  expect(queue.consume(2)).toEqual([])
  expect(queue.enqueue(links, 1)).toBe(2)
  expect(queue.enqueue([links[MAX_DEEP_LINKS]!], 1)).toBe(1)
  expect(queue.enqueue([links[MAX_DEEP_LINKS]!], 2)).toBe(0)
  expect(sent).toEqual([
    [1, links.slice(0, MAX_DEEP_LINKS)],
    [2, links.slice(0, MAX_DEEP_LINKS)],
    [2, [links[MAX_DEEP_LINKS]]],
  ])
  expect(queue.consume(2)).toEqual([])
})

test("a failed current send after backlog drain is retained and revokes readiness", () => {
  const backlog = Array.from({ length: MAX_DEEP_LINKS }, (_, n) =>
    `orchestra://open-project?directory=/repo/${n}`)
  const current = "orchestra://live"
  const sent: unknown[] = []
  let target2Sends = 0
  const queue = createDeepLinkDelivery([], (target, urls) => {
    sent.push([target, urls])
    if (target === 1) return false
    if (target === 2) return ++target2Sends === 1
    return false
  })
  expect(queue.consume(1)).toEqual([])
  expect(queue.consume(2)).toEqual([])
  expect(queue.enqueue(backlog, 1)).toBe(0)
  expect(queue.enqueue([current], 2)).toBe(0)
  expect(sent).toEqual([
    [1, backlog],
    [2, backlog],
    [2, [current]],
  ])
  expect(queue.consume(3)).toEqual([current])
  expect(queue.consume(2)).toEqual([])
})
