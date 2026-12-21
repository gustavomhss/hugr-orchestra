import { createEffect, createMemo, createResource, For, Show } from "solid-js"
import { useLanguage } from "../../../../context/language"
import { useSDK } from "../../../../context/sdk"
import { readFileContent } from "../../../../context/file/read"
import { Btn } from "../kit/controls"
import { Icon } from "../kit/chips"
import type { AtlasSourceReference } from "./types"
import type { AtlasScreenMap } from "./screen-data"
import { readScreenSection, type ScreenSourceCapture } from "./screen-section-data"

export function AtlasScreenSection(props: {
  active: boolean
  map: AtlasScreenMap
  files: readonly string[]
  project: string
  onOpenSource: (source: AtlasSourceReference) => void
}) {
  const language = useLanguage()
  const sdk = useSDK()
  // Source-panel query changes keep this section active; only a real activation changes its read/focus lifecycle.
  const active = createMemo(() => props.active)
  let heading: HTMLHeadingElement | undefined
  const [reading, { refetch }] = createResource(
    () => active() ? { map: props.map, files: props.files, sdk: sdk() } : undefined,
    async (input) => readScreenSection({
      map: input.map,
      files: input.files,
      read: async (path) => {
        try {
          const result = await readFileContent(input.sdk, path)
          return result?.type === "text" ? result.content : undefined
        } catch (error) {
          console.error("Atlas section source could not be read", path, error)
          return undefined
        }
      },
    }),
  )
  const current = () => reading.loading || reading.error ? undefined : reading()
  const state = () => reading.loading ? "reading" : current()?.renderer
    ? current()?.failures.length ? "partial" : "observed"
    : "unavailable"
  createEffect(() => {
    if (!active()) return
    heading?.focus({ preventScroll: true })
  })
  const open = (source: ScreenSourceCapture) => props.onOpenSource({
    id: `sha256:${source.textDigest}`, path: source.path, label: source.path, kind: "code",
  })
  return (
    <section class="ats-section-code" data-atlas-v2="screen-section" data-screen-section="ownership" data-section-state={state()} aria-busy={reading.loading}>
      <header>
        <span class="atv-note" dir="auto">{props.project}</span>
        <h2 ref={heading} tabIndex={-1}>{language.t("orchestra.atlas.screens.sectionCode")}</h2>
        <p>{language.t("orchestra.atlas.screens.sectionNote")}</p>
      </header>
      <p class="ats-section-source-note">{language.t("orchestra.atlas.screens.sectionSourceNote")}</p>
      <Show when={reading.loading}>
        <p role="status">{language.t("orchestra.atlas.screens.loading")}</p>
      </Show>
      <Show when={!reading.loading && !current()?.renderer}>
        <div class="ats-section-unavailable" role="status">
          <h3>{language.t("orchestra.atlas.screens.sectionUnavailable")}</h3>
          <p>{language.t("orchestra.atlas.screens.sectionUnavailableNote")}</p>
          <Btn label={language.t("orchestra.atlas.v2.retry")} onClick={() => void refetch()} />
        </div>
      </Show>
      <Show when={current()?.renderer}>
        {(source) => (
          <div class="ats-section-renderer" data-section-renderer={source().path}>
            <span>{language.t("orchestra.atlas.screens.sectionRenderer")}</span>
            <strong>AtlasOwnershipDocument</strong>
            <code dir="ltr">{source().path}</code>
            <Btn icon="code" label={language.t("orchestra.atlas.screens.sectionOpenSource", { path: source().path })}
              onClick={() => open(source())} />
          </div>
        )}
      </Show>
      <Show when={current()}>
        {(result) => (
          <>
            <Show when={result().steps.length}>
              <details class="ats-section-chain">
                <summary>{language.t("orchestra.atlas.screens.sectionChain")}</summary>
                <ol>
                  <li>
                    <strong>{language.t("orchestra.atlas.screens.registryRead")}</strong>
                    <code dir="ltr">{props.map.source.path}</code>
                    <code dir="ltr">{props.map.screens.find((screen) => screen.key === "atlas")?.componentId}</code>
                  </li>
                  <For each={result().steps}>
                    {(step) => (
                      <li data-section-binding={step.symbol}>
                        <strong>{step.symbol}</strong>
                        <code dir="ltr">{step.source.path}</code>
                        <code dir="ltr">{step.importPath} → {step.target}</code>
                        <span>{language.t("orchestra.atlas.screens.sectionImportLine", {
                          importLine: step.line, usageLine: step.usageLine,
                        })}</span>
                      </li>
                    )}
                  </For>
                </ol>
              </details>
            </Show>
            <Show when={result().adapter}>
              {(source) => (
                <div class="ats-section-adapter" data-section-adapter={source().path}>
                  <h3>{language.t("orchestra.atlas.screens.sectionAdapter")}</h3>
                  <strong>nativeOwnershipDocument</strong>
                  <code dir="ltr">{source().path}</code>
                  <Btn icon="code" label={language.t("orchestra.atlas.screens.sectionOpenSource", { path: source().path })}
                    onClick={() => open(source())} />
                </div>
              )}
            </Show>
            <p class="ats-section-source-note">{language.t("orchestra.atlas.screens.sectionAdapterNote")}</p>
            <For each={[props.map.source, ...result().sources]}>
              {(source) => (
                <details class="ats-section-capture" data-section-source={source.path}>
                  <summary>{language.t("orchestra.atlas.screens.sectionCapturedText", { path: source.path })}</summary>
                  <dl>
                    <dt>{language.t("orchestra.atlas.screens.sourceDigest")}</dt><dd><code dir="ltr">{source.textDigest}</code></dd>
                  </dl>
                  <pre dir="ltr" tabindex="0" role="region" aria-label={language.t("orchestra.atlas.screens.sectionCapturedText", { path: source.path })}>{source.content}</pre>
                </details>
              )}
            </For>
            <Show when={result().failures.length}>
              <div class="ats-section-gaps">
                <h3><Icon name="info" />{language.t("orchestra.atlas.screens.sectionPartial")}</h3>
                <For each={result().failures}>
                  {(gap) => (
                    <p data-section-gap={gap.reason}>
                      <span>{language.t(`orchestra.atlas.screens.sectionGap.${gap.reason}`)}</span>
                      <code dir="ltr">{gap.path}</code><code dir="ltr">{gap.symbol}</code>
                    </p>
                  )}
                </For>
              </div>
            </Show>
          </>
        )}
      </Show>
    </section>
  )
}
