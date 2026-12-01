import { shouldMarkBoundaryGesture } from "../message-gesture"

export const markBoundaryGesture = (input: {
  root: HTMLDivElement
  target: EventTarget | null
  delta: number
  onMarkScrollGesture: (target?: EventTarget | null) => void
}) => {
  const nested = input.target instanceof Element ? input.target.closest("[data-scrollable]") : undefined
  const target = nested instanceof HTMLElement ? nested : input.root
  const mark =
    target === input.root ||
    shouldMarkBoundaryGesture({
      delta: input.delta,
      scrollTop: target.scrollTop,
      scrollHeight: target.scrollHeight,
      clientHeight: target.clientHeight,
    })
  if (mark) input.onMarkScrollGesture(input.root)
}
