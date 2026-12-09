/** Follow the focused element through open shadow roots for session keyboard handling. */
export function deepActiveElement() {
  let current: Element | null = document.activeElement
  while (current instanceof HTMLElement && current.shadowRoot?.activeElement) {
    current = current.shadowRoot.activeElement
  }
  return current instanceof HTMLElement ? current : undefined
}

/** A deferred focus restoration must not override a newer explicit focus intent. */
export function captureFocusRestoration() {
  const origin = typeof document === "undefined" ? undefined : document.activeElement
  return () => document.activeElement === origin || document.activeElement === document.body
}
