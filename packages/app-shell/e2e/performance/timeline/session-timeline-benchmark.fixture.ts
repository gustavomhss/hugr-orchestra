import { base64Encode } from "@orchestra/core/util/encode"
import type { SessionEvent } from "@orchestra/schema/session-event"
import type { SessionMessage } from "@orchestra/schema/session-message"
import type { Page } from "@playwright/test"
import { mockOrchestraServer } from "../../utils/mock-server"
import { expectAppVisible, expectSessionTitle } from "../../utils/waits"
import { expect } from "../benchmark"
import { registerPageResource } from "../page-resources"
import { createPersistentEventStream } from "./persistent-event-stream"

const directory = "C:/Orchestra/TimelineStateRegression"
const projectID = "proj_timeline_state_regression"
const sessionID = "ses_timeline_state_regression"
const userMessageID = "msg_user_regression"
const assistantMessageID = "msg_assistant_regression"
const editPartID = "prt_0001_edit"
// The HTTP snapshot and native V2 stream carry this same canonical text identity.
export const textPartID = "prt_0002_streaming"
const title = "Timeline collapse state regression"
const model = { providerID: "opencode", id: "claude-opus-4-6", variant: "max" }

export type TimelineBenchmarkEvent =
  | typeof SessionEvent.Text.Started.Encoded
  | typeof SessionEvent.Text.Delta.Encoded
  | typeof SessionEvent.Tool.Input.Started.Encoded
  | typeof SessionEvent.Tool.Called.Encoded
  | typeof SessionEvent.Tool.Success.Encoded

const userMessage = {
  id: userMessageID,
  type: "user",
  time: { created: 1700000000000 },
  text: "Please edit the file.",
  files: [],
  agents: [],
} satisfies typeof SessionMessage.User.Encoded

const editMetadata = {
  filediff: {
    file: "src/regression.ts",
    additions: 1,
    deletions: 1,
    before: "export const value = 'before'\n",
    after: "export const value = 'after'\n",
  },
  diff: "diff --git a/src/regression.ts b/src/regression.ts\n-export const value = 'before'\n+export const value = 'after'\n",
}

const assistantMessage = {
  id: assistantMessageID,
  type: "assistant",
  time: { created: 1700000001000 },
  agent: "maestro",
  model,
  cost: 0.01,
  tokens: { input: 100, output: 200, reasoning: 0, cache: { read: 0, write: 0 } },
  content: [
    {
      id: editPartID,
      type: "tool",
      name: "edit",
      time: { created: 1700000001000, completed: 1700000002000 },
      state: {
        status: "completed",
        input: { filePath: "src/regression.ts" },
        content: [{ type: "text", text: "Edited src/regression.ts" }],
        metadata: editMetadata,
        structured: editMetadata,
      },
    },
  ],
} satisfies typeof SessionMessage.Assistant.Encoded

export async function setupTimelineBenchmark(
  page: Page,
  options: {
    historyTurns: number
    eventBatch: number
    vcsDiff?: unknown[]
    turnDiffs?: { file: string; patch: string; additions: number; deletions: number }[]
  },
) {
  const history = Array.from({ length: options.historyTurns }, (_, index) => performanceTurn(index)).flat()
  const streamed = { started: false, text: "" }
  const tools = new Map<string, typeof SessionMessage.AssistantTool.Encoded>()
  const transport = await createPersistentEventStream<TimelineBenchmarkEvent>({
    eventBatch: options.eventBatch,
    batchIntervalMs: 16,
    onDeliver: (events) => events.forEach((event) => {
      if (event.data.sessionID !== sessionID || event.data.assistantMessageID !== assistantMessageID)
        throw new Error("Timeline benchmark event targets an unknown assistant")
      if (event.type === "session.next.text.started") {
        streamed.started = true
        return
      }
      if (event.type === "session.next.text.delta") {
        streamed.started = true
        streamed.text += event.data.delta
        return
      }
      if (event.type === "session.next.tool.input.started") {
        if (tools.has(event.data.callID)) return
        tools.set(event.data.callID, {
          type: "tool",
          id: event.data.callID,
          name: event.data.name,
          time: { created: event.data.timestamp },
          state: { status: "pending", input: "" },
        })
        return
      }
      const tool = tools.get(event.data.callID)
      if (!tool) throw new Error("Timeline benchmark tool event has no preceding input.started")
      if (event.type === "session.next.tool.called") {
        tools.set(tool.id, {
          ...tool,
          name: event.data.tool,
          provider: event.data.provider,
          time: { ...tool.time, ran: event.data.timestamp },
          state: { status: "running", input: event.data.input, structured: {}, content: [] },
        })
        return
      }
      if (tool.state.status !== "running")
        throw new Error("Timeline benchmark tool.success requires a running tool")
      tools.set(tool.id, {
        ...tool,
        provider: {
          ...tool.provider,
          executed: event.data.provider.executed,
          resultMetadata: event.data.provider.metadata,
        },
        time: { ...tool.time, completed: event.data.timestamp },
        state: {
          status: "completed",
          input: tool.state.input,
          structured: event.data.structured,
          content: event.data.content,
          metadata: event.data.metadata,
          outputPaths: event.data.outputPaths,
          result: event.data.result,
        },
      })
    }),
  })
  registerPageResource(page, async () => {
    await transport.close()
    transport.assertSingleConnection()
  })
  await mockOrchestraServer(page, {
    directory,
    project: project(),
    provider: provider(),
    sessions: [session()],
    vcsDiff: options.vcsDiff,
    // The exact message route below serves native V2 snapshots without the legacy fixture conversion.
    pageMessages: () => ({ items: [] }),
    diffs: (_, messageID) =>
      messageID === userMessageID
        ? (options.turnDiffs ?? []).map((diff) => ({ ...diff, path: diff.file, status: "modified" }))
        : [],
  })
  const server = `http://${process.env.PLAYWRIGHT_SERVER_HOST ?? "127.0.0.1"}:${process.env.PLAYWRIGHT_SERVER_PORT ?? "4096"}`
  await page.route(
    (url) => url.origin === server && ["/api/event", "/global/event", "/event"].includes(url.pathname),
    (route) => {
      const url = new URL(route.request().url())
      return route.continue({ url: `${transport.origin}${url.pathname}${url.search}` })
    },
  )
  await page.route(
    (url) => url.origin === server && url.pathname === `/api/session/${sessionID}/message`,
    (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        data: [
          ...history,
          userMessage,
          {
            ...assistantMessage,
            content: [
              ...assistantMessage.content,
              ...(streamed.started ? [{ type: "text", id: textPartID, text: streamed.text }] : []),
              ...tools.values(),
            ],
          },
        ].toReversed(),
        cursor: {},
      }),
    }),
  )
  await page.addInitScript(() => {
    localStorage.setItem(
      "settings.v3",
      JSON.stringify({
        general: {
          editToolPartsExpanded: true,
          shellToolPartsExpanded: true,
          showReasoningSummaries: true,
        },
      }),
    )
  })
  await page.setViewportSize({ width: 1366, height: 768 })
  const scroller = page.locator(".scroll-view__viewport", { has: page.locator("[data-timeline-row]") })
  const text = scroller.locator(`[data-timeline-part-id="${textPartID}"]`)
  await page.goto(`/server/${base64Encode(server)}/session/${sessionID}`)
  await expectSessionTitle(page, title)
  await expectAppVisible(scroller)
  // The streamed assistant must already be hydrated; transport receipt alone cannot establish that.
  await expect(scroller.locator(`[data-timeline-part-id="${editPartID}"]`)).toBeVisible()
  await expect.poll(() => transport.snapshot().active).toBe(1)
  return {
    scroller,
    text,
    transport,
    async scrollToBottom() {
      await scroller.evaluate((element) => {
        element.scrollTop = element.scrollHeight
      })
    },
    async waitForStableGeometry() {
      await expect
        .poll(() => scroller.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop))
        .toBeLessThanOrEqual(1)
      await page.waitForFunction((partID) => {
        const root = [...document.querySelectorAll<HTMLElement>(".scroll-view__viewport")].find((element) =>
          element.querySelector(`[data-timeline-part-id="${partID}"]`),
        )
        if (!root) return false
        return new Promise<boolean>((resolve) => {
          const height = root.scrollHeight
          requestAnimationFrame(() =>
            requestAnimationFrame(() =>
              resolve(root.scrollHeight === height && root.scrollHeight - root.clientHeight - root.scrollTop <= 1),
            ),
          )
        })
      }, textPartID)
    },
  }
}

// The native V2 stream opens a canonical text part after the hydrated edit tool.
export function buildInitialStreamEvent(deltaCount: number): TimelineBenchmarkEvent[] {
  const data = { sessionID, assistantMessageID, textID: textPartID, timestamp: 1700000002000 }
  return [
    {
      id: "evt_timeline_text_started",
      location: { directory },
      type: "session.next.text.started",
      data,
    },
    {
      id: "evt_timeline_text_delta_0",
      location: { directory },
      type: "session.next.text.delta",
      data: {
        ...data,
        delta: `Streaming${streamChunk(0, deltaCount + 1)}\n\n\`\`\`ts\nconst initial = true\n\`\`\``,
      },
    },
  ]
}

export function buildStreamDeltaEvents(deltaCount: number): TimelineBenchmarkEvent[] {
  return Array.from({ length: deltaCount }, (_, index) => ({
    id: `evt_timeline_text_delta_${index + 1}`,
    location: { directory },
    type: "session.next.text.delta",
    data: {
      sessionID,
      assistantMessageID,
      textID: textPartID,
      timestamp: 1700000002001 + index,
      delta: streamChunk(index + 1, deltaCount + 1),
    },
  }))
}

function performanceTurn(index: number) {
  const suffix = String(index).padStart(4, "0")
  const userID = `msg_0000_${suffix}_a_user`
  const assistantID = `msg_0000_${suffix}_b_assistant`
  const before = historicalSource(index, false)
  const after = historicalSource(index, true)
  // Preserve both native result channels, including the full diff payload the legacy fixture served in each.
  const edit = {
    filediff: { file: `src/history-${index}.ts`, additions: 48, deletions: 48, before, after },
  }
  const write = {
    filediff: { file: `src/generated-${index}.tsx`, additions: 32, deletions: 0, before: "", after },
  }
  const patch = {
    files: [
      {
        filePath: "src/components/SessionCard.tsx",
        relativePath: "src/components/SessionCard.tsx",
        type: "update",
        additions: 8,
        deletions: 3,
        patch: realisticPatch(index),
        before,
        after,
      },
    ],
  }
  const content: (typeof SessionMessage.AssistantContent.Encoded)[] = [
    ...(index % 5 === 0
      ? [
          {
            id: `prt_0000_${suffix}_reasoning`,
            type: "reasoning",
            text: `Reviewing the existing implementation. ${"constraint analysis ".repeat(20)}`,
            time: { created: 1690000001000 + index * 2_000, completed: 1690000001200 + index * 2_000 },
          } satisfies typeof SessionMessage.AssistantReasoning.Encoded,
        ]
      : []),
    {
      id: `prt_0000_${suffix}_assistant`,
      type: "text",
      text: historicalMarkdown(index),
    },
    ...(index % 8 === 0
      ? [
          {
            id: `prt_0000_${suffix}_edit`,
            type: "tool",
            name: "edit",
            state: {
              status: "completed",
              input: { filePath: `src/history-${index}.ts` },
              content: [{ type: "text", text: `Edited src/history-${index}.ts` }],
              structured: edit,
              metadata: edit,
            },
            time: { created: 1690000001200 + index * 2_000, completed: 1690000001400 + index * 2_000 },
          } satisfies typeof SessionMessage.AssistantTool.Encoded,
        ]
      : []),
    ...(index % 12 === 0
      ? [
          {
            id: `prt_0000_${suffix}_write`,
            type: "tool",
            name: "write",
            state: {
              status: "completed",
              input: { filePath: `src/generated-${index}.tsx`, content: after },
              content: [{ type: "text", text: `Wrote src/generated-${index}.tsx` }],
              structured: write,
              metadata: write,
            },
            time: { created: 1690000001400 + index * 2_000, completed: 1690000001500 + index * 2_000 },
          } satisfies typeof SessionMessage.AssistantTool.Encoded,
        ]
      : []),
    ...(index % 16 === 0
      ? [
          {
            id: `prt_0000_${suffix}_patch`,
            type: "tool",
            name: "apply_patch",
            state: {
              status: "completed",
              input: { patchText: realisticPatch(index) },
              content: [{ type: "text", text: "Success. Updated src/components/SessionCard.tsx" }],
              structured: patch,
              metadata: patch,
            },
            time: { created: 1690000001500 + index * 2_000, completed: 1690000001700 + index * 2_000 },
          } satisfies typeof SessionMessage.AssistantTool.Encoded,
        ]
      : []),
  ]
  return [
    {
      id: userID,
      type: "user",
      time: { created: 1690000000000 + index * 2_000 },
      text: `Historical prompt ${index}`,
      files: [],
      agents: [],
    },
    {
      id: assistantID,
      type: "assistant",
      time: { created: 1690000001000 + index * 2_000, completed: 1690000001500 + index * 2_000 },
      agent: "maestro",
      model,
      cost: 0.01,
      tokens: { input: 100, output: 200, reasoning: 0, cache: { read: 0, write: 0 } },
      finish: "stop",
      content,
    },
  ] satisfies (typeof SessionMessage.Message.Encoded)[]
}

function historicalMarkdown(index: number) {
  const code = `import { For, Show, createSignal } from "solid-js"

type SessionRow = { id: string; title: string; active: boolean }

export function SessionList(props: { rows: SessionRow[] }) {
  const [selected, setSelected] = createSignal<string>()
  return (
    <section aria-label="Sessions">
      <For each={props.rows}>{(row) => (
        <button classList={{ active: row.active }} onClick={() => setSelected(row.id)}>
          <Show when={selected() === row.id} fallback={row.title}>{row.title.toUpperCase()}</Show>
        </button>
      )}</For>
    </section>
  )
}`
  return `## Session renderer review ${index}

The active session keeps **semantic row identity** while reconciling measured content. See [Solid documentation](https://docs.solidjs.com/) and the inline \`measureElement(node)\` call.

| Concern | Current behavior | Verification |
| --- | --- | --- |
| streaming | appends Markdown blocks | painted frames |
| geometry | anchors visible rows | DOM coordinates |
| tools | preserves expanded state | keyed remount probe |

> Long sessions combine Markdown, syntax highlighting, tool output, and asynchronously rendered diffs.

${index % 4 === 0 ? `\`\`\`tsx\n${code}\n\`\`\`\n\n\`\`\`bash\nbun typecheck\nbun test --preload ./happydom.ts ./src/pages/session\ngit diff --check\n\`\`\`` : "- preserve the viewport anchor\n- avoid replacing stable Markdown nodes\n- process provider deltas without blocking input"}`
}

function historicalSource(index: number, updated: boolean) {
  const method = updated ? "toLocaleUpperCase(props.locale)" : "toUpperCase()"
  const limit = updated ? 24 : 20
  return `import { createMemo, For } from "solid-js"

type Message = {
  id: string
  role: "user" | "assistant"
  text: string
  tokens: { input: number; output: number }
}

export function MessageSummary(props: { messages: Message[]; locale: string }) {
  const visible = createMemo(() => props.messages.filter((message) => message.text.trim()).slice(-${limit}))
  const total = createMemo(() => visible().reduce((sum, message) => sum + message.tokens.output, 0))
  return (
    <article data-session-index="${index}">
      <header>{total().toLocaleString(props.locale)} output tokens</header>
      <For each={visible()}>{(message) => <p data-role={message.role}>{message.text.${method}}</p>}</For>
    </article>
  )
}
`
}

function realisticPatch(index: number) {
  return `*** Begin Patch
*** Update File: src/components/SessionCard.tsx
@@
-const title = props.session.title.toUpperCase()
-const messages = props.messages.slice(-20)
+const title = props.session.title.toLocaleUpperCase(props.locale)
+const messages = props.messages.filter((message) => message.text.trim()).slice(-24)
+const outputTokens = messages.reduce((sum, message) => sum + message.tokens.output, 0)
@@
-  <h2>{title}</h2>
+  <h2 data-session-index="${index}">{title}</h2>
+  <span>{outputTokens.toLocaleString(props.locale)} output tokens</span>
*** End Patch`
}

export function streamChunk(index: number, count: number) {
  if (index === 0) return `\n\n## Implementation plan\n\nStreaming **bold analysis`
  if (index === count - 1)
    return `\n\`\`\`\n\n## Verification\n\n- **Typecheck:** passed\n- **Timeline geometry:** stable\n- **Streaming output:** benchmark-complete <!-- stream-${index} -->`

  const section = Math.floor(index / 18) + 1
  const fragments = [
    ` continues across three`,
    ` or four word`,
    ` provider deltas and`,
    ` closes in this fragment**. <!-- stream-${index} -->\n\n`,
    `| Concern | State`,
    ` | Verification |\n|`,
    ` --- | ---`,
    ` | --- |\n|`,
    ` markdown | incremental |`,
    ` painted frames | <!-- stream-${index} -->\n\n`,
    `\`\`\`tsx\nconst row: SessionRow`,
    ` = rows[index] ??`,
    ` fallback\nconst title =`,
    ` row.title.toLocaleUpperCase(locale)\n`,
    `const selected = createMemo(()`,
    ` => row.id ===`,
    ` activeID()) // stream-${index}\n`,
    `// stream-${index}\n\`\`\`\n\n### Iteration ${section}\n\nStreaming **bold analysis`,
  ]
  return fragments[(index - 1) % fragments.length]!
}

function project() {
  return {
    id: projectID,
    worktree: directory,
    vcs: "git",
    name: "timeline-state-regression",
    time: { created: 1700000000000, updated: 1700000000000 },
    sandboxes: [],
  }
}

function session() {
  return {
    id: sessionID,
    slug: "timeline-state-regression",
    projectID,
    directory,
    title,
    agent: "maestro",
    model,
    version: "dev",
    time: { created: 1700000000000, updated: 1700000000000 },
  }
}

function provider() {
  return {
    all: [
      {
        id: "opencode",
        name: "Orchestra",
        models: { "claude-opus-4-6": { id: "claude-opus-4-6", name: "Claude Opus 4.6", limit: { context: 200_000 } } },
      },
    ],
    connected: ["opencode"],
    default: { providerID: "opencode", modelID: "claude-opus-4-6" },
  }
}
