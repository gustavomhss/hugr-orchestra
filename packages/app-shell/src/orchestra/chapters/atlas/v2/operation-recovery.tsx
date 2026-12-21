import { createResource, Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import { useServerSDK } from "@/context/server-sdk"
import { ServerConnection } from "@/context/server"
import { sessionHref } from "@/utils/session-route"
import { useAtlas } from "../atlas-context"
import { Btn } from "../kit/controls"
import { AtlasHostPreparation } from "./host-preparation"
import type { AtlasHostState } from "./host-execution-state"
import { restoredPreparation } from "./host-restore"
import { createAtlasWorkspaceAPI } from "./workspace-api"
import "./narrative.css"

// Receipt recovery is independent of a current Atlas catalog. It can only restore a host-recorded operation.
export function AtlasOperationRecovery(props: { operationId: string; host: AtlasHostState }) {
  const atlas = useAtlas()
  const language = useLanguage()
  const sdk = useSDK()
  const server = useServerSDK()
  const api = createAtlasWorkspaceAPI(sdk(), server().orchestra)
  const drafts = props.host.drafts
  const executions = props.host.executions
  const [restored, { refetch }] = createResource(
    () => props.operationId,
    async (id) => {
      try {
        const operation = await api.operation(id)
        const input = restoredPreparation(id, operation)
        if (operation.state !== "ok" || !input) return
        const known = drafts.get(id)
        if (
          known?.operationId !== id ||
          (known.receipt?.state !== "delivered" && known.receipt?.state !== "materialized")
        )
          drafts.set(id, {
            input,
            preview: operation.preview,
            operationId: id,
            intent: operation.request,
            receipt: operation.receipt,
          })
        executions.changed()
        return { operationId: id, input }
      } catch (error) {
        console.error("Atlas historical operation recovery failed", error)
        throw error
      }
    },
  )
  const input = () => {
    if (restored.error || restored.loading) return
    const value = restored()
    return value?.operationId === props.operationId ? value.input : undefined
  }
  return (
    <section class="atlas-v2 atn-page" data-atlas-v2="operation-recovery">
      <header class="atn-header">
        <div>
          <span class="atw-eyebrow">Atlas</span>
          <h1>
            {language.t(
              input()?.kind === "ownership"
                ? "orchestra.atlas.knowledge.operationOwnership"
                : "orchestra.atlas.host.openOperation",
            )}
          </h1>
          <p>{language.t("orchestra.atlas.host.recoveryDescription")}</p>
        </div>
        <Btn
          label={language.t("orchestra.atlas.workspace.close")}
          onClick={() => atlas.setQuery({ preparationOpen: undefined })}
        />
      </header>
      <Show when={restored.loading}>
        <p role="status">{language.t("orchestra.atlas.v2.read.loading")}</p>
      </Show>
      <Show when={!restored.loading && !input()}>
        <div class="ath-error" role="alert">
          <p>{language.t("orchestra.atlas.host.operationUnavailable")}</p>
          <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refetch()} />
        </div>
      </Show>
      <Show when={input()}>
        {(value) => (
          <div style={{ "max-width": "760px" }}>
            <AtlasHostPreparation
              input={value()}
              project={atlas.model()?.R.project ?? sdk().directory}
              operationId={props.operationId}
              currentManifestId=""
              drafts={drafts}
              executions={executions}
              api={api}
              onDiscard={() =>
                atlas.setQuery({
                  prepare: undefined,
                  preparedRead: undefined,
                  preparationOpen: undefined,
                  hostKind: undefined,
                  hostOperation: undefined,
                  resumeMode: undefined,
                  resumeMember: undefined,
                  resumeTask: undefined,
                  resumeEvent: undefined,
                  resumeSession: undefined,
                })
              }
              onRefreshReading={atlas.refresh}
              onExecuted={atlas.refresh}
              onOpenSession={(id) => atlas.go(sessionHref(ServerConnection.key(server().server), id))}
            />
          </div>
        )}
      </Show>
    </section>
  )
}
