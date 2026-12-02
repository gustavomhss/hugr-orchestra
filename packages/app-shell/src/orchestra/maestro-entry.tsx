import { Icon } from "@orchestra/ui/icon"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { Dialog, DialogBody, DialogHeader, DialogTitleGroup } from "@orchestra/ui/v2/dialog-v2"
import { For } from "solid-js"
import { useLanguage } from "@/context/language"
import "./maestro-entry.css"

/** Governance is scoped to a conversation. This entry offers the existing navigation to reach one. */
export default function MaestroEntry(props: { onChat: () => void; onAgents: () => void }) {
  const language = useLanguage()
  return (
    <Dialog fit containerClass="maestro-entry-container" class="orchestra-pending-dialog maestro-entry">
      <DialogHeader>
        <span class="maestro-entry-mark" aria-hidden="true">
          <Icon name="brain" size="large" />
        </span>
        <DialogTitleGroup
          title={language.t("orchestra.governance.title")}
          description={language.t("orchestra.governance.entry.eyebrow")}
        />
      </DialogHeader>
      <DialogBody class="maestro-entry-body">
        <div class="maestro-entry-intro">
          <h2>{language.t("orchestra.governance.entry.title")}</h2>
          <p>{language.t("orchestra.governance.entry.description")}</p>
        </div>
        <ul class="maestro-entry-topics">
          <For
            each={
              [
                { kind: "plan", icon: "branch" },
                { kind: "reviews", icon: "circle-check" },
                { kind: "history", icon: "checklist" },
              ] as const
            }
          >
            {(item) => (
              <li>
                <span class="maestro-entry-topic-icon" aria-hidden="true">
                  <Icon name={item.icon} size="medium" />
                </span>
                <div>
                  <h3>{language.t(`orchestra.governance.entry.${item.kind}`)}</h3>
                  <p>{language.t(`orchestra.governance.entry.${item.kind}.description`)}</p>
                </div>
              </li>
            )}
          </For>
        </ul>
        <div class="maestro-entry-actions">
          <ButtonV2 variant="contrast" size="large" onClick={props.onChat}>
            {language.t("orchestra.governance.entry.chat")}
            <Icon name="arrow-right" size="small" />
          </ButtonV2>
          <ButtonV2 variant="ghost" size="large" onClick={props.onAgents}>
            {language.t("orchestra.governance.entry.team")}
          </ButtonV2>
        </div>
        <p class="maestro-entry-hint">{language.t("orchestra.governance.noSession")}</p>
      </DialogBody>
    </Dialog>
  )
}
