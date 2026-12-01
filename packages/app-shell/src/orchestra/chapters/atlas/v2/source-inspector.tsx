import { createEffect, createResource, on, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { useSDK } from "@/context/sdk"
import { useLanguage } from "@/context/language"
import { readFileContent } from "@/context/file/read"
import type { AtlasSnapshot } from "../atlas-types"
import { Icon } from "../kit/chips"
import { Btn } from "../kit/controls"
import type { AtlasSourceReference } from "./types"

export function AtlasSourceInspector(props: {
  source: AtlasSourceReference
  manifest?: NonNullable<AtlasSnapshot["readManifest"]>
}) {
  const sdk = useSDK()
  const language = useLanguage()
  const source = () => props.source
  const [view, setView] = createStore({ readSource: false })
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
    <>
      <span class="atw-eyebrow">{language.t("orchestra.atlas.workspace.reference")}</span>
      <h2 class="atw-source-title">{source().path?.split("/").at(-1) || source().label}</h2>
      <Show when={source().path}>
        <code class="atw-source-path" data-source-path>
          {source().path}
        </code>
      </Show>
      <dl class="atw-source-data atw-source-revision">
        <dt>{language.t("orchestra.atlas.v2.read.revision")}</dt>
        <dd>
          <code>{source().revision ?? language.t("orchestra.atlas.workspace.unknown")}</code>
        </dd>
      </dl>
      <details class="atw-source-identity">
        <summary>
          {language.t("orchestra.atlas.v2.read.identity")}
          <Icon name="chev" />
        </summary>
        <dl class="atw-source-data">
          <dt>{language.t("orchestra.atlas.v2.read.manifest")}</dt>
          <dd>
            <code>{source().manifestId ?? language.t("orchestra.atlas.workspace.unknown")}</code>
          </dd>
        </dl>
        <Show when={source().kind === "manifest"}>
          <Show
            when={props.manifest}
            fallback={<p class="atw-note">{language.t("orchestra.atlas.workspace.referenceMissing")}</p>}
          >
            {(manifest) => <pre class="atw-code">{JSON.stringify(manifest(), null, 2)}</pre>}
          </Show>
        </Show>
      </details>
      <Show when={source().path}>
        <Btn
          label={language.t("orchestra.atlas.workspace.readCurrent")}
          icon="code"
          onClick={() => setView("readSource", true)}
        />
      </Show>
      <Show when={view.readSource}>
        <h3>{language.t("orchestra.atlas.workspace.currentFile")}</h3>
        <p class="atw-note">
          {language.t("orchestra.atlas.workspace.currentFileNote", {
            revision: source().revision ?? language.t("orchestra.atlas.workspace.unknown"),
          })}
        </p>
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
              <pre class="atw-code">{file().content}</pre>
            ) : (
              <p>{language.t("orchestra.atlas.workspace.binary")}</p>
            )
          }
        </Show>
      </Show>
    </>
  )
}
