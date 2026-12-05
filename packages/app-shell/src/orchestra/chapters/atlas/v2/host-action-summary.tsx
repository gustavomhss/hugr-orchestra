import { For, Show } from "solid-js"
import type { AtlasHostPreview } from "@orchestra/schema/atlas-host"
import { useLanguage } from "../../../../context/language"
import { AtlasIdentityValue } from "./exploration-identity"

export function AtlasHostActionSummary(props: {
  project: string
  preview: AtlasHostPreview
  member: string
  onReviewFile: (path: string) => void
}) {
  const language = useLanguage()
  const created = () => props.preview.files.filter((file) => !file.beforeDigest).length
  const replaced = () => props.preview.files.filter((file) => !!file.beforeDigest).length
  return (
    <section
      class="ath-destination"
      data-atlas-v2="host-action-summary"
      aria-label={language.t("orchestra.atlas.host.destinationSummary")}
    >
      <h3>{language.t("orchestra.atlas.host.destinationSummary")}</h3>
      <dl>
        <div>
          <dt>{language.t("command.category.project")}</dt>
          <dd>{props.project}</dd>
        </div>
        <div>
          <dt>
            {language.t(props.preview.kind === "resume" ? "orchestra.atlas.host.taskTarget" : "orchestra.atlas.host.scopeTarget")}
          </dt>
          <dd>
            <code>{props.preview.target === "." ? language.t("orchestra.atlas.host.projectRoot") : props.preview.target}</code>
          </dd>
        </div>
        <Show when={props.preview.member}>
          <div>
            <dt>{language.t("orchestra.atlas.host.member")}</dt>
            <dd>{props.member}</dd>
          </div>
        </Show>
      </dl>
      <Show when={props.preview.kind === "ownership" && !props.preview.files.length}>
        <p class="ath-destination-counts">
          {language.plural("orchestra.atlas.host.previewFiles", 0, { n: 0 })}
        </p>
        <p class="ath-destination-empty">{language.t("orchestra.atlas.host.noFileDestinations")}</p>
      </Show>
      <Show when={props.preview.files.length}>
        <p class="ath-destination-counts">
          <span>{language.plural("orchestra.atlas.host.newFiles", created(), { n: created() })}</span>
          <span>{language.plural("orchestra.atlas.host.replacedFiles", replaced(), { n: replaced() })}</span>
        </p>
        <ul class="ath-destination-files">
          <For each={props.preview.files}>
            {(file) => (
              <li data-file-path={file.path}>
                <button
                  class="ath-destination-review"
                  type="button"
                  aria-label={language.t("orchestra.atlas.host.reviewFile", { path: file.path })}
                  onClick={() => props.onReviewFile(file.path)}
                >
                  <strong>{file.path.split(/[\\/]/).at(-1) || file.path}</strong>
                  <span>{language.t(file.beforeDigest ? "orchestra.atlas.host.replaceFile" : "orchestra.atlas.host.createFile")}</span>
                </button>
                <details class="ath-destination-path">
                  <summary aria-label={language.t("orchestra.atlas.host.fullDestinationNamed", { path: file.path })}>
                    {language.t("orchestra.atlas.host.fullDestination")}
                  </summary>
                  <AtlasIdentityValue label={file.path} value={file.path} sourcePath />
                </details>
              </li>
            )}
          </For>
        </ul>
        <p class="ath-file-link-note">{language.t("orchestra.atlas.host.reviewDestinations")}</p>
      </Show>
    </section>
  )
}
