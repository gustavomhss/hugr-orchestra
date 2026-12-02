import { Index, Show } from "solid-js"
import type { FlowEdge } from "./graph"
import { Ic } from "./ui"

export const edgeKey = (edge: FlowEdge) => `${edge.from}>${edge.to}:${edge.port}`
const MARKER_TONES = ["normal", "blue", "good"]

export type Wire = {
  edge: FlowEdge
  // The path, and the point halfway along it where the wire's tools sit.
  d: string
  mx: number
  my: number
  // A wire that has to go back to an earlier row, drawn with an arrow of its own.
  back: boolean
  on: boolean
  ok: boolean
  dim: boolean
}

// Every wire as one SVG: visible curves, a wider invisible target, and the temporary connection. Labels live with
// the node's ports so an unconnected output keeps its meaning visible too.
export function Wires(props: {
  marker: string
  wires: Wire[]
  // The key of the selected wire.
  selected?: string
  temp?: string
  onPress: (edge: FlowEdge) => void
  onHover: (edge: FlowEdge | undefined) => void
}) {
  const tone = (wire: Wire) => {
    if (edgeKey(wire.edge) === props.selected) return "blue"
    if (wire.ok) return "good"
    return wire.on ? "blue" : "normal"
  }
  return (
    <svg class="wf-wires" width="1" height="1" aria-hidden="true">
      <defs>
        <Index each={MARKER_TONES}>
          {(color) => (
            <marker
              id={`${props.marker}-${color()}`}
              viewBox="0 0 8 8"
              refX="7.2"
              refY="4"
              markerWidth="8"
              markerHeight="8"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M0 0.8 7.4 4 0 7.2z" class={`wf-arrow ${color()}`} />
            </marker>
          )}
        </Index>
      </defs>
      <Index each={props.wires}>
        {(wire) => (
          <>
            <path
              class="wf-wire"
              classList={{
                on: wire().on,
                ok: wire().ok,
                dim: wire().dim,
                sel: edgeKey(wire().edge) === props.selected,
              }}
              d={wire().d}
              marker-end={`url(#${props.marker}-${tone(wire())})`}
            />
            <Show when={wire().back}>
              <path
                class={`wf-arrow ${tone(wire())}`}
                classList={{ dim: wire().dim }}
                d={`M${wire().mx + 4} ${wire().my - 4} L${wire().mx - 3} ${wire().my} L${wire().mx + 4} ${wire().my + 4}z`}
              />
            </Show>
          </>
        )}
      </Index>
      <Index each={props.wires}>
        {(wire) => (
          <path
            class="wf-wire-hit"
            d={wire().d}
            onPointerDown={() => props.onPress(wire().edge)}
            onPointerEnter={() => props.onHover(wire().edge)}
            onPointerLeave={() => props.onHover(undefined)}
          />
        )}
      </Index>
      <Show when={props.temp}>{(d) => <path class="wf-wire-temp" d={d()} />}</Show>
    </svg>
  )
}

// The insert and remove buttons on the middle of a wire.
export function EdgeTools(props: {
  wire: Wire
  insert: string
  unlink: string
  onHover: (edge: FlowEdge | undefined) => void
  onInsert: () => void
  onUnlink: () => void
}) {
  return (
    <div
      class="wf-edge-tools"
      style={{ left: `${props.wire.mx}px`, top: `${props.wire.my}px` }}
      onPointerEnter={() => props.onHover(props.wire.edge)}
      onPointerLeave={() => props.onHover(undefined)}
    >
      <button type="button" aria-label={props.insert} title={props.insert} onClick={() => props.onInsert()}>
        <Ic name="plus" />
      </button>
      <button type="button" aria-label={props.unlink} title={props.unlink} onClick={() => props.onUnlink()}>
        <Ic name="trash" />
      </button>
    </div>
  )
}
