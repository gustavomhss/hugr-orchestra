import { createResource, For, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useAtlas } from "../atlas-context"
import { isAtlasEmpty } from "../atlas-api"
import type { AtlasViewProps } from "../views"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { openAtlasSheet } from "../sheets/state"
import { AtlasSetup } from "../views/setup"
import { AtlasDiscoveryWorkspace } from "./discovery-workspace"
import { KnowledgeEmpty, KnowledgeHeader } from "./knowledge-primitives"

export function AtlasOperationsWorkspace(props: AtlasViewProps & { active?: boolean }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const discovery = () => props.route.query.operationTab === "discovery"
  const [health, { refetch }] = createResource(
    () =>
      props.active !== false && !discovery() && !atlas.controller.state.storeMissing
        ? (props.model.R.readManifest?.manifestId ?? props.model.R.head)
        : undefined,
    async () => {
      const result = await atlas.controller.health()
      if (!result || isAtlasEmpty(result)) {
        const error = new Error(atlas.controller.state.error || language.t("orchestra.atlas.knowledge.healthFailed"))
        console.error("Atlas operations reading failed", error)
        throw error
      }
      return result
    },
  )
  return (
    <section class="atlas-v2 atk-page" data-atlas-v2="operations-workspace" hidden={props.active === false}>
      <KnowledgeHeader
        eyebrow={props.model.R.project}
        title={language.t("orchestra.atlas.workspace.operations")}
        description={language.t("orchestra.atlas.knowledge.operationsDescription")}
        icon="settings"
        actions={
          <Btn
            label={language.t("orchestra.atlas.knowledge.refresh")}
            icon="refresh"
            disabled={health.loading || atlas.controller.state.loading}
            onClick={() => (discovery() ? atlas.refresh() : void refetch())}
          />
        }
      />
      <Show when={atlas.controller.state.storeMissing}>
        <section class="atk-operation-panel">
          <h2>{language.t("orchestra.atlas.knowledge.setupTitle")}</h2>
          <p>{language.t("orchestra.atlas.knowledge.setupDescription")}</p>
          <AtlasSetup />
        </section>
      </Show>
      <nav class="atw-perspectives" aria-label={language.t("orchestra.atlas.workspace.operations")}>
        <button
          type="button"
          aria-current={!discovery() ? "page" : undefined}
          onClick={() => atlas.setQuery({ operationTab: "health" })}
        >
          {language.t("orchestra.atlas.operations.health")}
        </button>
        <button
          type="button"
          aria-current={discovery() ? "page" : undefined}
          onClick={() => atlas.setQuery({ operationTab: "discovery" })}
        >
          {language.t("orchestra.atlas.operations.discovery")}
        </button>
      </nav>
      <AtlasDiscoveryWorkspace {...props} active={props.active !== false && discovery()} />
      <div hidden={discovery()} aria-busy={health.loading}>
        <Show when={health.loading}>
          <p class="atk-notice" role="status">
            <Icon name="clock" />
            {language.t("orchestra.atlas.v2.read.loading")}
          </p>
        </Show>
        <Show when={health.error}>
          <div class="atk-error" role="alert">
            <span>{language.t("orchestra.atlas.knowledge.healthFailed")}</span>
            <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refetch()} />
          </div>
        </Show>
        <Show when={!health.error && health()}>
          {(reading) => (
            <>
              <section class="atk-operation-panel">
                <div class="atk-section-title">
                  <h2>{language.t("orchestra.atlas.knowledge.access")}</h2>
                  <span class="atk-state" data-state={reading().provenance === "trusted" ? "current" : "unknown"}>
                    {language.t(
                      reading().provenance === "trusted"
                        ? "orchestra.atlas.knowledge.readWrite"
                        : "orchestra.atlas.knowledge.restricted",
                    )}
                  </span>
                </div>
                <p>
                  {language.t(
                    reading().provenance === "trusted"
                      ? "orchestra.atlas.overview.health.access.trusted"
                      : reading().provenance === "tracked-provable"
                        ? "orchestra.atlas.overview.health.access.tracked-provable"
                        : "orchestra.atlas.overview.health.access.tracked-staging",
                  )}
                </p>
                <dl class="atk-operation-values">
                  <div>
                    <dt>{language.t("orchestra.atlas.knowledge.actor")}</dt>
                    <dd dir="auto">{reading().actor || language.t("orchestra.atlas.workspace.unknown")}</dd>
                  </div>
                  <div>
                    <dt>{language.t("orchestra.atlas.v2.read.revision")}</dt>
                    <dd>
                      <code dir="ltr">{props.model.R.head || "—"}</code>
                    </dd>
                  </div>
                </dl>
                <Show when={reading().readRefusal || reading().readAdvisory}>
                  <p class="atk-notice">
                    <Icon name="info" />
                    <bdi>{reading().readRefusal || reading().readAdvisory}</bdi>
                  </p>
                </Show>
              </section>
              <div class="atk-operation-grid">
                <section class="atk-operation-panel">
                  <div class="atk-section-title">
                    <h2>{language.t("orchestra.atlas.overview.health.cas")}</h2>
                    <Icon name={reading().cas.sound ? "checkc" : "warning"} />
                  </div>
                  <dl class="atk-operation-values">
                    <div>
                      <dt>{language.t("orchestra.atlas.overview.health.cas.used")}</dt>
                      <dd>{reading().cas.referenced}</dd>
                    </div>
                    <div>
                      <dt>{language.t("orchestra.atlas.overview.health.cas.missing")}</dt>
                      <dd>{reading().cas.missing.length}</dd>
                    </div>
                    <div>
                      <dt>{language.t("orchestra.atlas.knowledge.unreadable")}</dt>
                      <dd>{reading().cas.unreadable.length}</dd>
                    </div>
                    <div>
                      <dt>{language.t("orchestra.atlas.knowledge.corrupt")}</dt>
                      <dd>{reading().cas.corrupt.length}</dd>
                    </div>
                  </dl>
                  <Show
                    when={
                      reading().cas.missing.length || reading().cas.unreadable.length || reading().cas.corrupt.length
                    }
                  >
                    <details class="atk-record-origin">
                      <summary>
                        {language.t("orchestra.atlas.knowledge.inspect")}
                        <Icon name="chev" />
                      </summary>
                      <For each={[...reading().cas.missing, ...reading().cas.unreadable, ...reading().cas.corrupt]}>
                        {(path) => <code dir="ltr">{path}</code>}
                      </For>
                    </details>
                  </Show>
                </section>
                <section class="atk-operation-panel">
                  <div class="atk-section-title">
                    <h2>{language.t("orchestra.atlas.overview.health.proofs")}</h2>
                    <Icon name="shield" />
                  </div>
                  <dl class="atk-operation-values">
                    <div>
                      <dt>{language.t("orchestra.atlas.knowledge.proofRecorded")}</dt>
                      <dd>{reading().proofs.sealedProven}</dd>
                    </div>
                    <div>
                      <dt>{language.t("orchestra.atlas.knowledge.reverified")}</dt>
                      <dd>{reading().proofs.reProven}</dd>
                    </div>
                    <div>
                      <dt>{language.t("orchestra.atlas.knowledge.broken")}</dt>
                      <dd>{reading().proofs.broken}</dd>
                    </div>
                    <div>
                      <dt>{language.t("orchestra.atlas.knowledge.unverifiable")}</dt>
                      <dd>{reading().proofs.unverifiable}</dd>
                    </div>
                  </dl>
                </section>
              </div>
              <section class="atk-operation-panel">
                <div class="atk-section-title">
                  <h2>{language.t("orchestra.atlas.overview.health.index")}</h2>
                  <span class="atk-state">
                    {language.t(
                      reading().index.scip.kind === "present"
                        ? "orchestra.atlas.v2.document.available"
                        : reading().index.scip.kind === "unreadable"
                          ? "orchestra.atlas.knowledge.unreadable"
                          : "orchestra.atlas.overview.health.index.none",
                    )}
                  </span>
                </div>
                <Show when={reading().index.scip.kind === "unreadable"}>
                  <p class="atk-notice" role="status">{language.t("orchestra.atlas.knowledge.indexUnreadable")}</p>
                </Show>
                <div class="atk-indexers">
                  <For
                    each={reading().index.configured}
                    fallback={<p class="atk-inline-empty" role="status">{language.t("orchestra.atlas.knowledge.noIndexer")}</p>}
                  >
                    {(entry) => (
                      <div>
                        <Icon name="code" />
                        <strong dir="ltr">{entry.plan.lang}</strong>
                        <span>
                          <bdi dir="ltr">{entry.plan.tool} {entry.plan.version}</bdi>
                        </span>
                        <span>{language.t("orchestra.atlas.knowledge.fileCount", { count: entry.files })}</span>
                      </div>
                    )}
                  </For>
                  <For each={reading().index.holes}>
                    {(entry) => (
                      <div class="atk-index-hole">
                        <Icon name="warning" />
                        <strong dir="ltr">{entry.plan.lang}</strong>
                        <span>{language.t("orchestra.atlas.overview.health.index.noIndexer")}</span>
                        <span>{language.t("orchestra.atlas.knowledge.fileCount", { count: entry.files })}</span>
                      </div>
                    )}
                  </For>
                </div>
                <p class="atk-footnote">{language.t("orchestra.atlas.knowledge.indexNote")}</p>
              </section>
            </>
          )}
        </Show>
        <section class="atk-operation-panel">
          <div class="atk-section-title">
            <h2>{language.t("orchestra.atlas.knowledge.maintenance")}</h2>
          </div>
          <div class="atk-operation-actions">
            <div>
              <h3>{language.t("orchestra.atlas.review.mine")}</h3>
              <p>{language.t("orchestra.atlas.knowledge.mineNote")}</p>
              <Btn
                label={language.t("orchestra.atlas.review.mine")}
                icon="sparkle"
                disabled={!props.model.writable()}
                onClick={() => openAtlasSheet({ kind: "mine" })}
              />
            </div>
            <div>
              <h3>{language.t("orchestra.atlas.knowledge.verify")}</h3>
              <p>{language.t("orchestra.atlas.knowledge.verifyNote")}</p>
              <Btn
                label={language.t("orchestra.atlas.knowledge.verify")}
                icon="shield"
                onClick={() =>
                  openAtlasSheet({
                    kind: "verify",
                    scope: props.route.query.scope === "." ? "" : (props.route.query.scope ?? ""),
                  })
                }
              />
            </div>
            <div>
              <h3>{language.t("orchestra.atlas.sheets.reconcile.title")}</h3>
              <p>{language.t("orchestra.atlas.sheets.reconcile.text")}</p>
              <Btn
                label={language.t("orchestra.atlas.review.reconcile")}
                icon="branch"
                onClick={() => openAtlasSheet({ kind: "reconcile" })}
              />
            </div>
            <div>
              <h3>{language.t("orchestra.atlas.operations.contextBudget")}</h3>
              <p>{language.t("orchestra.atlas.operations.contextBudgetDescription")}</p>
              <Btn
                label={language.t("orchestra.atlas.sheets.hotset.compare")}
                icon="stack"
                onClick={() => openAtlasSheet({ kind: "hotset" })}
              />
            </div>
          </div>
        </section>
      </div>
    </section>
  )
}

export function AtlasSetupWorkspace() {
  const language = useLanguage()
  return (
    <section class="atlas-v2 atk-page atk-setup" data-atlas-v2="setup-workspace">
      <KnowledgeEmpty
        title={language.t("orchestra.atlas.knowledge.setupTitle")}
        description={language.t("orchestra.atlas.knowledge.setupDescription")}
        icon="atlas"
      />
      <div class="atk-setup-action">
        <AtlasSetup />
      </div>
    </section>
  )
}
