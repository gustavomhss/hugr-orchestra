import { expect, mock, test } from "bun:test"
import { Orchestra } from "@orchestra/client"
import type { ActivityFreeze } from "@orchestra/schema/activity-freeze"
import type { ActivityStop } from "@orchestra/schema/activity-stop"
import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import type { Platform } from "@/context/platform"
import type { ServerConnection } from "@/context/server"
import type { Locale } from "@/context/language"
import type { ServerSDK } from "@/context/server-sdk"
import { createComponent, createContext, useContext, type Accessor } from "solid-js"
import { render } from "solid-js/web"
import { isolatedSolid } from "./orchestra/integrations-solid.fixture"

const load = isolatedSolid("activity-tree-telemetry")
const sdkContext = createContext<Accessor<Pick<ServerSDK, "orchestra" | "ready">>>()
mock.module(Bun.resolveSync("@/context/server-sdk", import.meta.dir) + "?activity-tree-telemetry", () => ({
  useServerSDK: () => {
    const sdk = useContext(sdkContext)
    if (!sdk) throw new Error("Activity tree SDK missing")
    return sdk
  },
}))
const serverContext = createContext<ServerConnection.Any>()
mock.module(Bun.resolveSync("@/context/server", import.meta.dir) + "?activity-tree-telemetry", () => ({
  useServer: () => ({ current: useContext(serverContext) }),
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
  const calls: { request: Request; respond: (value: ActivityMonitor.Snapshot) => void }[] = []
  const polling = { startedAt: 0 }
  const transport = Object.assign(
    (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const request = new Request(input, init)
      const response = Promise.withResolvers<Response>()
      calls.push({ request, respond: (value) => response.resolve(Response.json(value)) })
      if (polling.startedAt && request.method === "GET" && new URL(request.url).pathname === "/api/activity") {
        response.resolve(Response.json({ ...inspected, readAt: 3_000 + Date.now() - polling.startedAt }))
      }
      return response.promise
    },
    { preconnect: fetch.preconnect },
  )
  const client = { ready: Promise.resolve(), orchestra: Orchestra.make({ baseUrl: "http://activity.test", fetch: transport }) }
  const sdk = () => client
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
              get children() {
                return createComponent(serverContext.Provider, {
                  value: platform ? { type: "sidecar", variant: "base", http: { url: "http://activity.test" } } : undefined,
                  get children() { return createComponent(ActivityTrees, { query: "" }) },
                })
              },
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
    startPolling() { polling.startedAt = Date.now() },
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
  { locale: "en", age: "Age", cpu: "Host CPU · non-idle time", unread: "unread", hypothesis: "Hypothesis: insufficient", reachability: "Reachability: unread", read: "Read members", refresh: "Refresh", window: "Window 2.0 s", pressure: "Machine memory pressure is unread." },
  { locale: "br", age: "Idade", cpu: "CPU da máquina · tempo não ocioso", unread: "não lido", hypothesis: "Hipótese: insuficiente", reachability: "Alcançabilidade: não lido", read: "Ler membros", refresh: "Atualizar", window: "Janela 2.0 s", pressure: "Pressão de memória da máquina não foi lida." },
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
      first.respond(base)
      await until("unread tree rows", () => app.host.querySelectorAll("tbody tr").length === 2)
      const rows = () => [...app.host.querySelectorAll<HTMLTableRowElement>("tbody tr")]
      const footprint = () => {
        const headings = [...app.host.querySelectorAll("thead th")].map(text)
        return text(rows()[0]!.querySelectorAll("td")[headings.indexOf("Footprint")]!)
      }
      expect(footprint()).toBe(labels.unread)
      expect(text(app.host.querySelector(".activity-cpu")!)).toContain(labels.unread)
      const refresh = [...app.host.querySelectorAll("button")].find((button) => text(button) === labels.refresh)!
      await until("refresh ready", () => !refresh.disabled)
      refresh.click()
      ;(await app.call(1, "/api/activity")).respond(measured)
      await until("host CPU", () => text(app.host.querySelector(".activity-cpu")!).includes("50.0%"))
      expect(text(app.host.querySelector(".activity-cpu")!)).toContain("node.os.cpus")
      expect(text(app.host.querySelector(".activity-cpu")!)).toContain(labels.window)
      expect(text(app.host.querySelector(".activity-cpu")!)).toMatch(/\b2 s\b/)
      expect(footprint()).toBe(labels.unread)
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

      const read = [...details[0]!.querySelectorAll("button")].find((button) => text(button) === labels.read)!
      read.click()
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
      expect(footprint()).toBe(labels.unread)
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
    const reading = { ...base, records: [measuredRecord, base.records[1]!] }
    try {
      ;(await app.call(0, "/api/activity")).respond(reading)
      await until("footprint reading", () => app.host.querySelectorAll("tbody tr").length === 2)
      const rows = () => [...app.host.querySelectorAll<HTMLTableRowElement>("tbody tr")]
      const column = [...app.host.querySelectorAll("thead th")].map(text).indexOf("Footprint")
      const footprint = (index: number) => text(rows()[index]!.querySelectorAll("td")[column]!)
      expect(footprint(0)).toContain("512 B")
      expect(footprint(0)).toContain("omni.darwin.phys-footprint")
      expect(footprint(0)).toContain("2 s")
      expect(footprint(1)).toBe(labels.unread)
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
    const headings = [...app.host.querySelectorAll("thead th")].map(text)
    const memoryLimit = headings.indexOf("Sum of residents")
    const footprint = headings.indexOf("Footprint")
    expect(memoryLimit).toBeGreaterThanOrEqual(0)
    expect(text(rows()[0]!.querySelectorAll("td")[memoryLimit]!)).toContain("12345678 bytes")
    expect(text(rows()[0]!.querySelectorAll("td")[memoryLimit]!)).toContain("10000000 bytes")
    expect(text(rows()[0]!.querySelectorAll("td")[memoryLimit]!)).toContain("1765000123456 ms")
    expect(text(rows()[0]!.querySelectorAll("td")[memoryLimit]!)).toContain("Omni ceiling accounting")
    expect(text(rows()[1]!.querySelectorAll("td")[memoryLimit]!)).toBe("unread")
    expect(text(rows()[0]!.querySelectorAll("td")[footprint]!)).toBe("unread")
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
    ;(await app.call(0, "/api/activity")).respond(base)
    await until("tree rows", () => app.host.querySelectorAll("details").length === 2)
    const [selected, sibling] = app.host.querySelectorAll<HTMLDetailsElement>("tbody details")
    selected!.querySelector("summary")!.click()
    expect(reads).toEqual([])
    expect(button(selected!, "Suspend member…")).toBeUndefined()
    button(selected!, "Read members")!.click()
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

test("Linux Stop appears only after a live unsuspended single-member read", async () => {
  const reads: string[] = []
  const stops: ActivityStop.Request[] = []
  const member = "123:456"
  let next: ActivityFreeze.State["next"] = "suspend"
  const app = mount("en", {
    platform: "desktop", os: "linux", openExternal() {}, restart: async () => {}, notify: async () => {},
    readActivityFreeze: async (_url, input) => {
      reads.push(input.recordID)
      return { recordID: input.recordID, treeID: "supervisor-1", member, next }
    },
    stopActivityTree: async (_url, request) => {
      stops.push(request)
      return {
        previewID: crypto.randomUUID(), target: { targetID: request.recordID, generation: "7" },
        treeID: "supervisor-1", outcomes: [{ member, state: "exited" }],
      }
    },
  })
  const button = (scope: ParentNode, name: string) => [...scope.querySelectorAll("button")].find((item) => text(item) === name)
  try {
    ;(await app.call(0, "/api/activity")).respond(base)
    await until("tree rows", () => app.host.querySelectorAll("details").length === 2)
    const [selected] = app.host.querySelectorAll<HTMLDetailsElement>("tbody details")
    selected!.querySelector("summary")!.click()
    expect(button(selected!, "Stop members")).toBeUndefined()
    button(selected!, "Read members")!.click()
    ;(await app.call(1, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond(inspected)
    await until("live member read", () => reads.length === 1)
    await until("Stop is available after native control read", () => !!button(selected!, "Stop members"))
    expect(stops).toEqual([])

    next = "resume"
    button(selected!, "Read members")!.click()
    ;(await app.call(2, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond(inspected)
    await until("suspended member read", () => reads.length === 2)
    expect(button(selected!, "Stop members")).toBeUndefined()

    next = "suspend"
    button(selected!, "Read members")!.click()
    ;(await app.call(3, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond(inspected)
    await until("unsuspended control restored", () => !!button(selected!, "Stop members"))
    button(selected!, "Stop members")!.click()
    await until("confirmed stop request", () => stops.length === 1)
    expect(stops).toEqual([{ recordID }])
  } finally {
    app.dispose()
  }
})
