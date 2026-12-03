import type { Provider } from "./models-dev"

declare const ORCHESTRA_MODELS_DEV_JSON: string | undefined

// Keep the build-verified model catalog in a separate chunk for the offline fallback.
export function packagedSnapshot() {
  if (typeof ORCHESTRA_MODELS_DEV_JSON === "undefined") return
  return JSON.parse(ORCHESTRA_MODELS_DEV_JSON) as Record<string, Provider>
}
