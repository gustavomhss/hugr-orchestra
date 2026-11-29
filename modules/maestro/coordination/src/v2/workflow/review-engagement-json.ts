import { createHash } from "node:crypto"

/** Code-unit key ordering, exact array order and JSON-only values. */
export function canonical(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean" ||
    typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value)
  if (Array.isArray(value)) {
    const items: string[] = []
    for (let index = 0; index < value.length; index++) {
      if (!Object.hasOwn(value, index)) throw new Error("non-JSON engagement array")
      items.push(canonical(value[index]))
    }
    return "[" + items.join(",") + "]"
  }
  if (typeof value === "object" && value !== null &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
    if (Object.getOwnPropertySymbols(value).length) throw new Error("non-JSON engagement value")
    return "{" + Object.keys(value).sort().map((key) =>
      JSON.stringify(key) + ":" + canonical(Reflect.get(value, key))).join(",") + "}"
  }
  throw new Error("non-JSON engagement value")
}

export const digest = (value: unknown) => createHash("sha256").update(canonical(value), "utf8").digest("hex")
