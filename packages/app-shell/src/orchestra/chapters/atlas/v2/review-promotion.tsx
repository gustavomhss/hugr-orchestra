import { For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { isAtlasEmpty } from "../atlas-api"
import { useAtlas } from "../atlas-context"
import type { AtlasFact } from "../atlas-model"
import { AtDialog, AtDialogFoot } from "../kit/dialog"
import { WritingAs } from "../sheets/parts"
import { keepPromoteRun, openAtlasSheet } from "../sheets/state"

// Freeze the reviewed key/hash set when the preview opens. A later read must not
// silently add candidates to the batch or replace the evidence the person saw.
export function AtlasPromotionPreview(props: { facts: readonly AtlasFact[]; scope: string; onClose: () => void }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const selected = props.facts.map((fact) => ({
    key: fact.key,
    hash: fact.hash,
    claim: fact.claim,
    file: fact.file,
    tier: fact.tier,
  }))
  const manifestId = atlas.model()?.R.readManifest?.manifestId
  const [form, setForm] = createStore({ token: "", error: "" })
  const busy = () => atlas.controller.state.pending.includes("promote")
  const changed = () =>
    atlas.model()?.R.readManifest?.manifestId !== manifestId ||
    selected.some(
      (fact) =>
        atlas.model()?.byKey[fact.key]?.hash !== fact.hash || atlas.controller.state.review?.held.includes(fact.key),
    )
  const available = () =>
    !!manifestId &&
    selected.length > 0 &&
    !!atlas.model()?.writable() &&
    !!atlas.controller.state.review &&
    !atlas.controller.state.review.unreadable &&
    !changed()
  const run = async () => {
    if (!available() || busy()) return
    setForm("error", "")
    const result = await atlas.controller.promote({
      nodeKeys: selected.map((fact) => fact.key),
      ...(form.token ? { token: form.token } : {}),
    })
    if (!result || isAtlasEmpty(result)) {
      const message = atlas.controller.state.error || language.t("orchestra.atlas.knowledge.writeFailed")
      console.error("Atlas candidate promotion failed", message)
      return setForm("error", message)
    }
    keepPromoteRun({ run: result, staged: selected.map((fact) => fact.key) })
    props.onClose()
    openAtlasSheet({ kind: "promote-result" })
  }
  return (
    <AtDialog
      wide
      title={language.t("orchestra.atlas.knowledge.batchTitle")}
      text={language.t("orchestra.atlas.knowledge.batchDescription")}
      dirty={!!form.token}
      busy={busy()}
      error={form.error || (changed() ? language.t("orchestra.atlas.knowledge.batchChanged") : undefined)}
      onClose={props.onClose}
      footer={
        <AtDialogFoot
          label={language.t(busy() ? "orchestra.atlas.knowledge.saving" : "orchestra.atlas.knowledge.batchConfirm")}
          disabled={busy() || !available()}
          onConfirm={() => void run()}
          onCancel={props.onClose}
        />
      }
    >
      <dl class="atk-dialog-context">
        <div>
          <dt>{language.t("orchestra.atlas.fact.tech.scope")}</dt>
          <dd>
            <code>{props.scope}</code>
          </dd>
        </div>
        <div>
          <dt>{language.t("orchestra.atlas.knowledge.batchIncluded")}</dt>
          <dd>{selected.length}</dd>
        </div>
      </dl>
      <div class="atk-batch-preview">
        <For each={selected}>
          {(fact) => (
            <div>
              <span class="atk-tier">{fact.tier}</span>
              <div>
                <p>{fact.claim}</p>
                <code>{fact.file}</code>
              </div>
            </div>
          )}
        </For>
      </div>
      <p class="mx-note">{language.t("orchestra.atlas.knowledge.batchEligibility")}</p>
      <Show when={!available() && !changed()}>
        <p class="mx-note">{language.t("orchestra.atlas.knowledge.batchUnavailable")}</p>
      </Show>
      <WritingAs token={form.token} onToken={(token) => setForm("token", token)} />
    </AtDialog>
  )
}
