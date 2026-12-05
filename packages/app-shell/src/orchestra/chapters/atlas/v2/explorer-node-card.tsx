import { Show } from "solid-js"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { NodeKind, nodeIcon } from "./read-context"
import type { AtlasExplorerNode, AtlasOwnerDeclaration } from "./types"
import type { ExplorerDetailLevel } from "./exploration"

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
  related?: boolean
  scopePath?: string
  detailLevel?: ExplorerDetailLevel
  presentation?: "map" | "list"
  owners?: readonly AtlasOwnerDeclaration[]
  onSelect: (id: string) => void
  onInspect?: (id: string) => void
  onDrill?: (id: string) => void
  onInspectKeyboard?: () => void
  register?: (element: HTMLElement) => void
}) {
  const language = useLanguage()
  const spatial = () => props.presentation === "map" && !!props.onInspect
  const path = () => {
    const relative = relativePath(props.node.path || props.node.id, props.scopePath)
    // Repository paths keep external map nodes readable without a ladder of ../.
    // Other presentations retain their existing relative-path comparison.
    return props.presentation === "map" && relative.startsWith("../") ? props.node.path || props.node.id : relative
  }
  return (
    <article
      class="atv-node"
      classList={{ selected: props.selected }}
      data-node-id={props.node.id}
      data-kind={props.node.kind}
      data-related={props.related ? "true" : undefined}
      data-node-detail={props.detailLevel ?? "standard"}
      data-node-presentation={props.presentation ?? "map"}
      data-node-interaction={spatial() ? "select" : "inspect"}
      ref={props.register}
    >
      <Show when={spatial()}>
        <span class="atv-node-port atv-node-port-in" aria-hidden="true" />
        <span class="atv-node-port atv-node-port-out" aria-hidden="true" />
      </Show>
      <button
        type="button"
        class="atv-node-select"
        title={props.node.path || props.node.id}
        aria-label={language.t(
          spatial() ? "orchestra.atlas.exploration.canvas.select" : "orchestra.atlas.v2.inspect",
          { name: props.node.title },
        )}
        aria-pressed={!!props.selected}
        aria-keyshortcuts={props.node.kind !== "file" && props.onDrill ? "Enter" : undefined}
        onDblClick={() => {
          if (props.node.kind !== "file") props.onDrill?.(props.node.id)
          if (props.node.kind === "file") props.onInspect?.(props.node.id)
        }}
        onKeyDown={(event) => {
          if (
            event.key !== "Enter" ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            props.node.kind === "file" ||
            !props.onDrill
          )
            return
          event.preventDefault()
          props.onDrill(props.node.id)
        }}
        onClick={(event) => {
          props.onSelect(props.node.id)
          if (event.detail === 0 && !spatial()) props.onInspectKeyboard?.()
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
            <Show when={!spatial()}>
              <span class="atv-node-purpose atv-node-purpose-missing">
                {language.t("orchestra.atlas.v2.purpose.shortMissing")}
              </span>
            </Show>
          }
        >
          {(purpose) => (
            <span class="atv-node-purpose" title={purpose().text}>
              {purpose().text}
            </span>
          )}
        </Show>
        <Show when={(!spatial() || props.detailLevel === "detail") && path() !== props.node.title && path() !== "."}>
          <code class="atv-node-path" title={props.node.path || props.node.id}>
            {path()}
          </code>
        </Show>
        <Show when={props.detailLevel === "detail" && props.owners?.length}>
          <span class="atv-node-owner">
            <Icon name="agents" />
            <span>{props.owners?.map((owner) => owner.name).join(", ")}</span>
          </span>
        </Show>
        <span class="atv-node-meta">
          <NodeKind node={props.node} />
          <Show when={(props.node.factCount ?? 0) > 0}>
            <span title={language.t("orchestra.atlas.exploration.factCountNote")}>
              {language.plural("orchestra.atlas.v2.facts", props.node.factCount ?? 0, { n: props.node.factCount ?? 0 })}
            </span>
          </Show>
          <Show when={props.node.fileCount !== undefined && props.node.kind !== "file"}>
            <span>
              {language.plural("orchestra.atlas.v2.files", props.node.fileCount ?? 0, { n: props.node.fileCount ?? 0 })}
            </span>
          </Show>
          <Show when={props.detailLevel === "detail" && props.node.kind === "file" && props.node.indexed !== undefined}>
            <span class="atv-node-index">
              <Icon name={props.node.indexed ? "checkc" : "info"} />
              {language.t(
                props.node.indexed ? "orchestra.atlas.exploration.indexed" : "orchestra.atlas.exploration.notIndexed",
              )}
            </span>
          </Show>
        </span>
      </button>
      <Show when={spatial()}>
        <button
          type="button"
          class="atv-node-inspect"
          aria-label={language.t("orchestra.atlas.v2.inspect", { name: props.node.title })}
          title={language.t("orchestra.atlas.v2.inspect", { name: props.node.title })}
          onClick={(event) => {
            props.onInspect?.(props.node.id)
            if (event.detail === 0) props.onInspectKeyboard?.()
          }}
        >
          <Icon name="eye" />
        </button>
      </Show>
      <Show when={props.node.kind !== "file" && props.onDrill}>
        <button
          type="button"
          class="atv-node-drill"
          aria-label={language.t("orchestra.atlas.v2.enter.named", { name: props.node.title })}
          title={language.t("orchestra.atlas.v2.enter.named", { name: props.node.title })}
          onClick={() => props.onDrill?.(props.node.id)}
        >
          <Show when={props.presentation !== "list" && !spatial()}>{language.t("orchestra.atlas.v2.enter")}</Show>
          <Icon name="arrow" />
        </button>
      </Show>
    </article>
  )
}
