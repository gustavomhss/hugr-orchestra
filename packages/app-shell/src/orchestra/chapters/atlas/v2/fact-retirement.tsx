import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import type { AtlasFact } from "../atlas-model"
import { AtDialog, AtDialogFoot } from "../kit/dialog"
import { WritingAs } from "../sheets/parts"
import { writeFact } from "../sheets/write"

export function AtlasFactRetirement(props: { fact: AtlasFact; manifestId?: string; onClose: () => void }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const [form, setForm] = createStore({ token: "", busy: false, error: "" })
  const current = () =>
    atlas.model()?.byKey[props.fact.key]?.hash === props.fact.hash &&
    (!props.manifestId || atlas.model()?.R.readManifest?.manifestId === props.manifestId)
  const available = () => current() && !!atlas.model()?.writable() && props.fact.tier === "T2" && !props.fact.retired
  const run = async () => {
    if (!available() || form.busy) return
    setForm({ busy: true, error: "" })
    const outcome = await writeFact(atlas.controller, {
      anchor: props.fact.anchor?.qualifiedPath ?? props.fact.file,
      slot: props.fact.slot ?? "",
      claim: props.fact.claim,
      token: form.token,
      supersede: true,
      scope: props.fact.scope,
    })
    setForm("busy", false)
    if (!outcome || !outcome.ok) {
      const reason =
        outcome && !outcome.ok
          ? outcome.reason
          : atlas.controller.state.error || language.t("orchestra.atlas.knowledge.writeFailed")
      console.error("Atlas fact retirement failed", reason)
      return setForm("error", language.t("orchestra.atlas.fact.refused", { reason }))
    }
    props.onClose()
    atlas.toast(language.t("orchestra.atlas.fact.retired"), "minusc")
  }
  return (
    <AtDialog
      title={language.t("orchestra.atlas.fact.retire")}
      text={props.fact.claim}
      dirty={!!form.token}
      busy={form.busy}
      error={form.error || (!current() ? language.t("orchestra.atlas.knowledge.historicalRead") : undefined)}
      onClose={props.onClose}
      footer={
        <AtDialogFoot
          label={language.t(form.busy ? "orchestra.atlas.knowledge.saving" : "orchestra.atlas.fact.retire")}
          disabled={form.busy || !available()}
          onConfirm={() => void run()}
          onCancel={props.onClose}
        />
      }
    >
      <p class="mx-note">{language.t("orchestra.atlas.kit.state.retired.tip")}</p>
      <WritingAs token={form.token} onToken={(token) => setForm("token", token)} />
    </AtDialog>
  )
}
