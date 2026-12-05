import { resolveScreenImport, screenTextDigest, type AtlasScreenMap } from "./screen-data"
import { readScreenBinding, type ScreenBindingGap } from "./screen-registry"

export type ScreenSourceCapture = { path: string; content: string; textDigest: string }
export type ScreenSectionStep = {
  symbol: string
  source: ScreenSourceCapture
  target: string
  importPath: string
  line: number
  usageLine: number
  usage: "jsx" | "call"
}
export type ScreenSectionGap = {
  reason: ScreenBindingGap | "chapter-unresolved" | "source-unavailable" | "unresolved-import" | "ambiguous-import"
  path: string
  symbol: string
}

export function screenSection(value: string | undefined) {
  return value === "ownership" ? value : undefined
}

// A small, explicit reader for the section exposed by the contextual action. Every hop must
// be present in the selected project's current text and resolve uniquely in its catalogue.
// These observations do not certify the installed runtime, a Git revision, or a server call path.
export async function readScreenSection(input: {
  map: AtlasScreenMap
  files: readonly string[]
  read: (path: string) => Promise<string | undefined>
}) {
  const sources: ScreenSourceCapture[] = []
  const steps: ScreenSectionStep[] = []
  const failures: ScreenSectionGap[] = []
  const capture = async (path: string) => {
    const prior = sources.find((source) => source.path === path)
    if (prior) return prior
    if (!input.files.includes(path)) return
    const content = await input.read(path)
    if (content === undefined || content.length > 1_000_000) return
    const source = { path, content, textDigest: await screenTextDigest(content) }
    sources.push(source)
    return source
  }
  const follow = async (path: string, symbol: string, usage: "jsx" | "call") => {
    const source = await capture(path)
    if (!source) {
      failures.push({ reason: "source-unavailable", path, symbol })
      return
    }
    const binding = readScreenBinding(source.content, symbol, usage)
    if (binding.state !== "bound") {
      failures.push({ reason: binding.reason, path, symbol })
      return
    }
    const resolved = resolveScreenImport(path, binding.importPath, input.files)
    if (resolved.length !== 1) {
      failures.push({ reason: resolved.length ? "ambiguous-import" : "unresolved-import", path, symbol })
      return
    }
    const step = { symbol, source, target: resolved[0], importPath: binding.importPath,
      line: binding.line, usageLine: binding.usageLine, usage }
    steps.push(step)
    return step
  }
  const chapter = input.map.screens.find((screen) => screen.key === "atlas")
  if (!chapter?.componentId) {
    failures.push({ reason: "chapter-unresolved", path: input.map.source.path, symbol: "atlas" })
    return { sources, steps, failures, renderer: undefined, adapter: undefined }
  }
  const workspace = await follow(chapter.componentId, "AtlasWorkspace", "jsx")
  const content = workspace && await follow(workspace.target, "AtlasWorkspaceContent", "jsx")
  const component = content && await follow(content.target, "AtlasOwnershipDocument", "jsx")
  const renderer = component && await capture(component.target)
  if (component && !renderer)
    failures.push({ reason: "source-unavailable", path: component.target, symbol: component.symbol })
  // The UI's adapter is a different role from the backend generator. It is a separate observed
  // import+call from workspace.tsx, never an invented renderer→server dependency.
  const adapterBinding = renderer && workspace && await follow(workspace.target, "nativeOwnershipDocument", "call")
  const adapter = adapterBinding && await capture(adapterBinding.target)
  if (adapterBinding && !adapter)
    failures.push({ reason: "source-unavailable", path: adapterBinding.target, symbol: adapterBinding.symbol })
  return { sources, steps, failures, renderer, adapter }
}
