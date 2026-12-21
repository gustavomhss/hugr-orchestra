import { expect, test } from "bun:test"
import { createComponent } from "solid-js"
import { render } from "solid-js/web"
import { solidDom } from "./real-ui-solid"

const { ToolRegistry }: typeof import("@orchestra/session-ui/message-part") = await import(solidDom("@orchestra/session-ui/message-part", import.meta.dir))
const { DataProvider }: typeof import("@orchestra/session-ui/context") = await import(solidDom("@orchestra/session-ui/context", import.meta.dir))

test("measure the production read renderer closed and open without a wall-clock pass budget", () => {
  const Read = ToolRegistry.render("read")!
  expect(Read).toBeDefined()
  const source = "export const value = 42\n"
  const read = {
    source: { canonical: "/workspace/source.ts", resource: "source.ts", kind: "file" },
    revision: { kind: "sha256", digest: "a".repeat(64) }, representation: "utf8", requested: { offset: 1 },
    acquired: { unit: "bytes", ranges: [{ start: 0, end: source.length }], complete: true },
    delivered: { unit: "bytes", ranges: [{ start: 0, end: source.length }], complete: true, verified: true },
    fragment: { unit: "utf16", start: 0, end: source.length }, more: false,
  }
  for (const open of [false, true]) {
    const times: number[] = []
    for (let sample = 0; sample < 21; sample++) {
      const host = document.body.appendChild(document.createElement("div"))
      const started = performance.now()
      const dispose = render(() => createComponent(DataProvider, {
        directory: "/workspace", data: { session: [], session_status: {}, message: {}, part: {} },
        get children() {
          return createComponent(Read, {
            tool: "read", input: { path: "source.ts" }, metadata: { read }, output: source,
            status: "completed", defaultOpen: open, deferContent: false,
          })
        },
      }), host)
      const elapsed = performance.now() - started
      expect(host.querySelector('[data-component="tool-trigger"]')).not.toBeNull()
      if (sample > 0) times.push(elapsed)
      dispose()
      host.remove()
    }
    times.sort((left, right) => left - right)
    console.log("READ_INSPECTION_BENCH " + JSON.stringify({
      host: "CI Happy DOM", renderer: "production registered read", open, samples: times.length,
      medianMs: (times[9]! + times[10]!) / 2, p95Ms: times[18],
    }))
  }
})
