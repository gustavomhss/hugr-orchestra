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

describe("strict legacy config admission", () => {
  it.live("rejects top-level and nested legacy typos without echoing values", () =>
    Effect.gen(function* () {
      for (const text of [
        '{"permission":{"bash":"deny"},"permisssons":"synthetic-private-value"}',
        '{"permission":{"bash":"deny"},"experimental":{"polciies":"synthetic-private-value"}}',
      ]) {
        const result = yield* read(text)
        expect(Exit.isFailure(result)).toBe(true)
        if (Exit.isFailure(result)) {
          const message = Cause.pretty(result.cause)
          expect(message).toContain("unrecognized legacy configuration property")
          expect(message).not.toContain("synthetic-private-value")
        }
      }
    }),
  )

  it.live("accepts and drops standalone retired autoshare", () =>
    Effect.gen(function* () {
      const result = yield* read(JSON.stringify({ autoshare: true }))
      expect(Exit.isSuccess(result)).toBe(true)
      if (Exit.isSuccess(result)) expect(Object.keys(result.value?.info ?? {})).not.toContain("autoshare")
    }),
  )

  it.live("keeps supported current permissions and retired sharing keys during legacy migration", () =>
    Effect.gen(function* () {
      const result = yield* read(JSON.stringify({
        share: "disabled",
        enterprise: { url: "https://example.invalid" },
        permission: { bash: "deny" },
        permissions: [{ action: "read", resource: "*", effect: "ask" }],
      }))
      expect(Exit.isSuccess(result)).toBe(true)
      if (Exit.isSuccess(result)) {
        expect(result.value?.info.permissions).toEqual([
          { action: "bash", resource: "*", effect: "deny" },
          { action: "read", resource: "*", effect: "ask" },
        ])
        expect(Object.keys(result.value?.info ?? {})).not.toContain("share")
        expect(Object.keys(result.value?.info ?? {})).not.toContain("enterprise")
      }
    }),
  )

  it.live("preserves current trusted_projects beside an old-format MCP map", () =>
    Effect.gen(function* () {
      const result = yield* read(JSON.stringify({
        trusted_projects: ["/approved/project"],
        mcp: { repo: { type: "local", command: ["bun", "--version"] } },
      }))
      expect(Exit.isSuccess(result)).toBe(true)
      if (Exit.isSuccess(result)) {
        expect(result.value?.info.trusted_projects).toEqual(["/approved/project"])
        expect(result.value?.info.mcp?.servers?.repo?.type).toBe("local")
      }
    }),
  )

  it.live("preserves the known-field type diagnostic instead of relabeling it as an unknown property", () =>
    Effect.gen(function* () {
      const result = yield* read('{"permission":{"bash":42}}')
      expect(Exit.isFailure(result)).toBe(true)
      if (Exit.isFailure(result)) {
        expect(Cause.pretty(result.cause)).not.toContain("unrecognized legacy configuration property")
      }
    }),
  )
})
