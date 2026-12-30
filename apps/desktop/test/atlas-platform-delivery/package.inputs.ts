import assert from "node:assert/strict"
import { appendFile, chmod, copyFile, cp, mkdir, readFile, writeFile } from "node:fs/promises"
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
  const windowsNativeCopy = name === "INPUT-RECEIPT.json" && receipt.platform === "win32" && process.platform === "linux"
  const expected = receipt.files.map((entry) => {
    if (!windowsNativeCopy) return entry
    assert.equal(entry.mode, 0o666, `Unexpected NTFS input mode: ${entry.path}`)
    // Transport policy for a Linux build copy, not a claim of equivalent NTFS permissions.
    return { ...entry, mode: entry.kind === "directory" ? 0o755 : 0o644 }
  })
  for (const entry of expected) {
    assert.ok(entry.kind !== "symlink", "Native inputs must contain regular files/directories")
    if (entry.kind === "file") await verifyFile({ ...entry, path: inside(directory, entry.path) })
    if (process.platform !== "win32") await chmod(inside(directory, entry.path), entry.mode)
  }
  const actual = (await inventory(directory)).filter((entry) => entry.path !== name)
  // NTFS cannot enforce Unix modes. Unix hosts require the original or explicitly declared transport modes above.
  const portable = (entries: Entry[]) => entries.map((entry) => ({ ...entry, mode: process.platform === "win32" ? 0 : entry.mode }))
  assert.deepEqual(portable(actual), portable(expected))
  if (windowsNativeCopy) {
    const evidence = path.join(required("RUNNER_TEMP"), "atlas-native-input-restoration")
    await mkdir(evidence, { recursive: true })
    await writeFile(path.join(evidence, `${path.basename(directory)}.INPUT-RECEIPT.json`), await readFile(path.join(directory, name)), { flag: "wx" })
    await writeJSON(path.join(evidence, `${path.basename(directory)}.RESTORE-RECEIPT.json`), {
      schemaVersion: 1,
      source: receipt.source, tree: receipt.tree, inputPlatform: receipt.platform, inputArch: receipt.arch,
      hostPlatform: process.platform, hostArch: process.arch,
      originalReceipt: await fileReceipt(path.join(directory, name)),
      policy: { name: "native-windows-input-copy-on-linux", originalMode: 0o666, directoryMode: 0o755, fileMode: 0o644, windowsPermissionEquivalence: false },
      originalInventory: receipt.files,
      restoredInventory: actual,
      bytesAndInventoryVerified: true,
    })
  }
  return receipt
}

const windowsTargets = ["windows-x64-baseline", "windows-arm64", "linux-arm64", "linux-x64-baseline"]

export async function exportWindowsClis(dist: string, output: string, version: string) {
  const root = path.resolve(import.meta.dirname, "../../../..")
  const args = ["--dist", dist, "--out", output, "--version", version]
  await command([
    process.execPath, "apps/cli/script/export-artifacts.ts", ...args,
    ...windowsTargets.flatMap((target) => ["--target", target]),
  ], root)
  // The standalone CLI export omits the Desktop companion. Bind every native and WSL
  // reader to its parent before the transport receipt seals the directory.
  await command([process.execPath, "apps/cli/script/attach-genesis-artifacts.ts", ...args], root)
}

async function main() {
  requireCI()
  assert.equal(git("rev-parse", "HEAD"), required("ATLAS_DELIVERY_SOURCE"))
  const stage = process.argv[2]
  const temporary = required("RUNNER_TEMP")
  if (stage === "native") {
    const output = path.join(temporary, "atlas-native-input")
    await mkdir(path.join(output, "omni"), { recursive: true })
    await copyFile(required("HUGR_FABRIC_ADDON"), path.join(output, "omni/hugr_fabric.node"))
    await copyFile(required("HUGR_FABRIC_SUPERVISOR"), path.join(output, "omni", process.platform === "win32" ? "hugr-fabric-supervisor.exe" : "hugr-fabric-supervisor"))
    if (process.platform !== "win32") await chmod(path.join(output, "omni/hugr-fabric-supervisor"), 0o755)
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
    const dist = path.resolve(import.meta.dirname, "../../../cli/dist")
    await exportWindowsClis(dist, output, required("ORCHESTRA_VERSION"))
    for (const target of windowsTargets) {
      const bin = path.join(dist, `cli-${target}`, "bin")
      for (const kind of ["tree-sitter", "ripgrep"]) await cp(path.join(bin, kind), path.join(output, `${kind}-${target}`), { recursive: true })
      await mkdir(path.join(output, `omni-${target}`))
      for (const name of ["hugr_fabric.node", target.startsWith("windows-") ? "hugr-fabric-supervisor.exe" : "hugr-fabric-supervisor"])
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
