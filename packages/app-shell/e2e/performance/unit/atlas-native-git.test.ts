import { expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { git } from "../atlas/atlas-native.runtime"

// This runtime and its whole-checkout profile explicitly require Linux.
const nativeTest = test.skipIf(process.platform !== "linux")

nativeTest("native corpus audit preserves every byte of a real Git listing larger than 1 MiB", () => {
  const directory = mkdtempSync(join(tmpdir(), "atlas-native-git-test-"))
  const before = captures()
  try {
    git(directory, ["init", "--quiet"])
    const prefix = ["corpus", ...Array.from({ length: 6 }, (_, index) => `segment-${index}-${"p".repeat(180)}`)].join("/")
    const paths = [
      ...Array.from({ length: 1024 }, (_, index) => `${prefix}/source-${index.toString().padStart(4, "0")}.ts`),
      `${prefix}/path with spaces.ts`,
      `${prefix}/unicode-é-空.ts`,
    ].sort()
    mkdirSync(join(directory, prefix), { recursive: true })
    paths.forEach((path, index) => writeFileSync(join(directory, path), `export const source = ${index}\n`))
    git(directory, ["add", "--force", "--all"])
    const expected = `${paths.join("\0")}\0`
    expect(Buffer.byteLength(expected, "utf8")).toBeGreaterThan(1024 * 1024)
    const listing = git(directory, ["ls-files", "-z"])
    expect(listing).toBe(expected)
    expect(Buffer.byteLength(listing, "utf8")).toBe(Buffer.byteLength(expected, "utf8"))
    expect(createHash("sha256").update(listing).digest("hex")).toBe(
      createHash("sha256").update(expected).digest("hex"),
    )
    expect(listing.split("\0").filter(Boolean)).toEqual(paths)
  } finally {
    rmSync(directory, { recursive: true, force: true })
    expect(captures()).toEqual(before)
  }
})

nativeTest("native Git capture preserves a nonzero Git failure and removes its owned temporary files", () => {
  const directory = mkdtempSync(join(tmpdir(), "atlas-native-git-test-"))
  const before = captures()
  try {
    git(directory, ["init", "--quiet"])
    try {
      git(directory, ["rev-parse", "--verify", "HEAD"])
      throw new Error("An unborn HEAD must fail instead of returning a successful empty capture")
    } catch (error) {
      expect(error).toMatchObject({ status: 128, stderr: expect.stringMatching(/\S/) })
    }
  } finally {
    rmSync(directory, { recursive: true, force: true })
    expect(captures()).toEqual(before)
  }
})

function captures() {
  return readdirSync(tmpdir()).filter((name) => name.startsWith("atlas-performance-git-")).sort()
}
