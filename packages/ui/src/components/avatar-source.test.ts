import { describe, expect, test } from "bun:test"
import { avatarInitial } from "./avatar-source"

describe("avatarInitial", () => {
  test("uses the first nonblank grapheme without splitting combining marks", () => {
    expect(avatarInitial("  e\u0301quipe")).toBe("e\u0301")
    expect(avatarInitial("  👩‍💻 Tools")).toBe("👩‍💻")
    expect(avatarInitial("مرحبا")).toBe("م")
    expect(avatarInitial("   ")).toBe("")
  })
})
