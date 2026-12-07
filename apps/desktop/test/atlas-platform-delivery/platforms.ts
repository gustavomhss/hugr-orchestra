import assert from "node:assert/strict"

export const platforms = [
  { id: "darwin-x64", platform: "darwin", arch: "x64", runner: "macos-15-intel", rust: "x86_64-apple-darwin", omni: "darwin-x64", formats: ["dmg", "zip"] },
  { id: "darwin-arm64", platform: "darwin", arch: "arm64", runner: "macos-15", rust: "aarch64-apple-darwin", omni: "darwin-arm64", formats: ["dmg", "zip"] },
  { id: "win32-x64", platform: "win32", arch: "x64", runner: "windows-2022", rust: "x86_64-pc-windows-msvc", omni: "win32-x64-msvc", formats: ["nsis"] },
  { id: "win32-arm64", platform: "win32", arch: "arm64", runner: "windows-11-arm", rust: "aarch64-pc-windows-msvc", omni: "win32-arm64-msvc", formats: ["nsis"] },
  { id: "linux-x64", platform: "linux", arch: "x64", runner: "ubuntu-24.04", rust: "x86_64-unknown-linux-gnu", omni: "linux-x64-gnu", formats: ["AppImage", "deb", "rpm"] },
] as const

export type Platform = typeof platforms[number]["platform"]
export type Architecture = typeof platforms[number]["arch"]
export type Format = typeof platforms[number]["formats"][number]
export type SigningMode = "signed" | "functional"

export const appId = "ai.hugr.orchestra.beta"
export const productName = "HuGR Orchestra Beta"
export const cells = platforms.flatMap((target) => target.formats.map((format) => ({
  id: `${target.id}-${format}`, target: target.id, platform: target.platform, arch: target.arch, format,
})))

export function targetById(id: string) {
  const target = platforms.find((target) => target.id === id)
  assert.ok(target, `Unknown native Desktop target: ${id}`)
  return target
}

export function cellById(id: string) {
  const cell = cells.find((cell) => cell.id === id)
  assert.ok(cell, `Unknown native Desktop cell: ${id}`)
  return cell
}

export function required(name: string) {
  const value = process.env[name]
  assert.ok(value, `Missing native delivery input: ${name}`)
  return value
}

export function requireCI() {
  assert.equal(process.env.CI, "true", "Native delivery scripts run only in CI")
  assert.equal(process.env.GITHUB_ACTIONS, "true", "Native delivery requires the retained GitHub Actions run")
}
