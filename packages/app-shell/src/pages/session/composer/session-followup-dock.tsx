import { For, Show, createMemo, createUniqueId } from "solid-js"
import { createStore } from "solid-js/store"
import { Button } from "@orchestra/ui/button"
import { DockTray } from "@orchestra/ui/dock-surface"
import { IconButton } from "@orchestra/ui/icon-button"
import { useLanguage } from "@/context/language"

export function SessionFollowupDock(props: {
  items: { id: string; text: string }[]
  sending?: string
  onSend: (id: string) => void
  onEdit: (id: string) => void
}) {
  const language = useLanguage()
  const listID = createUniqueId()
  const [store, setStore] = createStore({
    collapsed: false,
  })

  const toggle = () => setStore("collapsed", (value) => !value)
  const total = createMemo(() => props.items.length)
  const label = createMemo(() => language.plural("session.followupDock.summary", total()))
  const preview = createMemo(() => props.items[0]?.text ?? "")

  return (
    <DockTray
      data-component="session-followup-dock"
      style={{
        "margin-bottom": "-0.875rem",
        "border-bottom-left-radius": 0,
        "border-bottom-right-radius": 0,
      }}
    >
      <div
        class="ps-3 pe-2 py-2 flex min-w-0 items-center gap-2 cursor-pointer"
        onClick={toggle}
      >
        <span class="min-w-0 text-13-medium text-text-strong break-words">{label()}</span>
        <Show when={store.collapsed && preview()}>
          <span class="min-w-0 flex-1 truncate text-13-regular text-text-base" dir="auto" title={preview()}>{preview()}</span>
        </Show>
        <div class="ms-auto shrink-0">
          <IconButton
            data-collapsed={store.collapsed ? "true" : "false"}
            aria-expanded={!store.collapsed}
            aria-controls={store.collapsed ? undefined : listID}
            icon="chevron-down"
            size="normal"
            variant="ghost"
            style={{ transform: `rotate(${store.collapsed ? 180 : 0}deg)` }}
            onMouseDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
            }}
            onClick={(event) => {
              event.stopPropagation()
              toggle()
            }}
            aria-label={
              store.collapsed ? language.t("session.followupDock.expand") : language.t("session.followupDock.collapse")
            }
          />
        </div>
      </div>

      <Show when={store.collapsed}>
        <div class="h-5" aria-hidden="true" />
      </Show>

      <Show when={!store.collapsed}>
        <div id={listID} class="px-3 pb-7 flex flex-col gap-1.5 max-h-42 overflow-y-auto overscroll-contain [scrollbar-width:thin] scroll-py-2" aria-busy={!!props.sending}>
          <For each={props.items}>
            {(item) => (
              <div class="flex flex-wrap items-center gap-2 min-w-0 py-2 border-b border-border-weaker-base last:border-b-0">
                <span class="min-w-0 flex-[1_1_10rem] break-words whitespace-pre-wrap text-13-regular text-text-strong [overflow-wrap:anywhere]" dir="auto">{item.text}</span>
                <Button
                  size="small"
                  variant="secondary"
                  class="shrink-0 max-w-full whitespace-normal"
                  aria-busy={props.sending === item.id}
                  disabled={!!props.sending}
                  onClick={() => props.onSend(item.id)}
                >
                  {language.t("session.followupDock.sendNow")}
                </Button>
                <Button
                  size="small"
                  variant="ghost"
                  class="shrink-0"
                  disabled={!!props.sending}
                  onClick={() => props.onEdit(item.id)}
                >
                  {language.t("session.followupDock.edit")}
                </Button>
              </div>
            )}
          </For>
        </div>
      </Show>
    </DockTray>
  )
}
