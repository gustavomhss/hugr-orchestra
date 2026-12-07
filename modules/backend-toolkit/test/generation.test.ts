import { describe, expect, test } from "bun:test"
import { chmod, lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { ENGINES } from "../src/catalog"
import {
  auditImports, inputDigest, readInputs, resolveCoreEntry, scanValueImports, synchronizeOutputs, validateCatalogSource,
} from "../script/generate"
import { OUTPUTS } from "../script/projection"

const ROOT = path.resolve(import.meta.dir, "../../..")

async function temporary(run: (root: string) => Promise<void>) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "toolkit-generation-"))
  try {
    await run(await realpath(directory))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function copyInputs(directory: string) {
  const inputs = await readInputs(ROOT)
  for (const input of inputs.values()) {
    const file = path.join(directory, input.path)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, input.content, { mode: input.mode === "100755" ? 0o755 : 0o644 })
  }
  return inputs
}

describe("source-bound generation", () => {
  test("uses Bun's value scan while ignoring strings, regexes, comments and erased types", () => {
    const scan = scanValueImports([
      'import type { Type } from "./types"',
      'import { type Other } from "./other-types"',
      'import { value } from "./value"',
      'export { value }',
      'import // loader comment\n("./later")',
      'require /* loader comment */ ("./required")',
      'require // loader comment\n. resolve ("./resolved")',
      'const text = "import(name) require.resolve(name)"',
      'const matcher = /import\\(name\\)/',
      '// import(name)',
      '/* require(name) */',
    ].join("\n"))
    expect(scan.imports.map((item) => item.path).sort()).toEqual(["./later", "./required", "./resolved", "./value"])
    expect(scan.imports.find((item) => item.path === "./later")?.kind).toBe("dynamic-import")
    expect(scan.imports.find((item) => item.path === "./required")?.kind).toBe("require-call")
    expect(scan.imports.find((item) => item.path === "./resolved")?.kind).toBe("require-resolve")
  })

  test("rejects every nonliteral supported loader form before any source loads", () => {
    const template = String.fromCharCode(96)
    for (const source of [
      'const name = external; import(name)',
      'const name = external; import // comment\n(name)',
      'const name = external; import /* block */ // line\n(name)',
      'const name = external; require(name)',
      'const name = external; require // comment\n(name)',
      'const name = external; require.resolve(name)',
      'const name = external; require /* block */ . // line\n resolve(name)',
      'const load = require; load(external)',
      'const load = require.resolve; load(external)',
      'require?.(external)',
      'globalThis["require"](external)',
      'requ\\u0069re(external)',
      "const value = " + template + "$" + "{import(external)}" + template,
    ]) expect(() => scanValueImports(source)).toThrow()
  })

  test("audits the real value closure without following erased Core facade types", async () => {
    const inputs = await readInputs(ROOT)
    const closure = await auditImports(await realpath(ROOT), inputs)
    expect(closure.files).toContain("packages/core/src/toolkit/packs/kubeconform.notices.json")
    expect(closure.files).toContain("packages/core/src/backend-toolkit/notice-sources.ts")
    expect(closure.files).not.toContain("packages/core/src/backend-toolkit/manifest.ts")
    expect(closure.files).not.toContain("packages/core/src/backend-toolkit/index.ts")
    expect(closure.files.some((file) => (OUTPUTS as readonly string[]).includes(file))).toBe(false)
    const altered = new Map(inputs)
    const name = "modules/backend-toolkit/src/catalog.ts"
    const source = inputs.get(name)!
    altered.set(name, { ...source, content: Buffer.concat([Buffer.from('import "unapproved-value-dependency"\n'), source.content]) })
    await expect(auditImports(await realpath(ROOT), altered)).rejects.toThrow("projection:undeclared-import")
  })

  test("detects duplicate and missing source catalog entries", async () => {
    const inputs = await readInputs(ROOT)
    validateCatalogSource(inputs, Object.keys(ENGINES))
    const name = "modules/backend-toolkit/src/catalog.ts"
    const source = inputs.get(name)!
    const duplicate = new Map(inputs)
    duplicate.set(name, { ...source, content: Buffer.from(source.content.toString("utf8")
      .replace("  [actionlint.id]: actionlint,", "  [actionlint.id]: actionlint,\n  [actionlint.id]: actionlint,")) })
    expect(() => validateCatalogSource(duplicate, Object.keys(ENGINES))).toThrow("projection:catalog-duplicate")
    const missing = new Map(inputs)
    missing.delete("modules/backend-toolkit/src/packs/sqlc.ts")
    expect(() => validateCatalogSource(missing, Object.keys(ENGINES))).toThrow("projection:catalog-members")
  })

  test("hashes actual untracked and changed bytes, including shared notice closure and lock", async () => {
    await temporary(async (directory) => {
      const original = await copyInputs(directory)
      const baseline = await readInputs(directory)
      expect(inputDigest(baseline)).toBe(inputDigest(original))
      for (const relative of [
        "packages/core/src/toolkit/packs/kubeconform.notices.json",
        "packages/core/src/backend-toolkit/notice-sources.ts",
        "bun.lock",
      ]) {
        const previous = await readInputs(directory)
        await writeFile(path.join(directory, relative), Buffer.concat([previous.get(relative)!.content, Buffer.from("\n")]))
        const changed = await readInputs(directory)
        expect(changed.get(relative)?.sha256).not.toBe(previous.get(relative)?.sha256)
        expect(changed.get(relative)?.blob).not.toBe(previous.get(relative)?.blob)
        expect(inputDigest(changed)).not.toBe(inputDigest(previous))
      }
      const added = "modules/backend-toolkit/src/packs/untracked-input.json"
      await writeFile(path.join(directory, added), '{"owned":"new"}\n')
      const withAdded = await readInputs(directory)
      expect(withAdded.has(added)).toBe(true)
      expect(withAdded.size).toBe(baseline.size + 1)
      expect([...withAdded.keys()].some((file) => (OUTPUTS as readonly string[]).includes(file))).toBe(false)
      await rm(path.join(directory, "packages/core/src/toolkit/packs/kubeconform.notices.json"))
      await expect(readInputs(directory)).rejects.toThrow()
    })
  })

  test("rejects source symlinks and a Core resolution in another checkout", async () => {
    await temporary(async (directory) => {
      await copyInputs(directory)
      const linked = path.join(directory, "modules/backend-toolkit/src/borrowed.ts")
      await symlink(path.join(ROOT, "modules/backend-toolkit/src/catalog.ts"), linked, "file")
      await expect(readInputs(directory)).rejects.toThrow("projection:source-symlink")
    })
    await temporary(async (directory) => {
      await mkdir(path.join(directory, "node_modules/@orchestra"), { recursive: true })
      await mkdir(path.join(directory, "modules/backend-toolkit/script"), { recursive: true })
      await writeFile(path.join(directory, "package.json"), '{"private":true}\n')
      await writeFile(path.join(directory, "modules/backend-toolkit/script/generate.ts"), "")
      await symlink(path.join(ROOT, "packages/core"), path.join(directory, "node_modules/@orchestra/core"), "junction")
      await expect(resolveCoreEntry(directory, "@orchestra/core/toolkit/packs/actionlint",
        "modules/backend-toolkit/script/generate.ts", await readInputs(ROOT))).rejects.toThrow("projection:foreign-workspace")
    })
  })

  test("enforces the nonexecutable output mode wherever the filesystem exposes executable bits", async () => {
    await temporary(async (directory) => {
      const expected = new Map<string, string>(OUTPUTS.map((file) => [file, "fixture:" + file + "\n"]))
      await synchronizeOutputs(directory, expected, "write")
      const file = path.join(directory, OUTPUTS[0])
      await chmod(file, 0o755)
      const executable = (await lstat(file)).mode & 0o111
      if (executable) {
        await expect(synchronizeOutputs(directory, expected, "check")).rejects.toThrow("projection:output-mode")
        await expect(synchronizeOutputs(directory, expected, "write")).rejects.toThrow("projection:output-mode")
        expect((await lstat(file)).mode & 0o111).toBe(executable)
      } else {
        // Windows does not expose Unix executable permission bits; its Git mode remains 100644.
        expect(await synchronizeOutputs(directory, expected, "check")).toEqual([])
      }
      expect(await readFile(file, "utf8")).toBe(expected.get(OUTPUTS[0])!)
      await chmod(file, 0o644)
      expect(await synchronizeOutputs(directory, expected, "check")).toEqual([])
    })
  })

  test("check mode leaves stale, missing and extra outputs unchanged", async () => {
    await temporary(async (directory) => {
      const expected = new Map<string, string>(OUTPUTS.map((file) => [file, "fixture:" + file + "\n"]))
      expect(await synchronizeOutputs(directory, expected, "write")).toEqual([...OUTPUTS])
      expect(await synchronizeOutputs(directory, expected, "check")).toEqual([])
      await writeFile(path.join(directory, OUTPUTS[0]), "tampered\n")
      await expect(synchronizeOutputs(directory, expected, "check")).rejects.toThrow("projection:stale-or-missing")
      expect(await readFile(path.join(directory, OUTPUTS[0]), "utf8")).toBe("tampered\n")
      await synchronizeOutputs(directory, expected, "write")
      await rm(path.join(directory, OUTPUTS[3]))
      await expect(synchronizeOutputs(directory, expected, "check")).rejects.toThrow("projection:stale-or-missing")
      expect(await lstat(path.join(directory, OUTPUTS[3])).catch(() => undefined)).toBeUndefined()
      await synchronizeOutputs(directory, expected, "write")
      const extra = path.join(directory, "packages/core/generated/backend-toolkit/extra.ts")
      await writeFile(extra, "extra\n")
      await expect(synchronizeOutputs(directory, expected, "check")).rejects.toThrow("projection:extra-output")
      await expect(synchronizeOutputs(directory, expected, "write")).rejects.toThrow("projection:extra-output")
      expect(await readFile(extra, "utf8")).toBe("extra\n")
      for (const [file, content] of expected) expect(await readFile(path.join(directory, file), "utf8")).toBe(content)
      const outside = new Map(expected)
      outside.set("outside.ts", "forbidden")
      await expect(synchronizeOutputs(directory, outside, "write")).rejects.toThrow("projection:output-set")
      expect(await lstat(path.join(directory, "outside.ts")).catch(() => undefined)).toBeUndefined()
    })
  })
})
