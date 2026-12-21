const tones = ["blue", "warm", "green"] as const
const patterns = [
  { pattern: "solid", dash: "none" },
  { pattern: "dashed", dash: "8 5" },
  { pattern: "dotted", dash: "0 6" },
  { pattern: "dash-dot", dash: "10 5 0 5" },
] as const

export const EXPLORER_WIRE_STYLE_COUNT = tones.length * patterns.length
export type ExplorerWireStyle = {
  id: number
  tone: typeof tones[number]
  pattern: typeof patterns[number]["pattern"]
  dash: string
  collision: boolean
}

function compareIdentity(a: string, b: string) {
  const locale = a.localeCompare(b)
  return locale || (a < b ? -1 : a > b ? 1 : 0)
}

function sourceHash(source: string) {
  return source.split("").reduce((value, character) => Math.imul(value ^ character.charCodeAt(0), 16777619), 2166136261) >>> 0
}

function styleAt(id: number, collision = false): ExplorerWireStyle {
  return { id, tone: tones[id % tones.length], ...patterns[Math.floor(id / tones.length)], collision }
}

// A fallback cue belongs to the source identity and never depends on destination,
// selection, page or input order. Projection-aware callers should allocate the
// complete visible set so collisions do not occur before the finite palette ends.
export function explorerWireStyle(source: string) {
  return styleAt(sourceHash(source) % EXPLORER_WIRE_STYLE_COUNT)
}

export function allocateExplorerWireStyles(sources: readonly string[]) {
  const ordered = [...new Set(sources)].sort(compareIdentity)
  const used = new Set<number>()
  const styles = new Map<string, ExplorerWireStyle>()
  ordered.forEach((source, index) => {
    const preferred = sourceHash(source) % EXPLORER_WIRE_STYLE_COUNT
    let id = preferred
    if (used.size < EXPLORER_WIRE_STYLE_COUNT) {
      while (used.has(id)) id = (id + 1) % EXPLORER_WIRE_STYLE_COUNT
      used.add(id)
    }
    styles.set(source, styleAt(id, index >= EXPLORER_WIRE_STYLE_COUNT))
  })
  return styles
}
