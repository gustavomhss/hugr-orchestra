import { Show } from "solid-js"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { useLanguage } from "@/context/language"
import type { useProviders } from "@/hooks/use-providers"

export function ModelCatalogError(props: { providers: ReturnType<typeof useProviders> }) {
  const language = useLanguage()
  return (
    <Show when={props.providers.failed()}>
      <div class="settings-v2-models-status">
        <p role="alert">{language.t("orchestra.settings.models.failed")}</p>
        <ButtonV2
          disabled={props.providers.fetching()}
          onClick={() => void props.providers.refresh().catch(() => undefined)}
        >
          {language.t(
            props.providers.fetching() ? "orchestra.settings.models.loading" : "orchestra.settings.models.retry",
          )}
        </ButtonV2>
      </div>
    </Show>
  )
}
