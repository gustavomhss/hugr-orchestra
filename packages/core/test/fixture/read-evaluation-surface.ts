import { ToolDefinition, type ToolResultValue, type ToolContent } from "@orchestra/llm"

export type Variant = "C0" | "C1" | "C2"
export const variants: readonly Variant[] = ["C0", "C1", "C2"]

const ordinary = [
  "Read a file or one directory.",
  "- Use path with optional offset/limit. Small UTF-8 files return whole.",
  "- Offset counts 1-based text lines or directory entries. Limit bounds lines/entries; output normally fits 2000 lines and 50 KB. Follow labeled fragments and continuations.",
  "- Relative paths use the working directory; external paths ask the owner. Directories list one level.",
  "- JPEG, PNG, GIF and WebP up to 20 MB return attachments. Unsupported binary formats and non-UTF-8 text are refused.",
  "- Receipts describe settled output, not later context presence.",
]

export function definitions(input: readonly ToolDefinition[], variant: Variant) {
  return input.filter((item) => item.name === "read" || item.name === "grep").map((item) => {
    if (item.name !== "read" || variant === "C2") return item
    const inputSchema: Record<string, unknown> = { ...structuredClone(item.inputSchema) }
    const properties = record(inputSchema.properties)
    if (!properties) throw new Error("Read definition has no properties")
    delete properties.select
    if (variant === "C0") delete properties.ref
    inputSchema.properties = properties
    if (Array.isArray(inputSchema.required))
      inputSchema.required = inputSchema.required.filter((key) => typeof key === "string" && key in properties)
    const limit = record(properties.limit)
    if (limit) limit.description = "Maximum text lines or directory entries; use only with path"
    pruneDefinitions(inputSchema)
    const navigation = variant === "C0"
      ? "- Copy a supplied @read-recovery/ path alone to recover. It fixes source and position, rechecks permissions, and fails on changed source; retained recovery preserves old content."
      : "- Copy a supplied ref alone to continue or recover. References fix source and position, recheck permissions, and fail on changed source; retained recovery preserves old content."
    return ToolDefinition.make({ ...item, description: [...ordinary, navigation].join("\n"), inputSchema })
  })
}

/** Experimental C0 path aliases grant exactly the supplied reference, with the same canonical settlement. */
export function surface(variant: Variant) {
  const aliases = new Map<string, string>()
  const supplied = new Set<string>()
  const alias = (ref: string) => {
    supplied.add(ref)
    const path = "@read-recovery/" + ref.slice("readref_".length)
    aliases.set(path, ref)
    return path
  }
  const transform = (text: string) => {
    for (const match of text.matchAll(/readref_[a-f0-9]{32}/g)) supplied.add(match[0])
    if (variant !== "C0") return text
    return text.replace(/\{"ref":"(readref_[a-f0-9]{32})"\}/g,
      (_match, ref: string) => JSON.stringify({ path: alias(ref) }))
      .replace(/readref_[a-f0-9]{32}/g, (ref) => alias(ref))
  }
  return {
    supplied,
    aliases,
    translate(name: string, input: unknown): { input: unknown; error?: undefined } | { error: string; input?: undefined } {
      if (name !== "read") return { input }
      const value = record(input)
      if (!value) return { error: "read input must be an object" }
      const allowed = variant === "C0" ? ["path", "offset", "limit"]
        : variant === "C1" ? ["path", "offset", "limit", "ref"] : ["path", "offset", "limit", "ref", "select"]
      if (Object.keys(value).some((key) => !allowed.includes(key)))
        return { error: "Unknown read field. Use the published read schema." }
      if (variant === "C0" && typeof value.path === "string" && value.path.startsWith("@read-recovery/")) {
        const ref = aliases.get(value.path)
        if (!ref || Object.keys(value).length !== 1) return { error: "Copy a supplied recovery path alone." }
        return { input: { ref } }
      }
      return { input }
    },
    project(result: ToolResultValue): ToolResultValue {
      if (result.type === "content") return {
        type: "content", value: result.value.map((part: ToolContent) => part.type === "text" ? { ...part, text: transform(part.text) } : part),
      }
      if (typeof result.value === "string") return { ...result, value: transform(result.value) }
      return result
    },
  }
}

export function resultText(result: ToolResultValue) {
  if (typeof result.value === "string") return result.value
  if (result.type === "content") return result.value.flatMap((part: ToolContent) => part.type === "text" ? [part.text] : []).join("\n")
  return JSON.stringify(result.value) ?? ""
}

function pruneDefinitions(schema: Record<string, unknown>) {
  const definitions = record(schema.$defs)
  if (!definitions) return
  const used = new Set<string>()
  const visit = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(visit)
    const item = record(value)
    if (!item) return
    if (typeof item.$ref === "string" && item.$ref.startsWith("#/$defs/")) {
      const key = item.$ref.slice(8).replace(/~1/g, "/").replace(/~0/g, "~")
      if (!used.has(key)) { used.add(key); visit(definitions[key]) }
    }
    for (const [key, child] of Object.entries(item)) if (key !== "$defs") visit(child)
  }
  visit(schema)
  schema.$defs = Object.fromEntries(Object.entries(definitions).filter(([key]) => used.has(key)))
  if (!Object.keys(record(schema.$defs) ?? {}).length) delete schema.$defs
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

export * as ReadEvaluationSurface from "./read-evaluation-surface"
