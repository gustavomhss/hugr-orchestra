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

/** Exact isolated install prefix for a single authorized test workflow run. */
export function qualificationCachePrefix(input: {
  role: string
  scope: "epic" | "snapshot" | undefined
  job: string
  sha: string
  run: string
  attempt: string
}) {
  if (input.role === "none") return ""
  const jobs = input.scope === "epic" ? ["omni", "unit-rest"] : input.scope === "snapshot" ? ["windows-dependencies", "test"] : []
  if (!jobs.length || (input.role !== "seed" && input.role !== "require") ||
      input.job !== jobs[input.role === "seed" ? 0 : 1] ||
      !/^[0-9a-f]{40}$/.test(input.sha) || !/^[1-9][0-9]*$/.test(input.run) || !/^[1-9][0-9]*$/.test(input.attempt))
    throw new Error("QUALIFICATION_CACHE_SCOPE_INVALID")
  return `test-only-${input.scope}-${input.sha}-${input.run}-${input.attempt}-`
}
