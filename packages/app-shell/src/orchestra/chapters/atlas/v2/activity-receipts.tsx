import { For, Show } from "solid-js"
import type { AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { useLanguage } from "../../../../context/language"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { KnowledgeEmpty, RecordedContentNote } from "./knowledge-primitives"
import { ActivityTime } from "./activity-time"
import { AtlasIdentityValue, AtlasPathSummary } from "./exploration-identity"

export function AtlasOperationReceipts(props: {
  receipts: readonly AtlasHostReceipt[]
  available?: boolean
  loading?: boolean
  filtered?: boolean
  onClearFilters?: () => void
  onOpenSession?: (id: string) => void
  onOpenOperation?: (id: string) => void
}) {
  const language = useLanguage()
  return (
    <section class="atk-operation-receipts" aria-busy={!!props.loading} aria-label={language.t("orchestra.atlas.knowledge.operationReceipts")}>
      <div class="atk-section-title">
        <h2>{language.t("orchestra.atlas.knowledge.operationReceipts")}</h2>
      </div>
      <Show
        when={props.available}
        fallback={
          <div class="atk-notice" role="status">
            <Icon name="info" />
            <span>{language.t("orchestra.atlas.knowledge.receiptsUnavailable")}</span>
          </div>
        }
      >
        <div class="atk-timeline">
          <For
            each={props.receipts}
            fallback={
              !props.loading ? (
                <KnowledgeEmpty
                  title={language.t(props.filtered ? "orchestra.atlas.knowledge.activityFilteredEmpty" : "orchestra.atlas.activity.empty")}
                  description={language.t(props.filtered ? "orchestra.atlas.knowledge.activityEmptyHint" : "orchestra.atlas.knowledge.activityUnfilteredEmptyHint")}
                  icon="history"
                  action={<Show when={props.filtered && props.onClearFilters}><Btn label={language.t("orchestra.atlas.knowledge.clearActivityFilters")} onClick={props.onClearFilters} /></Show>}
                />
              ) : undefined
            }
          >
            {(receipt) => (
              <article class="atk-event" data-operation-id={receipt.operationId} data-outcome={receipt.state}>
                <span class="atk-event-mark">
                  <Icon name={receipt.kind === "ownership" ? "fact" : receipt.kind === "resume" ? "play" : "stack"} />
                </span>
                <div class="atk-event-copy">
                  <header>
                    <h3>
                      {language.t(
                        receipt.kind === "ownership"
                          ? "orchestra.atlas.knowledge.operationOwnership"
                          : receipt.kind === "resume"
                            ? "orchestra.atlas.knowledge.operationResume"
                            : "orchestra.atlas.knowledge.operationContext",
                      )}
                    </h3>
                    <ActivityTime value={receipt.recordedAt} />
                  </header>
                  <div class="atk-event-result">
                    <span class="atk-receipt-state" data-state={receipt.state}>
                      {language.t(
                        receipt.state === "delivered"
                          ? "orchestra.atlas.knowledge.receiptDelivered"
                          : receipt.state === "materialized"
                            ? receipt.paths.length
                              ? "orchestra.atlas.knowledge.receiptMaterialized"
                              : "orchestra.atlas.knowledge.receiptRecorded"
                            : receipt.state === "blocked"
                              ? "orchestra.atlas.knowledge.receiptBlocked"
                              : "orchestra.atlas.knowledge.receiptUnknown",
                      )}
                    </span>
                    <Show when={receipt.reason}>
                      <p class="atk-event-reason" dir="auto">{receipt.reason}</p>
                    </Show>
                  </div>
                  <Show when={receipt.state === "materialized" && !receipt.paths.length}>
                    <p class="atk-action-note">{language.t("orchestra.atlas.knowledge.receiptNoFiles")}</p>
                  </Show>
                  <Show when={receipt.reason}>
                    {(reason) => <RecordedContentNote content={{
                      text: reason(), origin: { id: receipt.operationId, label: receipt.operationId },
                    }} />}
                  </Show>
                  <Show when={receipt.sessionId || receipt.paths.length}>
                    <dl class="atk-event-context">
                      <Show when={receipt.sessionId}>
                        {(id) => (
                          <div>
                            <dt>{language.t("orchestra.atlas.activity.receiptSession")}</dt>
                            <dd>
                              <AtlasIdentityValue label={language.t("orchestra.atlas.activity.receiptSession")} value={id()} />
                            </dd>
                          </div>
                        )}
                      </Show>
                      <Show when={receipt.paths.length}>
                        <div>
                          <dt>{language.t("orchestra.atlas.activity.receiptFiles")}</dt>
                          <dd class="atk-receipt-paths">
                            <For each={receipt.paths}>
                              {(path) => (
                                <div class="atk-receipt-path">
                                  <AtlasPathSummary value={path} />
                                  <details>
                                    <summary>{language.t("orchestra.atlas.v2.identity.path")}</summary>
                                    <AtlasIdentityValue label={language.t("orchestra.atlas.v2.identity.path")} value={path} sourcePath />
                                  </details>
                                </div>
                              )}
                            </For>
                          </dd>
                        </div>
                      </Show>
                    </dl>
                  </Show>
                  <Show when={props.onOpenOperation || (receipt.state === "delivered" && receipt.sessionId && props.onOpenSession)}>
                    <div class="atk-event-actions">
                      <div class="atk-actions">
                        <Show when={props.onOpenOperation}>
                          <Btn
                            label={language.t("orchestra.atlas.host.openOperation")}
                            icon="eye"
                            onClick={() => props.onOpenOperation?.(receipt.operationId)}
                          />
                        </Show>
                        <Show when={receipt.state === "delivered" && receipt.sessionId && props.onOpenSession}>
                          <Btn
                            label={language.t("orchestra.atlas.knowledge.openSession")}
                            icon="arrow"
                            onClick={() => props.onOpenSession?.(receipt.sessionId!)}
                          />
                        </Show>
                      </div>
                      <Show when={receipt.state === "unknown" && props.onOpenOperation}>
                        <p class="atk-action-note">{language.t("orchestra.atlas.activity.openOperationHint")}</p>
                      </Show>
                    </div>
                  </Show>
                  <details class="atk-event-evidence">
                    <summary>
                      {language.t("orchestra.atlas.knowledge.receipt")}
                      <Icon name="chev" />
                    </summary>
                    <dl class="atw-source-data">
                      <dt>{language.t("orchestra.atlas.knowledge.operationIdentity")}</dt>
                      <dd>
                        <AtlasIdentityValue label={language.t("orchestra.atlas.knowledge.operationIdentity")} value={receipt.operationId} />
                      </dd>
                      <dt>{language.t("orchestra.atlas.knowledge.preparationIdentity")}</dt>
                      <dd>
                        <AtlasIdentityValue label={language.t("orchestra.atlas.knowledge.preparationIdentity")} value={receipt.preparedDigest} />
                      </dd>
                      <Show when={receipt.messageId}>
                        <dt>{language.t("orchestra.atlas.knowledge.deliveryIdentity")}</dt>
                        <dd>
                          <AtlasIdentityValue label={language.t("orchestra.atlas.knowledge.deliveryIdentity")} value={receipt.messageId!} />
                        </dd>
                      </Show>
                    </dl>
                    {/* An unknown effect records started:false even when its original intent requested a start. */}
                    <Show when={receipt.kind !== "ownership" && receipt.state === "delivered"}>
                      <p>
                        {language.t(
                          receipt.started
                            ? "orchestra.atlas.knowledge.executionRequested"
                            : "orchestra.atlas.knowledge.executionNotRequested",
                        )}
                      </p>
                    </Show>
                  </details>
                </div>
              </article>
            )}
          </For>
        </div>
      </Show>
    </section>
  )
}
