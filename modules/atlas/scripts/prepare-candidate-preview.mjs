import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { mkdir, open, realpath, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const cases = [
  ["cli", "apps/cli", "f9f2ff5b91ecca69f8302b6e29b05b609fd89f27"],
  ["schema", "packages/schema", "dca11103a6979e0bcc3f2dc7c06303f1242dfdd1"],
  ["server", "packages/server", "4727d5806efb01ca98eb7eefdf1bdcc1795206ab"],
  ["glm", "modules/engine-adapters/glm", "0caf5da57707117f6c977299c81a4bb95e0c8ce3"],
  ["relay", "modules/relay", "693255c8aa6b1db83aaf038b21879e172e12d7c5"],
  ["omni", "native/omni/bindings/node", "de184f24e4b0ab87eef7d768e3f64dd2ea1dff00"],
]
const gitBlob = bytes => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex")
const inside = (root, target) => {
  const relative = path.relative(root, target)
  return relative === "" || (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep))
}
const fail = code => { throw new Error(code) }
const errors = new Set(["E_ARGUMENT", "E_DESTINATION", "E_SOURCE", "E_PIN"])
// Shared with the focused synthetic fixture; does not write or grant authority.
export async function readPinnedCandidate(file, expected) {
  if (await realpath(file) !== file || constants.O_NOFOLLOW === undefined || constants.O_NONBLOCK === undefined) fail("E_SOURCE")
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  let bytes
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > 64 * 1024) fail("E_SOURCE")
    const buffer = Buffer.alloc(stat.size + 1)
    let position = 0
    while (position < buffer.length) {
      const {bytesRead} = await handle.read(buffer, position, buffer.length - position, position)
      if (!bytesRead) break
      position += bytesRead
    }
    if (position !== stat.size) fail("E_SOURCE")
    bytes = buffer.subarray(0, position)
  } finally { await handle.close() }
  if (gitBlob(bytes) !== expected) fail("E_PIN")
  return bytes
}

export async function preparePreview(arg) {
  if (!arg || !path.isAbsolute(arg) || arg !== path.resolve(arg) ||
      !/^atlas-skill-preview-[a-zA-Z0-9-]+$/.test(path.basename(arg))) fail("E_ARGUMENT")
  const repo = await realpath(fileURLToPath(new URL("../../../", import.meta.url)))
  const temp = await realpath(tmpdir())
  const parent = await realpath(path.dirname(arg))
  if (parent !== temp) fail("E_DESTINATION")
  const dest = path.join(parent, path.basename(arg))
  if (inside(repo, dest)) fail("E_DESTINATION")
  const base = path.join(repo, "docs", "atlas-ownership", "candidates")
  const verified = []
  for (const [id, unit, expected] of cases) {
    const file = path.join(base, unit, "skill-draft.md")
    const bytes = await readPinnedCandidate(file, expected)
    verified.push({name: "atlas-candidate-preview-" + id, bytes})
  }
  await mkdir(dest, {mode:0o700}) // Exclusive new root; never reuse or overwrite.
  const directory = path.join(dest, ".agents", "skills")
  await mkdir(path.join(dest, ".agents"), {mode:0o700})
  await mkdir(directory, {mode:0o700})
  for (const {name, bytes} of verified) {
    const folder = path.join(directory, name)
    await mkdir(folder, {mode:0o700})
    const header = Buffer.from(`---\nname: ${name}\ndescription: Disposable repository review preview\ninternal: true\n---\n`)
    await writeFile(path.join(folder, "SKILL.md"), Buffer.concat([header, bytes]), {flag:"wx", mode:0o600})
  }
  // Descriptor for explicitly isolated SkillV2 registry only; not auto-discovery configuration.
  return {registerInDisposableRegistryOnly: {type:"directory", path:directory}}
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv.length !== 3) fail("E_ARGUMENT")
    process.stdout.write(JSON.stringify(await preparePreview(process.argv[2])) + "\n")
  } catch (error) {
    process.stderr.write((errors.has(error?.message) ? error.message : "E_PREVIEW_REFUSED") + "\n")
    process.exitCode = 1
  }
}
