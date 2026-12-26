import fs from "node:fs/promises"
import path from "node:path"
import { describe, expect } from "bun:test"
import { Effect, Layer, Schema } from "effect"
import { LocationMutation } from "@orchestra/core/location-mutation"
import { call, nativeText, receipt, RetainedPage, sessionID, withTools } from "./fixture/read-tool"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"
import { settleTool } from "./lib/tool"

const it = testEffect(Layer.empty)

describe("read source authorization and acquisition", () => {
  it.live("requires a fresh read for a file created while consent is pending", () =>
    withTools(({ root, registry, controls }) => Effect.gen(function* () {
      const fixture = "new.txt"
      controls.duringPermission = (request) => request.action === "read" && request.resources.includes(fixture)
        ? Effect.promise(() => fs.writeFile(path.join(root, fixture), "newly created fixture"))
        : Effect.void
      const changed = yield* settleTool(registry, call({ path: fixture }, "source-created-during-consent"))
      expect(changed.result.type).toBe("error")
      expect(String(changed.result.value)).toContain("The source identity or kind changed")
      expect(changed.output?.structured).toBeUndefined()

      controls.duringPermission = undefined
      const stable = yield* settleTool(registry, call({ path: fixture }, "source-created-stable"))
      expect(nativeText(stable)).toContain("newly created fixture")
    })),
  )

  it.live("binds ordinary, structural, directory and format reads to the source approved for this invocation", () =>
    withTools(({ root, registry, controls }) => Effect.gen(function* () {
      const mutation = yield* LocationMutation.Service
      for (const fixture of [
        { path: "plain.txt", content: "original text", select: undefined },
        { path: "structured.json", content: '{"value":"original text"}', select: { pointer: "/value" } },
        { path: "table.csv", content: "value\noriginal text\n", select: { rows: { from: 1 } } },
        { path: "directory", content: undefined, select: undefined },
      ]) {
        const file = path.join(root, fixture.path)
        const replacement = file + ".replacement"
        yield* Effect.promise(async () => {
          if (fixture.content !== undefined) {
            await fs.writeFile(file, fixture.content)
            await fs.writeFile(replacement, fixture.content)
            return
          }
          await fs.mkdir(file)
          await fs.mkdir(replacement)
          await fs.writeFile(path.join(file, "original.txt"), "original text")
          await fs.writeFile(path.join(replacement, "replacement.txt"), "replacement text")
        })
        const input = { path: fixture.path, ...(fixture.select ? { select: fixture.select } : {}) }
        const stable = yield* settleTool(registry, call(input, "stable-" + fixture.path))
        expect(stable.result.type).not.toBe("error")
        const physical = (entry: string) => fs.stat(entry, { bigint: true }).then((info) => {
          const type: "File" | "Directory" | undefined = info.isFile() ? "File" : info.isDirectory() ? "Directory" : undefined
          if (type === undefined) throw new Error("Expected a real fixture file or directory")
          return { type, dev: info.dev, ino: info.ino, birthtimeNs: info.birthtimeNs }
        })
        const coordinates = ({ type, dev, ino }: Awaited<ReturnType<typeof physical>>) => ({ type, dev, ino })
        const [approvedIdentity, replacementIdentity] = yield* Effect.promise(() =>
          Promise.all([physical(file), physical(replacement)]))
        expect(approvedIdentity.ino).not.toBe(0n)
        expect(replacementIdentity.ino).not.toBe(0n)
        expect(approvedIdentity.type).toBe(fixture.content === undefined ? "Directory" : "File")
        expect(replacementIdentity.type).toBe(approvedIdentity.type)
        expect([approvedIdentity.dev, approvedIdentity.ino]).not.toEqual([replacementIdentity.dev, replacementIdentity.ino])
        let callbacks = 0
        let renamed = false
        controls.duringPermission = (request) => request.action === "read" && request.resources.includes(fixture.path)
          ? Effect.promise(async () => {
              callbacks++
              await fs.rename(file, file + ".previous")
              await fs.rename(replacement, file)
              renamed = true
            })
          : Effect.void
        const changed = yield* settleTool(registry, call(input, "changed-" + fixture.path))
        expect(changed.result.type).toBe("error")
        expect(String(changed.result.value)).toContain("The source identity or kind changed")
        expect(callbacks).toBe(1)
        expect(renamed).toBe(true)
        const [currentIdentity, previousIdentity] = yield* Effect.promise(() =>
          Promise.all([physical(file), physical(file + ".previous")]))
        // The new name keeps the replacement's actual device, inode and
        // kind even if Windows transfers the original filename's birthtime.
        expect(coordinates(currentIdentity)).toEqual(coordinates(replacementIdentity))
        expect(coordinates(previousIdentity)).toEqual(coordinates(approvedIdentity))
        const current = yield* mutation.resolve({ path: fixture.path, kind: "directory" })
        const previous = yield* mutation.resolve({ path: fixture.path + ".previous", kind: "directory" })
        expect(current.identity).toEqual(currentIdentity)
        expect(previous.identity).toEqual(previousIdentity)
        expect(LocationMutation.sameIdentity(approvedIdentity, current.identity)).toBe(false)
        controls.duringPermission = undefined
      }
    })),
  )

  it.live("authorizes a stable directory alias by its physical target", () =>
    withTools(({ root, registry, requests }) => Effect.gen(function* () {
      const physical = path.join(root, "physical")
      yield* Effect.promise(async () => {
        await fs.mkdir(physical)
        await fs.writeFile(path.join(physical, "fixture.txt"), "canonical fixture")
        await fs.symlink(physical, path.join(root, "alias"), process.platform === "win32" ? "junction" : "dir")
      })
      const result = yield* settleTool(registry, call({ path: "alias/fixture.txt" }, "directory-alias"))
      expect(nativeText(result)).toContain("canonical fixture")
      expect(requests.at(-1)).toMatchObject({ action: "read", resources: ["physical/fixture.txt"] })
    })),
  )

  it.live("keeps external and source consent distinct for a directory alias and a prepared page", () =>
    withTools(({ root, registry, requests, controls, reads }) =>
      Effect.acquireUseRelease(Effect.promise(() => tmpdir()), (external) => Effect.gen(function* () {
        const file = path.join(external.path, "pages.txt")
        yield* Effect.promise(async () => {
          await fs.writeFile(file, "first fixture\nsecond fixture")
          await fs.symlink(external.path, path.join(root, "alias"), process.platform === "win32" ? "junction" : "dir")
        })
        const canonical = yield* Effect.promise(() => fs.realpath(file))
        const aliased = yield* settleTool(registry, call({ path: "alias/pages.txt" }, "unapproved-alias"))
        expect(aliased.result.type).toBe("error")
        expect(aliased.output).toBeUndefined()
        expect(requests).toHaveLength(0)

        controls.denyExternal = /.*/
        const blocked = yield* settleTool(registry, call({ path: file }, "external-refused"))
        expect(blocked.result.type).toBe("error")
        expect(blocked.output).toBeUndefined()
        expect(requests.map((request) => request.action)).toEqual(["external_directory"])
        expect(yield* reads.unchanged(sessionID, canonical)).toBeUndefined()

        controls.denyExternal = undefined
        controls.denyRead = true
        const denied = yield* settleTool(registry, call({ path: file }, "file-refused"))
        expect(denied.result.type).toBe("error")
        expect(denied.output).toBeUndefined()
        expect(requests.slice(-2).map((request) => request.action)).toEqual(["external_directory", "read"])
        expect(yield* reads.unchanged(sessionID, canonical)).toBeUndefined()

        controls.denyRead = false
        const first = yield* settleTool(registry, call({ path: file, limit: 1 }, "external-page"))
        expect(nativeText(first)).toContain("first fixture")
        expect(yield* reads.unchanged(sessionID, canonical)).toBeDefined()
        const ref = receipt(first).next!.ref
        controls.denyExternal = /.*/
        const refused = yield* settleTool(registry, call({ ref }, "external-page-refused"))
        expect(refused.result.type).toBe("error")
        expect(refused.output).toBeUndefined()
        expect(String(refused.result.value)).not.toContain("second fixture")
        expect(requests.at(-1)?.action).toBe("external_directory")
        controls.denyExternal = undefined
        const second = yield* settleTool(registry, call({ ref }, "external-page-allowed"))
        expect(nativeText(second)).toContain("second fixture")
      }), (external) => Effect.promise(() => external[Symbol.asyncDispose]()))),
  )

  it.live("rechecks retained recovery across consent while preserving the acquired bytes", () =>
    withTools(({ root, registry, controls }) => Effect.gen(function* () {
      const source = path.join(root, "retained.csv")
      yield* Effect.promise(() => fs.writeFile(source, "value\n" + "original row\n".repeat(80)))
      const first = yield* settleTool(registry, call({ path: "retained.csv", select: { rows: { from: 1, to: 80 } } }, "retain-consent"))
      const replay = receipt(first).replay
      if (!replay) throw new Error("Expected retained rendering")
      controls.duringPermission = (request) => request.action === "read"
        ? Effect.promise(async () => {
            await fs.rename(source, source + ".previous")
            await fs.writeFile(source, "value\nreplacement row\n")
          })
        : Effect.void
      const changed = yield* settleTool(registry, call({ ref: replay.ref }, "retained-source-changed"))
      expect(changed.result.type).toBe("error")
      expect(String(changed.result.value)).toContain("The source identity or kind changed")
      expect(changed.output?.structured).toBeUndefined()
      controls.duringPermission = undefined

      const recovered = yield* settleTool(registry, call({ ref: replay.ref }, "retained-source-stable"))
      const fragment = Schema.decodeUnknownSync(RetainedPage)(recovered.output?.structured)
      expect(fragment.content).toContain("original row")
      expect(fragment.content).not.toContain("replacement row")
    }), { shrinkAtBound: { callID: "retain-consent", limits: { maxLines: 2, maxBytes: 768 } } }),
  )
})
