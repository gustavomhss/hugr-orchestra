export type RegistryToken = {
  value: string
  kind: "word" | "string" | "symbol" | "unsupported"
  offset: number
  line: number
}
export type ScreenRegistryEntry = { key: string; importPath: string; line: number }
export type ScreenGapReason =
  | "registry-missing"
  | "registry-ambiguous"
  | "registry-unclosed"
  | "lazy-binding"
  | "unsupported-entry"
  | "duplicate-screen"
  | "unresolved-import"
  | "ambiguous-import"
export type ScreenGap = { reason: ScreenGapReason; line: number; key: string | null }

export type ScreenBindingGap = "binding-missing" | "binding-ambiguous" | "usage-missing"

// Source observation only: a supported literal import and a JSX opening tag (or direct call).
// This neither executes the source nor attests that a particular branch ran in the installed app.
export function readScreenBinding(source: string, symbol: string, usage: "jsx" | "call" = "jsx") {
  const tokens = tokenizeRegistry(source)
  const bindings: { importPath: string; line: number }[] = []
  for (const [index, token] of tokens.entries()) {
    if (source.slice(source.lastIndexOf("\n", token.offset - 1) + 1, token.offset).trim()) continue
    if (token.value === "import" && token.kind === "word") {
      if (
        tokens[index + 1]?.value === symbol && tokens[index + 2]?.value === "from" &&
        tokens[index + 3]?.kind === "string"
      ) bindings.push({ importPath: tokens[index + 3].value, line: token.line })
      if (tokens[index + 1]?.value !== "{") continue
      const end = matching(tokens, index + 1)
      if (end === undefined || tokens[end + 1]?.value !== "from" || tokens[end + 2]?.kind !== "string") continue
      if (tokens.slice(index + 2, end).some((item, offset) =>
        item.kind === "word" && item.value === symbol &&
        ["{", ","].includes(tokens[index + 1 + offset].value) &&
        ["}", ","].includes(tokens[index + 3 + offset].value),
      )) bindings.push({ importPath: tokens[end + 2].value, line: token.line })
    }
    if (token.value !== "const" || tokens[index + 1]?.value !== symbol || !hasLazyImport(tokens)) continue
    const expected = ["=", "lazy", "(", "(", ")", "=>", "import", "("]
    if (
      expected.every((value, offset) => tokens[index + 2 + offset]?.value === value) &&
      tokens[index + 10]?.kind === "string" && tokens[index + 11]?.value === ")" &&
      tokens[index + 12]?.value === ")" &&
      (!tokens[index + 13] || tokens[index + 13].value === ";" || tokens[index + 13].line > tokens[index + 12].line)
    ) bindings.push({ importPath: tokens[index + 10].value, line: token.line })
  }
  if (bindings.length !== 1) return {
    state: "unavailable" as const,
    reason: (bindings.length ? "binding-ambiguous" : "binding-missing") as ScreenBindingGap,
  }
  const observed = tokens.find((token, index) => {
    if (token.kind !== "word" || token.value !== symbol) return false
    if (usage === "call") return tokens[index + 1]?.value === "(" &&
      ![".", "function", "new"].includes(tokens[index - 1]?.value)
    if (tokens[index - 1]?.value !== "<") return false
    // Reject comparisons, type assertions and ordinary regex text. The supported JSX form
    // starts an expression/child and must close itself or have a matching closing tag.
    if (tokens[index - 2] && !["return", "=>", "(", ":", "?", "=", "[", ",", ">", "}"].includes(tokens[index - 2].value))
      return false
    let depth = 0
    for (let cursor = index + 1; cursor < tokens.length; cursor++) {
      const next = tokens[cursor]
      if (next.kind !== "symbol") continue
      if (next.value === "{") depth++
      if (next.value === "}") depth--
      if (!depth && next.value === ">") return tokens[cursor - 1]?.value === "/" ||
        tokens.slice(cursor + 1).some((close, offset) => close.value === "<" &&
          tokens[cursor + 2 + offset]?.value === "/" && tokens[cursor + 3 + offset]?.value === symbol &&
          tokens[cursor + 4 + offset]?.value === ">")
      if (!depth && [";", "<"].includes(next.value)) return false
    }
    return false
  })
  if (!observed) return { state: "unavailable" as const, reason: "usage-missing" as const }
  return { state: "bound" as const, ...bindings[0], usageLine: observed.line }
}

// This is a deliberately bounded reader for the real Orchestra chapterPages registry,
// not a JavaScript evaluator. Unsupported entries remain coverage gaps.
export function readScreenRegistry(source: string) {
  const tokens = tokenizeRegistry(source)
  const declarations = tokens.flatMap((token, index) =>
    token.kind === "word" &&
    token.value === "export" &&
    tokens[index + 1]?.value === "const" &&
    tokens[index + 2]?.value === "chapterPages" &&
    !source.slice(source.lastIndexOf("\n", token.offset - 1) + 1, token.offset).trim()
      ? [index + 3]
      : [],
  )
  const gap = (
    reason: ScreenGapReason,
    line = 1,
  ): { entries: ScreenRegistryEntry[]; total: number; gaps: ScreenGap[] } => ({
    entries: [],
    total: 0,
    gaps: [{ reason, line, key: null }],
  })
  if (!declarations.length) return gap("registry-missing")
  if (declarations.length !== 1) return gap("registry-ambiguous", tokens[declarations[1]]?.line ?? 1)
  if (!hasLazyImport(tokens)) return gap("lazy-binding", tokens[declarations[0]]?.line ?? 1)
  const assignment = tokens.findIndex(
    (token, index) => index >= declarations[0] && token.kind === "symbol" && token.value === "=",
  )
  if (
    assignment < 0 ||
    tokens[assignment + 1]?.value !== "{" ||
    tokens
      .slice(declarations[0], assignment)
      .some((token) =>
        token.kind === "symbol"
          ? token.value === ";"
          : token.kind === "word" && ["export", "const", "let", "var"].includes(token.value),
      )
  )
    return gap("registry-missing")
  const end = matching(tokens, assignment + 1)
  if (end === undefined) return gap("registry-unclosed", tokens[assignment + 1].line)
  const parts: RegistryToken[][] = []
  const current: RegistryToken[] = []
  const stack: string[] = []
  for (const token of tokens.slice(assignment + 2, end)) {
    if (token.kind === "symbol" && token.value === "," && !stack.length) {
      if (current.length) parts.push(current.splice(0))
      continue
    }
    if (token.kind === "symbol" && ["(", "{", "["].includes(token.value)) stack.push(token.value)
    if (token.kind === "symbol" && [")", "}", "]"].includes(token.value)) stack.pop()
    current.push(token)
  }
  if (current.length) parts.push(current)
  const entries: ScreenRegistryEntry[] = []
  const gaps: ScreenGap[] = []
  for (const part of parts) {
    const key = part[0].kind === "word" || part[0].kind === "string" ? part[0].value : null
    const expected = [":", "lazy", "(", "(", ")", "=>", "import", "("]
    if (
      key &&
      part.length === 12 &&
      expected.every((value, index) => part[index + 1]?.value === value) &&
      part[9].kind === "string" &&
      part[10].value === ")" &&
      part[11].value === ")"
    ) {
      entries.push({ key, importPath: part[9].value, line: part[0].line })
      continue
    }
    gaps.push({ reason: "unsupported-entry", key, line: part[0].line })
  }
  return { entries, total: parts.length, gaps }
}

function hasLazyImport(tokens: readonly RegistryToken[]) {
  return tokens.some((token, index) => {
    if (token.kind !== "word" || token.value !== "import" || tokens[index + 1]?.value !== "{") return false
    const end = matching(tokens, index + 1)
    if (
      end === undefined ||
      tokens[end + 1]?.value !== "from" ||
      tokens[end + 2]?.kind !== "string" ||
      tokens[end + 2]?.value !== "solid-js"
    )
      return false
    return tokens
      .slice(index + 2, end)
      .some(
        (item, offset) =>
          item.value === "lazy" &&
          [",", "{"].includes(tokens[index + 1 + offset].value) &&
          [",", "}"].includes(tokens[index + 3 + offset].value),
      )
  })
}

function matching(tokens: readonly RegistryToken[], start: number) {
  const stack: string[] = []
  const pairs: Record<string, string> = { ")": "(", "}": "{", "]": "[" }
  for (let index = start; index < tokens.length; index++) {
    const token = tokens[index]
    if (token.kind !== "symbol") continue
    if (["(", "{", "["].includes(token.value)) stack.push(token.value)
    if (pairs[token.value] && stack.pop() !== pairs[token.value]) return
    if (!stack.length) return index
  }
}

function tokenizeRegistry(source: string) {
  const tokens: RegistryToken[] = []
  let offset = 0
  let line = 1
  while (offset < source.length) {
    const character = source[offset]
    if (/\s/.test(character)) {
      if (character === "\n") line++
      offset++
      continue
    }
    if (source.startsWith("//", offset)) {
      while (offset < source.length && source[offset] !== "\n") offset++
      continue
    }
    if (source.startsWith("/*", offset)) {
      offset += 2
      while (offset < source.length && !source.startsWith("*/", offset)) {
        if (source[offset] === "\n") line++
        offset++
      }
      offset += 2
      continue
    }
    const start = offset
    const atLine = line
    if (character === '"' || character === "'" || character === "`") {
      offset++
      let escaped = false
      while (offset < source.length && source[offset] !== character) {
        if (source[offset] === "\\") {
          escaped = true
          if (source[offset + 1] === "\n") line++
          offset += 2
          continue
        }
        if (source[offset] === "\n") {
          line++
          escaped = true
        }
        offset++
      }
      const closed = source[offset] === character
      tokens.push({
        value: source.slice(start + 1, offset),
        kind: character === "`" || escaped || !closed ? "unsupported" : "string",
        offset: start,
        line: atLine,
      })
      if (closed) offset++
      continue
    }
    if (/[A-Za-z_$]/.test(character)) {
      offset++
      while (offset < source.length && /[A-Za-z0-9_$]/.test(source[offset])) offset++
      tokens.push({ value: source.slice(start, offset), kind: "word", offset: start, line: atLine })
      continue
    }
    const value = source.startsWith("=>", offset) ? "=>" : source.startsWith("...", offset) ? "..." : character
    tokens.push({ value, kind: "symbol", offset: start, line: atLine })
    offset += value.length
  }
  return tokens
}
