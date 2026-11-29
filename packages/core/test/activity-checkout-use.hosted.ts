import assert from "node:assert/strict"
import { chmod, lstat, mkdir, mkdtemp, open, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { ActivityArmProof } from "../src/activity-arm-proof"

assert.equal(process.platform, "linux")
assert.equal(process.geteuid?.(), 0)
const custodyRoot = await mkdtemp("/var/lib/orchestra-checkout-use-")
try {
  const parent = path.join(custodyRoot, "worktrees")
  const worktree = path.join(parent, "registered")
  const target = path.join(worktree, "tracked.txt")
  await mkdir(parent, { mode: 0o700 })
  await mkdir(worktree, { mode: 0o700 })
  await writeFile(target, "fixture", { mode: 0o600, flag: "wx" })
  const info = await lstat(worktree, { bigint: true })
  const input = { custodyRoot, worktree, identity: `${info.dev}:${info.ino}` }
  const inspect = () => ActivityArmProof.inspectRegisteredCheckout(input, AbortSignal.timeout(15_000))
  const idle = await inspect()
  assert.ok(idle?.idle, "registered checkout should be idle")
  assert.ok(await idle.isCurrent())

  const holder = await open(target, "r")
  try {
    const busy = await inspect()
    assert.equal(busy?.idle, false, "a real open file must block the checkout")
  } finally {
    await holder.close()
  }
  assert.equal(await ActivityArmProof.inspectRegisteredCheckout({ ...input, identity: "0:1" }), undefined)
  await chmod(worktree, 0o720)
  assert.equal(await inspect(), undefined)
  assert.equal(await idle.isCurrent(), false)
  console.log("Registered checkout use probe: idle, held file, stale inode, and writable custody refused as expected")
} finally {
  await rm(custodyRoot, { recursive: true, force: true })
}
