import { Show } from "solid-js"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { NodeKind, nodeIcon } from "./read-context"
import type { AtlasExplorerNode } from "./types"

function relativePath(path: string, scope: string | undefined) {
  if (!scope || scope === ".") return path
  const parent = scope.split("/").filter(Boolean)
  const child = path.split("/").filter(Boolean)
  let shared = 0
  while (shared < parent.length && parent[shared] === child[shared]) shared++
  return [...parent.slice(shared).map(() => ".."), ...child.slice(shared)].join("/") || "."
}

export function ExplorerNodeCard(props: {
  node: AtlasExplorerNode
  selected?: boolean
  scopePath?: string
  onSelect: (id: string) => void
  onDrill?: (id: string) => void
  onInspectKeyboard?: () => void
  register?: (element: HTMLElement) => void
}) {
  const language = useLanguage()
  const path = () => relativePath(props.node.path || props.node.id, props.scopePath)
  return (
    <article
      class="atv-node"
      classList={{ selected: props.selected }}
      data-node-id={props.node.id}
      data-kind={props.node.kind}
      ref={props.register}
    >
      <button
        type="button"
        class="atv-node-select"
        title={props.node.path || props.node.id}
        aria-label={language.t("orchestra.atlas.v2.inspect", { name: props.node.title })}
        aria-pressed={!!props.selected}
        onClick={(event) => {
          props.onSelect(props.node.id)
          if (event.detail === 0) props.onInspectKeyboard?.()
        }}
      >
        <span class="atv-node-title">
          <span class="atv-node-icon">
            <Icon name={nodeIcon(props.node)} />
          </span>
          <strong>{props.node.title}</strong>
        </span>
        <Show
          when={props.node.purpose}
          fallback={
            <Show when={path() !== props.node.title && path() !== "."}>
              <code class="atv-node-path">{path()}</code>
            </Show>
          }
        >
          {(purpose) => <span class="atv-node-purpose">{purpose().text}</span>}
        </Show>
        <span class="atv-node-meta">
          <NodeKind node={props.node} />
          <Show when={(props.node.factCount ?? 0) > 0}>
            <span>
              {language.plural("orchestra.atlas.v2.facts", props.node.factCount ?? 0, { n: props.node.factCount ?? 0 })}
            </span>
          </Show>
          <Show when={props.node.fileCount !== undefined && props.node.kind !== "file"}>
            <span>
              {language.plural("orchestra.atlas.v2.files", props.node.fileCount ?? 0, { n: props.node.fileCount ?? 0 })}
            </span>
          </Show>
        </span>
      </button>
      <Show when={props.node.kind !== "file" && props.onDrill}>
        <button
          type="button"
          class="atv-node-drill"
          aria-label={language.t("orchestra.atlas.v2.enter.named", { name: props.node.title })}
          onClick={() => props.onDrill?.(props.node.id)}
        >
          {language.t("orchestra.atlas.v2.enter")}
          <Icon name="arrow" />
        </button>
      </Show>
    </article>
  )
}
