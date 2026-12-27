import fs from "node:fs/promises"
import path from "node:path"
import { FSUtil } from "@orchestra/core/fs-util"

// Fixture-only transport allowlist. Git may spell an absolute Windows path
// with forward slashes; it must still identify the exact registered real root.
export async function fixtureGitCwd(directory: string, cwd: string, managed: ReadonlySet<string> = new Set()): Promise<string> {
  const candidate = FSUtil.windowsPath(cwd)
  if (!path.isAbsolute(candidate)) throw Error("non-fixture Git cwd")
  const root = [directory, ...managed].find((entry) => path.relative(entry, candidate) === "")
  if (!root) throw Error("non-fixture Git cwd")
  const canonical = await fs.realpath(root)
  const actual = await fs.realpath(candidate)
  if (canonical !== path.normalize(root) || actual !== canonical || !(await fs.stat(actual)).isDirectory())
    throw Error("non-fixture Git cwd")
  return canonical
}
