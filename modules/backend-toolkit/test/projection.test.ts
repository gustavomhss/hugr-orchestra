import { describe, expect, test } from "bun:test"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { ENGINES } from "../src/catalog"
import { RUNTIMES } from "../src/runtimes"
import { PACK_REFERENCES, renderDefaults, serializeData } from "../script/projection"
import { readInputs, readSkills } from "../script/generate"

describe("strict data projection", () => {
  test("rejects accessors and toJSON without invoking them", () => {
    let calls = 0
    const getter = Object.defineProperty({}, "value", { enumerable: true, get() { calls++; return 1 } })
    expect(() => serializeData(getter)).toThrow("projection:object-property")
    const array = Object.defineProperty([0], "0", { enumerable: true, get() { calls++; return 1 } })
    expect(() => serializeData(array)).toThrow("projection:array-element")
    expect(() => serializeData({ toJSON() { calls++; return "changed" } })).toThrow("projection:unsupported-value")
    expect(calls).toBe(0)
  })

  test("rejects values that would be lost or changed by JSON", () => {
    for (const value of [undefined, () => 1, Symbol("value"), 1n, NaN, Infinity, -Infinity, -0, new Date(), Object.create(null)])
      expect(() => serializeData(value)).toThrow()
    expect(() => serializeData({ [Symbol("key")]: 1 })).toThrow("projection:symbol-key")
    expect(() => serializeData(Object.defineProperty({}, "hidden", { value: 1 }))).toThrow("projection:object-property")
    expect(() => serializeData(Array(1))).toThrow("projection:array-shape")
    expect(() => serializeData(Object.assign([1], { extra: 2 }))).toThrow("projection:array-shape")
    expect(() => serializeData(Object.defineProperty([1], "hidden", { value: 2 }))).toThrow("projection:array-shape")
  })

  test("rejects cycles but accepts repeated noncyclic data", () => {
    const cycle: { self?: unknown } = {}
    cycle.self = cycle
    expect(() => serializeData(cycle)).toThrow("projection:cycle")
    const shared = { value: "same", list: [1, true, null] }
    expect(() => serializeData({ left: shared, right: shared })).not.toThrow()
  })

  test("computed keys roundtrip as own data without changing the prototype", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "toolkit-projection-"))
    try {
      const value = Object.defineProperty({ first: "a\nb\u2028", last: [1, false, null] }, "__proto__", {
        enumerable: true, value: { preserved: "own-data" },
      })
      const code = serializeData(value)
      expect(code).toContain('["__proto__"]')
      const file = path.join(directory, "data.mjs")
      await writeFile(file, "export default " + code + "\n")
      const loaded = await import(pathToFileURL(file).href)
      expect(Object.getPrototypeOf(loaded.default)).toBe(Object.prototype)
      expect(Object.hasOwn(loaded.default, "__proto__")).toBe(true)
      expect(Reflect.ownKeys(loaded.default)).toEqual(Reflect.ownKeys(value))
      expect(loaded.default).toEqual(value)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  test("keeps shared objects by reference and accepts a future valid catalog entry", async () => {
    const root = path.resolve(import.meta.dir, "../../..")
    const skills = await readSkills(root, await readInputs(root))
    const sharedPacks = Object.fromEntries(PACK_REFERENCES.map((reference) => [reference.id, ENGINES[reference.id]]))
    const input = { engines: ENGINES, runtimes: RUNTIMES, skills, sharedPacks,
      sharedRuntimes: { node: RUNTIMES.node, go: RUNTIMES.go } }
    expect(() => renderDefaults({ ...input, sharedPacks: { ...sharedPacks, actionlint: { ...ENGINES.actionlint } } }))
      .toThrow("projection:shared-pack-identity:actionlint")
    expect(() => renderDefaults({ ...input, sharedRuntimes: { ...input.sharedRuntimes, node: { ...RUNTIMES.node } } }))
      .toThrow("projection:shared-runtime-identity:node")
    expect(() => renderDefaults({ ...input, skills: [...skills, skills[0]] })).toThrow("projection:entry-skills")
    const future = { ...ENGINES, "future-tool": { ...ENGINES.sqlc, id: "future-tool" } }
    const emitted = renderDefaults({ ...input, engines: future })
    const keys = [...emitted.matchAll(/^  \["([^"]+)"\]: (?:pack|sharedPack)\d+,$/gm)].map((match) => match[1])
    expect(keys).toEqual([...Object.keys(ENGINES), "future-tool"])
    expect(emitted).toContain("export const ENTRY_SKILLS = [")
    expect(emitted).toContain("] as const\n")
    expect(emitted).toContain("} satisfies Readonly<Record<string, Pack<EntrySkill>>>")
    expect(emitted).toContain("export const RUNTIMES: Readonly<Record<RuntimeId, Runtime>>")
  })
})
