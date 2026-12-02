import { Icon } from "@orchestra/ui/icon"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { Dialog, DialogBody, DialogHeader, DialogTitleGroup } from "@orchestra/ui/v2/dialog-v2"
import { Show } from "solid-js"
import { useLanguage } from "@/context/language"
import { avatarUrl } from "./avatars"
import "./maestro-entry.css"

/** Work and its records belong to a conversation; the existing session chooser is the direct way in. */
export default function MaestroEntry(props: {
  onChat: () => void
  onAgents: () => void
  onConversations?: () => void
  draft?: boolean
}) {
  const language = useLanguage()
  return (
    <Dialog fit containerClass="maestro-entry-container" class="orchestra-pending-dialog maestro-entry">
      <DialogHeader>
        <img class="maestro-entry-portrait" src={avatarUrl("lib:seat-maestro")} alt="" />
        <DialogTitleGroup
          title={language.t("orchestra.governance.title")}
          description={language.t("orchestra.governance.entry.eyebrow")}
        />
      </DialogHeader>
      <DialogBody class="maestro-entry-body">
        <div class="maestro-entry-intro">
          <h2>{language.t("orchestra.governance.entry.title")}</h2>
          <p>
            {language.t(props.draft ? "orchestra.governance.entry.draft" : "orchestra.governance.entry.description")}
          </p>
        </div>
        <div class="maestro-entry-actions">
          <Show when={props.onConversations}>
            {(choose) => (
              <ButtonV2 variant="contrast" size="large" onClick={choose()}>
                {language.t("orchestra.governance.entry.choose")}
                <Icon name="arrow-right" size="small" />
              </ButtonV2>
            )}
          </Show>
          <ButtonV2 variant={props.onConversations ? "ghost" : "contrast"} size="large" onClick={props.onChat}>
            {language.t(props.draft ? "orchestra.governance.entry.return" : "orchestra.governance.entry.chat")}
          </ButtonV2>
        </div>
        <div class="maestro-entry-footer">
          <span>{language.t("orchestra.governance.entry.settings")}</span>
          <ButtonV2 variant="ghost" size="small" onClick={props.onAgents}>
            {language.t("orchestra.governance.entry.team")}
            <Icon name="arrow-right" size="small" />
          </ButtonV2>
        </div>
      </DialogBody>
    </Dialog>
  )
}
