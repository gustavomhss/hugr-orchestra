import { expect, test } from "bun:test"
import type { ServerConnection } from "@/context/server"
import { mount, mountRestore, receipt, snapshot, until, type RestoreState, type RestoreReceipt } from "./activity-quarantine-fixture"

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

test("Linux keeps Restore available and confirms the complete Empty batch even when its filter hides every row", async () => {
  const app = await mount({
    platform: {
      os: "linux",
      readActivityRestore: async () => ({
        rows: [{ approvalID: "approval-a", targetID: "target-a", generation: "1", source: "/source/a", destination: "/custody/a", outcome: "Out" }],
        partial: false,
      }),
      restoreActivityQuarantine: async () => undefined,
    },
    empty: async () => receipt(),
  })
  try {
    await until("initial Linux quarantine inventory read", () => app.reads.length === 1)
    app.reads[0]!.respond(snapshot())
    await until("Linux Restore and Empty controls appear", () =>
      text(app.panel()).includes("/custody/a") && app.button("Empty quarantine…") !== undefined,
    )
    expect(app.button("Restore").disabled).toBe(false)

    app.filter("no matching entry")
    await until("filter hides the complete empty batch", () =>
      !text(app.panel()).includes("/original/a") && !text(app.panel()).includes("/original/b"),
    )
    expect(app.button("Empty quarantine…").disabled).toBe(false)
    app.button("Empty quarantine…").click()
    await until("native Empty confirmation bridge is called", () => app.empties.length === 1)
    await until("authoritative post-effect inventory read starts", () => app.reads.length === 2)
    app.reads[1]!.respond(snapshot({ rows: [], canEmpty: false }))
    await until("matching receipt is shown only after the signed read", () =>
      text(app.panel()).includes("Emptying verified for 2 entries"),
    )
    expect(text(app.panel())).toContain("No registered quarantine entries.")
  } finally {
    app.dispose()
  }
})

test("Linux does not infer an Empty result from a lost confirmation response", async () => {
  const app = await mount({ platform: { os: "linux" }, empty: async () => undefined })
  try {
    await until("initial Linux quarantine inventory read", () => app.reads.length === 1)
    app.reads[0]!.respond(snapshot())
    await until("Linux empty batch appears", () => text(app.panel()).includes("/original/b"))
    app.button("Empty quarantine…").click()
    await until("lost response triggers authoritative read", () => app.reads.length === 2)
    app.reads[1]!.respond(snapshot())
    await until("ambiguous result is shown conservatively", () =>
      text(app.panel()).includes("the quarantine is not confirmed empty"),
    )
    expect(text(app.panel())).toContain("/original/b")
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
  let resolveRead!: (state: RestoreState) => void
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
    expect(app.reads[1]).toEqual(app.restores[0])
    expect(text(app.panel())).not.toContain("Restore verified.")
    resolveRead({ rows: [{ ...state.rows[0]!, outcome: "Restored" }], partial: false })
    await until("only reread state marks entry restored", () => text(app.panel()).includes("Restored"))
    expect(app.panel().querySelectorAll("button")).toHaveLength(1)
  } finally {
    app.dispose()
  }
})

test("a successful receipt still requires a matching restored row", async () => {
  let resolveRead!: (state: RestoreState) => void
  const row = { approvalID: "approval-a", targetID: "target-a", generation: "1", source: "/source/a", destination: "/custody/a", outcome: "Out" as const }
  const app = await mountRestore({
    rows: () => new Promise((resolve) => { resolveRead = resolve }),
    restore: async () => ({ previewID: "restore-preview", approvalID: row.approvalID, targetID: row.targetID, generation: row.generation, outcome: "Restored" }),
  })
  try {
    await until("initial custody read", () => app.reads.length === 1)
    resolveRead({ rows: [row], partial: false })
    await until("Out entry appears", () => text(app.panel()).includes("/custody/a"))
    app.button("Restore").click()
    await until("custody reread", () => app.reads.length === 2)
    resolveRead({ rows: [row], partial: false })
    await until("inconclusive result is visible", () => text(app.panel()).includes("Restore outcome is unknown."))
    expect(app.button("Restore").disabled).toBe(true)
    expect(text(app.panel())).not.toContain("Restore verified.")
  } finally {
    app.dispose()
  }
})

test("Linux reconciles a lost confirmation response against the exact custody row", async () => {
  let resolveRead!: (state: RestoreState) => void
  const row = { approvalID: "approval-a", targetID: "target-a", generation: "1", source: "/source/a", destination: "/custody/a", outcome: "Out" as const }
  const app = await mountRestore({
    rows: () => new Promise((resolve) => { resolveRead = resolve }),
    restore: async () => "unconfirmed",
  })
  try {
    await until("initial read begins", () => app.reads.length === 1)
    resolveRead({ rows: [row], partial: true })
    await until("Out entry appears", () => text(app.panel()).includes("/custody/a"))
    app.button("Restore").click()
    await until("lost response triggers signed read", () => app.reads.length === 2)
    expect(app.reads[1]).toEqual(app.restores[0])
    expect(text(app.panel())).not.toContain("Restore verified.")
    resolveRead({ rows: [{ ...row, outcome: "Restored" }], partial: false })
    await until("durable result reconciles the missing receipt", () => text(app.panel()).includes("Restore verified."))
    expect(app.restores).toHaveLength(1)
  } finally {
    app.dispose()
  }
})

test("Linux scope change ignores a late restore result", async () => {
  let resolveRead!: (state: RestoreState) => void
  let resolveRestore!: (receipt: RestoreReceipt | undefined) => void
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

test("Linux cancellation has no effect and Unknown receipt is not retried", async () => {
  let resolveRead!: (state: RestoreState) => void
  let nextReceipt: RestoreReceipt | undefined
  const row = { approvalID: "approval-a", targetID: "target-a", generation: "1", source: "/source/a", destination: "/custody/a", outcome: "Out" as const }
  const app = await mountRestore({
    rows: () => new Promise((resolve) => { resolveRead = resolve }),
    restore: async () => nextReceipt,
  })
  try {
    await until("initial read begins", () => app.reads.length === 1)
    resolveRead({ rows: [row], partial: false })
    await until("out entry appears", () => text(app.panel()).includes("/custody/a"))
    app.button("Restore").click()
    await until("cancelled bridge call settles", () => app.restores.length === 1)
    await until("cancelled restore is available again", () => [...app.panel().querySelectorAll<HTMLButtonElement>("button")]
      .some((item) => item.textContent?.trim() === "Restore" && !item.disabled))
    expect(app.reads).toHaveLength(1)
    expect(text(app.panel())).not.toContain("outcome is unknown")
    expect(app.button("Restore").disabled).toBe(false)

    nextReceipt = { ...row, previewID: "unknown-preview", outcome: "Unknown" }
    app.button("Restore").click()
    await until("post-receipt authoritative read begins", () => app.reads.length === 2)
    expect([...app.panel().querySelectorAll<HTMLButtonElement>("button")].every((item) => item.disabled)).toBe(true)
    resolveRead({ rows: [row], partial: false })
    await until("unknown restore receipt is shown", () => text(app.panel()).includes("outcome is unknown"))
    expect(text(app.panel())).toContain("In custody")
    expect(app.button("Restore").disabled).toBe(true)
    expect(app.restores).toHaveLength(2)
  } finally {
    app.dispose()
  }
})

test("Linux occupied destination refusal leaves the custody row Out with feedback", async () => {
  const row = { approvalID: "approval-a", targetID: "target-a", generation: "1", source: "/source/a", destination: "/custody/a", outcome: "Out" as const }
  const app = await mountRestore({
    rows: async () => ({ rows: [row], partial: false }),
    restore: async () => ({ ...row, previewID: "refused-preview", outcome: "Refused" }),
  })
  try {
    await until("custody row appears", () => text(app.panel()).includes("/custody/a"))
    app.button("Restore").click()
    await until("occupied destination refusal is shown", () => text(app.panel()).includes("Restore was refused"))
    expect(text(app.panel())).toContain("In custody")
    expect(app.button("Restore").disabled).toBe(false)
    expect(app.restores).toHaveLength(1)
    expect(app.reads).toHaveLength(2)
  } finally {
    app.dispose()
  }
})

test("Linux occupied original is labelled and has no restore action", async () => {
  const app = await mountRestore({ rows: async () => ({ rows: [{ approvalID: "approval-a", targetID: "target-a", generation: "1", source: "/source/a", destination: "/custody/a", outcome: "Occupied" }], partial: false }) })
  try {
    await until("occupied original displayed", () => text(app.panel()).includes("Original path occupied"))
    expect([...app.panel().querySelectorAll("button")].some((button) => button.textContent?.trim() === "Restore")).toBe(false)
    expect(app.restores).toEqual([])
  } finally {
    app.dispose()
  }
})
