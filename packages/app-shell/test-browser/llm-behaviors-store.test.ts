import { describe, expect, test } from "bun:test"
import { defaultBehaviorState, type LlmBehavior } from "../src/utils/llm-behaviors"
import { llmBehaviors } from "../src/utils/llm-behaviors-store"
import { pathKey } from "../src/utils/path-key"
import { PersistTesting } from "../src/utils/persist"
import { ServerScope } from "../src/utils/server-scope"

const KEY = "workspace:orchestra-llm-behaviors"
const caveman = (patch: Partial<LlmBehavior>) => ({ ...defaultBehaviorState().behaviors[0]!, ...patch })

// Desktop storage answers asynchronously, like the Electron IPC store.
function desktop(
  read: (name: string, key: string) => Promise<string | null>,
  write: () => Promise<void> = async () => {},
) {
  const writes: { name: string; key: string; value: string }[] = []
  return {
    writes,
    platform: {
      platform: "desktop" as const,
      openExternal: () => {},
      restart: async () => {},
      notify: async () => {},
      storage: (name = "default") => ({
        getItem: (key: string) => read(name, key),
        setItem: async (key: string, value: string) => {
          writes.push({ name, key, value })
          await write()
        },
        removeItem: async () => {},
      }),
    },
  }
}

function saved(directory: string, behaviors: LlmBehavior[]) {
  const name = PersistTesting.workspaceStorage(pathKey(directory))
  return async (storage: string, key: string) =>
    storage === name && key === KEY ? JSON.stringify({ behaviors }) : null
}

async function settled(store: ReturnType<typeof llmBehaviors>) {
  while (store.loading()) await Bun.sleep(0)
}

describe("profile LLM behavior store", () => {
  test("the page loads its profile's saved behaviors and persists changes", async () => {
    const stub = desktop(saved("/repo/a", [caveman({ enabled: true, intensity: "ultra" })]))
    const page = llmBehaviors(stub.platform, ServerScope.local, "/repo/a")
    await settled(page)
    expect(page.behaviors()[0]).toMatchObject({ enabled: true, intensity: "ultra" })
    expect(llmBehaviors(stub.platform, ServerScope.local, "/repo/a/")).toBe(page)

    await page.update([caveman({ enabled: false })])
    expect(stub.writes.at(-1)).toMatchObject({ name: PersistTesting.workspaceStorage(pathKey("/repo/a")), key: KEY })
    expect(page.behaviors()[0]?.enabled).toBe(false)
  })

  test("profiles on another directory or server keep their own behaviors", async () => {
    const stub = desktop(saved("/repo/b", [caveman({ enabled: true })]))
    const open = async (scope: ServerScope, directory: string) => {
      const store = llmBehaviors(stub.platform, scope, directory)
      await settled(store)
      return store.behaviors()[0]?.enabled
    }
    expect(await open(ServerScope.local, "/repo/b")).toBe(true)
    expect(await open(ServerScope.local, "/repo/b-other")).toBe(false)
    expect(
      await open(
        ServerScope.fromServerKey("http://remote:4096" as Parameters<typeof ServerScope.fromServerKey>[0]),
        "/repo/b",
      ),
    ).toBe(false)
  })

  test("a storage read that fails is not a saved default set", async () => {
    const stub = desktop(async () => {
      throw new Error("storage unavailable")
    })
    const store = llmBehaviors(stub.platform, ServerScope.local, "/repo/c")
    await settled(store)
    expect(store.failed()).toBe(true)
    await expect(store.update([caveman({ enabled: true })])).rejects.toThrow("not ready")
    expect(stub.writes).toEqual([])
  })

  test("an unresolved read blocks writes and retry recovers the saved catalog", async () => {
    const first = Promise.withResolvers<string | null>()
    const read = saved("/repo/retry", [caveman({ enabled: true, intensity: "ultra" })])
    let attempt = 0
    const stub = desktop((name, key) => (++attempt === 1 ? first.promise : read(name, key)))
    const store = llmBehaviors(stub.platform, ServerScope.local, "/repo/retry")
    await expect(store.update([])).rejects.toThrow("not ready")
    expect(stub.writes).toEqual([])
    first.reject(new Error("disk temporarily unavailable"))
    await settled(store)
    expect(store.failed()).toBe(true)
    await store.retry()
    expect(store.failed()).toBe(false)
    expect(store.behaviors()[0]).toMatchObject({ enabled: true, intensity: "ultra" })
    expect(stub.writes).toEqual([])
  })

  test("a write is published only after acknowledgement and failed writes preserve the catalog", async () => {
    const acknowledgment = Promise.withResolvers<void>()
    const stub = desktop(saved("/repo/ack", [caveman({ enabled: false })]), () => acknowledgment.promise)
    const store = llmBehaviors(stub.platform, ServerScope.local, "/repo/ack")
    await settled(store)
    const saving = store.update([caveman({ enabled: true })])
    expect(store.pending()).toBe(true)
    expect(store.behaviors()[0]?.enabled).toBe(false)
    await expect(store.update([])).rejects.toThrow("not ready")
    acknowledgment.resolve()
    await saving
    expect(store.pending()).toBe(false)
    expect(store.behaviors()[0]?.enabled).toBe(true)

    const failing = desktop(saved("/repo/write-fails", [caveman({ enabled: false })]), async () => {
      throw new Error("disk full")
    })
    const previous = llmBehaviors(failing.platform, ServerScope.local, "/repo/write-fails")
    await settled(previous)
    await expect(previous.update([caveman({ enabled: true })])).rejects.toThrow("disk full")
    expect(previous.pending()).toBe(false)
    expect(previous.behaviors()[0]?.enabled).toBe(false)
  })

  test("malformed saved data is preserved and cannot be replaced by a default catalog", async () => {
    const stub = desktop(async () => '{"behaviors":[{"invalid":true}]}')
    const store = llmBehaviors(stub.platform, ServerScope.local, "/repo/invalid")
    await settled(store)
    expect(store.failed()).toBe(true)
    await expect(store.update([])).rejects.toThrow("not ready")
    expect(stub.writes).toEqual([])
  })
})
