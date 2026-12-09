import { createMemo, createResource, For, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { Schema } from "effect"
import { useLanguage } from "@/context/language"
import { useSDK } from "@/context/sdk"
import { readFileContent } from "@/context/file/read"
import { useAtlas } from "../atlas-context"
import type { AtlasModel } from "../atlas-model"
import type { AtlasRoute } from "../atlas-route"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import { AtDialog, AtDialogFoot } from "../kit/dialog"
import type { createWorkspaceModel } from "./model"
import type { AtlasReadMode, AtlasSourceReference } from "./types"
import type { AtlasWorkspaceAPI } from "./workspace-api"
import { KnowledgeEmpty, KnowledgeHeader, KnowledgeStats } from "./knowledge-primitives"
import { AtlasScreenDetail } from "./screen-detail"
import { AtlasScreenSection } from "./screen-section-panel"
import { screenSection } from "./screen-section-data"
import { extractScreenMap, readSavedScreenMap, screenTextDigest, SCREEN_REGISTRY_PATH } from "./screen-data"
import { screenLabel } from "./screen-label"
import "./screen-workspace.css"

export type AtlasScreenWorkspaceProps = {
  active: boolean
  model: AtlasModel
  route: AtlasRoute
  workspace: NonNullable<ReturnType<typeof createWorkspaceModel>>
  api: AtlasWorkspaceAPI
  onSelect: (id: string) => void
  onOpenSource: (source: AtlasSourceReference) => void
  onOwnership: (id: string) => void
  onQuery: (id: string, mode?: AtlasReadMode) => void
}

export function AtlasScreenWorkspace(props: AtlasScreenWorkspaceProps) {
  const atlas = useAtlas()
  const language = useLanguage()
  const sdk = useSDK()
  const [state, setState] = createStore({
    search: "",
    library: false,
    saveOpen: false,
    saving: false,
    title: "",
    initialTitle: "",
    saveError: "",
  })
  const savedId = () => props.route.query.screenMap
  const files = createMemo(() =>
    [...props.workspace.nodes.values()].filter((node) => node.kind === "file").map((node) => node.id),
  )
  const [live, { refetch: refreshLive }] = createResource(
    () => (props.active && !savedId() ? props.workspace.manifest.manifestId : undefined),
    async (manifestId) => {
      const paths = files()
      try {
        const source = await readFileContent(sdk(), SCREEN_REGISTRY_PATH)
        if (!source || source.type !== "text" || source.content.length > 1_000_000)
          throw new Error(language.t("orchestra.atlas.screens.sourceUnavailable"))
        return extractScreenMap({
          content: source.content,
          path: SCREEN_REGISTRY_PATH,
          textDigest: await screenTextDigest(source.content),
          manifestId,
          files: paths,
        })
      } catch (error) {
        console.error("Atlas screen registry read failed", error)
        throw error
      }
    },
  )
  const [saved, { refetch: refreshSaved }] = createResource(
    () => props.active && savedId(),
    async (id) => {
      try {
        const response = await props.api.read(id)
        const map =
          response.state === "ok" && response.artifact.kind === "screen-map"
            ? await readSavedScreenMap(response.artifact.payload)
            : undefined
        if (
          !map ||
          response.state !== "ok" ||
          response.artifact.provenance.producer !== "atlas-screen-map-v1" ||
          !response.artifact.manifestRefs.includes(map.catalogManifestId) ||
          !response.artifact.sourceRefs.some(
            (source) =>
              source.id === `sha256:${map.source.textDigest}` &&
              source.path === map.source.path &&
              source.kind === "working-tree" &&
              !source.revision &&
              !source.manifestId,
          )
        )
          throw new Error(language.t("orchestra.atlas.screens.savedInvalid"))
        return map
      } catch (error) {
        console.error("Saved Atlas screen map could not be read", error)
        throw error
      }
    },
  )
  const [library, { refetch: refreshLibrary }] = createResource(
    () => props.active && state.library,
    async () => {
      try {
        return await props.api.list()
      } catch (error) {
        console.error("Atlas screen maps could not be listed", error)
        throw error
      }
    },
  )
  const failed = () => (savedId() ? saved.error : live.error)
  const loading = () => (savedId() ? saved.loading : live.loading)
  const map = () => (failed() || loading() ? undefined : savedId() ? saved() : live())
  const selected = () => map()?.screens.find((screen) => screen.id === props.route.query.screen)
  const filtered = createMemo(
    () =>
      map()
        ?.screens.filter((screen) =>
          [screen.key, screenLabel(screen.key, language.t), screen.componentId, screen.importPath]
            .join(" ")
            .toLocaleLowerCase()
            .includes(state.search.trim().toLocaleLowerCase()),
        )
        .sort((a, b) => screenLabel(a.key, language.t).localeCompare(screenLabel(b.key, language.t))) ?? [],
  )
  const entries = () => {
    if (library.error) return []
    const index = library()
    return index?.state === "ok" ? index.entries.filter((entry) => entry.kind === "screen-map") : []
  }
  const select = (id: string) => atlas.setQuery({ screen: id, screenSection: undefined })
  const refresh = () => {
    if (savedId()) void refreshSaved()
    else void refreshLive()
  }
  const save = async () => {
    const captured = map()
    const title = state.title.trim()
    if (!captured || !title || state.saving) return
    setState({ saving: true, saveError: "" })
    try {
      const index = await props.api.list()
      if (index.state !== "ok") throw new Error(language.t("orchestra.atlas.screens.saveFailed"))
      const response = await props.api.save({
        kind: "screen-map",
        title,
        expectedRevision: index.revision,
        payload: Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Json))(JSON.stringify(captured)),
        sourceRefs: [
          {
            id: `sha256:${captured.source.textDigest}`,
            path: captured.source.path,
            label: captured.source.path,
            kind: "working-tree",
          },
        ],
        manifestRefs: [captured.catalogManifestId],
        normalizedOperation: {
          kind: "screen-map",
          extractor: captured.extractor,
          source: captured.source.path,
          textDigest: captured.source.textDigest,
        },
        provenance: { producer: "atlas-screen-map-v1", executionId: crypto.randomUUID() },
      })
      if (response.state !== "ok") {
        console.error("Atlas screen map save was refused", response.state)
        setState(
          "saveError",
          language.t(
            response.state === "conflict" ? "orchestra.atlas.query.saveConflict" : "orchestra.atlas.screens.saveFailed",
          ),
        )
        return
      }
      setState("saveOpen", false)
      atlas.toast(language.t("orchestra.atlas.screens.saved"), "checkc")
      if (props.active) atlas.setQuery({ screenMap: response.artifactId })
      if (state.library) void refreshLibrary()
    } catch (error) {
      console.error("Atlas screen map save failed", error)
      setState("saveError", language.t("orchestra.atlas.screens.saveFailed"))
    } finally {
      setState("saving", false)
    }
  }
  return (
    <section class="atlas-v2 atk-page ats-workspace" data-atlas-v2="screen-workspace" hidden={!props.active}>
      <KnowledgeHeader
        eyebrow={props.model.R.project}
        title={language.t("orchestra.atlas.screens.title")}
        description={language.t("orchestra.atlas.screens.description")}
        icon="dock"
        actions={
          <>
            <Btn
              icon="history"
              label={language.t("orchestra.atlas.screens.savedMaps")}
              onClick={() => setState("library", !state.library)}
            />
            <Btn
              icon="refresh"
              label={language.t(savedId() ? "orchestra.atlas.v2.retry" : "orchestra.atlas.knowledge.refresh")}
              disabled={loading()}
              onClick={refresh}
            />
            <Btn
              primary
              icon="stack"
              label={language.t("orchestra.atlas.screens.save")}
              disabled={!map() || loading() || !!savedId()}
              onClick={() => {
                const title = language.t("orchestra.atlas.screens.defaultTitle")
                setState({ saveOpen: true, title, initialTitle: title, saveError: "" })
              }}
            />
          </>
        }
      />
      <Show when={state.library}>
        <section class="ats-saved">
          <div class="atk-section-title">
            <h2>{language.t("orchestra.atlas.screens.savedMaps")}</h2>
            <Btn
              icon="close"
              ariaLabel={language.t("orchestra.atlas.screens.closeSavedMaps")}
              onClick={() => setState("library", false)}
            />
          </div>
          <Show when={library.loading}>
            <p role="status">{language.t("orchestra.atlas.v2.read.loading")}</p>
          </Show>
          <Show when={library.error || (!library.error && library()?.state === "unsupported")}>
            <div class="atk-error" role="alert">
              <span>{language.t("orchestra.atlas.screens.savedInvalid")}</span>
              <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refreshLibrary()} />
            </div>
          </Show>
          <Show when={!library.error && library()?.state === "ok"}>
            <For
              each={entries()}
              fallback={<p class="atk-inline-empty">{language.t("orchestra.atlas.screens.noSavedMaps")}</p>}
            >
              {(entry) => (
                <button
                  type="button"
                  onClick={() => {
                    atlas.setQuery({ screenMap: entry.artifactId })
                    setState("library", false)
                  }}
                >
                  <Icon name="dock" />
                  <span>
                    <strong dir="auto" title={entry.title}>{entry.title}</strong>
                    <small>{entry.updatedAt}</small>
                  </span>
                  <Icon name="arrow" />
                </button>
              )}
            </For>
          </Show>
        </section>
      </Show>
      <Show when={savedId()}>
        <div class="ats-saved-notice">
          <Icon name="history" />
          <span>{language.t("orchestra.atlas.screens.savedNotice")}</span>
          <Btn
            label={language.t("orchestra.atlas.screens.readCurrent")}
            onClick={() => atlas.setQuery({ screenMap: undefined })}
          />
        </div>
      </Show>
      <Show when={loading()}>
        <p class="atk-notice" role="status">
          <Icon name="clock" />
          {language.t("orchestra.atlas.screens.loading")}
        </p>
      </Show>
      <Show when={failed()}>
        <KnowledgeEmpty
          title={language.t("orchestra.atlas.screens.unavailable")}
          description={language.t(
            savedId() ? "orchestra.atlas.screens.savedInvalid" : "orchestra.atlas.screens.sourceUnavailable",
          )}
          icon="warning"
          action={<Btn label={language.t("orchestra.atlas.v2.retry")} onClick={refresh} />}
        />
      </Show>
      <Show when={map()}>
        {(mapping) => (
          <>
            <Show when={!savedId() && selected()?.key === "atlas" && screenSection(props.route.query.screenSection)}>
              <AtlasScreenSection
                active={props.active}
                map={mapping()}
                files={files()}
                project={props.model.R.project}
                onOpenSource={props.onOpenSource}
              />
            </Show>
            <KnowledgeStats
              items={[
                { label: language.t("orchestra.atlas.screens.recognized"), value: mapping().coverage.recognized },
                { label: language.t("orchestra.atlas.screens.components"), value: mapping().components.length },
                {
                  label: language.t("orchestra.atlas.screens.gaps"),
                  value: mapping().gaps.length,
                  tone: mapping().gaps.length ? "attention" : undefined,
                },
              ]}
            />
            <p class="ats-counts-note">{language.t("orchestra.atlas.screens.countsNote")}</p>
            <div class="ats-source-strip">
              <Icon name="code" />
              <div>
                <strong>{language.t("orchestra.atlas.screens.registryRead")}</strong>
                <code dir="ltr" title={mapping().source.path}>{mapping().source.path}</code>
              </div>
              <span>{language.t("orchestra.atlas.screens.workingTree")}</span>
            </div>
            <div class="ats-layout">
              <aside class="ats-browser">
                <label class="atk-search">
                  <Icon name="search" />
                  <input
                    type="search"
                    dir="auto"
                    value={state.search}
                    placeholder={language.t("orchestra.atlas.screens.search")}
                    aria-label={language.t("orchestra.atlas.screens.search")}
                    onInput={(event) => setState("search", event.currentTarget.value)}
                  />
                </label>
                <nav aria-label={language.t("orchestra.atlas.screens.title")}>
                  <For
                    each={filtered()}
                    fallback={
                      <p class="atk-inline-empty" role="status">
                        {language.t(
                          state.search ? "orchestra.atlas.screens.noMatch" : "orchestra.atlas.screens.noScreens",
                        )}
                      </p>
                    }
                  >
                    {(screen) => (
                      <button
                        type="button"
                        aria-current={selected()?.id === screen.id ? "page" : undefined}
                        onClick={() => select(screen.id)}
                      >
                        <span class="ats-screen-icon">
                          <Icon name="dock" />
                        </span>
                        <span>
                          <strong>{screenLabel(screen.key, language.t)}</strong>
                          <code>{screen.key}</code>
                        </span>
                        <Icon name={screen.componentId ? "arrow" : "warning"} />
                      </button>
                    )}
                  </For>
                </nav>
              </aside>
              <Show
                when={selected()}
                fallback={
                  <KnowledgeEmpty
                    title={language.t(
                      !mapping().screens.length
                        ? "orchestra.atlas.screens.noScreens"
                        : props.route.query.screen
                          ? "orchestra.atlas.screens.selectionMissing"
                          : "orchestra.atlas.screens.choose",
                    )}
                    description={language.t("orchestra.atlas.screens.chooseNote")}
                    icon="dock"
                  />
                }
              >
                {(screen) => (
                  <AtlasScreenDetail
                    screen={screen()}
                    map={mapping()}
                    workspace={props.workspace}
                    onSelect={props.onSelect}
                    onSelectScreen={select}
                    onOpenSource={props.onOpenSource}
                    onOwnership={props.onOwnership}
                    onQuery={props.onQuery}
                  />
                )}
              </Show>
            </div>
            <details class="ats-coverage">
              <summary>
                <Icon name={mapping().gaps.length ? "warning" : "info"} />
                <span>{language.t("orchestra.atlas.screens.coverage")}</span>
                <span>
                  {language.t(
                    mapping().coverage.classification === "complete"
                      ? "orchestra.atlas.screens.coverageComplete"
                      : mapping().coverage.classification === "partial"
                        ? "orchestra.atlas.screens.coveragePartial"
                        : "orchestra.atlas.screens.coverageUnknown",
                  )}
                </span>
                <Icon name="chev" />
              </summary>
              <p>{language.t("orchestra.atlas.screens.coverageNote")}</p>
              <dl>
                <dt>{language.t("orchestra.atlas.screens.registryEntries")}</dt>
                <dd>{mapping().coverage.entries}</dd>
                <dt>{language.t("orchestra.atlas.screens.resolved")}</dt>
                <dd>{mapping().coverage.resolved}</dd>
                <dt>{language.t("orchestra.atlas.screens.sourceDigest")}</dt>
                <dd>
                  <code dir="ltr" title={mapping().source.textDigest}>{mapping().source.textDigest}</code>
                </dd>
                <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
                <dd>
                  <code>{mapping().catalogManifestId}</code>
                </dd>
              </dl>
              <For each={mapping().gaps}>
                {(gap) => (
                  <div class="ats-gap">
                    <Icon name="warning" />
                    <span>
                      <strong>{language.t(`orchestra.atlas.screens.gap.${gap.reason}`)}</strong>
                      <Show when={gap.key}>
                        <code>{gap.key}</code>
                      </Show>
                    </span>
                    <small>{language.t("orchestra.atlas.screens.atLine", { line: gap.line })}</small>
                  </div>
                )}
              </For>
            </details>
          </>
        )}
      </Show>
      <Show when={state.saveOpen}>
        <AtDialog
          dirty={state.title !== state.initialTitle}
          busy={state.saving}
          title={language.t("orchestra.atlas.screens.save")}
          text={language.t("orchestra.atlas.screens.saveNote")}
          error={state.saveError}
          onClose={() => setState("saveOpen", false)}
          footer={
            <AtDialogFoot
              label={language.t(state.saving ? "orchestra.atlas.knowledge.saving" : "orchestra.atlas.screens.save")}
              disabled={state.saving || !state.title.trim()}
              onCancel={() => setState("saveOpen", false)}
              onConfirm={() => void save()}
            />
          }
        >
          <label class="mx-field">
            <span>{language.t("orchestra.atlas.query.title")}</span>
            <input
              dir="auto"
              value={state.title}
              disabled={state.saving}
              onInput={(event) => setState("title", event.currentTarget.value)}
            />
          </label>
        </AtDialog>
      </Show>
    </section>
  )
}
