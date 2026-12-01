import { expect, test } from "bun:test"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { attachImpactDependencies } from "../src/atlas-impact-dependencies"

function fixture(run: (root: string, revision: string) => void) {
  const temporary = mkdtempSync(join(tmpdir(), "atlas-impact-dependencies-"))
  try {
    const root = join(temporary, "current")
    const revision = join(temporary, "revision")
    mkdirSync(root)
    mkdirSync(revision)
    run(root, revision)
  } finally {
    rmSync(temporary, { recursive: true, force: true })
  }
}

const link = (target: string, path: string) =>
  symlinkSync(target, path, process.platform === "win32" ? "junction" : "dir")

test("revision index dependencies redirect local workspace packages to pinned source", () =>
  fixture((root, revision) => {
    for (const location of [root, revision]) {
      mkdirSync(join(location, "packages/shared"), { recursive: true })
      mkdirSync(join(location, "packages/app"), { recursive: true })
    }
    writeFileSync(join(root, "packages/shared/index.ts"), "current source")
    writeFileSync(join(revision, "packages/shared/index.ts"), "base source")
    mkdirSync(join(root, "node_modules/@workspace"), { recursive: true })
    mkdirSync(join(root, "node_modules/third-party"))
    writeFileSync(join(root, "node_modules/third-party/index.js"), "installed dependency")
    link(join(root, "packages/shared"), join(root, "node_modules/@workspace/shared"))
    mkdirSync(join(root, "packages/app/node_modules/@workspace"), { recursive: true })
    link(join(root, "packages/shared"), join(root, "packages/app/node_modules/@workspace/shared"))
    const limitations = attachImpactDependencies(root, {
      directory: revision,
      packageRoots: ["packages/shared", "packages/app"],
    })
    expect(realpathSync(join(revision, "node_modules/@workspace/shared"))).toBe(
      realpathSync(join(revision, "packages/shared")),
    )
    expect(readFileSync(join(revision, "node_modules/@workspace/shared/index.ts"), "utf8")).toBe("base source")
    expect(readFileSync(join(revision, "packages/app/node_modules/@workspace/shared/index.ts"), "utf8")).toBe(
      "base source",
    )
    expect(realpathSync(join(revision, "node_modules/third-party"))).toBe(
      realpathSync(join(root, "node_modules/third-party")),
    )
    expect(limitations).toEqual(["dependency-environment-not-revision-pinned"])
    expect(readFileSync(join(root, "packages/shared/index.ts"), "utf8")).toBe("current source")
  }))

test("a workspace package absent at the chosen revision never falls back to current source", () =>
  fixture((root, revision) => {
    mkdirSync(join(root, "packages/new"), { recursive: true })
    mkdirSync(join(root, "node_modules/@workspace"), { recursive: true })
    writeFileSync(join(root, "packages/new/index.ts"), "only exists in head")
    link(join(root, "packages/new"), join(root, "node_modules/@workspace/new"))
    attachImpactDependencies(root, { directory: revision, packageRoots: [] })
    expect(existsSync(join(revision, "node_modules/@workspace/new"))).toBe(false)
  }))

test("a symlinked scope directory still redirects workspace entries individually", () =>
  fixture((root, revision) => {
    for (const location of [root, revision]) mkdirSync(join(location, "packages/shared"), { recursive: true })
    mkdirSync(join(root, "node_modules/.scopes/workspace"), { recursive: true })
    link(join(root, "packages/shared"), join(root, "node_modules/.scopes/workspace/shared"))
    link(join(root, "node_modules/.scopes/workspace"), join(root, "node_modules/@workspace"))
    attachImpactDependencies(root, { directory: revision, packageRoots: ["packages/shared"] })
    expect(realpathSync(join(revision, "node_modules/@workspace/shared"))).toBe(
      realpathSync(join(revision, "packages/shared")),
    )
  }))
