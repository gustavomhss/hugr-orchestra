import { base64Encode } from "@orchestra/core/util/encode"
import { expect, type Page } from "@playwright/test"
import { mockOrchestraServer } from "../utils/mock-server"
import { installSseTransport } from "../utils/sse-transport"
import { directory, historyMessages, project, session, sessionID } from "../performance/timeline-stability/fixture"

export const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
export const longModel = "Claude Opus — extended reasoning model for complex engineering and design"
export const todos = [
  { id: "todo-done", content: "Review the existing interaction", status: "completed", priority: "high" },
  { id: "todo-active", content: "Keep keyboard focus visible", status: "in_progress", priority: "high" },
  { id: "todo-next", content: "Verify the final layout", status: "pending", priority: "medium" },
]

export async function setupInteraction(
  page: Page,
  options: { locale?: string; history?: boolean; busy?: boolean; fileTree?: boolean } = {},
) {
  const events = await installSseTransport(page, { server })
  await mockOrchestraServer(page, {
    directory,
    project: project(),
    provider: {
      all: [
        {
          id: "opencode",
          name: "Orchestra",
          models: {
            "claude-opus-4-6": {
              id: "claude-opus-4-6",
              name: longModel,
              limit: { context: 200_000 },
              variants: { low: {}, high: {}, max: {} },
            },
          },
        },
      ],
      connected: ["opencode"],
      default: { providerID: "opencode", modelID: "claude-opus-4-6" },
    },
    sessions: [session()],
    sessionStatus: { [sessionID]: { type: options.busy ? "busy" : "idle" } },
    pageMessages: () => ({ items: options.history ? historyMessages(32) : [] }),
    todos: () => (options.busy ? todos : []),
    findFiles: ({ query }) => ["notes/alpha.md", "notes/beta.md"].filter((path) => path.includes(query)),
  })
  await page.addInitScript(
    ({ locale, fileTree }) => {
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale }))
      localStorage.setItem(
        "settings.v3",
        JSON.stringify({
          general: { shouldDisplayTabsToast: false, showSessionProgressBar: true, showFileTree: fileTree },
        }),
      )
    },
    { locale: options.locale ?? "en", fileTree: options.fileTree ?? false },
  )
  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  const composer = page.locator('[data-component="prompt-input-v2"]')
  await expect(composer.locator('[data-component="prompt-input"]')).toBeEditable()
  return { composer, input: composer.getByRole("textbox"), directory, sessionID, events }
}
