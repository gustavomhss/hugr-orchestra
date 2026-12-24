import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"
import { modelsManifest, verifyModelsManifest } from "@orchestra/script/models-snapshot"
import { digest, fileReceipt, writeJSON } from "./package.manifest"
import { required, requireCI, targetById, productName } from "./platforms"

export function git(...args: string[]) {
  const result = Bun.spawnSync(["git", ...args], { stdout: "pipe", stderr: "pipe" })
  assert.equal(result.exitCode, 0, `git ${args[0]} failed`)
  return result.stdout.toString().trim()
}

export async function command(argv: string[], cwd = process.cwd(), env = process.env) {
  const child = Bun.spawn(argv, { cwd, env, stdout: "inherit", stderr: "inherit" })
  assert.equal(await child.exited, 0, `Native delivery command failed: ${argv[0]}`)
}

export function unpackedRoot(platform: string, arch: string, desktop: string) {
  if (platform === "darwin") return path.join(desktop, "dist", arch === "arm64" ? "mac-arm64" : "mac", `${productName}.app`)
  return path.join(desktop, "dist", platform === "win32" ? arch === "arm64" ? "win-arm64-unpacked" : "win-unpacked" : "linux-unpacked")
}

export function payloadPaths(platform: string) {
  return platform === "darwin"
    ? { main: `Contents/MacOS/${productName}`, resources: "Contents/Resources" }
    : { main: platform === "win32" ? `${productName}.exe` : "ai.hugr.orchestra.beta", resources: "resources" }
}

async function build() {
  requireCI()
  const target = targetById(required("ATLAS_NATIVE_TARGET"))
  assert.equal(process.platform, target.platform)
  assert.equal(process.arch, target.arch)
  const desktop = path.resolve(import.meta.dirname, "../..")
  const root = path.resolve(desktop, "../..")
  const evidence = required("ATLAS_DELIVERY_EVIDENCE")
  const source = required("ATLAS_DELIVERY_SOURCE")
  assert.equal(git("rev-parse", "HEAD"), source)
  assert.equal(source, process.env.GITHUB_SHA)
  assert.equal(git("status", "--porcelain", "--untracked-files=no"), "", "Build starts from exact tracked source")
  assert.equal(process.env.ORCHESTRA_CHANNEL, "beta")
  assert.match(required("ORCHESTRA_VERSION"), /^\d+\.\d+\.\d+$/)
  const models = modelsManifest({ sourceSha: source, version: required("ORCHESTRA_VERSION"), lockfileSha256: await digest(path.join(root, "bun.lock")), bunVersion: process.versions.bun }, await Bun.file(required("MODELS_DEV_API_JSON")).bytes())
  verifyModelsManifest(JSON.parse(await readFile(path.join(path.dirname(required("MODELS_DEV_API_JSON")), "models-inputs.json"), "utf8")), models)
  assert.equal(models.modelsSnapshotSha256, required("MODELS_DEV_API_SHA256"))
  await mkdir(evidence, { recursive: true })
  const prebuilt = process.env.ORCHESTRA_CLI_PREBUILT_DIR
  if (prebuilt) await copyFile(path.join(prebuilt, "CLI-INPUT-RECEIPT.json"), path.join(evidence, "CLI-INPUT-RECEIPT.json"))
  await writeJSON(path.join(evidence, "build-inputs.json"), {
    source, tree: git("rev-parse", "HEAD^{tree}"), target, version: required("ORCHESTRA_VERSION"),
    models, nativeInput: { addonSha256: await digest(required("HUGR_FABRIC_ADDON")), supervisorSha256: await digest(required("HUGR_FABRIC_SUPERVISOR")) },
    prebuiltCliInput: prebuilt ? await fileReceipt(path.join(evidence, "CLI-INPUT-RECEIPT.json")) : null,
    signingMode: required("ATLAS_NATIVE_SIGNING_MODE"), runId: required("GITHUB_RUN_ID"), runAttempt: required("GITHUB_RUN_ATTEMPT"),
  })
  const omni = path.join(required("RUNNER_TEMP"), "atlas-native-omni")
  await mkdir(path.join(omni, target.omni), { recursive: true })
  for (const destination of [omni, path.join(omni, target.omni)]) {
    await copyFile(required("HUGR_FABRIC_ADDON"), path.join(destination, "hugr_fabric.node"))
    await copyFile(required("HUGR_FABRIC_SUPERVISOR"), path.join(destination, path.basename(required("HUGR_FABRIC_SUPERVISOR"))))
  }
  const env = { ...process.env, RUST_TARGET: target.rust, OMNI_ARTIFACTS: omni, ORCHESTRA_FAST_BUILD: "1", NODE_OPTIONS: "--max-old-space-size=8192" }
  // prepare.ts stamps a tracked package version; prebuild performs the same staging without that mutation.
  await command([process.execPath, "scripts/prebuild.ts"], desktop, env)
  await command([process.execPath, "x", "electron-vite", "build"], desktop, env)
  const builder = { ...env, CSC_NAME: process.env.CSC_NAME?.replace(/^Developer ID Application: /, "") }
  await command([process.execPath, "x", "electron-builder", target.platform === "darwin" ? "--mac" : target.platform === "win32" ? "--win" : "--linux", `--${target.arch}`, "--publish", "never", "--config", "test/atlas-platform-delivery/build.config.ts"], desktop, builder)
  const payload = unpackedRoot(target.platform, target.arch, desktop)
  const resources = path.join(payload, payloadPaths(target.platform).resources)
  const require = createRequire(createRequire(import.meta.url).resolve("electron-builder"))
  const asar = require("@electron/asar") as { extractFile(archive: string, file: string): Buffer }
  const outputs = async (directory: string): Promise<string[]> => (await Promise.all((await readdir(directory, { withFileTypes: true })).map((entry) => entry.isDirectory() ? outputs(path.join(directory, entry.name)) : [path.join(directory, entry.name)]))).flat()
  const bundleHashes: Record<string, string> = {}
  for (const file of await outputs(path.join(desktop, "out"))) {
    const relative = path.relative(desktop, file)
    const packaged = createHash("sha256").update(asar.extractFile(path.join(resources, "app.asar"), relative)).digest("hex")
    assert.equal(packaged, await digest(file), `app.asar differs from actual build: ${relative}`)
    bundleHashes[relative.replaceAll("\\", "/")] = packaged
  }
  assert.ok(bundleHashes["out/main/index.js"])
  assert.equal(git("status", "--porcelain", "--untracked-files=no"), "", "Canonical build must not mutate tracked source")
  await writeJSON(path.join(evidence, "build-prepared.json"), {
    schemaVersion: 1, source, tree: git("rev-parse", "HEAD^{tree}"), target, modelsSnapshotSha256: models.modelsSnapshotSha256,
    version: required("ORCHESTRA_VERSION"), channel: "beta", signingMode: required("ATLAS_NATIVE_SIGNING_MODE"),
    runId: required("GITHUB_RUN_ID"), runAttempt: required("GITHUB_RUN_ATTEMPT"), payload, bundleHashes,
    inputs: await fileReceipt(path.join(evidence, "build-inputs.json")),
    hooks: "canonical prebuild, electron-vite, electron-builder; beforePack/afterPack/afterSign retained",
    electronFuses: { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false, onlyLoadAppFromAsar: true },
    publish: null, publishArgument: "never", qualification: "pending-independent-review", completedAt: new Date().toISOString(),
  })
}

if (import.meta.main) await build()
