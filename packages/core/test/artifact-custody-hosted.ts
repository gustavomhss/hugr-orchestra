import assert from "node:assert/strict"
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { ArtifactBlobs } from "../src/capability/artifact/blob"
import { ArtifactProtectedWorktree } from "../src/capability/artifact/protected-worktree"
import { ArtifactCustodyChannel } from "../src/capability/artifact/custody-channel"
import { Omni } from "../src/omni"

assert.equal(process.geteuid?.(), 0)
assert.ok(process.env.HUGR_FABRIC_ADDON && process.env.HUGR_FABRIC_SUPERVISOR)
Omni.configure({ addon: process.env.HUGR_FABRIC_ADDON, supervisor: process.env.HUGR_FABRIC_SUPERVISOR })
const root = await mkdtemp("/var/lib/orchestra-artifact-link-")
try {
  const tree = join(root, "worktrees", "registered")
  await mkdir(join(tree, ".orchestra-artifacts"), { recursive: true, mode: 0o700 })
  const stat = await lstat(tree, { bigint: true })
  const pin = { custodyRegistrationID: "custody-id", registrationID: "artifact-id", worktreeComponent: "registered", expectedIdentity: `${stat.dev}:${stat.ino}` }
  await writeFile(join(root, "artifact-registrations.json"), JSON.stringify([pin]), { mode: 0o600 })
  const native = await Omni.protectedBlobLinux(root)
  assert.ok(native)
  await assert.rejects(() => ArtifactProtectedWorktree.openProvisioned(root, native, [{ registrationID: "other", worktreeComponent: "registered", projectID: "project", directory: "/worktree", repository: "/repository" }]))
  const provider = await ArtifactProtectedWorktree.openProvisioned(root, native, [{ registrationID: "custody-id", worktreeComponent: "registered", projectID: "project", directory: "/worktree", repository: "/repository" }])
  assert.ok(provider)
  const secret = crypto.getRandomValues(new Uint8Array(32))
  const handler = ArtifactCustodyChannel.handler(secret, provider)
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: async (request) => (await handler(request)) ?? new Response(null, { status: 404 }) })
  try {
    const send = (request: Request) => fetch(new Request(`http://127.0.0.1:${server.port}/_orchestra-artifact-custody/v1`, request))
    const client = ArtifactCustodyChannel.client(secret, send)
    for (const content of ["%PDF-1.7\n%%EOF\n", "label,value\nsample,42\n"]) {
      const data = new TextEncoder().encode(content)
      const hash = ArtifactBlobs.hash(data)
      assert.equal(await client.publish({ registrationID: "artifact-id", hash, data }), "published")
      assert.equal(await client.publish({ registrationID: "artifact-id", hash, data }), "existing")
      assert.deepEqual(await client.read({ registrationID: "artifact-id", hash, bytes: data.length }), data)
      assert.deepEqual(Uint8Array.from(await readFile(join(tree, ".orchestra-artifacts", hash))), data)
      await assert.rejects(() => client.read({ registrationID: "foreign", hash, bytes: data.length }))
    }
    const data = new TextEncoder().encode("label,value\nsample,42\n")
    const hash = ArtifactBlobs.hash(data)
    await rename(tree, tree + "-old")
    await mkdir(join(tree, ".orchestra-artifacts"), { recursive: true, mode: 0o700 })
    await assert.rejects(() => client.read({ registrationID: "artifact-id", hash, bytes: data.length }))
    console.log("Authenticated HTTP and pinned native addon: PDF/CSV round trips and stale inode rejection passed as UID 0")
  } finally { server.stop(true) }
} finally { await rm(root, { recursive: true, force: true }) }
