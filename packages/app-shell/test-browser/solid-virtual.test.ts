import { expect, test } from "bun:test"
import { createVirtualizer, defaultRangeExtractor, Virtualizer } from "@tanstack/solid-virtual"
import { createRoot, createSignal, onCleanup } from "solid-js"
import { filterVirtualIndexes } from "@/pages/session/timeline/virtual-items"
import { createBottomAnchoredResize } from "@/pages/session/timeline/resize-anchor"

test("the timeline stays pinned when its last row shrinks 45px and then grows before scroll observation", async () => {
  const timeline = resizingTimeline()
  try {
    expect(timeline.viewport.scrollTop).toBe(3670)
    timeline.resizeItem(4, 768)
    // Native end anchoring already carried the shrink into the cached offset.
    // Reapplying -45 here used to land at 3580, leaving a 45px bottom gap.
    expect(timeline.virtualizer.scrollOffset).toBe(3625)
    expect(timeline.viewport.scrollTop).toBe(3625)
    await Promise.resolve()
    expect(timeline.viewport.scrollHeight).toBe(4096)
    expect(timeline.viewport.scrollHeight - timeline.viewport.clientHeight - timeline.viewport.scrollTop).toBe(0)

    timeline.resizeItem(4, 813)
    timeline.resizeItem(4, 858)
    await Promise.resolve()
    expect(timeline.viewport.scrollTop).toBe(3715)
    expect(timeline.viewport.scrollHeight - timeline.viewport.clientHeight - timeline.viewport.scrollTop).toBe(0)
  } finally {
    timeline.dispose()
  }
})

test.each(["gesture", "owner", "cleanup"] as const)(
  "a %s change before the resize microtask preserves the new scroll position",
  async (change) => {
    const timeline = resizingTimeline()
    try {
      timeline.resizeItem(4, 768)
      const writes = timeline.writes.length
      if (change === "gesture") timeline.state.gesture = true
      if (change === "owner") timeline.state.session = "other-session"
      if (change === "cleanup") timeline.dispose()
      timeline.viewport.scrollTop = 3400
      await Promise.resolve()

      expect(timeline.viewport.scrollTop).toBe(3400)
      expect(timeline.writes.length).toBe(writes)
    } finally {
      timeline.dispose()
    }
  },
)

test("end anchoring survives consecutive resizes when the first scroll write is clamped", () => {
  const writes: { offset: number; adjustments?: number }[] = []
  const virtualizer = new Virtualizer<HTMLDivElement, HTMLDivElement>({
    count: 5,
    estimateSize: () => 50,
    initialOffset: 50,
    initialRect: { width: 400, height: 200 },
    anchorTo: "end",
    scrollEndThreshold: 1,
    getScrollElement: () => null,
    scrollToFn: (offset, options) => writes.push({ offset, adjustments: options.adjustments }),
    observeElementRect: () => {},
    observeElementOffset: () => {},
  })

  virtualizer.getTotalSize()
  virtualizer.resizeItem(4, 120)
  expect(writes).toEqual([{ offset: 50, adjustments: 70 }])
  writes.length = 0

  virtualizer.resizeItem(4, 200)
  expect(writes).toEqual([{ offset: 120, adjustments: 80 }])
})

test("reactive count updates preserve measured row sizes", () => {
  createRoot((dispose) => {
    const [count, setCount] = createSignal(2)
    const virtualizer = createVirtualizer<HTMLDivElement, HTMLDivElement>({
      get count() {
        return count()
      },
      getScrollElement: () => null,
      estimateSize: () => 60,
      initialRect: { width: 800, height: 600 },
    })

    expect(virtualizer.getTotalSize()).toBe(120)
    virtualizer.resizeItem(0, 100)
    expect(virtualizer.getTotalSize()).toBe(160)

    setCount(3)

    expect(virtualizer.itemSizeCache.get(0)).toBe(100)
    expect(virtualizer.getTotalSize()).toBe(220)
    dispose()
  })
})

test("initial rect projects rows before a scroll element connects", () => {
  createRoot((dispose) => {
    const virtualizer = createVirtualizer<HTMLDivElement, HTMLDivElement>({
      count: 100,
      getScrollElement: () => null,
      estimateSize: () => 28,
      initialRect: { width: 0, height: 600 },
      overscan: 10,
    })

    expect(virtualizer.getVirtualItems().length).toBeGreaterThan(0)
    dispose()
  })
})

test("clamps oversized offsets with scroll margin and padding changes", () => {
  const options = (paddingEnd: number) => ({
    count: 20,
    estimateSize: () => 60,
    initialOffset: Number.MAX_SAFE_INTEGER,
    initialRect: { width: 800, height: 600 },
    scrollMargin: 64,
    paddingEnd,
    overscan: 1,
    getScrollElement: () => null,
    scrollToFn: () => {},
    observeElementRect: () => {},
    observeElementOffset: () => {},
  })
  const virtualizer = new Virtualizer<HTMLDivElement, HTMLDivElement>(options(64))

  expect(virtualizer.getVirtualItems().map((item) => item.index)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19])

  virtualizer.setOptions(options(600))
  expect(virtualizer.getVirtualItems().map((item) => item.index)).toEqual([18, 19])
})

test("stale pinned indexes do not produce missing virtual items after count shrinks", () => {
  createRoot((dispose) => {
    const [count, setCount] = createSignal(2)
    const pinned = [1]
    const virtualizer = createVirtualizer<HTMLDivElement, HTMLDivElement>({
      get count() {
        return count()
      },
      getScrollElement: () => null,
      estimateSize: () => 60,
      initialRect: { width: 800, height: 600 },
      rangeExtractor: (range) =>
        filterVirtualIndexes([...new Set([...defaultRangeExtractor(range), ...pinned])], range.count),
    })

    expect(virtualizer.getVirtualItems().map((item) => item.index)).toEqual([0, 1])
    setCount(1)
    expect(virtualizer.getVirtualItems().map((item) => item.index)).toEqual([0])
    expect(() => new Map(virtualizer.getVirtualItems().map((item) => [item.key, item]))).not.toThrow()
    dispose()
  })
})

function resizingTimeline() {
  return createRoot((dispose) => {
    const viewport = document.createElement("div")
    document.body.append(viewport)
    onCleanup(() => viewport.remove())
    const state = { session: "owned-session", gesture: false }
    const writes: number[] = []
    const virtualizer = new Virtualizer<HTMLDivElement, HTMLDivElement>({
      count: 5,
      estimateSize: (index) => (index === 4 ? 813 : 800),
      initialOffset: 3670,
      initialRect: { width: 400, height: 471 },
      scrollMargin: 64,
      paddingEnd: 64,
      anchorTo: "end",
      scrollEndThreshold: 80,
      getScrollElement: () => viewport,
      // Keep scroll delivery pending: real resizeItem and scrollToEnd must agree
      // even before a browser scroll event reconciles the native DOM offset.
      observeElementRect: () => {},
      observeElementOffset: () => {},
      scrollToFn: (offset, options) => {
        viewport.scrollTop = Math.max(
          0,
          Math.min(viewport.scrollHeight - viewport.clientHeight, offset + (options.adjustments ?? 0)),
        )
        writes.push(viewport.scrollTop)
      },
    })
    Object.defineProperties(viewport, {
      clientHeight: { value: 471 },
      scrollHeight: { get: () => virtualizer.options.scrollMargin + virtualizer.getTotalSize() },
    })
    viewport.scrollTop = 3670
    virtualizer.scrollElement = viewport
    virtualizer.getVirtualItems()
    virtualizer.shouldAdjustScrollPositionOnItemSizeChange = () => false
    const resizeItem = createBottomAnchoredResize(
      virtualizer,
      () => viewport.isConnected && state.session === "owned-session" && !state.gesture,
    )
    return { viewport, virtualizer, resizeItem, state, writes, dispose }
  })
}
