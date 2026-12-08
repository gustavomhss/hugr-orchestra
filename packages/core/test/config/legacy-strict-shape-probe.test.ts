import { expect, test } from "bun:test"
import { Either, Schema } from "effect"
import { ConfigUpgradeSource } from "@orchestra/core/config/upgrade/source"

const strict = Schema.decodeUnknownEither(ConfigUpgradeSource.Info, {
  errors: "all",
  onExcessProperty: "error",
})

test("probe strict legacy diagnostics", () => {
  const cases = [
    ["unknown-top", { permission: { bash: "deny" }, permisssons: "synthetic-private-value" }],
    ["unknown-nested", { permission: { bash: "deny" }, experimental: { polciies: "synthetic-private-value" } }],
    ["invalid-type", { permission: { bash: 42 } }],
  ] as const
  for (const [name, input] of cases) {
    const result = strict(input)
    expect(Either.isLeft(result), name).toBe(true)
    if (Either.isLeft(result)) console.log(`LEGACY_STRICT_PROBE ${name}`, String(result.left), result.left)
  }
})
