import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from "node:fs"
import { isAbsolute, relative, resolve, sep } from "node:path"

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** Bound all file reads, refuse any symlink component and verify a pinned
 * regular fd/readback. Only a genuinely absent component means missing. */
export function pathStat(root: string, target: string, file: boolean) {
  const base = resolve(root), path = resolve(target)
  if (realpathSync(base) !== base || !lstatSync(base).isDirectory()) throw new Error("unsafe context root")
  const child = relative(base, path)
  if (!child || isAbsolute(child) || child === ".." || child.startsWith(".." + sep)) throw new Error("unsafe context path")
  let current = base
  const parts = child.split(sep)
  for (const [offset, part] of parts.entries()) {
    current = resolve(current, part)
    let stat
    try { stat = lstatSync(current) } catch (error) {
      if ((error as { code?: unknown }).code === "ENOENT") return undefined
      throw error
    }
    const last = offset === parts.length - 1
    if (stat.isSymbolicLink() || (last && file ? !stat.isFile() : !stat.isDirectory()))
      throw new Error("unsafe context path")
    if (last) return stat
  }
  return undefined
}
export function readBounded(root: string, path: string, maximum: number, singleLink = false): string | undefined {
  const before = pathStat(root, path, true)
  if (!before) return undefined
  if (singleLink && before.nlink !== 1) throw new Error("unsafe context file links")
  if (before.size > maximum) throw new Error("context byte limit")
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const same = (stat: NonNullable<typeof before>) => stat.isFile() && stat.ino === before.ino && stat.dev === before.dev &&
      stat.size === before.size && stat.mtimeMs === before.mtimeMs && stat.ctimeMs === before.ctimeMs &&
      (!singleLink || stat.nlink === 1)
    if (!same(fstatSync(fd))) throw new Error("context file changed")
    const bytes = Buffer.alloc(before.size + 1)
    let length = 0
    while (length < bytes.length) {
      const size = readSync(fd, bytes, length, bytes.length - length, null)
      if (size === 0) break
      length += size
    }
    const after = pathStat(root, path, true)
    if (length !== before.size || !after || !same(after) || !same(fstatSync(fd))) throw new Error("context file changed")
    return decoder.decode(bytes.subarray(0, length))
  } finally { closeSync(fd) }
}
