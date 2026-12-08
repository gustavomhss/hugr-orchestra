import { expect, test } from "bun:test"
import { createDeepLinkDelivery } from "./deep-links"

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
  expect(sent).toEqual([[1, [first]], [2, [first, second]]])
  expect(queue.consume(2)).toEqual([])
})
