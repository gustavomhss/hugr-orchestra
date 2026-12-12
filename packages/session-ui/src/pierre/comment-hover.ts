export type HoverCommentLine = {
  lineNumber: number
  side?: "additions" | "deletions"
}

const pointerPositions = new WeakMap<HTMLButtonElement, Pick<PointerEvent, "clientX" | "clientY">>()

export function createHoverCommentUtility(props: {
  label: string
  getHoveredLine: () => HoverCommentLine | undefined
  onSelect: (line: HoverCommentLine) => void
}) {
  if (typeof document === "undefined") return

  const button = document.createElement("button")
  button.type = "button"
  button.ariaLabel = props.label
  button.setAttribute("data-line-comment-gutter", "")
  button.textContent = "+"
  button.style.width = "20px"
  button.style.height = "20px"
  button.style.display = "flex"
  button.style.alignItems = "center"
  button.style.justifyContent = "center"
  button.style.border = "none"
  button.style.borderRadius = "var(--radius-md)"
  button.style.background = "var(--icon-interactive-base)"
  button.style.color = "var(--white)"
  button.style.boxShadow = "var(--shadow-xs)"
  button.style.fontSize = "14px"
  button.style.lineHeight = "1"
  button.style.cursor = "pointer"
  button.style.position = "relative"
  button.style.left = "30px"
  button.style.top = "calc((var(--diffs-line-height, 24px) - 20px) / 2)"

  let line: HoverCommentLine | undefined

  const sync = () => {
    const next = props.getHoveredLine()
    if (!next) return
    line = next
  }

  // The hovered line changes when the pointer moves or when content scrolls under
  // a stationary pointer, so track both with passive listeners instead of polling
  // every animation frame. There is no teardown hook for this utility; like the
  // rAF loop this replaced, the listeners self-detach on the first event after
  // the button leaves the DOM.
  const onHoverInvalidated = (event: Event) => {
    if (!button.isConnected) {
      document.removeEventListener("pointermove", onHoverInvalidated)
      document.removeEventListener("scroll", onHoverInvalidated, true)
      return
    }
    if (event instanceof PointerEvent && event.isTrusted && event.pointerType === "mouse")
      pointerPositions.set(button, { clientX: event.clientX, clientY: event.clientY })
    sync()
  }

  const open = () => {
    const next = props.getHoveredLine() ?? line
    if (!next) return
    props.onSelect(next)
  }

  document.addEventListener("pointermove", onHoverInvalidated, { passive: true })
  document.addEventListener("scroll", onHoverInvalidated, { passive: true, capture: true })
  button.addEventListener("mouseenter", sync)
  button.addEventListener("mousemove", sync)
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault()
    event.stopPropagation()
    sync()
  })
  button.addEventListener("mousedown", (event) => {
    event.preventDefault()
    event.stopPropagation()
    sync()
  })
  button.addEventListener("click", (event) => {
    event.preventDefault()
    event.stopPropagation()
    open()
  })

  return button
}

/** Pierre replaces the number column when the async highlighter redraws the same diff. */
export function preserveDiffCommentGutter<A>(host: HTMLElement | undefined, render: () => A): A {
  const root = host?.shadowRoot
  const button = host?.querySelector<HTMLButtonElement>("button[data-line-comment-gutter]")
  const slot = button?.parentElement?.assignedSlot
  const gutter = slot?.closest<HTMLElement>("[data-gutter-utility-slot]")
  const row = gutter?.closest<HTMLElement>("[data-column-number]")
  const code = row?.closest("[data-code]")
  const index = row?.dataset.lineIndex
  if (!root || !button || !gutter || !row || !code || index === undefined) return render()
  const document = button.ownerDocument
  const focused = document.activeElement === button
  const pointer = row.hasAttribute("data-hovered") ? pointerPositions.get(button) : undefined
  if (!focused && !pointer) return render()
  const pre = row.closest("pre")

  const result = render()
  if (!button.isConnected) return result
  const column = code.hasAttribute("data-unified") ? "unified" : code.hasAttribute("data-deletions") ? "deletions" : "additions"
  const replacement = row.isConnected ? row : root.querySelector<HTMLElement>(
    `[data-code][data-${column}] [data-column-number][data-line-index="${CSS.escape(index)}"]`,
  )
  if (!replacement || replacement.dataset.columnNumber !== row.dataset.columnNumber) return result

  if (!gutter.isConnected && pointer) {
    const hit = root.elementFromPoint?.(pointer.clientX, pointer.clientY)
      ?.closest<HTMLElement>("[data-column-number], [data-line]")
    if (hit?.dataset.lineIndex === index && hit.closest("[data-code]") === replacement.closest("[data-code]")) {
      // Rebind Pierre's hover only when the real pointer still hits the same line after layout.
      replacement.dispatchEvent(new PointerEvent("pointermove", {
        ...pointer, pointerType: "mouse", bubbles: true, composed: true,
      }))
    }
  }

  if (!focused || (document.activeElement !== document.body && document.activeElement !== button)) return result
  if (!gutter.isConnected && pre && pre === replacement.closest("pre") && !button.parentElement?.assignedSlot) {
    const bounds = replacement.getBoundingClientRect()
    const hit = root.elementFromPoint?.(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
    // The same live manager still owns this slot. Restore focus without creating hover elsewhere.
    if (hit?.closest("[data-column-number]") === replacement) replacement.appendChild(gutter)
  }
  if (document.activeElement !== button && gutter.parentElement === replacement && button.parentElement?.assignedSlot === slot)
    button.focus({ preventScroll: true })
  return result
}
