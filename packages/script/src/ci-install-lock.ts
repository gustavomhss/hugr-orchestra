import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

/**
 * Bun's frozen check permits edits that retain the same resolved packages, including
 * a new edge to an existing workspace. CI also requires the declared dependency maps
 * and workspace closure to match the committed lock. Keep this bootstrap dependency
 * free: it runs before restoring node_modules and never writes or resolves packages.
 * Return a digest of the exact owned manifest/lock bytes so callers without Git can
 * also reject an installer mutation, while permitting coherent uncommitted inputs.
 * See https://bun.sh/docs/pm/cli/install#production-mode for Bun's frozen semantics.
 */
export function validateInstallLock(root: string) {
  const manifest = record(JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")), "package.json")
  const lock = record(Bun.JSONC.parse(readFileSync(path.join(root, "bun.lock"), "utf8")), "bun.lock")
  if (lock.lockfileVersion !== 1) throw new Error("FROZEN_LOCKFILE_FORMAT_UNSUPPORTED")
  const locked = record(lock.workspaces, "bun.lock workspaces")
  const workspace = record(Array.isArray(manifest.workspaces) || manifest.workspaces === undefined
    ? { packages: manifest.workspaces ?? [] }
    : manifest.workspaces, "package.json workspaces")
  const patterns = strings(workspace.packages, "workspace patterns").map((pattern) => {
    const relative = pattern.replace(/^!/, "").replace(/^\.\//, "").replace(/\/$/, "")
    if (!relative || path.posix.isAbsolute(relative) || path.win32.isAbsolute(relative) ||
      /[\\\x00-\x1f]/.test(relative) || relative.split("/").includes("..")) {
      throw new Error("FROZEN_LOCKFILE_WORKSPACE_PATH_INVALID")
    }
    return { exclude: pattern.startsWith("!"), glob: new Bun.Glob(`${relative}/package.json`) }
  })
  const files = [...new Set(patterns.filter((entry) => !entry.exclude).flatMap((entry) =>
    [...entry.glob.scanSync({ cwd: root, dot: true, onlyFiles: true, followSymlinks: false })],
  ))].map((file) => file.replaceAll("\\", "/")).filter((file) =>
    !file.split("/").includes("node_modules") && !patterns.some((entry) => entry.exclude && entry.glob.match(file)),
  )
  const directories = ["", ...files.map((file) => file.slice(0, -"/package.json".length))].sort()
  if (JSON.stringify(directories) !== JSON.stringify(Object.keys(locked).sort())) {
    throw new Error("FROZEN_LOCKFILE_WORKSPACES_MISMATCH")
  }
  for (const directory of directories) {
    const file = directory ? `${directory}/package.json` : "package.json"
    const current = directory ? record(JSON.parse(readFileSync(path.join(root, file), "utf8")), file) : manifest
    const expected = record(locked[directory], `bun.lock ${directory || "root"}`)
    for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      equalMap(current[field], expected[field], `${file} ${field}`)
    }
  }
  equalMap(manifest.overrides, lock.overrides, "overrides")
  // Bun retains patches only for identities present in the resolved package tree,
  // just as it filters unused trustedDependencies. Mirror that projection, not an
  // intersection with the patch map: a newly declared patch for a resolved package
  // must still fail if the lock does not record it. All patch inputs remain hashed.
  // bun-v1.3.14/src/install/lockfile/bun.lock.zig: found_patched_dependencies.
  const identities = new Set(Object.values(record(lock.packages, "bun.lock packages")).map((entry) => {
    if (!Array.isArray(entry) || typeof entry[0] !== "string") throw new Error("FROZEN_LOCKFILE_PACKAGE_INVALID")
    const identity = entry[0]
    const workspaceAt = identity.indexOf("@workspace:")
    if (workspaceAt < 0) return identity
    const row = record(locked[identity.slice(workspaceAt + "@workspace:".length)], "bun.lock workspace package")
    if (row.version !== undefined && typeof row.version !== "string") throw new Error("FROZEN_LOCKFILE_PACKAGE_INVALID")
    return `${identity.slice(0, workspaceAt)}@${row.version ?? ""}`
  }))
  const patches = record(manifest.patchedDependencies ?? {}, "patchedDependencies")
  if (Object.values(patches).some((value) => typeof value !== "string")) throw new Error("FROZEN_LOCKFILE_PATCH_INVALID")
  equalMap(Object.fromEntries(Object.entries(patches).filter(([name]) => identities.has(name))), lock.patchedDependencies, "patchedDependencies")
  // Scripts, install settings and trustedDependencies are covered by the install
  // cache key; they are not verbatim lock fields.
  equalMap(workspace.catalog ?? manifest.catalog, lock.catalog, "catalog")
  const catalogs = record(workspace.catalogs ?? manifest.catalogs ?? {}, "catalogs")
  const lockedCatalogs = record(lock.catalogs ?? {}, "bun.lock catalogs")
  if (JSON.stringify(Object.keys(catalogs).sort()) !== JSON.stringify(Object.keys(lockedCatalogs).sort())) {
    throw new Error("FROZEN_LOCKFILE_CATALOGS_MISMATCH")
  }
  for (const name of Object.keys(catalogs)) equalMap(catalogs[name], lockedCatalogs[name], `catalogs ${name}`)
  const inputs = directories.flatMap((directory) => ["package.json", "bun.lock", "bun.lockb"].map((name) => {
    const file = directory ? `${directory}/${name}` : name
    const absolute = path.join(root, file)
    return [file, existsSync(absolute) ? createHash("sha256").update(readFileSync(absolute)).digest("hex") : null]
  }))
  return createHash("sha256").update(JSON.stringify(inputs)).digest("hex")
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`FROZEN_LOCKFILE_INVALID: ${field}`)
  }
  return value as Record<string, unknown>
}

function strings(value: unknown, field: string) {
  if (!Array.isArray(value) || !value.every((entry): entry is string => typeof entry === "string")) {
    throw new Error(`FROZEN_LOCKFILE_INVALID: ${field}`)
  }
  return value as string[]
}

function equalMap(actual: unknown, expected: unknown, field: string) {
  const current = record(actual ?? {}, field)
  const locked = record(expected ?? {}, `bun.lock ${field}`)
  if (Object.values(current).some((value) => typeof value !== "string") ||
    Object.values(locked).some((value) => typeof value !== "string")) {
    throw new Error(`FROZEN_LOCKFILE_INVALID: ${field}`)
  }
  if (JSON.stringify(Object.entries(current).sort()) !== JSON.stringify(Object.entries(locked).sort())) {
    throw new Error(`FROZEN_LOCKFILE_MANIFEST_MISMATCH: ${field}`)
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  if (args.length > 1 || (args.length === 1 && args[0] !== "--fingerprint")) throw new Error("FROZEN_LOCKFILE_ARGUMENT_INVALID")
  const fingerprint = validateInstallLock(process.cwd())
  if (args[0] === "--fingerprint") console.log(fingerprint)
}
