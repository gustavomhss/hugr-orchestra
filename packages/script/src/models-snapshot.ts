import { createHash } from "node:crypto"

export function modelsSnapshot(bytes: Uint8Array, input: { readonly required?: boolean; readonly sha256?: string } = {}) {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  const data: unknown = JSON.parse(text)
  if (!data || typeof data !== "object" || Array.isArray(data) || input.required && Object.keys(data).length === 0)
    throw new Error("MODELS_SNAPSHOT_EMPTY_OR_INVALID")
  const sha256 = createHash("sha256").update(bytes).digest("hex")
  if (input.sha256 !== undefined && (!/^[a-f0-9]{64}$/.test(input.sha256) || sha256 !== input.sha256))
    throw new Error("MODELS_SNAPSHOT_DIGEST_MISMATCH")
  return { text, sha256 }
}

export function modelsManifest(input: {
  readonly sourceSha: string; readonly version: string; readonly lockfileSha256: string; readonly bunVersion: string;
}, bytes: Uint8Array) {
  if (!/^[a-f0-9]{40}$/.test(input.sourceSha) || !/^\d+\.\d+\.\d+$/.test(input.version) || !/^[a-f0-9]{64}$/.test(input.lockfileSha256) || !input.bunVersion)
    throw new Error("MODELS_SNAPSHOT_IDENTITY_INVALID")
  return { schemaVersion: 1, ...input, modelsSnapshotSha256: modelsSnapshot(bytes, { required: true }).sha256 }
}

export function verifyModelsManifest(manifest: unknown, expected: ReturnType<typeof modelsManifest>) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) throw new Error("MODELS_SNAPSHOT_MANIFEST_INVALID")
  const row = manifest as Record<string, unknown>
  for (const [key, value] of Object.entries(expected))
    if (row[key] !== value) throw new Error(`MODELS_SNAPSHOT_IDENTITY_MISMATCH:${key}`)
}

export function verifyReleaseModels(input: {
  readonly cli: Uint8Array; readonly cliManifest: unknown; readonly desktop: Uint8Array; readonly desktopManifest: unknown;
  readonly sourceSha: string; readonly version: string; readonly modelsSnapshotSha256: unknown;
}) {
  if (!input.cliManifest || typeof input.cliManifest !== "object" || Array.isArray(input.cliManifest)) throw new Error("MODELS_SNAPSHOT_MANIFEST_INVALID")
  const manifest = input.cliManifest as Record<string, unknown>
  if (typeof manifest.lockfileSha256 !== "string" || typeof manifest.bunVersion !== "string" || typeof input.modelsSnapshotSha256 !== "string")
    throw new Error("MODELS_SNAPSHOT_MANIFEST_INVALID")
  const expected = modelsManifest({ sourceSha: input.sourceSha, version: input.version, lockfileSha256: manifest.lockfileSha256, bunVersion: manifest.bunVersion }, input.cli)
  verifyModelsManifest(input.cliManifest, expected)
  verifyModelsManifest(input.desktopManifest, expected)
  modelsSnapshot(input.desktop, { required: true, sha256: expected.modelsSnapshotSha256 })
  if (input.modelsSnapshotSha256 !== expected.modelsSnapshotSha256) throw new Error("MODELS_VALIDATION_DIGEST_MISMATCH")
  return expected
}
