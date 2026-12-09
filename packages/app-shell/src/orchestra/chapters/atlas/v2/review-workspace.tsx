import { createMemo, For, Match, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { atlasSheetState, openAtlasSheet } from "../sheets/state"
import { tabKeydown } from "../../../tab-keys"
import { knowledgeReview } from "./knowledge-data"
import { investigationState } from "./state"
import { AtlasProposalDecision } from "./knowledge-actions"
import { AtlasPromotionPreview } from "./review-promotion"
import { KnowledgeEmpty, KnowledgeFactRow, KnowledgeHeader, type AtlasKnowledgeViewProps } from "./knowledge-primitives"

const TABS = [
  ["changed", "orchestra.atlas.review.tab.changed", "drift"],
  ["mined", "orchestra.atlas.review.tab.mined", "sparkle"],
  ["ratify", "orchestra.atlas.review.tab.ratify", "shield"],
  ["held", "orchestra.atlas.knowledge.held", "clock"],
] as const

export function AtlasReviewWorkspace(props: AtlasKnowledgeViewProps) {
  const atlas = useAtlas()
  const language = useLanguage()
  const [selection, setSelection] = createStore({ proposalId: "", count: 40, batch: false })
  const queue = createMemo(() =>
    knowledgeReview(props.model, atlas.controller.state.review, investigationState(props.route).scope),
  )
  const tab = () => TABS.find(([id]) => id === props.route.query.tab)?.[0] ?? "changed"
  const count = () => ({
    changed: queue().changed.length,
    mined: queue().candidates.length,
    ratify: queue().proposals.length,
    held: queue().held.length,
  })
  const rows = createMemo(() =>
    (tab() === "mined" ? queue().candidates : tab() === "held" ? queue().held : queue().changed).filter(
      (fact) =>
        tab() !== "changed" ||
        !props.route.query.commit ||
        fact.drift?.commits.some(([sha]) => sha === props.route.query.commit),
    ),
  )
  const proposal = () => queue().proposals.find((item) => item.proposal.id === selection.proposalId)
  return (
    <section class="atlas-v2 atk-page" data-atlas-v2="review-workspace">
      <KnowledgeHeader
        eyebrow={language.t("orchestra.atlas.v2.nav.operations")}
        title={language.t("orchestra.atlas.review.title")}
        description={language.t("orchestra.atlas.knowledge.reviewDescription")}
        icon="inbox"
        actions={
          <Btn
            label={language.t("orchestra.atlas.review.mine")}
            icon="sparkle"
            onClick={() => openAtlasSheet({ kind: "mine" })}
            disabled={!props.model.writable()}
          />
        }
      />
      <Show when={!queue().available}>
        <div class="atk-notice" role="status">
          <Icon name="warning" />
          <span>
            {language.t(
              atlas.controller.state.review?.unreadable
                ? "orchestra.atlas.knowledge.reviewUnreadable"
                : "orchestra.atlas.knowledge.reviewUnavailable",
            )}
          </span>
          <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={atlas.refresh} />
        </div>
      </Show>
      <div
        class="atk-tabs"
        role="tablist"
        aria-label={language.t("orchestra.atlas.review.title")}
        onKeyDown={tabKeydown}
      >
        <For each={TABS}>
          {([id, label, icon]) => (
            <button
              type="button"
              id={"atk-review-" + id}
              role="tab"
              aria-selected={tab() === id}
              aria-controls="atk-review-content"
              tabindex={tab() === id ? 0 : -1}
              onClick={() => {
                setSelection({ proposalId: "", count: 40 })
                atlas.setQuery({ tab: id, fact: undefined })
              }}
            >
              <Icon name={icon} />
              {language.t(label)}
              <span>{id === "ratify" || id === "held" ? (queue().available ? count()[id] : "—") : count()[id]}</span>
            </button>
          )}
        </For>
      </div>
      <div
        id="atk-review-content"
        class="atk-review-content"
        role="tabpanel"
        aria-labelledby={"atk-review-" + tab()}
        tabindex="0"
      >
        <div class="atk-section-intro">
          <p>
            {language.t(
              tab() === "changed"
                ? "orchestra.atlas.knowledge.changedDescription"
                : tab() === "mined"
                  ? "orchestra.atlas.knowledge.candidatesDescription"
                  : tab() === "held"
                    ? "orchestra.atlas.knowledge.heldDescription"
                    : "orchestra.atlas.knowledge.proposalsDescription",
            )}
          </p>
          <Show when={tab() === "mined" && queue().candidates.length}>
            <Btn
              label={language.t("orchestra.atlas.knowledge.batchReview")}
              disabled={!queue().available || !props.model.writable()}
              onClick={() => setSelection("batch", true)}
            />
          </Show>
        </div>
        <Show when={atlasSheetState.promote}>
          {(record) => (
            <div class="atk-notice" data-tone={record().run.refused ? "attention" : "neutral"}>
              <Icon name={record().run.refused ? "warning" : "checkc"} />
              <span>
                {language.t("orchestra.atlas.knowledge.lastPromotion", {
                  accepted: record().run.promoted,
                  refused: record().run.refused,
                })}
              </span>
              <Btn
                label={language.t("orchestra.atlas.review.details")}
                onClick={() => openAtlasSheet({ kind: "promote-result" })}
              />
            </div>
          )}
        </Show>
        <Show when={props.route.query.commit && tab() === "changed"}>
          <div class="atk-applied-filter">
            <Icon name="commit" />
            <code dir="ltr" title={props.route.query.commit}>{props.route.query.commit}</code>
            <Btn
              icon="close"
              ariaLabel={language.t("orchestra.atlas.v2.filter.clear")}
              onClick={() => atlas.setQuery({ commit: undefined })}
            />
          </div>
        </Show>
        <Switch>
          <Match when={tab() === "ratify"}>
            <div class="atk-collection">
              <For
                each={queue().proposals}
                fallback={
                  <KnowledgeEmpty
                    title={language.t(
                      queue().available
                        ? "orchestra.atlas.knowledge.noProposals"
                        : "orchestra.atlas.knowledge.reviewUnavailableTitle",
                    )}
                    description={language.t(
                      queue().available
                        ? "orchestra.atlas.knowledge.noProposalsHint"
                        : "orchestra.atlas.knowledge.reviewUnavailable",
                    )}
                    icon="shield"
                  />
                }
              >
                {(row) => (
                  <article class="atk-proposal" data-proposal-id={row.proposal.id}>
                    <header>
                      <span class="atk-tier">{row.proposal.toTier}</span>
                      <span>
                        {language.t("orchestra.atlas.knowledge.proposedBy")}: <bdi>{row.proposal.by}</bdi>
                      </span>
                      <time>{row.proposal.at}</time>
                    </header>
                    <h2 dir="auto">{row.fact?.claim ?? row.proposal.nodeKey}</h2>
                    <p dir="auto">{row.proposal.reason}</p>
                    <footer>
                      <Show when={row.fact}>
                        <Btn
                          label={language.t("orchestra.atlas.knowledge.inspect")}
                          icon="eye"
                          onClick={() => props.onOpenFact(row.proposal.nodeKey)}
                        />
                      </Show>
                      <Btn
                        primary
                        label={language.t("orchestra.atlas.knowledge.reviewDecision")}
                        icon="shield"
                        disabled={!queue().available || !props.model.writable()}
                        onClick={() => setSelection("proposalId", row.proposal.id)}
                      />
                    </footer>
                  </article>
                )}
              </For>
            </div>
          </Match>
          <Match when={tab() !== "ratify"}>
            <div class="atk-collection">
              <For
                each={rows().slice(0, selection.count)}
                fallback={
                  <KnowledgeEmpty
                    title={language.t(
                      tab() === "held" && !queue().available
                        ? "orchestra.atlas.knowledge.reviewUnavailableTitle"
                        : "orchestra.atlas.knowledge.queueEmpty",
                    )}
                    description={language.t(
                      tab() === "held" && !queue().available
                        ? "orchestra.atlas.knowledge.reviewUnavailable"
                        : "orchestra.atlas.knowledge.queueEmptyHint",
                    )}
                    icon={tab() === "changed" ? "checkc" : "inbox"}
                  />
                }
              >
                {(fact) => (
                  <KnowledgeFactRow
                    fact={fact}
                    held={tab() === "held"}
                    onOpen={props.onOpenFact}
                    selected={props.route.query.fact === fact.key}
                  />
                )}
              </For>
            </div>
            <Show when={rows().length > selection.count}>
              <div class="atk-collection-foot">
                <span>
                  {language.t("orchestra.atlas.knowledge.showing", { shown: selection.count, total: rows().length })}
                </span>
                <Btn
                  label={language.t("orchestra.atlas.knowledge.more")}
                  onClick={() => setSelection("count", selection.count + 40)}
                />
              </div>
            </Show>
          </Match>
        </Switch>
      </div>
      <Show when={proposal()}>
        {(selected) => (
          <AtlasProposalDecision
            proposal={selected().proposal}
            claim={selected().fact?.claim}
            onClose={() => setSelection("proposalId", "")}
          />
        )}
      </Show>
      <Show when={selection.batch}>
        <AtlasPromotionPreview
          facts={queue().candidates}
          scope={investigationState(props.route).scope}
          onClose={() => setSelection("batch", false)}
        />
      </Show>
    </section>
  )
}
