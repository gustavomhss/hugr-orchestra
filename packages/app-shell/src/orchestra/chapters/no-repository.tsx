import { useLanguage } from "@/context/language"
import type { ServerConnection } from "@/context/server"
import { createHomeController } from "@/pages/home/home-controller"
import { Icon } from "../actions/components"
import "./kit.css"

// A chapter that needs a git repository renders this when the open folder has none. The one next step the app
// offers today is opening another folder; there is no action that initializes a repository.
export function NoRepository(props: { server: ServerConnection.Any; title: string; hint: string }) {
  const language = useLanguage()
  const home = createHomeController()

  return (
    <div class="mx-empty" role="status" data-slot="orchestra-no-repository">
      <span class="mx-mark" aria-hidden="true">
        <Icon name="branch" />
      </span>
      <strong dir="auto" class="[overflow-wrap:anywhere]">{props.title}</strong>
      <p dir="auto" class="max-w-prose whitespace-pre-wrap [overflow-wrap:anywhere]">{props.hint}</p>
      <button type="button" class="mx-btn primary min-h-9 max-w-full whitespace-normal" onClick={() => home.project.choose(props.server)}>
        {language.t("command.project.open")}
      </button>
    </div>
  )
}
