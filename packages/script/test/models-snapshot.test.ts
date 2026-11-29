import { expect, test } from "bun:test"
import { modelsManifest, modelsSnapshot, verifyModelsManifest, verifyReleaseModels } from "../src/models-snapshot"

const bytes = new TextEncoder().encode(JSON.stringify({ fixture: { id: "fixture", name: "Fixture", env: [], models: { example: { id: "example", name: "Example" } } } }))
const input = { sourceSha: "a".repeat(40), version: "1.2.3", lockfileSha256: "b".repeat(64), bunVersion: "1.3.14" }

test("all release targets must share the retained catalog bytes and candidate input identity", () => {
  const manifest = modelsManifest(input, bytes)
  const candidate = { cli: bytes, cliManifest: manifest, desktop: bytes, desktopManifest: manifest, ...input, modelsSnapshotSha256: manifest.modelsSnapshotSha256 }
  expect(verifyReleaseModels(candidate)).toEqual(manifest)
  for (const change of [
    { sourceSha: "c".repeat(40) }, { version: "1.2.4" }, { lockfileSha256: "d".repeat(64) },
    { bunVersion: "1.3.15" }, { modelsSnapshotSha256: "e".repeat(64) },
  ]) expect(() => verifyReleaseModels({ ...candidate, desktopManifest: { ...manifest, ...change } })).toThrow("MODELS_SNAPSHOT_IDENTITY_MISMATCH")
  expect(() => verifyReleaseModels({ ...candidate, desktop: new TextEncoder().encode('{"different":true}') })).toThrow()
  expect(() => verifyReleaseModels({ ...candidate, modelsSnapshotSha256: "e".repeat(64) })).toThrow("MODELS_VALIDATION_DIGEST_MISMATCH")
  expect(() => verifyModelsManifest(null, manifest)).toThrow("MODELS_SNAPSHOT_MANIFEST_INVALID")
})

test("missing, malformed, empty or altered release catalogs fail before a build", () => {
  for (const text of ["null", "[]", "{}", "not JSON"])
    expect(() => modelsSnapshot(new TextEncoder().encode(text), { required: true })).toThrow()
  expect(() => modelsSnapshot(new Uint8Array([0xff]), { required: true })).toThrow()
  expect(() => modelsSnapshot(bytes, { required: true, sha256: "a".repeat(64) })).toThrow("MODELS_SNAPSHOT_DIGEST_MISMATCH")
  expect(() => modelsSnapshot(bytes, { required: true, sha256: "invalid" })).toThrow("MODELS_SNAPSHOT_DIGEST_MISMATCH")
  expect(() => modelsManifest({ ...input, sourceSha: "bad" }, bytes)).toThrow("MODELS_SNAPSHOT_IDENTITY_INVALID")
  expect(modelsSnapshot(new TextEncoder().encode("{}"))).toMatchObject({ text: "{}" })
})
