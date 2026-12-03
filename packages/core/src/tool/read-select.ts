export * as ReadSelect from "./read-select"

import { Schema } from "effect"

/** A closed, single-purpose selector. The read tool opts into strict input decoding. */
export const Input = Schema.Union([
  Schema.Struct({ symbol: Schema.String.check(Schema.isMinLength(1)) }),
  Schema.Struct({ heading: Schema.String.check(Schema.isMinLength(1)) }),
  Schema.Struct({ pointer: Schema.String }),
  Schema.Struct({ outline: Schema.Literal(true) }),
])
export type Input = typeof Input.Type

export const Scope = Schema.Struct({
  unit: Schema.Literal("utf16"),
  start: Schema.Number,
  end: Schema.Number,
})
export type Scope = typeof Scope.Type
