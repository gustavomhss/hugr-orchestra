import { describe, expect, test } from "bun:test"
import { atlasObjectLocation } from "./reading-location"

describe("Atlas historical object location", () => {
  test("a matching path in another reading never establishes compatibility", () => {
    expect(atlasObjectLocation("read-a", "read-b", true)).toBe("incompatible-reading")
    expect(atlasObjectLocation("read-a", "read-b", false)).toBe("incompatible-reading")
  })

  test("missing reading identity cannot be treated as the current reading", () => {
    expect(atlasObjectLocation(undefined, "read-b", true)).toBe("incompatible-reading")
    expect(atlasObjectLocation("read-a", undefined, true)).toBe("incompatible-reading")
  })

  test("the same reading can locate only an object present in its catalogue", () => {
    expect(atlasObjectLocation("read-a", "read-a", true)).toBe("available")
    expect(atlasObjectLocation("read-a", "read-a", false)).toBe("missing-object")
  })
})
