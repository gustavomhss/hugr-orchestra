export * as ReadFormatSelect from "./read-format-select"

import { Schema } from "effect"

const integer = (maximum: number) => Schema.Number.check(
  Schema.isInt(), Schema.isBetween({ minimum: 1, maximum }),
)
const range = (maximum: number) => Schema.Struct({
  from: integer(maximum), to: integer(maximum).pipe(Schema.optional),
})
/** Format units are explicit; the read tool's offset and limit remain text line/entry counts. */
export const Input = Schema.Union([
  Schema.Struct({ rows: range(10000) }),
  Schema.Struct({ cells: Schema.Struct({
    sheet: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(31)),
    range: Schema.String.check(Schema.isPattern(/^[A-Z]{1,3}[1-9][0-9]{0,4}(?::[A-Z]{1,3}[1-9][0-9]{0,4})?(?![\s\S])/)),
  }) }),
  Schema.Struct({ pages: range(100) }),
  Schema.Struct({ log: Schema.Struct({ tail: integer(2000) }) }),
  Schema.Struct({ git: Schema.Struct({
    revision: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256)),
    path: Schema.String.check(Schema.isMaxLength(2048)).pipe(Schema.optional),
  }) }),
])
export type Input = typeof Input.Type

export function accepts(path: string, select?: Input | { readonly outline: true }) {
  return select !== undefined && !("outline" in select) ||
    /\.(xlsx|pdf)$/i.test(path) || select !== undefined && /\.(csv|tsv)$/i.test(path)
}
