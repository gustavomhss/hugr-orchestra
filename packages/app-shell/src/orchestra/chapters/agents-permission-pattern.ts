type Pattern = { text: string; literal: boolean }

/** Whether two action patterns share any tool, using the runtime's whole-string * / ? glob language. */
export function permissionPatternsOverlap(left: string, right: string, filePath?: string) {
  // The policy is evaluated on the server, which may have a different OS from the browser.
  const windows = /^(?:[A-Za-z]:[\\/]|\\\\)/.test(filePath ?? "")
  return patterns(left, windows).some((a) => patterns(right, windows).some((b) => intersects(a, b, windows)))
}

/** A concrete tool name is literal even if it contains glob punctuation. */
export function permissionPatternMatches(pattern: string, tool: string, filePath?: string) {
  return permissionPatternsOverlap(pattern, `literal:${tool}`, filePath)
}

function patterns(pattern: string, windows: boolean): Pattern[] {
  // The runtime's literal: branch skips both slash normalization and case folding.
  if (pattern.startsWith("literal:")) return [{ text: pattern.slice("literal:".length), literal: true }]
  const text = normalize(pattern, windows)
  return (text.endsWith(" *") ? [text, text.slice(0, -2)] : [text]).map((text) => ({ text, literal: false }))
}

function normalize(text: string, windows: boolean) {
  const slashes = text.replaceAll("\\", "/")
  if (!windows) return slashes
  // Match Wildcard's one-code-unit Windows folding, including its non-ASCII guard.
  return slashes
    .split("")
    .map((char) => {
      const upper = char.toUpperCase()
      return upper.length !== 1 || (char.charCodeAt(0) >= 128 && upper.charCodeAt(0) < 128) ? char : upper
    })
    .join("")
}

function intersects(left: Pattern, right: Pattern, windows: boolean) {
  // Explore the product of the two glob automata. A star can advance without consuming a character,
  // or consume one and stay put. Visited pairs bound work by the product of the pattern lengths.
  const pending: [number, number][] = [[0, 0]]
  const seen = new Set<number>()
  while (pending.length) {
    const [i, j] = pending.pop()!
    const state = i * (right.text.length + 1) + j
    if (seen.has(state)) continue
    seen.add(state)
    if (i === left.text.length && j === right.text.length) return true
    const a = left.text[i]
    const b = right.text[j]
    const starA = !left.literal && a === "*"
    const starB = !right.literal && b === "*"
    if (starA) pending.push([i + 1, j])
    if (starB) pending.push([i, j + 1])
    if (a === undefined || b === undefined) continue
    const anyA = starA || (!left.literal && a === "?")
    const anyB = starB || (!right.literal && b === "?")
    // Literal patterns keep exact characters. When paired with a glob, compare the literal after
    // the normalization that glob applies to its input, not to the literal pattern itself.
    const same = left.literal && right.literal ? a === b : normalize(a, windows) === normalize(b, windows)
    if (anyA || anyB || same) pending.push([starA ? i : i + 1, starB ? j : j + 1])
  }
  return false
}
