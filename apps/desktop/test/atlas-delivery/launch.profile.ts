import { lstat, readdir, readlink } from "node:fs/promises"
import path from "node:path"
import { digest } from "./package.manifest"

// Only the isolated XDG association locations are observed. This does not infer that Electron skipped its
// production setAsDefaultProtocolClient call, and does not inspect an owner's application or configuration.
export async function protocolFiles(profile: string) {
  const rows: { path: string; kind: string; bytes?: number; sha256?: string; target?: string }[] = []
  async function visit(relative: string) {
    const file = path.join(profile, relative)
    const stat = await lstat(file).catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return undefined
      throw error
    })
    if (!stat) return
    if (stat.isSymbolicLink()) {
      rows.push({ path: relative, kind: "symlink", target: await readlink(file) })
      return
    }
    if (stat.isDirectory()) {
      for (const name of (await readdir(file)).sort()) await visit(`${relative}/${name}`)
      return
    }
    if (!stat.isFile()) throw new Error("PROFILE_PROTOCOL_SPECIAL_FILE")
    rows.push({ path: relative, kind: "file", bytes: stat.size, sha256: await digest(file) })
  }
  for (const relative of ["config/mimeapps.list", "config/defaults.list", "data/applications"]) await visit(relative)
  return rows
}
