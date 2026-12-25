import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { openSurface } from "../src/generated/surface.js"
import { adapterWitness, buildFoldApi, event, lines, parityCorpus, rule } from "./fixture/memory-fold-cost"

// These full-witness hashes were independently captured from the exact pre-change adapter and canonical
// boundary at f37a07c70070a1b6672dbad986ad775ed712fe70 using the same deterministic synthetic corpus.
// In addition to semantic digests, the JSON preimage retains event order, sequence and object enumeration order.
const baseline = {
  first: "e7803c1e8ed38a457b7a17055addbfa3dfe377884cd57dcde61b693e9577a3f3",
  changed: "678fd3c8e0890628d7e698cbbb02e2c72ebfd325cc5b081100b75f613b3a7db7",
  manifest: "7dab29c102f0b9374017c80ee3577fb420b6bb56ff00eed3607f790b813c9f69",
  observation: "2bad3dd6b3e1638d304154d98835c42bccf9f25ff95808096ed40f71cde35aba",
  memory: "f4906b6d3ad6ca9d3a0652b8da9431966170a98865ca94fbcf47973f81255a11",
  changedManifest: "15c6f86fc3d0b8adaec87cd6a4d6a3fa972a4be4f64c3e4538f0d63404f8863a",
}
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex")

test("global Memory fold retains the pre-change event set, ordering, manifest, diagnostics and invalidation", async () => {
  const fixture = realpathSync(mkdtempSync(join(tmpdir(), "atlas-fold-parity-")))
  try {
    const api = await buildFoldApi(fixture)
    const root = join(fixture, "repo")
    mkdirSync(root)
    const input = parityCorpus(api, root)
    const surface = openSurface(root, { projectId: "synthetic-fold", accessContextId: "synthetic-fold-read" })
    const witness = () => {
      const adapter = adapterWitness(api, root)
      const snapshot = surface.snapshot()
      if (snapshot.state !== "ok") throw new Error(snapshot.state)
      return { adapter, surface: { manifest: snapshot.readManifest, operation: snapshot.readOperation,
        memory: snapshot.memory, orientation: snapshot.orientation } }
    }
    const first = witness()
    const retained = JSON.stringify(first)
    expect(first.adapter.events).toEqual(input.ordered)
    expect(first.adapter.events.map((item) => item.seq)).toEqual([7, 8, 9, 9, 9, 9])
    expect(first.adapter.keys).toEqual(["2", "10", "backend", "alpha"])
    expect(Object.getPrototypeOf(first.adapter.memory.memory)).toBe(Object.prototype)
    expect(Object.getOwnPropertyDescriptor(first.adapter.memory.memory, "backend")).toMatchObject({
      enumerable: true, configurable: true, writable: true,
    })
    expect(first.adapter.memory.memory.backend?.map((record) => record.text)).toEqual(["legacy authority", "native tie", "receipt only tie"])
    expect(first.adapter.rejected).toBe(4)
    expect(first.adapter.unreadable).toBe(true)
    expect(first.adapter.orientation).toMatchObject({ rejected: 1, unreadable: false,
      orientation: [{ seq: 4, channel: "state" }, { seq: 0, channel: "milestone" }] })
    expect(first.surface.manifest.memory).toMatchObject({ digest: baseline.memory, rejected: 5, unreadable: true,
      eventIds: input.ordered.map((item) => item.id) })
    expect(first.surface.manifest.consistency.limitations).toContain("memory-or-orientation-records-rejected")
    expect(first.surface.manifest.consistency.limitations).toContain("memory-or-orientation-unreadable")
    expect(first.surface.manifest.manifestId).toBe(baseline.manifest)
    expect(first.surface.manifest.observationDigest).toBe(baseline.observation)
    expect(digest(first)).toBe(baseline.first)
    expect(digest(witness())).toBe(baseline.first)

    // First-seen sequence survives duplicate raw/receipt identities; an invalid kernel shape remains
    // the historic appender no-op, while a bad key/parse and completely unreadable file are distinct.
    const legacy = api.createDurableLog(input.legacyPath).read()
    expect([...legacy.log.values()]).toEqual([input.ordered[2]!])
    expect(legacy.rejected).toBe(2)
    expect(legacy.unreadable).toBeUndefined()
    const missing = api.createDurableLog(input.shard("absent")).read()
    expect(missing).toEqual({ log: new Map(), rejected: 0 })
    const unreadable = api.createDurableLog(input.shard("unreadable")).read()
    expect(unreadable).toEqual({ log: new Map(), rejected: 1, unreadable: true })

    const unrelated = event(api, rule("unrelated", "changed unrelated historical record"), 12)
    lines(input.shard("unrelated"), unrelated)
    const changed = witness()
    expect(changed.adapter.events).toEqual([...input.ordered, unrelated])
    expect(changed.surface.manifest.code).toEqual(first.surface.manifest.code)
    expect(changed.surface.manifest.manifestId).toBe(baseline.changedManifest)
    expect(changed.surface.operation.cacheKey).not.toBe(first.surface.operation.cacheKey)
    expect(digest(changed)).toBe(baseline.changed)
    expect(JSON.stringify(first)).toBe(retained)

    // Preserve the prior inherited owner-key refusal, not a new accepted owner or a prototype write.
    const prototype = Reflect.ownKeys(Object.prototype)
    for (const owner of ["__proto__", "constructor", "toString"]) {
      const special = join(fixture, `special-${owner}`)
      lines(join(special, ".atlas/memory.jsonl"), event(api, rule(owner, "synthetic special owner"), 1))
      expect(() => api.readMemoryState(special)).toThrow(TypeError)
      expect(Reflect.ownKeys(Object.prototype)).toEqual(prototype)
    }
  } finally { rmSync(fixture, { recursive: true, force: true }) }
})
