import { Option, Schema } from "effect"
import { AtlasScreenMapDocument } from "@orchestra/schema/atlas-screen-map"
import { readScreenRegistry, type ScreenGap } from "./screen-registry"

export const SCREEN_REGISTRY_PATH = "packages/app-shell/src/orchestra/chapter-route.tsx"
export const SCREEN_EXTRACTOR = "orchestra-chapter-pages-v1"

export type AtlasScreenMap = AtlasScreenMapDocument
export type AtlasScreen = AtlasScreenMap["screens"][number]

export function extractScreenMap(input: {
  content: string
  path: string
  textDigest: string
  manifestId: string
  files: readonly string[]
}): AtlasScreenMap {
  const registry = readScreenRegistry(input.content)
  const gaps: ScreenGap[] = [...registry.gaps]
  const duplicate = new Set(
    registry.entries
      .filter((entry, index, entries) => entries.findIndex((other) => other.key === entry.key) !== index)
      .map((entry) => entry.key),
  )
  const screens = registry.entries.flatMap((entry) => {
    if (duplicate.has(entry.key)) {
      gaps.push({ reason: "duplicate-screen", key: entry.key, line: entry.line })
      return []
    }
    const candidates = resolveScreenImport(input.path, entry.importPath, input.files)
    if (candidates.length !== 1)
      gaps.push({
        reason: candidates.length ? "ambiguous-import" : "unresolved-import",
        key: entry.key,
        line: entry.line,
      })
    return [
      { ...entry, id: `orchestra:chapter:${entry.key}`, componentId: candidates.length === 1 ? candidates[0] : null },
    ]
  })
  const components = [...new Set(screens.flatMap((screen) => (screen.componentId ? [screen.componentId] : [])))].map(
    (id) => ({ id, path: id }),
  )
  return {
    schemaVersion: 1,
    extractor: SCREEN_EXTRACTOR,
    source: { kind: "working-tree", path: input.path, textDigest: input.textDigest, content: input.content },
    catalogManifestId: input.manifestId,
    screens,
    components,
    gaps,
    coverage: {
      entries: registry.total,
      recognized: screens.length,
      resolved: screens.filter((screen) => screen.componentId).length,
      classification: gaps.some((gap) => gap.reason.startsWith("registry-") || gap.reason === "lazy-binding")
        ? "unknown"
        : gaps.length
          ? "partial"
          : "complete",
    },
  }
}

export function resolveScreenImport(registryPath: string, specifier: string, files: readonly string[]) {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) return []
  const parts = registryPath.split("/").slice(0, -1)
  for (const part of specifier.split("/")) {
    if (!part || part === ".") continue
    if (part === "..") {
      if (!parts.length) return []
      parts.pop()
      continue
    }
    if (part.includes("\\") || part.includes("\0")) return []
    parts.push(part)
  }
  const path = parts.join("/")
  const names = /\.(?:tsx?|jsx?|mjs|cjs)$/.test(path)
    ? [path]
    : [
        path,
        ...["ts", "tsx", "js", "jsx", "mjs", "cjs"].flatMap((extension) => [
          `${path}.${extension}`,
          `${path}/index.${extension}`,
        ]),
      ]
  const known = new Set(files)
  return [...new Set(names.filter((candidate) => known.has(candidate)))]
}

export async function screenTextDigest(content: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

export async function readSavedScreenMap(value: unknown): Promise<AtlasScreenMap | undefined> {
  const decoded = Option.getOrUndefined(Schema.decodeUnknownOption(AtlasScreenMapDocument)(value))
  if (!decoded || (await screenTextDigest(decoded.source.content)) !== decoded.source.textDigest) return
  if (!safeScreenPath(decoded.source.path) || decoded.components.some((component) => !safeScreenPath(component.id)))
    return
  const regenerated = extractScreenMap({
    content: decoded.source.content,
    path: decoded.source.path,
    textDigest: decoded.source.textDigest,
    manifestId: decoded.catalogManifestId,
    files: decoded.components.map((component) => component.id),
  })
  // The source proves the route binding; stored canonical file identities are not
  // inferred from basenames. An ambiguous historical resolution stays a gap.
  if (
    new Set(decoded.components.map((component) => component.id)).size !== decoded.components.length ||
    decoded.components.some((component) => component.id !== component.path)
  )
    return
  if (
    new Set(decoded.screens.map((screen) => screen.id)).size !== decoded.screens.length ||
    decoded.screens.some(
      (screen) =>
        !regenerated.screens.some(
          (entry) =>
            entry.id === screen.id &&
            entry.key === screen.key &&
            entry.importPath === screen.importPath &&
            entry.line === screen.line &&
            (!screen.componentId || entry.componentId === screen.componentId),
        ) ||
        (screen.componentId && !decoded.components.some((component) => component.id === screen.componentId)),
    )
  )
    return
  if (
    decoded.screens.length !== regenerated.screens.length ||
    decoded.coverage.entries !== regenerated.coverage.entries ||
    decoded.coverage.recognized !== decoded.screens.length ||
    decoded.coverage.resolved !== decoded.screens.filter((screen) => screen.componentId).length
  )
    return
  if (
    decoded.screens.some(
      (screen) =>
        !screen.componentId &&
        !decoded.gaps.some(
          (gap) =>
            gap.key === screen.key &&
            gap.line === screen.line &&
            (gap.reason === "ambiguous-import" || gap.reason === "unresolved-import"),
        ),
    )
  )
    return
  if (
    decoded.coverage.classification !==
    (decoded.gaps.some((gap) => gap.reason.startsWith("registry-") || gap.reason === "lazy-binding")
      ? "unknown"
      : decoded.gaps.length
        ? "partial"
        : "complete")
  )
    return
  if (
    regenerated.gaps.some(
      (gap) =>
        gap.reason !== "unresolved-import" &&
        gap.reason !== "ambiguous-import" &&
        !decoded.gaps.some(
          (stored) => stored.reason === gap.reason && stored.key === gap.key && stored.line === gap.line,
        ),
    )
  )
    return
  if (decoded.components.some((component) => !decoded.screens.some((screen) => screen.componentId === component.id)))
    return
  return {
    ...decoded,
    screens: decoded.screens.map((screen) => ({ ...screen })),
    components: decoded.components.map((component) => ({ ...component })),
    coverage: { ...decoded.coverage },
    gaps: decoded.gaps.map((gap) => ({ ...gap })),
  }
}

function safeScreenPath(path: string) {
  return (
    !!path &&
    !path.includes("\\") &&
    !path.includes("\0") &&
    !path.split("/").some((part) => !part || part === "." || part === "..")
  )
}
