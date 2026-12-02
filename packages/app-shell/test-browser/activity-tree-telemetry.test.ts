import { expect, mock, test } from "bun:test"
import { Orchestra } from "@orchestra/client"
import type { ActivityFreeze } from "@orchestra/schema/activity-freeze"
import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import type { Platform } from "@/context/platform"
import type { ServerConnection } from "@/context/server"
import type { Locale } from "@/context/language"
import type { ServerSDK } from "@/context/server-sdk"
import { createComponent, createContext, createSignal, useContext, type Accessor } from "solid-js"
import { render } from "solid-js/web"
import { isolatedSolid } from "./orchestra/integrations-solid.fixture"

const load = isolatedSolid("activity-tree-telemetry")
const sdkContext = createContext<Accessor<Pick<ServerSDK, "orchestra" | "ready" | "server">>>()
mock.module(Bun.resolveSync("@/context/server-sdk", import.meta.dir) + "?activity-tree-telemetry", () => ({
  useServerSDK: () => {
    const sdk = useContext(sdkContext)
    if (!sdk) throw new Error("Activity tree SDK missing")
    return sdk
  },
}))
const { ActivityTrees }: typeof import("@/orchestra/chapters/activity/trees") = await load(
  "@/orchestra/chapters/activity/trees",
)
const { LanguageProvider, useLanguage }: typeof import("@/context/language") = await load("@/context/language")
const { PlatformProvider }: typeof import("@/context/platform") = await load("@/context/platform")

const recordID = "opaque/tree id?"
const record: ActivityMonitor.Record = {
  recordID,
  supervisorID: "supervisor-1",
  pid: 123,
  executable: "fixture-alpha",
  owner: "session-alpha",
  startedAt: 500,
  state: "alive",
  inspectionFailed: false,
}
const base: ActivityMonitor.Snapshot = {
  instanceID: "monitor-a",
  readAt: 3_000,
  source: "orchestra.omni.ledger",
  coverage: "server-pipe-spawns",
  retired: 0,
  records: [record, { ...record, recordID: "other", pid: 124, executable: "fixture-beta" }],
}
const measured: ActivityMonitor.Snapshot = {
  ...base,
  cpu: { source: "node.os.cpus", percent: 50, windowMs: 2_000, sampledAt: 1_000 },
}
const inspected: ActivityMonitor.Snapshot = {
  ...measured,
  records: [
    { ...record, source: "omni.processes", sampledAt: 1_000, members: [{ pid: 123, parentPid: null, name: "fixture-member" }] },
    base.records[1]!,
  ],
}

async function until(description: string, ready: () => boolean) {
  const deadline = Date.now() + 4_000
  while (!ready() && Date.now() < deadline) await Bun.sleep(10)
  expect(ready(), description).toBe(true)
}

function mount(locale: Locale, platform?: Platform) {
  const attributes = ["lang", "dir"].map((name) => [name, document.documentElement.getAttribute(name)] as const)
  const storage = ["orchestra.global.dat:language", "language.v1"].map((key) => [key, localStorage.getItem(key)] as const)
  const cookie = document.cookie.split("; ").find((value) => value.startsWith("oc_locale="))
  const host = document.body.appendChild(document.createElement("div"))
  const calls: { request: Request; respond: (value: ActivityMonitor.Snapshot) => void; fail: () => void }[] = []
  const polling = { startedAt: 0 }
  const transport = Object.assign(
    (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const request = new Request(input, init)
      const response = Promise.withResolvers<Response>()
      calls.push({ request, respond: (value) => response.resolve(Response.json(value)), fail: () => response.reject(new Error("fixture read failed")) })
      if (polling.startedAt && request.method === "GET" && new URL(request.url).pathname === "/api/activity") {
        response.resolve(Response.json({ ...inspected, readAt: 3_000 + Date.now() - polling.startedAt }))
      }
      return response.promise
    },
    { preconnect: fetch.preconnect },
  )
  const client = (host: string) => {
    const http = { url: "http://" + host }
    const server: ServerConnection.Any = platform && host === "activity.test"
      ? { type: "sidecar", variant: "base", http }
      : { type: "http", http }
    return { server, ready: Promise.resolve(), orchestra: Orchestra.make({ baseUrl: http.url, fetch: transport }) }
  }
  const [sdk, setClient] = createSignal(client("activity.test"))
  const [query, setQuery] = createSignal("")
  const dispose = render(
    () => createComponent(PlatformProvider, {
      value: platform ?? { platform: "web", openExternal() {}, restart: async () => {}, notify: async () => {} },
      get children() {
        return createComponent(LanguageProvider, {
          locale,
          get children() {
            useLanguage().setLocale(locale)
            return createComponent(sdkContext.Provider, {
              value: sdk,
              get children() { return createComponent(ActivityTrees, { get query() { return query() } }) },
            })
          },
        })
      },
    }),
    host,
  )
  return {
    host,
    calls,
    setQuery,
    startPolling() { polling.startedAt = Date.now() },
    switchServer() { setClient(client("replacement.test")) },
    async call(index: number, path: string) {
      await until("request " + path, () => calls.length > index)
      const call = calls[index]!
      expect(call.request.method).toBe("GET")
      expect(new URL(call.request.url).pathname).toBe(path)
      expect(new URL(call.request.url).search).toBe("")
      expect(call.request.body).toBeNull()
      return call
    },
    dispose() {
      dispose()
      host.remove()
      calls.forEach((call) => call.respond(base))
      for (const [key, value] of storage) {
        if (value === null) localStorage.removeItem(key)
        else localStorage.setItem(key, value)
      }
      for (const [key, value] of attributes) {
        if (value === null) document.documentElement.removeAttribute(key)
        else document.documentElement.setAttribute(key, value)
      }
      document.cookie = cookie ? cookie + "; Path=/" : "oc_locale=; Path=/; Max-Age=0"
    },
  }
}

const text = (element: Element) => element.textContent?.trim() ?? ""
const cases = [
  { locale: "en", age: "Age", cpu: "Host CPU · non-idle time", unread: "unread", footprintPending: "Read members to measure", footprintMissing: "No sample", hypothesis: "Hypothesis: insufficient", reachability: "Reachability: unread", read: "Read members", refresh: "Refresh", window: "Window 2.0 s", pressure: "Machine memory pressure is unread.", loading: "Loading process trees…", retry: "Retry process reading", recent: "Show recent trees", treeCount: "Active trees: 2" },
  { locale: "br", age: "Idade", cpu: "CPU da máquina · tempo não ocioso", unread: "não lido", footprintPending: "Leia os membros para medir", footprintMissing: "Sem amostra", hypothesis: "Hipótese: insuficiente", reachability: "Alcançabilidade: não lido", read: "Ler membros", refresh: "Atualizar", window: "Janela 2.0 s", pressure: "Pressão de memória da máquina não foi lida.", loading: "Carregando árvores de processos…", retry: "Tentar leitura novamente", recent: "Mostrar árvores recentes", treeCount: "Árvores ativas: 2" },
] as const

for (const labels of cases) {
  test(`tree telemetry is sourced, scoped and read only (${labels.locale})`, async () => {
    const app = mount(labels.locale)
    try {
      const first = await app.call(0, "/api/activity")
      await until("localized unread host CPU", () => {
        const cpu = text(app.host.querySelector(".activity-cpu")!)
        return cpu.includes(labels.cpu) && cpu.includes(labels.unread)
      })
      const firstSampleAt = performance.now()
      first.respond(base)
      await until("unread tree rows", () => app.host.querySelectorAll("tbody tr").length === 2)
      const rows = () => [...app.host.querySelectorAll<HTMLTableRowElement>("tbody tr")]
      const footprint = () => {
        const headings = [...app.host.querySelectorAll("thead th")].map(text)
        return text(rows()[0]!.querySelectorAll("td")[headings.indexOf("Footprint")]!)
      }
      expect(footprint()).toBe(labels.footprintPending)
      expect(text(app.host.querySelector(".activity-cpu")!)).toContain(labels.unread)
      const followup = await app.call(1, "/api/activity")
      const delay = performance.now() - firstSampleAt
      expect(delay).toBeGreaterThanOrEqual(250)
      expect(delay).toBeLessThan(1_800)
      followup.respond(measured)
      await until("host CPU", () => text(app.host.querySelector(".activity-cpu")!).includes("50.0%"))
      expect(text(app.host.querySelector(".activity-cpu")!)).not.toContain("node.os.cpus")
      app.host.querySelector<HTMLInputElement>(".activity-technical input")!.click()
      expect(text(app.host.querySelector(".activity-cpu")!)).toContain("node.os.cpus")
      expect(text(app.host.querySelector(".activity-cpu")!)).toContain(labels.window)
      expect(text(app.host.querySelector(".activity-cpu")!)).toMatch(/\b2 s\b/)
      expect(footprint()).toBe(labels.footprintPending)
      expect(text(app.host)).toContain(labels.pressure)

      const details = [...app.host.querySelectorAll<HTMLDetailsElement>("tbody details")]
      expect(details).toHaveLength(2)
      expect(details.every((detail) => !detail.open)).toBe(true)
      // Native disclosure hides closed detail content; inspect the outside scope explicitly.
      const outside = app.host.cloneNode(true) as HTMLElement
      outside.querySelectorAll("details").forEach((detail) => detail.remove())
      expect(text(outside)).not.toContain(labels.hypothesis)
      expect(text(outside)).not.toContain(labels.reachability)
      const before = app.calls.length
      details[0]!.querySelector("summary")!.click()
      expect(details[0]!.open).toBe(true)
      expect(details[1]!.open).toBe(false)
      expect(app.calls).toHaveLength(before)
      expect(text(details[0]!)).toContain(labels.hypothesis)
      expect(text(details[0]!)).toContain(labels.reachability)
      expect(text(app.host)).not.toMatch(/\b(leak|cache|allocator|alocador)\b/i)

      const read = [...rows()[0]!.querySelectorAll("button")].find((button) => text(button) === labels.read)!
      expect(read.closest("details")).toBeNull()
      details[0]!.open = false
      read.click()
      expect(details[0]!.open).toBe(true)
      ;(await app.call(before, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond(inspected)
      await until("member reading", () => text(details[0]!).includes("fixture-member"))
      expect(text(details[0]!)).toContain("omni.processes")
      const ageColumn = [...app.host.querySelectorAll("thead th")].map(text).indexOf(labels.age)
      expect(ageColumn).toBeGreaterThanOrEqual(0)
      const age = () => text(rows()[0]!.querySelectorAll("td")[ageColumn]!)
      expect(age()).toBe("2 s")
      const afterInspection = app.calls.length
      app.startPolling()
      await until("member sample age advances", () => Number.parseInt(age(), 10) > 2)
      expect(app.calls.slice(afterInspection).every((call) =>
        call.request.method === "GET" && new URL(call.request.url).pathname === "/api/activity",
      )).toBe(true)
      expect(text(details[0]!)).toContain("fixture-member")
      expect(footprint()).toBe(labels.footprintMissing)
      expect(text(app.host)).toContain(labels.pressure)
      expect(text(details[0]!)).toContain(labels.hypothesis)
      expect(text(details[0]!)).toContain(labels.reachability)
      expect(text(app.host)).not.toMatch(/\b(leak|cache|allocator|alocador)\b/i)
      expect(app.calls.every((call) => call.request.method === "GET")).toBe(true)
    } finally {
      app.dispose()
    }
  })
}

test("Trees immediately reads the replacement server while an old snapshot is pending", async () => {
  const app = mount("en")
  try {
    const retired = await app.call(0, "/api/activity")
    app.switchServer()
    const current = await app.call(1, "/api/activity")
    expect(retired.request.signal.aborted).toBe(true)
    expect(new URL(current.request.url).hostname).toBe("replacement.test")
    current.respond({ ...measured, instanceID: "new", records: [{ ...record, executable: "replacement-process" }] })
    retired.respond(measured)
    await until("replacement process shown", () => text(app.host).includes("replacement-process"))
    expect(text(app.host)).not.toContain("fixture-alpha")
  } finally {
    app.dispose()
  }
})

test("leaving Trees cancels its pending first CPU follow-up", async () => {
  const app = mount("en")
  try {
    ;(await app.call(0, "/api/activity")).respond(base)
    await until("first snapshot rendered", () => app.host.querySelectorAll("tbody tr").length === 2)
  } finally {
    app.dispose()
  }
  await Bun.sleep(500)
  expect(app.calls).toHaveLength(1)
})

test("an instance change during the cold follow-up waits for the regular poll", async () => {
  const app = mount("en")
  try {
    ;(await app.call(0, "/api/activity")).respond(base)
    ;(await app.call(1, "/api/activity")).respond({ ...base, instanceID: "monitor-restarted", records: [] })
    await until("replacement snapshot rendered", () => text(app.host).includes("No pipe spawns have been observed"))
    await Bun.sleep(500)
    expect(app.calls).toHaveLength(2)
  } finally {
    app.dispose()
  }
})

for (const labels of cases) {
  test(`footprint displays the server reading and hypothesis (${labels.locale})`, async () => {
    const app = mount(labels.locale)
    const positive = labels.locale === "en" ? "Hypothesis: compatible with logical leak" : "Hipótese: compatível com vazamento lógico"
    const measuredRecord = {
      ...record,
      sampledAt: 2_000,
      footprint: {
        source: "omni.darwin.phys-footprint" as const,
        bytes: 512,
        sampledAt: 1_000,
        hypothesis: "compatible-with-logical-leak" as const,
      },
    }
    const reading = { ...measured, records: [measuredRecord, base.records[1]!] }
    try {
      ;(await app.call(0, "/api/activity")).respond(reading)
      await until("footprint reading", () => app.host.querySelectorAll("tbody tr").length === 2)
      const rows = () => [...app.host.querySelectorAll<HTMLTableRowElement>("tbody tr")]
      const column = [...app.host.querySelectorAll("thead th")].map(text).indexOf("Footprint")
      const footprint = (index: number) => text(rows()[index]!.querySelectorAll("td")[column]!)
      expect(footprint(0)).toContain("512 B")
      expect(footprint(0)).toContain(labels.locale === "en" ? "Previous reading" : "Leitura anterior")
      expect(footprint(0)).not.toContain("omni.darwin.phys-footprint")
      app.host.querySelector<HTMLInputElement>(".activity-technical input")!.click()
      expect(footprint(0)).toContain("omni.darwin.phys-footprint")
      expect(footprint(0)).toContain("2 s")
      expect(footprint(1)).toBe(labels.footprintPending)
      const details = rows()[0]!.querySelector("details")!
      const before = app.calls.length
      details.querySelector("summary")!.click()
      expect(app.calls).toHaveLength(before)
      expect(text(details)).toContain(positive)
      const refresh = [...app.host.querySelectorAll("button")].find((button) => text(button) === labels.refresh)!
      await until("refresh ready", () => !refresh.disabled)
      refresh.click()
      const insufficient = { ...reading, records: [{ ...measuredRecord, footprint: { ...measuredRecord.footprint, hypothesis: "insufficient" as const } }, base.records[1]!] }
      ;(await app.call(before, "/api/activity")).respond(insufficient)
      await until("server insufficient hypothesis", () => text(details).includes(labels.hypothesis))
      expect(app.calls.every((call) => call.request.method === "GET")).toBe(true)
    } finally {
      app.dispose()
    }
  })
}

test("memory ceiling displays only complete watchdog evidence and keeps it separate from footprint", async () => {
  const app = mount("en")
  const event: ActivityMonitor.Record = {
    ...record,
    memoryLimit: { treeId: "supervisor-1", rssBytes: 12_345_678, limitBytes: 10_000_000, sampledAt: 1_765_000_123_456 },
  }
  const reading: ActivityMonitor.Snapshot = {
    ...base,
    records: [event, { ...base.records[1]!, memoryLimit: undefined }],
  }
  try {
    ;(await app.call(0, "/api/activity")).respond(reading)
    await until("memory ceiling rows", () => app.host.querySelectorAll("tbody tr").length === 2)
    const rows = () => [...app.host.querySelectorAll<HTMLTableRowElement>("tbody tr")]
    expect([...app.host.querySelectorAll("thead th")].map(text)).toEqual(["Process", "State", "Owner", "Members", "Footprint"])
    app.host.querySelector<HTMLInputElement>('.activity-technical input')!.click()
    const headings = [...app.host.querySelectorAll("thead th")].map(text)
    const memoryLimit = headings.indexOf("Sum of residents")
    const footprint = headings.indexOf("Footprint")
    expect(memoryLimit).toBeGreaterThanOrEqual(0)
    expect(text(rows()[0]!.querySelectorAll("td")[memoryLimit]!)).toContain("12345678 bytes")
    expect(text(rows()[0]!.querySelectorAll("td")[memoryLimit]!)).toContain("10000000 bytes")
    expect(text(rows()[0]!.querySelectorAll("td")[memoryLimit]!)).toContain("1765000123456 ms")
    expect(text(rows()[0]!.querySelectorAll("td")[memoryLimit]!)).toContain("Omni ceiling accounting")
    expect(text(rows()[1]!.querySelectorAll("td")[memoryLimit]!)).toBe("unread")
    expect(text(rows()[0]!.querySelectorAll("td")[footprint]!)).toBe("Read members to measure")
    expect(text(app.host)).toContain("shared pages are counted once per process")
    expect(app.calls.every((call) => call.request.method === "GET")).toBe(true)
  } finally {
    app.dispose()
  }
})

test("the selected Linux member offers suspend and resume after the manual read", async () => {
  const reads: string[] = []
  const actions: ActivityFreeze.Request[] = []
  const member = "123:456"
  const markID = crypto.randomUUID()
  const phase: { next: ActivityFreeze.State["next"] } = { next: "suspend" }
  const app = mount("en", {
    platform: "desktop",
    os: "linux",
    openExternal() {},
    restart: async () => {},
    notify: async () => {},
    readActivityFreeze: async (url, input) => {
      expect(url).toBe("http://activity.test")
      reads.push(input.recordID)
      return { recordID: input.recordID, treeID: "supervisor-1", member, next: phase.next }
    },
    freezeActivityMember: async (url, request) => {
      expect(url).toBe("http://activity.test")
      actions.push(request)
      phase.next = request.action === "suspend" ? "resume" : "suspend"
      return {
        previewID: crypto.randomUUID(), target: { targetID: request.recordID, generation: "7" },
        treeID: "supervisor-1", member, action: request.action, markID,
        phase: request.action === "suspend" ? "suspended" : "resumed",
      }
    },
  })
  const button = (scope: ParentNode, name: string) => [...scope.querySelectorAll("button")].find((item) => text(item) === name)
  try {
    ;(await app.call(0, "/api/activity")).respond(measured)
    await until("tree rows", () => app.host.querySelectorAll("tbody details").length === 2)
    const [selected, sibling] = app.host.querySelectorAll<HTMLDetailsElement>("tbody details")
    selected!.querySelector("summary")!.click()
    expect(reads).toEqual([])
    expect(button(selected!, "Suspend member…")).toBeUndefined()
    button(selected!.closest("tr")!, "Read members")!.click()
    ;(await app.call(1, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond(inspected)
    await until("selected member ready", () => !!button(selected!, "Suspend member…"))
    expect(reads).toEqual([recordID])
    expect(button(sibling!, "Suspend member…")).toBeUndefined()
    expect(actions).toEqual([])
    button(selected!, "Suspend member…")!.click()
    await until("resume available", () => !!button(selected!, "Resume member…"))
    expect(text(selected!)).toContain("Member suspended by Orchestra.")
    expect(text(sibling!)).not.toContain("Member suspended")
    button(selected!, "Resume member…")!.click()
    await until("resume receipt", () => text(selected!).includes("Orchestra suspension removed."))
    expect(actions).toEqual([{ recordID, action: "suspend" }, { recordID, action: "resume" }])
  } finally {
    app.dispose()
  }
})


test("Trees keeps inactive observations behind an explicit history toggle", async () => {
  const app = mount("en")
  try {
    const historical = { ...record, recordID: "historical", executable: "finished-command", state: "unknown" } as const
    ;(await app.call(0, "/api/activity")).respond({ ...measured, records: [historical, record] })
    await until("active process shown", () => text(app.host).includes("fixture-alpha"))
    expect(text(app.host)).not.toContain("finished-command")
    expect(text(app.host.querySelector("tbody")!)).toContain("PID 123")
    const history = [...app.host.querySelectorAll("label")].find((label) => text(label).includes("Include recent history"))
    expect(history).toBeDefined()
    history!.querySelector("input")!.click()
    expect(text(app.host)).toContain("finished-command")
    expect(app.calls).toHaveLength(1)
  } finally {
    app.dispose()
  }
})

test("Trees distinguishes first read and retry from available inactive history", async () => {
  const labels = cases[0]
  const app = mount(labels.locale)
  try {
    const first = await app.call(0, "/api/activity")
    expect(text(app.host)).toContain(labels.loading)
    first.fail()
    await until("tree read failure with retry", () => text(app.host).includes(labels.retry))
    expect(text(app.host)).toContain("The process snapshot could not be read.")

    ;[...app.host.querySelectorAll("button")].find((button) => text(button) === labels.retry)!.click()
    const retry = await app.call(1, "/api/activity")
    const historical = { ...record, recordID: "historical", executable: "finished-command", state: "unknown" } as const
    retry.respond({ ...measured, records: [historical] })
    await until("inactive history offer", () => text(app.host).includes(labels.recent))
    expect(text(app.host)).toContain("No active Orchestra trees observed.")
    expect(text(app.host)).toContain("Active trees: 0")
    const callsBeforeReveal = app.calls.length
    ;[...app.host.querySelectorAll("button")].find((button) => text(button) === labels.recent)!.click()
    expect(text(app.host)).toContain("finished-command")
    expect(app.calls).toHaveLength(callsBeforeReveal)
  } finally {
    app.dispose()
  }
})

test("a manual member read takes priority over a pending telemetry refresh", async () => {
  const app = mount("en")
  try {
    ;(await app.call(0, "/api/activity")).respond(measured)
    await until("member button rendered", () => [...app.host.querySelectorAll("button")].some((button) => text(button) === "Read members"))
    const button = (name: string) => [...app.host.querySelectorAll("button")].find((item) => text(item) === name)!
    button("Refresh").click()
    const pending = await app.call(1, "/api/activity")
    button("Read members").click()
    const read = await app.call(2, `/api/activity/${encodeURIComponent(recordID)}/inspection`)
    expect(pending.request.signal.aborted).toBe(true)
    read.respond(inspected)
    pending.respond(measured)
    await until("requested member rendered", () => text(app.host).includes("fixture-member"))
  } finally {
    app.dispose()
  }
})

test("a manual inspection without a fresh sample labels old data on the affected row", async () => {
  const app = mount("en")
  const read = (row: Element) => [...row.querySelectorAll("button")].find((item) => text(item) === "Read members")!
  try {
    ;(await app.call(0, "/api/activity")).respond(inspected)
    await until("member buttons rendered", () => app.host.querySelectorAll("tbody button").length === 2)
    const row = app.host.querySelector("tbody tr")!
    const other = row.nextElementSibling!
    read(row).click()
    ;(await app.call(1, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond(inspected)
    await until("inspection outcome rendered", () => text(row).includes("No new member reading"))
    expect(text(row)).toContain("Last recorded members")
    expect(text(other)).not.toContain("No new member reading")
    read(other).click()
    ;(await app.call(2, "/api/activity/other/inspection")).respond({
      ...inspected,
      records: [inspected.records[0]!, { ...base.records[1]!, sampledAt: 2_000, members: [] }],
    })
    await until("second inspection completed", () => text(other).includes("No live members"))
    expect(text(row)).toContain("No new member reading")
  } finally {
    app.dispose()
  }
})

test("a member-name filter keeps the requested row visible until the filter changes", async () => {
  const app = mount("en")
  try {
    ;(await app.call(0, "/api/activity")).respond(inspected)
    await until("member buttons rendered", () => app.host.querySelectorAll("tbody button").length === 2)
    app.setQuery("fixture-member")
    await until("filtered process", () => app.host.querySelectorAll("tbody tr").length === 1)
    const row = app.host.querySelector("tbody tr")!
    ;[...row.querySelectorAll("button")].find((item) => text(item) === "Read members")!.click()
    ;(await app.call(1, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond({
      ...inspected,
      records: [{ ...record, sampledAt: 2_000, members: [], state: "unknown" }, base.records[1]!],
    })
    await until("empty member reading visible", () => text(app.host).includes("No live members"))
    app.setQuery("fixture-beta")
    await until("new filter applied", () => text(app.host).includes("fixture-beta") && !text(app.host).includes("fixture-alpha"))
  } finally {
    app.dispose()
  }
})
