import { expect, test } from "bun:test"
import { Schema } from "effect"
import { AtlasDecideInput } from "../src/atlas-review"

const legacy = { proposalId: "proposal", verdict: "ratified" as const, reason: "Reviewed statement" }

test("reviewed decision preserves its fact precondition while legacy payloads omit it", () => {
  const decode = Schema.decodeUnknownSync(AtlasDecideInput)
  const encode = Schema.encodeSync(AtlasDecideInput)
  expect(decode(legacy)).toEqual(legacy)
  expect(encode({ ...legacy, expectedHash: undefined })).toEqual(legacy)
  expect(encode(decode({ ...legacy, expectedHash: "reviewed-fact-hash" }))).toEqual({
    ...legacy,
    expectedHash: "reviewed-fact-hash",
  })
  expect(() => decode({ ...legacy, expectedHash: "" })).toThrow()
  expect(() => decode({ ...legacy, expectedHash: "a".repeat(4097) })).toThrow()
})
