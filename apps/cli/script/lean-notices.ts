import path from "node:path"
import { createHash } from "node:crypto"

export const leanPin = {
  name: "hugr-lean",
  version: "0.6.0",
  repository: "https://github.com/gustavomhss/HuGR-Lean",
  commit: "aa1535d9d9252cf19b90f9cbe98af98431987ef9",
  tree: "14f3a1fed9cdfdfce9a9c370b3d0b242a9317ad6",
  artifact: "hugr-lean-0.6.0-aa1535d9d925.tgz",
  producer: "https://github.com/gustavomhss/HuGR-Lean/actions/runs/47038222336",
  sha256: "72b237195ec3fc2f57a391dfcadceb448bb6b3e97ee8904600f9d92f3f43f477",
  integrity: "sha512-z9RepgeFAhSJOXKKopDNVHeMGlViweEA0+hLVX9FXNH6nIXxMPJkmqSD4iNTazv7XjJvU2pkjoR/XQt8wEK9Mw==",
  modifications: "npm registry tarball bytes unchanged; immutable filename. LICENSE, NOTICE, licenses/** and SOURCES.md copied byte-for-byte into the CLI.",
}
export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

export async function leanNotices(outdir: string) {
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
  // Extension: derive all shipped license/source notes from the digest-verified archive, not a second inventory.
  const names = [...files.keys()].filter((file) => file === "package/LICENSE" || file === "package/NOTICE" || file.startsWith("package/licenses/") || file.endsWith("/SOURCES.md"))
    .map((file) => file.slice("package/".length)).sort()
  for (const required of ["LICENSE", "NOTICE"]) if (!names.includes(required)) throw new Error(`Missing Lean material: ${required}`)
  if (!names.some((file) => file.startsWith("licenses/"))) throw new Error("Missing Lean donor licenses")
  if (!names.some((file) => file.endsWith("/SOURCES.md"))) throw new Error("Missing Lean source provenance")
  const materials = await Promise.all(names.map(async (file) => {
    if (path.isAbsolute(file) || file.includes("\\") || file.split("/").some((part) => !part || part === "." || part === "..")) throw new Error(`Invalid Lean material path: ${file}`)
    const original = files.get(`package/${file}`)
    if (!original) throw new Error(`Missing Lean material: ${file}`)
    const bytes = new Uint8Array(await original.arrayBuffer())
    if (!bytes.length) throw new Error(`Empty Lean material: ${file}`)
    await Bun.write(path.join(outdir, "licenses/hugr-lean", file), bytes)
    return { path: file, sha256: sha256(bytes) }
  }))
  await Bun.write(path.join(outdir, "licenses/hugr-lean/manifest.json"), JSON.stringify({ ...leanPin, materials }, null, 2) + "\n")
}
