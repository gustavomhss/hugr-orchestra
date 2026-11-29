import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { installationKey } from "../src/ci-install-inputs"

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
