import assert from "node:assert/strict"
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { ArtifactBlobs } from "../src/capability/artifact/blob"
import { ArtifactProtectedWorktree } from "../src/capability/artifact/protected-worktree"
import { Omni } from "../src/omni"

assert.equal(process.platform, "linux")
assert.equal(process.geteuid?.(), 0)
const addon = Bun.argv.at(-1)
const supervisor = process.env.HUGR_OMNI_SUPERVISOR
assert.ok(addon && supervisor)
Omni.configure({ addon, supervisor })

const root = await mkdtemp("/var/lib/orchestra-artifact-provider-")
try {
  const parent = join(root, "worktrees")
  const worktreeComponent = "registered"
  const tree = join(parent, worktreeComponent)
  const artifacts = join(tree, ".orchestra-artifacts")
  await mkdir(parent, { mode: 0o700 })
  await mkdir(tree, { mode: 0o700 })
  await mkdir(artifacts, { mode: 0o700 })
  const stat = await lstat(tree, { bigint: true })
  const registrationID = "registered-artifact-tree"
  const pins = [{ registrationID, worktreeComponent, expectedIdentity: `${stat.dev}:${stat.ino}` }]
  const native = await Omni.protectedBlobLinux(root)
  assert.ok(native, "expected the Linux protected blob addon")
  const provider = await ArtifactProtectedWorktree.open(native, pins)
  const contents = ["%PDF-1.7\n%%EOF\n", "label,value\nsample,42\n"]
  for (const content of contents) {
    const data = new TextEncoder().encode(content)
    const hash = ArtifactBlobs.hash(data)
    const read = { registrationID, hash, bytes: data.length }
    await assert.rejects(() => provider.publish({ registrationID: "foreign", hash, data }))
    await assert.rejects(() => provider.publish({ registrationID, hash: "f".repeat(64), data }))
    assert.equal(await provider.publish({ registrationID, hash, data }), "published")
    assert.equal(await provider.publish({ registrationID, hash, data }), "existing")
    assert.deepEqual(await provider.read(read), data)
    assert.deepEqual(Uint8Array.from(await readFile(join(artifacts, hash))), data)
  }
  const data = new TextEncoder().encode(contents[1])
  const hash = ArtifactBlobs.hash(data)
  await rename(tree, join(parent, "previous"))
  await mkdir(tree, { mode: 0o700 })
  await mkdir(artifacts, { mode: 0o700 })
  await writeFile(join(artifacts, hash), data, { mode: 0o400, flag: "wx" })
  await assert.rejects(() => provider.read({ registrationID, hash, bytes: data.length }))
  await assert.rejects(() => provider.publish({ registrationID, hash, data }))
  await assert.rejects(() => ArtifactProtectedWorktree.open(native, pins))
  console.log("Protected artifact provider: native PDF/CSV bytes verified and stale registration refused (UID 0)")
} finally {
  await rm(root, { recursive: true, force: true })
}
