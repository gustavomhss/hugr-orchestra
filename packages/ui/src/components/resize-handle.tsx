import { onCleanup, splitProps, type JSX } from "solid-js"

export interface ResizeHandleProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "onResize"> {
  "aria-label": string
  direction: "horizontal" | "vertical"
  edge?: "start" | "end"
  size: number
  min: number
  max: number
  onResize: (size: number) => void
  onReset?: () => void
  onCollapse?: () => void
  /** Called while dragging when size crosses `collapseThreshold`. */
  onCollapseChange?: (collapsed: boolean) => void
  collapseThreshold?: number
}

export function ResizeHandle(props: ResizeHandleProps) {
  const [local, rest] = splitProps(props, [
    "direction",
    "edge",
    "size",
    "min",
    "max",
    "onResize",
    "onReset",
    "onCollapse",
    "onCollapseChange",
    "collapseThreshold",
    "class",
    "classList",
  ])
  const edge = () => local.edge ?? (local.direction === "vertical" ? "start" : "end")
  const clamp = (size: number) => Math.min(local.max, Math.max(local.min, size))
  const sign = (target: Element) => {
    const rtl = local.direction === "horizontal" && getComputedStyle(target).direction === "rtl"
    return (edge() === "start") !== rtl ? -1 : 1
  }
  let stopDrag: (() => void) | undefined
  onCleanup(() => stopDrag?.())

  const handlePointerDown: JSX.EventHandler<HTMLDivElement, PointerEvent> = (event) => {
    if (event.button !== 0 || !event.isPrimary || (event.detail > 1 && !!local.onReset)) return
    stopDrag?.()
    event.preventDefault()
    const target = event.currentTarget
    target.focus({ preventScroll: true })
    const horizontal = local.direction === "horizontal"
    const start = horizontal ? event.clientX : event.clientY
    const startSize = local.size
    const direction = sign(target)
    const threshold = local.collapseThreshold ?? 0
    const onResize = local.onResize
    const onCollapse = local.onCollapse
    const onCollapseChange = local.onCollapseChange
    const pointer = event.pointerId
    const body = document.body.style
    const previous = { userSelect: body.userSelect, overflow: body.overflow }
    let collapsed = false
    body.userSelect = "none"
    body.overflow = "hidden"

    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointer) return
      const current = startSize + ((horizontal ? next.clientX : next.clientY) - start) * direction
      const nextCollapsed = threshold > 0 && current < threshold
      if (nextCollapsed !== collapsed) {
        collapsed = nextCollapsed
        onCollapseChange?.(collapsed)
      }
      onResize(clamp(current))
    }
    const finish = (commit = false) => {
      if (!stopDrag) return
      stopDrag = undefined
      target.removeEventListener("pointermove", move)
      target.removeEventListener("pointerup", up)
      target.removeEventListener("pointercancel", cancel)
      target.removeEventListener("lostpointercapture", cancel)
      window.removeEventListener("blur", cancel)
      if (target.hasPointerCapture?.(pointer)) target.releasePointerCapture(pointer)
      if (body.userSelect === "none") body.userSelect = previous.userSelect
      if (body.overflow === "hidden") body.overflow = previous.overflow
      if (commit && collapsed) onCollapse?.()
      else onCollapseChange?.(false)
    }
    const up = (next: PointerEvent) => {
      if (next.pointerId === pointer) finish(true)
    }
    const cancel = () => finish()
    stopDrag = cancel
    target.setPointerCapture(pointer)
    target.addEventListener("pointermove", move)
    target.addEventListener("pointerup", up)
    target.addEventListener("pointercancel", cancel)
    target.addEventListener("lostpointercapture", cancel)
    window.addEventListener("blur", cancel)
  }

  const handleKeyDown: JSX.EventHandler<HTMLDivElement, KeyboardEvent> = (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return
    if (event.key === "Enter" && (local.onReset || local.onCollapse)) {
      event.preventDefault()
      if (local.onReset) local.onReset()
      else local.onCollapse?.()
      return
    }
    let next: number | undefined
    if (event.key === "Home") next = local.min
    if (event.key === "End") next = local.max
    const decrement = local.direction === "horizontal" ? "ArrowLeft" : "ArrowUp"
    const increment = local.direction === "horizontal" ? "ArrowRight" : "ArrowDown"
    if (event.key === decrement || event.key === increment) {
      const step = event.shiftKey ? 48 : 16
      next = local.size + (event.key === increment ? step : -step) * sign(event.currentTarget)
    }
    if (next === undefined) return
    event.preventDefault()
    local.onResize(clamp(next))
  }

  return (
    <div
      {...rest}
      role="separator"
      tabIndex={0}
      aria-orientation={local.direction === "horizontal" ? "vertical" : "horizontal"}
      aria-valuemin={local.min}
      aria-valuemax={local.max}
      aria-valuenow={clamp(local.size)}
      aria-keyshortcuts={local.onReset || local.onCollapse ? "Enter" : undefined}
      data-component="resize-handle"
      data-direction={local.direction}
      data-edge={edge()}
      classList={{ ...local.classList, [local.class ?? ""]: !!local.class }}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onDblClick={local.onReset}
    />
  )
}
