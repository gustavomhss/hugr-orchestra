import { createResource, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { Btn } from "../kit/controls"

export function AtlasFactReasoning(props: { id: string }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const [reasoning, { refetch }] = createResource(
    () => props.id,
    async (id) => {
      const result = await atlas.controller.reasoning(id)
      if (result === undefined) {
        const error = new Error(atlas.controller.state.error || language.t("orchestra.atlas.knowledge.reasoningFailed"))
        console.error("Atlas reasoning read failed", error)
        throw error
      }
      return result
    },
  )
  const text = () => {
    const result = reasoning()
    return result?.state === "ok" ? result.text : undefined
  }
  return (
    <section class="atk-fact-reasoning" aria-busy={reasoning.loading}>
      <h3>{language.t("orchestra.atlas.knowledge.reasoning")}</h3>
      <p class="atv-note">{language.t("orchestra.atlas.knowledge.reasoningNote")}</p>
      <Show when={reasoning.loading}>
        <p role="status">{language.t("orchestra.atlas.knowledge.loadingReasoning")}</p>
      </Show>
      <Show
        when={!reasoning.error}
        fallback={
          <div class="atk-error" role="alert">
            <span>{language.t("orchestra.atlas.knowledge.reasoningFailed")}</span>
            <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refetch()} />
          </div>
        }
      >
        <Show when={!reasoning.loading}>
          <Show
            when={text() !== undefined}
            fallback={<p class="atv-muted" role="status">{language.t("orchestra.atlas.knowledge.reasoningMissing")}</p>}
          >
            <p class="atk-reasoning-text" dir="auto">{text()}</p>
          </Show>
        </Show>
      </Show>
    </section>
  )
}
