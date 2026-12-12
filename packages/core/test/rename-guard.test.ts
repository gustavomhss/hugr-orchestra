// Repo-wide guard for the opencode -> Orchestra rename. Every tracked text file, and every tracked path, must be free of
// "opencode" in any case, except kept paths and protected strings from script/rename-ledger.ts. It replaces the per-area
// checks that model-visible prompts and tool descriptions never name the upstream product: those texts live in tracked
// files, so this guard covers them. It stays a test: it needs a whole-tree scan, which a changed-lines rule cannot do.
import { describe, expect, test } from "bun:test"
import path from "node:path"
import { readFileSync } from "node:fs"
import { kept, keptPaths, oldNames, protectedStrings } from "@orchestra/script/rename-ledger"

const root = path.resolve(import.meta.dir, "../../..")
const listing = Bun.spawnSync(["git", "ls-files", "-z"], { cwd: root })
if (listing.exitCode !== 0) throw new Error(`rename guard: git ls-files failed: ${listing.stderr.toString().trim()}`)
const tracked = listing.stdout.toString().split("\0").filter(Boolean)
if (!tracked.length) throw new Error("rename guard: git ls-files returned no tracked files")
const decoder = new TextDecoder()

// Both whole-tree assertions examine the same tracked snapshot. Retain only the results, not all file contents.
let snapshot: ReturnType<typeof scan> | undefined
async function scan() {
  const candidates = tracked.filter((file) => !kept(file))
  const files: string[] = []
  const findings: string[] = []
  const unmatched = new Set(protectedStrings)
  // Bound open files and consume each batch in listing order so diagnostics stay deterministic.
  for (let start = 0; start < candidates.length; start += 16) {
    const batch = candidates.slice(start, start + 16)
    const entries = await Promise.all(batch.map(async (file) => ({ file, bytes: await Bun.file(path.join(root, file)).bytes() })))
    for (const entry of entries) {
      // Binary contents are skipped, but their paths are checked below.
      if (entry.bytes.subarray(0, 8000).includes(0)) continue
      const text = decoder.decode(entry.bytes)
      files.push(entry.file)
      for (const finding of oldNames(entry.file, text)) findings.push(finding)
      for (const item of unmatched) {
        if ((!item.paths || item.paths.test(entry.file)) && text.search(item.pattern) !== -1) unmatched.delete(item)
      }
    }
  }
  return { files, findings, unmatched }
}

describe("rename guard", () => {
  test("shell relocation preserves upstream and fixture protections without exempting product copy", () => {
    for (const directory of ["packages/app", "packages/app-shell"]) {
      expect(kept(`${directory}/src/i18n/branding.test.ts`)).toBe(true)
      expect(oldNames(`${directory}/src/context/sdk.ts`, 'const name = "OpenCode"')).toEqual([
        `${directory}/src/context/sdk.ts:1: const name = "OpenCode"`,
      ])
    }
    expect(kept("packages/app-other/src/i18n/branding.test.ts")).toBe(false)
    expect(oldNames("packages/app-other/src/context/sdk.ts", "OpenCodeClient")).toHaveLength(1)
  })

  test("no tracked file or path names opencode outside the rename ledger", async () => {
    const result = await (snapshot ??= scan())
    // A broken listing would scan nothing and pass.
    expect(tracked.length).toBeGreaterThan(5000)
    expect(result.files.length).toBeGreaterThan(5000)
    expect(tracked.filter((file) => !kept(file)).flatMap((file) => oldNames(file, ""))).toEqual([])
    expect(result.findings).toEqual([])
    // The README is Orchestra's own text now; no ledger entry may exempt it again.
    expect(result.files).toContain("README.md")
  })

  test("every ledger entry still matches something, so the ledger cannot outlive its reasons", async () => {
    const result = await (snapshot ??= scan())
    expect(
      keptPaths
        .filter((entry) => !entry.requires || tracked.some((file) => file.startsWith(`${entry.requires}/`)))
        .filter((entry) => !tracked.some((file) => entry.path.test(file) && (/opencode/i.test(file) || /opencode/i.test(readFileSync(path.join(root, file), "latin1")))))
        .map((entry) => entry.reason),
    ).toEqual([])
    expect(
      Array.from(result.unmatched)
        .map((entry) => `${entry.pattern.source} (${entry.reason})`),
    ).toEqual([])
  })

  test("historical component evidence protects only its exact upstream fixture path and blob", () => {
    const evidence = "docs/audits/evidence/m13-and-native-component-gates.json"
    const receipt = '"packages/codemode/test/fixtures/opencode-v2-openapi.json": "934b22e389f4ae86039967dd8134d750780b025c"'
    const changed = receipt.replace("934b22e389f4ae86039967dd8134d750780b025c", "0".repeat(40))
    expect(oldNames(evidence, receipt)).toEqual([])
    expect(oldNames("docs/audits/evidence/other.json", receipt)).toEqual([
      `docs/audits/evidence/other.json:1: ${receipt}`,
    ])
    expect(oldNames(evidence, changed)).toEqual([`${evidence}:1: ${changed}`])
    expect(oldNames(evidence, `${receipt}\nOpenCode UI`)).toEqual([`${evidence}:2: OpenCode UI`])
    expect(kept(evidence)).toBe(false)
  })

  test("historical S4 evidence protects only the captured prompt fields and checkout output", () => {
    const archive = "modules/atlas/docs/design/genesis-chatgpt-results/20261111-v3-fresh/s4"
    const prompts = "modules/atlas/docs/design/genesis-ownership-prompts"
    const receipt = `"path": "${prompts}/opencode-1.md",`
    const artifact = `"file:${prompts}/opencode-2.md",`
    const checkout =
      "2026-11-11T17:41:33.6302437Z  * [new branch]            v2-parity-opencode      -> origin/v2-parity-opencode"
    for (const [file, other, line, changed] of [
      [`${archive}/inventory.json`, `${archive}/other.json`, receipt, receipt.replace('"path"', '"source"')],
      [`${archive}/producers/l1b/artifacts.json`, `${archive}/inventory.json`, artifact, artifact.replace("-2.md", "-3.md")],
      [
        `${archive}/runtime/ci-r1b/job-output.txt`,
        `${archive}/runtime/ci-r2/job-output.txt`,
        checkout,
        checkout.replace("6302437Z", "6302438Z"),
      ],
    ]) {
      expect(kept(file)).toBe(false)
      expect(oldNames(file, line)).toEqual([])
      expect(oldNames(other, line)).toEqual([`${other}:1: ${line}`])
      expect(oldNames(file, changed)).toEqual([`${file}:1: ${changed}`])
      expect(oldNames(file, `${line}\nOpenCode UI`)).toEqual([`${file}:2: OpenCode UI`])
    }
    const captures = [
      ["ci-v1", "17:12:38.3627063"],
      ["ci-r1", "17:37:49.4876101"],
      ["ci-r1b", "17:41:33.6302437"],
    ]
    for (const [run, timestamp] of captures) {
      const line = checkout.replace("17:41:33.6302437", timestamp)
      const file = `${archive}/runtime/${run}/job-output.txt`
      expect(oldNames(file, line)).toEqual([])
      for (const [other] of captures.filter(([candidate]) => candidate !== run)) {
        const otherFile = `${archive}/runtime/${other}/job-output.txt`
        expect(oldNames(otherFile, line)).toEqual([`${otherFile}:1: ${line}`])
      }
    }
  })

  test("flags an unprotected old name in text and in a path, and lets protected strings through", () => {
    expect(kept("packages/x/evidence/opencode.ts")).toBe(false)
    expect(kept("packages/x/opencode.log")).toBe(false)
    expect(kept("packages/x/LICENSE")).toBe(true)
    expect(oldNames("packages/x/src/a.ts", 'const name = "OpenCode"\nconst seal = "opencode:event-seal:v1"')).toEqual([
      'packages/x/src/a.ts:1: const name = "OpenCode"',
    ])
    expect(oldNames("packages/opencode/src/a.ts", "")).toEqual(["packages/opencode/src/a.ts: path"])
    expect(oldNames("packages/x/src/a.ts", 'fetch("https://models.opencode.ai/api.json")')).toEqual([])
    expect(oldNames("packages/codemode/test/openapi.test.ts", 'Bun.file("./fixtures/opencode-v2-openapi.json")')).toEqual([])
    expect(oldNames("packages/x/src/a.ts", 'Bun.file("./fixtures/opencode-v2-openapi.json")')).toEqual([
      'packages/x/src/a.ts:1: Bun.file("./fixtures/opencode-v2-openapi.json")',
    ])
  })
})
