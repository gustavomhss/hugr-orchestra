import { For, Index, Show } from "solid-js"
import { CARD_WIDTH, portY } from "./geometry"
import type { FlowEdge, FlowNode } from "./graph"
import { Ic } from "./ui"

export const edgeKey = (edge: FlowEdge) => `${edge.from}>${edge.to}:${edge.port}`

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
  from: { node: FlowNode; x: number; y: number }
}

// Every wire as one SVG: the visible paths, a wider invisible path to hit each one, the output labels of nodes with
// two outputs, and the dashed wire being dragged out of a port.
export function Wires(props: {
  marker: string
  wires: Wire[]
  // The key of the selected wire.
  selected?: string
  // The labels of a node's output ports.
  outputs: (node: FlowNode) => string[]
  temp?: string
  onPress: (edge: FlowEdge) => void
  onHover: (edge: FlowEdge | undefined) => void
}) {
  return (
    <svg class="wf-wires" width="1" height="1" aria-hidden="true">
      <defs>
        <For each={["base", "on", "ok"]}>
          {(tone) => (
            <marker
              id={`${props.marker}-${tone}`}
              viewBox="0 0 8 8"
              refX="7.2"
              refY="4"
              markerWidth="7"
              markerHeight="7"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path d="M1 1 7 4 1 7" class={`wf-arrow ${tone}`} />
            </marker>
          )}
        </For>
      </defs>
      <Index each={props.wires}>
        {(wire) => {
          const labels = () => props.outputs(wire().from.node)
          return (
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
                marker-end={`url(#${props.marker}-${wire().ok ? "ok" : wire().on || edgeKey(wire().edge) === props.selected ? "on" : "base"})`}
              />
              <Show when={wire().back}>
                <path
                  class="wf-return-arrow"
                  classList={{ on: wire().on || edgeKey(wire().edge) === props.selected, ok: wire().ok }}
                  d={`M${wire().mx + 4} ${wire().my - 4} L${wire().mx - 3} ${wire().my} L${wire().mx + 4} ${wire().my + 4}z`}
                />
              </Show>
              <Show when={labels().length === 2 && labels()[wire().edge.port]}>
                {(label) => (
                  <g
                    class="wf-port-caption"
                    transform={`translate(${wire().from.x + CARD_WIDTH + 12} ${portY(wire().from, wire().edge.port, 2) - 27})`}
                  >
                    <rect width={Math.max(36, label().length * 7 + 16)} height="22" rx="7" />
                    <text class="wf-port-label" x="8" y="15">
                      {label()}
                    </text>
                  </g>
                )}
              </Show>
            </>
          )
        }}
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
