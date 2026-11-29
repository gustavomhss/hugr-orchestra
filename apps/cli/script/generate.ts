import { modelsSnapshot } from "@orchestra/script/models-snapshot"

const modelsUrl = process.env.ORCHESTRA_MODELS_URL || "https://models.dev"
const release = process.env.ORCHESTRA_RELEASE_BUILD === "1"
if (release && (!process.env.MODELS_DEV_API_JSON || !process.env.MODELS_DEV_API_SHA256))
  throw new Error("MODELS_RELEASE_SNAPSHOT_REQUIRED")

const bytes = process.env.MODELS_DEV_API_JSON
  ? await Bun.file(process.env.MODELS_DEV_API_JSON).bytes()
  : await fetch(`${modelsUrl}/api.json`, { signal: AbortSignal.timeout(60000) }).then(async (response) => {
      if (!response.ok) throw new Error(`MODELS_SNAPSHOT_HTTP_FAILURE:${response.status}`)
      return new Uint8Array(await response.arrayBuffer())
    })
const snapshot = modelsSnapshot(bytes, { required: release, sha256: process.env.MODELS_DEV_API_SHA256 })
export const modelsData = snapshot.text
export const modelsSnapshotSha256 = snapshot.sha256

process.stdout.write(`Loaded models.dev snapshot ${modelsSnapshotSha256}\n`)
