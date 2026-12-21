import { onCleanup, onMount, type JSX } from "solid-js"
import { useLanguage } from "@/context/language"

// A right-hand sheet shared by the money, decisions and settings panels. It takes focus when it opens.
export function Sheet(props: { title: string; wide?: boolean; onClose: () => void; children: JSX.Element }) {
  const t = useLanguage().t
  let sheet: HTMLElement | undefined
  let opener: HTMLElement | undefined
  onMount(() => {
    const active = document.activeElement
    if (active instanceof HTMLElement && !sheet?.contains(active)) opener = active
    sheet?.focus()
  })
  onCleanup(() => {
    if (!opener?.isConnected || (document.activeElement !== document.body && !sheet?.contains(document.activeElement))) return
    const target = opener
    queueMicrotask(() => { if (target.isConnected && document.activeElement === document.body) target.focus({ preventScroll: true }) })
  })
  return (
    <>
      <div class="board-scrim" aria-hidden="true" onClick={props.onClose} />
      <aside
        ref={sheet}
        class="board-peek money-sheet"
        data-wide={props.wide}
        role="dialog"
        aria-label={props.title}
        tabindex="-1"
      >
        <header class="money-sheet-head">
          <h2 dir="auto">{props.title}</h2>
          <button type="button" class="board-icon-button" aria-label={t("orchestra.money.close")} onClick={props.onClose}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        </header>
        {props.children}
      </aside>
    </>
  )
}
