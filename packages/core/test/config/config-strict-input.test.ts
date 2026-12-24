import path from "path"
import fs from "fs/promises"
import { describe, expect } from "bun:test"
import { Cause, Effect, Exit, Layer } from "effect"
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
    return yield* Config.readDocument(file).pipe(Effect.exit)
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
        expect(Exit.isFailure(result)).toBe(true)
        if (Exit.isFailure(result)) {
          expect(Cause.pretty(result.cause)).toContain("unrecognized configuration property")
          expect(Cause.pretty(result.cause)).not.toContain("synthetic-private-value")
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
        expect(Exit.isFailure(result)).toBe(true)
        if (Exit.isFailure(result)) expect(Cause.pretty(result.cause)).toContain("duplicate configuration properties")
      }
    }),
  )
  it.live("accepts Rivet and legacy Continuity aliases through the real current config reader", () =>
    Effect.gen(function* () {
      for (const [text, fields] of [
        ['{"rivet":{"enabled":false,"trigger":0.5}}', { rivet: { enabled: false, trigger: 0.5 } }],
        ['{"continuity":{"enabled":false,"trigger":0.5}}', { continuity: { enabled: false, trigger: 0.5 } }],
        ['{"rivet":{},"continuity":{"enabled":true,"trigger":0.4}}', { rivet: {}, continuity: { enabled: true, trigger: 0.4 } }],
        // Conflicting values are valid settings, resolved fail-closed by the single strategy.
        ['{"rivet":{"enabled":true},"continuity":{"enabled":false}}', { rivet: { enabled: true }, continuity: { enabled: false } }],
        // Preserve the existing legacy migration path and property.
        ['{"permission":{"bash":"deny"},"continuity":{"enabled":false,"trigger":0.5}}', { continuity: { enabled: false, trigger: 0.5 } }],
        ['{"permission":{"bash":"deny"},"rivet":{"enabled":false,"trigger":0.5}}', { rivet: { enabled: false, trigger: 0.5 } }],
        ['{"permission":{"bash":"deny"},"continuity":{"enabled":false},"rivet":{"enabled":false}}',
          { continuity: { enabled: false }, rivet: { enabled: false } }],
        ['{"permission":{"bash":"deny"},"continuity":{"enabled":false},"rivet":{"enabled":true}}',
          { continuity: { enabled: false }, rivet: { enabled: true } }],
        ['{"snapshot":false,"rivet":{"trigger":0.5}}', { rivet: { trigger: 0.5 }, snapshots: false }],
      ] as const) {
        const parsed = yield* read(text)
        expect(Exit.isSuccess(parsed)).toBe(true)
        if (Exit.isSuccess(parsed)) expect(parsed.value?.info).toMatchObject(fields)
      }
    }),
  )
  it.live("rejects host decision mode, invalid alias settings and duplicate alias properties", () =>
    Effect.gen(function* () {
      for (const text of [
        '{"rivet":{"decision_context":"facts"}}',
        '{"continuity":{"decision_context":"facts"}}',
        '{"rivet":{"mode":"facts"}}',
        '{"rivet_decision_context":"facts"}',
      ]) {
        const parsed = yield* read(text)
        expect(Exit.isFailure(parsed)).toBe(true)
        if (Exit.isFailure(parsed)) expect(Cause.pretty(parsed.cause)).toContain("unrecognized configuration property")
      }
      for (const text of [
        '{"rivet":{"enabled":"false"}}', '{"rivet":{"trigger":"0.5"}}', '{"rivet":null}',
      ]) expect(Exit.isFailure(yield* read(text))).toBe(true)
      for (const text of [
        '{"rivet":{},"rivet":{}}', '{"rivet":{"enabled":false,"enabled":true}}',
        '{"rivet":{"trigger":0.4,"trigger":0.5}}', '{"continuity":{},"continuity":{}}',
      ]) {
        const parsed = yield* read(text)
        expect(Exit.isFailure(parsed)).toBe(true)
        if (Exit.isFailure(parsed)) expect(Cause.pretty(parsed.cause)).toContain("duplicate configuration properties")
      }
    }),
  )
  it.live("legacy admission keeps Rivet closed to project host mode and duplicate keys", () =>
    Effect.gen(function* () {
      for (const text of [
        '{"permission":{"bash":"deny"},"rivet":{"decision_context":"facts"}}',
        '{"snapshot":false,"rivet":{"mode":"facts"}}',
        '{"permission":{"bash":"deny"},"rivet_decision_context":"facts"}',
      ]) {
        const parsed = yield* read(text)
        expect(Exit.isFailure(parsed)).toBe(true)
        if (Exit.isFailure(parsed)) expect(Cause.pretty(parsed.cause)).toContain("unrecognized legacy configuration property")
      }
      for (const text of [
        '{"permission":{"bash":"deny"},"rivet":{"enabled":"false"}}',
        '{"snapshot":false,"rivet":{"trigger":"0.5"}}',
      ]) expect(Exit.isFailure(yield* read(text))).toBe(true)
      for (const text of [
        '{"permission":{"bash":"deny"},"rivet":{},"rivet":{}}',
        '{"snapshot":false,"rivet":{"enabled":true,"enabled":false}}',
      ]) {
        const parsed = yield* read(text)
        expect(Exit.isFailure(parsed)).toBe(true)
        if (Exit.isFailure(parsed)) expect(Cause.pretty(parsed.cause)).toContain("duplicate configuration properties")
      }
    }),
  )
  it.live("keeps valid JSONC and explicitly extensible provider request fields", () =>
    Effect.gen(function* () {
      const result = yield* read('/* config */ {"providers":{"custom":{"request":{"body":{"vendor_option":true,}}}},}')
      expect(Exit.isSuccess(result)).toBe(true)
      if (Exit.isSuccess(result)) expect(result.value?.info.providers?.custom?.request?.body).toEqual({ vendor_option: true })
    }),
  )
  it.live("accepts retired sharing keys for compatibility without making them effective", () =>
    Effect.gen(function* () {
      const valid = yield* read('{"share":"disabled","enterprise":{"url":"https://example.invalid"},"permissions":[{"action":"bash","resource":"*","effect":"deny"}]}')
      expect(Exit.isSuccess(valid)).toBe(true)
      if (Exit.isSuccess(valid)) {
        expect(Object.keys(valid.value?.info ?? {})).not.toContain("share")
        expect(Object.keys(valid.value?.info ?? {})).not.toContain("enterprise")
        expect(valid.value?.info.permissions).toEqual([{ action: "bash", resource: "*", effect: "deny" }])
      }
      expect(Exit.isFailure(yield* read('{"share":"disabled","permissons":[]}'))).toBe(true)
    }),
  )
  it.live("validates current permission rules embedded in a legacy config", () =>
    Effect.gen(function* () {
      const valid = yield* read('{"permission":{"bash":"deny"},"permissions":[{"action":"read","resource":"*","effect":"ask"}]}')
      expect(Exit.isSuccess(valid)).toBe(true)
      if (Exit.isSuccess(valid)) expect(valid.value?.info.permissions).toEqual([
        { action: "bash", resource: "*", effect: "deny" },
        { action: "read", resource: "*", effect: "ask" },
      ])
      for (const text of [
        '{"permission":{"bash":"deny"},"permissions":"allow"}',
        '{"permission":{"bash":"deny"},"permissions":[{"action":"read","resource":"*","effect":"ask","extra":true}]}',
      ]) expect(Exit.isFailure(yield* read(text))).toBe(true)
    }),
  )
})
