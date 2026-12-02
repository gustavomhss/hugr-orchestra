import { useLocation } from "@solidjs/router"
import { createSignal, For, Show } from "solid-js"
import { rememberDocument } from "./cache"
import { createAction } from "./dialogs"
import { Chain } from "./parts"
import { hookDocument, type HookPresetID, hookPresets, presetChain, type PresetKey } from "./presets"
import type { RelaySource } from "./source"
import { Ic, RelayDialog, useRelayCopy } from "./ui"

export function CreateHookDialog(props: {
  source: RelaySource
  initial: HookPresetID | "blank"
  onClose: () => void
  onCreated: (id: string) => void
}) {
  const copy = useRelayCopy()
  const action = createAction(useLocation())
  const text = (key: PresetKey) => copy.t(`orchestra.hooks.${key}`)
  const presets = () => hookPresets(props.source.nodeTypes.isSuccess ? props.source.nodeTypes.data.hook : undefined)
  const [pick, setPick] = createSignal<HookPresetID | "blank">(props.initial)
  const [name, setName] = createSignal(
    props.initial === "blank"
      ? copy.t("orchestra.hooks.create.defaultName")
      : copy.t(`orchestra.hooks.preset.${props.initial}`),
  )
  const create = () =>
    action.run(async (current) => {
      const preset = presets().find((item) => item.id === pick())
      const created = await props.source.client.create(
        hookDocument(name().trim() || copy.t("orchestra.hooks.create.defaultName"), preset, text),
      )
      await rememberDocument(props.source.queryClient(), props.source.key("documents"), created)
      if (!current()) return
      props.onCreated(created.id)
    })
  return (
    <RelayDialog
      title={copy.t("orchestra.hooks.create.title")}
      description={copy.t("orchestra.hooks.create.description")}
      wide
      busy={action.busy()}
      onClose={props.onClose}
      onSubmit={create}
      foot={
        <>
          <button type="button" class="mx-btn" disabled={action.busy()} onClick={props.onClose}>
            {copy.t("orchestra.workflows.dialog.cancel")}
          </button>
          <button type="submit" class="mx-btn primary" disabled={action.busy()}>
            {copy.t("orchestra.workflows.create.submit")}
          </button>
        </>
      }
    >
      <label class="mx-field">
        <span>{copy.t("orchestra.workflows.create.name")}</span>
        <input
          ref={(element) => queueMicrotask(() => element.select())}
          name="name"
          disabled={action.busy()}
          value={name()}
          onInput={(event) => setName(event.currentTarget.value)}
        />
      </label>
      <div class="mx-field">
        <span id="wf-hook-template">{copy.t("orchestra.workflows.create.template")}</span>
        <div class="wf-tpl-grid two" role="radiogroup" aria-labelledby="wf-hook-template">
          <For each={["blank" as const, ...presets().map((item) => item.id)]}>
            {(id) => (
              <button
                type="button"
                class="mx-card wf-tpl"
                role="radio"
                disabled={action.busy()}
                aria-checked={pick() === id}
                data-template={id}
                onClick={() => {
                  setPick(id)
                  setName(
                    id === "blank"
                      ? copy.t("orchestra.hooks.create.defaultName")
                      : copy.t(`orchestra.hooks.preset.${id}`),
                  )
                }}
              >
                <div class="mx-card-top">
                  <span class="mx-mark">
                    <Ic name={id === "blank" ? "plus" : "hooks"} />
                  </span>
                  <h3>
                    {id === "blank" ? copy.t("orchestra.hooks.create.blank") : copy.t(`orchestra.hooks.preset.${id}`)}
                  </h3>
                </div>
                <p>
                  {id === "blank"
                    ? copy.t("orchestra.hooks.create.blankBody")
                    : copy.t(`orchestra.hooks.preset.${id}.body`)}
                </p>
                <Chain
                  names={
                    id === "blank"
                      ? [text("trigger.before.edit")]
                      : presetChain(presets().find((item) => item.id === id)!, text)
                  }
                />
              </button>
            )}
          </For>
        </div>
      </div>
      <Show when={action.error()}>
        <p class="mx-error" role="alert" style={{ margin: "14px 0 0" }}>
          {action.error()}
        </p>
      </Show>
    </RelayDialog>
  )
}
