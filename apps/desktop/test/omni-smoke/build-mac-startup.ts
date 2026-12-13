import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { appendFile, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

assert.equal(process.env.GITHUB_ACTIONS, "true")
assert.ok(process.env.GITHUB_OUTPUT)
// Resolve one real file. The Bun CLI can interpret the leading test/ directory as an entrypoint.
const built = await Bun.build({
  entrypoints: [join(import.meta.dirname, "mac-startup.ts")],
  target: "node",
  format: "esm",
  packages: "external",
  env: "disable",
})
for (const diagnostic of built.logs) console.error(diagnostic)
assert.equal(built.success, true)
assert.equal(built.outputs.length, 1)
const artifact = built.outputs[0]!
assert.equal(artifact.kind, "entry-point")
const bytes = new Uint8Array(await artifact.arrayBuffer())
await writeFile(join(import.meta.dirname, "mac-startup.node.mjs"), bytes, { flag: "wx" })
// prepareProfile loads this sibling of the bundled driver before we restore the real login shell.
const shell = await readFile(join(import.meta.dirname, "../atlas-delivery/launch.shell"))
await writeFile(join(import.meta.dirname, "launch.shell"), shell, { flag: "wx" })
const sha256 = createHash("sha256").update(bytes).digest("hex")
await appendFile(process.env.GITHUB_OUTPUT, "sha256=" + sha256 + "\n")
console.log("MAC_STARTUP_DRIVER", JSON.stringify({ bytes: bytes.length, sha256 }))
