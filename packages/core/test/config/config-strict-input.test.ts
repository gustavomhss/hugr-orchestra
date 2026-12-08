import path from "path"
import fs from "fs/promises"
import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { Config } from "@orchestra/core/config"
import { FSUtil } from "@orchestra/core/fs-util"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { tmpdir } from "../fixture/tmpdir"
import { testEffect } from "../lib/effect"

const it = testEffect(Layer.empty)
const read = (text: string) => Effect.acquireUseRelease(
  Effect.promise(() => tmpdir()),
  (tmp) => Effect.gen(function* () {
    const file = path.join(tmp.path, "orchestra.jsonc")
    yield* Effect.promise(() => fs.writeFile(file, text))
    return yield* Config.readDocument(file).pipe(Effect.either)
  }),
  (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
).pipe(Effect.provide(LayerNode.compile(FSUtil.node)))

describe("strict config admission", () => {
  it.live("rejects current top-level and nested unknown settings without echoing values", () =>
    Effect.gen(function* () {
      for (const text of [
        '{"permissons":"synthetic-private-value"}',
        '{"experimental":{"polciies":"synthetic-private-value"}}',
        '{"permissions":[{"action":"bash","resource":"*","effect":"deny","extra":"synthetic-private-value"}]}',
      ]) {
        const result = yield* read(text)
        expect(result._tag).toBe("Left")
        if (result._tag === "Left") {
          expect(result.left.message).toContain("unrecognized configuration property")
          expect(result.left.message).not.toContain("synthetic-private-value")
        }
      }
    }),
  )
  it.live("rejects duplicates even when escaped or in nested records", () =>
    Effect.gen(function* () {
      for (const text of [
        '{"permissions":[],"permissions":[]}',
        '{"experimental":{"policies":[],"policies":[]}}',
        '{"providers":{"custom":{"request":{"body":{"a":1,"\\u0061":2}}}}}',
        '{"snapshot":false,"snapshot":true}',
      ]) {
        const result = yield* read(text)
        expect(result._tag).toBe("Left")
        if (result._tag === "Left") expect(result.left.message).toContain("duplicate configuration properties")
      }
    }),
  )
  it.live("keeps valid JSONC and explicitly extensible provider request fields", () =>
    Effect.gen(function* () {
      const result = yield* read('/* config */ {"providers":{"custom":{"request":{"body":{"vendor_option":true,}}}},}')
      expect(result._tag).toBe("Right")
      if (result._tag === "Right") expect(result.right?.info.providers?.custom?.request?.body).toEqual({ vendor_option: true })
    }),
  )
  it.live("validates current permission rules embedded in a legacy config", () =>
    Effect.gen(function* () {
      const valid = yield* read('{"permission":{"bash":"deny"},"permissions":[{"action":"read","resource":"*","effect":"ask"}]}')
      expect(valid._tag).toBe("Right")
      if (valid._tag === "Right") expect(valid.right?.info.permissions).toEqual([
        { action: "bash", resource: "*", effect: "deny" },
        { action: "read", resource: "*", effect: "ask" },
      ])
      for (const text of [
        '{"permission":{"bash":"deny"},"permissions":"allow"}',
        '{"permission":{"bash":"deny"},"permissions":[{"action":"read","resource":"*","effect":"ask","extra":true}]}',
      ]) expect((yield* read(text))._tag).toBe("Left")
    }),
  )
})
