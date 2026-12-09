import { createEffect, createSignal, createUniqueId, For, type JSX, on, Show } from "solid-js"
import { Dialog } from "@kobalte/core/dialog"
import { createStore } from "solid-js/store"
import { nodeGlyph, nodeTone } from "./catalog"
import { type Flow, type FlowNode, updateNode } from "./graph"
import { Ic, NodeGlyph, useRelayCopy } from "./ui"

// Node details: a three-column layer over the canvas (input, parameters, output) with previous and next.
// With `runs` off there is no run data to show, so the parameters stand alone, followed by an optional summary.
// The editor owns its URL; Escape and the close buttons return to the canvas.
export function NodeDetails(props: {
  node: FlowNode
  kind: string
  previous?: FlowNode
  next?: FlowNode
  position?: { index: number; total: number }
  runs?: boolean
  input: JSX.Element
  params: JSX.Element
  output: JSX.Element
  summary?: JSX.Element
  save: JSX.Element
  actions?: JSX.Element
  readOnly?: boolean
  onNav: (id: string) => void
  onClose: () => void
}) {
  const copy = useRelayCopy()
  const title = createUniqueId()
  const [view, setView] = createStore({ pane: "params" })
  const previous = document.activeElement
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <Dialog.Portal>
        <div class="wf-scope">
          <div class="wf-modal-layer">
            <Dialog.Overlay class="wf-modal-backdrop" />
            <Dialog.Content
              class={props.runs === false ? "mx-dialog wf-ndv single" : "mx-dialog wf-ndv"}
              aria-labelledby={title}
              data-component="relay-node-details"
              onEscapeKeyDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
                props.onClose()
              }}
              onOpenAutoFocus={(event) => {
                event.preventDefault()
                const dialog = event.currentTarget as HTMLElement
                const target =
                  dialog.querySelector<HTMLElement>("[data-focus-phase]:not(:disabled)") ??
                  dialog.querySelector<HTMLElement>('[aria-invalid="true"]:not(:disabled)') ??
                  dialog.querySelector<HTMLElement>("[data-autofocus]:not(:disabled)") ??
                  dialog.querySelector<HTMLElement>("button:not(:disabled)")
                target?.focus()
              }}
              onCloseAutoFocus={(event) => {
                event.preventDefault()
                if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
              }}
            >
              <header class="mx-dialog-head">
                <div class="wf-ndv-title">
                  <span class={`wf-pick-tile k-${nodeTone(props.node)}`}>
                    <NodeGlyph name={nodeGlyph(props.node)} />
                  </span>
                  <div>
                    <p>{props.kind}</p>
                    <Dialog.Title as="h2" id={title}>
                      {props.node.name || copy.t("orchestra.workflows.details.untitled")}
                    </Dialog.Title>
                  </div>
                </div>
                <div class="wf-ndv-nav">
                  <button
                    type="button"
                    class="mx-btn icon"
                    disabled={!props.previous}
                    aria-label={copy.t("orchestra.workflows.details.previous", { name: props.previous?.name ?? "" })}
                    title={
                      props.previous
                        ? copy.t("orchestra.workflows.details.previous", { name: props.previous.name })
                        : copy.t("orchestra.workflows.details.first")
                    }
                    onClick={() => props.previous && props.onNav(props.previous.id)}
                  >
                    <Ic name="back" />
                  </button>
                  <Show when={props.position}>
                    {(position) => (
                      <span class="wf-ndv-position" aria-hidden="true">
                        {position().index} / {position().total}
                      </span>
                    )}
                  </Show>
                  <button
                    type="button"
                    class="mx-btn icon"
                    disabled={!props.next}
                    aria-label={copy.t("orchestra.workflows.details.next", { name: props.next?.name ?? "" })}
                    title={
                      props.next
                        ? copy.t("orchestra.workflows.details.next", { name: props.next.name })
                        : copy.t("orchestra.workflows.details.last")
                    }
                    onClick={() => props.next && props.onNav(props.next.id)}
                  >
                    <Ic name="next" />
                  </button>
                  {props.actions}
                  <button
                    type="button"
                    class="mx-btn icon"
                    aria-label={copy.t("orchestra.workflows.details.close")}
                    title={copy.t("orchestra.workflows.details.close")}
                    onClick={props.onClose}
                  >
                    <Ic name="close" />
                  </button>
                </div>
              </header>
              <Show when={props.runs !== false}>
                <div
                  class="wf-ndv-switcher wf-range"
                  role="group"
                  aria-label={copy.t("orchestra.workflows.details.view")}
                >
                  <For each={["params", "input", "output"] as const}>
                    {(pane) => (
                      <button type="button" aria-pressed={view.pane === pane} onClick={() => setView("pane", pane)}>
                        {copy.t(`orchestra.workflows.details.${pane}`)}
                      </button>
                    )}
                  </For>
                </div>
              </Show>
              <div class="wf-ndv-body">
                <Show when={props.runs !== false}>
                  <div
                    class="wf-ndv-col"
                    data-active={view.pane === "input"}
                    role="region"
                    aria-label={copy.t("orchestra.workflows.details.input")}
                  >
                    {props.input}
                  </div>
                </Show>
                <div
                  class="wf-ndv-col mid"
                  data-active={props.runs === false || view.pane === "params"}
                  role="region"
                  aria-label={copy.t("orchestra.workflows.details.params")}
                >
                  <fieldset class="wf-params" disabled={props.readOnly}>
                    {props.params}
                  </fieldset>
                  <Show when={props.summary}>{(summary) => <div class="wf-ndv-summary">{summary()}</div>}</Show>
                </div>
                <Show when={props.runs !== false}>
                  <div
                    class="wf-ndv-col"
                    data-active={view.pane === "output"}
                    role="region"
                    aria-label={copy.t("orchestra.workflows.details.output")}
                  >
                    {props.output}
                  </div>
                </Show>
              </div>
              <footer class="mx-dialog-foot">
                {props.save}
                <button type="button" class="mx-btn primary" data-relay-done onClick={props.onClose}>
                  {copy.t("orchestra.workflows.details.done")}
                </button>
              </footer>
            </Dialog.Content>
          </div>
        </div>
      </Dialog.Portal>
    </Dialog>
  )
}

// A column head with an optional Summary / JSON switch.
export function ColumnHead(props: {
  title: string
  view?: "summary" | "json"
  onView?: (view: "summary" | "json") => void
}) {
  const copy = useRelayCopy()
  return (
    <div class="wf-col-head">
      <h3>{props.title}</h3>
      <Show when={props.onView}>
        <div class="wf-mini-seg" role="group" aria-label={copy.t("orchestra.workflows.details.view")}>
          <button type="button" aria-pressed={props.view === "summary"} onClick={() => props.onView?.("summary")}>
            {copy.t("orchestra.workflows.details.summary")}
          </button>
          <button type="button" aria-pressed={props.view === "json"} onClick={() => props.onView?.("json")}>
            JSON
          </button>
        </div>
      </Show>
    </div>
  )
}

export function Rows(props: { rows: [string, string | undefined][] }) {
  return (
    <dl class="wf-kv">
      {props.rows
        .filter((row) => row[1] !== undefined && row[1] !== "")
        .map(([key, value]) => (
          <>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </>
        ))}
    </dl>
  )
}

// One column body that switches between a summary and the raw JSON it summarises.
export function Switchable(props: { title: string; json: unknown; children: JSX.Element }) {
  const [view, setView] = createSignal<"summary" | "json">("summary")
  return (
    <>
      <ColumnHead title={props.title} view={view()} onView={setView} />
      <Show when={view() === "summary"} fallback={<pre class="mx-log wf-json-reader" dir="ltr" tabIndex={0} aria-label={props.title}>{JSON.stringify(props.json, null, 2)}</pre>}>
        {props.children}
      </Show>
    </>
  )
}

export function Empty(props: { children: JSX.Element }) {
  return <div class="wf-col-empty" role="status">{props.children}</div>
}

// A one-line field drops pasted line breaks and glues the lines together without a word. The paste is refused instead,
// and `refused` says so.
export function pasteOneLine(event: ClipboardEvent, refused: () => void) {
  if (!/[\r\n]/.test(event.clipboardData?.getData("text") ?? "")) return
  event.preventDefault()
  refused()
}

export function NodeNameField(props: { flow: Flow; node: FlowNode; onChange: (flow: Flow) => void }) {
  const copy = useRelayCopy()
  const id = createUniqueId()
  const [draft, setDraft] = createStore({ name: props.node.name, error: "" as "" | "required" | "taken" | "lines" })
  createEffect(
    on(
      () => [props.node.id, props.node.name],
      (next, previous) => {
        if (next[0] === previous?.[0] && next[1] === draft.name.trim()) return
        setDraft({ name: props.node.name, error: "" })
      },
      { defer: true },
    ),
  )
  // A refused paste leaves the typed name as it was, so it never keeps the field from closing.
  const blocked = () => draft.error === "required" || draft.error === "taken"
  return (
    <label class="mx-field" classList={{ invalid: !!draft.error }}>
      <span id={`${id}-label`}>{copy.t("orchestra.workflows.details.name")}</span>
      <input
        value={draft.name}
        dir="auto"
        data-autofocus=""
        aria-labelledby={`${id}-label`}
        aria-invalid={!!draft.error}
        aria-describedby={draft.error ? id : undefined}
        onInput={(event) => {
          const value = event.currentTarget.value
          const name = value.trim()
          const taken = props.flow.nodes.some((node) => node.id !== props.node.id && node.name === name)
          setDraft({ name: value, error: !name ? "required" : taken ? "taken" : "" })
          if (!name || taken || name === props.node.name) return
          props.onChange(updateNode(props.flow, props.node.id, { name }))
        }}
        onPaste={(event) => pasteOneLine(event, () => setDraft("error", "lines"))}
        onBlur={() => !blocked() && setDraft({ name: props.node.name, error: "" })}
        on:keydown={(event) => {
          if (event.isComposing) return
          if (event.key === "Enter" && !blocked()) event.currentTarget.blur()
          if (event.key !== "Escape" || !draft.error) return
          event.preventDefault()
          event.stopPropagation()
          setDraft({ name: props.node.name, error: "" })
        }}
      />
      <Show when={draft.error}>
        <span id={id} class="mx-hint" role="alert" style={{ color: "var(--mx-bad)" }}>
          {copy.t(
            draft.error === "required"
              ? "orchestra.workflows.details.nameRequired"
              : draft.error === "lines"
                ? "orchestra.workflows.details.nameOneLine"
                : "orchestra.workflows.details.nameTaken",
          )}
        </span>
      </Show>
    </label>
  )
}
