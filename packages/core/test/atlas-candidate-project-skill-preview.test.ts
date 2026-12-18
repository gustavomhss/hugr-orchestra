import fs from "node:fs/promises"
import path from "node:path"
import { createHash } from "node:crypto"
import { expect } from "bun:test"
import { Effect, Layer } from "effect"
import { AppNodeBuilder } from "@orchestra/core/effect/app-node-builder"
import { LayerNode } from "@orchestra/core/effect/layer-node"
import { FSUtil } from "@orchestra/core/fs-util"
import { AbsolutePath } from "@orchestra/core/schema"
import { SkillV2 } from "@orchestra/core/skill"
import { SkillDiscovery } from "@orchestra/core/skill/discovery"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const discovery = Layer.succeed(SkillDiscovery.Service, SkillDiscovery.Service.of({
  pull: () => Effect.die(new Error("Remote skill discovery forbidden in preview")),
}))
const it = testEffect(AppNodeBuilder.build(LayerNode.group([SkillV2.node, FSUtil.node]),
  [[SkillDiscovery.node, discovery]]))
const cases = [
  ["cli", "apps/cli", "f9f2ff5b91ecca69f8302b6e29b05b609fd89f27"],
  ["schema", "packages/schema", "dca11103a6979e0bcc3f2dc7c06303f1242dfdd1"],
  ["server", "packages/server", "4727d5806efb01ca98eb7eefdf1bdcc1795206ab"],
  ["glm", "modules/engine-adapters/glm", "0caf5da57707117f6c977299c81a4bb95e0c8ce3"],
  ["relay", "modules/relay", "693255c8aa6b1db83aaf038b21879e172e12d7c5"],
  ["omni", "native/omni/bindings/node", "de184f24e4b0ab87eef7d768e3f64dd2ea1dff00"],
] as const
const digest = (bytes: Uint8Array) => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex")
const base = new URL("../../../docs/atlas-ownership/candidates/", import.meta.url)

it.live("loads exact candidate bodies only via an explicitly scoped ordinary skill registry", () =>
  Effect.acquireRelease(
    Effect.promise(() => tmpdir()),
    tmp => Effect.promise(() => tmp[Symbol.asyncDispose]()),
  ).pipe(Effect.flatMap(tmp => Effect.gen(function* () {
    const skill = yield* SkillV2.Service
    expect(yield* skill.sources()).toEqual([])
    expect(yield* skill.catalog()).toEqual([])
    const root = yield* Effect.promise(() => fs.realpath(tmp.path))
    const directory = path.join(root, ".agents", "skills")
    const bodies = yield* Effect.promise(async () => {
      const verified = []
      for (const [id, unit, expected] of cases) {
        const bytes = await fs.readFile(new URL(unit + "/skill-draft.md", base))
        expect(digest(bytes)).toBe(expected)
        // Comparator control only: this does not represent loader integrity enforcement.
        expect(digest(Buffer.concat([bytes, Buffer.from("altered")]))).not.toBe(expected)
        verified.push({ name: "atlas-candidate-preview-" + id, bytes, expected })
      }
      // Start mutations only after every pin passed. Each write is settled before
      // moving on, so acquireRelease cleanup cannot race against a pending write.
      await fs.mkdir(path.join(root, ".agents"), { mode: 0o700 })
      await fs.mkdir(directory, { mode: 0o700 })
      for (const {name, bytes} of verified) {
        const folder = path.join(directory, name)
        await fs.mkdir(folder, { mode: 0o700 })
        const header = Buffer.from(`---\nname: ${name}\ndescription: Disposable repository review preview\ninternal: true\n---\n`)
        await fs.writeFile(path.join(folder, "SKILL.md"), Buffer.concat([header, bytes]), { flag: "wx", mode: 0o600 })
      }
      return verified.map(({ name, expected }) => ({name, expected}))
    })
    for (const { name } of bodies) expect(yield* skill.get(name)).toBeUndefined()
    yield* skill.transform(editor => editor.source({ type:"directory", path:AbsolutePath.make(directory) }))
    expect((yield* skill.sources()).length).toBe(1)
    expect((yield* skill.catalog()).map(x => x.name).sort()).toEqual(bodies.map(x => x.name).sort())
    for (const { name, expected } of bodies) {
      const loaded = yield* skill.get(name)
      expect(loaded?.internal).toBe(true)
      expect(loaded?.location).toBe(path.join(directory, name, "SKILL.md"))
      expect(digest(Buffer.from(loaded?.content ?? ""))).toBe(expected)
    }
  }))),
)
