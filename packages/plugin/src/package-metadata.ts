import manifest from "../package.json" with { type: "json" }

export function sdkPackageMetadata() {
  return structuredClone(manifest)
}
