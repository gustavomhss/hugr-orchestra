import { createUniqueId, For, Show } from "solid-js"
import { nodeGlyph, nodeTone } from "./catalog"
import { CanvasGlyph } from "./canvas-glyph"
import { type FlowNode, isEntry } from "./graph"
import { Ic } from "./ui"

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
  run: "",
}

// One node tile with its ports, state badge, label and tools. Pointer gestures (select, drag, connect) are the
// canvas's, read from the node's `data-id` and its ports' `data-port`.
export function CanvasNode(props: {
  node: FlowNode
  x: number
  y: number
  // The labels of its output ports.
  outputs: string[]
  inputSide?: "top"
  outputSide?: "bottom"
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
  const description = createUniqueId()
  const round = () => isEntry(props.node)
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
      data-kind={nodeTone(props.node)}
      data-state={props.overlay?.badge}
      data-input-side={props.inputSide}
      data-output-side={props.outputSide}
      style={{ left: `${props.x}px`, top: `${props.y}px` }}
    >
      <div
        class={`wf-tile k-${nodeTone(props.node)}`}
        role="button"
        tabindex="0"
        aria-label={props.issue ? props.issueLabel : props.node.name}
        aria-pressed={props.selected}
        aria-describedby={description}
        title={props.issue ? props.issueLabel : props.node.name}
        // Keyboard focus selects the node, so Enter opens it and Space adds it to the selection or takes it out. A
        // mouse press keeps focus on the canvas.
        onMouseDown={(event) => event.preventDefault()}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible") && !props.selected) props.onSelect()
        }}
        onKeyDown={(event) => {
          if (event.key !== " " || event.defaultPrevented || event.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) props.onToggle()
        }}
      >
        <CanvasGlyph name={nodeGlyph(props.node)} />
      </div>
      <Show when={!round()}>
        <span class="wf-port in" />
      </Show>
      <For each={props.outputs}>
        {(label, port) => (
          <>
            <span
              class={`wf-port out${props.outputs.length === 2 ? ` p${port()}` : ""}`}
              data-port={port()}
              title={label || props.connect}
            />
            <Show when={label}>
              <span class={`wf-port-label${props.outputs.length === 2 ? ` p${port()}` : ""}`} dir="auto" title={label}>
                {label}
              </span>
            </Show>
          </>
        )}
      </For>
      <Show when={props.overlay?.badge}>
        {(badge) => (
          <span class={`wf-state-badge ${badge()}`} aria-hidden="true">
            <svg viewBox="0 0 12 12" innerHTML={BADGE[badge()]} />
          </span>
        )}
      </Show>
      <Show when={props.issue && !props.overlay?.badge}>
        <span class="wf-validation-badge" aria-hidden="true">
          <Ic name="warn" />
        </span>
      </Show>
      <div class="wf-label">
        <span class="wf-node-name" dir="auto" title={props.node.name}>
          {props.node.name}
        </span>
        <small id={description} class={props.overlay?.subTone ?? ""} dir="auto" title={props.sub}>
          {props.sub}
        </small>
      </div>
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
