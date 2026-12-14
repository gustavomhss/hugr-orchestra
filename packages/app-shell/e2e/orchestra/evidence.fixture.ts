import { readFile } from "node:fs/promises"
import { expect, test, type Page } from "@playwright/test"
import type { ModelInfo } from "@/v2-wire"
import type { WireSessionMessageInfo } from "@/v2-types"

import {
  assistantMessage,
  directory,
  project,
  session,
  sessionID,
  title,
  toolPart,
  userMessage,
} from "../performance/timeline-stability/fixture"
import { mockOrchestraServer } from "../utils/mock-server"
import { installSseTransport } from "../utils/sse-transport"
import { expectSessionTitle } from "../utils/waits"

export const evidenceFixture = (name: string) =>
  readFile(new URL(`../../src/pages/session/orchestra-evidence-fixtures/${name}.txt`, import.meta.url), "utf8")
export const editor = (page: Page) => page.getByRole("textbox").and(page.locator('[data-component="prompt-input"]'))
export const runCard = (page: Page, command = "bun test") =>
  page.getByRole("region", { name: `Test evidence for ${command}`, exact: true })

export async function evidencePage(
  page: Page,
  input: {
    command?: string
    output?: string
    workdir?: string
    directory?: string
    metadata?: Record<string, unknown>
    raw?: WireSessionMessageInfo[]
    secondServer?: string
    scheme?: "light" | "dark"
    locale?: "en" | "ar"
    title?: string
  } = {},
) {
  const writes: { url: string; body: Record<string, unknown> }[] = []
  page.on("request", (request) => {
    if (request.method() !== "POST" || !/\/session\//.test(new URL(request.url()).pathname)) return
    writes.push({ url: request.url(), body: request.postDataJSON() })
  })
  const output = input.output ?? (await evidenceFixture("bun-pass"))
  const root = input.directory ?? directory
  const server = `http://127.0.0.1:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
  const transport = await installSseTransport<unknown>(page, { server })
  const records = [
    session({ directory: root, title: input.title ?? title, summary: { files: 2, additions: 10, deletions: 3 } }),
    session({ directory: root, id: "ses_other", title: "Other session" }),
  ]
  const toolInput = {
    command: input.command ?? "bun test",
    ...(input.workdir === undefined ? {} : { workdir: input.workdir }),
  }
  const metadata = { exit: 0, truncated: false, ...input.metadata }
  await mockOrchestraServer(page, {
    directory: root,
    project: { ...project(), worktree: root },
    provider: {
      all: [
        {
          id: "opencode",
          name: "Orchestra",
          models: { "test-model": { id: "test-model", name: "Test model", limit: { context: 200_000 } } },
        },
      ],
      connected: ["opencode"],
      default: { orchestra: "test-model" },
    },
    sessions: records,
    vcsDiff: [{ file: "src/approval.ts", additions: 10, deletions: 3, before: "old\n", after: "new\n" }],
    sessionStatus: { [sessionID]: { type: "idle" } },
    pageMessages: () => ({
      items: [
        userMessage(),
        assistantMessage([toolPart("prt_evidence", "bash", "completed", toolInput, { output, metadata })]),
      ],
    }),
  })
  const model: ModelInfo = {
    id: "test-model",
    modelID: "test-model",
    providerID: "opencode",
    name: "Test model",
    capabilities: { input: ["text", "image"], output: ["text"], tools: true },
    variants: [],
    time: { released: 1 },
    cost: [],
    status: "active",
    enabled: true,
    limit: { context: 200_000, output: 8192 },
  }
  const raw: WireSessionMessageInfo[] = input.raw ?? [
    { id: "msg_1000_timeline_user", type: "user", text: "Check these test results.", time: { created: 1700000000000 } },
    {
      id: "msg_1001_timeline_assistant",
      type: "assistant",
      agent: "build",
      model: { id: model.id, providerID: model.providerID },
      time: { created: 1700000001000, completed: 1700000003000 },
      content: [
        {
          id: "prt_evidence",
          type: "tool",
          name: "shell",
          time: { created: 1700000001000, ran: 1700000001000, completed: 1700000002000 },
          state: { status: "completed", input: toolInput, metadata, content: [{ type: "text", text: output }] },
        },
      ],
    },
  ]
  // The shared legacy fixture maps metadata into structured. Use the real V2 shape
  // here, including model discovery, so evidence and composer exercise actual bindings.
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname
    const location = { directory: root }
    if (path === "/api/provider")
      return route.fulfill({ json: { location, data: [{ id: "opencode", name: "Orchestra", settings: {} }] } })
    if (path === "/api/model") return route.fulfill({ json: { location, data: [model] } })
    if (path === "/api/model/default") return route.fulfill({ json: { location, data: model } })
    if (/^\/api\/session\/[^/]+\/message$/.test(path))
      return route.fulfill({ json: { data: raw.toReversed(), cursor: {} } })
    return route.fallback()
  })
  if (input.secondServer)
    await page.route(`${input.secondServer}/**`, (route) =>
      route.fallback({ url: route.request().url().replace(input.secondServer!, server) }),
    )
  await page.addInitScript(
    ({ server, directory, sessionID, secondServer, scheme, locale }) => {
      localStorage.setItem(
        "settings.v3",
        JSON.stringify({
          general: { shellToolPartsExpanded: true, shouldDisplayTabsToast: false },
        }),
      )
      localStorage.setItem("orchestra-color-scheme", scheme)
      localStorage.setItem("orchestra.global.dat:language", JSON.stringify({ locale }))
      localStorage.setItem("app-version.v1", JSON.stringify({ version: "1.18.27" }))
      localStorage.setItem(
        "orchestra.window.browser.dat:tabs",
        JSON.stringify([{ type: "session", server, sessionId: sessionID }]),
      )
      localStorage.setItem(
        "orchestra.global.dat:server",
        JSON.stringify({
          list: secondServer ? [secondServer] : [],
          projects: { local: [{ worktree: directory, expanded: true }] },
          lastProject: { local: directory },
        }),
      )
    },
    {
      server,
      directory: root,
      sessionID,
      secondServer: input.secondServer,
      scheme: input.scheme ?? "dark",
      locale: input.locale ?? "en",
    },
  )
  await page.setViewportSize({ width: 1400, height: 900 })
  await test.step("Navigate to the seeded session", () => page.goto(`/server/${Buffer.from(server).toString("base64url")}/session/${sessionID}`, {
    waitUntil: "domcontentloaded",
  }))
  await test.step("Observe the synthetic event connection", () => transport.waitForConnection())
  await test.step("Observe the expected session title", () => expectSessionTitle(page, input.title ?? title))
  await test.step("Observe the editable session composer", () => expect(editor(page)).toBeEditable())
  // Reruns the evidence call in place with new input and output, as the server reports a tool call and its result.
  const revise = async (value: { command: string; output: string; metadata: Record<string, unknown> }) => {
    const call = { sessionID, assistantMessageID: "msg_1001_timeline_assistant", callID: "prt_evidence", executed: false }
    await transport.send({
      id: `evt_called_${crypto.randomUUID()}`,
      type: "session.tool.called",
      created: 1700000006000,
      location: { directory: root },
      data: { ...call, input: { command: value.command } },
    })
    await transport.send({
      id: `evt_success_${crypto.randomUUID()}`,
      type: "session.tool.success",
      created: 1700000007000,
      location: { directory: root },
      data: { ...call, metadata: value.metadata, content: [{ type: "text", text: value.output }] },
    })
  }
  return { transport, send: (event: unknown) => transport.send(event), revise, writes, sessionID, records, model: { id: model.id, providerID: model.providerID } }
}

export async function attachImage(page: Page) {
  await page.locator('input[type="file"]').setInputFiles({
    name: "evidence.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    ),
  })
  await expect(page.getByAltText("evidence.png", { exact: true })).toBeVisible()
  return page.getByAltText("evidence.png", { exact: true }).getAttribute("src")
}
