import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"

/** Hash tracked install inputs only: restored node_modules must never become an input to its own cache key. */
export function installationKey(root: string, files: ReadonlyArray<string>, toolchain: string) {
  const selected = files.filter((file) => {
    if (file.split("/").includes("node_modules")) return false
    return /(^|\/)(package\.json|bunfig\.toml|\.npmrc|bun\.lockb?)$/.test(file) ||
      file.startsWith("patches/") || file.startsWith(".husky/") || file.startsWith(".github/actions/setup-bun/") ||
      /(^|\/)scripts?\/.*\.(?:[cm]?[jt]s|json|sh|ps1)$/.test(file) ||
      ["packages/script/src/ci-install-inputs.ts", "packages/script/src/ci-install-lock.ts"].includes(file)
  }).sort()
  if (!selected.includes("package.json") || !selected.includes("bun.lock")) throw new Error("INSTALL_INPUTS_INCOMPLETE")
  const digest = createHash("sha256").update(`install-v1\0${toolchain}\0`)
  for (const file of selected) {
    if (path.isAbsolute(file) || file.split("/").includes("..")) throw new Error("INSTALL_INPUT_PATH_INVALID")
    digest.update(file).update("\0").update(readFileSync(path.join(root, file))).update("\0")
  }
  return digest.digest("hex")
}
