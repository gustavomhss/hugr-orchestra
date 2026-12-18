import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { lstat, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { preparePreview, readPinnedCandidate } from "./prepare-candidate-preview.mjs"

const enabled = process.platform !== "win32" && constants.O_NONBLOCK !== undefined && constants.O_NOFOLLOW !== undefined
test("six pinned wrappers and no duplicate output", {skip:!enabled}, async () => {
  const tmp = await realpath(tmpdir())
  const name = path.join(tmp,"atlas-skill-preview-"+randomUUID())
  try {
    const res = await preparePreview(name)
    const dir = res.registerInDisposableRegistryOnly.path
    const units = {
      cli: "apps/cli", schema: "packages/schema", server: "packages/server",
      glm: "modules/engine-adapters/glm", relay: "modules/relay", omni: "native/omni/bindings/node",
    }
    const base = new URL("../../../docs/atlas-ownership/candidates/", import.meta.url)
    for (const [id, unit] of Object.entries(units)) {
      const label = "atlas-candidate-preview-" + id
      const file = path.join(dir, label, "SKILL.md")
      assert.equal((await lstat(file)).isFile(), true)
      const header = Buffer.from(`---\nname: ${label}\ndescription: Disposable repository review preview\ninternal: true\n---\n`)
      const expectedBody = await readFile(new URL(unit + "/skill-draft.md", base))
      assert.deepEqual(await readFile(file), Buffer.concat([header, expectedBody]))
    }
    await assert.rejects(preparePreview(name),{code:"EEXIST"})
  } finally { await rm(name,{recursive:true,force:true}) }
})
test("regular pinned bytes accepted; symlink, stale pin and special file refused", {skip:!enabled}, async () => {
  const tmp = await mkdtemp(path.join(await realpath(tmpdir()),"own-generator-fixture-"))
  const bytes = Buffer.from("fixture")
  const expected = createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex")
  const src = path.join(tmp,"source")
  const link = path.join(tmp,"link")
  const socket = path.join(tmp,"special")
  const server = createServer()
  try {
    await writeFile(src,bytes,{flag:"wx"})
    assert.deepEqual(await readPinnedCandidate(src,expected),bytes)
    await assert.rejects(readPinnedCandidate(src,"0".repeat(40)),{message:"E_PIN"})
    await symlink(src,link)
    await assert.rejects(readPinnedCandidate(link,expected),{message:"E_SOURCE"})
    await new Promise((resolve,reject) => {
      server.once("error",reject)
      server.listen(socket,resolve)
    })
    assert.equal((await lstat(socket)).isSocket(),true)
    await assert.rejects(readPinnedCandidate(socket,expected))
  } finally {
    if (server.listening) await new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve()))
    await rm(tmp,{recursive:true,force:true})
  }
})
