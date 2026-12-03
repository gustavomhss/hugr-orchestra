import { expect, test } from "bun:test"
import { createComponent } from "solid-js"
import { render } from "solid-js/web"
import { createStore } from "solid-js/store"
import { solidDom } from "./real-ui-solid"
import type { Transcript } from "@orchestra/session-ui/transcript-model"

const { ToolRegistry, ContextToolGroup }: typeof import("@orchestra/session-ui/message-part") = await import(solidDom("@orchestra/session-ui/message-part", import.meta.dir))
const { DataProvider }: typeof import("@orchestra/session-ui/context") = await import(solidDom("@orchestra/session-ui/context", import.meta.dir))
const { ReadInspectionCard }: typeof import("@orchestra/session-ui/read-inspection-card") =
  await import(solidDom("@orchestra/session-ui/read-inspection-card", import.meta.dir))

const ref = "readref_" + "a".repeat(32)
const replay = "readref_" + "b".repeat(32)
const receipt = {
  source: { canonical: "/workspace/source.ts", resource: "source.ts", kind: "file" },
  revision: { kind: "sha256", digest: "b".repeat(64) },
  representation: "source-span", requested: { offset: 1, select: { symbol: "Target" } },
  scope: { unit: "utf16", start: 100, end: 500 },
  acquired: { unit: "bytes", ranges: [{ start: 0, end: 800 }], complete: true },
  delivered: { unit: "bytes", ranges: [{ start: 100, end: 160 }, { start: 460, end: 500 }], complete: false, verified: true },
  fragment: { unit: "utf16", start: 0, end: 400 }, more: true, next: { ref }, replay: { ref: replay },
}

test("registered read renderer exposes receipt, exact output and accessible copy without executing read", () => {
  const Read = ToolRegistry.render("read")!
  expect(Read).toBeDefined()
  const host = document.body.appendChild(document.createElement("div"))
  const output = "<script>not markup</script>\n😀 unchanged"
  const dispose = render(() => createComponent(DataProvider, {
    directory: "/workspace", data: { session: [], session_status: {}, message: {}, part: {} },
    get children() {
      return createComponent(Read, {
        tool: "read", input: { path: "source.ts" }, status: "completed",
        metadata: { read: receipt }, output, defaultOpen: true,
      })
    },
  }), host)
  try {
    expect(host.textContent).toContain("source.ts")
    const panel = host.querySelector('[data-component="read-inspection"]')!
    expect(panel).not.toBeNull()
    expect(panel.textContent).toContain("[100, 160), [460, 500)")
    const delivered = Array.from(panel.querySelectorAll("dt")).find((item) => item.textContent === "Source ranges emitted in this result")
    expect(delivered?.nextElementSibling?.textContent).toBe("bytes · [100, 160), [460, 500)")
    expect(panel.textContent).toContain("This rendered page was only partly emitted.")
    expect(panel.textContent).toContain("The requested scope has more content.")
    expect(panel.textContent).toContain("They do not establish presence in a later model request.")
    const continuationCopy = panel.querySelector('button[aria-label="Copy continuation call"]')
    expect(continuationCopy?.previousElementSibling?.textContent).toBe('read({"ref":"' + ref + '"})')
    const replayCopy = panel.querySelector('button[aria-label="Copy replay call"]')
    expect(replayCopy?.previousElementSibling?.textContent).toBe('read({"ref":"' + replay + '"})')
    expect(panel.querySelector("pre code")?.textContent).toBe(output)
    expect(panel.querySelector("script")).toBeNull()
  } finally { dispose(); host.remove() }
})

test("grouped context reads mount inspection only on explicit expansion", () => {
  const part: Transcript.ToolPart = {
    id: "read-call", messageID: "msg", sessionID: "ses", callID: "read-call", type: "tool", tool: "read",
    state: { status: "completed", input: { path: "source.ts" }, metadata: { read: receipt },
      output: "literal body", title: "source.ts", time: { start: 1, end: 2 } },
  }
  const host = document.body.appendChild(document.createElement("div"))
  const dispose = render(() => createComponent(ContextToolGroup, { parts: [part], open: true }), host)
  try {
    expect(host.textContent).toContain("source.ts")
    const disclosure = host.querySelector<HTMLDetailsElement>('[data-component="read-inspection-disclosure"]')!
    expect(disclosure).not.toBeNull()
    expect(host.querySelector('[data-component="read-inspection"]')).toBeNull()
    disclosure.open = true
    disclosure.dispatchEvent(new Event("toggle"))
    expect(host.querySelector('[data-component="read-inspection"]')).not.toBeNull()
    expect(host.textContent).toContain("[100, 160), [460, 500)")
    disclosure.open = false
    disclosure.dispatchEvent(new Event("toggle"))
    expect(host.querySelector('[data-component="read-inspection"]')).toBeNull()
  } finally { dispose(); host.remove() }
})

test("reactive failure, expiry and conflict replace success without claiming delivery", () => {
  const [state, setState] = createStore({ status: "running", error: undefined as string | undefined })
  const host = document.body.appendChild(document.createElement("div"))
  const dispose = render(() => createComponent(ReadInspectionCard, {
    value: receipt, output: "previous emitted body", get status() { return state.status }, get error() { return state.error },
  }), host)
  try {
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(host.textContent).toContain("Waiting for the settled read result")
    expect(host.querySelector("pre")).toBeNull()
    expect(host.textContent).not.toContain("Source revision")
    setState({ status: "completed", error: undefined })
    expect(host.textContent).toContain("Source revision")
    expect(host.querySelector("pre")?.textContent).toBe("previous emitted body")
    setState({ status: "error", error: "Read reference expired. Restart with a path read." })
    expect(host.textContent).toContain("This reference expired.")
    expect(host.querySelector("pre")).toBeNull()
    expect(host.textContent).not.toContain("Source revision")
    setState("error", "Cannot compare read baseline: expired. Read the path or selection again to obtain a new baseline ID.")
    expect(host.textContent).toContain("This comparison baseline expired.")
    expect(host.querySelector("pre")).toBeNull()
    setState("error", "The source changed since this reference.")
    expect(host.textContent).toContain("The source changed.")
    setState("error", "Read denied by recipient permission.")
    expect(host.textContent).toContain("The read failed; no new delivery is confirmed.")
    expect(host.querySelector("pre")).toBeNull()
  } finally { dispose(); host.remove() }
})

test("transformed extraction shows acquired anchors separately from final visible rendering", () => {
  const host = document.body.appendChild(document.createElement("div"))
  const dispose = render(() => createComponent(ReadInspectionCard, {
    value: {
      ...receipt, representation: "pdf-text", delivered: { ...receipt.delivered, ranges: [] },
      rendering: { unit: "utf16", start: 100, end: 250, total: 300 },
      visibleRendering: [{ start: 100, end: 120 }, { start: 230, end: 250 }],
      anchors: [{ kind: "page", label: "2", start: 0, end: 300 }],
    }, status: "completed",
  }), host)
  try {
    const field = (label: string) => Array.from(host.querySelectorAll("dt"))
      .find((item) => item.textContent === label)?.nextElementSibling?.textContent
    expect(field("Acquired rendering span (UTF-16)")).toBe("[100, 250) of 300 UTF-16 units")
    expect(field("Rendering ranges emitted in this result")).toBe("utf16 · [100, 120), [230, 250)")
    expect(field("Acquired rendering anchors (UTF-16)")).toContain("[0, 300)")
    expect(field("Source ranges emitted in this result")).toBe("No literal source ranges attested")
  } finally { dispose(); host.remove() }
})

test("a closed read does not inspect or mount its receipt until opened", () => {
  const Read = ToolRegistry.render("read")!
  let inspections = 0
  const metadata = { get read() { inspections++; return receipt } }
  const [state, setState] = createStore({ open: false })
  const host = document.body.appendChild(document.createElement("div"))
  const dispose = render(() => createComponent(DataProvider, {
    directory: "/workspace", data: { session: [], session_status: {}, message: {}, part: {} },
    get children() {
      return createComponent(Read, {
        tool: "read", input: { path: "source.ts" }, status: "completed", metadata,
        get open() { return state.open }, onOpenChange: (open) => setState("open", open),
      })
    },
  }), host)
  try {
    expect(inspections).toBe(0)
    expect(host.querySelector('[data-slot="collapsible-arrow"]')).not.toBeNull()
    expect(host.querySelector('[data-component="read-inspection"]')).toBeNull()
    setState("open", true)
    expect(inspections).toBeGreaterThan(0)
    expect(host.querySelector('[data-component="read-inspection"]')).not.toBeNull()
  } finally { dispose(); host.remove() }
})

test("large acquired anchor lists retain useful evidence with an explicit omission count", () => {
  const host = document.body.appendChild(document.createElement("div"))
  const dispose = render(() => createComponent(ReadInspectionCard, {
    value: {
      ...receipt, representation: "sheet-cells",
      anchors: Array.from({ length: 10_000 }, (_, index) => ({
        kind: "cell", label: "B" + (index + 1), start: index, end: index + 1,
      })),
    }, status: "completed",
  }), host)
  try {
    expect(host.querySelectorAll("dd li").length).toBe(64)
    expect(host.textContent).toContain("B1")
    expect(host.textContent).toContain("B64")
    expect(host.textContent).toContain("Acquired anchors omitted from this card: 9936")
  } finally { dispose(); host.remove() }
})
