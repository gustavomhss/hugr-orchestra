import { expect, mock, test } from "bun:test"
import { Orchestra } from "@orchestra/client"
import type { ActivityFreeze } from "@orchestra/schema/activity-freeze"
import type { ActivityMonitor } from "@orchestra/schema/activity-monitor"
import type { ActivityStop } from "@orchestra/schema/activity-stop"
import type { Platform } from "@/context/platform"
import type { ServerConnection } from "@/context/server"
import type { ServerSDK } from "@/context/server-sdk"
import { createComponent, createContext, useContext, type Accessor } from "solid-js"
import { render } from "solid-js/web"
import { isolatedSolid } from "./orchestra/integrations-solid.fixture"

const load = isolatedSolid("activity-stop-linux")
const sdkContext = createContext<Accessor<Pick<ServerSDK, "orchestra" | "ready" | "server">>>()
mock.module(Bun.resolveSync("@/context/server-sdk", import.meta.dir) + "?activity-stop-linux", () => ({
  useServerSDK: () => {
    const sdk = useContext(sdkContext)
    if (!sdk) throw new Error("Activity tree SDK missing")
    return sdk
  },
}))
const serverContext = createContext<ServerConnection.Any>()
mock.module(Bun.resolveSync("@/context/server", import.meta.dir) + "?activity-stop-linux", () => ({
  useServer: () => ({ current: useContext(serverContext) }),
}))
const { ActivityTrees }: typeof import("@/orchestra/chapters/activity/trees") = await load(
  "@/orchestra/chapters/activity/trees",
)
const { LanguageProvider }: typeof import("@/context/language") = await load("@/context/language")
const { PlatformProvider }: typeof import("@/context/platform") = await load("@/context/platform")

const recordID = "opaque/tree id?"
const record: ActivityMonitor.Record = {
  recordID, supervisorID: "supervisor-1", pid: 123, executable: "fixture-alpha", owner: "session-alpha",
  startedAt: 500, state: "alive", inspectionFailed: false,
}
const snapshot: ActivityMonitor.Snapshot = {
  instanceID: "monitor-a", readAt: 3_000, source: "orchestra.omni.ledger", coverage: "server-pipe-spawns",
  retired: 0, records: [record],
  cpu: { source: "node.os.cpus", percent: 50, windowMs: 2_000, sampledAt: 1_000 },
}
const inspected: ActivityMonitor.Snapshot = {
  ...snapshot,
  records: [{ ...record, source: "omni.processes", sampledAt: 1_000,
    members: [{ pid: 123, parentPid: null, name: "fixture-member" }] }],
}
const text = (element: Element) => element.textContent?.trim() ?? ""

async function until(description: string, ready: () => boolean) {
  const deadline = Date.now() + 4_000
  while (!ready() && Date.now() < deadline) await Bun.sleep(10)
  expect(ready(), description).toBe(true)
}

const local: ServerConnection.Any = { type: "sidecar", variant: "base", http: { url: "http://activity.test" } }

function mount(platform: Platform, query = "", selected: ServerConnection.Any = local) {
  const host = document.body.appendChild(document.createElement("div"))
  const calls: { request: Request; respond: (value: ActivityMonitor.Snapshot) => void }[] = []
  const transport = Object.assign((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const response = Promise.withResolvers<Response>()
    calls.push({ request: new Request(input, init), respond: (value) => response.resolve(Response.json(value)) })
    return response.promise
  }, { preconnect: fetch.preconnect })
  const client = { server: selected, ready: Promise.resolve(), orchestra: Orchestra.make({ baseUrl: selected.http.url, fetch: transport }) }
  const sdk = () => client
  const dispose = render(() => createComponent(PlatformProvider, {
    value: platform,
    get children() {
      return createComponent(LanguageProvider, {
        locale: "en",
        get children() {
          return createComponent(sdkContext.Provider, {
            value: sdk,
            get children() {
              return createComponent(serverContext.Provider, {
                value: local,
                get children() { return createComponent(ActivityTrees, { query }) },
              })
            },
          })
        },
      })
    },
  }), host)
  return {
    host,
    async call(index: number, path: string) {
      await until("request " + path, () => calls.length > index)
      const call = calls[index]!
      expect(call.request.method).toBe("GET")
      expect(new URL(call.request.url).pathname).toBe(path)
      expect(call.request.body).toBeNull()
      return call
    },
    dispose() {
      dispose()
      host.remove()
      calls.forEach((call) => call.respond(snapshot))
    },
  }
}

test("Linux Stop appears only after a live unsuspended single-member read", async () => {
  const reads: string[] = []
  const stops: ActivityStop.Request[] = []
  const member = "123:456"
  let next: ActivityFreeze.State["next"] = "suspend"
  const app = mount({
    platform: "desktop", os: "linux", openExternal() {}, restart: async () => {}, notify: async () => {},
    readActivityFreeze: async (_url, input) => {
      reads.push(input.recordID)
      return { recordID: input.recordID, treeID: "supervisor-1", member, next }
    },
    stopActivityTree: async (_url, request) => {
      stops.push(request)
      return { previewID: crypto.randomUUID(), target: { targetID: request.recordID, generation: "7" },
        treeID: "supervisor-1", outcomes: [{ member, state: "exited" }] }
    },
  })
  const button = (scope: ParentNode, name: string) => [...scope.querySelectorAll("button")].find((item) => text(item) === name)
  try {
    ;(await app.call(0, "/api/activity")).respond(snapshot)
    await until("tree row", () => app.host.querySelector("tbody details") !== null)
    const selected = app.host.querySelector<HTMLDetailsElement>("tbody details")!
    selected.querySelector("summary")!.click()
    expect(button(selected, "Stop members…")).toBeUndefined()
    button(selected.closest("tr")!, "Read members")!.click()
    ;(await app.call(1, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond(inspected)
    await until("Stop is available after native control read", () => !!button(selected, "Stop members…"))
    expect(reads).toEqual([recordID])
    expect(stops).toEqual([])

    next = "resume"
    button(selected.closest("tr")!, "Read members")!.click()
    ;(await app.call(2, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond({
      ...inspected,
      records: inspected.records.map((row) => ({ ...row, sampledAt: 1_001 })),
    })
    await until("suspended control read", () => reads.length === 2)
    expect(button(selected, "Stop members…")).toBeUndefined()

    next = "suspend"
    button(selected.closest("tr")!, "Read members")!.click()
    ;(await app.call(3, `/api/activity/${encodeURIComponent(recordID)}/inspection`)).respond({
      ...inspected,
      records: inspected.records.map((row) => ({ ...row, sampledAt: 1_002 })),
    })
    await until("unsuspended control restored", () => !!button(selected, "Stop members…"))
    button(selected, "Stop members…")!.click()
    await until("Stop request", () => stops.length === 1)
    expect(stops).toEqual([{ recordID }])
  } finally {
    app.dispose()
  }
})


test("query Stop sends the search text and reports a refusal", async () => {
  const calls: string[] = []
  const availability = Promise.withResolvers<boolean>()
  const app = mount({
    platform: "desktop", os: "linux", openExternal() {}, restart: async () => {}, notify: async () => {},
    isActivityStopQueryAvailable: (url) => {
      expect(url).toBe("http://activity.test")
      return availability.promise
    },
    stopActivityQuery: async (_url, query) => { calls.push(query); return "refused" },
  }, "fixture-alpha")
  try {
    ;(await app.call(0, "/api/activity")).respond(snapshot)
    const button = () => [...app.host.querySelectorAll("button")].find((item) => text(item) === "Stop matching isolated trees…")
    expect(button()).toBeUndefined()
    availability.resolve(true)
    await until("query Stop enabled", () => button()?.disabled === false)
    button()!.click()
    await until("query refusal", () => calls.length === 1 && app.host.textContent?.includes("cancelled, refused, or unavailable") === true)
    expect(calls).toEqual(["fixture-alpha"])
  } finally {
    app.dispose()
  }
})

test("Linux without a trusted query capability reports it unavailable", async () => {
  const app = mount({ platform: "desktop", os: "linux", openExternal() {}, restart: async () => {}, notify: async () => {} })
  try {
    ;(await app.call(0, "/api/activity")).respond(snapshot)
    await until("unavailable query message", () => app.host.textContent?.includes("Stop by query is unavailable on this installation.") === true)
    expect([...app.host.querySelectorAll("button")].some((button) => text(button) === "Stop matching isolated trees…")).toBe(false)
  } finally {
    app.dispose()
  }
})

test("remote Trees reads cannot offer native Stop through the active local sidecar", async () => {
  const nativeCalls: string[] = []
  const app = mount({
    platform: "desktop", os: "linux", openExternal() {}, restart: async () => {}, notify: async () => {},
    isActivityStopQueryAvailable: async (url) => { nativeCalls.push(url); return true },
    stopActivityQuery: async (url) => { nativeCalls.push(url); return "refused" },
    readActivityFreeze: async (url, input) => {
      nativeCalls.push(url)
      return { recordID: input.recordID, treeID: "supervisor-1", member: "123:456", next: "suspend" }
    },
    stopActivityTree: async (url) => { nativeCalls.push(url); return undefined },
  }, "fixture-alpha", { type: "http", http: { url: "http://remote.test" } })
  const button = (name: string) => [...app.host.querySelectorAll("button")].find((item) => text(item) === name)
  try {
    const initial = await app.call(0, "/api/activity")
    expect(new URL(initial.request.url).hostname).toBe("remote.test")
    initial.respond(snapshot)
    await until("remote process row", () => Boolean(button("Read members")))
    button("Read members")!.click()
    const inspection = await app.call(1, `/api/activity/${encodeURIComponent(recordID)}/inspection`)
    expect(new URL(inspection.request.url).hostname).toBe("remote.test")
    inspection.respond(inspected)
    await until("remote member reading", () => text(app.host).includes("fixture-member"))
    expect(button("Stop members…")).toBeUndefined()
    expect(button("Stop matching isolated trees…")).toBeUndefined()
    expect(nativeCalls).toEqual([])
  } finally {
    app.dispose()
  }
})
