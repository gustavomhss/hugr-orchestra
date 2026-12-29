import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { installationKey, qualificationCachePrefix } from "../src/ci-install-inputs"

test("installation identity changes with every tracked installer input and excludes restored dependency trees", async () => {
  const root = await mkdtemp(join(tmpdir(), "install-identity-"))
  try {
    const files = ["package.json", "bun.lock", "packages/core/package.json", "apps/desktop/package.json", "modules/atlas/package.json",
      "bunfig.toml", "patches/native.patch", "packages/core/script/fix-node-pty.ts", "modules/atlas/scripts/fix-scip-types.mjs",
      "packages/script/src/ci-install-lock.ts",
      ".github/actions/setup-bun/action.yml", ".husky/pre-commit", "node_modules/some-package/package.json"]
    for (const file of files) {
      await mkdir(dirname(join(root, file)), { recursive: true })
      await writeFile(join(root, file), "original")
    }
    const before = installationKey(root, files, "bun=1;node=24;abi=137")
    for (const file of files.filter((file) => !file.startsWith("node_modules/"))) {
      await writeFile(join(root, file), "changed")
      expect(installationKey(root, files, "bun=1;node=24;abi=137")).not.toBe(before)
      await writeFile(join(root, file), "original")
    }
    await writeFile(join(root, "node_modules/some-package/package.json"), "restored")
    expect(installationKey(root, files, "bun=1;node=24;abi=137")).toBe(before)
    expect(installationKey(root, files.toReversed(), "bun=1;node=24;abi=137")).toBe(before)
    expect(installationKey(root, files, "bun=2;node=24;abi=137")).not.toBe(before)
    expect(installationKey(root, files, "bun=1;node=25;abi=141")).not.toBe(before)
    expect(() => installationKey(root, ["package.json"], "bun=1")).toThrow("INSTALL_INPUTS_INCOMPLETE")
    expect(() => installationKey(root, [...files, "../package.json"], "bun=1")).toThrow("INSTALL_INPUT_PATH_INVALID")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("Windows qualification installs cannot cross source, run, attempt or workflow scope", () => {
  const original = { role: "seed", scope: "epic" as const, job: "omni", sha: "a".repeat(40), run: "100", attempt: "1" }
  const prefix = qualificationCachePrefix(original)
  expect(prefix).toBe(`test-only-epic-${original.sha}-100-1-`)
  expect(qualificationCachePrefix({...original, role: "require", job: "unit-rest"})).toBe(prefix)
  const snapshot = {...original, scope: "snapshot" as const, job: "windows-dependencies"}
  expect(qualificationCachePrefix({...snapshot, role: "require", job: "test"})).toBe(qualificationCachePrefix(snapshot))
  expect(qualificationCachePrefix(snapshot)).not.toBe(prefix)
  for (const changed of [{sha:"b".repeat(40)}, {run:"101"}, {attempt:"2"}])
    expect(qualificationCachePrefix({...original,...changed})).not.toBe(prefix)
  expect(qualificationCachePrefix({...original, role:"none", scope:undefined, job:"release"})).toBe("")
  for (const wrong of [{scope:undefined},{job:"release"},{role:"require"},{role:"other"},{sha:"other"},{run:"0"},{attempt:"a"},{scope:"snapshot" as const},{job:"test"}])
    expect(()=>qualificationCachePrefix({...original,...wrong})).toThrow("QUALIFICATION_CACHE_SCOPE_INVALID")
})
