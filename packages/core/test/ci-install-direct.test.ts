import { YAML } from "bun"
import { describe, expect } from "bun:test"
import path from "node:path"
import { copyFile, mkdir, rm, writeFile } from "node:fs/promises"
import { Effect, Schema } from "effect"
import { ChildProcess } from "effect/unstable/process"
import { LayerNode } from "../src/effect/layer-node"
import { AppProcess } from "../src/process"
import { expectSpawn } from "./fixture/omni-expect"
import { tmpdir } from "./fixture/tmpdir"
import { testEffect } from "./lib/effect"

const it = testEffect(LayerNode.compile(AppProcess.node))
const root = path.resolve(import.meta.dir, "../../..")
const Workflow = Schema.Struct({ jobs: Schema.Record(Schema.String, Schema.Struct({
  steps: Schema.optional(Schema.Array(Schema.Struct({
    name: Schema.optional(Schema.String), run: Schema.optional(Schema.String), shell: Schema.optional(Schema.String),
  }))),
})) })

describe("direct workspace frozen installs", () => {
  it.live("the actual native producer commands accept coherent warm/cold inputs and refuse new edges before install", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const app = yield* AppProcess.Service
      const fixture = yield* workspaceFixture()
      const run = (command: string) => app.run(ChildProcess.make(bash(), ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c", command], { cwd: fixture.path }))
      yield* run("git init --quiet\ngit add package.json bun.lock packages\ngit -c user.name=fixture -c user.email=fixture@example.invalid commit --quiet -m fixture")
        .pipe(Effect.flatMap(AppProcess.requireSuccess))
      const commands = yield* Effect.promise(directInstallCommands)
      expect(commands).toHaveLength(6)
      const lock = yield* Effect.promise(() => Bun.file(path.join(fixture.path, "bun.lock")).text())
      for (const command of commands) {
        for (const cold of [false, true]) {
          if (cold) yield* Effect.promise(() => rm(path.join(fixture.path, "node_modules"), { recursive: true, force: true }))
          const accepted = yield* run(command.run)
          expect(accepted.exitCode, `${command.name}: ${accepted.stdout}${accepted.stderr}`).toBe(0)
          expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, "node_modules/@fixture/a/package.json")).exists())).toBe(true)
          expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, "bun.lock")).text())).toBe(lock)
        }
        const changed = JSON.stringify({ ...fixture.manifest, dependencies: { ...fixture.manifest.dependencies, "@fixture/b": "workspace:*" } })
        yield* Effect.promise(() => writeFile(path.join(fixture.path, "package.json"), changed))
        for (const cold of [false, true]) {
          if (cold) yield* Effect.promise(() => rm(path.join(fixture.path, "node_modules"), { recursive: true, force: true }))
          const refused = yield* run(command.run)
          expect(refused.exitCode, command.name).not.toBe(0)
          expect(`${refused.stdout}${refused.stderr}`).toContain("FROZEN_LOCKFILE_MANIFEST_MISMATCH")
          expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, "package.json")).text())).toBe(changed)
          expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, "bun.lock")).text())).toBe(lock)
          if (cold) expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, "node_modules/@fixture/a/package.json")).exists())).toBe(false)
        }
        // The post-install Git gate also refuses coherent but changed source bytes.
        // This does not replace Bun or fabricate an installer/host response.
        const coherent = JSON.stringify({ ...fixture.manifest, description: "changed fixture input" })
        yield* Effect.promise(() => writeFile(path.join(fixture.path, "package.json"), coherent))
        const changedInput = yield* run(command.run)
        expect(changedInput.exitCode, command.name).not.toBe(0)
        expect(`${changedInput.stdout}${changedInput.stderr}`).toContain("diff --git a/package.json")
        expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, "package.json")).text())).toBe(coherent)
        expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, "bun.lock")).text())).toBe(lock)
        yield* Effect.promise(() => writeFile(path.join(fixture.path, "package.json"), JSON.stringify(fixture.manifest)))
      }
    }),
  )

  it.live("the Nix byte guard works without Git and detects changed bytes even when dependency maps remain coherent", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const app = yield* AppProcess.Service
      const fixture = yield* workspaceFixture()
      expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, ".git")).exists())).toBe(false)
      const source = (yield* Effect.promise(() => Bun.file(path.join(root, "nix/node_modules.nix")).text())).replaceAll("\r\n", "\n")
      const before = source.match(/^    install_inputs=.+$/m)?.[0].trim()
      const after = source.match(/^    \[ "\$install_inputs" = .+\n      printf .+\n      exit 1\n    }/m)?.[0]
      if (!before || !after) throw new Error("NIX_INSTALL_INTEGRITY_COMMAND_MISSING")
      const run = (between: string) => app.run(ChildProcess.make(bash(), ["--noprofile", "--norc", "-e", "-o", "pipefail", "-c",
        `${before}\nbun install --frozen-lockfile --ignore-scripts\n${between}\n${after}`], { cwd: fixture.path }))
      const coherent = JSON.stringify({ ...fixture.manifest, description: "coherent uncommitted input" })
      yield* Effect.promise(() => writeFile(path.join(fixture.path, "package.json"), coherent))
      const fingerprint = () => app.run(ChildProcess.make(process.execPath,
        ["--no-install", "packages/script/src/ci-install-lock.ts", "--fingerprint"], { cwd: fixture.path }))
        .pipe(Effect.flatMap(AppProcess.requireSuccess), Effect.map((result) => result.stdout.toString("utf8").trim()))
      const original = yield* fingerprint()
      expect(original).toMatch(/^[a-f0-9]{64}$/)
      const accepted = yield* run("")
      expect(accepted.exitCode, `${accepted.stdout}${accepted.stderr}`).toBe(0)
      const changed = yield* run("printf '\\n' >> package.json")
      expect(changed.exitCode).not.toBe(0)
      expect(`${changed.stdout}${changed.stderr}`).toContain("FROZEN_LOCKFILE_INPUT_CHANGED")
      expect(yield* fingerprint()).not.toBe(original)
      const manifest = yield* Effect.promise(() => Bun.file(path.join(fixture.path, "package.json")).text())
      expect(manifest).toBe(`${coherent}\n`)
    }),
  )

  it.live("the real CLI build entrypoint refuses incoherent inputs before model generation or replacing dist", () =>
    Effect.gen(function* () {
      expectSpawn(import.meta.path)
      const app = yield* AppProcess.Service
      const fixture = yield* workspaceFixture()
      const manifest = { ...fixture.manifest, workspaces: ["packages/*", "apps/*"],
        dependencies: { ...fixture.manifest.dependencies, "@orchestra/script": "workspace:*" } }
      yield* Effect.promise(async () => {
        for (const directory of ["apps/cli/script", "apps/cli/dist", "script", "native/omni", "modules/atlas"]) {
          await mkdir(path.join(fixture.path, directory), { recursive: true })
        }
        for (const file of ["apps/cli/script/build.ts", "apps/cli/script/targets.ts",
          ...["workspace-paths.ts", "module-catalog.ts", "module-resolver.ts"].map((file) => `packages/script/src/${file}`)]) {
          await copyFile(path.join(root, file), path.join(fixture.path, file))
        }
        await writeFile(path.join(fixture.path, "package.json"), JSON.stringify(manifest))
        await writeFile(path.join(fixture.path, "packages/script/package.json"), JSON.stringify({ name: "@orchestra/script", version: "1.0.0",
          exports: { "./workspace-paths": "./src/workspace-paths.ts", "./ci-install-lock": "./src/ci-install-lock.ts" } }))
        await writeFile(path.join(fixture.path, "apps/cli/package.json"), JSON.stringify({ name: "@orchestra/cli", version: "1.0.0" }))
        await writeFile(path.join(fixture.path, "script/module-registry.json"), JSON.stringify({ format: 1, modules: [
          { alias: "cli", kind: "bun", scope: ".", name: "@orchestra/cli", path: "apps/cli" },
          { alias: "script", kind: "bun", scope: ".", name: "@orchestra/script", path: "packages/script" },
        ] }))
        await writeFile(path.join(fixture.path, "script/toolchain-registry.json"), JSON.stringify({ format: 1, roots: {
          omni: { path: "native/omni", manifest: "Cargo.toml" }, atlas: { path: "modules/atlas", manifest: "package.json" },
        } }))
        await writeFile(path.join(fixture.path, "native/omni/Cargo.toml"), "")
        await writeFile(path.join(fixture.path, "modules/atlas/package.json"), "{}")
        await writeFile(path.join(fixture.path, "apps/cli/dist/previous-artifact"), "preserved")
      })
      yield* app.run(ChildProcess.make(process.execPath, ["install", "--ignore-scripts"], { cwd: fixture.path }))
        .pipe(Effect.flatMap(AppProcess.requireSuccess))
      const lock = yield* Effect.promise(() => Bun.file(path.join(fixture.path, "bun.lock")).text())
      yield* Effect.promise(() => writeFile(path.join(fixture.path, "package.json"), JSON.stringify({ ...manifest,
        dependencies: { ...manifest.dependencies, "@fixture/b": "workspace:*" } })))
      for (const args of [[], ["--skip-install"]]) {
        const result = yield* app.run(ChildProcess.make(process.execPath, ["--no-install", "apps/cli/script/build.ts", ...args], { cwd: fixture.path }))
        expect(result.exitCode).not.toBe(0)
        expect(`${result.stdout}${result.stderr}`).toContain("FROZEN_LOCKFILE_MANIFEST_MISMATCH")
        expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, "apps/cli/dist/previous-artifact")).text())).toBe("preserved")
        expect(yield* Effect.promise(() => Bun.file(path.join(fixture.path, "bun.lock")).text())).toBe(lock)
      }
    }),
  )
})

function workspaceFixture() {
  return Effect.gen(function* () {
    const app = yield* AppProcess.Service
    const directory = yield* Effect.acquireRelease(Effect.promise(tmpdir), (directory) => Effect.promise(() => directory[Symbol.asyncDispose]()))
    const manifest = { name: "direct-frozen-fixture", private: true, workspaces: ["packages/*"], dependencies: { "@fixture/a": "workspace:*" } }
    yield* Effect.promise(async () => {
      await writeFile(path.join(directory.path, "package.json"), JSON.stringify(manifest))
      for (const name of ["a", "b"]) {
        await mkdir(path.join(directory.path, "packages", name), { recursive: true })
        await writeFile(path.join(directory.path, "packages", name, "package.json"), JSON.stringify({ name: `@fixture/${name}`, version: "1.0.0" }))
      }
      await mkdir(path.join(directory.path, "packages/script/src"), { recursive: true })
      await copyFile(path.join(root, "packages/script/src/ci-install-lock.ts"), path.join(directory.path, "packages/script/src/ci-install-lock.ts"))
    })
    yield* app.run(ChildProcess.make(process.execPath, ["install", "--ignore-scripts"], { cwd: directory.path }))
      .pipe(Effect.flatMap(AppProcess.requireSuccess))
    return { path: directory.path, manifest }
  })
}

async function directInstallCommands() {
  const commands: { name: string; run: string }[] = []
  for (const entry of [
    { file: ".github/workflows/tree-sitter-artifacts.yml", jobs: ["export"] },
    { file: ".github/workflows/runtime-products.yml", jobs: ["native", "windows-arm64-producer", "windows-arm64"] },
  ]) {
    const workflow = Schema.decodeUnknownSync(Workflow)(YAML.parse(await Bun.file(path.join(root, entry.file)).text()))
    for (const job of entry.jobs) {
      const steps = workflow.jobs[job]?.steps?.filter((step) => step.name?.startsWith("Install "))
      const step = steps?.[0]
      if (steps?.length !== 1 || !step?.run || step.shell !== "bash") throw new Error(`DIRECT_INSTALL_COMMAND_MISSING:${entry.file}:${job}`)
      commands.push({ name: `${entry.file}:${job}`, run: step.run })
    }
  }
  for (const file of ["apps/cli/distribution/musl-release.sh", "apps/cli/test/fixture/distribution-musl/bootstrap.sh"]) {
    const lines = (await Bun.file(path.join(root, file)).text()).split(/\r?\n/)
    const start = lines.indexOf("bun --no-install ./packages/script/src/ci-install-lock.ts")
    if (start < 0 || !lines[start + 1]?.startsWith("bun install --frozen-lockfile ") ||
      !lines[start + 2]?.startsWith("git diff --exit-code -- ")) throw new Error(`DIRECT_INSTALL_COMMAND_MISSING:${file}`)
    // Run the exact install boundary, not an Alpine/CPU/Docker simulation.
    commands.push({ name: file, run: lines.slice(start, start + 3).join("\n") })
  }
  return commands
}

function bash() {
  const executable = process.platform === "win32"
    ? path.join(process.env.ProgramFiles ?? "C:\\Program Files", "Git", "bin", "bash.exe")
    : Bun.which("bash")
  if (!executable) throw new Error("DIRECT_INSTALL_BASH_MISSING")
  return executable
}
