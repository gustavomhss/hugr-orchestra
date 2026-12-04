import { For, Show } from "solid-js"
import type { AtlasHostReceipt } from "@orchestra/schema/atlas-host"
import { useLanguage } from "@/context/language"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { KnowledgeEmpty } from "./knowledge-primitives"

export function AtlasOperationReceipts(props: {
  receipts: readonly AtlasHostReceipt[]
  available?: boolean
  loading?: boolean
  onOpenSession?: (id: string) => void
  onOpenOperation?: (id: string) => void
}) {
  const language = useLanguage()
  return (
    <section aria-label={language.t("orchestra.atlas.knowledge.operationReceipts")}>
      <div class="atk-section-title">
        <h2>{language.t("orchestra.atlas.knowledge.operationReceipts")}</h2>
      </div>
      <Show
        when={props.available}
        fallback={
          <div class="atk-notice">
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
                  title={language.t("orchestra.atlas.activity.empty")}
                  description={language.t("orchestra.atlas.knowledge.activityEmptyHint")}
                  icon="history"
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
                    <h2>
                      {language.t(
                        receipt.kind === "ownership"
                          ? "orchestra.atlas.knowledge.operationOwnership"
                          : receipt.kind === "resume"
                            ? "orchestra.atlas.knowledge.operationResume"
                            : "orchestra.atlas.knowledge.operationContext",
                      )}
                    </h2>
                    <time>{receipt.recordedAt}</time>
                  </header>
                  <div class="atk-actions">
                    <span class="atk-receipt-state" data-state={receipt.state}>
                      {language.t(
                        receipt.state === "delivered"
                          ? "orchestra.atlas.knowledge.receiptDelivered"
                          : receipt.state === "materialized"
                            ? "orchestra.atlas.knowledge.receiptMaterialized"
                            : receipt.state === "blocked"
                              ? "orchestra.atlas.knowledge.receiptBlocked"
                              : "orchestra.atlas.knowledge.receiptUnknown",
                      )}
                    </span>
                    <Show when={props.onOpenOperation}>
                      <Btn
                        label={language.t(
                          receipt.state === "unknown"
                            ? "orchestra.atlas.host.reconcile"
                            : "orchestra.atlas.host.openOperation",
                        )}
                        icon="eye"
                        onClick={() => props.onOpenOperation?.(receipt.operationId)}
                      />
                    </Show>
                  </div>
                  <Show when={receipt.reason}>
                    <p class="atk-event-reason">{receipt.reason}</p>
                  </Show>
                  <Show when={receipt.sessionId}>
                    {(id) => (
                      <div class="atk-actions">
                        <code>{id()}</code>
                        <Show when={receipt.state === "delivered" && props.onOpenSession}>
                          <Btn
                            label={language.t("orchestra.atlas.knowledge.openSession")}
                            icon="arrow"
                            onClick={() => props.onOpenSession?.(id())}
                          />
                        </Show>
                      </div>
                    )}
                  </Show>
                  <For each={receipt.paths}>{(path) => <code>{path}</code>}</For>
                  <details>
                    <summary>
                      {language.t("orchestra.atlas.knowledge.receipt")}
                      <Icon name="chev" />
                    </summary>
                    <dl class="atw-source-data">
                      <dt>{language.t("orchestra.atlas.knowledge.operationIdentity")}</dt>
                      <dd>
                        <code>{receipt.operationId}</code>
                      </dd>
                      <dt>{language.t("orchestra.atlas.knowledge.preparationIdentity")}</dt>
                      <dd>
                        <code>{receipt.preparedDigest}</code>
                      </dd>
                      <Show when={receipt.messageId}>
                        <dt>{language.t("orchestra.atlas.knowledge.deliveryIdentity")}</dt>
                        <dd>
                          <code>{receipt.messageId}</code>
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
