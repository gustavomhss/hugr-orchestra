import { expect, test } from "bun:test"
import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import { cachePath, mount, readPath, until } from "./activity-external-cache-fixture"

const alpha = { id: "cache-alpha-opaque", name: "Fixture Alpha", owner: "", unique: "not-collapsed", useProof: "unproved" } as const
const beta = { id: "cache-beta-opaque", name: "Fixture Beta", owner: "", unique: "not-collapsed", useProof: "unproved" } as const
const snapshot = (overrides: Partial<ActivityMonitor.ExternalCacheSnapshot> = {}): ActivityMonitor.ExternalCacheSnapshot => ({
  instanceID: "monitor-a",
  snapshotRevision: "1",
  readAt: 3000,
  source: "node.fs.lstat",
  coverage: "operator-declared-external-caches",
  status: "ready",
  records: [alpha, beta],
  ...overrides,
})
const text = (element: Element) => element.textContent?.trim() ?? ""
const row = (panel: HTMLElement, name: string) => [...panel.querySelectorAll("tbody tr")].find((item) => text(item).includes(name))
const cells = (line: Element) => [...line.querySelectorAll("td")].map(text)
const column = (line: Element, name: string) => {
  const table = line.closest("table")!
  return cells(line)[[...table.querySelectorAll("th")].map(text).indexOf(name)]
}
const age = (line: Element) => Number.parseInt(column(line, "Age") ?? "", 10)
const read = (line: Element) => {
  const button = [...line.querySelectorAll<HTMLButtonElement>("button")].find((item) => text(item) === "Read disk usage")
  if (!button) throw new Error("Missing row-specific read button")
  return button
}

test("changing servers before the Cache tab loads discards the Trees measurement request", async () => {
  const app = await mount()
  try {
    await until("manual Cache reading shortcut", () => text(app.panel()).includes("Read cache usage"))
    app.holdDisk()
    app.button("Read cache usage").click()
    expect(text(app.panel())).toContain("Opening tab…")
    app.switchServer("second")

    await until("second server cached disk GET", () => app.pendingDisk.length > 0)
    expect(app.pendingDisk[0]!.url.hostname).toBe("second.test")
    expect(app.diskCalls).toEqual(["GET /api/activity/disk"])
    app.pendingDisk[0]!.respond({ instanceID: "second-cache", readAt: 3_000, source: "node.fs.lstat", roots: [] })
    const external = await app.call(0, "GET", cachePath)
    expect(external.url.hostname).toBe("second.test")
    external.respond(snapshot({ records: [] }))
  } finally {
    app.dispose()
  }
})

test("Monitor keeps a separate filter for each tab and tab navigation only reads cached data", async () => {
  const app = await mount()
  const filter = () => app.host.querySelector<HTMLInputElement>('input[type="search"]')!
  try {
    app.filter("tree filter")
    app.select("Cache")
    expect(filter().value).toBe("")
    expect(filter().getAttribute("aria-label")).toBe("Filter Cache")
    ;(await app.call(0, "GET", cachePath)).respond(snapshot())
    await until("unfiltered cache rows", () => !!row(app.panel(), alpha.name) && !!row(app.panel(), beta.name))
    app.filter("alpha")
    expect(row(app.panel(), beta.name)).toBeUndefined()

    app.tabs().find((tab) => text(tab) === "Cache")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Home", bubbles: true, cancelable: true }),
    )
    expect(filter().value).toBe("tree filter")
    const clearFilter = [...app.host.querySelectorAll("button")].find((button) => text(button) === "Clear filter")
    expect(clearFilter).toBeDefined()
    clearFilter!.click()
    expect(filter().value).toBe("")
    expect(document.activeElement).toBe(filter())

    app.select("Cache")
    expect(filter().value).toBe("alpha")
    ;(await app.call(1, "GET", cachePath)).respond(snapshot())
    await until("second cached disk request", () => app.diskCalls.length === 2)
    expect(app.diskCalls).toEqual(["GET /api/activity/disk", "GET /api/activity/disk"])
  } finally {
    app.dispose()
  }
})

test("the empty Trees ledger measures the declared cache only on explicit request", async () => {
  const app = await mount()
  try {
    const cacheAction = () => [...app.panel().querySelectorAll("button")].find((button) => text(button) === "Read cache usage")
    await until("cache action on empty Trees", () => Boolean(cacheAction()))
    expect(app.diskCalls).toEqual([])
    app.filter("missing")
    expect(cacheAction()).toBeUndefined()
    app.filter("")
    app.button("Read cache usage").click()
    app.select("Cache")
    expect(text(app.host.querySelector('[role="tab"][aria-selected="true"]')!)).toBe("Cache")
    ;(await app.call(0, "GET", cachePath)).respond(snapshot({ records: [] }))
    await until("declared cache reading", () => {
      const line = row(app.panel(), "/fixture/orchestra-cache")
      return !!line && column(line, "Logical") === "321 B"
    })
    expect(app.diskCalls).toEqual(["POST /api/activity/disk/cache/read"])

    app.select("Temporary")
    await until("cached Temporary request", () => app.diskCalls.length === 2)
    app.select("Cache")
    ;(await app.call(1, "GET", cachePath)).respond(snapshot({ records: [] }))
    await until("cached Cache request", () => app.diskCalls.length === 3)
    expect(app.diskCalls.slice(1)).toEqual(["GET /api/activity/disk", "GET /api/activity/disk"])
  } finally {
    app.dispose()
  }
})

test("changing servers retires the old disk read and requests only the new server's cache", async () => {
  const app = await mount()
  const makeDisk = (name: string) => ({
    instanceID: name,
    readAt: 3_000,
    source: "node.fs.lstat",
    roots: [{ id: "cache", path: "/fixture/" + name }],
  })
  try {
    await until("manual Cache reading shortcut", () => text(app.panel()).includes("Read cache usage"))
    app.holdDisk()
    app.button("Read cache usage").click()
    await until("first server disk POST", () => app.pendingDisk.length === 1)
    ;(await app.call(0, "GET", cachePath)).respond(snapshot({ records: [] }))
    app.switchServer("second")
    await until("second server cached disk GET", () => app.pendingDisk.length === 2)
    const [oldRead, currentRead] = app.pendingDisk
    expect(oldRead!.request.signal.aborted).toBe(true)
    expect(oldRead!.url.hostname).toBe("first.test")
    expect(currentRead!.url.hostname).toBe("second.test")
    expect(app.diskCalls).toEqual(["POST /api/activity/disk/cache/read", "GET /api/activity/disk"])
    currentRead!.respond(makeDisk("current-cache"))
    oldRead!.respond(makeDisk("retired-cache"))
    ;(await app.call(1, "GET", cachePath)).respond(snapshot({ records: [] }))
    await until("current server root", () => !!row(app.panel(), "current-cache"))
    expect(row(app.panel(), "retired-cache")).toBeUndefined()
  } finally {
    app.dispose()
  }
})

test("partial declared cache readings show observed bytes in the table and preserve the complete total", async () => {
  const app = await mount()
  const path = "/fixture/orchestra-cache"
  const root = { id: "cache", path } as const
  const attempt = {
    state: "partial", startedAt: 2_500, sampledAt: 3_000, observedBytes: 64,
    entries: 3, issueCount: 1, issues: [{ path, reason: "limit" }],
  } as const
  const declared = () => row(app.panel(), path)
  try {
    app.setCacheRoot({ ...root, attempt })
    await until("cache action on empty Trees", () => text(app.panel()).includes("Read cache usage"))
    app.button("Read cache usage").click()
    ;(await app.call(0, "GET", cachePath)).respond(snapshot({ records: [] }))
    await until("first partial value in State", () => {
      const line = declared()
      return !!line && column(line, "State") === "Partial · Observed bytes 64 B · Entries 3"
    })
    expect(column(declared()!, "Logical")).toBe("No complete reading")

    const logical = { bytes: 321, sampledAt: 3_000 }
    app.setCacheRoot({ ...root, logical, attempt: {
      ...attempt, state: "complete", observedBytes: 321, entries: 8, issueCount: 0, issues: [],
    } })
    const readDisk = app.button("Read disk usage")
    await until("declared cache ready for a retry", () => !readDisk.disabled)
    readDisk.click()
    await until("complete total before partial retry", () => {
      const line = declared()
      return !!line && column(line, "Logical") === "321 B" && column(line, "State") === "walk complete"
    })

    app.setCacheRoot({ ...root, logical, attempt: { ...attempt, observedBytes: 128, entries: 5 } })
    await until("declared cache ready for the partial retry", () => !readDisk.disabled)
    readDisk.click()
    await until("retry shows observed bytes and previous complete total", () => {
      const line = declared()
      return !!line && column(line, "Logical") === "321 B" &&
        column(line, "State") === "Partial · Observed bytes 128 B · Entries 5"
    })
    expect(app.diskCalls).toEqual(Array(3).fill("POST /api/activity/disk/cache/read"))
  } finally {
    app.dispose()
  }
})

test("Cache reports unavailable external cache inventory on entry", async () => {
  const app = await mount()
  try {
    app.select("Cache")
    ;(await app.call(0, "GET", cachePath)).respond(snapshot({ status: "unavailable", records: [] }))
    await until("external caches unavailable", () => text(app.panel()).includes("External caches") && /unavailable/i.test(text(app.panel())))
    expect(app.calls).toHaveLength(1)
    expect(app.panel().querySelectorAll("tbody tr")).toHaveLength(0)
  } finally {
    app.dispose()
  }
})

test("external cache reads are row-scoped and preserve the last complete sample on a partial attempt", async () => {
  const app = await mount()
  try {
    app.select("Cache")
    ;(await app.call(0, "GET", cachePath)).respond(snapshot())
    await until("external cache rows", () => !!row(app.panel(), alpha.name) && !!row(app.panel(), beta.name))
    expect(text(app.panel())).toContain("External caches")
    for (const name of [alpha.name, beta.name]) {
      const line = row(app.panel(), name)!
      expect(column(line, "Owner")).toBe("")
      expect(column(line, "Logical")).toBe("unread")
      expect(column(line, "Unique")).toBe("not collapsed")
      expect(column(line, "Use check")).toBe("unproved")
      expect(column(line, "Age")).toBe("unread")
    }
    read(row(app.panel(), alpha.name)!).click()
    ;(await app.call(1, "POST", readPath(alpha.id))).respond(snapshot({
      snapshotRevision: "2",
      records: [{ ...alpha, logical: { bytes: 12345, sampledAt: 1000 }, attempt: { state: "complete", startedAt: 900, sampledAt: 1000, issueCount: 0 } }, beta],
    }))
    await until("complete reading", () => column(row(app.panel(), alpha.name)!, "Logical") === "12345 B")
    expect(column(row(app.panel(), beta.name)!, "Logical")).toBe("unread")
    const initialAge = age(row(app.panel(), alpha.name)!)
    read(row(app.panel(), alpha.name)!).click()
    ;(await app.call(2, "POST", readPath(alpha.id))).respond(snapshot({
      snapshotRevision: "3",
      readAt: 4000,
      records: [{ ...alpha, logical: { bytes: 12345, sampledAt: 1000 }, attempt: { state: "partial", startedAt: 3900, sampledAt: 4000, issueCount: 1 } }, beta],
    }))
    await until("partial attempt", () => /partial/i.test(text(row(app.panel(), alpha.name)!)))
    expect(column(row(app.panel(), alpha.name)!, "Logical")).toBe("12345 B")
    expect(age(row(app.panel(), alpha.name)!)).toBeGreaterThanOrEqual(initialAge)
    expect(column(row(app.panel(), beta.name)!, "Logical")).toBe("unread")
    app.filter("FIXTURE BETA")
    expect(row(app.panel(), alpha.name)).toBeUndefined()
    expect(row(app.panel(), beta.name)).toBeDefined()
    app.filter("missing")
    expect(text(app.panel())).toContain("No row matches this filter.")
    expect(text(app.panel())).not.toMatch(/no external caches (configured|found)/i)
    app.filter("")
    const beforeTick = age(row(app.panel(), alpha.name)!)
    await until("sample age advances", () => age(row(app.panel(), alpha.name)!) > beforeTick)
    expect(app.calls).toHaveLength(3)
  } finally {
    app.dispose()
  }
})

test("Refresh retries a failed initial external cache request", async () => {
  const app = await mount()
  try {
    app.select("Cache")
    ;(await app.call(0, "GET", cachePath)).respond({ message: "Fixture unavailable" }, 503)
    await until("external cache request error", () => text(app.panel()).includes("The external cache request failed."))
    app.button("Refresh").click()
    ;(await app.call(1, "GET", cachePath)).respond(snapshot())
    await until("inventory after retry", () => !!row(app.panel(), alpha.name))
    expect(text(app.panel())).not.toContain("The external cache request failed.")
    expect(app.calls).toHaveLength(2)

    app.button("Refresh").click()
    ;(await app.call(2, "GET", cachePath)).respond({ message: "Fixture unavailable" }, 503)
    await until("refresh error", () => text(app.panel()).includes("The external cache request failed."))
    app.button("Refresh").click()
    ;(await app.call(3, "GET", cachePath)).respond(snapshot())
    await until("equal revision clears error", () => !text(app.panel()).includes("The external cache request failed."))
    expect(row(app.panel(), alpha.name)).toBeDefined()
    expect(app.calls).toHaveLength(4)
  } finally {
    app.dispose()
  }
})
