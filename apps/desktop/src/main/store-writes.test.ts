import { expect, test } from "bun:test"
import { createStoreWriteBuffer } from "./store-writes"

function recordingStores() {
  const files = new Map<string, Record<string, string>>()
  const writes: string[] = []
  const open = (name: string) => ({
    set(entries: Record<string, string>) {
      writes.push(name)
      files.set(name, { ...files.get(name), ...entries })
    },
  })
  return { files, writes, open }
}

test("desktop store writes: many quick sets become one write and the final value persists", async () => {
  const stores = recordingStores()
  const buffer = createStoreWriteBuffer(stores.open, 10)
  for (let i = 0; i < 200; i++) buffer.set("a.dat", "key", `value-${i}`)
  buffer.set("a.dat", "other", "x")
  expect(stores.writes).toEqual([])
  await Bun.sleep(60)
  expect(stores.writes).toEqual(["a.dat"])
  expect(stores.files.get("a.dat")).toEqual({ key: "value-199", other: "x" })
})

test("desktop store writes: flush applies a store immediately and a quit flush keeps the last write", async () => {
  const stores = recordingStores()
  const buffer = createStoreWriteBuffer(stores.open, 10_000)
  buffer.set("a.dat", "k", "1")
  buffer.set("b.dat", "k", "2")
  buffer.flush("a.dat")
  expect(stores.files.get("a.dat")).toEqual({ k: "1" })
  expect(stores.files.has("b.dat")).toBe(false)
  buffer.set("b.dat", "k", "last")
  buffer.flush()
  expect(stores.files.get("b.dat")).toEqual({ k: "last" })
  // Nothing is left to write once everything is flushed.
  buffer.flush()
  expect(stores.writes).toEqual(["a.dat", "b.dat"])
  await Bun.sleep(20)
  expect(stores.writes).toEqual(["a.dat", "b.dat"])
})

test("desktop store writes: a key named __proto__ stays a plain entry", () => {
  const stores = recordingStores()
  const buffer = createStoreWriteBuffer(stores.open, 10_000)
  buffer.set("a.dat", "__proto__", "v")
  buffer.flush()
  expect(Object.keys(stores.files.get("a.dat") ?? {})).toEqual(["__proto__"])
})

test("desktop store writes: acknowledgement waits for the file write", async () => {
  const stores = recordingStores()
  const buffer = createStoreWriteBuffer(stores.open, 10_000)
  let acknowledged = false
  const saved = buffer.set("a.dat", "key", "saved").then(() => { acknowledged = true })
  await Promise.resolve()
  expect(acknowledged).toBe(false)
  buffer.flush()
  await saved
  expect(acknowledged).toBe(true)
  expect(stores.files.get("a.dat")).toEqual({ key: "saved" })
})

test("desktop store writes: a failed file rejects its writes without losing other stores", async () => {
  const stores = recordingStores()
  const buffer = createStoreWriteBuffer((name) => name === "bad.dat" ? {
    set() { throw new Error("disk full") },
  } : stores.open(name), 10_000)
  const failed = buffer.set("bad.dat", "key", "lost")
  // Attach the handler before flushing; Bun's .rejects matcher waits for settlement immediately.
  const rejected = failed.catch((error: unknown) => error)
  const saved = buffer.set("good.dat", "key", "kept")
  expect(() => buffer.flush()).toThrow("Failed to write desktop stores")
  expect(await rejected).toMatchObject({ message: "disk full" })
  await saved
  expect(stores.files.get("good.dat")).toEqual({ key: "kept" })
  expect(stores.files.has("bad.dat")).toBe(false)
})
