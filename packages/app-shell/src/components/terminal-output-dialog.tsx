import { createStore } from "solid-js/store"
import { DialogV2, DialogBody, DialogHeader, DialogTitle, DialogFooter } from "@orchestra/ui/v2/dialog-v2"
import { ButtonV2 } from "@orchestra/ui/v2/button-v2"
import { useLanguage } from "@/context/language"
import { showToast } from "@/utils/toast"
import type { Terminal } from "ghostty-web"

// Read the emulator's rendered buffer, never the raw PTY escape stream. This runs only when requested,
// so it adds no per-output mirror, observer or screen-reader announcement flood to the terminal hot path.
export function terminalOutput(term: Terminal) {
  const buffer = term.buffer.active
  const lines: string[] = []
  for (let row = 0; row < buffer.length; row++) lines.push(buffer.getLine(row)?.translateToString(true) ?? "")
  return lines.join("\n").replace(/\n+$/, "")
}

export function TerminalOutputDialog(props: { initial: string; read: () => Promise<string> }) {
  const language = useLanguage()
  const [state, setState] = createStore({ text: props.initial, reading: false })
  const refresh = async () => {
    if (state.reading) return
    setState("reading", true)
    try {
      setState("text", await props.read())
    } catch (error) {
      console.error("[terminal] Failed to read output", error)
      showToast({ variant: "error", title: language.t("terminal.output.failed") })
    } finally {
      setState("reading", false)
    }
  }
  return (
    <DialogV2 size="large">
      <DialogHeader>
        <DialogTitle>{language.t("terminal.output.title")}</DialogTitle>
      </DialogHeader>
      <DialogBody class="flex min-h-0 flex-col gap-3">
        <p class="text-sm text-v2-text-text-muted">{language.t("terminal.output.description")}</p>
        <textarea
          autofocus
          readOnly
          wrap="off"
          dir="ltr"
          aria-label={language.t("terminal.output.title")}
          value={state.text}
          class="min-h-[40dvh] w-full resize-y rounded-md border border-v2-border-border-base bg-v2-background-bg-base p-3 font-mono text-sm text-v2-text-text-base focus-visible:outline-2 focus-visible:outline-border-focus"
        />
      </DialogBody>
      <DialogFooter>
        <ButtonV2 aria-disabled={state.reading} aria-busy={state.reading} onClick={() => void refresh()}>
          {language.t("terminal.output.refresh")}
        </ButtonV2>
      </DialogFooter>
    </DialogV2>
  )
}
