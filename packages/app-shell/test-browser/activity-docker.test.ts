import { expect, test } from "bun:test"
import { cachePath, complete, incomplete, mount, planPath, readPath, row, source, unread, until } from "./activity-docker-fixture"

const labels = ["Trees", "Worktrees", "Cache", "Docker", "Temporary", "Logs", "IN/OUT", "Quarantine"]
const manual = "Read containers"
const refresh = "Refresh cache"
const unreadText = "Container inventory has not been read."
const emptyText = "No containers in the last complete reading."
const quarantineUnsupported = "Quarantine reading and emptying require Orchestra Desktop on Windows or Linux."
const rawSize = "7 kB (virtual 91 MB)"
const alpha = row("container-001", "fixture-alpha", rawSize)
const beta = row("container-002", "fixture-beta")
const otherSize = "11 kB (virtual 33 MB)"
const gamma = row("container-003", "fixture-gamma", otherSize)
const text = (element: Element) => element.textContent?.trim() ?? ""
const rows = (panel: HTMLElement) => [...panel.querySelectorAll("tbody tr")]
const cells = (line: Element) => [...line.querySelectorAll("th, td")].map(text)
const headings = (panel: HTMLElement) => [...panel.querySelectorAll("thead th")].map(text)
function age(panel: HTMLElement) {
  const seconds = text(panel).match(/Age: (\d+) s/)
  return Number.parseInt(seconds?.[1] ?? "", 10)
}

test("A161/S16 uses the eight English tabs, reads IN/OUT, and keeps Quarantine unavailable on the web", async () => {
  const app = await mount()
  try {
    expect(app.tabs().map(text)).toEqual(labels)
    await app.select("IN/OUT")
    const plan = await app.call(0, "GET", planPath)
    plan.respond({ ready: [], approvals: [], partial: false })
    await until("complete plan empty state", () => text(app.panel()).includes("complete IN/OUT ledger has no entries"))
    expect(app.panel().querySelectorAll("button")).toHaveLength(1)
    expect(app.button("Refresh").disabled).toBe(false)
    expect(app.panel().querySelectorAll("form, meter, progress")).toHaveLength(0)
    await app.select("Quarantine")
    await until("Quarantine capability message", () =>
      app.panel().querySelector('[role="status"]')?.textContent?.trim() === quarantineUnsupported,
    )
    expect(app.panel().querySelectorAll("button, form, meter, progress")).toHaveLength(0)
    expect(app.calls).toHaveLength(1)
  } finally {
    app.dispose()
  }
})

test("A02–A04/A162–A171/A176/A316 Docker mounts unread and Refresh uses only the cache GET", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    expect(text(app.panel())).toContain(unreadText)
    expect(text(app.panel())).not.toContain(emptyText)
    await Bun.sleep(1_100)
    app.filter("nothing")
    expect(app.calls).toHaveLength(1)

    app.button(refresh).click()
    ;(await app.call(1, "GET", cachePath)).respond(unread())
    await until("cache Refresh should finish", () => !app.button(refresh).disabled)
    expect(text(app.panel())).toContain(unreadText)
    expect(app.calls).toHaveLength(2)
  } finally {
    app.dispose()
  }
})

test("A01–A13/A83–A88/A152–A160/A216/A218/A345–A348 only manual POST reads and the tab shows server observations", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    app.button(manual).click()
    app.button(manual).click()
    const read = await app.call(1, "POST", readPath)
    expect(app.button(manual).disabled).toBe(true)
    const progress = app.panel().querySelector(".activity-docker-status")!
    expect(text(progress)).toBe("Reading Docker containers…")
    expect(progress.closest('[aria-busy="true"]')).toBeNull()
    expect(app.calls).toHaveLength(2)
    read.respond(complete("1", [alpha, beta, gamma]))
    await until("manual reading rows", () => rows(app.panel()).length === 3)
    expect(text(app.panel())).not.toContain("Reading Docker containers…")

    const panel = app.panel()
    expect(headings(panel)).toEqual(["Container", "Size"])
    expect(cells(rows(panel)[0]!)[1]).toBe(rawSize)
    const detail = panel.querySelector("details")
    expect(detail).toBeDefined()
    expect(detail?.hasAttribute("open")).toBe(false)
    expect(text(detail!)).toContain("não colapsei")
    expect(text(detail!)).toContain("unproved")
    expect(text(detail!.querySelector("summary")!)).toBe("Details")
    expect(text(panel).split(rawSize)).toHaveLength(2)
    expect(cells(rows(panel)[1]!)[1]).toBe("unread")
    expect(cells(rows(panel)[2]!)[1]).toBe(otherSize)
    expect(text(panel).split(otherSize)).toHaveLength(2)
    expect(text(panel)).not.toMatch(/18 kB|124 MB|18,000|18 000|\btotal\b/i)
    expect(text(panel)).toContain(source)
    expect(age(panel)).toBeGreaterThanOrEqual(2)
    expect([...panel.querySelectorAll("button")].map(text)).toEqual([refresh, manual])
    expect(
      panel.querySelectorAll(
        "a[href], form, input, select, textarea, [contenteditable], [role='button'], [role='link'], meter, progress, [role='progressbar'], [role='meter']",
      ),
    ).toHaveLength(0)
    expect(text(panel)).not.toMatch(
      /\b(pressure|residence|frequency|reclaimable|remainder|bytes\/s|df|healthy|free|important|plan|model|manter|quarentena|mover)\b/i,
    )

    expect(app.calls).toHaveLength(2)
    const startingAge = age(panel)
    await until("local age tick advances a displayed sample", () => age(panel) > startingAge)
    expect(app.calls).toHaveLength(2)
    expect(cells(rows(panel)[0]!)[1]).toBe(rawSize)
    app.filter("FIXTURE-BETA")
    expect(
      rows(panel)
        .map((line) => cells(line)[0])
        .join(" "),
    ).toContain(beta.name!)
    expect(rows(panel)).toHaveLength(1)
    app.filter("container-001")
    expect(
      rows(panel)
        .map((line) => cells(line)[0])
        .join(" "),
    ).toContain(alpha.name!)
    expect(rows(panel)).toHaveLength(1)
    app.filter("missing")
    expect(text(panel)).toContain("No row matches this filter.")
    expect(text(panel)).not.toContain(emptyText)
    expect(app.calls).toHaveLength(2)
  } finally {
    app.dispose()
  }
})

test("A172–A174/A219 errors without a sample stay unread while a complete zero-line response is empty", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    const attempts = [
      { state: "partial", gap: "stdout-truncated", label: "Partial" },
      { state: "failed", gap: "nonzero-exit", label: "Failed" },
      { state: "unavailable", gap: "executable-missing", label: "Unavailable" },
    ] as const
    for (const [index, attempt] of attempts.entries()) {
      app.button(manual).click()
      ;(await app.call(index + 1, "POST", readPath)).respond(incomplete(String(index + 1), attempt.state, attempt.gap))
      await until(attempt.state + " status displayed", () => text(app.panel()).includes(attempt.label))
      expect(text(app.panel())).toContain(unreadText)
      expect(text(app.panel())).not.toContain(emptyText)
      expect(rows(app.panel())).toHaveLength(0)
    }
    app.button(manual).click()
    ;(await app.call(4, "POST", readPath)).respond(complete("4", []))
    await until("confirmed empty inventory", () => text(app.panel()).includes(emptyText))
    expect(text(app.panel())).not.toContain(unreadText)
    expect(text(app.panel())).toContain("Complete")
    expect(rows(app.panel())).toHaveLength(0)
  } finally {
    app.dispose()
  }
})

test("A01/A162–A174/A219 unsuccessful retries retain rows and last complete age across process and HTTP failures", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    app.button(manual).click()
    const sample = complete("1", [alpha], { readAt: 11_000 })
    ;(await app.call(1, "POST", readPath)).respond(sample)
    await until("first last-complete inventory", () => rows(app.panel()).length === 1)
    const panel = app.panel()
    for (const [index, attempt] of [
      { state: "partial", gap: "stdout-truncated", label: "Partial", detail: "stdout truncated" },
      { state: "failed", gap: "nonzero-exit", label: "Failed", detail: "Docker returned an error" },
      { state: "unavailable", gap: "executable-missing", label: "Unavailable", detail: "executable missing" },
    ].entries()) {
      app.button(manual).click()
      ;(await app.call(index + 2, "POST", readPath)).respond(
        incomplete(String(index + 2), attempt.state, attempt.gap, sample.inventory),
      )
      await until(attempt.state, () => text(panel).includes(attempt.label))
      expect(text(panel)).toContain(attempt.detail)
      expect(text(panel)).toMatch(new RegExp("Latest attempt: " + attempt.label + " · [0-2] s"))
      expect(cells(rows(panel)[0]!)[0]).toContain(alpha.name!)
      expect(age(panel)).toBeGreaterThanOrEqual(10)
      expect(text(panel)).not.toContain(emptyText)
    }
    app.button(manual).click()
    ;(await app.call(5, "POST", readPath)).respond(
      {
        _tag: "ServiceUnavailableError",
        message: "Fixture unavailable",
        service: "activity.docker",
      },
      503,
    )
    await until("transport failure alert", () => panel.querySelector("[role='alert']") !== null)
    expect(cells(rows(panel)[0]!)[0]).toContain(alpha.name!)
    expect(age(panel)).toBeGreaterThanOrEqual(10)
    expect(text(panel)).not.toContain(emptyText)
    expect(app.calls).toHaveLength(6)
  } finally {
    app.dispose()
  }
})

test("Docker orders concurrent, older and equal revisions without resetting the sample age", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    app.button(refresh).click()
    const pending = await app.call(1, "GET", cachePath)
    app.button(manual).click()
    ;(await app.call(2, "POST", readPath)).respond(complete("9007199254740993", [alpha], { readAt: 11_000 }))
    await until("latest inventory", () => text(app.panel()).includes(alpha.name!))
    pending.respond(complete("9007199254740992", [beta]))
    await until("older cache request settled", () => !app.button(refresh).disabled)
    expect(text(app.panel())).not.toContain(beta.name!)

    await until("age advances before the equal revision", () => age(app.panel()) >= 11)
    const localAge = age(app.panel())
    app.button(refresh).click()
    ;(await app.call(3, "GET", cachePath)).respond(complete("9007199254740993", [beta], { readAt: 11_000 }))
    await until("equal cache request settled", () => !app.button(refresh).disabled)
    expect(text(app.panel())).toContain(alpha.name!)
    expect(text(app.panel())).not.toContain(beta.name!)
    expect(age(app.panel())).toBeGreaterThanOrEqual(localAge)

    app.button(refresh).click()
    ;(await app.call(4, "GET", cachePath)).respond(complete("9999999999999999", [beta]))
    await until("larger decimal revision rendered", () => text(app.panel()).includes(beta.name!))
    app.button(refresh).click()
    ;(await app.call(5, "GET", cachePath)).respond(complete("10000000000000000", [alpha]))
    await until("cross-digit decimal revision rendered", () => text(app.panel()).includes(alpha.name!))
    expect(text(app.panel())).not.toContain(beta.name!)
    expect(app.calls).toHaveLength(6)
  } finally {
    app.dispose()
  }
})

test("Docker trusts a fresh cache handshake after an instance mismatch and fences the retired flight", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    app.button(manual).click()
    ;(await app.call(1, "POST", readPath)).respond(complete("9", [alpha]))
    await until("old instance read", () => text(app.panel()).includes(alpha.name!))

    app.button(manual).click()
    const retired = await app.call(2, "POST", readPath)
    app.button(refresh).click()
    ;(await app.call(3, "GET", cachePath)).respond(complete("1", [beta], { instanceID: "monitor-b" }))
    const handshake = await app.call(4, "GET", cachePath)
    expect(retired.request.signal.aborted).toBe(true)
    expect(text(app.panel())).not.toContain(alpha.name!)
    expect(text(app.panel())).not.toContain(beta.name!)
    handshake.respond(unread("monitor-b"))
    await until("new instance handshake", () => !app.button(refresh).disabled)
    retired.respond(complete("10", [alpha]))
    await Bun.sleep(20)
    expect(text(app.panel())).toContain(unreadText)
    expect(text(app.panel())).not.toContain(alpha.name!)
    expect(app.calls).toHaveLength(5)
  } finally {
    app.dispose()
  }
})

test("A09–A13/A153–A154 category and server changes abort old work and keep the new tab unread", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    app.button(manual).click()
    ;(await app.call(1, "POST", readPath)).respond(complete("1", [alpha]))
    await until("first server row", () => text(app.panel()).includes(alpha.name!))
    expect(cells(rows(app.panel())[0]!)[1]).toBe(rawSize)

    app.button(manual).click()
    const category = await app.call(2, "POST", readPath)
    await app.select("IN/OUT")
    expect(category.request.signal.aborted).toBe(true)
    const plan = await app.call(3, "GET", planPath)
    plan.respond({ ready: [], approvals: [], partial: false })
    await until("IN/OUT plan empty state", () => text(app.panel()).includes("complete IN/OUT ledger has no entries"))
    expect(text(app.panel())).not.toContain(alpha.name!)
    expect([...app.panel().querySelectorAll<HTMLButtonElement>("button")].map(text)).toEqual(["Refresh"])
    expect(app.panel().querySelectorAll("a[href], form, [role='button']")).toHaveLength(0)
    await app.select("Quarantine")
    expect(text(app.panel())).toContain(quarantineUnsupported)
    await app.select("Docker")
    const reopened = await app.call(4, "GET", cachePath)
    category.respond(complete("2", [alpha]))
    await Bun.sleep(20)
    expect(text(app.panel())).not.toContain(alpha.name!)
    reopened.respond(complete("2", [alpha]))
    await until("cache row after tab round trip", () => text(app.panel()).includes(alpha.name!))
    expect(cells(rows(app.panel())[0]!)[1]).toBe(rawSize)

    app.button(manual).click()
    const oldServer = await app.call(5, "POST", readPath)
    app.switchServer("second")
    await until("request aborted after server switch", () => oldServer.request.signal.aborted)
    const newCache = await app.call(6, "GET", cachePath)
    expect(newCache.url.hostname).toBe("second.test")
    oldServer.respond(complete("3", [alpha]))
    newCache.respond(unread("monitor-b"))
    await until("new server cache", () => text(app.panel()).includes(unreadText))
    expect(text(app.panel())).not.toContain(alpha.name!)
    app.button(manual).click()
    const active = await app.call(7, "POST", readPath)
    expect(active.url.hostname).toBe("second.test")
    expect(app.button(manual).disabled).toBe(true)
    active.respond(complete("1", [beta], { instanceID: "monitor-b" }))
    await until("new server sample rendered", () => text(app.panel()).includes(beta.name!))
    expect(cells(rows(app.panel())[0]!)[1]).toBe("unread")
    expect(text(app.panel().querySelector("details")!)).toContain("não colapsei")
    expect(app.calls).toHaveLength(8)
  } finally {
    app.dispose()
  }
})

test("A83–A88/A153/A161/A216 Portuguese still displays the literal unique observation and English categories", async () => {
  const app = await mount("br")
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button("Atualizar cache").disabled)
    await until("Portuguese read label", () =>
      [...app.panel().querySelectorAll("button")].some((button) => text(button) === "Ler contêineres"),
    )
    app.button("Ler contêineres").click()
    ;(await app.call(1, "POST", readPath)).respond(complete("1", [alpha]))
    await until("Portuguese Docker table", () => rows(app.panel()).length === 1)
    expect(headings(app.panel())).toEqual(["Contêiner", "Tamanho"])
    expect(text(app.panel().querySelector("details")!)).toContain("não colapsei")
    expect(text(app.panel().querySelector("details")!)).toContain("não provado")
    expect(app.tabs().map(text)).toEqual(labels)
    expect(app.calls).toHaveLength(2)
  } finally {
    app.dispose()
  }
})

test("Docker displays inventory before sizes and polls only the cache until sizing settles", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    app.button(manual).click()
    const fullID = "a".repeat(64)
    const initial = complete("1", [row(fullID, alpha.name!)])
    ;(await app.call(1, "POST", readPath)).respond({
      ...initial,
      source: "docker container ls --all --no-trunc --format json",
      inventory: { ...initial.inventory!, sizeState: "pending" },
    })
    await until("inventory before sizing", () => text(app.panel()).includes(alpha.name!))
    expect(text(app.panel())).toContain(fullID)
    expect(text(app.panel())).toContain("Reading container sizes…")
    expect(text(app.panel())).not.toContain(rawSize)
    expect(app.button(manual).disabled).toBe(true)
    const poll = await app.call(2, "GET", cachePath)
    poll.respond({
      ...initial,
      snapshotRevision: "2",
      source: "docker container ls --all --no-trunc --format json",
      inventory: { ...initial.inventory!, sizeState: "complete", containers: [row(fullID, alpha.name!, rawSize)] },
    })
    await until("sizes settled", () => text(app.panel()).includes(rawSize))
    expect(text(app.panel())).not.toContain("Reading container sizes…")
    expect(app.button(manual).disabled).toBe(false)
    await Bun.sleep(1_100)
    expect(app.calls).toHaveLength(3)
  } finally {
    app.dispose()
  }
})

test("Docker retains inventory when sizes are unavailable and stops polling", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    app.button(manual).click()
    const initial = complete("1", [row(alpha.containerID, alpha.name!)])
    ;(await app.call(1, "POST", readPath)).respond({
      ...initial,
      inventory: { ...initial.inventory!, sizeState: "pending" },
    })
    const poll = await app.call(2, "GET", cachePath)
    poll.respond({ ...initial, snapshotRevision: "2", inventory: { ...initial.inventory!, sizeState: "unavailable" } })
    await until("size unavailable", () => text(app.panel()).includes("Container sizes are unavailable."))
    expect(text(app.panel())).toContain(alpha.containerID)
    expect(app.button(manual).disabled).toBe(false)
    await Bun.sleep(1_100)
    expect(app.calls).toHaveLength(3)
  } finally {
    app.dispose()
  }
})

test("Docker stops pending size polling after a request error and on dispose", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    ;(await app.call(0, "GET", cachePath)).respond(unread())
    await until("initial cache settled", () => !app.button(refresh).disabled)
    app.button(manual).click()
    const initial = complete("1", [row(alpha.containerID, alpha.name!)])
    ;(await app.call(1, "POST", readPath)).respond({
      ...initial,
      inventory: { ...initial.inventory!, sizeState: "pending" },
    })
    ;(await app.call(2, "GET", cachePath)).respond({ message: "Unavailable" }, 503)
    await until("poll error", () => app.panel().querySelector("[role='alert']") !== null)
    await Bun.sleep(1_100)
    expect(app.calls).toHaveLength(3)
    app.button(refresh).click()
    const retry = await app.call(3, "GET", cachePath)
    await app.select("Quarantine")
    expect(retry.request.signal.aborted).toBe(true)
    await Bun.sleep(1_100)
    expect(app.calls).toHaveLength(4)
  } finally {
    app.dispose()
  }
})

test("Docker hydrates a warm cache immediately with full identities and no POST", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    expect(text(app.panel())).toContain("Loading cached container inventory…")
    expect(text(app.panel())).not.toContain(unreadText)
    const fullID = "a".repeat(64)
    ;(await app.call(0, "GET", cachePath)).respond(complete("1", [row(fullID, alpha.name!, rawSize)]))
    await until("warm inventory", () => rows(app.panel()).length === 1)
    expect(app.calls).toHaveLength(1)
    expect(headings(app.panel())).toEqual(["Container", "Size"])
    expect(cells(rows(app.panel())[0]!)[0]).toContain(alpha.name!)
    expect(cells(rows(app.panel())[0]!)[0]).toContain(fullID)
    expect(rows(app.panel())[0]!.querySelector("th")?.getAttribute("title")).toBe(fullID)
    expect(cells(rows(app.panel())[0]!)[1]).toBe(rawSize)
    const details = app.panel().querySelectorAll("details")
    expect(details).toHaveLength(1)
    expect(text(details[0]!)).toContain(source)
    expect(text(details[0]!)).toContain("containers")
  } finally {
    app.dispose()
  }
})

test("a late initial cache response cannot overwrite a newer manual reading", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    const cache = await app.call(0, "GET", cachePath)
    app.button(manual).click()
    ;(await app.call(1, "POST", readPath)).respond(complete("2", [alpha]))
    await until("manual inventory", () => text(app.panel()).includes(alpha.name!))
    cache.respond(complete("1", [beta]))
    await until("initial cache settled", () => !app.button(refresh).disabled)
    expect(text(app.panel())).toContain(alpha.name!)
    expect(text(app.panel())).not.toContain(beta.name!)
    expect(app.calls).toHaveLength(2)
  } finally {
    app.dispose()
  }
})

test("a successful manual read clears an overlapping first cache failure", async () => {
  const app = await mount()
  try {
    await app.select("Docker")
    const cache = await app.call(0, "GET", cachePath)
    app.button(manual).click()
    const read = await app.call(1, "POST", readPath)
    cache.respond({ message: "Unavailable" }, 503)
    await until("cache failure", () => app.panel().querySelector("[role='alert']") !== null)
    expect(text(app.panel())).not.toContain(unreadText)
    expect(rows(app.panel())).toHaveLength(0)
    read.respond(complete("1", [alpha]))
    await until("manual reading clears cache failure", () => rows(app.panel()).length === 1)
    expect(app.panel().querySelector("[role='alert']")).toBeNull()
    expect(app.calls).toHaveLength(2)
  } finally {
    app.dispose()
  }
})
