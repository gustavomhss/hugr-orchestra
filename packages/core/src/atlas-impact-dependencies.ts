import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, symlinkSync } from "node:fs"
import { isAbsolute, join, relative, sep } from "node:path"
import type { AtlasImpactIndexRequest } from "@orchestra/atlas-boundary/surface"

/** Reusing installed packages avoids modifying either lockfile. It is disclosed as an unpinned extraction input. */
export function attachImpactDependencies(
  root: string,
  request: Pick<AtlasImpactIndexRequest, "directory" | "packageRoots">,
): readonly string[] {
  const repository = realpathSync(root)
  const linked: string[] = []
  const linkPackage = (source: string, destination: string) => {
    if (!existsSync(source) || existsSync(destination)) return
    const actual = realpathSync(source)
    const local = relative(repository, actual)
    const inRepository = local !== ".." && !local.startsWith(`..${sep}`) && !isAbsolute(local)
    // Workspace package symlinks must resolve into this revision. Linking the original node_modules
    // directory wholesale would let a base index silently read head's workspace source files.
    const workspaceSource = inRepository && !local.split(sep).includes("node_modules")
    const target = workspaceSource ? join(request.directory, local) : actual
    if (!existsSync(target)) return
    const stat = lstatSync(target)
    if (!stat.isDirectory() && !stat.isFile()) return
    symlinkSync(
      target,
      destination,
      process.platform === "win32" && stat.isDirectory() ? "junction" : stat.isDirectory() ? "dir" : "file",
    )
    linked.push(destination)
  }
  for (const packageRoot of [...new Set([".", ...request.packageRoots])]) {
    const source = join(root, packageRoot, "node_modules")
    const destination = join(request.directory, packageRoot, "node_modules")
    if (!existsSync(source) || existsSync(destination)) continue
    const stat = lstatSync(source)
    if (!stat.isDirectory() && !stat.isSymbolicLink()) continue
    mkdirSync(destination)
    for (const entry of readdirSync(source, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue
      if (entry.name.startsWith("@") && lstatSync(realpathSync(join(source, entry.name))).isDirectory()) {
        mkdirSync(join(destination, entry.name))
        for (const child of readdirSync(join(source, entry.name)))
          linkPackage(join(source, entry.name, child), join(destination, entry.name, child))
        continue
      }
      linkPackage(join(source, entry.name), join(destination, entry.name))
    }
  }
  return linked.length ? ["dependency-environment-not-revision-pinned"] : []
}
