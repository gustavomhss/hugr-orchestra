import { createMemo } from "solid-js"
import { explorerWireStyle, type ExplorerWireStyle } from "./exploration-wire"

export function ExplorerWireSwatch(props: { origin: string; signature?: ExplorerWireStyle }) {
  const signature = createMemo(() => props.signature ?? explorerWireStyle(props.origin))
  return (
    <svg
      class="atv-origin-swatch"
      viewBox="0 0 24 8"
      aria-hidden="true"
      data-wire-origin={props.origin}
      data-wire-tone={signature().tone}
      data-wire-pattern={signature().pattern}
      data-wire-collision={signature().collision ? "true" : undefined}
      style={{ "--atmap-origin-stroke": `var(--atmap-wire-${signature().tone})` }}
    >
      <path d="M1 4H23" stroke-dasharray={signature().dash} />
    </svg>
  )
}
