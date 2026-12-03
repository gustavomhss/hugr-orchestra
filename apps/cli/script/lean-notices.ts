import path from "node:path"
import { createHash } from "node:crypto"

export const leanPin = {
  name: "hugr-lean",
  version: "0.5.0",
  repository: "https://github.com/gustavomhss/HuGR-Lean",
  commit: "401b0d2e76badd5a3a2d96891bd50e1cb9ca14e6",
  tree: "7f4e23589aa1bb512c6eeeab547ad18fb73c0f03",
  artifact: "hugr-lean-0.5.0-401b0d2e76ba.tgz",
  producer: "https://github.com/gustavomhss/HuGR-Lean/actions/runs/46999377348",
  sha256: "0fef86eb7c39edcdf8e794625824d6efd9792c8cce8f55d617ce015c2a8d3482",
  integrity: "sha512-tYh3TWov001vQnqHYVIeONkaWyhctzeG0GWEkfnBD+kc7hAdAu/xbRryqDKDoyeOxh5zliaxwsporpq2tcNGcA==",
  modifications: "npm registry tarball bytes unchanged; immutable filename. LICENSE, NOTICE, licenses/** and SOURCES.md copied byte-for-byte into the CLI.",
}
export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

export async function leanNotices(outdir: string, includeCollector: boolean) {
  const core = path.resolve(import.meta.dirname, "../../../packages/core")
  const archive = new Uint8Array(await Bun.file(path.join(core, "vendor", leanPin.artifact)).arrayBuffer())
  if (sha256(archive) !== leanPin.sha256) throw new Error("Unapproved Lean archive")
  if (`sha512-${createHash("sha512").update(archive).digest("base64")}` !== leanPin.integrity) throw new Error("Lean archive integrity mismatch")
  const dependency = (await Bun.file(path.join(core, "package.json")).json()).dependencies[leanPin.name]
  if (dependency !== `file:./vendor/${leanPin.artifact}`) throw new Error("Lean package dependency differs from notice pin")
  const files = await new Bun.Archive(archive).files()
  const metadata = files.get("package/package.json")
  if (!metadata) throw new Error("Missing Lean package metadata")
  const pkg = JSON.parse(await metadata.text())
  if (pkg.name !== leanPin.name || pkg.version !== leanPin.version) throw new Error("Unapproved Lean package")
  const write = async (directory: string, file: string) => {
    if (path.isAbsolute(file) || file.includes("\\") || file.split("/").some((part) => !part || part === "." || part === "..")) throw new Error(`Invalid Lean material path: ${file}`)
    const original = files.get(`package/${file}`)
    if (!original) throw new Error(`Missing Lean material: ${file}`)
    const bytes = new Uint8Array(await original.arrayBuffer())
    if (!bytes.length) throw new Error(`Empty Lean material: ${file}`)
    await Bun.write(path.join(outdir, directory, file), bytes)
    return bytes
  }
  // Extension: derive all shipped license/source notes from the digest-verified archive, not a second inventory.
  const names = [...files.keys()].filter((file) => file === "package/LICENSE" || file === "package/NOTICE" || file.startsWith("package/licenses/") || file.endsWith("/SOURCES.md"))
    .map((file) => file.slice("package/".length)).sort()
  for (const required of ["LICENSE", "NOTICE"]) if (!names.includes(required)) throw new Error(`Missing Lean material: ${required}`)
  if (!names.some((file) => file.startsWith("licenses/"))) throw new Error("Missing Lean donor licenses")
  if (!names.some((file) => file.endsWith("/SOURCES.md"))) throw new Error("Missing Lean source provenance")
  const materials = await Promise.all(names.map(async (file) => ({
    path: file,
    sha256: sha256(await write("licenses/hugr-lean", file)),
  })))
  await Bun.write(path.join(outdir, "licenses/hugr-lean/manifest.json"), JSON.stringify({ ...leanPin, materials }, null, 2) + "\n")

  if (!includeCollector) return
  const runtime = [...files.keys()].filter((file) => file === "package/package.json" || file.startsWith("package/dist/"))
    .map((file) => file.slice("package/".length))
  for (const required of ["dist/cli/shell.js", "dist/cli/shell-relay.js"])
    if (!runtime.includes(required)) throw new Error(`Missing Lean collector runtime: ${required}`)
  await Promise.all(runtime.map((file) => write("lean", file)))
}
