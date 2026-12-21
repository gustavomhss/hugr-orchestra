import { For, Show, createEffect, createMemo, createUniqueId } from "solid-js"
import { createStore } from "solid-js/store"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { Icon as IconV2 } from "@orchestra/ui/v2/icon"
import { IconButtonV2 } from "@orchestra/ui/v2/icon-button-v2"
import { useLanguage } from "@/context/language"

export function SessionRevertDock(props: {
  items: { id: string; text: string }[]
  restoring?: string
  disabled?: boolean
  onRestore: (id: string) => void
}) {
  const language = useLanguage()
  const listID = createUniqueId()
  const [store, setStore] = createStore({
    collapsed: true,
  })

  createEffect(() => {
    props.items.length
    props.items[0]?.id
    setStore("collapsed", true)
  })

  const toggle = () => setStore("collapsed", (value) => !value)
  const total = createMemo(() => props.items.length)
  const label = createMemo(() => language.plural("session.revertDock.summary", total()))
  const preview = createMemo(() => props.items[0]?.text ?? "")

  return (
    <div
      data-component="session-revert-dock"
      class="w-full overflow-hidden rounded-xl border-[0.5px] border-v2-border-border-base bg-v2-background-bg-layer-01"
    >
      <div
        class="flex min-h-[42px] min-w-0 items-center gap-2 ps-4 pe-2 cursor-pointer"
        onClick={toggle}
      >
        <IconV2 name="outline-reset" size="normal" class="text-v2-icon-icon-muted" />
        <span
          classList={{
            "font-[440] min-w-0 break-words text-[13px] leading-5 tracking-[-0.04px]": true,
            "text-v2-text-text-base": !store.collapsed,
            "text-v2-text-text-muted": store.collapsed,
          }}
        >
          {label()}
        </span>
        <Show when={store.collapsed && preview()}>
          <span class="min-w-0 flex-1 truncate text-[13px] font-[440] leading-5 tracking-[-0.04px] text-v2-text-text-faint" dir="auto" title={preview()}>
            {preview()}
          </span>
        </Show>
        <div class="ms-auto shrink-0">
          <IconButtonV2
            icon={<IconV2 name="outline-chevron-down" size="small" />}
            size="large"
            variant="ghost-muted"
            aria-expanded={!store.collapsed}
            aria-controls={store.collapsed ? undefined : listID}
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
              store.collapsed ? language.t("session.revertDock.expand") : language.t("session.revertDock.collapse")
            }
          />
        </div>
      </div>

      {/* Sacrificial space the composer overlaps via its negative lift (18px), so the header stays fully visible */}
      <Show when={store.collapsed}>
        <div class="h-[18px]" aria-hidden="true" />
      </Show>

      <Show when={!store.collapsed}>
        {/* Scroll viewport ends above the composer; the 18px sacrificial below is what the composer overlaps */}
        <div id={listID} class="flex max-h-42 flex-col gap-2 overflow-y-auto overscroll-contain [scrollbar-width:thin] scroll-py-2 px-4 pt-px pb-3" aria-busy={!!props.restoring}>
          <For each={props.items}>
            {(item) => (
              <div class="flex min-h-8 min-w-0 flex-wrap items-center gap-2 border-b border-v2-border-border-muted pb-2 last:border-b-0">
                <span class="min-w-0 flex-[1_1_10rem] whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[13px] font-[400] leading-5 tracking-[-0.04px] text-v2-text-text-muted" dir="auto">
                  {item.text}
                </span>
                <ButtonV2
                  size="small"
                  variant="neutral"
                  class="shrink-0"
                  aria-busy={props.restoring === item.id}
                  disabled={props.disabled || !!props.restoring}
                  onClick={() => props.onRestore(item.id)}
                >
                  {language.t("session.revertDock.restore")}
                </ButtonV2>
              </div>
            )}
          </For>
        </div>
        <div class="h-[18px]" aria-hidden="true" />
      </Show>
    </div>
  )
}
