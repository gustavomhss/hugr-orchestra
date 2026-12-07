import { createMemo, For, Show } from "solid-js"
import { useLanguage } from "../../../../context/language"
import { Icon } from "../kit/chips"
import { NodeKind, nodeIcon } from "./read-context"
import type { AtlasExplorerNode, AtlasOwnerDeclaration } from "./types"
import type { ExplorerDetailLevel } from "./exploration"
import { explorerWireStyle, type ExplorerWireStyle } from "./exploration-wire"
import { ExplorerWireSwatch } from "./explorer-wire-swatch"

export type ExplorerNodePort = { x: number; y: number; outgoing: boolean }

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
  disabled?: boolean
  describedBy?: string
  related?: boolean
  scopePath?: string
  showPath?: boolean
  detailLevel?: ExplorerDetailLevel
  presentation?: "map" | "list"
  origin?: boolean
  wireStyle?: ExplorerWireStyle
  ports?: readonly ExplorerNodePort[]
  owners?: readonly AtlasOwnerDeclaration[]
  onSelect: (id: string) => void
  onFocus?: (id: string) => void
  tabIndex?: number
  register?: (element: HTMLElement) => void
}) {
  const language = useLanguage()
  const spatial = () => props.presentation === "map"
  const signature = createMemo(() => props.wireStyle ?? explorerWireStyle(props.node.id))
  const path = () => {
    if (props.showPath) return props.node.path || props.node.id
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
      data-path-required={props.showPath ? "true" : undefined}
      data-node-interaction="inspect"
      data-wire-collision={signature().collision ? "true" : undefined}
      style={{ "--atmap-origin-stroke": `var(--atmap-wire-${signature().tone})` }}
      ref={props.register}
    >
      <Show when={spatial()}>
        <For each={props.ports}>
          {(port) => (
            <span
              class="atv-node-port"
              classList={{ "atv-node-port-out": port.outgoing, "atv-node-port-in": !port.outgoing }}
              aria-hidden="true"
              data-wire-origin={port.outgoing ? props.node.id : undefined}
              data-wire-tone={port.outgoing ? signature().tone : undefined}
              style={{ left: `calc(${port.x}px - var(--atmap-line))`, top: `calc(${port.y}px - var(--atmap-line))` }}
            />
          )}
        </For>
      </Show>
      <button
        type="button"
        class="atv-node-select"
        title={props.node.path || props.node.id}
        aria-label={language.t("orchestra.atlas.exploration.reader.inspectPath", {
          name: props.node.title,
          path: props.node.path || props.node.id,
        })}
        aria-pressed={!!props.selected}
        aria-describedby={props.describedBy}
        disabled={props.disabled}
        tabindex={props.tabIndex}
        onFocus={() => props.onFocus?.(props.node.id)}
        onClick={() => { if (!props.disabled) props.onSelect(props.node.id) }}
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
        <Show when={props.showPath || (path() !== props.node.title && path() !== ".")}>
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
          <Show when={spatial() && props.origin}>
            <ExplorerWireSwatch origin={props.node.id} signature={signature()} />
          </Show>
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
    </article>
  )
}
