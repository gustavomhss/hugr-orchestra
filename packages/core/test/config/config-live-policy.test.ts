import path from "path"
import fs from "fs/promises"
import { describe, expect } from "bun:test"
import { Effect, Exit, Layer } from "effect"
import { Config } from "@orchestra/core/config"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { Global } from "@orchestra/core/global"
import { Location } from "@orchestra/core/location"
import { Policy } from "@orchestra/core/policy"
import { AbsolutePath } from "@orchestra/core/schema"
import { location } from "../fixture/location"
import { tmpdir } from "../fixture/tmpdir"
import { testEffect } from "../lib/effect"

const it = testEffect(Layer.empty)

describe("live global config security policy", () => {
  for (const name of ["orchestra.json", "orchestra.jsonc"]) {
    it.live(`refreshes effective policies after same-metadata edits to ${name}`, () =>
      Effect.acquireRelease(
        Effect.promise(() => tmpdir()),
        (tmp) => Effect.promise(() => tmp[Symbol.asyncDispose]()),
      ).pipe(Effect.flatMap((tmp) => Effect.gen(function* () {
        const global = path.join(tmp.path, "global")
        const file = path.join(global, name)
        const initial = JSON.stringify({ experimental: { policies: [{ effect: "deny", action: "provider.use", resource: "openai" }] } })
        const edited = initial.replace("openai", "foobar")
        yield* Effect.promise(async () => {
          await fs.mkdir(global, { recursive: true })
          await fs.writeFile(file, initial)
          await fs.utimes(file, new Date(1700000000000), new Date(1700000000000))
        })
        yield* Effect.gen(function* () {
          const config = yield* Config.Service
          const policy = yield* Policy.Service
          yield* config.entries()
          expect(yield* policy.evaluate("provider.use", "openai", "allow")).toBe("deny")
          expect(yield* policy.evaluate("provider.use", "foobar", "allow")).toBe("allow")

          const before = yield* Effect.promise(() => fs.stat(file))
          const rewrite = (text: string) => Effect.promise(async () => {
            await fs.writeFile(file, text)
            await fs.utimes(file, before.atime, before.mtime)
            const after = await fs.stat(file)
            expect([after.ino, after.size, after.mtimeMs]).toEqual([before.ino, before.size, before.mtimeMs])
          })
          yield* rewrite(edited)
          yield* config.entries()
          expect(yield* policy.evaluate("provider.use", "openai", "allow")).toBe("allow")
          expect(yield* policy.evaluate("provider.use", "foobar", "allow")).toBe("deny")

          yield* rewrite(edited.replace('"deny"', '"oops"'))
          expect(Exit.isFailure(yield* Effect.exit(config.entries()))).toBe(true)

          yield* rewrite(initial)
          yield* config.entries()
          expect(yield* policy.evaluate("provider.use", "openai", "allow")).toBe("deny")
          expect(yield* policy.evaluate("provider.use", "foobar", "allow")).toBe("allow")
          yield* Effect.promise(() => fs.rm(file))
          yield* config.entries()
          expect(yield* policy.evaluate("provider.use", "openai", "allow")).toBe("allow")
        }).pipe(Effect.provide(AppNodeBuilder.build(LayerNode.group([Config.node, Policy.node]), [
          [Location.node, Layer.succeed(Location.Service, Location.Service.of(location({ directory: AbsolutePath.make(tmp.path) })))],
          [Global.node, Global.layerWith({ config: global })],
        ])))
      }))),
    )
  }
})
