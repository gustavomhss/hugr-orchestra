import { For, Show } from "solid-js"
import type { AtlasProposalDocument } from "@orchestra/schema/atlas-narrative"
import { useLanguage } from "@/context/language"
import { AtDialog, AtDialogFoot } from "../kit/dialog"
import "./proposal-review.css"

export type AtlasProposalReviewTarget = {
  proposalId: string
  index: number
  mapping: AtlasProposalDocument["mappings"][number]
  element: AtlasProposalDocument["elements"][number]
}

export function AtlasProposalDialogs(props: {
  state: {
    accept: AtlasProposalReviewTarget | undefined
    actor: string
    evidence: string
    criteria: readonly string[]
    saveOpen: boolean
    title: string
    initialTitle: string
    saving: boolean
    error: string
  }
  reviewValid: boolean
  onActor: (value: string) => void
  onEvidence: (value: string) => void
  onCriteria: (value: string[]) => void
  onTitle: (value: string) => void
  onCloseReview: () => void
  onCloseSave: () => void
  onAccept: () => void
  onSave: () => void
}) {
  const language = useLanguage()
  return (
    <>
      <Show when={props.state.accept}>
        {(target) => (
          <AtDialog
            title={language.t("orchestra.atlas.narrative.proposal.acceptTitle")}
            text={language.t("orchestra.atlas.narrative.proposal.acceptNote")}
            dirty={!!props.state.actor || !!props.state.evidence || !!props.state.criteria.length}
            error={!props.reviewValid ? language.t("orchestra.atlas.narrative.proposal.reviewChanged") : undefined}
            onClose={props.onCloseReview}
            footer={
              <AtDialogFoot
                label={language.t("orchestra.atlas.narrative.proposal.accept")}
                disabled={
                  !props.reviewValid ||
                  !props.state.actor.trim() ||
                  !props.state.evidence.trim() ||
                  !props.state.criteria.length
                }
                onCancel={props.onCloseReview}
                onConfirm={props.onAccept}
              />
            }
          >
            <div class="atp-review-source">
              <strong>{target().element.title}</strong>
              <code>{target().mapping.objectId}</code>
              <small>{target().mapping.manifestId}</small>
            </div>
            <label class="mx-field">
              <span>{language.t("orchestra.atlas.narrative.proposal.actor")}</span>
              <input
                value={props.state.actor}
                maxlength="200"
                onInput={(event) => props.onActor(event.currentTarget.value)}
              />
            </label>
            <fieldset class="atp-confirm-criteria">
              <legend>{language.t("orchestra.atlas.narrative.proposal.criteria")}</legend>
              <For each={target().element.criteria}>
                {(criterion) => (
                  <label>
                    <input
                      type="checkbox"
                      checked={props.state.criteria.includes(criterion.id)}
                      onChange={(event) =>
                        props.onCriteria(
                          event.currentTarget.checked
                            ? [...props.state.criteria, criterion.id]
                            : props.state.criteria.filter((id) => id !== criterion.id),
                        )
                      }
                    />
                    <span>{criterion.text}</span>
                  </label>
                )}
              </For>
            </fieldset>
            <label class="mx-field">
              <span>{language.t("orchestra.atlas.narrative.proposal.evidence")}</span>
              <textarea
                rows="4"
                maxlength="16000"
                value={props.state.evidence}
                onInput={(event) => props.onEvidence(event.currentTarget.value)}
              />
            </label>
          </AtDialog>
        )}
      </Show>
      <Show when={props.state.saveOpen}>
        <AtDialog
          title={language.t("orchestra.atlas.narrative.proposal.save")}
          dirty={props.state.title !== props.state.initialTitle}
          busy={props.state.saving}
          error={props.state.error}
          onClose={props.onCloseSave}
          footer={
            <AtDialogFoot
              label={language.t(
                props.state.saving ? "orchestra.atlas.query.saving" : "orchestra.atlas.narrative.proposal.save",
              )}
              disabled={props.state.saving || !props.state.title.trim()}
              onCancel={props.onCloseSave}
              onConfirm={props.onSave}
            />
          }
        >
          <label class="mx-field">
            <span>{language.t("orchestra.atlas.query.title")}</span>
            <input
              value={props.state.title}
              maxlength="200"
              disabled={props.state.saving}
              onInput={(event) => props.onTitle(event.currentTarget.value)}
            />
          </label>
          <p class="atn-muted">{language.t("orchestra.atlas.narrative.proposal.saveNote")}</p>
        </AtDialog>
      </Show>
    </>
  )
}
