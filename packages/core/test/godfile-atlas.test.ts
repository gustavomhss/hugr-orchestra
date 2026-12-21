import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { afterEach, describe, expect, test } from "bun:test"
import { HARD_LIMIT_LOC, runGodfileGate } from "@orchestra/script/godfile"

const repos: string[] = []

const MANIFEST_ERROR = "modules/atlas/package.json"

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" })
}

function lines(count: number) {
  return Array.from({ length: count }, (_, index) => `const line${index} = ${index}`).join("\n")
}

function repo() {
  const cwd = mkdtempSync(join(tmpdir(), "godfile-atlas-"))
  repos.push(cwd)
  git(cwd, "init", "--initial-branch=main", "--quiet")
  git(cwd, "config", "user.email", "test@example.com")
  git(cwd, "config", "user.name", "Godfile Test")
  writeFileSync(join(cwd, "app.ts"), "export const app = true\n")
  git(cwd, "add", ".")
  git(cwd, "commit", "-m", "baseline")
  return cwd
}

function writeFile(cwd: string, file: string, content: string) {
  mkdirSync(dirname(join(cwd, file)), { recursive: true })
  writeFileSync(join(cwd, file), content)
}

function writeManifest(cwd: string, content: string) {
  writeFile(cwd, "modules/atlas/package.json", content)
}

function guardScript(...scriptLines: string[]) {
  return `${scriptLines.join("\n")}\n`
}

function writeGuard(cwd: string, source: string) {
  writeFile(cwd, "modules/atlas/harness/gates/godfile-guard.mjs", source)
}

function guardRuns(cwd: string) {
  return join(cwd, "modules/atlas/guard-runs.txt")
}

const PASSING_GUARD = guardScript(
  'import { appendFileSync } from "node:fs"',
  'import { join } from "node:path"',
  'appendFileSync(join(process.env.GODFILE_GUARD_ROOT, "guard-runs.txt"), "ran\\n")',
)

function delegatedRepo() {
  const cwd = repo()
  writeManifest(cwd, JSON.stringify({ scripts: { "godfile-guard": "node harness/gates/godfile-guard.mjs" } }))
  writeFile(cwd, "modules/atlas/packages/kernel/src/large.ts", lines(HARD_LIMIT_LOC + 1))
  return cwd
}

afterEach(() => {
  while (repos.length > 0) rmSync(repos.pop()!, { recursive: true, force: true })
})

describe("godfile Atlas delegation", () => {
  test.each(["node", "bun"])("exempts delegated Atlas packages and harness files via %s guard and runs it once", (runner) => {
    const cwd = repo()
    writeManifest(cwd, JSON.stringify({ scripts: { "godfile-guard": `${runner} harness/gates/godfile-guard.mjs` } }))
    writeGuard(cwd, PASSING_GUARD)
    writeFile(cwd, "modules/atlas/packages/kernel/src/large.ts", lines(HARD_LIMIT_LOC + 10))
    writeFile(cwd, "modules/atlas/harness/probes/large.mjs", lines(HARD_LIMIT_LOC + 10))

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    expect(report.checked).toBe(1)
    expect(readFileSync(guardRuns(cwd), "utf8").trim().split(/\r?\n/)).toEqual(["ran"])
  })

  test("enforces generated-file and locale provenance before skipping delegated Atlas files", () => {
    const cwd = repo()
    writeManifest(cwd, JSON.stringify({ scripts: { "godfile-guard": "node harness/gates/godfile-guard.mjs" } }))
    writeGuard(cwd, PASSING_GUARD)
    writeFile(
      cwd,
      "modules/atlas/packages/kernel/generated/.httpapi-codegen.json",
      JSON.stringify(["listed.ts"]),
    )
    writeFile(cwd, "modules/atlas/packages/kernel/generated/listed.ts", "export const listed = true\n")
    writeFile(cwd, "modules/atlas/packages/kernel/generated/unlisted.ts", "export const unlisted = true\n")
    writeFile(cwd, "modules/atlas/packages/kernel/generated/unlisted.gen.ts", "export const generated = true\n")
    writeFile(cwd, "modules/atlas/packages/kernel/src/valid.gen.ts", "export const generated = true\n")
    writeFile(
      cwd,
      "packages/app-shell/src/i18n/desktop-native.ts",
      'export const DESKTOP_NATIVE_LOCALES = ["en"] as const\n',
    )
    writeFile(cwd, "modules/atlas/packages/kernel/src/i18n/en.ts", "export const locale = true\n")
    writeFile(cwd, "modules/atlas/packages/kernel/src/i18n/fr.ts", "export const locale = true\n")

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.errors).toEqual([
      "modules/atlas/packages/kernel/generated/unlisted.gen.ts: source file in generated directory is not listed in modules/atlas/packages/kernel/generated/.httpapi-codegen.json; regenerate it or move it out of the generated directory.",
      "modules/atlas/packages/kernel/generated/unlisted.ts: source file in generated directory is not listed in modules/atlas/packages/kernel/generated/.httpapi-codegen.json; regenerate it or move it out of the generated directory.",
      'modules/atlas/packages/kernel/src/i18n/fr.ts: locale dictionary "fr" is not declared in packages/app-shell/src/i18n/desktop-native.ts DESKTOP_NATIVE_LOCALES.',
    ])
    expect(report.checked).toBe(2)
    expect(readFileSync(guardRuns(cwd), "utf8").trim().split(/\r?\n/)).toEqual(["ran"])
  })

  test("keeps boundary and uncovered Atlas paths under host governance", () => {
    const cwd = repo()
    writeManifest(cwd, JSON.stringify({ scripts: { "godfile-guard": "node harness/gates/godfile-guard.mjs" } }))
    writeGuard(cwd, PASSING_GUARD)
    const governed = [
      "modules/atlas/boundary/src/big.ts",
      "modules/atlas/scripts/big.ts",
      "modules/atlas/packages/kernel/src/types.d.ts",
      "modules/atlas/vitest.config.ts",
    ]
    for (const file of governed) writeFile(cwd, file, lines(HARD_LIMIT_LOC + 1))

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    const expected = governed.map(
      (file) => `${file}: ${HARD_LIMIT_LOC + 1} LOC exceeds ${HARD_LIMIT_LOC} (new file). Split file or reduce it.`,
    )
    expect(report.errors).toHaveLength(expected.length)
    expect(report.errors).toEqual(expect.arrayContaining(expected))
    expect(report.checked).toBe(governed.length + 1)
  })

  test("does not require or run the Atlas guard when no delegated Atlas file exists", () => {
    const cwd = repo()
    writeManifest(cwd, "{")
    writeFile(cwd, "modules/atlas/scripts/small.ts", "export const small = true\n")

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.errors).toEqual([])
    expect(report.checked).toBe(2)
    expect(existsSync(guardRuns(cwd))).toBeFalse()
  })

  test.each([
    [
      "a missing Atlas manifest",
      undefined,
      `${MANIFEST_ERROR}: missing Atlas package manifest; cannot delegate modules/atlas LOC gate.`,
    ],
    [
      "invalid JSON in the Atlas manifest",
      "{",
      `${MANIFEST_ERROR}: invalid JSON; cannot delegate modules/atlas LOC gate.`,
    ],
    [
      "a missing godfile-guard script",
      JSON.stringify({ scripts: {} }),
      `${MANIFEST_ERROR}: missing "godfile-guard" script; cannot delegate modules/atlas LOC gate.`,
    ],
    [
      "a non-string godfile-guard script",
      JSON.stringify({ scripts: { "godfile-guard": 42 } }),
      `${MANIFEST_ERROR}: missing "godfile-guard" script; cannot delegate modules/atlas LOC gate.`,
    ],
    [
      "an empty godfile-guard script",
      JSON.stringify({ scripts: { "godfile-guard": "  " } }),
      `${MANIFEST_ERROR}: missing "godfile-guard" script; cannot delegate modules/atlas LOC gate.`,
    ],
    [
      "a godfile-guard command without an allowed runner",
      JSON.stringify({ scripts: { "godfile-guard": "npm run guard" } }),
      `${MANIFEST_ERROR}: "godfile-guard" must run one script path with node or bun; cannot delegate modules/atlas LOC gate.`,
    ],
    [
      "a godfile-guard command with extra arguments",
      JSON.stringify({ scripts: { "godfile-guard": "node harness/gates/godfile-guard.mjs --strict" } }),
      `${MANIFEST_ERROR}: "godfile-guard" must run one script path with node or bun; cannot delegate modules/atlas LOC gate.`,
    ],
    [
      "a godfile-guard script escaping modules/atlas",
      JSON.stringify({ scripts: { "godfile-guard": "node ../escape.mjs" } }),
      `${MANIFEST_ERROR}: "godfile-guard" script escapes modules/atlas; cannot delegate modules/atlas LOC gate.`,
    ],
    [
      "a missing delegated Atlas guard script",
      JSON.stringify({ scripts: { "godfile-guard": "node harness/gates/missing.mjs" } }),
      `${MANIFEST_ERROR}: delegated godfile-guard script harness/gates/missing.mjs is missing.`,
    ],
  ])("fails closed on %s", (_, manifest, expected) => {
    const cwd = repo()
    writeFile(cwd, "modules/atlas/packages/kernel/src/large.ts", lines(HARD_LIMIT_LOC + 1))
    if (manifest !== undefined) writeManifest(cwd, manifest)

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.errors).toEqual([expected])
    expect(report.checked).toBe(1)
  })

  test("propagates the first output line of a failing delegated guard", () => {
    const cwd = delegatedRepo()
    writeGuard(
      cwd,
      guardScript(
        'process.stderr.write("godfile-guard: 2 files exceed the LOC cap\\nsecond line\\n")',
        "process.exit(1)",
      ),
    )

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.errors).toEqual([
      `${MANIFEST_ERROR}: delegated Atlas godfile-guard failed: godfile-guard: 2 files exceed the LOC cap`,
    ])
  })

  test("reports the exit status of a silent failing delegated guard", () => {
    const cwd = delegatedRepo()
    writeGuard(cwd, guardScript("process.exit(2)"))

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.errors).toEqual([`${MANIFEST_ERROR}: delegated Atlas godfile-guard failed: exit 2`])
  })

  test("a delegated Atlas file moved into host-governed source has no legacy baseline", () => {
    const cwd = repo()
    const original = "modules/atlas/packages/kernel/src/vendor.ts"
    writeFile(cwd, original, lines(HARD_LIMIT_LOC + 1))
    git(cwd, "add", original)
    git(cwd, "commit", "-m", "delegated Atlas baseline")
    mkdirSync(join(cwd, "src"))
    git(cwd, "mv", original, "src/vendor.ts")

    const report = runGodfileGate({ cwd, baseRef: "HEAD" })
    expect(report.errors).toEqual([
      `src/vendor.ts: ${HARD_LIMIT_LOC + 1} LOC exceeds ${HARD_LIMIT_LOC} (new file). Split file or reduce it.`,
    ])
    expect(report.warnings.some((finding) => finding.file === "src/vendor.ts")).toBeFalse()
  })
})
