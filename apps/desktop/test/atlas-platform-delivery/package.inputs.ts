import assert from "node:assert/strict"
import { appendFile, chmod, copyFile, cp, mkdir, readFile } from "node:fs/promises"
import path from "node:path"
import { command, git } from "./build"
import { fileReceipt, inside, inventory, verifyFile, writeJSON } from "./package.manifest"
import type { Entry } from "./package.manifest"
import { required, requireCI } from "./platforms"

type Input = { source: string; tree: string; version?: string; modelsSnapshotSha256?: string; platform?: string; arch?: string; files: Entry[] }

async function restore(directory: string, name: string) {
  const receipt: Input = JSON.parse(await readFile(path.join(directory, name), "utf8"))
  assert.equal(receipt.source, required("ATLAS_DELIVERY_SOURCE"))
  assert.equal(receipt.tree, git("rev-parse", "HEAD^{tree}"))
  for (const entry of receipt.files) {
    assert.ok(entry.kind !== "symlink", "Native inputs must contain regular files/directories")
    if (entry.kind === "file") await verifyFile({ ...entry, path: inside(directory, entry.path) })
    if (process.platform !== "win32") await chmod(inside(directory, entry.path), entry.mode)
  }
  const actual = (await inventory(directory)).filter((entry) => entry.path !== name)
  // NTFS does not express Unix executable modes; retain those in the receipt and enforce them on Unix hosts.
  const portable = (entries: Entry[]) => entries.map((entry) => ({ ...entry, mode: process.platform === "win32" ? 0 : entry.mode }))
  assert.deepEqual(portable(actual), portable(receipt.files))
  return receipt
}

async function main() {
  requireCI()
  assert.equal(git("rev-parse", "HEAD"), required("ATLAS_DELIVERY_SOURCE"))
  const stage = process.argv[2]
  const temporary = required("RUNNER_TEMP")
  if (stage === "native") {
    const output = path.join(temporary, "atlas-native-input")
    await mkdir(path.join(output, "omni"), { recursive: true })
    await copyFile(required("HUGR_OMNI_ADDON"), path.join(output, "omni/hugr_omni.node"))
    await copyFile(required("HUGR_OMNI_SUPERVISOR"), path.join(output, "omni", process.platform === "win32" ? "hugr-omni-supervisor.exe" : "hugr-omni-supervisor"))
    if (process.platform !== "win32") await chmod(path.join(output, "omni/hugr-omni-supervisor"), 0o755)
    await cp(path.join(temporary, "tree-sitter", `${process.platform}-${process.arch}`), path.join(output, "tree-sitter"), { recursive: true, verbatimSymlinks: true })
    await writeJSON(path.join(output, "INPUT-RECEIPT.json"), { source: required("ATLAS_DELIVERY_SOURCE"), tree: git("rev-parse", "HEAD^{tree}"), platform: process.platform, arch: process.arch, files: await inventory(output) })
    return
  }
  if (stage === "cli-prepare") {
    for (const input of [
      { id: "linux-x64-gnu", platform: "linux", arch: "x64" }, { id: "linux-arm64-gnu", platform: "linux", arch: "arm64" },
      { id: "win32-x64-msvc", platform: "win32", arch: "x64" }, { id: "win32-arm64-msvc", platform: "win32", arch: "arm64" },
    ]) {
      const downloaded = path.join(temporary, "atlas-native-inputs", `atlas-native-input-${input.id}`)
      const receipt = await restore(downloaded, "INPUT-RECEIPT.json")
      assert.equal(receipt.platform, input.platform)
      assert.equal(receipt.arch, input.arch)
      await cp(path.join(downloaded, "omni"), path.join(temporary, "omni-artifacts", input.id), { recursive: true })
      await cp(path.join(downloaded, "tree-sitter"), path.join(temporary, "tree-sitter-artifacts", `${input.platform}-${input.arch}`), { recursive: true })
    }
    await appendFile(required("GITHUB_ENV"), `OMNI_ARTIFACTS=${path.join(temporary, "omni-artifacts")}\nTREE_SITTER_ARTIFACTS=${path.join(temporary, "tree-sitter-artifacts")}\n`)
    return
  }
  const output = path.join(temporary, "atlas-native-windows-cli")
  if (stage === "cli-export") {
    const root = path.resolve(import.meta.dirname, "../../../..")
    const targets = ["windows-x64-baseline", "windows-arm64", "linux-arm64", "linux-x64-baseline"]
    await command([process.execPath, "apps/cli/script/export-artifacts.ts", "--dist", "apps/cli/dist", "--out", output, "--version", required("ORCHESTRA_VERSION"), ...targets.flatMap((target) => ["--target", target])], root)
    for (const target of targets) {
      const bin = path.join(root, "apps/cli/dist", `cli-${target}`, "bin")
      for (const kind of ["tree-sitter", "ripgrep"]) await cp(path.join(bin, kind), path.join(output, `${kind}-${target}`), { recursive: true })
      await mkdir(path.join(output, `omni-${target}`))
      for (const name of ["hugr_omni.node", target.startsWith("windows-") ? "hugr-omni-supervisor.exe" : "hugr-omni-supervisor"])
        await copyFile(path.join(bin, name), path.join(output, `omni-${target}`, name))
    }
    await writeJSON(path.join(output, "CLI-INPUT-RECEIPT.json"), { source: required("ATLAS_DELIVERY_SOURCE"), tree: git("rev-parse", "HEAD^{tree}"), version: required("ORCHESTRA_VERSION"), modelsSnapshotSha256: required("MODELS_DEV_API_SHA256"), files: await inventory(output) })
    return
  }
  assert.equal(stage, "cli-verify")
  const receipt = await restore(output, "CLI-INPUT-RECEIPT.json")
  assert.equal(receipt.version, required("ORCHESTRA_VERSION"))
  assert.equal(receipt.modelsSnapshotSha256, required("MODELS_DEV_API_SHA256"))
  await appendFile(required("GITHUB_ENV"), `ORCHESTRA_CLI_PREBUILT_DIR=${output}\n`)
  console.log(JSON.stringify({ input: await fileReceipt(path.join(output, "CLI-INPUT-RECEIPT.json")), source: receipt.source, verified: true }))
}

if (import.meta.main) await main()
