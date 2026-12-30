import { createMemo, createSignal, For, Show } from "solid-js"
import { useI18n } from "@orchestra/ui/context/i18n"
import type { ProtectedContextSnapshot } from "../transcript-model"

const SNAPSHOT_PAGE_SIZE = 8

function ProtectedCheckpointDisclosure(props: { snapshot: ProtectedContextSnapshot }) {
  const i18n = useI18n()
  const [open, setOpen] = createSignal(false)
  const [page, setPage] = createSignal(0)
  const total = () => props.snapshot.items.length
  const lastPage = () => Math.max(0, Math.ceil(total() / SNAPSHOT_PAGE_SIZE) - 1)
  const currentPage = () => Math.min(page(), lastPage())
  const start = () => currentPage() * SNAPSHOT_PAGE_SIZE
  const visible = createMemo(() => props.snapshot.items.slice(start(), start() + SNAPSHOT_PAGE_SIZE))

  return (
    <details data-slot="protected-checkpoint" onToggle={(event) => {
      setOpen(event.currentTarget.open)
      if (!event.currentTarget.open) setPage(0)
    }}>
      <summary>{i18n.t("ui.messagePart.protected.title", { count: total() })}</summary>
      <Show when={open()}>
        <div data-slot="protected-checkpoint-body">
          <p>{i18n.t("ui.messagePart.protected.historical")}</p>
          <p>{i18n.t(props.snapshot.ownerKind === "human"
            ? "ui.messagePart.protected.ownerHuman" : "ui.messagePart.protected.ownerDelegator")}</p>
          <Show when={total() > 0} fallback={<p>{i18n.t("ui.messagePart.protected.empty")}</p>}>
            <ol start={start() + 1}>
              <For each={visible()}>{(item) => (
                <li>
                  <div data-slot="protected-checkpoint-item">
                    {item.id} · {i18n.t(item.section === "rules"
                      ? "ui.messagePart.protected.rule"
                      : item.by === "agreed" ? "ui.messagePart.protected.agreed" : "ui.messagePart.protected.decision")}
                  </div>
                  <blockquote>{item.quote}</blockquote>
                </li>
              )}</For>
            </ol>
            <Show when={lastPage() > 0}>
              <div data-slot="protected-checkpoint-pages">
                <button type="button" disabled={currentPage() === 0} onClick={() => setPage(currentPage() - 1)}>
                  {i18n.t("ui.common.back")}
                </button>
                <span aria-live="polite">{i18n.t("ui.messagePart.protected.range", {
                  from: start() + 1, to: Math.min(start() + SNAPSHOT_PAGE_SIZE, total()), count: total(),
                })}</span>
                <button type="button" disabled={currentPage() === lastPage()} onClick={() => setPage(currentPage() + 1)}>
                  {i18n.t("ui.common.next")}
                </button>
              </div>
            </Show>
          </Show>
        </div>
      </Show>
    </details>
  )
}

export function MessageDivider(props: { label: string; snapshot?: ProtectedContextSnapshot }) {
  return (
    <div data-component="compaction-part">
      <div data-slot="compaction-part-divider">
        <span data-slot="compaction-part-line" />
        <span data-slot="compaction-part-label" class="text-12-regular text-text-weak">
          {props.label}
        </span>
        <span data-slot="compaction-part-line" />
      </div>
      <Show when={props.snapshot}>{(snapshot) => <ProtectedCheckpointDisclosure snapshot={snapshot()} />}</Show>
    </div>
  )
}
