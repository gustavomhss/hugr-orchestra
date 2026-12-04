import { expect, test } from "bun:test"
import { Effect, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { access, mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { publishTerritoryCatalog } from "@orchestra/atlas-boundary"
import { openSurface, prepareWorkspaceOwn } from "@orchestra/atlas-boundary/surface"
import { AbsolutePath } from "@orchestra/schema/schema"
import { AtlasHostPreview, type AtlasHostExecuteInput } from "@orchestra/schema/atlas-host"
import { AtlasHost } from "../src/atlas-host"
import { LayerNode } from "../src/effect/layer-node"
import { AppProcess } from "../src/process"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"

// AT2-ORQ-PUBLISH / AT2-MIG-WRITE: the native producer, host file writer, native readback and durable
// operation store compose here. The isolated fact is advisory; no human ratification or Git publication is claimed.
test("native ownership publication writes its reviewed preview and reopens one historical receipt without replaying the effect", async () => {
  expectSpawn(import.meta.path)
  await using checkout = await tmpdir()
  await using data = await tmpdir()
  await mkdir(path.join(checkout.path, "src/lib"), { recursive: true })
  await writeFile(path.join(checkout.path, "src/lib/value.ts"), "export const value = 42\n")
  await Effect.runPromise(
    Effect.gen(function* () {
      const processes = yield* AppProcess.Service
      const git = (...args: string[]) =>
        processes.run(ChildProcess.make("git", args, { cwd: checkout.path })).pipe(
          Effect.flatMap(AppProcess.requireSuccess),
          Effect.map((result) => result.stdout.toString("utf8").trim()),
        )
      yield* git("init", "-q")
      yield* git("config", "user.name", "Atlas publication fixture")
      yield* git("config", "user.email", "atlas-publication@example.invalid")
      yield* git("config", "commit.gpgsign", "false")
      yield* git("config", "core.autocrlf", "false")
      yield* git("add", "src/lib/value.ts")
      yield* git("commit", "-q", "-m", "publication source fixture")
      const revision = yield* git("rev-parse", "HEAD")
      const binding = {
        data: data.path,
        root: checkout.path,
        projectId: "atlas-publication-fixture",
        accessContextId: "project:atlas-publication-fixture:local-project-read",
        location: { directory: AbsolutePath.make(checkout.path) },
      }
      yield* Effect.promise(() =>
        writeFile(
          path.join(checkout.path, "TERRITORY-CATALOG.json"),
          JSON.stringify(
            publishTerritoryCatalog(binding.projectId, [
              { name: "source", owner: "backend", tier: "T2", globs: ["src/**"] },
            ]),
          ),
        ),
      )
      const surface = openSurface(checkout.path, binding)
      expect(surface.install()).toMatchObject({ installed: true, refusal: null })
      const draft = surface.draft({
        anchor: "src/lib/value.ts",
        slot: "definition",
        claim: "The fixture exports a value.",
      })
      if (draft.state !== "ok" || !draft.ok || !draft.data)
        throw new Error(`Native draft refused: ${JSON.stringify(draft)}`)
      const emitted = surface.emit({ fact: draft.data.draft.fact, at: draft.data.draft.rev })
      if (emitted.state !== "ok" || !emitted.ok || !emitted.data?.emitted || !emitted.data.id)
        throw new Error(`Native advisory admission refused: ${JSON.stringify(emitted)}`)
      const snapshot = surface.snapshot()
      if (snapshot.state !== "ok") throw new Error("Native publication source unavailable")
      expect(snapshot.facts.map((fact) => fact.hash)).toContain(emitted.data.id)
      const forbidden = () => Effect.die(new Error("Own publication must not access or create a Session"))
      const services = {
        atlas: { snapshot: () => Effect.sync(() => surface.snapshot()) },
        agents: { get: () => Effect.succeed(undefined) },
        sessions: { create: forbidden, get: forbidden, messages: forbidden, prompt: forbidden },
      }
      const host = AtlasHost.open(services, binding)
      const prepared = yield* host.prepare({
        kind: "ownership",
        scope: "src",
        expectedManifestId: snapshot.readManifest.manifestId,
      })
      if (prepared.state !== "prepared")
        throw new Error(`Native ownership preparation refused: ${JSON.stringify(prepared)}`)
      expect(prepared.preview).toMatchObject({
        kind: "ownership",
        target: "src",
        member: null,
        manifestId: snapshot.readManifest.manifestId,
        memoryManifestId: null,
      })
      expect(prepared.preview.files.length).toBeGreaterThanOrEqual(5)
      expect(prepared.preview.files.at(-1)?.path).toBe("OWN-SNAPSHOT.json")
      expect(prepared.preview.files.every((file) => file.beforeDigest === null)).toBe(true)
      expect(Schema.decodeUnknownSync(AtlasHostPreview)(prepared.preview)).toEqual(prepared.preview)
      for (const file of prepared.preview.files)
        yield* Effect.promise(async () => {
          await expect(access(path.join(checkout.path, file.path))).rejects.toThrow()
        })
      const request: AtlasHostExecuteInput = {
        operationId: "native-own-publication",
        preparedDigest: prepared.preview.preparedDigest,
        destination: "worktree",
        start: false,
      }
      const published = yield* host.execute(request)
      if (published.state !== "ok")
        throw new Error(`Native publication did not produce a receipt: ${JSON.stringify(published)}`)
      expect(published).toMatchObject({
        state: "ok",
        reconciled: false,
        receipt: {
          operationId: request.operationId,
          preparedDigest: request.preparedDigest,
          kind: "ownership",
          state: "materialized",
          sessionId: null,
          messageId: null,
          started: false,
          reason: null,
          paths: prepared.preview.files.map((file) => file.path),
        },
      })
      for (const file of prepared.preview.files)
        expect(yield* Effect.promise(() => readFile(path.join(checkout.path, file.path), "utf8"))).toBe(file.content)
      const readback = prepareWorkspaceOwn({
        root: checkout.path,
        projectId: binding.projectId,
        scope: "src",
        mode: "context",
      })
      if (readback.state !== "ready") throw new Error(`Native publication readback refused: ${readback.reason}`)
      expect(readback.context.sourceRevision).toBe(revision)
      const units = readback.context.units.map((unit) => unit.unit)
      expect(units).toEqual(expect.arrayContaining(["src", "src/lib", "src/lib/value.ts"]))
      expect(
        readback.context.units.every((unit) => unit.receipt.drillUnits.every((drill) => units.includes(drill))),
      ).toBe(true)
      const selected = readback.context.units.find((unit) => unit.unit === "src")
      expect(selected?.receipt.drillUnits).toContain("src/lib")
      const skill = prepared.preview.files.find((file) => file.path === selected?.path)
      if (!skill) throw new Error("Native Own export omitted its skill")
      expect(selected?.content).toBe(skill.content)
      expect(surface.snapshot().state).toBe("ok")
      expect(yield* git("rev-parse", "HEAD")).toBe(revision)
      expect(yield* host.operation(request.operationId)).toEqual({
        state: "ok",
        request,
        preview: prepared.preview,
        receipt: published.receipt,
      })

      // A completed receipt describes a historical effect. Reopening/reconciling it must not publish again or
      // replace subsequent user edits, even if the current native source is no longer available.
      const edited = `${skill.content}\nLocal edit made after the confirmed publication.\n`
      yield* Effect.promise(() => writeFile(path.join(checkout.path, skill.path), edited))
      const reopened = AtlasHost.open({ ...services, atlas: { snapshot: forbidden } }, binding)
      expect(yield* reopened.operation(request.operationId)).toEqual({
        state: "ok",
        request,
        preview: prepared.preview,
        receipt: published.receipt,
      })
      expect(yield* reopened.execute(request)).toEqual({ ...published, reconciled: true })
      expect((yield* reopened.activity()).receipts).toEqual([published.receipt])
      expect(yield* Effect.promise(() => readFile(path.join(checkout.path, skill.path), "utf8"))).toBe(edited)
    }).pipe(Effect.provide(LayerNode.compile(AppProcess.node)), Effect.scoped),
  )
})
