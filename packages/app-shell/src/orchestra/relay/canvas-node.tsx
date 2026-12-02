import { For, Show } from "solid-js"
import { hookKey, nodeGlyph, nodeTone, workflowKey } from "./catalog"
import { CARD_HEIGHT, portY } from "./geometry"
import { type FlowNode, isEntry, START, TRIGGER } from "./graph"
import { Ic, NodeGlyph, useRelayCopy } from "./ui"

export type NodeOverlay = {
  badge?: "good" | "bad" | "warm" | "run"
  sub?: string
  subTone?: "good" | "bad" | "warm" | ""
  dim?: boolean
}

const BADGE = {
  good: '<path d="m3 6.2 2 2 4-4.4"/>',
  warm: '<path d="M4.4 3.5v5M7.6 3.5v5"/>',
  bad: '<path d="m3.5 3.5 5 5m0-5-5 5"/>',
  run: '<path d="m4.5 3 4 3-4 3z"/>',
}
// A step with an issue wears a mark as well as the red border, so colour is not the only signal.
const ISSUE = '<path d="M6 3v3.6M6 8.9v.1"/>'

// One readable step card with its ports, state badge and tools. Pointer gestures (select, drag, connect) are the
// canvas's, read from the node's `data-id` and its ports' `data-port`.
export function CanvasNode(props: {
  node: FlowNode
  x: number
  y: number
  // The labels of its output ports.
  outputs: string[]
  overlay?: NodeOverlay
  sub: string
  selected: boolean
  // The only selected node, which keeps its tools up.
  solo: boolean
  issue: boolean
  dragging: boolean
  connect: string
  // What a screen reader says for a step that has an issue.
  issueLabel: string
  openLabel: string
  removeLabel: string
  onSelect: () => void
  // Adds the step to the selection, or takes it out.
  onToggle: () => void
  onOpen: () => void
  onDelete: () => void
}) {
  const copy = useRelayCopy()
  const round = () => isEntry(props.node)
  const kind = () => {
    if (props.node.type === START) return copy.t("orchestra.workflows.type.start")
    if (props.node.type === TRIGGER) return copy.t("orchestra.hooks.type.trigger")
    const workflow = workflowKey(props.node.type)
    if (workflow) return copy.t(`orchestra.workflows.type.${workflow}`)
    const hook = hookKey(props.node.type)
    return hook ? copy.t(`orchestra.hooks.type.${hook}`) : props.node.type
  }
  return (
    <div
      class="wf-node"
      classList={{
        round: round(),
        sel: props.selected,
        issue: props.issue,
        dim: !!props.overlay?.dim,
        dragging: props.dragging,
        solo: props.solo,
      }}
      data-id={props.node.id}
      style={{ left: `${props.x}px`, top: `${props.y}px` }}
    >
      <div
        class={`wf-tile k-${nodeTone(props.node)}`}
        role="button"
        tabindex="0"
        aria-label={props.issue ? props.issueLabel : props.node.name}
        aria-pressed={props.selected}
        title={props.node.name}
        // Keyboard focus selects the node, so Enter opens it and Space adds it to the selection or takes it out. A
        // mouse press keeps focus on the canvas.
        onMouseDown={(event) => event.preventDefault()}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible") && !props.selected) props.onSelect()
        }}
        onKeyDown={(event) => {
          if (event.key !== " ") return
          event.preventDefault()
          props.onToggle()
        }}
      >
        <div class="wf-node-heading">
          <span class="wf-node-glyph">
            <NodeGlyph name={nodeGlyph(props.node)} />
          </span>
          <div class="wf-label">
            <span class="wf-node-kind">{kind()}</span>
            <strong>{props.node.name}</strong>
          </div>
        </div>
        <div class="wf-node-summary" classList={{ "has-state": !!props.overlay?.badge || props.issue }}>
          <Show when={props.overlay?.badge}>
            {(badge) => (
              <span class={`wf-state-badge ${badge()}`} aria-hidden="true">
                <svg viewBox="0 0 12 12" innerHTML={BADGE[badge()]} />
              </span>
            )}
          </Show>
          <Show when={props.issue && !props.overlay?.badge}>
            <span class="wf-state-badge bad" aria-hidden="true">
              <svg viewBox="0 0 12 12" innerHTML={ISSUE} />
            </span>
          </Show>
          <small class={props.overlay?.subTone ?? ""} title={props.sub}>
            {props.sub || kind()}
          </small>
        </div>
      </div>
      <Show when={!round()}>
        <span class="wf-port in" style={{ top: `${CARD_HEIGHT / 2}px` }} />
      </Show>
      <For each={props.outputs}>
        {(label, port) => (
          <span
            class={`wf-port out${props.outputs.length === 2 ? ` p${port()}` : ""}`}
            data-port={port()}
            title={label || props.connect}
            style={{ top: `${portY({ x: 0, y: 0 }, port(), props.outputs.length)}px` }}
          />
        )}
      </For>
      <div class="wf-node-tools">
        <button type="button" aria-label={props.openLabel} title={props.openLabel} onClick={() => props.onOpen()}>
          <Ic name="edit" />
        </button>
        <Show when={props.node.type !== "relay.startTrigger"}>
          <button
            type="button"
            aria-label={props.removeLabel}
            title={props.removeLabel}
            onClick={() => props.onDelete()}
          >
            <Ic name="trash" />
          </button>
        </Show>
      </div>
    </div>
  )
}
