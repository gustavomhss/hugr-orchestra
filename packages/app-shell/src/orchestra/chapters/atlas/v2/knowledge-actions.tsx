import { createEffect, Show } from "solid-js"
import { createStore, unwrap } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { isAtlasEmpty } from "../atlas-api"
import { useAtlas } from "../atlas-context"
import type { AtlasFact } from "../atlas-model"
import type { AtlasReview } from "../atlas-types"
import { Btn } from "../kit/controls"
import { AtDialog, AtDialogFoot } from "../kit/dialog"
import { WritingAs } from "../sheets/parts"
import { keepPromoteRun, openAtlasSheet } from "../sheets/state"
import { AtlasFactRetirement } from "./fact-retirement"

export function AtlasProposalDecision(props: {
  proposal: AtlasReview["proposals"][number]
  claim?: string
  onClose: () => void
}) {
  const atlas = useAtlas()
  const language = useLanguage()
  const model = atlas.model()
  // A decision belongs to what the reviewer opened. Solid may refresh the same
  // proposal/nodeKey in place; neither the statement nor its authority may follow it.
  const observed = structuredClone(
    unwrap({
      proposal: props.proposal,
      fact: model?.byKey[props.proposal.nodeKey],
      claim: props.claim,
      owner: atlas.controller.state.key,
      read: {
        manifestId: model?.R.readManifest?.manifestId,
        identity: model?.R.identity,
        head: model?.R.head,
        generation: model?.R.gen,
        stagingGeneration: model?.R.stagingGen,
      },
    }),
  )
  const [form, setForm] = createStore({
    verdict: "ratified" as "ratified" | "rejected",
    reason: "",
    token: "",
    error: "",
    changed: false,
  })
  const currentProposal = () =>
    atlas.controller.state.review?.proposals.find((item) => item.id === observed.proposal.id)
  const available = () => !atlas.controller.state.review?.unreadable && !!currentProposal() && !!observed.fact?.hash
  const observationChanged = () => {
    const current = atlas.model()
    const proposal = currentProposal()
    const fact = current?.byKey[observed.proposal.nodeKey]
    return (
      props.proposal.id !== observed.proposal.id ||
      atlas.controller.state.key !== observed.owner ||
      current?.R.readManifest?.manifestId !== observed.read.manifestId ||
      current?.R.identity !== observed.read.identity ||
      current?.R.head !== observed.read.head ||
      current?.R.gen !== observed.read.generation ||
      current?.R.stagingGen !== observed.read.stagingGeneration ||
      fact?.hash !== observed.fact?.hash ||
      fact?.claim !== observed.fact?.claim ||
      fact?.authoring !== observed.fact?.authoring ||
      fact?.tier !== observed.fact?.tier ||
      proposal?.nodeKey !== observed.proposal.nodeKey ||
      proposal?.toTier !== observed.proposal.toTier ||
      proposal?.reason !== observed.proposal.reason ||
      proposal?.by !== observed.proposal.by ||
      proposal?.at !== observed.proposal.at
    )
  }
  createEffect(() => {
    if (!available() || observationChanged()) setForm("changed", true)
  })
  const changed = () => form.changed || observationChanged()
  const pending = () => atlas.controller.state.pending.includes("decide")
  const run = async () => {
    const expectedHash = observed.fact?.hash
    if (!expectedHash || !available() || changed() || pending() || !form.reason.trim()) return
    setForm("error", "")
    const result = await atlas.controller.decide({
      proposalId: observed.proposal.id,
      expectedHash,
      verdict: form.verdict,
      reason: form.reason.trim(),
      ...(form.token ? { token: form.token } : {}),
    })
    if (!result || isAtlasEmpty(result)) {
      const message = atlas.controller.state.error || language.t("orchestra.atlas.knowledge.writeFailed")
      console.error("Atlas proposal decision failed", message)
      return setForm("error", message)
    }
    if (!result.ok) {
      console.error("Atlas proposal decision refused", result.rejected)
      if (result.rejected === "reviewed-fact-changed") setForm("changed", true)
      return setForm(
        "error",
        language.t("orchestra.atlas.fact.refused", {
          reason: result.rejected ?? language.t("orchestra.atlas.workspace.unknown"),
        }),
      )
    }
    props.onClose()
    atlas.toast(language.t("orchestra.atlas.knowledge.decisionSaved"), "checkc")
  }
  return (
    <AtDialog
      dirty={!!form.reason || !!form.token || form.verdict !== "ratified"}
      busy={pending()}
      title={language.t("orchestra.atlas.knowledge.decisionTitle")}
      text={observed.fact?.claim ?? observed.claim ?? observed.proposal.nodeKey}
      error={
        !available()
          ? language.t("orchestra.atlas.knowledge.proposalChanged")
          : changed()
            ? language.t("orchestra.atlas.knowledge.decisionObservationChanged")
            : form.error
      }
      onClose={props.onClose}
      footer={
        <AtDialogFoot
          label={language.t(
            pending() ? "orchestra.atlas.knowledge.saving" : "orchestra.atlas.knowledge.recordDecision",
          )}
          disabled={pending() || !available() || changed() || !form.reason.trim()}
          onCancel={props.onClose}
          onConfirm={() => void run()}
        />
      }
    >
      <dl class="atk-dialog-context">
        <div>
          <dt>{language.t("orchestra.atlas.knowledge.proposedBy")}</dt>
          <dd>{observed.proposal.by}</dd>
        </div>
        <div>
          <dt>{language.t("orchestra.atlas.knowledge.authority")}</dt>
          <dd>{observed.proposal.toTier}</dd>
        </div>
      </dl>
      <blockquote class="atk-proposal-reason">{observed.proposal.reason}</blockquote>
      <fieldset class="atk-decision-options">
        <legend>{language.t("orchestra.atlas.knowledge.decision")}</legend>
        <label>
          <input
            type="radio"
            name="atlas-decision"
            checked={form.verdict === "ratified"}
            onChange={() => setForm("verdict", "ratified")}
          />
          {language.t("orchestra.atlas.knowledge.approve")}
        </label>
        <label>
          <input
            type="radio"
            name="atlas-decision"
            checked={form.verdict === "rejected"}
            onChange={() => setForm("verdict", "rejected")}
          />
          {language.t("orchestra.atlas.knowledge.reject")}
        </label>
      </fieldset>
      <label class="mx-field">
        <span>{language.t("orchestra.atlas.knowledge.reason")}</span>
        <textarea
          rows={4}
          value={form.reason}
          onInput={(event) => setForm("reason", event.currentTarget.value)}
          required
        />
      </label>
      <Show when={form.verdict === "ratified"}>
        <WritingAs
          core={observed.proposal.toTier === "T0"}
          token={form.token}
          onToken={(token) => setForm("token", token)}
        />
      </Show>
      <p class="mx-note">{language.t("orchestra.atlas.knowledge.decisionNote")}</p>
    </AtDialog>
  )
}

export function AtlasFactActions(props: { fact: AtlasFact; manifestId?: string }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const [form, setForm] = createStore({
    proposal: false,
    retire: false,
    tier: "T1" as "T0" | "T1",
    reason: "",
    error: "",
  })
  createEffect(() => {
    props.fact.key
    setForm({ proposal: false, retire: false, tier: "T1", reason: "", error: "" })
  })
  const current = () =>
    atlas.model()?.byKey[props.fact.key]?.hash === props.fact.hash &&
    (!props.manifestId || props.manifestId === atlas.model()?.R.readManifest?.manifestId)
  const writable = () => !!atlas.model()?.writable() && current() && !props.fact.retired
  const busy = () => atlas.controller.state.pending.length > 0
  const held = () => atlas.controller.state.review?.held.includes(props.fact.key)
  const failed = () => {
    const message = atlas.controller.state.error || language.t("orchestra.atlas.knowledge.writeFailed")
    console.error("Atlas fact action failed", message)
    setForm("error", message)
  }
  const hold = async () => {
    if (!writable() || busy()) return
    setForm("error", "")
    const releasing = held()
    const result = await (releasing
      ? atlas.controller.release({ nodeKey: props.fact.key })
      : atlas.controller.hold({ nodeKey: props.fact.key }))
    if (!result || isAtlasEmpty(result)) return failed()
    if (!result.ok)
      return setForm(
        "error",
        language.t("orchestra.atlas.fact.refused", {
          reason: result.rejected ?? language.t("orchestra.atlas.workspace.unknown"),
        }),
      )
    atlas.toast(language.t(releasing ? "orchestra.atlas.fact.putBack" : "orchestra.atlas.fact.kept"), "checkc")
  }
  const accept = async () => {
    if (!writable() || busy()) return
    const staged = atlas.model()?.candidates.map((fact) => fact.key) ?? []
    const result = await atlas.controller.promote({ nodeKeys: [props.fact.key] })
    if (!result || isAtlasEmpty(result)) return failed()
    keepPromoteRun({ run: result, staged })
    openAtlasSheet({ kind: "promote-result" })
  }
  const propose = async () => {
    if (!writable() || busy() || !form.reason.trim()) return
    setForm("error", "")
    const result = await atlas.controller.propose({
      nodeKey: props.fact.key,
      toTier: form.tier,
      reason: form.reason.trim(),
    })
    if (!result || isAtlasEmpty(result)) return failed()
    if (!result.ok)
      return setForm(
        "error",
        language.t("orchestra.atlas.fact.refused", {
          reason: result.rejected ?? language.t("orchestra.atlas.workspace.unknown"),
        }),
      )
    setForm("proposal", false)
    atlas.toast(language.t("orchestra.atlas.knowledge.proposalSaved"), "checkc")
  }
  return (
    <section class="atk-fact-actions">
      <h3>{language.t("orchestra.atlas.knowledge.actions")}</h3>
      <Show when={!current()}>
        <p class="atk-notice">{language.t("orchestra.atlas.knowledge.historicalRead")}</p>
      </Show>
      <Show when={form.error && !form.proposal}>
        <p class="atk-error" role="alert">
          {form.error}
        </p>
      </Show>
      <div class="atk-actions">
        <Show
          when={props.fact.kind === "candidate"}
          fallback={
            <>
              <Btn
                label={language.t("orchestra.atlas.fact.edit")}
                icon="fact"
                disabled={!writable() || busy()}
                onClick={() => openAtlasSheet({ kind: "edit", key: props.fact.key })}
              />
              <Btn
                label={language.t("orchestra.atlas.knowledge.propose")}
                icon="shield"
                disabled={!writable() || busy()}
                onClick={() => setForm({ proposal: true, error: "" })}
              />
            </>
          }
        >
          <Btn
            label={language.t(held() ? "orchestra.atlas.fact.release" : "orchestra.atlas.fact.keep")}
            icon="clock"
            disabled={!writable() || busy()}
            onClick={() => void hold()}
          />
          <Btn
            label={language.t("orchestra.atlas.fact.accept")}
            primary
            disabled={!writable() || busy() || !!held()}
            onClick={() => void accept()}
          />
        </Show>
        <Btn
          label={language.t("orchestra.atlas.fact.classify")}
          disabled={!writable() || busy()}
          onClick={() => openAtlasSheet({ kind: "classify", key: props.fact.key })}
        />
        <Btn
          label={language.t("orchestra.atlas.fact.related.link")}
          icon="link"
          disabled={!writable() || busy()}
          onClick={() => openAtlasSheet({ kind: "link", key: props.fact.key })}
        />
        <Btn
          label={language.t("orchestra.atlas.fact.tech.checkCode")}
          disabled={!current() || busy()}
          onClick={() => openAtlasSheet({ kind: "verify", scope: props.fact.anchor?.qualifiedPath ?? props.fact.file })}
        />
        <Show when={props.fact.kind !== "candidate"}>
          <Btn
            label={language.t("orchestra.atlas.fact.retire")}
            disabled={!writable() || busy() || props.fact.tier !== "T2"}
            tip={
              props.fact.tier === "T0"
                ? language.t("orchestra.atlas.fact.retire.refusedCore")
                : props.fact.tier === "T1"
                  ? language.t("orchestra.atlas.fact.retire.refusedRatified")
                  : undefined
            }
            onClick={() => setForm("retire", true)}
          />
        </Show>
      </div>
      <Show when={form.proposal}>
        <AtDialog
          dirty={!!form.reason || form.tier !== "T1"}
          busy={busy()}
          title={language.t("orchestra.atlas.knowledge.propose")}
          text={props.fact.claim}
          error={form.error}
          onClose={() => setForm("proposal", false)}
          footer={
            <AtDialogFoot
              label={language.t("orchestra.atlas.knowledge.submitProposal")}
              disabled={!writable() || busy() || !form.reason.trim()}
              onCancel={() => setForm("proposal", false)}
              onConfirm={() => void propose()}
            />
          }
        >
          <label class="mx-field">
            <span>{language.t("orchestra.atlas.knowledge.authority")}</span>
            <select
              value={form.tier}
              onChange={(event) => setForm("tier", event.currentTarget.value === "T0" ? "T0" : "T1")}
            >
              <option value="T1">T1</option>
              <option value="T0">T0</option>
            </select>
          </label>
          <label class="mx-field">
            <span>{language.t("orchestra.atlas.knowledge.reason")}</span>
            <textarea
              rows={4}
              value={form.reason}
              onInput={(event) => setForm("reason", event.currentTarget.value)}
              required
            />
          </label>
          <p class="mx-note">{language.t("orchestra.atlas.knowledge.proposalNote")}</p>
        </AtDialog>
      </Show>
      <Show when={form.retire}>
        <AtlasFactRetirement fact={props.fact} manifestId={props.manifestId} onClose={() => setForm("retire", false)} />
      </Show>
    </section>
  )
}
