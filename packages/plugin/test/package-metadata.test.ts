import { expect, test } from "bun:test"
import manifest from "../package.json" with { type: "json" }
import { sdkPackageMetadata } from "../src/tool.js"

test("public SDK metadata preserves the owning manifest and its seven exports", () => {
  const metadata = sdkPackageMetadata()
  expect(metadata).toEqual(manifest)
  expect(Object.keys(metadata.exports)).toEqual([".", "./tool", "./tui", "./v2/effect", "./v2/effect/integration", "./v2/effect/plugin", "./v2/promise"])
  expect(Object.keys(metadata)).toEqual(Object.keys(manifest))
})

test("public metadata copies cannot change another caller or the owning manifest", () => {
  const original = JSON.stringify(manifest)
  const changed = sdkPackageMetadata()
  const retained = sdkPackageMetadata()
  changed.name = "@foreign/modified"
  changed.version = "0.0.0"
  changed.exports["."] = "./foreign.js"
  changed.files.push("foreign")
  changed.dependencies.effect = "foreign"
  expect(JSON.stringify(manifest)).toBe(original)
  expect(JSON.stringify(retained)).toBe(original)
  expect(JSON.stringify(sdkPackageMetadata())).toBe(original)
  expect(sdkPackageMetadata()).not.toBe(retained)
  expect(sdkPackageMetadata().exports).not.toBe(retained.exports)
})

test("the existing root and tool surface expose the same metadata function", async () => {
  const root = await import("../src/index.js")
  expect(root.sdkPackageMetadata).toBe(sdkPackageMetadata)
  expect(root.sdkPackageMetadata()).toEqual(manifest)
})
