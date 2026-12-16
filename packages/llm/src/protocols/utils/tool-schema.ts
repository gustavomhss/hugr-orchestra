import type { JsonSchema, ModelToolSchemaCompatibility } from "../../schema"
import { isRecord } from "../../utils/record"
import { GeminiToolSchema } from "./gemini-tool-schema"

const removeNullSchemas = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(removeNullSchemas)
  if (!isRecord(value)) return value
  const fields = Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "anyOf")
      .map(([key, field]) => [key, removeNullSchemas(field)]),
  )
  if (!Array.isArray(value.anyOf)) return fields
  const variants = value.anyOf.filter((variant) => !isRecord(variant) || variant.type !== "null").map(removeNullSchemas)
  if (variants.length === 1 && isRecord(variants[0])) return { ...fields, ...variants[0] }
  return { ...fields, anyOf: variants }
}

const tupleItemsSchema = (items: ReadonlyArray<unknown>) => {
  const projected = items.map(moonshotNode)
  if (projected.length === 0) return {}
  if (projected.length === 1) return projected[0]
  return { anyOf: projected }
}

const moonshotNode = (schema: unknown): unknown => {
  if (Array.isArray(schema)) return schema.map(moonshotNode)
  if (!isRecord(schema)) return schema
  if (typeof schema.$ref === "string") return { $ref: schema.$ref }
  return Object.fromEntries(
    Object.entries(schema).flatMap(([key, value]) => {
      if (key === "items" && Array.isArray(value)) return [[key, tupleItemsSchema(value)]]
      if (key === "prefixItems") {
        if ("items" in schema) return []
        return [["items", tupleItemsSchema(Array.isArray(value) ? value : [])]]
      }
      if (key === "unevaluatedItems") return []
      return [[key, moonshotNode(value)]]
    }),
  )
}

const moonshot = (schema: JsonSchema): JsonSchema => {
  const projected = moonshotNode(schema)
  return isRecord(projected) ? projected : {}
}

const literalStrings = (field: JsonSchema) => {
  if (typeof field.const === "string") return [field.const]
  if (Array.isArray(field.enum) && field.enum.every((item) => typeof item === "string")) return field.enum
}

// Effect emits a local reference for named inputs, including discriminated
// unions. OpenAI checks the resolved root of every function before selecting one.
// Only inline references on the root path. Recursive properties keep their $defs.
const openAIObject = (schema: JsonSchema, definitions: JsonSchema, path: readonly string[]): JsonSchema => {
  const { $ref, ...siblings } = schema
  const { anyOf, oneOf, allOf, ...base } = siblings
  if (typeof $ref === "string" && $ref.startsWith("#/$defs/")) {
    const name = $ref.slice(8).replaceAll("~1", "/").replaceAll("~0", "~")
    const target = definitions[name]
    if (Object.hasOwn(definitions, name) && isRecord(target) && !path.includes(name))
      return openAIObject({ ...target, ...siblings }, definitions, [...path, name])
  }
  const union = anyOf ?? oneOf
  const branches = union ?? allOf
  if (!Array.isArray(branches)) return { ...schema, type: "object" }
  const variants = branches.filter(isRecord).map((variant) => openAIObject(variant, definitions, path))
  const properties = new Map<string, unknown>()
  const required = new Set(Array.isArray(base.required) ? base.required.filter((key) => typeof key === "string") : [])
  for (const variant of variants) {
    if (Array.isArray(variant.required)) {
      for (const key of variant.required) {
        if (typeof key !== "string") continue
        if (!union || variants.every((item) => Array.isArray(item.required) && item.required.includes(key)))
          required.add(key)
      }
    }
    if (!isRecord(variant.properties)) continue
    for (const [key, field] of Object.entries(variant.properties)) {
      const prior = properties.get(key)
      if (!properties.has(key)) properties.set(key, field)
      // Keep all discriminator values instead of advertising only the first action.
      else if (union && isRecord(prior) && isRecord(field)) {
        const before = literalStrings(prior)
        const next = literalStrings(field)
        if (before && next) properties.set(key, { type: "string", enum: [...new Set([...before, ...next])] })
      }
    }
  }
  // Branch-specific requirements are enforced by the native tool on execution.
  return {
    ...base,
    type: "object",
    properties: { ...Object.fromEntries(properties), ...(isRecord(base.properties) ? base.properties : {}) },
    ...(required.size && { required: [...required] }),
    additionalProperties: base.additionalProperties ?? false,
  }
}

const openAI = (schema: JsonSchema): JsonSchema => {
  const flattened = openAIObject(schema, isRecord(schema.$defs) ? schema.$defs : {}, [])
  const normalized = removeNullSchemas(flattened)
  return isRecord(normalized) ? normalized : { type: "object" }
}

const gemini = (schema: JsonSchema): JsonSchema => GeminiToolSchema.convert(schema) ?? {}

const modelCompatibility = (
  schema: JsonSchema,
  compatibility: ModelToolSchemaCompatibility | undefined,
): JsonSchema => {
  if (compatibility === undefined) return schema
  switch (compatibility) {
    case "gemini":
      return gemini(schema)
    case "moonshot":
      return moonshot(schema)
  }
}

export const ToolSchemaProjection = {
  gemini,
  modelCompatibility,
  moonshot,
  openAI,
} as const
