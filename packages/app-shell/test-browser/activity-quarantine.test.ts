import { expect, test } from "bun:test"
import type { ServerConnection } from "@/context/server"
import { mount, mountRestore, receipt, snapshot, until } from "./activity-quarantine-fixture"

const text = (element: Element) => element.textContent?.trim() ?? ""

test("Quarantine refresh and filter only read inventory; explicit empty uses URL only, shows receipt and reloads", async () => {
  const app = await mount({ empty: async () => receipt() })
  try {
    await until("initial quarantine inventory read", () => app.reads.length === 1)
    expect(app.reads[0]?.serverURL).toBe("http://127.0.0.1:4777")
    app.reads[0]!.respond(snapshot())
    await until("both registered entries appear", () => text(app.panel()).includes("/original/b"))
    expect(text(app.panel())).toContain("Owner A")
    expect(text(app.panel())).toContain("Owner B")

    app.button("Refresh").click()
    await until("manual inventory refresh", () => app.reads.length === 2)
    expect(app.reads[1]?.serverURL).toBe("http://127.0.0.1:4777")
    app.reads[1]!.respond(snapshot())
    await until("refreshed inventory is displayed", () => text(app.panel()).includes("Registered entries: 2"))

    app.filter("Owner A")
    await until("filter hides the second entry", () => !text(app.panel()).includes("/original/b"))
    expect(app.reads).toHaveLength(2)
    expect(app.button("Empty quarantine…").disabled).toBe(false)

    app.button("Empty quarantine…").click()
    await until("one explicit native bridge call", () => app.empties.length === 1)
    expect(app.empties).toEqual(["http://127.0.0.1:4777"])
    await until("post-action inventory reload starts", () => app.reads.length === 3)
    app.reads[2]!.respond({ rows: [], canEmpty: false, partial: false })
    await until("verified receipt and refreshed empty state appear", () =>
      text(app.panel()).includes("Emptying verified for 2 entries") && text(app.panel()).includes("No registered quarantine entries."),
    )
    const details = app.panel().querySelector<HTMLDetailsElement>("details")
    if (details) details.open = true
    expect(text(app.panel())).toContain("11111111-1111-1111-1111-111111111111")
    expect(text(app.panel())).toContain("entry-a")
    expect(text(app.panel())).toContain("Generation 1")
    expect(text(app.panel())).not.toContain("/original/b")
    expect(app.button("Empty quarantine…").disabled).toBe(true)
  } finally {
    app.dispose()
  }
})

test("an unavailable server shows an explicit state and performs no inventory read", async () => {
  const connection: ServerConnection.Any = { type: "http", http: { url: "http://remote.test" } }
  const app = await mount({ connection })
  try {
    await until("unavailable server state appears", () => text(app.panel()).includes("owned local server is unavailable"))
    expect(app.reads).toEqual([])
    expect(app.button("Refresh").disabled).toBe(true)
    expect(app.button("Empty quarantine…").disabled).toBe(true)
  } finally {
    app.dispose()
  }
})

test("Linux restore is explicit, read-only until requested, and visible only after matching custody reread", async () => {
  let resolveRead!: (state: { rows: any[]; partial: boolean }) => void
  const state = { rows: [{ approvalID: "approval-a", targetID: "target-a", generation: "1", source: "/source/a", destination: "/custody/a", outcome: "Out" as const }], partial: false }
  const app = await mountRestore({
    rows: () => new Promise((resolve) => { resolveRead = resolve }),
    restore: async () => ({ ...state.rows[0]!, previewID: "restore-preview", outcome: "Restored" }),
  })
  try {
    await until("initial Linux custody read", () => app.reads.length === 1)
    resolveRead(state)
    await until("out entry displayed with restore action", () => text(app.panel()).includes("/custody/a"))
    expect(text(app.panel())).toContain("/source/a")
    expect(app.button("Restore").disabled).toBe(false)
    expect(app.restores).toEqual([])
    app.filter("source/a")
    expect(app.reads).toHaveLength(1)
    app.button("Restore").click()
    await until("explicit one-row native restore request", () => app.restores.length === 1)
    expect(app.restores[0]).toEqual({
      serverURL: "http://127.0.0.1:4777",
      request: { approvalID: "approval-a", targetID: "target-a", generation: "1" },
    })
    await until("authoritative reread starts after restore", () => app.reads.length === 2)
    resolveRead({ rows: [{ ...state.rows[0]!, outcome: "Restored" }], partial: false })
    await until("only reread state marks entry restored", () => text(app.panel()).includes("Restored"))
    expect(app.panel().querySelectorAll("button")).toHaveLength(1)
  } finally {
    app.dispose()
  }
})

test("Linux Unknown receipt does not retry and scope change ignores a late restore result", async () => {
  let resolveRead!: (state: { rows: any[]; partial: boolean }) => void
  let resolveRestore!: (receipt: any) => void
  const row = { approvalID: "approval-a", targetID: "target-a", generation: "1", source: "/source/a", destination: "/custody/a", outcome: "Out" as const }
  const app = await mountRestore({
    rows: () => new Promise((resolve) => { resolveRead = resolve }),
    restore: () => new Promise((resolve) => { resolveRestore = resolve }),
  })
  try {
    await until("initial read begins", () => app.reads.length === 1)
    resolveRead({ rows: [row], partial: false })
    await until("out entry appears", () => text(app.panel()).includes("/custody/a"))
    app.button("Restore").click()
    await until("restore call begins", () => app.restores.length === 1)
    app.select({ type: "http", http: { url: "http://remote.test" } } as ServerConnection.Any)
    resolveRestore({ ...row, previewID: "unknown-preview", outcome: "Unknown" })
    await until("scope change clears prior custody rows", () => !text(app.panel()).includes("/custody/a"))
    expect(app.reads).toHaveLength(1)
    expect(app.restores).toHaveLength(1)
  } finally {
    app.dispose()
  }
})
