import assert from "node:assert/strict"
import { lstat, readFile, realpath } from "node:fs/promises"
import { join, resolve } from "node:path"
import { RUNTIMES } from "@orchestra/core/backend-toolkit/manifest"
import { digest } from "./corpus"
import { command, systemEnvironment } from "./launch.command"
import type { Evidence } from "./evidence"

const node = RUNTIMES.node

/** This observes only the interpreter already acquired by the successful production index action. */
export async function observeManagedNode(profile: string, evidence: Evidence, generation: number) {
  const target = `${process.platform}-${process.arch}`
  const pin = Object.entries(node.targets).find(([key]) => key === target)?.[1]
  assert.ok(pin, `The production Node manifest must contain the native target ${target}`)
  const directory = join(profile, "cache/orchestra/backend-toolkit/runtimes/node", `${node.version}-${target}`)
  const executable = join(directory, pin.executable)
  assert.equal((await lstat(executable)).isFile(), true)
  assert.equal(await realpath(executable), resolve(executable), "The observed runtime must be the acquired confined file")
  const bytes = await readFile(executable)
  assert.ok(bytes.length > 0)
  const receiptBytes = await readFile(join(directory, ".runtime-pin"))
  const receipt = JSON.parse(receiptBytes.toString("utf8"))
  assert.deepEqual(receipt, { executable: pin.executable, artifact: {
    url: pin.artifact.url, integrity: pin.artifact.integrity, format: pin.artifact.format,
    entries: pin.artifact.entries.map((entry) => ({ from: entry.from, to: entry.to, executable: "executable" in entry && entry.executable === true })),
  } })
  assert.equal((await lstat(join(directory, ".complete"))).isFile(), true)
  const originalReceipt = evidence.write(`${generation}-managed-node.runtime-pin.json`, receiptBytes, "original-native-runtime-pin")
  const complete = evidence.write(`${generation}-managed-node.complete`, await readFile(join(directory, ".complete")), "original-native-runtime-completion")
  const observed = await command(executable, ["-p", "JSON.stringify({platform:process.platform,arch:process.arch,version:process.versions.node,execPath:process.execPath})"], {
    env: systemEnvironment(), timeout: 10_000,
  })
  const stdout = evidence.write(`${generation}-managed-node.stdout`, observed.stdout, "original-acquired-runtime-observation")
  const value = JSON.parse(observed.stdout)
  assert.equal(value.platform, process.platform)
  assert.equal(value.arch, process.arch)
  assert.equal(value.version, node.version)
  assert.equal(await realpath(value.execPath), await realpath(executable))
  assert.equal(digest(await readFile(executable)), digest(bytes), "Runtime observation must preserve acquired bytes")
  const result = { target, directory, executable, bytes: bytes.length, sha256: digest(bytes),
    native: value, invocation: { pid: observed.pid, exitCode: observed.code, signal: observed.signal, stdout },
    originalReceipt, complete, upstreamArchive: pin.artifact,
    scope: "Post-index inspection of the production-acquired interpreter; it supplied no runtime or index to the application. The archive integrity and executable SHA256 describe different bytes." }
  evidence.json(`${generation}-managed-node.json`, result)
  return result
}
