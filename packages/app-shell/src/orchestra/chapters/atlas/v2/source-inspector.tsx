import { createEffect, createResource, on, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useSDK } from "@/context/sdk"
import { useLanguage } from "@/context/language"
import { readFileContent } from "@/context/file/read"
import type { AtlasReadManifest } from "@orchestra/schema/atlas-read"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import { AtlasIdentityValue } from "./exploration-identity"
import type { AtlasSourceReference } from "./types"

export function AtlasSourceInspector(props: { source: AtlasSourceReference; manifest?: AtlasReadManifest }) {
  const sdk = useSDK()
  const language = useLanguage()
  const source = () => props.source
  const revision = () => source().revision ?? language.t("orchestra.atlas.workspace.unknown")
  const [view, setView] = createStore({ readSource: false })
  let currentHeading: HTMLHeadingElement | undefined
  createEffect(
    on(
      [() => props.source.id, () => props.source.manifestId, () => props.source.path, () => props.source.revision],
      () => setView("readSource", false),
    ),
  )
  const [sourceFile, { refetch: refreshSource }] = createResource(
    () => (view.readSource ? props.source.path : undefined),
    async (path) => {
      try {
        const file = await readFileContent(sdk(), path)
        if (!file) throw new Error("Atlas source file is unavailable")
        return file
      } catch (error) {
        console.error("Atlas source reading failed", error)
        throw error
      }
    },
  )
  return (
    <article class="atv-source-reader" data-atlas-v2="source-reader">
      <header>
        <span class="atw-eyebrow">{language.t("orchestra.atlas.workspace.reference")}</span>
        <h2 class="atw-source-title" dir="auto" title={source().path || source().label}>{source().path?.split("/").at(-1) || source().label}</h2>
        <p class="atv-source-revision">
          {language.t("orchestra.atlas.v2.read.revision")}
          <code>{revision().length > 16 ? `${revision().slice(0, 12)}…` : revision()}</code>
        </p>
      </header>
      {/* Keep the trigger in the accessibility tree while focus moves to the reading heading. */}
      <Show when={source().path}>
        <Show when={!view.readSource}>
          <p class="atw-note">{language.t("orchestra.atlas.v2.source.openCurrentNote")}</p>
        </Show>
        <Btn
          label={language.t("orchestra.atlas.workspace.readCurrent")}
          icon="code"
          disabled={view.readSource}
          onClick={() => {
            setView("readSource", true)
            // Move focus with the explicit gesture, before the response can arrive or another control can be chosen.
            currentHeading?.focus({ preventScroll: true })
          }}
        />
      </Show>
      <Show when={view.readSource}>
        <section class="atv-source-content" aria-label={language.t("orchestra.atlas.workspace.currentFile")}>
          <h3 ref={currentHeading} tabindex="-1">{language.t("orchestra.atlas.workspace.currentFile")}</h3>
          <p class="atw-note" data-current-file-note>{language.t("orchestra.atlas.v2.source.currentNote")}</p>
          <Show when={sourceFile.loading}>
            <p role="status">{language.t("orchestra.atlas.v2.read.loading")}</p>
          </Show>
          <Show when={sourceFile.error}>
            <p class="atw-error" role="alert">
              {language.t("orchestra.atlas.workspace.sourceError")}
              <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refreshSource()} />
            </p>
          </Show>
          <Show when={!sourceFile.loading && !sourceFile.error && sourceFile()}>
            {(file) =>
              file().type === "text" ? (
                <pre class="atw-code" dir="ltr" tabindex="0" aria-label={language.t("orchestra.atlas.workspace.currentFile")}>
                  {file().content}
                </pre>
              ) : (
                <p>{language.t("orchestra.atlas.workspace.binary")}</p>
              )
            }
          </Show>
        </section>
      </Show>
      <Show when={source().kind === "manifest"}>
        <Show
          when={props.manifest}
          fallback={<p class="atw-note">{language.t("orchestra.atlas.workspace.referenceMissing")}</p>}
        >
          {(manifest) => <pre class="atw-code" dir="ltr" tabindex="0">{JSON.stringify(manifest(), null, 2)}</pre>}
        </Show>
      </Show>
      <details class="atv-identity atw-source-identity" data-source-identity>
        <summary>
          {language.t("orchestra.atlas.v2.source.identity")}
          <Icon name="chev" />
        </summary>
        <dl class="atw-source-data">
          <Show when={source().path}>
            {(path) => <>
              <dt>{language.t("orchestra.atlas.v2.identity.path")}</dt>
              <dd>
                <AtlasIdentityValue label={language.t("orchestra.atlas.v2.identity.path")} value={path()} sourcePath />
              </dd>
            </>}
          </Show>
          <dt>{language.t("orchestra.atlas.v2.read.revision")}</dt>
          <dd><AtlasIdentityValue label={language.t("orchestra.atlas.v2.read.revision")} value={revision()} /></dd>
          <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
          <dd>
            <AtlasIdentityValue
              label={language.t("orchestra.atlas.v2.read.manifest")}
              value={source().manifestId ?? language.t("orchestra.atlas.workspace.unknown")}
            />
          </dd>
          <dt>{language.t("orchestra.atlas.v2.identity.source")}</dt>
          <dd><AtlasIdentityValue label={language.t("orchestra.atlas.v2.identity.source")} value={source().id} /></dd>
        </dl>
      </details>
    </article>
  )
}

