import type { Virtualizer } from "@tanstack/solid-virtual"
import { onCleanup } from "solid-js"

export function createBottomAnchoredResize(
  virtualizer: Virtualizer<HTMLDivElement, HTMLDivElement>,
  canAnchor: () => boolean,
) {
  const resizeItem = virtualizer.resizeItem
  let active = true
  let scheduled = false
  onCleanup(() => {
    active = false
  })

  return (index: number, size: number) => {
    if (!active) return
    resizeItem(index, size)
    if (scheduled || !canAnchor()) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (!active || !canAnchor()) return
      // Core already applies the size delta. Resolve the end from the current DOM
      // after the resize batch; adding the delta again pulls a shrinking tail up.
      virtualizer.scrollToEnd()
    })
  }
}
