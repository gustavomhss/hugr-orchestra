const tones = ["blue", "warm", "green"] as const
const patterns = [
  { pattern: "solid", dash: "none" },
  { pattern: "dashed", dash: "8 5" },
  { pattern: "dotted", dash: "0 6" },
  { pattern: "dash-dot", dash: "10 5 0 5" },
] as const

// A visual cue belongs to the projected source identity, independent of the
// destination, selection, current page or input order. Names still carry identity;
// a finite set of quiet line styles is not a unique identifier or a trust signal.
export function explorerWireStyle(source: string) {
  const hash = source.split("").reduce((value, character) => Math.imul(value ^ character.charCodeAt(0), 16777619), 2166136261) >>> 0
  const id = hash % (tones.length * patterns.length)
  return { id, tone: tones[id % tones.length], ...patterns[Math.floor(id / tones.length)] }
}
