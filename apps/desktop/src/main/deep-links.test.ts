import { expect, test } from "bun:test"
import { createDeepLinkDelivery, MAX_DEEP_LINK_CHARS, MAX_DEEP_LINKS } from "./deep-links"

test("desktop recovery: argv links wait for readiness; delivered links never replay on reload", () => {
  const sent: unknown[] = []
  const first = "orchestra://open-project?directory=/repo"
  const second = "orchestra://new-session?directory=/repo"
  const queue = createDeepLinkDelivery(["electron", "main.js", first], (target, urls) => sent.push([target, urls]))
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

test("rejects malformed or oversized OS inputs without rewriting valid URLs", () => {
  const valid = "orchestra://open-project?directory=%2Frepo%20space"
  const rejected = [
    "orchestra://[invalid",
    "orchestra://open-project?directory=" + "x".repeat(MAX_DEEP_LINK_CHARS),
    "orchestra://open-project?directory=/repo\nignored",
  ]
  const queue = createDeepLinkDelivery(["electron", valid, ...rejected], () => {})
  expect(queue.initialRejected).toBe(rejected.length)
  expect(queue.consume(1)).toEqual([valid])
  expect(queue.enqueue(rejected, 1)).toBe(rejected.length)
  expect(queue.consume(1)).toEqual([])
})

test("bounds both startup backlog and live delivery, preserves order, and admits new links after drain", () => {
  const links = Array.from({ length: MAX_DEEP_LINKS + 3 }, (_, n) =>
    `orchestra://open-project?directory=/repo/${n}`)
  const sent: string[][] = []
  const queue = createDeepLinkDelivery(links, (_, urls) => sent.push(urls))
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
