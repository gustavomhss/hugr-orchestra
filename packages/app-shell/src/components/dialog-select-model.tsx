import { Popover as Kobalte } from "@kobalte/core/popover"
import { Component, ComponentProps, createEffect, createMemo, createSignal, For, JSX, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLocal } from "@/context/local"
import { useDialog } from "@orchestra/ui/context/dialog"
import { popularProviders } from "@/hooks/use-providers"
import { Button } from "@orchestra/ui/button"
import { IconButton } from "@orchestra/ui/icon-button"
import { ScrollView } from "@orchestra/ui/scroll-view"
import { Dialog } from "@orchestra/ui/dialog"
import { Tooltip } from "@orchestra/ui/tooltip"
import { Icon } from "@orchestra/ui/v2/icon"
import { Tag as TagV2 } from "@orchestra/ui/v2/badge-v2"
import { MenuV2 } from "@orchestra/ui/v2/menu-v2"
import { TooltipV2 } from "@orchestra/ui/v2/tooltip-v2"
import { ModelTooltip } from "./model-tooltip"
import { useLanguage } from "@/context/language"
import { decode64 } from "@/utils/base64"
import { handleDocumentSearchKeydown } from "@/utils/search-keydown"
import { createMenuDismissController } from "@/utils/menu-dismiss-controller"
import { createEventListener } from "@solid-primitives/event-listener"
import { createModelSelectorNavigation, matchesModelSearch } from "./dialog-select-model-search"
import { isFree, ModelList, modelKey } from "./dialog-select-model-list"
import { createGroupedVirtualizer } from "./grouped-virtualizer"
import { virtualScrollElement } from "./virtual-scroll-element"
import { modelExecutionReasonKey } from "@/i18n/frontend-recovery"

type ModelState = ReturnType<typeof useLocal>["model"]
type ModelItem = ReturnType<ModelState["list"]>[number]
type MissingModel = { label: string; reason: ReturnType<typeof modelExecutionReasonKey> }

const connectKey = "action:connect"
const manageKey = "action:manage"

const sortModelGroups = (a: { category: string; items: ModelItem[] }, b: { category: string; items: ModelItem[] }) => {
  const aIndex = popularProviders.indexOf(a.category)
  const bIndex = popularProviders.indexOf(b.category)
  const aPopular = aIndex >= 0
  const bPopular = bIndex >= 0

  if (aPopular && !bPopular) return -1
  if (!aPopular && bPopular) return 1
  if (aPopular && bPopular) return aIndex - bIndex
  return a.items[0].provider.name.localeCompare(b.items[0].provider.name)
}

type ModelSelectorTriggerProps = Omit<ComponentProps<typeof Kobalte.Trigger>, "as" | "ref">
type ModelSelectorTrigger = (props: ModelSelectorTriggerProps) => JSX.Element
type Dismiss = "escape" | "outside" | "select" | "manage" | "provider"

export function ModelSelectorPopover(props: {
  provider?: string
  model?: ModelState
  trigger: ModelSelectorTrigger
  onClose?: (cause: "escape" | "select") => void
}) {
  const [store, setStore] = createStore<{
    open: boolean
    dismiss: Dismiss | null
  }>({
    open: false,
    dismiss: null,
  })
  const dialog = useDialog()
  const local = useLocal()
  const directory = () => decode64(local.slug())

  const close = (dismiss: Dismiss) => {
    setStore("dismiss", dismiss)
    setStore("open", false)
  }

  const handleManage = () => {
    close("manage")
    void import("./dialog-manage-models").then((x) => {
      dialog.show(() => <x.DialogManageModels />)
    })
  }

  const handleConnectProvider = () => {
    close("provider")
    void import("./dialog-connect-provider").then((x) => {
      void dialog.show(() => <x.DialogConnectProvider directory={directory} />)
    })
  }
  const language = useLanguage()

  return (
    <Kobalte
      open={store.open}
      onOpenChange={(next) => {
        if (next) setStore("dismiss", null)
        setStore("open", next)
      }}
      modal={false}
      placement="top-start"
      gutter={4}
    >
      <Kobalte.Trigger as={props.trigger} />
      <Kobalte.Portal>
        <Kobalte.Content
          class="w-72 h-80 flex flex-col p-2 rounded-md border border-border-base bg-surface-raised-stronger-non-alpha shadow-md z-50 outline-none overflow-hidden"
          onEscapeKeyDown={(event) => {
            close("escape")
            event.preventDefault()
            event.stopPropagation()
          }}
          onPointerDownOutside={() => close("outside")}
          onFocusOutside={() => close("outside")}
          onCloseAutoFocus={(event) => {
            const dismiss = store.dismiss
            if (dismiss === "outside") event.preventDefault()
            if (dismiss === "escape" || dismiss === "select") {
              event.preventDefault()
              props.onClose?.(dismiss)
            }
            setStore("dismiss", null)
          }}
        >
          <Kobalte.Title class="sr-only">{language.t("dialog.model.select.title")}</Kobalte.Title>
          <ModelList
            provider={props.provider}
            model={props.model}
            onSelect={() => close("select")}
            class="p-1"
            action={
              <div class="flex items-center gap-1">
                <Tooltip placement="top" value={language.t("command.provider.connect")}>
                  <IconButton
                    icon="plus-small"
                    variant="ghost"
                    iconSize="normal"
                    class="size-6"
                    aria-label={language.t("command.provider.connect")}
                    onClick={handleConnectProvider}
                  />
                </Tooltip>
                <Tooltip placement="top" value={language.t("dialog.model.manage")}>
                  <IconButton
                    icon="sliders"
                    variant="ghost"
                    iconSize="normal"
                    class="size-6"
                    aria-label={language.t("dialog.model.manage")}
                    onClick={handleManage}
                  />
                </Tooltip>
              </div>
            }
          />
        </Kobalte.Content>
      </Kobalte.Portal>
    </Kobalte>
  )
}

export function ModelSelectorPopoverV2(props: {
  provider?: string
  model?: ModelState
  trigger: ModelSelectorTrigger
  onClose?: () => void
}) {
  const dialog = useDialog()
  const local = useLocal()
  const controller = createModelSelectorController({
    model: props.model,
    provider: () => props.provider,
    onSelect: () => props.onClose?.(),
  })

  return (
    <ModelSelectorPopoverV2View
      trigger={props.trigger}
      models={controller.models}
      groups={controller.groups}
      current={controller.current}
      select={controller.select}
      available={controller.available}
      unavailable={controller.unavailable}
      missing={controller.missing}
      onConnect={() => {
        void import("./dialog-connect-provider").then((module) => {
          void dialog.show(() => <module.DialogConnectProvider directory={() => decode64(local.slug())} />)
        })
      }}
      onManage={() => {
        void import("./dialog-manage-models").then((module) => {
          void dialog.show(() => <module.DialogManageModelsV2 />)
        })
      }}
      onClose={() => props.onClose?.()}
    />
  )
}

function createModelSelectorController(input: {
  provider: () => string | undefined
  model?: ModelState
  onSelect: () => void
}) {
  const model = input.model ?? useLocal().model
  const allModels = createMemo(() =>
    model
      .list()
      .filter((item) => model.visible({ modelID: item.id, providerID: item.provider.id }))
      .filter((item) => (input.provider() ? item.provider.id === input.provider() : true)),
  )

  return {
    models: (search: string) => {
      const query = search.trim()
      const filtered = query
        ? allModels().filter((item) => matchesModelSearch(query, [item.name, item.id, item.provider.name]))
        : allModels()
      return [...filtered].sort((a, b) => a.name.localeCompare(b.name))
    },
    groups: (models: ModelItem[]) => {
      const byProvider = new Map<string, ModelItem[]>()
      for (const item of models) {
        byProvider.set(item.provider.id, [...(byProvider.get(item.provider.id) ?? []), item])
      }
      return Array.from(byProvider, ([category, items]) => ({ category, items })).sort(sortModelGroups)
    },
    current: () => {
      const value = model.current()
      return value ? modelKey(value) : undefined
    },
    select: (item: ModelItem) => {
      if (!model.execution.allows({ modelID: item.id, providerID: item.provider.id })) return
      model.set({ modelID: item.id, providerID: item.provider.id }, { recent: true })
      input.onSelect()
    },
    available: (item: ModelItem) => model.execution.allows({ modelID: item.id, providerID: item.provider.id }),
    unavailable: (item: ModelItem) => modelExecutionReasonKey(model.execution.reason({ modelID: item.id, providerID: item.provider.id })),
    missing: (): MissingModel | undefined => {
      const key = model.intent().model
      if (model.current() || !key) return
      return { label: `${key.providerID}/${key.modelID}`, reason: modelExecutionReasonKey(model.execution.reason(key)) }
    },
  }
}

function ModelSelectorPopoverV2View(props: {
  trigger: ModelSelectorTrigger
  models: (search: string) => ModelItem[]
  groups: (models: ModelItem[]) => { category: string; items: ModelItem[] }[]
  current: () => string | undefined
  select: (item: ModelItem) => void
  available: (item: ModelItem) => boolean
  unavailable: (item: ModelItem) => ReturnType<typeof modelExecutionReasonKey>
  missing: () => MissingModel | undefined
  onConnect: () => void
  onManage: () => void
  onClose: () => void
}) {
  const language = useLanguage()
  const [store, setStore] = createStore({ open: false, search: "", active: "" })
  let searchRef: HTMLInputElement | undefined
  let contentRef: HTMLDivElement | undefined
  let scrollToRow: ((key: string) => void) | undefined
  const dismiss = createMenuDismissController(() => contentRef)

  const models = createMemo(() => props.models(store.search))
  const groups = createMemo(() => props.groups(models()))
  const navigation = createModelSelectorNavigation(groups, modelKey, connectKey, manageKey)
  const activeLabel = () => {
    if (store.active === connectKey) return language.t("command.provider.connect")
    if (store.active === manageKey) return language.t("dialog.model.manage")
    const item = navigation.find(store.active)
    if (!item) return ""
    return props.available(item) ? item.name : `${item.name}. ${language.t(props.unavailable(item))}`
  }
  const initialActive = () => {
    const selected = props.current()
    const options = navigation.keys()
    if (selected && options.includes(selected)) return selected
    return options[0] ?? ""
  }
  const setOpen = (open: boolean) => {
    if (open) {
      dismiss.allowTriggerRestore()
      setStore({ open: true, active: initialActive() })
      setTimeout(() =>
        requestAnimationFrame(() => {
          searchRef?.focus()
          scrollToRow?.(store.active)
        }),
      )
      return
    }
    setStore({ open: false, search: "", active: "" })
  }
  const selectModel = (item: ModelItem) => {
    if (!props.available(item)) return
    dismiss.preventTriggerRestore()
    setOpen(false)
    dismiss.afterClose(() => props.select(item))
  }
  const connect = () => {
    dismiss.preventTriggerRestore()
    setOpen(false)
    dismiss.afterClose(props.onConnect)
  }
  const manage = () => {
    dismiss.preventTriggerRestore()
    setOpen(false)
    dismiss.afterClose(props.onManage)
  }
  const selectActive = () => {
    const item = navigation.find(store.active)
    if (item) {
      selectModel(item)
      return
    }
    if (store.active === connectKey) connect()
    if (store.active === manageKey) manage()
  }
  const moveActive = (delta: number) => {
    const next = navigation.next(store.active, delta)
    setStore("active", next)
    scrollToRow?.(next)
  }
  const setSearch = (value: string) => {
    setStore("search", value)
    setStore("active", navigation.keys()[0])
  }

  createEffect(() => {
    if (!store.open) return
    createEventListener(
      document,
      "keydown",
      (event: KeyboardEvent) => handleDocumentSearchKeydown(searchRef, event, store.search, setSearch),
      true,
    )
  })

  return (
    <MenuV2 open={store.open} modal={false} placement="top-start" gutter={6} onOpenChange={setOpen}>
      <MenuV2.Trigger as={props.trigger} />
      <MenuV2.Portal>
        <MenuV2.Content
          ref={(element: HTMLDivElement) => (contentRef = element)}
          class="w-[284px] max-w-[calc(100vw-24px)] overflow-hidden rounded-md border-0 bg-v2-background-bg-layer-01 !p-0 shadow-[var(--v2-elevation-floating)] focus:outline-none"
          onPointerDownOutside={dismiss.preventTriggerRestore}
          onFocusOutside={dismiss.preventTriggerRestore}
          onCloseAutoFocus={dismiss.onCloseAutoFocus}
        >
          <Show when={props.missing()}>{(item) =>
            <div class="px-3 py-2 text-v2-text-text-faint">
              <div class="break-all" dir="auto">{item().label}</div>
              <div class="text-xs">{language.t(item().reason)}</div>
            </div>
          }</Show>
          <div class="flex flex-col p-0.5">
            <div class="flex h-7 items-center gap-2 rounded-sm ps-3 pe-2.5 text-v2-icon-icon-muted focus-within:ring-1 focus-within:ring-inset focus-within:ring-v2-border-border-focus">
              <Icon name="magnifying-glass" size="small" class="shrink-0" />
              <input
                ref={(el) => (searchRef = el)}
                dir="auto"
                aria-label={language.t("dialog.model.search.placeholder")}
                value={store.search}
                placeholder={language.t("dialog.model.search.placeholder")}
                class="h-7 min-w-0 flex-1 border-0 bg-transparent text-[13px] font-[440] leading-5 tracking-[-0.04px] text-v2-text-text-base outline-none placeholder:text-v2-text-text-faint"
                spellcheck={false}
                autocorrect="off"
                autocomplete="off"
                autocapitalize="off"
                onInput={(event) => setSearch(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Tab") return
                  event.stopPropagation()
                  if (event.key === "Escape") {
                    event.preventDefault()
                    dismiss.preventTriggerRestore()
                    setOpen(false)
                    dismiss.afterClose(props.onClose)
                    return
                  }
                  if (event.altKey || event.metaKey) return
                  if (event.key === "ArrowDown") {
                    event.preventDefault()
                    moveActive(1)
                    return
                  }
                  if (event.key === "ArrowUp") {
                    event.preventDefault()
                    moveActive(-1)
                    return
                  }
                  if (event.key === "Enter" && !event.isComposing) {
                    event.preventDefault()
                    selectActive()
                  }
                }}
              />
              <Show when={store.search.trim()}>
                <button
                  type="button"
                  class="flex size-5 items-center justify-center rounded-sm text-v2-icon-icon-muted hover:bg-v2-overlay-simple-overlay-hover focus-visible:outline-2 focus-visible:outline-v2-border-border-focus"
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => { setSearch(""); searchRef?.focus() }}
                  aria-label={language.t("common.clear")}
                >
                  <Icon name="close" size="small" />
                </button>
              </Show>
            </div>
          </div>
          <div class="h-px bg-v2-border-border-muted" />
          <div class="sr-only" role="status" aria-atomic="true" data-slot="model-picker-status">{activeLabel()}</div>
          <ScrollView data-slot="model-selector-scroll" class="max-h-[220px] min-h-0">
            <div class="flex flex-col p-0.5 pt-0">
              <Show
                when={models().length > 0}
                fallback={
                  <div role="status" class="flex min-h-12 items-center break-words px-3 text-[13px] font-[440] leading-5 tracking-[-0.04px] text-v2-text-text-faint">
                    {language.t("dialog.model.empty")}
                  </div>
                }
              >
                <ModelSelectorRowsV2
                  groups={groups()}
                  current={props.current()}
                  active={store.active}
                  ref={(scrollTo) => (scrollToRow = scrollTo)}
                  onActive={(key) => {
                    setStore("active", key)
                    setTimeout(() => searchRef?.focus())
                  }}
                  onSelect={selectModel}
                  available={props.available}
                  unavailable={props.unavailable}
                />
              </Show>
            </div>
          </ScrollView>
          <div class="h-px bg-v2-border-border-muted" />
          <div class="flex flex-col p-0.5">
            <MenuV2.Item
              data-option-key={connectKey}
              classList={{ "!bg-v2-overlay-simple-overlay-hover": store.active === connectKey }}
              onMouseEnter={() => {
                setStore("active", connectKey)
                setTimeout(() => searchRef?.focus())
              }}
              onSelect={connect}
            >
              <Icon name="plus" size="small" />
              <span class="min-w-0 flex-1 truncate leading-5">{language.t("command.provider.connect")}</span>
            </MenuV2.Item>
            <MenuV2.Item
              data-option-key={manageKey}
              classList={{ "!bg-v2-overlay-simple-overlay-hover": store.active === manageKey }}
              onMouseEnter={() => {
                setStore("active", manageKey)
                setTimeout(() => searchRef?.focus())
              }}
              onSelect={manage}
            >
              <Icon name="outline-sliders" size="small" />
              <span class="min-w-0 flex-1 truncate leading-5">{language.t("dialog.model.manage")}</span>
            </MenuV2.Item>
          </div>
        </MenuV2.Content>
      </MenuV2.Portal>
    </MenuV2>
  )
}

// Only the rows in view are mounted: providers such as OpenRouter expose hundreds of models.
function ModelSelectorRowsV2(props: {
  groups: { category: string; items: ModelItem[] }[]
  current?: string
  active: string
  ref: (scrollTo: (key: string) => void) => void
  onActive: (key: string) => void
  onSelect: (item: ModelItem) => void
  available: (item: ModelItem) => boolean
  unavailable: (item: ModelItem) => ReturnType<typeof modelExecutionReasonKey>
}) {
  const language = useLanguage()
  const [root, setRoot] = createSignal<HTMLDivElement>()
  const rows = createGroupedVirtualizer({
    groups: () => props.groups,
    key: modelKey,
    scrollElement: () => virtualScrollElement(root()),
    header: 28,
    item: 28,
    scrollPadding: 24,
    viewport: 220,
  })
  props.ref((key) => rows.scrollTo(key, "auto"))

  return (
    <div ref={setRoot} class="relative shrink-0" style={{ height: `${rows.total()}px` }}>
      <For each={rows.groups()}>
        {(category) => (
          <Show when={rows.group(category)}>
            {(group) => (
              <MenuV2.Group
                class="absolute inset-x-0"
                style={{ top: `${group().start}px`, height: `${group().size}px` }}
              >
                <MenuV2.GroupLabel class="sticky top-0 z-10 gap-2 bg-v2-background-bg-layer-01 px-3">
                  <span class="min-w-0 truncate" dir="auto" title={group().items[0]?.provider.name}>{group().items[0]?.provider.name}</span>
                </MenuV2.GroupLabel>
                <MenuV2.RadioGroup value={props.current}>
                  <For each={rows.items(category)}>
                    {(key) => (
                      <Show when={rows.row(key)?.item}>
                        {(item) => (
                          <div
                            class="absolute inset-x-0"
                            style={{ top: `${(rows.row(key)?.start ?? 0) - group().start}px` }}
                            onMouseEnter={() => props.onActive(key)}
                          >
                            <TooltipV2
                              class="w-full"
                              placement="right-start"
                              gutter={6}
                              openDelay={0}
                              value={
                                <Show when={props.available(item())} fallback={language.t(props.unavailable(item()))}>
                                  <ModelTooltip
                                    model={item()}
                                    latest={item().latest}
                                    free={isFree(item().provider.id, item().cost)}
                                    v2
                                  />
                                </Show>
                              }
                            >
                              <MenuV2.RadioItem
                                disabled={!props.available(item())}
                                aria-description={!props.available(item()) ? language.t(props.unavailable(item())) : undefined}
                                value={key}
                                data-option-key={key}
                                data-selected-model={props.current === key ? true : undefined}
                                class="scroll-my-6 w-full"
                                classList={{ "!bg-v2-overlay-simple-overlay-hover": props.active === key }}
                                onSelect={() => props.onSelect(item())}
                              >
                                <span class="min-w-0 truncate leading-5" dir="auto" title={item().name}>{item().name}</span>
                                <Show when={!props.available(item())}>
                                  <span class="ms-auto min-w-0 max-w-[55%] truncate text-xs" aria-hidden="true" title={language.t(props.unavailable(item()))}>{language.t(props.unavailable(item()))}</span>
                                </Show>
                                <Show when={isFree(item().provider.id, item().cost)}>
                                  <TagV2 class="shrink-0">{language.t("model.tag.free")}</TagV2>
                                </Show>
                                <Show when={item().latest}>
                                  <TagV2 class="shrink-0">{language.t("model.tag.latest")}</TagV2>
                                </Show>
                              </MenuV2.RadioItem>
                            </TooltipV2>
                          </div>
                        )}
                      </Show>
                    )}
                  </For>
                </MenuV2.RadioGroup>
              </MenuV2.Group>
            )}
          </Show>
        )}
      </For>
    </div>
  )
}

export const DialogSelectModel: Component<{ provider?: string; model?: ModelState }> = (props) => {
  const dialog = useDialog()
  const language = useLanguage()
  const local = useLocal()
  const directory = () => decode64(local.slug())

  const provider = () => {
    void import("./dialog-connect-provider").then((x) => {
      void dialog.show(() => <x.DialogConnectProvider directory={directory} />)
    })
  }

  const manage = () => {
    void import("./dialog-manage-models").then((x) => {
      dialog.show(() => <x.DialogManageModels />)
    })
  }

  return (
    <Dialog
      title={language.t("dialog.model.select.title")}
      action={
        <Button class="h-7 -my-1 text-14-medium" icon="plus-small" onClick={provider}>
          {language.t("command.provider.connect")}
        </Button>
      }
    >
      <ModelList provider={props.provider} model={props.model} onSelect={() => dialog.close()} />
      <Button variant="ghost" class="ml-3 mt-5 mb-6 text-text-base self-start" onClick={manage}>
        {language.t("dialog.model.manage")}
      </Button>
    </Dialog>
  )
}
