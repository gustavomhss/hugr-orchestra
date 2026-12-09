import { createResource, createSignal, For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import { showToast } from "@/utils/toast"
import { SettingsSec } from "./settings-sec"

// The "Allow always" rules saved for this project. Removing one makes that request ask again.
export function SavedPermissionsSection() {
  const language = useLanguage()
  const sdk = useSDK()
  const [saved, { refetch }] = createResource(() => sdk().api.permission.saved.list())
  // `latest` is read only once the resource has settled: an unsettled read suspends the whole page instead of showing
  // the section's own loading row, and a refetch keeps the rows on screen.
  const rules = () => (saved.state === "unresolved" || saved.state === "pending" ? undefined : saved.latest)
  const [removing, setRemoving] = createSignal<string>()

  const remove = (id: string) => {
    setRemoving(id)
    sdk()
      .api.permission.saved.remove({ id })
      .then(() => refetch())
      .catch((err: unknown) =>
        showToast({
          title: language.t("common.requestFailed"),
          description: err instanceof Error ? err.message : String(err),
        }),
      )
      .finally(() => setRemoving(undefined))
  }

  const toolName = (action: string) => {
    const key = `settings.permissions.tool.${action}.title`
    const value = language.t(key as Parameters<typeof language.t>[0])
    if (value === key) return action
    return value
  }

  return (
    <SettingsSec
      title={language.t("orchestra.settings.savedPermissions.title")}
      description={language.t("orchestra.settings.savedPermissions.description")}
    >
      <Show
        when={!saved.error}
        fallback={
          <div class="mx-empty" role="alert">
            <p>{language.t("orchestra.settings.savedPermissions.loadFailed")}</p>
            <button type="button" class="mx-btn" onClick={() => void refetch()}>
              {language.t("orchestra.mcp.retry")}
            </button>
          </div>
        }
      >
        <Show
          when={rules()}
          fallback={<div class="mx-empty" role="status">{language.t("orchestra.settings.savedPermissions.loading")}</div>}
        >
          {(rows) => (
            <Show
              when={rows().length > 0}
              fallback={<div class="mx-empty" role="status">{language.t("orchestra.settings.savedPermissions.empty")}</div>}
            >
              <div class="perm-table" aria-busy={removing() !== undefined || saved.loading}>
                <For each={rows()}>
                  {(row) => (
                    <div class="perm-tool" data-saved-permission={row.id}>
                      <div>
                        <div class="tname">{toolName(row.action)}</div>
                        <div class="tdesc">
                          <code dir="ltr" class="saved-permission-resource" title={row.resource}>{row.resource}</code>
                        </div>
                      </div>
                      <button
                        type="button"
                        class="mx-btn"
                        aria-label={language.t("orchestra.settings.savedPermissions.removeLabel", {
                          tool: toolName(row.action),
                          resource: row.resource,
                        })}
                        aria-busy={removing() === row.id}
                        disabled={removing() !== undefined}
                        onClick={() => remove(row.id)}
                      >
                        {language.t("orchestra.settings.savedPermissions.remove")}
                      </button>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          )}
        </Show>
      </Show>
    </SettingsSec>
  )
}
