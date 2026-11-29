import assert from "node:assert/strict"
import { lstat } from "node:fs/promises"
import { artifactCustodyClient } from "../../cli/src/commands/handlers/artifact-custody-client"
import { createInstalledSheet } from "../../../packages/core/test/artifact-sheet-installed"

const [root, directory, repository, projectID, registrationID, socket, uidText] = Bun.argv.slice(-7)
assert.ok(root && directory && repository && projectID && registrationID && socket && uidText)
assert.equal(process.getuid?.(), Number(uidText))
assert.notEqual(process.getuid?.(), 0)
await assert.rejects(lstat(directory), { code: "EACCES" }, "ordinary Desktop UID cannot traverse the protected root")
const key = new Uint8Array(await Bun.stdin.arrayBuffer())
assert.equal(key.length, 32)
const provider = artifactCustodyClient(key, socket)
key.fill(0)
const result = await createInstalledSheet({ root, directory, repository, projectID, registrationID, provider })
console.log(JSON.stringify({ uid: process.getuid?.(), hash: result.hash, data: Buffer.from(result.data).toString("base64") }))
