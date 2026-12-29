import assert from "node:assert/strict"
import { Schema } from "effect"
import { Board as BoardSchema } from "@orchestra/schema/board"

export type RawHTTP = { readonly status: number; readonly body: unknown }

/** Verify the actual JSON without silently dropping fields or changing evidence. */
export function checkedBody<S extends Schema.Decoder<unknown>>(raw: unknown, schema: S): S["Type"] {
  const body = Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })(raw)
  assert.deepEqual(raw, body, "HTTP decoding must preserve the exact response JSON")
  return body
}

export function checkedHTTP<S extends Schema.Decoder<unknown>>(response: RawHTTP, schema: S) {
  assert.equal(response.status, 200, JSON.stringify(response.body))
  return { status: response.status, body: checkedBody(response.body, schema) }
}

export function verifiedPlan(response: RawHTTP) {
  const result = checkedHTTP(response, BoardSchema.NativePlanRead)
  assert.ok(result.body.kind === "verified" && result.body.tasks !== null, "Expected a verified plan with canonical Tasks")
  const [first, ...rest] = result.body.tasks
  assert.ok(first, "Expected at least one canonical Task")
  const tasks: [typeof first, ...typeof rest] = [first, ...rest]
  return { status: result.status, body: { ...result.body, tasks } }
}
