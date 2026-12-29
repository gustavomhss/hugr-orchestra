import { YAML } from "bun"
import { describe, expect, test } from "bun:test"
import path from "node:path"
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises"
import { createHash, randomUUID } from "node:crypto"
import { Effect, Option, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { AppProcess } from "../src/process"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(AppProcess.node))
const Step = Schema.Struct({
  name: Schema.optional(Schema.String),
  id: Schema.optional(Schema.String),
  shell: Schema.optional(Schema.String),
  if: Schema.optional(Schema.String),
  run: Schema.optional(Schema.String),
  uses: Schema.optional(Schema.String),
  env: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  with: Schema.optional(Schema.Record(Schema.String, Schema.String)),
})
const Action = Schema.Struct({
  runs: Schema.Struct({ using: Schema.Literal("composite"), steps: Schema.Array(Step) }),
})
// Fixed hash isolates architecture semantics. GitHub owns hashFiles; this test does not implement it.
const hash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
const runners = ["Linux", "macOS", "Windows"].flatMap((os) => ["X64", "ARM64"].map((arch) => ({ os, arch })))

describe("setup-bun cache architecture repair", () => {
  test("shared cache publication belongs only to cache-warm and release/qualification seeding stays test-only", async () => {
    const steps = await loadSteps()
    const inputs = requireStep(steps, "id", "inputs")
    expect(inputs.env?.WARM_DEV_CACHE).toBe("${{ github.ref == 'refs/heads/dev' && (github.event_name == 'push' || github.event_name == 'workflow_dispatch') && github.workflow_ref == format('{0}/.github/workflows/cache-warm.yml@refs/heads/dev', github.repository) }}")
    expect(inputs.env?.RELEASE_TESTS).toBe("${{ runner.os == 'Windows' && github.event_name == 'workflow_dispatch' && github.workflow_ref == format('{0}/.github/workflows/test.yml@{1}', github.repository, github.ref) && startsWith(github.ref, 'refs/heads/release-') }}")
    expect(inputs.run).toContain("process.env.RELEASE_TESTS === 'true' ? 'test-only-' : ''")
    expect(inputs.run).toContain("warm-dev-cache=${process.env.WARM_DEV_CACHE}")
    expect(inputs.run).toContain("release-test=${process.env.RELEASE_TESTS}")
    expect(inputs.run).toContain("qualificationCachePrefix({ role, scope, job: process.env.QUALIFICATION_JOB,")
    expect(inputs.run).toContain("qualification-cache-seed=${role === 'seed'}")
    expect(inputs.run).toContain("qualification-cache-required=${role === 'require'}")
    const requireCache = requireStep(steps, "name", "Require exact current-run Windows dependency cache")
    expect(requireCache.if).toBe("steps.inputs.outputs.qualification-cache-required == 'true' && steps.modules-cache.outputs.cache-hit != 'true'")
    expect(requireCache.run).toContain("exit 1")
    const saves = steps.filter((step) => step.uses?.startsWith("actions/cache/save@"))
    expect(saves.map((step) => step.name)).toEqual(["Save Bun dependencies", "Save node_modules"])
    expect(saves[0]!.if).toBe("runner.os != 'Windows' && steps.modules-cache.outputs.cache-hit != 'true' && steps.bun-cache.outputs.cache-hit != 'true' && steps.inputs.outputs.warm-dev-cache == 'true'")
    expect(saves[1]!.if).toBe([
      "inputs.allow-lockfile-update != 'true'",
      "(inputs.install-flags == '' || inputs.install-flags == '--frozen-lockfile')",
      "steps.modules-cache.outputs.cache-hit != 'true'",
      "(steps.inputs.outputs.warm-dev-cache == 'true' || (steps.inputs.outputs.release-test == 'true' && inputs.seed-release-tests == 'true' && github.job == 'omni') || steps.inputs.outputs.qualification-cache-seed == 'true')",
    ].join(" && "))
  })

  it.live("Omni checks dispatch expectations before checkout and accepts only the event head for PR proofs", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const app = yield* AppProcess.Service
      const sha = "a".repeat(40)
      for (const file of ["omni", "omni-artifacts"]) {
        const source = yield* Effect.promise(() => Bun.file(new URL(`../../../.github/workflows/${file}.yml`, import.meta.url)).text())
        const workflow = YAML.parse(source) as { jobs: Record<string, { steps: { name: string; run?: string }[] }> }
        for (const job of Object.values(workflow.jobs)) {
          const guard = job.steps[0]!
          const script = text(guard.run, "SOURCE_CHECK_MISSING")
          const native = guard.name === "Require an immutable native qualification source"
          const run = (ref: string, pull = false) => app.run(ChildProcess.make(bash(), ["--noprofile", "--norc", "-e", "-c", script], {
            env: {
              ...process.env, REQUESTED_REF: ref, HUGR_PROOF_HEAD: ref, PACK: "true",
              SOURCE_SHA: sha, GITHUB_SHA: pull ? "c".repeat(40) : sha,
              GITHUB_REF: "refs/heads/dev", GITHUB_REF_NAME: "dev", GITHUB_EVENT_NAME: pull ? "pull_request" : "workflow_dispatch",
            },
          }))
          expect((yield* run(sha)).exitCode).toBe(0)
          expect((yield* run("b".repeat(40))).exitCode).not.toBe(0)
          expect((yield* run("dev")).exitCode === 0).toBe(!native)
          expect((yield* run("")).exitCode === 0).toBe(!native)
          if (!native && file === "omni-artifacts") {
            expect((yield* run(sha, true)).exitCode).toBe(0)
            expect((yield* run("c".repeat(40), true)).exitCode).not.toBe(0)
          }
        }
      }
    }),
    30_000,
  )

  it.live("real YAML Bash outputs isolate architectures and restore/save share those outputs", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const steps = yield* Effect.promise(loadSteps)
      const keys = requireStep(steps, "id", "keys")
      expect(keys.shell).toBe("bash")
      const bunRestore = requireStep(steps, "id", "bun-cache")
      const modulesRestore = requireStep(steps, "id", "modules-cache")
      const bunSave = requireStep(steps, "name", "Save Bun dependencies")
      const modulesSave = requireStep(steps, "name", "Save node_modules")
      ;[bunRestore, modulesRestore].forEach((step) => {
        expect(text(step.uses, "CACHE_RESTORE_USES_MISSING")).toStartWith("actions/cache/restore@")
        expect(steps.indexOf(keys)).toBeLessThan(steps.indexOf(step))
      })
      ;[bunSave, modulesSave].forEach((step) =>
        expect(text(step.uses, "CACHE_SAVE_USES_MISSING")).toStartWith("actions/cache/save@"),
      )
      expect(bunRestore.with?.key).toBe("${{ steps.keys.outputs.bun }}")
      expect(bunSave.with?.key).toBe(bunRestore.with?.key)
      expect(modulesRestore.with?.key).toBe("${{ steps.keys.outputs.modules }}")
      expect(modulesSave.with?.key).toBe(modulesRestore.with?.key)
      expect(modulesRestore.with?.["restore-keys"]).toBeUndefined()
      expect(modulesSave.with?.path).toBe(modulesRestore.with?.path)
      const paths = text(modulesRestore.with?.path, "CACHE_MODULE_PATHS_MISSING").trim().split(/\r?\n/)
      ;["packages/*/node_modules", "packages/*/*/node_modules", "modules/*/node_modules", "modules/*/*/node_modules", "tooling/*/node_modules"]
        .forEach((pattern) => expect(paths).toContain(pattern))

      const rows = yield* Effect.all(
        runners.map((runner) => runEmitter(text(keys.run, "CACHE_KEY_SCRIPT_MISSING"), runner)),
        { concurrency: 1 },
      )
      expect(architectureCollisions(rows)).toEqual([])
      rows.forEach((row) => {
        expect(row.outputs).toEqual({
          bun: `${row.os}-${row.arch}-bun-v4-${hash}`,
          modules: `${row.os}-${row.arch}-modules-v5-${hash}`,
        })
        const prefixes = expand(text(bunRestore.with?.["restore-keys"], "BUN_RESTORE_PREFIX_MISSING"), row)
          .trim()
          .split(/\r?\n/)
          .map((line) => line.trim())
        expect(prefixes).toEqual([`${row.os}-${row.arch}-bun-v4-`])
        prefixes.forEach((prefix) => {
          expect(row.outputs.bun.startsWith(prefix)).toBe(true)
          rows
            .filter((other) => other.arch !== row.arch)
            .forEach((other) => {
              expect(other.outputs.bun.startsWith(prefix)).toBe(false)
            })
        })
      })
    }),
  )

  it.live("same collision oracle rejects the old OS-only Bash emitter", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      // Original emitter is the regression control, executed by the same Bash path as the parsed action.
      const legacy = `echo "bun=\${{ runner.os }}-bun-v2-\${{ hashFiles('bun.lock') }}" >> "$GITHUB_OUTPUT"
echo "modules=\${{ runner.os }}-modules-v1-\${{ hashFiles('bun.lock', 'patches/**', 'package.json') }}" >> "$GITHUB_OUTPUT"`
      const rows = yield* Effect.all(runners.map((runner) => runEmitter(legacy, runner)), { concurrency: 1 })
      expect(architectureCollisions(rows)).toEqual([
        "CACHE_ARCH_COLLISION bun: Linux/X64 and Linux/ARM64",
        "CACHE_ARCH_COLLISION modules: Linux/X64 and Linux/ARM64",
        "CACHE_ARCH_COLLISION bun: macOS/X64 and macOS/ARM64",
        "CACHE_ARCH_COLLISION modules: macOS/X64 and macOS/ARM64",
        "CACHE_ARCH_COLLISION bun: Windows/X64 and Windows/ARM64",
        "CACHE_ARCH_COLLISION modules: Windows/X64 and Windows/ARM64",
      ])
    }),
  )

  it.live("the checked-out repository satisfies the real read-only lock preflight", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const app = yield* AppProcess.Service
      const root = path.resolve(import.meta.dir, "../../..")
      const before = yield* Effect.promise(() => Promise.all(["package.json", "bun.lock"].map((file) => Bun.file(path.join(root, file)).text())))
      const steps = yield* Effect.promise(loadSteps)
      const preflight = text(requireStep(steps, "name", "Validate dependency manifests against lockfile").run, "LOCK_PREFLIGHT_MISSING")
      const result = yield* app.run(ChildProcess.make(bash(), ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", preflight], { cwd: root }))
      expect(result.exitCode, `${result.stdout}${result.stderr}`).toBe(0)
      expect(yield* Effect.promise(() => Promise.all(["package.json", "bun.lock"].map((file) => Bun.file(path.join(root, file)).text())))).toEqual(before)
    }),
  )

  it.live("the real warm and cold action commands reject unrecorded root and workspace edges without rewriting the lock", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const app = yield* AppProcess.Service
      const directory = yield* Effect.acquireRelease(Effect.promise(tmpdir), (directory) => Effect.promise(() => directory[Symbol.asyncDispose]()))
      const manifest = { name: "frozen-fixture", private: true, workspaces: ["packages/*"], dependencies: { "@fixture/a": "workspace:*" } }
      const workspace = { name: "@fixture/a", version: "1.0.0" }
      yield* Effect.promise(async () => {
        await writeFile(path.join(directory.path, "package.json"), JSON.stringify(manifest))
        for (const name of ["a", "b"]) {
          await mkdir(path.join(directory.path, "packages", name), { recursive: true })
          await writeFile(path.join(directory.path, "packages", name, "package.json"), JSON.stringify({ name: `@fixture/${name}`, version: "1.0.0" }))
        }
        await mkdir(path.join(directory.path, "packages/script/src"), { recursive: true })
        await copyFile(new URL("../../script/src/ci-install-lock.ts", import.meta.url), path.join(directory.path, "packages/script/src/ci-install-lock.ts"))
      })
      yield* app.run(ChildProcess.make(process.execPath, ["install", "--ignore-scripts"], { cwd: directory.path })).pipe(Effect.flatMap(AppProcess.requireSuccess))
      const lock = yield* Effect.promise(() => Bun.file(path.join(directory.path, "bun.lock")).text())
      const steps = yield* Effect.promise(loadSteps)
      const validation = requireStep(steps, "name", "Validate dependency manifests against lockfile")
      expect(validation.if).toBe("inputs.allow-lockfile-update != 'true'")
      expect(steps.indexOf(validation)).toBeLessThan(steps.indexOf(requireStep(steps, "id", "modules-cache")))
      expect(steps.indexOf(validation)).toBeLessThan(steps.indexOf(requireStep(steps, "name", "Install dependencies")))
      const preflight = text(validation.run, "LOCK_PREFLIGHT_MISSING")
      const warm = text(requireStep(steps, "name", "Validate the lockfile on an installed-tree hit").run, "WARM_VALIDATION_MISSING")
      const cold = text(requireStep(steps, "name", "Install dependencies").run, "COLD_INSTALL_MISSING").replaceAll("${{ inputs.install-flags }}", "")
      const run = (script: string) => app.run(ChildProcess.make(bash(), ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", script], {
        cwd: directory.path, env: { ...process.env, RUNNER_OS: "Linux", ALLOW_LOCKFILE_UPDATE: "false" },
      }))
      for (const edit of [
        { file: "package.json", content: { ...manifest, dependencies: { ...manifest.dependencies, "@fixture/b": "workspace:*" } } },
        { file: "packages/a/package.json", content: { ...workspace, devDependencies: { "@fixture/b": "workspace:*" } } },
      ]) {
        // Execute both real success paths first. A cache miss must materialize the
        // declared workspace; a check that always fails cannot satisfy this oracle.
        const warmControl = yield* run(`${preflight}\n${warm}`)
        expect(warmControl.exitCode, `${warmControl.stdout}${warmControl.stderr}`).toBe(0)
        yield* Effect.promise(() => rm(path.join(directory.path, "node_modules"), { recursive: true, force: true }))
        const coldControl = yield* run(`${preflight}\n${cold}`)
        expect(coldControl.exitCode, `${coldControl.stdout}${coldControl.stderr}`).toBe(0)
        expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, "node_modules/@fixture/a/package.json")).exists())).toBe(true)
        expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, "bun.lock")).text())).toBe(lock)

        // Both packages were already resolved. Bun frozen alone can accept this
        // new edge, but the repository's stricter manifest/lock contract cannot.
        const changed = JSON.stringify(edit.content)
        yield* Effect.promise(() => writeFile(path.join(directory.path, edit.file), changed))
        const hit = yield* run(`${preflight}\n${warm}`)
        expect(hit.exitCode, `${hit.stdout}${hit.stderr}`).not.toBe(0)
        expect(`${hit.stdout}${hit.stderr}`).toContain("FROZEN_LOCKFILE_MANIFEST_MISMATCH")
        expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, "bun.lock")).text())).toBe(lock)
        expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, edit.file)).text())).toBe(changed)
        yield* Effect.promise(() => rm(path.join(directory.path, "node_modules"), { recursive: true, force: true }))
        const miss = yield* run(`${preflight}\n${cold}`)
        expect(miss.exitCode, `${miss.stdout}${miss.stderr}`).not.toBe(0)
        expect(`${miss.stdout}${miss.stderr}`).toContain("FROZEN_LOCKFILE_MANIFEST_MISMATCH")
        expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, "bun.lock")).text())).toBe(lock)
        expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, edit.file)).text())).toBe(changed)
        expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, "node_modules/@fixture/a/package.json")).exists())).toBe(false)
        yield* Effect.promise(async () => {
          await writeFile(path.join(directory.path, "package.json"), JSON.stringify(manifest))
          await writeFile(path.join(directory.path, "packages/a/package.json"), JSON.stringify(workspace))
        })
      }

      // Closure is checked as well as existing rows: a newly globbed workspace
      // must not be silently resolved by the installer from an old lockfile.
      yield* Effect.promise(async () => {
        await mkdir(path.join(directory.path, "packages/c"), { recursive: true })
        await writeFile(path.join(directory.path, "packages/c/package.json"), JSON.stringify({ name: "@fixture/c", version: "1.0.0" }))
      })
      const added = yield* run(`${preflight}\n${cold}`)
      expect(added.exitCode, `${added.stdout}${added.stderr}`).not.toBe(0)
      expect(`${added.stdout}${added.stderr}`).toContain("FROZEN_LOCKFILE_WORKSPACES_MISMATCH")
      expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, "bun.lock")).text())).toBe(lock)
    }),
  )

  it.live("real Bun retains used patches, omits unused patches, and frozen actions reject changed or unrecorded patch references", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const app = yield* AppProcess.Service
      const directory = yield* Effect.acquireRelease(Effect.promise(tmpdir), (directory) => Effect.promise(() => directory[Symbol.asyncDispose]()))
      const name = `@lock-fixture/patch-${randomUUID()}`
      const used = `${name}@1.0.0`
      const unused = `@lock-fixture/unused-${randomUUID()}@9.9.9`
      const original = 'module.exports = "before";\n'
      const patched = 'module.exports = "after";\n'
      const archive = yield* Effect.promise(() => new Bun.Archive({
        "package/package.json": JSON.stringify({ name, version: "1.0.0", main: "index.js" }),
        "package/index.js": original,
      }, { compress: "gzip" }).blob())
      const integrity = yield* Effect.promise(async () => `sha512-${createHash("sha512").update(new Uint8Array(await archive.arrayBuffer())).digest("base64")}`)
      const requests: string[] = []
      const server = yield* Effect.acquireRelease(Effect.sync(() => Bun.serve({
        hostname: "127.0.0.1", port: 0,
        fetch(request) {
          const url = new URL(request.url)
          requests.push(decodeURIComponent(url.pathname))
          if (url.pathname === "/package.tgz") return new Response(archive)
          if (decodeURIComponent(url.pathname) !== `/${name}`) return new Response("fixture package missing", { status: 404 })
          return Response.json({ name, "dist-tags": { latest: "1.0.0" }, versions: { "1.0.0": {
            name, version: "1.0.0", dist: { tarball: `${url.origin}/package.tgz`, integrity },
          } } })
        },
      })), (server) => Effect.promise(() => server.stop(true)))
      const manifest = { name: "patch-lock-fixture", private: true, dependencies: { [name]: "1.0.0" },
        patchedDependencies: { [unused]: "patches/unused.patch" } }
      const complete = { ...manifest, patchedDependencies: { ...manifest.patchedDependencies, [used]: "patches/used.patch" } }
      yield* Effect.promise(async () => {
        await mkdir(path.join(directory.path, "patches"), { recursive: true })
        await mkdir(path.join(directory.path, "packages/script/src"), { recursive: true })
        await copyFile(new URL("../../script/src/ci-install-lock.ts", import.meta.url), path.join(directory.path, "packages/script/src/ci-install-lock.ts"))
        await writeFile(path.join(directory.path, "package.json"), JSON.stringify(manifest))
        await writeFile(path.join(directory.path, ".npmrc"), `@lock-fixture:registry=http://127.0.0.1:${server.port}/\n`)
        const patch = `diff --git a/index.js b/index.js\n--- a/index.js\n+++ b/index.js\n@@ -1 +1 @@\n-${original}+${patched}`
        for (const file of ["unused.patch", "used.patch", "changed.patch"]) await writeFile(path.join(directory.path, "patches", file), patch)
      })
      const env = { ...process.env, BUN_INSTALL_CACHE_DIR: path.join(directory.path, "bun-cache"),
        BUN_CONFIG_REGISTRY: `http://127.0.0.1:${server.port}/`, RUNNER_OS: "Linux", ALLOW_LOCKFILE_UPDATE: "false" }
      const run = (script: string) => app.run(ChildProcess.make(bash(), ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", script], { cwd: directory.path, env }))
      const install = () => app.run(ChildProcess.make(process.execPath, ["install", "--ignore-scripts"], { cwd: directory.path, env })).pipe(Effect.flatMap(AppProcess.requireSuccess))
      const steps = yield* Effect.promise(loadSteps)
      const preflight = text(requireStep(steps, "name", "Validate dependency manifests against lockfile").run, "LOCK_PREFLIGHT_MISSING")
      const warm = text(requireStep(steps, "name", "Validate the lockfile on an installed-tree hit").run, "WARM_VALIDATION_MISSING")
      const cold = text(requireStep(steps, "name", "Install dependencies").run, "COLD_INSTALL_MISSING").replaceAll("${{ inputs.install-flags }}", "")
      const installed = path.join(directory.path, "node_modules", name, "index.js")
      const decode = Schema.decodeUnknownSync(Schema.Struct({ patchedDependencies: Schema.optional(Schema.Record(Schema.String, Schema.String)) }))

      yield* install()
      expect(requests).toContain("/package.tgz")
      expect(yield* Effect.promise(() => Bun.file(installed).text())).toBe(original)
      const unpatched = yield* Effect.promise(() => Bun.file(path.join(directory.path, "bun.lock")).text())
      expect(decode(Bun.JSONC.parse(unpatched)).patchedDependencies ?? {}).toEqual({})
      const unusedControl = yield* run(preflight)
      expect(unusedControl.exitCode, `${unusedControl.stdout}${unusedControl.stderr}`).toBe(0)
      yield* Effect.promise(() => writeFile(path.join(directory.path, "package.json"), JSON.stringify(complete)))
      const unrecorded = yield* run(`${preflight}\n${warm}`)
      expect(unrecorded.exitCode, `${unrecorded.stdout}${unrecorded.stderr}`).not.toBe(0)
      expect(`${unrecorded.stdout}${unrecorded.stderr}`).toContain("FROZEN_LOCKFILE_MANIFEST_MISMATCH: patchedDependencies")
      expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, "bun.lock")).text())).toBe(unpatched)

      // Only fixture construction resolves and writes this lock. Qualification
      // below consumes the exact bytes generated by the real pinned installer.
      yield* install()
      expect(yield* Effect.promise(() => Bun.file(installed).text())).toBe(patched)
      const lock = yield* Effect.promise(() => Bun.file(path.join(directory.path, "bun.lock")).text())
      expect(decode(Bun.JSONC.parse(lock)).patchedDependencies).toEqual({ [used]: "patches/used.patch" })
      for (const script of [warm, cold]) {
        if (script === cold) yield* Effect.promise(() => rm(path.join(directory.path, "node_modules"), { recursive: true, force: true }))
        const control = yield* run(`${preflight}\n${script}`)
        expect(control.exitCode, `${control.stdout}${control.stderr}`).toBe(0)
        expect(yield* Effect.promise(() => Bun.file(installed).text())).toBe(patched)
        const changed = JSON.stringify({ ...complete, patchedDependencies: { ...complete.patchedDependencies, [used]: "patches/changed.patch" } })
        yield* Effect.promise(() => writeFile(path.join(directory.path, "package.json"), changed))
        if (script === cold) yield* Effect.promise(() => rm(path.join(directory.path, "node_modules"), { recursive: true, force: true }))
        const refused = yield* run(`${preflight}\n${script}`)
        expect(refused.exitCode, `${refused.stdout}${refused.stderr}`).not.toBe(0)
        expect(`${refused.stdout}${refused.stderr}`).toContain("FROZEN_LOCKFILE_MANIFEST_MISMATCH: patchedDependencies")
        expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, "bun.lock")).text())).toBe(lock)
        expect(yield* Effect.promise(() => Bun.file(path.join(directory.path, "package.json")).text())).toBe(changed)
        if (script === cold) expect(yield* Effect.promise(() => Bun.file(installed).exists())).toBe(false)
        yield* Effect.promise(() => writeFile(path.join(directory.path, "package.json"), JSON.stringify(complete)))
      }
    }),
  )

  test("extraction and controlled expressions fail closed with named failures", () => {
    const runner = { os: "Linux", arch: "ARM64" }
    expect(() => requireStep([], "id", "keys")).toThrow("CACHE_STEP_MISSING_OR_DUPLICATE: id=keys")
    expect(() => requireStep([{ id: "keys" }, { id: "keys" }], "id", "keys")).toThrow(
      "CACHE_STEP_MISSING_OR_DUPLICATE: id=keys",
    )
    expect(() => expand("${{ runner.temp }}", runner)).toThrow("CACHE_EXPRESSION_UNSUPPORTED: runner.temp")
    expect(() => expand("${{ hashFiles('unknown') }}", runner)).toThrow(
      "CACHE_EXPRESSION_UNSUPPORTED: hashFiles('unknown')",
    )
    expect(() => expand("${{ runner.arch }", runner)).toThrow("CACHE_EXPRESSION_UNEXPANDED")
    expect(() => expand("${{ }}", runner)).toThrow("CACHE_EXPRESSION_UNSUPPORTED")
    expect(() => parseOutputs("")).toThrow("CACHE_GITHUB_OUTPUT_EMPTY")
    expect(() => parseOutputs("bun=ok\n")).toThrow("CACHE_OUTPUT_MISSING_OR_EMPTY: modules")
    expect(() => parseOutputs("bun=\nmodules=ok\n")).toThrow("CACHE_OUTPUT_MISSING_OR_EMPTY: bun")
    expect(() => parseOutputs("bun=ok\nbun=again\nmodules=ok\n")).toThrow("CACHE_OUTPUT_DUPLICATE: bun")
    expect(() => parseOutputs("not-an-output\n")).toThrow("CACHE_OUTPUT_INVALID_LINE")
    expect(() => parseOutputs("bun=ok\nmodules=ok\nextra=ok\n")).toThrow("CACHE_OUTPUT_NAMES_INVALID")
    expect(() => architectureCollisions([])).toThrow("CACHE_RUNNER_MATRIX_INCOMPLETE")
    expect(parseOutputs("bun=ok\nmodules=ok\n")).toEqual({ bun: "ok", modules: "ok" })
    expect(expand("${{ runner.os }}-${{ runner.arch }}-${{ hashFiles('bun.lock') }}", runner)).toBe(`Linux-ARM64-${hash}`)
  })
})

async function loadSteps() {
  const file = Bun.file(new URL("../../../.github/actions/setup-bun/action.yml", import.meta.url))
  if (!(await file.exists())) throw new Error("SETUP_BUN_ACTION_MISSING")
  const action = Schema.decodeUnknownOption(Action)(YAML.parse(await file.text()))
  if (Option.isNone(action)) throw new Error("SETUP_BUN_ACTION_SCHEMA_INVALID")
  if (action.value.runs.steps.length === 0) throw new Error("SETUP_BUN_ACTION_STEPS_EMPTY")
  return action.value.runs.steps
}

function requireStep(steps: ReadonlyArray<typeof Step.Type>, field: "id" | "name", value: string) {
  const matches = steps.filter((step) => step[field] === value)
  const step = matches[0]
  if (matches.length !== 1 || !step) throw new Error(`CACHE_STEP_MISSING_OR_DUPLICATE: ${field}=${value}`)
  return step
}

function text(value: string | undefined, failure: string) {
  if (!value?.trim()) throw new Error(failure)
  return value
}

function expand(source: string, runner: { os: string; arch: string }) {
  const result = source.replace(/\$\{\{([\s\S]*?)\}\}/g, (_, expression: string) => {
    switch (expression.trim()) {
      case "runner.os":
        return runner.os
      case "runner.arch":
        return runner.arch
      case "steps.inputs.outputs.hash":
      case "hashFiles('bun.lock')":
      case "hashFiles('bun.lock', 'patches/**', 'package.json')":
        return hash
      default:
        throw new Error(`CACHE_EXPRESSION_UNSUPPORTED: ${expression.trim()}`)
    }
  })
  if (result.includes("${{") || result.includes("}}")) throw new Error("CACHE_EXPRESSION_UNEXPANDED")
  return result
}

function runEmitter(script: string, runner: { os: string; arch: string }) {
  return Effect.gen(function* () {
    const app = yield* AppProcess.Service
    const directory = yield* Effect.acquireRelease(
      Effect.promise(tmpdir),
      (directory) => Effect.promise(() => directory[Symbol.asyncDispose]()),
    )
    const output = path.join(directory.path, "github-output")
    // Git Bash on hosted Windows, not the WSL launcher. Forward slashes make GITHUB_OUTPUT usable by Git Bash.
    const result = yield* app
      .run(
        ChildProcess.make(bash(), ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", expand(script, runner)], {
          cwd: directory.path,
          env: {
            ...process.env,
            GITHUB_OUTPUT: output.replaceAll("\\", "/"),
            RUNNER_OS: runner.os,
            RUNNER_ARCH: runner.arch,
          },
        }),
      )
      .pipe(Effect.flatMap(AppProcess.requireSuccess))
    expect(result.stdoutTruncated).toBe(false)
    expect(result.stderrTruncated).toBe(false)
    const outputs = yield* Effect.promise(async () => {
      if (!(await Bun.file(output).exists())) throw new Error("CACHE_GITHUB_OUTPUT_MISSING")
      return parseOutputs(await Bun.file(output).text())
    })
    return { ...runner, outputs }
  })
}

function bash() {
  return process.platform === "win32"
    ? path.join(process.env.ProgramFiles ?? "C:\\Program Files", "Git", "bin", "bash.exe")
    : text(Bun.which("bash") ?? undefined, "CACHE_BASH_MISSING")
}

function parseOutputs(source: string) {
  if (!source.trim()) throw new Error("CACHE_GITHUB_OUTPUT_EMPTY")
  const outputs = new Map<string, string>()
  source.trimEnd().split(/\r?\n/).forEach((line) => {
    const separator = line.indexOf("=")
    if (separator <= 0) throw new Error(`CACHE_OUTPUT_INVALID_LINE: ${line}`)
    const name = line.slice(0, separator)
    if (outputs.has(name)) throw new Error(`CACHE_OUTPUT_DUPLICATE: ${name}`)
    outputs.set(name, line.slice(separator + 1))
  })
  const bun = text(outputs.get("bun"), "CACHE_OUTPUT_MISSING_OR_EMPTY: bun")
  const modules = text(outputs.get("modules"), "CACHE_OUTPUT_MISSING_OR_EMPTY: modules")
  if (outputs.size !== 2) throw new Error("CACHE_OUTPUT_NAMES_INVALID")
  return { bun, modules }
}

function architectureCollisions(
  rows: ReadonlyArray<{ os: string; arch: string; outputs: { bun: string; modules: string } }>,
) {
  if (
    rows.length !== runners.length ||
    runners.some((runner) => rows.filter((row) => row.os === runner.os && row.arch === runner.arch).length !== 1)
  )
    throw new Error("CACHE_RUNNER_MATRIX_INCOMPLETE")
  return rows.flatMap((row, index) =>
    rows.slice(0, index).flatMap((other) =>
      (["bun", "modules"] as const).flatMap((name) =>
        row.outputs[name] === other.outputs[name]
          ? [`CACHE_ARCH_COLLISION ${name}: ${other.os}/${other.arch} and ${row.os}/${row.arch}`]
          : [],
      ),
    ),
  )
}
